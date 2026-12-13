import AVFoundation
import CoreMedia
import Foundation
import VideoToolbox

enum EncoderSettings {
    private static let keyframeSeconds = 2.0
    private static let audioBitrate = 128_000
    private static let supportedSampleRates: Set<Double> = [44_100, 48_000]
    private static let fallbackSampleRate = 48_000.0
    private static let maxAudioChannels = 2
    private static let pcmBitDepth = 16

    static func colorProperties(_ range: DynamicRange) -> [String: String] {
        switch range {
        case .sdr:
            return [
                AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
                AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
                AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2
            ]
        case .hlg, .hdrPQ:
            return [
                AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_2020,
                AVVideoTransferFunctionKey: range == .hlg
                    ? AVVideoTransferFunction_ITU_R_2100_HLG : AVVideoTransferFunction_SMPTE_ST_2084_PQ,
                AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_2020
            ]
        }
    }

    /// 8-bit for SDR output, 10-bit when HDR is kept.
    static func pixelFormat(_ range: DynamicRange) -> OSType {
        range == .sdr
            ? kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange
            : kCVPixelFormatType_420YpCbCr10BiPlanarVideoRange
    }

    static func video(_ plan: EncodePlan) -> [String: Any] {
        var compression: [String: Any] = [
            AVVideoExpectedSourceFrameRateKey: plan.fps.rounded(),
            AVVideoMaxKeyFrameIntervalKey: max(1, Int((plan.fps * keyframeSeconds).rounded()))
        ]
        if let quality = plan.quality {
            // constant quality (Apple Silicon hardware encoder); the search picked the value
            compression[AVVideoQualityKey] = quality
        } else {
            compression[AVVideoAverageBitRateKey] = plan.bitrate
        }
        if plan.codec == .h264 {
            compression[AVVideoProfileLevelKey] = AVVideoProfileLevelH264HighAutoLevel
            compression[AVVideoH264EntropyModeKey] = AVVideoH264EntropyModeCABAC
        } else {
            let profile = plan.range == .sdr
                ? kVTProfileLevel_HEVC_Main_AutoLevel
                : kVTProfileLevel_HEVC_Main10_AutoLevel
            compression[AVVideoProfileLevelKey] = profile as String
        }
        return [
            AVVideoCodecKey: plan.codec,
            AVVideoWidthKey: plan.width,
            AVVideoHeightKey: plan.height,
            AVVideoCompressionPropertiesKey: compression,
            AVVideoColorPropertiesKey: colorProperties(plan.range),
            AVVideoEncoderSpecificationKey: [
                kVTVideoEncoderSpecification_EnableHardwareAcceleratedVideoEncoder as String: true
            ]
        ]
    }

    static func audioFormat(for audio: AudioTrackInfo) -> (rate: Double, channels: Int) {
        let rate = supportedSampleRates.contains(audio.sampleRate) ? audio.sampleRate : fallbackSampleRate
        return (rate, min(max(audio.channels, 1), maxAudioChannels))
    }

    static func audioPCM(rate: Double, channels: Int) -> [String: Any] {
        [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVSampleRateKey: rate,
            AVNumberOfChannelsKey: channels,
            AVChannelLayoutKey: channelLayout(channels),
            AVLinearPCMBitDepthKey: pcmBitDepth,
            AVLinearPCMIsFloatKey: false,
            AVLinearPCMIsBigEndianKey: false,
            AVLinearPCMIsNonInterleaved: false
        ]
    }

    static func audioAAC(rate: Double, channels: Int) -> [String: Any] {
        [
            AVFormatIDKey: kAudioFormatMPEG4AAC,
            AVSampleRateKey: rate,
            AVNumberOfChannelsKey: channels,
            AVChannelLayoutKey: channelLayout(channels),
            AVEncoderBitRateKey: audioBitrate
        ]
    }

    private static func channelLayout(_ channels: Int) -> Data {
        var layout = AudioChannelLayout()
        layout.mChannelLayoutTag = channels == 1 ? kAudioChannelLayoutTag_Mono : kAudioChannelLayoutTag_Stereo
        return withUnsafeBytes(of: &layout) { Data($0) }
    }

    /// Rotation + scaling + frame rate + color conversion (HDR -> SDR tone mapping when the target is SDR).
    static func composition(source: MediaSource, plan: EncodePlan, range: CMTimeRange) -> AVMutableVideoComposition {
        let video = source.video
        let composition = AVMutableVideoComposition()
        composition.renderSize = CGSize(width: plan.width, height: plan.height)
        composition.frameDuration = plan.frameDuration
        if plan.keepSourceTiming { composition.sourceTrackIDForFrameTiming = video.track.trackID }
        let colors = colorProperties(plan.range)
        composition.colorPrimaries = colors[AVVideoColorPrimariesKey]
        composition.colorTransferFunction = colors[AVVideoTransferFunctionKey]
        composition.colorYCbCrMatrix = colors[AVVideoYCbCrMatrixKey]

        let display = video.displaySize
        let scale = CGAffineTransform(
            scaleX: CGFloat(plan.width) / display.width, y: CGFloat(plan.height) / display.height
        )
        let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: video.track)
        layer.setTransform(video.uprightTransform.concatenating(scale), at: .zero)
        let instruction = AVMutableVideoCompositionInstruction()
        instruction.timeRange = range
        instruction.layerInstructions = [layer]
        composition.instructions = [instruction]
        return composition
    }

    /// Keys that would describe the old file wrongly after re-encoding.
    private static let droppedMetadata: Set<AVMetadataIdentifier> = [
        AVMetadataIdentifier(rawValue: "mdta/com.apple.quicktime.full-frame-rate-playback-intent")
    ]

    /// Everything the source carries (date, location, make/model, software…). The output is a
    /// QuickTime .mov, so the Apple keys survive as they are.
    static func metadata(from items: [AVMetadataItem]) -> [AVMetadataItem] {
        items.filter { item in item.identifier.map { !droppedMetadata.contains($0) } ?? true }
    }
}
