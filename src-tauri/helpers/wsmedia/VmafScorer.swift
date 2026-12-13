import AVFoundation
import CVmaf
import Foundation

/// VMAF of a test encode against the same part of the source (libvmaf, model vmaf_v0.6.1).
/// Both are decoded through the same upright / scaled / SDR video composition, so the score
/// only measures what compression changed. Frames are paired by index, not by timestamp:
/// iPhone timestamps drift between containers and pairing by time gave nonsense scores.
enum VmafScorer {
    struct Score {
        let mean: Double
        let worst: Double
        let frames: Int
    }

    private static let model = "vmaf_v0.6.1"
    /// every 2nd frame is plenty for picking settings and halves the cost
    private static let subsample: UInt32 = 2

    static func score(reference: AVAsset, refRange: CMTimeRange, distorted: AVAsset,
                      size: CGSize, refComposition: AVVideoComposition, distComposition: AVVideoComposition) throws -> Score {
        let refFrames = try FrameReader(asset: reference, range: refRange, composition: refComposition)
        let distFrames = try FrameReader(asset: distorted, range: nil, composition: distComposition)

        let config = VmafConfiguration(
            log_level: VMAF_LOG_LEVEL_NONE,
            n_threads: UInt32(max(2, ProcessInfo.processInfo.activeProcessorCount - 2)),
            n_subsample: subsample, cpumask: 0, gpumask: 0
        )
        var context: OpaquePointer?
        guard vmaf_init(&context, config) == 0, let context else { throw fail("vmaf_init") }
        defer { vmaf_close(context) }
        var model: OpaquePointer?
        var modelConfig = VmafModelConfig(name: "vmaf", flags: 0)
        let loaded = Self.model.withCString { vmaf_model_load(&model, &modelConfig, $0) }
        guard loaded == 0, let model else { throw fail("model \(Self.model)") }
        defer { vmaf_model_destroy(model) }
        guard vmaf_use_features_from_model(context, model) == 0 else { throw fail("features") }

        var index: UInt32 = 0
        while let ref = refFrames.next(), let dist = distFrames.next() {
            var refPicture = try picture(from: ref, size: size)
            var distPicture = try picture(from: dist, size: size)
            // libvmaf takes ownership of both pictures
            guard vmaf_read_pictures(context, &refPicture, &distPicture, index) == 0 else { throw fail("read") }
            index += 1
        }
        guard index > 1 else { throw fail("no frames to compare") }
        guard vmaf_read_pictures(context, nil, nil, 0) == 0 else { throw fail("flush") }

        var mean = 0.0
        var worst = 0.0
        // with subsampling only every n-th index has a score; pooling skips the rest
        guard vmaf_score_pooled(context, model, VMAF_POOL_METHOD_MEAN, &mean, 0, index - 1) == 0,
              vmaf_score_pooled(context, model, VMAF_POOL_METHOD_MIN, &worst, 0, index - 1) == 0
        else { throw fail("pooling") }
        return Score(mean: mean, worst: worst, frames: Int(index))
    }

    /// NV12 (bi-planar 4:2:0, 8-bit) -> planar YUV420P as libvmaf wants it.
    private static func picture(from buffer: CVPixelBuffer, size: CGSize) throws -> VmafPicture {
        var pic = VmafPicture()
        let width = UInt32(size.width), height = UInt32(size.height)
        guard vmaf_picture_alloc(&pic, VMAF_PIX_FMT_YUV420P, 8, width, height) == 0 else { throw fail("alloc") }
        CVPixelBufferLockBaseAddress(buffer, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
        guard let yBase = CVPixelBufferGetBaseAddressOfPlane(buffer, 0),
              let uvBase = CVPixelBufferGetBaseAddressOfPlane(buffer, 1) else { throw fail("pixels") }
        let yStride = CVPixelBufferGetBytesPerRowOfPlane(buffer, 0)
        let uvStride = CVPixelBufferGetBytesPerRowOfPlane(buffer, 1)
        let rows = min(Int(height), CVPixelBufferGetHeightOfPlane(buffer, 0))
        let cols = min(Int(width), CVPixelBufferGetWidthOfPlane(buffer, 0))
        let y = pic.data.0!.assumingMemoryBound(to: UInt8.self)
        for row in 0..<rows {
            memcpy(y + row * pic.stride.0, yBase + row * yStride, cols)
        }
        let u = pic.data.1!.assumingMemoryBound(to: UInt8.self)
        let v = pic.data.2!.assumingMemoryBound(to: UInt8.self)
        let chromaRows = min(Int(pic.h.1), CVPixelBufferGetHeightOfPlane(buffer, 1))
        let chromaCols = min(Int(pic.w.1), CVPixelBufferGetWidthOfPlane(buffer, 1))
        for row in 0..<chromaRows {
            let src = (uvBase + row * uvStride).assumingMemoryBound(to: UInt8.self)
            let uRow = u + row * pic.stride.1, vRow = v + row * pic.stride.2
            for col in 0..<chromaCols {
                uRow[col] = src[col * 2]
                vRow[col] = src[col * 2 + 1]
            }
        }
        return pic
    }

    private static func fail(_ step: String) -> ToolError {
        ToolError(code: "vmaf_failed", message: "Quality check failed (\(step)).")
    }
}

/// Decodes a video (or part of it) through a composition into 8-bit NV12 frames.
private final class FrameReader {
    private let reader: AVAssetReader
    private let output: AVAssetReaderVideoCompositionOutput

    init(asset: AVAsset, range: CMTimeRange?, composition: AVVideoComposition) throws {
        reader = try AVAssetReader(asset: asset)
        if let range { reader.timeRange = range }
        let tracks = asset.tracks(withMediaType: .video)
        output = AVAssetReaderVideoCompositionOutput(
            videoTracks: Array(tracks.prefix(1)),
            videoSettings: [
                kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
                kCVPixelBufferIOSurfacePropertiesKey as String: [String: Any]()
            ]
        )
        output.videoComposition = composition
        output.alwaysCopiesSampleData = false
        guard reader.canAdd(output) else { throw ToolError(code: "vmaf_failed", message: "Cannot decode for the quality check.") }
        reader.add(output)
        guard reader.startReading() else {
            throw ToolError(code: "vmaf_failed", message: "Cannot decode for the quality check: \(ErrorText.describe(reader.error ?? CocoaError(.fileReadUnknown)))")
        }
    }

    func next() -> CVPixelBuffer? {
        guard let sample = output.copyNextSampleBuffer() else { return nil }
        return CMSampleBufferGetImageBuffer(sample)
    }
}
