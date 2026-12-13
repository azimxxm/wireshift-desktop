import AVFoundation
import Foundation

struct CompressOutput: Encodable {
    let out: String
    let size: Int64
    let duration: Double
    let width: Int
    let height: Int
    let codec: String
    /// VMAF of the quality-check samples (saver preset)
    var vmaf: Double? = nil
    /// set when the video was left alone: slomo | cinematic | no_saving
    var skipped: String? = nil

    static func skip(_ reason: String) -> CompressOutput {
        var output = CompressOutput(out: "", size: 0, duration: 0, width: 0, height: 0, codec: "")
        output.skipped = reason
        return output
    }
}

@MainActor
enum CompressCommand {
    private static let progressInterval: TimeInterval = 0.25
    /// share of the progress bar the quality search takes
    private static let searchShare = 0.25
    /// slow-motion is recorded at 120/240 fps; re-encoding flattens the slow part
    private static let slowMotionFPS = 100.0
    /// the result has to be clearly smaller to be worth replacing the original
    private static let maxKeptShare = 0.8

    static func run(_ options: Options) throws -> CompressOutput {
        guard let inPath = options.inPath, let outPath = options.outPath, let preset = options.preset else {
            throw ToolError.usage("compress needs --in, --out and --preset")
        }
        let input = URL(fileURLWithPath: inPath).standardizedFileURL
        let output = URL(fileURLWithPath: outPath).standardizedFileURL
        guard input.path != output.path else { throw ToolError.usage("--out must be a different file than --in") }

        let source = try MainLoop.wait { try await MediaSource.load(input) }
        var plan = EncodePlanner.plan(preset, for: source)
        var vmaf: Double?
        if preset == .saver {
            if let reason = specialKind(source) {
                Log.info("left alone: \(reason)")
                return .skip(reason)
            }
            let found = try QualitySearch.run(source: source, plan: plan) { ProgressLine.fraction($0 * searchShare) }
            let sourceRate = source.video.bitrate
            if sourceRate > 0, found.bitrate > sourceRate * maxKeptShare {
                Log.info(String(format: "no real saving: %.1f of %.1f Mbps needed", found.bitrate / 1e6, sourceRate / 1e6))
                return .skip("no_saving")
            }
            plan = plan.with(quality: found.quality)
            vmaf = found.vmaf
        }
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
        try runJob(job, output: output, progressFrom: preset == .saver ? searchShare : 0)
        Log.info("encoded in \(String(format: "%.2f", Date().timeIntervalSince(started)))s")
        var result = try summarize(output)
        result.vmaf = vmaf.map { ($0 * 10).rounded() / 10 }
        return result
    }

    /// Videos whose special parts a plain re-encode would destroy.
    private static func specialKind(_ source: MediaSource) -> String? {
        if source.video.fps >= slowMotionFPS { return "slomo" }
        // Cinematic mode stores a second (disparity) video track
        if source.asset.tracks(withMediaType: .video).count > 1 { return "cinematic" }
        return nil
    }

    /// `progressFrom`: where this job starts on the bar; nil = print no progress (samples).
    static func runJob(_ job: TranscodeJob, output: URL, progressFrom: Double? = nil) throws {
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
            if let from = progressFrom { ProgressLine.fraction(from + job.progress * (1 - from)) }
        })
        switch job.state {
        case .finished, .running:
            if progressFrom != nil { ProgressLine.fraction(1) }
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
