import AVFoundation
import CoreMedia
import Foundation

enum CompressPreset: String, CaseIterable {
    case reels, tiktok, youtube1080, youtube4k, saver
}

enum DynamicRange: String {
    case sdr, hlg
    case hdrPQ = "pq"
}

/// What the encoder will produce for one preset + source.
struct EncodePlan {
    let codec: AVVideoCodecType
    var width: Int
    var height: Int
    let fps: Double
    /// True when no frames are dropped, so the source's (variable) frame timing is preserved.
    let keepSourceTiming: Bool
    let bitrate: Int
    let range: DynamicRange
    /// encoder quality 0...1 (constant-quality mode); nil = use `bitrate`
    var quality: Double? = nil

    private static let frameScale = 1000.0

    func with(quality: Double) -> EncodePlan {
        var copy = self
        copy.quality = quality
        return copy
    }

    /// same plan rendered at another size (used to decode for the quality check)
    func resized(_ size: CGSize) -> EncodePlan {
        var copy = self
        copy.width = Int(size.width)
        copy.height = Int(size.height)
        return copy
    }

    var frameDuration: CMTime {
        CMTime(value: CMTimeValue(Self.frameScale), timescale: CMTimeScale((fps * Self.frameScale).rounded()))
    }

    var codecName: String { codec == .hevc ? "hvc1" : "avc1" }
}

enum EncodePlanner {
    private struct PresetSpec {
        let codec: AVVideoCodecType
        let box: CGSize
        let maxFPS: Double?
        let bitrate: Int?
    }

    private enum Rate {
        static let social = 8_000_000
        static let youtube1080 = 12_000_000
        static let youtube4k = 40_000_000
        static let floor = 500_000
    }

    private static let socialBox = CGSize(width: 1080, height: 1920)
    private static let fullHD = CGSize(width: 1920, height: 1080)
    private static let uhd = CGSize(width: 3840, height: 2160)
    private static let socialMaxFPS = 30.0
    private static let youtubeMaxFPS = 60.0
    private static let fallbackFPS = 30.0
    private static let saverShare = 0.45
    /// H.264 needs roughly 1.5x the bitrate of HEVC for the same quality.
    private static let h264OverHEVC = 1.5
    private static let highFPS = 40.0
    private static let highFPSBoost = 1.5
    /// HEVC bitrate caps for the saver preset by output pixel count (720p, 1080p, 1440p, 4K, above).
    private static let saverCaps: [(maxPixels: Int, bitrate: Int)] = [
        (921_600, 2_500_000), (2_073_600, 5_000_000), (3_686_400, 8_000_000),
        (8_294_400, 16_000_000), (.max, 24_000_000)
    ]

    static func plan(_ preset: CompressPreset, for source: MediaSource) -> EncodePlan {
        let video = source.video
        let display = video.displaySize
        let sourceFPS = video.fps > 0 ? video.fps : fallbackFPS
        let spec = spec(for: preset, display: display)
        let (width, height) = fit(display, inside: spec.box)
        let fps = min(sourceFPS, spec.maxFPS ?? sourceFPS)
        // HDR is not kept on purpose: the owner wants plain SDR files (and VMAF is SDR-only)
        let range: DynamicRange = preset == .saver ? .sdr : (spec.codec == .hevc ? sourceRange(video) : .sdr)
        let bitrate = bitrate(spec: spec, video: video, pixels: width * height, fps: fps)
        return EncodePlan(
            codec: spec.codec, width: width, height: height, fps: fps,
            keepSourceTiming: fps >= sourceFPS, bitrate: bitrate, range: range
        )
    }

    private static func spec(for preset: CompressPreset, display: CGSize) -> PresetSpec {
        let portrait = display.height > display.width
        switch preset {
        case .reels, .tiktok:
            return PresetSpec(codec: .h264, box: socialBox, maxFPS: socialMaxFPS, bitrate: Rate.social)
        case .youtube1080:
            let box = oriented(fullHD, portrait)
            return PresetSpec(codec: .h264, box: box, maxFPS: youtubeMaxFPS, bitrate: Rate.youtube1080)
        case .youtube4k:
            let box = oriented(uhd, portrait)
            return PresetSpec(codec: .hevc, box: box, maxFPS: youtubeMaxFPS, bitrate: Rate.youtube4k)
        case .saver:
            return PresetSpec(codec: .hevc, box: display, maxFPS: nil, bitrate: nil)
        }
    }

    private static func oriented(_ landscape: CGSize, _ portrait: Bool) -> CGSize {
        portrait ? CGSize(width: landscape.height, height: landscape.width) : landscape
    }

    /// Fits inside `box` keeping aspect ratio; never upscales; even dimensions for 4:2:0.
    static func fit(_ size: CGSize, inside box: CGSize) -> (Int, Int) {
        let scale = min(1, box.width / size.width, box.height / size.height)
        return (even(size.width * scale), even(size.height * scale))
    }

    private static func even(_ value: CGFloat) -> Int {
        max(2, Int((value / 2).rounded()) * 2)
    }

    private static func sourceRange(_ video: VideoTrackInfo) -> DynamicRange {
        guard video.isHDR else { return .sdr }
        if video.transferFunction == kCMFormatDescriptionTransferFunction_SMPTE_ST_2084_PQ as String { return .hdrPQ }
        return .hlg
    }

    /// Preset bitrate, but never more than the source carries (adjusted when going HEVC -> H.264).
    private static func bitrate(spec: PresetSpec, video: VideoTrackInfo, pixels: Int, fps: Double) -> Int {
        let source = video.bitrate
        guard let target = spec.bitrate else {
            let cap = saverCap(pixels: pixels, fps: fps)
            return max(Rate.floor, source > 0 ? min(Int(source * saverShare), cap) : cap)
        }
        guard source > 0 else { return target }
        let factor = spec.codec == .h264 && video.isHEVC ? h264OverHEVC : 1
        return max(Rate.floor, min(target, Int(source * factor)))
    }

    private static func saverCap(pixels: Int, fps: Double) -> Int {
        let base = saverCaps.first { pixels <= $0.maxPixels }?.bitrate ?? Rate.youtube4k
        return fps > highFPS ? Int(Double(base) * highFPSBoost) : base
    }
}
