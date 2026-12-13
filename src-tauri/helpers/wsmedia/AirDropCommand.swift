import AppKit
import Foundation

struct AirDropOutput: Encodable {
    let sent: Bool
    let files: Int
    let error: String?
}

/// Opens the system AirDrop sheet with the given files. Videos sent to an iPhone this way land
/// in its Photos library, which nothing over USB can do.
@MainActor
enum AirDropCommand {
    /// The user has to pick the phone and big files take a while, so wait long.
    private static let timeout: TimeInterval = 3600

    static func run(_ options: Options) throws -> AirDropOutput {
        let urls = try fileURLs(options.paths)
        guard let service = NSSharingService(named: .sendViaAirDrop) else {
            throw ToolError(code: "airdrop_unavailable", message: "AirDrop is not available on this Mac.")
        }
        guard service.canPerform(withItems: urls) else {
            throw ToolError(code: "airdrop_unavailable", message: "AirDrop can't send these files. Is Wi-Fi and Bluetooth on?")
        }
        // the sheet needs a running app; .accessory keeps the helper out of the Dock
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)
        app.activate(ignoringOtherApps: true)

        let watcher = ShareWatcher()
        service.delegate = watcher
        service.perform(withItems: urls)
        Log.info("AirDrop sheet opened with \(urls.count) file(s)")

        let deadline = Date().addingTimeInterval(timeout)
        MainLoop.run(until: { watcher.result != nil || Date() > deadline })
        guard let result = watcher.result else {
            throw ToolError(code: "timeout", message: "AirDrop was not finished in time.")
        }
        switch result {
        case .success:
            return AirDropOutput(sent: true, files: urls.count, error: nil)
        case .failure(let error):
            return AirDropOutput(sent: false, files: urls.count, error: ErrorText.describe(error))
        }
    }

    private static func fileURLs(_ paths: [String]) throws -> [URL] {
        guard !paths.isEmpty else { throw ToolError.usage("airdrop needs --paths-file <list.txt>") }
        return try paths.map { path in
            guard FileManager.default.fileExists(atPath: path) else {
                throw ToolError(code: "not_found", message: "No such file: \(path)")
            }
            return URL(fileURLWithPath: path)
        }
    }
}

/// NSSharingService reports the outcome on the main thread.
@MainActor
private final class ShareWatcher: NSObject, NSSharingServiceDelegate {
    var result: Result<Void, Error>?

    func sharingService(_ sharingService: NSSharingService, didShareItems items: [Any]) {
        result = .success(())
    }

    func sharingService(_ sharingService: NSSharingService, didFailToShareItems items: [Any], error: Error) {
        result = .failure(error)
    }
}
