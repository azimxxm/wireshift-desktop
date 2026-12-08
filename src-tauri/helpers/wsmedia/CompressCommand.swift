import AVFoundation
import Foundation

struct CompressOutput: Encodable {
    let out: String
    let size: Int64
    let duration: Double
    let width: Int
    let height: Int
    let codec: String
}

@MainActor
enum CompressCommand {
    private static let progressInterval: TimeInterval = 0.25

    static func run(_ options: Options) throws -> CompressOutput {
        guard let inPath = options.inPath, let outPath = options.outPath, let preset = options.preset else {
            throw ToolError.usage("compress needs --in, --out and --preset")
        }
        let input = URL(fileURLWithPath: inPath).standardizedFileURL
        let output = URL(fileURLWithPath: outPath).standardizedFileURL
        guard input.path != output.path else { throw ToolError.usage("--out must be a different file than --in") }

        let source = try MainLoop.wait { try await MediaSource.load(input) }
        let plan = EncodePlanner.plan(preset, for: source)
        let display = source.video.displaySize
        Log.info(
            "\(preset.rawValue): \(source.video.codec) \(Int(display.width))x\(Int(display.height))"
                + " -> \(plan.codecName) \(plan.width)x\(plan.height) @ \(Rounding.places(plan.fps, 2) ?? 0) fps,"
                + " \(plan.bitrate / 1000) kbps, \(plan.range.rawValue)"
        )
        if FileManager.default.fileExists(atPath: output.path) {
            try FileManager.default.removeItem(at: output)
        }
        let job = try TranscodeJob.make(source: source, plan: plan, output: output)
        let trap = SignalTrap([SIGTERM, SIGINT]) {
            Log.info("signal received - canceling")
            job.cancel()
        }
        defer { trap.cancel() }
        let started = Date()
        try runJob(job, output: output)
        Log.info("encoded in \(String(format: "%.2f", Date().timeIntervalSince(started)))s")
        return try summarize(output)
    }

    private static func runJob(_ job: TranscodeJob, output: URL) throws {
        do {
            try job.start()
        } catch {
            removePartial(output)
            throw error
        }
        var lastReport = Date.distantPast
        MainLoop.run(until: { job.isDone }, onTick: {
            guard Date().timeIntervalSince(lastReport) >= progressInterval else { return }
            lastReport = Date()
            ProgressLine.fraction(job.progress)
        })
        switch job.state {
        case .finished, .running:
            ProgressLine.fraction(1)
        case .canceled:
            removePartial(output)
            throw ToolError(code: "canceled", message: "Compression was canceled.")
        case .failed(let message):
            removePartial(output)
            throw ToolError(code: "encode_failed", message: message)
        }
    }

    private static func summarize(_ output: URL) throws -> CompressOutput {
        let result = try MainLoop.wait { try await MediaSource.load(output) }
        let probe = ProbeOutput(result)
        return CompressOutput(
            out: output.path, size: result.fileSize, duration: probe.duration,
            width: probe.width, height: probe.height, codec: probe.codec
        )
    }

    private static func removePartial(_ output: URL) {
        guard FileManager.default.fileExists(atPath: output.path) else { return }
        do {
            try FileManager.default.removeItem(at: output)
            Log.info("removed partial output \(output.path)")
        } catch {
            Log.info("could not remove partial output \(output.path): \(ErrorText.describe(error))")
        }
    }
}
