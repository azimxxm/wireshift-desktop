import Foundation

/// One line of JSON per message, both ways. The Mac sends requests with an `id`;
/// the app answers with the same `id` and may send `{"event": "progress"}` lines in between.
enum Wire {
    static let port: UInt16 = 47125
    static let version = "1"
    /// Big files never go through this socket: the Mac writes them into Documents/Inbox over AFC.
    // not "Inbox": iOS owns Documents/Inbox and the Mac may not create it
    static let inboxFolder = "Incoming"
}

struct Request: Decodable {
    let id: Int
    let cmd: String
    var files: [ImportFile]?
    var ids: [String]?
    var items: [ReplaceItem]?
}

/// A file the Mac already copied into Documents/<name>, plus the metadata Photos should get.
struct ImportFile: Decodable {
    let name: String
    /// unix seconds
    var created: Double?
    var lat: Double?
    var lon: Double?
    var favorite: Bool?
}

/// Put the compressed `file` into Photos in place of the asset `original` (a PHAsset localIdentifier).
struct ReplaceItem: Decodable {
    let original: String
    let file: String
}

struct Failure: Encodable {
    let name: String
    let error: String
}

struct ImportedAsset: Encodable {
    let name: String
    let localId: String

    enum CodingKeys: String, CodingKey {
        case name
        case localId = "local_id"
    }
}

enum Json {
    static func line<T: Encodable>(_ value: T) -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.withoutEscapingSlashes]
        var data = (try? encoder.encode(value)) ?? Data(#"{"ok":false,"error":"encode failed"}"#.utf8)
        data.append(UInt8(ascii: "\n"))
        return data
    }

    /// Small heterogeneous replies are easier as dictionaries.
    static func line(_ dict: [String: Any]) -> Data {
        var data = (try? JSONSerialization.data(withJSONObject: dict, options: [.withoutEscapingSlashes]))
            ?? Data(#"{"ok":false,"error":"encode failed"}"#.utf8)
        data.append(UInt8(ascii: "\n"))
        return data
    }

    static func encodable<T: Encodable>(_ value: T) -> Any {
        guard let data = try? JSONEncoder().encode(value),
              let object = try? JSONSerialization.jsonObject(with: data) else { return NSNull() }
        return object
    }
}
