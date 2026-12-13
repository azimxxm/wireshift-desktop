import Photos
import SwiftUI
import UIKit

@main
struct CompanionApp: App {
    @StateObject private var model = CompanionModel()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            ContentView(model: model)
                .onChange(of: phase) { _, now in
                    guard now == .active else { return }
                    model.server.start()
                    // the user may have changed Photos access in Settings meanwhile
                    model.permission = PhotoLibrary.status()
                }
        }
    }
}

@MainActor
final class CompanionModel: ObservableObject {
    @Published var connected = false
    @Published var permission = PhotoLibrary.status()
    @Published var task: String?
    @Published var done = 0
    @Published var total = 0
    @Published var history: [String] = []
    let expires = Provisioning.expirationDate
    private(set) lazy var server = CommandServer(model: self)
    private var connections = 0
    private var dropTimer: Timer?
    private static let historySize = 6
    /// The Mac asks every 5 s on a fresh connection; stay "connected" between those
    private static let quietGrace: TimeInterval = 15

    init() {
        server.start()
        Self.cleanInbox()
    }

    func askPermission() async {
        permission = await PhotoLibrary.requestAccess()
    }

    func macConnected(_ on: Bool) {
        connections = max(0, connections + (on ? 1 : -1))
        dropTimer?.invalidate()
        if connections > 0 {
            setConnected(true)
            return
        }
        dropTimer = Timer.scheduledTimer(withTimeInterval: Self.quietGrace, repeats: false) { [weak self] _ in
            Task { @MainActor in
                guard let self, self.connections == 0 else { return }
                self.setConnected(false)
            }
        }
    }

    private func setConnected(_ on: Bool) {
        guard connected != on else { return }
        connected = on
        // the app has to stay on screen while the Mac works with it
        UIApplication.shared.isIdleTimerDisabled = on
    }

    func begin(_ text: String) {
        task = text
        done = 0
        total = 0
    }

    func progress(done: Int, total: Int) {
        self.done = done
        self.total = total
    }

    func finish(_ text: String) {
        task = nil
        log(text)
    }

    func log(_ text: String) {
        let time = Date().formatted(date: .omitted, time: .shortened)
        history.insert("\(time)  \(text)", at: 0)
        if history.count > Self.historySize { history.removeLast() }
    }

    /// Files moved into Photos leave the inbox; leftovers from an interrupted run are removed on launch.
    private static func cleanInbox() {
        let inbox = PhotoLibrary.documents.appendingPathComponent(Wire.inboxFolder)
        try? FileManager.default.removeItem(at: inbox)
        try? FileManager.default.createDirectory(at: inbox, withIntermediateDirectories: true)
    }
}
