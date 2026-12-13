import Foundation

struct Options {
    enum Command: String {
        case list = "phone-list"
        case delete = "phone-delete"
        case analyze, probe, compress, airdrop, help
    }

    private enum Defaults {
        static let listTimeout: TimeInterval = 60
        static let deleteTimeout: TimeInterval = 120
        static let window: TimeInterval = 300
    }

    private static let allowedFlags: [Command: Set<String>] = [
        .list: ["--udid", "--timeout"],
        .delete: ["--udid", "--timeout", "--files"],
        .analyze: ["--input", "--window", "--similar", "--cache"],
        .probe: ["--in"],
        .compress: ["--in", "--out", "--preset"],
        .airdrop: ["--paths-file"]
    ]

    static let usage = """
    wsmedia - iPhone media helper (ImageCaptureCore, Vision, AVFoundation)

    USAGE:
      wsmedia phone-list   [--udid <UDID>] [--timeout <seconds, default 60>]
      wsmedia phone-delete [--udid <UDID>] --files <FOLDER/NAME>[,...] [--timeout <seconds, default 120>]
      wsmedia analyze --input <list.json> [--window <sec, default 300>] [--similar <distance, 0 = default>] [--cache <file.json>]
      wsmedia probe --in <video>
      wsmedia compress --in <video> --out <file.mp4> --preset reels|tiktok|youtube1080|youtube4k|saver
      wsmedia airdrop --paths-file <list.txt, one absolute path per line>

    stdout: one JSON document. stderr: log lines and JSON progress lines.
    Exit 0 on success, 1 on error with {"error", "code"} on stdout.
    """

    let command: Command
    var udid: String?
    var timeout: TimeInterval
    var files: [FileRequest] = []
    var input: String?
    /// analyze: JSON file with per-file Vision results kept between runs
    var cache: String?
    var window: TimeInterval = Defaults.window
    var similar: Float = 0
    var inPath: String?
    var outPath: String?
    var preset: CompressPreset?
    /// airdrop: files to send (read from --paths-file, so names with commas are fine)
    var paths: [String] = []

    static func parse(_ args: [String]) throws -> Options {
        guard let first = args.first else { throw ToolError.usage("Missing command") }
        if ["-h", "--help", "help"].contains(first) {
            return Options(command: .help, timeout: 0)
        }
        guard let command = Command(rawValue: first), command != .help else {
            throw ToolError.usage("Unknown command \"\(first)\"")
        }
        let timeout = command == .delete ? Defaults.deleteTimeout : Defaults.listTimeout
        var options = Options(command: command, timeout: timeout)
        var rest = args.dropFirst().makeIterator()
        while let flag = rest.next() {
            guard Self.allowedFlags[command]?.contains(flag) == true else {
                throw ToolError.usage("Unknown option \(flag) for \(command.rawValue)")
            }
            guard let value = rest.next() else { throw ToolError.usage("\(flag) needs a value") }
            try options.apply(flag: flag, value: value)
        }
        try options.validate()
        return options
    }

    private mutating func apply(flag: String, value: String) throws {
        switch flag {
        case "--udid": udid = value
        case "--timeout": timeout = try Self.number(value, flag: flag, allowZero: false)
        case "--files": files = FileRequest.dedupe(files + FileRequest.parseList(value))
        case "--input": input = value
        case "--cache": cache = value
        case "--window": window = try Self.number(value, flag: flag, allowZero: true)
        case "--similar": similar = Float(try Self.number(value, flag: flag, allowZero: true))
        case "--in": inPath = value
        case "--out": outPath = value
        case "--preset": preset = try Self.preset(value)
        case "--paths-file": paths = try Self.lines(of: value)
        default:
            throw ToolError.usage("Unknown option \(flag)")
        }
    }

    private func validate() throws {
        switch command {
        case .delete where files.isEmpty:
            throw ToolError.usage("phone-delete needs --files FOLDER/NAME[,FOLDER/NAME...]")
        case .analyze where input == nil:
            throw ToolError.usage("analyze needs --input <list.json>")
        case .probe where inPath == nil:
            throw ToolError.usage("probe needs --in <file>")
        case .compress where inPath == nil || outPath == nil || preset == nil:
            throw ToolError.usage("compress needs --in, --out and --preset")
        case .airdrop where paths.isEmpty:
            throw ToolError.usage("airdrop needs --paths-file <list.txt>")
        default:
            return
        }
    }

    private static func preset(_ value: String) throws -> CompressPreset {
        guard let parsed = CompressPreset(rawValue: value.lowercased()) else {
            let names = CompressPreset.allCases.map(\.rawValue).joined(separator: ", ")
            throw ToolError.usage("--preset must be one of: \(names)")
        }
        return parsed
    }

    private static func lines(of file: String) throws -> [String] {
        guard let text = try? String(contentsOfFile: file, encoding: .utf8) else {
            throw ToolError.usage("Cannot read \(file)")
        }
        return text.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
    }

    private static func number(_ value: String, flag: String, allowZero: Bool) throws -> Double {
        guard let number = Double(value), number.isFinite, allowZero ? number >= 0 : number > 0 else {
            throw ToolError.usage("\(flag) must be a \(allowZero ? "non-negative" : "positive") number")
        }
        return number
    }
}

/// One `--files` entry: "107APPLE/IMG_7875.PNG", "DCIM/107APPLE/IMG_7875.PNG" or just "IMG_7875.PNG".
struct FileRequest {
    let raw: String
    let folder: String?
    let name: String
    /// optional byte size (`FOLDER/NAME#SIZE`): tells same-named files apart
    let size: Int64?

    init?(_ raw: String) {
        let trimmed = raw.trimmingCharacters(in: .whitespaces)
        let pieces = trimmed.split(separator: "#", maxSplits: 1).map(String.init)
        let parts = (pieces.first ?? "").split(separator: "/").map(String.init)
        guard let name = parts.last else { return nil }
        self.raw = trimmed
        self.name = name
        self.folder = parts.count >= 2 ? parts[parts.count - 2] : nil
        self.size = pieces.count == 2 ? Int64(pieces[1]) : nil
    }

    static func parseList(_ list: String) -> [FileRequest] {
        list.split(separator: ",").compactMap { FileRequest(String($0)) }
    }

    static func dedupe(_ requests: [FileRequest]) -> [FileRequest] {
        var seen = Set<String>()
        return requests.filter { seen.insert($0.raw.lowercased()).inserted }
    }
}
