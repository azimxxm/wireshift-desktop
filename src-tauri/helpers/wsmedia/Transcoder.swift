import AVFoundation
import Foundation

/// AVAssetReader -> AVAssetWriter pipeline.
/// Thread-safety (`@unchecked Sendable`): everything is configured before `start()`; afterwards each
/// track is pumped on its own serial queue (AVAssetWriterInput's API requires a DispatchQueue) and
/// the shared fields `state`, `openTracks` and `videoSeconds` are only touched while holding `lock`.
final class TranscodeJob: @unchecked Sendable {
    enum State: Equatable {
        case running, finished, canceled
        case failed(String)
    }

    private enum Track {
        case video, audio
    }

    private struct Endpoint {
        let output: AVAssetReaderOutput
        let input: AVAssetWriterInput
    }

    private let reader: AVAssetReader
    private let writer: AVAssetWriter
    private let video: Endpoint
    private let audio: Endpoint?
    private let duration: Double
    private let lock = NSLock()
    private var currentState = State.running
    private var openTracks = 0
    private var videoSeconds = 0.0
    fileprivate(set) var sessionStart = CMTime.zero
    private static let maxRunningProgress = 0.99

    private init(reader: AVAssetReader, writer: AVAssetWriter, video: Endpoint, audio: Endpoint?, duration: Double) {
        self.reader = reader
        self.writer = writer
        self.video = video
        self.audio = audio
        self.duration = duration
    }

    /// `range`: only that part (quality-check samples); `withAudio`: false for samples.
    static func make(
        source: MediaSource, plan: EncodePlan, output: URL, range part: CMTimeRange? = nil, withAudio: Bool = true
    ) throws -> TranscodeJob {
        let reader = try AVAssetReader(asset: source.asset)
        let writer = try AVAssetWriter(outputURL: output, fileType: output.pathExtension.lowercased() == "mp4" ? .mp4 : .mov)
        let range = part ?? CMTimeRange(start: .zero, end: source.video.timeRange.end)
        reader.timeRange = range

        let videoOutput = AVAssetReaderVideoCompositionOutput(
            videoTracks: [source.video.track],
            videoSettings: [
                kCVPixelBufferPixelFormatTypeKey as String: EncoderSettings.pixelFormat(plan.range),
                kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any]()
            ]
        )
        videoOutput.videoComposition = EncoderSettings.composition(source: source, plan: plan, range: range)
        videoOutput.alwaysCopiesSampleData = false
        var settings = EncoderSettings.video(plan)
        if plan.quality != nil, !writer.canApply(outputSettings: settings, forMediaType: .video) {
            // older Macs: no constant-quality mode, fall back to the planned bitrate
            Log.info("encoder has no quality mode - using \(plan.bitrate / 1000) kbps")
            var fallback = plan
            fallback.quality = nil
            settings = EncoderSettings.video(fallback)
        }
        let videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
        videoInput.expectsMediaDataInRealTime = false
        guard reader.canAdd(videoOutput), writer.canAdd(videoInput) else {
            throw ToolError(code: "encode_failed", message: "The video encoder rejected these settings.")
        }
        reader.add(videoOutput)
        writer.add(videoInput)

        let audio = withAudio ? attachAudio(source.audio, reader: reader, writer: writer) : nil
        writer.shouldOptimizeForNetworkUse = true
        writer.metadata = EncoderSettings.metadata(from: source.metadata)
        let video = Endpoint(output: videoOutput, input: videoInput)
        let seconds = range.duration.seconds
        let job = TranscodeJob(reader: reader, writer: writer, video: video, audio: audio, duration: seconds)
        job.sessionStart = range.start
        return job
    }

    /// Audio is copied as it is (no quality loss, keeps all channels). If the container can't take
    /// it, AAC 128 kbps; audio that can't be converted is dropped with a log line instead of failing.
    private static func attachAudio(
        _ audio: AudioTrackInfo?, reader: AVAssetReader, writer: AVAssetWriter
    ) -> Endpoint? {
        guard let audio else { return nil }
        if let format = (audio.track.formatDescriptions as? [CMFormatDescription])?.first {
            let output = AVAssetReaderTrackOutput(track: audio.track, outputSettings: nil)
            let input = AVAssetWriterInput(mediaType: .audio, outputSettings: nil, sourceFormatHint: format)
            input.expectsMediaDataInRealTime = false
            if reader.canAdd(output), writer.canAdd(input) {
                reader.add(output)
                writer.add(input)
                return Endpoint(output: output, input: input)
            }
        }
        let format = EncoderSettings.audioFormat(for: audio)
        let output = AVAssetReaderTrackOutput(
            track: audio.track, outputSettings: EncoderSettings.audioPCM(rate: format.rate, channels: format.channels)
        )
        output.alwaysCopiesSampleData = false
        let input = AVAssetWriterInput(
            mediaType: .audio, outputSettings: EncoderSettings.audioAAC(rate: format.rate, channels: format.channels)
        )
        input.expectsMediaDataInRealTime = false
        guard reader.canAdd(output), writer.canAdd(input) else {
            Log.info("audio track (\(audio.codec)) can't be converted - writing video only")
            return nil
        }
        reader.add(output)
        writer.add(input)
        return Endpoint(output: output, input: input)
    }

    // MARK: - Running

    var state: State { lock.withLock { currentState } }
    var isDone: Bool { state != .running }

    var progress: Double {
        let seconds = lock.withLock { videoSeconds }
        guard duration > 0 else { return 0 }
        return min(seconds / duration, Self.maxRunningProgress)
    }

    func start() throws {
        guard writer.startWriting() else {
            throw ToolError(code: "encode_failed", message: "Cannot start writing: \(Self.describe(writer.error))")
        }
        guard reader.startReading() else {
            writer.cancelWriting()
            throw ToolError(code: "encode_failed", message: "Cannot read the source: \(Self.describe(reader.error))")
        }
        writer.startSession(atSourceTime: sessionStart)
        lock.withLock { openTracks = audio == nil ? 1 : 2 }
        pump(.video)
        if audio != nil { pump(.audio) }
    }

    func cancel() {
        guard transition(to: .canceled) else { return }
        reader.cancelReading()
        writer.cancelWriting()
    }

    private func endpoint(_ track: Track) -> Endpoint? {
        track == .video ? video : audio
    }

    private func pump(_ track: Track) {
        guard let endpoint = endpoint(track) else { return }
        let queue = DispatchQueue(label: "wsmedia.\(track)")
        endpoint.input.requestMediaDataWhenReady(on: queue) { [weak self] in
            self?.drain(track)
        }
    }

    /// Moves samples while the writer wants more; marks the track finished at the end of the source.
    private func drain(_ track: Track) {
        guard let endpoint = endpoint(track) else { return }
        while endpoint.input.isReadyForMoreMediaData {
            guard state == .running else { return }
            guard let sample = endpoint.output.copyNextSampleBuffer() else {
                endpoint.input.markAsFinished()
                trackFinished()
                return
            }
            if track == .video {
                let seconds = CMSampleBufferGetPresentationTimeStamp(sample).seconds - sessionStart.seconds
                lock.withLock { videoSeconds = max(videoSeconds, seconds) }
            }
            guard endpoint.input.append(sample) else {
                fail("Writing \(track) failed: \(Self.describe(writer.error))")
                return
            }
        }
    }

    private func trackFinished() {
        if reader.status == .failed {
            fail("Reading the source failed: \(Self.describe(reader.error))")
            return
        }
        let allDone = lock.withLock { () -> Bool in
            openTracks -= 1
            return openTracks == 0
        }
        guard allDone else { return }
        writer.finishWriting { [weak self] in
            guard let self else { return }
            if writer.status == .completed {
                _ = transition(to: .finished)
            } else {
                fail("Finishing the file failed: \(Self.describe(writer.error))")
            }
        }
    }

    private func fail(_ message: String) {
        guard transition(to: .failed(message)) else { return }
        reader.cancelReading()
        if writer.status == .writing { writer.cancelWriting() }
    }

    /// Moves out of `.running` exactly once; returns false if another outcome already won.
    private func transition(to next: State) -> Bool {
        lock.withLock {
            guard currentState == .running else { return false }
            currentState = next
            return true
        }
    }

    private static func describe(_ error: Error?) -> String {
        error.map(ErrorText.describe) ?? "unknown error"
    }
}

/// Delivers SIGTERM / SIGINT as a callback on the main queue. A DispatchSource is the safe way
/// to observe signals (a raw C handler can't capture state).
@MainActor
final class SignalTrap {
    private var sources: [DispatchSourceSignal] = []
    private let signals: [Int32]

    init(_ signals: [Int32], handler: @escaping @Sendable () -> Void) {
        self.signals = signals
        for number in signals {
            signal(number, SIG_IGN)
            let source = DispatchSource.makeSignalSource(signal: number, queue: .main)
            source.setEventHandler(handler: handler)
            source.resume()
            sources.append(source)
        }
    }

    func cancel() {
        sources.forEach { $0.cancel() }
        signals.forEach { signal($0, SIG_DFL) }
    }
}
