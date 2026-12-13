import AVFoundation
import Foundation

/// Finds the lowest encoder quality whose output still looks like the source.
///
/// A fixed bitrate either wastes space or visibly hurts quality (measured: 4K60 iPhone video at
/// 22 Mbps scored VMAF 78), and the same quality value gives very different sizes per video.
/// So: encode a few short samples at a quality, score them with VMAF, and search (interpolated
/// binary search, like ab-av1's crf-search) for the lowest value that passes.
@MainActor
enum QualitySearch {
    struct Result {
        let quality: Double
        let vmaf: Double
        let worstSample: Double
        /// video bits per second the samples needed at that quality
        let bitrate: Double
    }

    /// VMAF 95+ is the usual "can't tell them apart" mark; one weak sample may not go below 93
    static let targetMean = 95.0
    static let targetWorstSample = 93.0
    private static let lowest = 0.35
    private static let highest = 0.85
    private static let firstGuess = 0.55
    private static let step = 0.08
    /// stop once a pass and a fail are this close
    private static let precision = 0.02
    private static let maxTries = 5
    private static let sampleSeconds = 2.0
    private static let samplePositions = [0.2, 0.5, 0.8]
    /// quality is judged at phone / laptop viewing size, which is also much faster to score
    private static let scoringShortSide = 1080.0

    private struct Trial {
        let quality: Double
        let mean: Double
        let worst: Double
        let bitrate: Double
        var passed: Bool { mean >= targetMean && worst >= targetWorstSample }
    }

    static func run(source: MediaSource, plan: EncodePlan, progress: (Double) -> Void) throws -> Result {
        let ranges = sampleRanges(source)
        let work = FileManager.default.temporaryDirectory
            .appendingPathComponent("wsmedia-quality-\(ProcessInfo.processInfo.processIdentifier)")
        try FileManager.default.createDirectory(at: work, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: work) }

        var trials: [Trial] = []
        var quality = firstGuess
        for attempt in 0..<maxTries {
            progress(Double(attempt) / Double(maxTries))
            let trial = try measure(quality, source: source, plan: plan, ranges: ranges, work: work)
            trials.append(trial)
            Log.info(String(format: "quality %.2f -> VMAF %.1f (worst sample %.1f), %.1f Mbps",
                            trial.quality, trial.mean, trial.worst, trial.bitrate / 1e6))
            guard let next = nextQuality(trials) else { break }
            quality = next
        }
        progress(1)
        let best = trials.filter(\.passed).min { $0.quality < $1.quality }
            ?? trials.max { $0.quality < $1.quality }!
        return Result(quality: best.quality, vmaf: best.mean, worstSample: best.worst, bitrate: best.bitrate)
    }

    /// nil = done
    private static func nextQuality(_ trials: [Trial]) -> Double? {
        let pass = trials.filter(\.passed).min { $0.quality < $1.quality }
        let fail = trials.filter { !$0.passed }.max { $0.quality < $1.quality }
        switch (pass, fail) {
        case let (pass?, fail?):
            guard pass.quality - fail.quality > precision else { return nil }
            // aim a little above the target between the two known points
            let span = pass.mean - fail.mean
            let fraction = span > 0 ? (targetMean + 0.3 - fail.mean) / span : 0.5
            let guess = fail.quality + (pass.quality - fail.quality) * min(max(fraction, 0.2), 0.8)
            return rounded(guess)
        case let (pass?, nil):
            return pass.quality - step < lowest ? nil : rounded(pass.quality - step)
        case let (nil, fail?):
            return fail.quality + step > highest + 0.001 ? nil : rounded(min(highest, fail.quality + step))
        case (nil, nil):
            return nil
        }
    }

    private static func rounded(_ value: Double) -> Double { (value * 100).rounded() / 100 }

    private static func measure(_ quality: Double, source: MediaSource, plan: EncodePlan,
                                ranges: [CMTimeRange], work: URL) throws -> Trial {
        let trialPlan = plan.with(quality: quality)
        let scoring = scoringSize(plan)
        var weighted = 0.0, worst = Double.infinity, bytes = 0.0, seconds = 0.0, frames = 0
        for (index, range) in ranges.enumerated() {
            let file = work.appendingPathComponent("q\(Int(quality * 100))-\(index).mov")
            try? FileManager.default.removeItem(at: file)
            let job = try TranscodeJob.make(source: source, plan: trialPlan, output: file, range: range, withAudio: false)
            try CompressCommand.runJob(job, output: file)
            bytes += Double((try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? NSNumber)?.doubleValue ?? 0)
            seconds += range.duration.seconds

            let encoded = AVURLAsset(url: file)
            let score = try VmafScorer.score(
                reference: source.asset, refRange: range, distorted: encoded, size: scoring,
                refComposition: EncoderSettings.composition(source: source, plan: trialPlan.resized(scoring), range: range),
                distComposition: scaleComposition(encoded, to: scoring, plan: trialPlan)
            )
            weighted += score.mean * Double(score.frames)
            frames += score.frames
            worst = min(worst, score.mean)
            try? FileManager.default.removeItem(at: file)
        }
        let mean = frames > 0 ? weighted / Double(frames) : 0
        return Trial(quality: quality, mean: mean, worst: worst, bitrate: seconds > 0 ? bytes * 8 / seconds : 0)
    }

    /// 2-second pieces at 20 / 50 / 80 % (one piece for short clips).
    static func sampleRanges(_ source: MediaSource) -> [CMTimeRange] {
        let total = source.video.timeRange.duration.seconds
        let length = CMTime(seconds: sampleSeconds, preferredTimescale: 600)
        guard total > sampleSeconds * Double(samplePositions.count) + 1 else {
            let short = CMTime(seconds: min(total, sampleSeconds * 2), preferredTimescale: 600)
            return [CMTimeRange(start: source.video.timeRange.start, duration: short)]
        }
        return samplePositions.map { position in
            let start = source.video.timeRange.start.seconds + (total - sampleSeconds) * position
            return CMTimeRange(start: CMTime(seconds: start, preferredTimescale: 600), duration: length)
        }
    }

    private static func scoringSize(_ plan: EncodePlan) -> CGSize {
        let short = Double(min(plan.width, plan.height))
        let scale = min(1, scoringShortSide / short)
        let even = { (v: Double) in max(2, Int((v * scale / 2).rounded()) * 2) }
        return CGSize(width: even(Double(plan.width)), height: even(Double(plan.height)))
    }

    /// The encoded sample is already upright; just scale it to the scoring size.
    private static func scaleComposition(_ asset: AVAsset, to size: CGSize, plan: EncodePlan) -> AVVideoComposition {
        let composition = AVMutableVideoComposition()
        composition.renderSize = size
        composition.frameDuration = plan.frameDuration
        let colors = EncoderSettings.colorProperties(plan.range)
        composition.colorPrimaries = colors[AVVideoColorPrimariesKey]
        composition.colorTransferFunction = colors[AVVideoTransferFunctionKey]
        composition.colorYCbCrMatrix = colors[AVVideoYCbCrMatrixKey]
        guard let track = asset.tracks(withMediaType: .video).first else { return composition }
        composition.sourceTrackIDForFrameTiming = track.trackID
        let natural = track.naturalSize
        let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: track)
        layer.setTransform(CGAffineTransform(scaleX: size.width / natural.width, y: size.height / natural.height), at: .zero)
        let instruction = AVMutableVideoCompositionInstruction()
        instruction.timeRange = CMTimeRange(start: .zero, duration: asset.duration)
        instruction.layerInstructions = [layer]
        composition.instructions = [instruction]
        return composition
    }
}
