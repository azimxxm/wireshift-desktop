import Foundation
import ImageCaptureCore

/// A file in the phone's camera catalog.
struct CatalogEntry {
    let file: ICCameraFile
    let name: String
    let folder: String
    let size: Int64
    /// Main file this one is attached to (Live Photo video, edit data), if it is a sidecar.
    let parent: ICCameraFile?
    let sidecars: [ICCameraFile]

    var key: String { Self.key(folder: folder, name: name) }

    static func key(folder: String, name: String) -> String {
        "\(folder)/\(name)".lowercased()
    }
}

/// Finds the USB iPhone through ImageCaptureCore, opens a session and reads its catalog.
/// All state lives on the main actor; ImageCaptureCore calls the delegates on the main thread.
@MainActor
final class PhoneSession: NSObject {
    private enum Timing {
        static let tick: TimeInterval = 0.1
        static let enumerationGrace: TimeInterval = 0.75
        static let settleWithoutEnumeration: TimeInterval = 3
        static let deviceWait: TimeInterval = 10
        static let closeWait: TimeInterval = 3
        static let quietAfterUnlock: TimeInterval = 2
        static let keepAlive: TimeInterval = 1
        static let lockedRetry: TimeInterval = 3
    }

    private struct OpenFailure {
        let code: Int
        let text: String
    }
    private static let fullCatalogPercent = 100

    private let browser = ICDeviceBrowser()
    private let rawUDID: String?
    private let startedAt = Date()
    private var keepAliveTimer: Timer?
    private var cameras: [ICCameraDevice] = []
    private var enumeratedAt: Date?
    private(set) var camera: ICCameraDevice?
    private var sessionOpened = false
    private var sessionClosed = false
    private var sessionError: OpenFailure?
    private var catalogReady = false
    private var restrictionLiftedAt: Date?
    private var lastCatalogChange = Date()
    private var deviceRemoved = false
    private(set) var removedItems = Set<ObjectIdentifier>()

    init(udid: String?) {
        rawUDID = udid
        super.init()
    }

    // MARK: - Connect

    func connect(deadline: Date) throws -> ICCameraDevice {
        // A timer keeps the run loop from returning instantly when nothing else is scheduled yet.
        let timer = Timer(timeInterval: Timing.keepAlive, repeats: true) { _ in }
        RunLoop.main.add(timer, forMode: .default)
        keepAliveTimer = timer

        browser.delegate = self
        let mask = ICDeviceTypeMask.camera.rawValue | ICDeviceLocationTypeMask.local.rawValue
        browser.browsedDeviceTypeMask = ICDeviceTypeMask(rawValue: mask) ?? .camera
        browser.start()

        let deviceDeadline = min(deadline, Date().addingTimeInterval(Timing.deviceWait))
        _ = spin(until: deviceDeadline) { self.selectionSettled }
        let picked = try selectCamera()
        Log.info("using \(Self.describe(picked))")
        camera = picked
        try openSession(on: picked, deadline: deadline)
        return picked
    }

    private var selectionSettled: Bool {
        if rawUDID != nil { return matchingCamera() != nil }
        guard !cameras.isEmpty else { return false }
        if let enumeratedAt {
            return Date().timeIntervalSince(enumeratedAt) >= Timing.enumerationGrace
        }
        return Date().timeIntervalSince(startedAt) >= Timing.settleWithoutEnumeration
    }

    private func matchingCamera() -> ICCameraDevice? {
        guard let rawUDID else { return nil }
        return cameras.first { camera in
            Self.identifiers(of: camera).contains { Self.sameDevice($0, rawUDID) }
        }
    }

    private func selectCamera() throws -> ICCameraDevice {
        let seen = cameras.isEmpty ? "none" : cameras.map(Self.describe).joined(separator: "; ")
        if let rawUDID {
            if let match = matchingCamera() { return match }
            throw ToolError(
                code: "device_not_found",
                message: "No USB iPhone/iPad with UDID \(rawUDID) is visible to ImageCaptureCore (seen: \(seen))."
            )
        }
        switch cameras.count {
        case 0:
            throw ToolError(
                code: "no_device",
                message: "No iPhone/iPad found over USB. Connect it with a cable, unlock it and tap \"Trust\" if asked."
            )
        case 1:
            return cameras[0]
        default:
            throw ToolError(
                code: "multiple_devices",
                message: "\(cameras.count) camera devices are connected (\(seen)); pass --udid to pick one."
            )
        }
    }

    /// Opens the session; while the phone is passcode-locked, keeps retrying until it is unlocked or time runs out.
    private func openSession(on camera: ICCameraDevice, deadline: Date) throws {
        camera.delegate = self
        var warnedLocked = false
        while true {
            sessionError = nil
            restrictionLiftedAt = nil
            camera.requestOpenSession()
            let answered = spin(until: deadline) {
                self.sessionOpened || self.sessionError != nil || self.deviceRemoved
            }
            if sessionOpened { return }
            if deviceRemoved { throw ToolError.disconnected }
            guard answered, let failure = sessionError else {
                throw ToolError(code: "timeout", message: "Timed out opening a session with the device.")
            }
            guard failure.code == ICReturn.Code.deviceIsPasscodeLocked.rawValue else {
                throw Self.openError(failure)
            }
            if !warnedLocked {
                Log.info("iPhone is locked - unlock it (and tap \"Trust\" if asked); retrying until timeout")
                warnedLocked = true
            }
            let retryAt = min(deadline, Date().addingTimeInterval(Timing.lockedRetry))
            _ = spin(until: retryAt) { self.restrictionLiftedAt != nil || self.deviceRemoved }
            if Date() >= deadline { throw ToolError.locked }
        }
    }

    private static func openError(_ failure: OpenFailure) -> ToolError {
        if failure.code == ICReturnConnectionError.Code.notAuthorizedToOpenDevice.rawValue {
            return ToolError(
                code: "not_authorized",
                message: "macOS did not allow opening the device (\(failure.text)). "
                    + "Check System Settings > Privacy & Security."
            )
        }
        return ToolError(code: "session_failed", message: "Could not open the device: \(failure.text)")
    }

    // MARK: - Catalog

    func waitForCatalog(deadline: Date) throws {
        guard let camera else { return }
        var warnedLocked = false
        let done = spin(until: deadline) {
            if self.deviceRemoved { return true }
            if camera.isAccessRestrictedAppleDevice {
                if !warnedLocked {
                    Log.info("device is locked or not trusted - waiting for unlock / \"Trust\" on the phone")
                    warnedLocked = true
                }
                return false
            }
            return self.catalogReady || self.catalogSettledAfterUnlock(camera)
        }
        if deviceRemoved { throw ToolError.disconnected }
        if camera.isAccessRestrictedAppleDevice { throw ToolError.locked }
        if !done {
            let percent = camera.contentCatalogPercentCompleted
            throw ToolError(code: "timeout", message: "Timed out reading the photo catalog (\(percent)% done).")
        }
    }

    /// After an unlock the "ready" callback may not repeat, so accept a full and quiet catalog instead.
    private func catalogSettledAfterUnlock(_ camera: ICCameraDevice) -> Bool {
        guard restrictionLiftedAt != nil, camera.contentCatalogPercentCompleted >= Self.fullCatalogPercent else {
            return false
        }
        return Date().timeIntervalSince(lastCatalogChange) >= Timing.quietAfterUnlock
    }

    /// Every file on the device: media files, anything else in the folder tree, and sidecars.
    func catalog() -> [CatalogEntry] {
        guard let camera else { return [] }
        var files: [ICCameraFile] = []
        var seen = Set<ObjectIdentifier>()
        func collect(_ items: [ICCameraItem]?) {
            for item in items ?? [] {
                if let folder = item as? ICCameraFolder {
                    collect(folder.contents)
                } else if let file = item as? ICCameraFile, seen.insert(ObjectIdentifier(file)).inserted {
                    files.append(file)
                    collect(file.sidecarFiles)
                }
            }
        }
        collect(camera.mediaFiles)
        collect(camera.contents)

        var parentOf: [ObjectIdentifier: ICCameraFile] = [:]
        for file in files {
            for sidecar in file.sidecarFiles ?? [] { parentOf[ObjectIdentifier(sidecar)] = file }
        }
        return files.map { file in
            let parent = parentOf[ObjectIdentifier(file)]
            return CatalogEntry(
                file: file,
                name: file.name ?? "",
                folder: file.parentFolder?.name ?? parent?.parentFolder?.name ?? "",
                size: Int64(file.fileSize),
                parent: parent,
                sidecars: (file.sidecarFiles ?? []).compactMap { $0 as? ICCameraFile }
            )
        }
    }

    // MARK: - Delete

    /// Asks the device to delete `files`; returns false if the device didn't answer before the deadline.
    func delete(_ files: [ICCameraFile], ledger: DeleteLedger, deadline: Date) -> Bool {
        guard let camera, !files.isEmpty else { return true }
        Log.info("device capabilities: \(camera.capabilities.joined(separator: ", "))")
        Log.info("requesting deletion of \(files.count) file(s)")
        // The completion blocks run on an arbitrary queue, so they only touch the lock-guarded ledger.
        _ = camera.requestDeleteFiles(
            files,
            deleteFailed: { @Sendable failures in
                for (reason, item) in failures { ledger.recordFailure(item, reason: reason.rawValue) }
            },
            completion: { @Sendable result, error in
                ledger.complete(result: result, error: error)
            }
        )
        return spin(until: deadline) { ledger.isFinished || self.deviceRemoved }
    }

    // MARK: - Close

    func close() {
        if let camera, sessionOpened, !deviceRemoved {
            camera.requestCloseSession()
            _ = spin(until: Date().addingTimeInterval(Timing.closeWait)) { self.sessionClosed || self.deviceRemoved }
        }
        browser.stop()
        browser.delegate = nil
        keepAliveTimer?.invalidate()
        keepAliveTimer = nil
    }

    // MARK: - Helpers

    /// Runs the main run loop until `condition` is true (returns true) or the deadline passes (returns false).
    private func spin(until deadline: Date, _ condition: () -> Bool) -> Bool {
        while !condition() {
            let now = Date()
            guard now < deadline else { return false }
            RunLoop.main.run(mode: .default, before: min(deadline, now.addingTimeInterval(Timing.tick)))
        }
        return true
    }

    /// ImageCaptureCore drops leading zeros from the ECID half of modern UDIDs
    /// ("00008140-0180D9..." vs libimobiledevice "00008140-00180D9..."), so compare the parts as hex numbers.
    static func sameDevice(_ lhs: String, _ rhs: String) -> Bool {
        let left = lhs.uppercased()
        let right = rhs.uppercased()
        if left.replacingOccurrences(of: "-", with: "") == right.replacingOccurrences(of: "-", with: "") {
            return true
        }
        let leftParts = left.split(separator: "-").map { UInt64($0, radix: 16) }
        let rightParts = right.split(separator: "-").map { UInt64($0, radix: 16) }
        guard leftParts.count == 2, leftParts == rightParts, !leftParts.contains(nil) else { return false }
        return true
    }

    /// Rebuilds the libimobiledevice-style UDID ("%08X-%016X") from the ImageCaptureCore serial.
    static func canonicalUDID(fromSerial serial: String) -> String {
        let parts = serial.split(separator: "-")
        guard parts.count == 2, parts[0].count == 8,
              let chip = UInt64(parts[0], radix: 16), let ecid = UInt64(parts[1], radix: 16) else {
            return serial
        }
        return String(format: "%08llX-%016llX", chip, ecid)
    }

    private static func identifiers(of device: ICDevice) -> [String] {
        [device.serialNumberString, device.persistentIDString, device.uuidString].compactMap { $0 }
    }

    private static func describe(_ device: ICDevice) -> String {
        let usbLocation = String(format: "0x%08x", device.usbLocationID)
        return "\"\(device.name ?? "?")\" serial=\(device.serialNumberString ?? "-") "
            + "persistentID=\(device.persistentIDString ?? "-") uuid=\(device.uuidString ?? "-") "
            + "usbLocation=\(usbLocation) product=\(device.productKind ?? "-")"
    }
}

// MARK: - ImageCaptureCore delegates

extension PhoneSession: @preconcurrency ICDeviceBrowserDelegate {
    func deviceBrowser(_ browser: ICDeviceBrowser, didAdd device: ICDevice, moreComing: Bool) {
        guard let found = device as? ICCameraDevice else { return }
        Log.info("found \(Self.describe(found))")
        cameras.append(found)
    }

    func deviceBrowser(_ browser: ICDeviceBrowser, didRemove device: ICDevice, moreGoing: Bool) {
        cameras.removeAll { $0 === device }
        if device === camera { deviceRemoved = true }
    }

    func deviceBrowserDidEnumerateLocalDevices(_ browser: ICDeviceBrowser) {
        enumeratedAt = Date()
    }
}

extension PhoneSession: @preconcurrency ICCameraDeviceDelegate {
    func device(_ device: ICDevice, didOpenSessionWithError error: Error?) {
        if let error {
            sessionError = OpenFailure(code: (error as NSError).code, text: ErrorText.describe(error))
        } else {
            sessionOpened = true
        }
    }

    func device(_ device: ICDevice, didCloseSessionWithError error: Error?) {
        sessionClosed = true
    }

    func didRemove(_ device: ICDevice) {
        deviceRemoved = true
    }

    func deviceDidBecomeReady(withCompleteContentCatalog device: ICCameraDevice) {
        catalogReady = true
    }

    func cameraDevice(_ camera: ICCameraDevice, didAdd items: [ICCameraItem]) {
        lastCatalogChange = Date()
    }

    func cameraDevice(_ camera: ICCameraDevice, didRemove items: [ICCameraItem]) {
        lastCatalogChange = Date()
        for item in items { removedItems.insert(ObjectIdentifier(item)) }
    }

    func cameraDevice(_ camera: ICCameraDevice, didRenameItems items: [ICCameraItem]) {}

    func cameraDevice(
        _ camera: ICCameraDevice,
        didReceiveThumbnail thumbnail: CGImage?,
        for item: ICCameraItem,
        error: Error?
    ) {}

    func cameraDevice(
        _ camera: ICCameraDevice,
        didReceiveMetadata metadata: [AnyHashable: Any]?,
        for item: ICCameraItem,
        error: Error?
    ) {}

    func cameraDeviceDidChangeCapability(_ camera: ICCameraDevice) {}

    func cameraDevice(_ camera: ICCameraDevice, didReceivePTPEvent eventData: Data) {}

    func cameraDeviceDidRemoveAccessRestriction(_ device: ICDevice) {
        Log.info("device unlocked - reading catalog")
        restrictionLiftedAt = Date()
        catalogReady = false
        lastCatalogChange = Date()
    }

    func cameraDeviceDidEnableAccessRestriction(_ device: ICDevice) {
        Log.info("device became locked / restricted")
    }
}
