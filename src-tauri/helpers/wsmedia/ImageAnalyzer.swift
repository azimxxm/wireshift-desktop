import CoreGraphics
import Foundation
import ImageIO
import Vision

/// Measurements for one thumbnail.
/// `@unchecked Sendable`: the feature print observation is immutable once Vision returns it.
struct ImageAnalysis: @unchecked Sendable {
    var aesthetic: Double?
    var utility: Bool?
    var brightness: Double?
    var sharpness: Double?
    var error: String?
    var featurePrint: VNFeaturePrintObservation?

    static func failed(_ message: String) -> ImageAnalysis {
        ImageAnalysis(error: message)
    }
}

enum ImageAnalyzer {
    static let maxPixelSize = 512
    /// Calibrated on 532 real iPhone thumbnails: burst / near-identical shots sit below these,
    /// different scenes above (revision 2: unrelated pairs 1st percentile = 0.75).
    private static let thresholdRevision2: Float = 0.45
    private static let thresholdRevision1: Float = 11.5

    static var featurePrintRevision: Int {
        if #available(macOS 14, *) { return VNGenerateImageFeaturePrintRequestRevision2 }
        return VNGenerateImageFeaturePrintRequestRevision1
    }

    static var defaultThreshold: Float {
        featurePrintRevision == VNGenerateImageFeaturePrintRequestRevision1 ? thresholdRevision1 : thresholdRevision2
    }

    static func analyze(thumbPath: String) -> ImageAnalysis {
        autoreleasepool {
            guard let image = loadThumbnail(URL(fileURLWithPath: thumbPath)) else {
                return .failed("cannot read thumbnail")
            }
            var result = ImageAnalysis()
            if let metrics = PixelMetrics.measure(image) {
                result.brightness = metrics.brightness
                result.sharpness = metrics.sharpness
            }
            do {
                try runVision(on: image, into: &result)
            } catch {
                result.error = "vision failed: \(ErrorText.describe(error))"
            }
            return result
        }
    }

    private static func runVision(on image: CGImage, into result: inout ImageAnalysis) throws {
        let printRequest = VNGenerateImageFeaturePrintRequest()
        printRequest.revision = featurePrintRevision
        var requests: [VNRequest] = [printRequest]
        let aesthetics = makeAestheticsRequest()
        if let aesthetics { requests.append(aesthetics) }

        try VNImageRequestHandler(cgImage: image, options: [:]).perform(requests)
        result.featurePrint = printRequest.results?.first
        if #available(macOS 15, *),
           let request = aesthetics as? VNCalculateImageAestheticsScoresRequest,
           let scores = request.results?.first {
            result.aesthetic = Double(scores.overallScore)
            result.utility = scores.isUtility
        }
    }

    /// Aesthetics scoring needs macOS 15; older systems report null.
    private static func makeAestheticsRequest() -> VNRequest? {
        if #available(macOS 15, *) { return VNCalculateImageAestheticsScoresRequest() }
        return nil
    }

    private static func loadThumbnail(_ url: URL) -> CGImage? {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixelSize,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    }
}

/// Brightness and sharpness from an 8-bit grayscale copy of the (at most 512 px) thumbnail.
enum PixelMetrics {
    private static let maxValue = 255.0
    private static let minSide = 3

    static func measure(_ image: CGImage) -> (brightness: Double, sharpness: Double)? {
        let width = image.width
        let height = image.height
        guard width >= minSide, height >= minSide else { return nil }
        var gray = [UInt8](repeating: 0, count: width * height)
        let drawn = gray.withUnsafeMutableBytes { buffer -> Bool in
            guard let context = CGContext(
                data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
                bytesPerRow: width, space: CGColorSpaceCreateDeviceGray(),
                bitmapInfo: CGImageAlphaInfo.none.rawValue
            ) else { return false }
            context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
            return true
        }
        guard drawn else { return nil }
        let mean = Double(gray.reduce(0) { $0 + Int($1) }) / Double(gray.count)
        return (mean / maxValue, laplacianVariance(gray, width: width, height: height))
    }

    /// Variance of the 4-neighbour Laplacian on 0...255 values - the same kernel and scale as
    /// OpenCV's `cv2.Laplacian(gray, cv2.CV_64F).var()`, so ~100+ is a sharp photo, <50 is blurry.
    private static func laplacianVariance(_ pixels: [UInt8], width: Int, height: Int) -> Double {
        var sum = 0.0
        var sumSquares = 0.0
        pixels.withUnsafeBufferPointer { buffer in
            for line in 1..<(height - 1) {
                let row = line * width
                for column in 1..<(width - 1) {
                    let index = row + column
                    let neighbours = Int(buffer[index - 1]) + Int(buffer[index + 1])
                        + Int(buffer[index - width]) + Int(buffer[index + width])
                    let value = Double(4 * Int(buffer[index]) - neighbours)
                    sum += value
                    sumSquares += value * value
                }
            }
        }
        let count = Double((width - 2) * (height - 2))
        let mean = sum / count
        return sumSquares / count - mean * mean
    }
}
