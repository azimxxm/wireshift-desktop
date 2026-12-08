import Foundation
import Vision

/// Vision results saved per file, so a new scan only analyzes photos it has not seen.
/// Key = the caller's `key` (path + size), so an edited photo is analyzed again.
struct VisionCache {
    private struct Entry: Codable {
        let aesthetic: Double?
        let utility: Bool?
        let brightness: Double?
        let sharpness: Double?
        /// archived VNFeaturePrintObservation
        let print: Data?
    }

    private var entries: [String: Entry] = [:]

    static func load(_ path: String?) -> VisionCache {
        var cache = VisionCache()
        guard let path, let data = try? Data(contentsOf: URL(fileURLWithPath: path)) else { return cache }
        do {
            cache.entries = try JSONDecoder().decode([String: Entry].self, from: data)
        } catch {
            Log.info("vision cache unreadable, starting fresh: \(ErrorText.describe(error))")
        }
        return cache
    }

    func lookup(_ key: String?) -> ImageAnalysis? {
        guard let key, let entry = entries[key], let printData = entry.print else { return nil }
        let print = try? NSKeyedUnarchiver.unarchivedObject(ofClass: VNFeaturePrintObservation.self, from: printData)
        guard let print else { return nil }
        return ImageAnalysis(
            aesthetic: entry.aesthetic, utility: entry.utility, brightness: entry.brightness,
            sharpness: entry.sharpness, error: nil, featurePrint: print
        )
    }

    /// Writes only the current items: files gone from the phone drop out of the cache.
    static func save(_ path: String?, keys: [String?], analyses: [ImageAnalysis]) {
        guard let path else { return }
        var out: [String: Entry] = [:]
        for (key, analysis) in zip(keys, analyses) {
            guard let key, analysis.error == nil, let print = analysis.featurePrint else { continue }
            let data = try? NSKeyedArchiver.archivedData(withRootObject: print, requiringSecureCoding: true)
            out[key] = Entry(
                aesthetic: analysis.aesthetic, utility: analysis.utility, brightness: analysis.brightness,
                sharpness: analysis.sharpness, print: data
            )
        }
        do {
            let data = try JSONEncoder().encode(out)
            try data.write(to: URL(fileURLWithPath: path), options: .atomic)
        } catch {
            Log.info("vision cache not saved: \(ErrorText.describe(error))")
        }
    }
}
