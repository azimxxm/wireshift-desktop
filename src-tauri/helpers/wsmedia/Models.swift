import Foundation

/// A fatal failure, reported as `{"error": ..., "code": ...}` on stdout with exit status 1.
struct ToolError: Error {
    let code: String
    let message: String

    static let locked = ToolError(
        code: "locked",
        message: "The iPhone is locked or has not trusted this Mac. Unlock it, tap \"Trust\" if asked, and try again."
    )
    static let disconnected = ToolError(code: "disconnected", message: "The device was disconnected.")

    static func usage(_ message: String) -> ToolError {
        ToolError(code: "usage", message: "\(message). Run `wsmedia --help` for usage.")
    }
}

struct DeviceInfo: Encodable {
    let name: String
    /// `serialNumberString` exactly as ImageCaptureCore reports it.
    let serial: String
    /// Serial normalized to the libimobiledevice UDID format (e.g. "00008140-00180D9226E3001C").
    let udid: String
}

struct FileEntry: Encodable {
    let name: String
    let size: Int64
    let folder: String
    /// Name of the main file this one belongs to (Live Photo video, edit data). Omitted for normal files.
    let sidecarOf: String?

    enum CodingKeys: String, CodingKey {
        case name, size, folder
        case sidecarOf = "sidecar_of"
    }
}

struct ListOutput: Encodable {
    let device: DeviceInfo
    let files: [FileEntry]
}

struct DeleteFailure: Encodable {
    let file: String
    let error: String
}

struct DeleteOutput: Encodable {
    let deleted: [String]
    let failed: [DeleteFailure]
    let notFound: [String]

    enum CodingKeys: String, CodingKey {
        case deleted, failed
        case notFound = "not_found"
    }
}

struct ErrorOutput: Encodable {
    let error: String
    let code: String
}

enum JSONOutput {
    static func write<T: Encodable>(_ value: T) throws {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.withoutEscapingSlashes]
        var data = try encoder.encode(value)
        data.append(UInt8(ascii: "\n"))
        FileHandle.standardOutput.write(data)
    }

    static func writeError(_ error: ToolError) {
        do {
            try write(ErrorOutput(error: error.message, code: error.code))
        } catch {
            // Encoding two plain strings can't realistically fail, but stdout must stay valid JSON.
            FileHandle.standardOutput.write(Data("{\"error\":\"internal error\",\"code\":\"internal\"}\n".utf8))
        }
    }
}

/// Human-readable progress log on stderr (stdout is reserved for the JSON result).
enum Log {
    private static let start = Date()

    /// Pins the log clock to process start (the static is otherwise created on first use).
    static func begin() {
        _ = start
    }

    static func info(_ message: String) {
        let elapsed = String(format: "%.2f", Date().timeIntervalSince(start))
        FileHandle.standardError.write(Data("[wsmedia +\(elapsed)s] \(message)\n".utf8))
    }
}

enum ErrorText {
    static func describe(_ error: Error) -> String {
        let nsError = error as NSError
        return "\(nsError.localizedDescription) [\(nsError.domain) \(nsError.code)]"
    }
}
