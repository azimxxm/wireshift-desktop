import Foundation

@MainActor
enum Commands {
    static func list(_ options: Options) throws -> ListOutput {
        try withSession(options) { session, device, _ in
            let entries = session.catalog().sorted { ($0.folder, $0.name) < ($1.folder, $1.name) }
            let sidecarCount = entries.filter { $0.parent != nil }.count
            Log.info("catalog has \(entries.count) file(s), \(sidecarCount) of them sidecars")
            let files = entries.map { entry in
                FileEntry(name: entry.name, size: entry.size, folder: entry.folder, sidecarOf: entry.parent?.name)
            }
            return ListOutput(device: device, files: files)
        }
    }

    static func delete(_ options: Options) throws -> DeleteOutput {
        try withSession(options) { session, _, deadline in
            let index = CatalogIndex(session.catalog())
            let plan = DeletePlan(requests: options.files, index: index)
            Log.info(
                "matched \(plan.accepted.count) of \(options.files.count) requested file(s); "
                    + "\(plan.notFound.count) not found, \(plan.failed.count) rejected"
            )
            let ledger = DeleteLedger(targets: plan.deleteTargets)
            let answered = session.delete(plan.deleteTargets.map(\.file), ledger: ledger, deadline: deadline)
            if !answered { Log.info("the device did not confirm the deletion before the timeout") }
            return plan.output(outcome: ledger.snapshot, removed: session.removedItems, answered: answered)
        }
    }

    /// Connects, waits for the full catalog, runs `body`, and always closes the session.
    private static func withSession<T>(
        _ options: Options,
        _ body: (PhoneSession, DeviceInfo, Date) throws -> T
    ) throws -> T {
        let deadline = Date().addingTimeInterval(options.timeout)
        let session = PhoneSession(udid: options.udid)
        defer {
            session.close()
            Log.info("session closed")
        }
        Log.info("looking for a USB iPhone (timeout \(Int(options.timeout))s)")
        let camera = try session.connect(deadline: deadline)
        Log.info("session open")
        try session.waitForCatalog(deadline: deadline)
        Log.info("catalog ready")
        let serial = camera.serialNumberString ?? ""
        let udid = PhoneSession.canonicalUDID(fromSerial: serial)
        let device = DeviceInfo(name: camera.name ?? "", serial: serial, udid: udid)
        return try body(session, device, deadline)
    }
}
