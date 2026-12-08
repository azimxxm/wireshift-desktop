import Foundation
import Vision

struct AnalyzeInputItem: Decodable, Sendable {
    let id: String
    let thumb: String
    let time: Double?
    /// cache key (path + size); without it the item is always analyzed
    let key: String?
}

struct AnalyzedItem: Encodable {
    let id: String
    let aesthetic: Double?
    let utility: Bool?
    let brightness: Double?
    let sharpness: Double?
    let error: String?

    enum CodingKeys: String, CodingKey {
        case id, aesthetic, utility, brightness, sharpness, error
    }

    /// Written by hand so missing values come out as explicit `null`.
    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(id, forKey: .id)
        try container.encode(aesthetic, forKey: .aesthetic)
        try container.encode(utility, forKey: .utility)
        try container.encode(brightness, forKey: .brightness)
        try container.encode(sharpness, forKey: .sharpness)
        try container.encode(error, forKey: .error)
    }
}

struct SimilarGroup: Encodable {
    let ids: [String]
    let maxDistance: Double

    enum CodingKeys: String, CodingKey {
        case ids
        case maxDistance = "max_distance"
    }
}

/// One compared pair as `[firstIndex, secondIndex, distance]` (indexes into the input list),
/// so the caller can regroup at any threshold without running Vision again
struct DistancePair: Encodable {
    let first: Int
    let second: Int
    let distance: Double

    func encode(to encoder: Encoder) throws {
        var row = encoder.unkeyedContainer()
        try row.encode(first)
        try row.encode(second)
        try row.encode(distance)
    }
}

struct AnalyzeOutput: Encodable {
    let items: [AnalyzedItem]
    let similarGroups: [SimilarGroup]
    let threshold: Double
    let pairs: [DistancePair]

    enum CodingKeys: String, CodingKey {
        case items, threshold, pairs
        case similarGroups = "similar_groups"
    }
}

@MainActor
enum AnalyzeCommand {
    nonisolated private static let width = 8
    nonisolated private static let progressEvery = 20

    static func run(_ options: Options) throws -> AnalyzeOutput {
        let items = try loadInput(options.input ?? "")
        let threshold = options.similar > 0 ? options.similar : ImageAnalyzer.defaultThreshold
        let started = Date()
        let cache = VisionCache.load(options.cache)
        let known = items.map { cache.lookup($0.key) }
        Log.info("\(known.compactMap { $0 }.count) of \(items.count) thumbnail(s) taken from the cache")
        let analyses = try MainLoop.wait { await analyzeAll(items, known: known) }
        VisionCache.save(options.cache, keys: items.map(\.key), analyses: analyses)
        let elapsed = String(format: "%.2f", Date().timeIntervalSince(started))
        let revision = ImageAnalyzer.featurePrintRevision
        Log.info("analyzed \(items.count) thumbnail(s) in \(elapsed)s (feature print rev \(revision))")

        let grouper = SimilarityGrouper(
            ids: items.map(\.id), times: items.map(\.time), prints: analyses.map(\.featurePrint),
            window: options.window, threshold: threshold
        )
        let (groups, compared) = grouper.groupsAndPairs()
        Log.info("\(groups.count) similar group(s) at threshold \(threshold)")
        let output = zip(items, analyses).map { item, analysis in
            AnalyzedItem(
                id: item.id,
                aesthetic: Rounding.places(analysis.aesthetic, 4),
                utility: analysis.utility,
                brightness: Rounding.places(analysis.brightness, 4),
                sharpness: Rounding.places(analysis.sharpness, 1),
                error: analysis.error
            )
        }
        let usedThreshold = Rounding.places(Double(threshold), 4) ?? 0
        // pairs further apart than this are never similar at any slider setting
        let pairs = compared
            .filter { $0.distance <= SimilarityGrouper.pairCutoff }
            .map { DistancePair(first: $0.first, second: $0.second, distance: Rounding.places(Double($0.distance), 4) ?? 0) }
        return AnalyzeOutput(items: output, similarGroups: groups, threshold: usedThreshold, pairs: pairs)
    }

    private static func loadInput(_ path: String) throws -> [AnalyzeInputItem] {
        do {
            let data = try Data(contentsOf: URL(fileURLWithPath: path))
            return try JSONDecoder().decode([AnalyzeInputItem].self, from: data)
        } catch {
            throw ToolError(code: "bad_input", message: "Cannot read --input \(path): \(ErrorText.describe(error))")
        }
    }

    /// Analyzes up to `width` thumbnails at a time and reports progress every `progressEvery` items.
    /// `known` holds cached results; only the missing ones run through Vision.
    nonisolated static func analyzeAll(_ items: [AnalyzeInputItem], known: [ImageAnalysis?]) async -> [ImageAnalysis] {
        var results = known
        let todo = items.indices.filter { known[$0] == nil }
        let cached = items.count - todo.count
        if cached > 0 { ProgressLine.count(cached, of: items.count) }
        await withTaskGroup(of: (Int, ImageAnalysis).self) { group in
            var next = 0
            while next < min(width, todo.count) {
                let index = todo[next]
                group.addTask { (index, ImageAnalyzer.analyze(thumbPath: items[index].thumb)) }
                next += 1
            }
            var done = cached
            while let (index, analysis) = await group.next() {
                results[index] = analysis
                done += 1
                if done % progressEvery == 0 || done == items.count { ProgressLine.count(done, of: items.count) }
                guard next < todo.count else { continue }
                let nextIndex = todo[next]
                group.addTask { (nextIndex, ImageAnalyzer.analyze(thumbPath: items[nextIndex].thumb)) }
                next += 1
            }
        }
        return results.map { $0 ?? .failed("internal: not analyzed") }
    }
}

/// Groups near-duplicate shots: items sorted by time are compared with following items inside the window.
struct SimilarityGrouper {
    static let neighbourCap = 40
    static let pairCutoff: Float = 1.0

    let ids: [String]
    let times: [Double?]
    let prints: [VNFeaturePrintObservation?]
    let window: TimeInterval
    let threshold: Float

    func groups() -> [SimilarGroup] {
        groupsAndPairs().0
    }

    func groupsAndPairs() -> ([SimilarGroup], [ComparedPair]) {
        let order = timeOrder()
        var sets = UnionFind(count: ids.count)
        var compared: [ComparedPair] = []
        for (position, first) in order.enumerated() {
            let end = min(order.count, position + 1 + Self.neighbourCap)
            for second in order[(position + 1)..<end] {
                guard withinWindow(first, second) else { break }
                guard let distance = distance(first, second) else { continue }
                compared.append(ComparedPair(first: first, second: second, distance: distance))
                if distance < threshold { sets.union(first, second) }
            }
        }
        return (collect(order: order, sets: &sets, compared: compared), compared)
    }

    /// Time ascending, items without a time last (kept in input order).
    private func timeOrder() -> [Int] {
        ids.indices.sorted { lhs, rhs in
            switch (times[lhs], times[rhs]) {
            case let (left?, right?): return left == right ? lhs < rhs : left < right
            case (.some, nil): return true
            case (nil, .some): return false
            case (nil, nil): return lhs < rhs
            }
        }
    }

    /// Items without a time are only compared with each other (by input order, within the neighbour cap).
    private func withinWindow(_ first: Int, _ second: Int) -> Bool {
        switch (times[first], times[second]) {
        case let (left?, right?): return right - left <= window
        case (nil, nil): return true
        default: return false
        }
    }

    private func distance(_ first: Int, _ second: Int) -> Float? {
        guard let left = prints[first], let right = prints[second] else { return nil }
        var value: Float = 0
        do {
            try left.computeDistance(&value, to: right)
        } catch {
            return nil
        }
        return value
    }

    private func collect(order: [Int], sets: inout UnionFind, compared: [ComparedPair]) -> [SimilarGroup] {
        var members: [Int: [Int]] = [:]
        for index in order { members[sets.find(index), default: []].append(index) }
        var maxDistance: [Int: Float] = [:]
        for pair in compared {
            let root = sets.find(pair.first)
            if root == sets.find(pair.second) { maxDistance[root] = max(maxDistance[root] ?? 0, pair.distance) }
        }
        var emitted = Set<Int>()
        var result: [SimilarGroup] = []
        for index in order {
            let root = sets.find(index)
            guard let group = members[root], group.count > 1, emitted.insert(root).inserted else { continue }
            let spread = Rounding.places(Double(maxDistance[root] ?? 0), 4) ?? 0
            result.append(SimilarGroup(ids: group.map { ids[$0] }, maxDistance: spread))
        }
        return result
    }
}

struct ComparedPair {
    let first: Int
    let second: Int
    let distance: Float
}

struct UnionFind {
    private var parent: [Int]

    init(count: Int) {
        parent = Array(0..<count)
    }

    mutating func find(_ index: Int) -> Int {
        var root = index
        while parent[root] != root { root = parent[root] }
        var current = index
        while parent[current] != root {
            let next = parent[current]
            parent[current] = root
            current = next
        }
        return root
    }

    mutating func union(_ first: Int, _ second: Int) {
        let left = find(first)
        let right = find(second)
        if left != right { parent[max(left, right)] = min(left, right) }
    }
}

enum Rounding {
    static func places(_ value: Double?, _ digits: Int) -> Double? {
        guard let value, value.isFinite else { return nil }
        let factor = pow(10, Double(digits))
        return (value * factor).rounded() / factor
    }
}
