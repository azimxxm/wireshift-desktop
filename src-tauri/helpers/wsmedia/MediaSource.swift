import AVFoundation
import CoreMedia
import Foundation

struct VideoTrackInfo {
    let track: AVAssetTrack
    let naturalSize: CGSize
    let transform: CGAffineTransform
    let fps: Double
    let bitrate: Double
    let timeRange: CMTimeRange
    let codec: String
    let transferFunction: String?
    let isHDR: Bool

    private static let hevcCodecs: Set<String> = ["hvc1", "hev1", "dvh1", "dvhe"]
    private static let fullTurn = 360

    var isHEVC: Bool { Self.hevcCodecs.contains(codec) }

    /// Size as displayed, after applying the track's preferredTransform.
    var displaySize: CGSize {
        let rect = CGRect(origin: .zero, size: naturalSize).applying(transform)
        return CGSize(width: abs(rect.width).rounded(), height: abs(rect.height).rounded())
    }

    /// Clockwise display rotation in degrees (0, 90, 180, 270).
    var rotation: Int {
        let degrees = Int((atan2(transform.b, transform.a) * 180 / .pi).rounded())
        return (degrees % Self.fullTurn + Self.fullTurn) % Self.fullTurn
    }

    /// preferredTransform shifted so the rotated frame starts at the origin.
    var uprightTransform: CGAffineTransform {
        let rect = CGRect(origin: .zero, size: naturalSize).applying(transform)
        return transform.concatenating(CGAffineTransform(translationX: -rect.minX, y: -rect.minY))
    }
}

struct AudioTrackInfo {
    let track: AVAssetTrack
    let codec: String
    let sampleRate: Double
    let channels: Int
    let bitrate: Double
}

/// A loaded media file. `@unchecked Sendable`: every field is set once during `load` and only read afterwards.
final class MediaSource: @unchecked Sendable {
    let url: URL
    let asset: AVURLAsset
    let duration: CMTime
    let video: VideoTrackInfo
    let audio: AudioTrackInfo?
    let metadata: [AVMetadataItem]
    let fileSize: Int64

    private init(
        url: URL, asset: AVURLAsset, duration: CMTime, video: VideoTrackInfo,
        audio: AudioTrackInfo?, metadata: [AVMetadataItem], fileSize: Int64
    ) {
        self.url = url
        self.asset = asset
        self.duration = duration
        self.video = video
        self.audio = audio
        self.metadata = metadata
        self.fileSize = fileSize
    }

    static func load(_ url: URL) async throws -> MediaSource {
        guard FileManager.default.fileExists(atPath: url.path) else {
            throw ToolError(code: "not_found", message: "No such file: \(url.path)")
        }
        let asset = AVURLAsset(url: url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: true])
        do {
            let (duration, metadata) = try await asset.load(.duration, .metadata)
            let video = try await loadVideo(asset)
            let audio = try await loadAudio(asset)
            let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
            let size = (attributes[.size] as? NSNumber)?.int64Value ?? 0
            return MediaSource(
                url: url, asset: asset, duration: duration, video: video,
                audio: audio, metadata: metadata, fileSize: size
            )
        } catch let error as ToolError {
            throw error
        } catch {
            let reason = ErrorText.describe(error)
            throw ToolError(code: "unreadable", message: "Cannot read \(url.lastPathComponent): \(reason)")
        }
    }

    private static func loadVideo(_ asset: AVURLAsset) async throws -> VideoTrackInfo {
        guard let track = try await asset.loadTracks(withMediaType: .video).first else {
            throw ToolError(code: "no_video", message: "The file has no video track.")
        }
        let (size, transform, fps, rate, formats) = try await track.load(
            .naturalSize, .preferredTransform, .nominalFrameRate, .estimatedDataRate, .formatDescriptions
        )
        let (timeRange, characteristics) = try await track.load(.timeRange, .mediaCharacteristics)
        let format = formats.first
        let transfer = format.flatMap {
            CMFormatDescriptionGetExtension($0, extensionKey: kCMFormatDescriptionExtension_TransferFunction) as? String
        }
        let hdrTransfers: Set<String> = [
            kCMFormatDescriptionTransferFunction_ITU_R_2100_HLG as String,
            kCMFormatDescriptionTransferFunction_SMPTE_ST_2084_PQ as String
        ]
        let isHDR = characteristics.contains(.containsHDRVideo) || transfer.map(hdrTransfers.contains) == true
        return VideoTrackInfo(
            track: track, naturalSize: size, transform: transform, fps: Double(fps), bitrate: Double(rate),
            timeRange: timeRange, codec: format.map(fourCC) ?? "?", transferFunction: transfer, isHDR: isHDR
        )
    }

    /// First enabled audio track (iPhones may add extra spatial-audio tracks).
    private static func loadAudio(_ asset: AVURLAsset) async throws -> AudioTrackInfo? {
        for track in try await asset.loadTracks(withMediaType: .audio) {
            let (enabled, formats, rate) = try await track.load(.isEnabled, .formatDescriptions, .estimatedDataRate)
            guard enabled, let format = formats.first else { continue }
            let description = CMAudioFormatDescriptionGetStreamBasicDescription(format)?.pointee
            return AudioTrackInfo(
                track: track, codec: fourCC(format), sampleRate: description?.mSampleRate ?? 0,
                channels: Int(description?.mChannelsPerFrame ?? 0), bitrate: Double(rate)
            )
        }
        return nil
    }

    static func fourCC(_ format: CMFormatDescription) -> String {
        let code = CMFormatDescriptionGetMediaSubType(format)
        let bytes = [24, 16, 8, 0].map { UInt8((code >> UInt32($0)) & 0xFF) }
        return (String(bytes: bytes, encoding: .ascii) ?? "?").trimmingCharacters(in: .whitespaces)
    }
}

// MARK: - probe

struct AudioSummary: Encodable {
    let codec: String
    let sampleRate: Double
    let channels: Int
    let bitrate: Int

    enum CodingKeys: String, CodingKey {
        case codec, channels, bitrate
        case sampleRate = "sample_rate"
    }
}

struct ProbeOutput: Encodable {
    let duration: Double
    let width: Int
    let height: Int
    let fps: Double
    let codec: String
    let videoBitrate: Int
    let audio: AudioSummary?
    let size: Int64
    let hdr: Bool
    let rotation: Int

    enum CodingKeys: String, CodingKey {
        case duration, width, height, fps, codec, audio, size, hdr, rotation
        case videoBitrate = "video_bitrate"
    }

    init(_ source: MediaSource) {
        let video = source.video
        duration = Rounding.places(source.duration.seconds, 3) ?? 0
        width = Int(video.displaySize.width)
        height = Int(video.displaySize.height)
        fps = Rounding.places(video.fps, 3) ?? 0
        codec = video.codec
        videoBitrate = Int(video.bitrate)
        audio = source.audio.map {
            AudioSummary(codec: $0.codec, sampleRate: $0.sampleRate, channels: $0.channels, bitrate: Int($0.bitrate))
        }
        size = source.fileSize
        hdr = video.isHDR
        rotation = video.rotation
    }

    /// Written by hand so a missing audio track is an explicit `null`.
    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(duration, forKey: .duration)
        try container.encode(width, forKey: .width)
        try container.encode(height, forKey: .height)
        try container.encode(fps, forKey: .fps)
        try container.encode(codec, forKey: .codec)
        try container.encode(videoBitrate, forKey: .videoBitrate)
        try container.encode(audio, forKey: .audio)
        try container.encode(size, forKey: .size)
        try container.encode(hdr, forKey: .hdr)
        try container.encode(rotation, forKey: .rotation)
    }
}

@MainActor
enum ProbeCommand {
    static func run(_ options: Options) throws -> ProbeOutput {
        let url = URL(fileURLWithPath: options.inPath ?? "").standardizedFileURL
        let source = try MainLoop.wait { try await MediaSource.load(url) }
        return ProbeOutput(source)
    }
}
