import Foundation

/// Waiting on the main thread while still servicing the main run loop, so ImageCaptureCore
/// delegates, signal sources and main-queue work keep flowing.
@MainActor
enum MainLoop {
    private static let tick: TimeInterval = 0.05
    private static let keepAliveInterval: TimeInterval = 1

    /// Spins until `isDone` returns true, calling `onTick` after every run-loop pass.
    static func run(until isDone: () -> Bool, onTick: () -> Void = {}) {
        // Without at least one source the run loop returns immediately and we would busy-spin.
        let keepAlive = Timer(timeInterval: keepAliveInterval, repeats: true) { _ in }
        RunLoop.main.add(keepAlive, forMode: .default)
        defer { keepAlive.invalidate() }
        while !isDone() {
            RunLoop.main.run(mode: .default, before: Date().addingTimeInterval(tick))
            onTick()
        }
    }

    /// Runs async work off the main thread and blocks (servicing the run loop) until it finishes.
    static func wait<T>(_ operation: @escaping @Sendable () async throws -> T) throws -> T {
        let box = ResultBox<T>()
        Task.detached {
            do {
                box.store(.success(try await operation()))
            } catch {
                box.store(.failure(error))
            }
        }
        run(until: { box.isSet })
        return try box.take()
    }
}

/// Lock-guarded slot for a result produced on another thread.
/// `@unchecked Sendable` is safe because `result` is only touched while holding `lock`.
final class ResultBox<T>: @unchecked Sendable {
    private let lock = NSLock()
    private var result: Result<T, Error>?

    var isSet: Bool { lock.withLock { result != nil } }

    func store(_ value: Result<T, Error>) {
        lock.withLock { result = value }
    }

    func take() throws -> T {
        guard let result = lock.withLock({ result }) else {
            throw ToolError(code: "internal", message: "async result missing")
        }
        return try result.get()
    }
}

/// Machine-readable progress lines on stderr.
enum ProgressLine {
    private struct Count: Encodable {
        let progress: Int
        let total: Int
    }

    private struct Fraction: Encodable {
        let progress: Double
    }

    private static let decimals = 1000.0

    static func count(_ done: Int, of total: Int) {
        emit(Count(progress: done, total: total))
    }

    static func fraction(_ value: Double) {
        emit(Fraction(progress: (min(max(value, 0), 1) * decimals).rounded() / decimals))
    }

    private static func emit<T: Encodable>(_ value: T) {
        // Two plain numbers always encode; a failure here would only drop one progress line.
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        guard var data = try? encoder.encode(value) else { return }
        data.append(UInt8(ascii: "\n"))
        FileHandle.standardError.write(data)
    }
}
