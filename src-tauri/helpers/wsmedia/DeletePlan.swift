import Foundation
import ImageCaptureCore

/// Lookup tables used to match `--files` entries against the catalog.
struct CatalogIndex {
    private let byKey: [String: [CatalogEntry]]
    private let byName: [String: [CatalogEntry]]
    private let bySize: [Int64: [CatalogEntry]]
    private let hasFolders: Bool

    init(_ entries: [CatalogEntry]) {
        byKey = Dictionary(grouping: entries, by: \.key)
        byName = Dictionary(grouping: entries) { $0.name.lowercased() }
        bySize = Dictionary(grouping: entries.filter { $0.parent == nil }, by: \.size)
        hasFolders = entries.contains { !$0.folder.isEmpty }
    }

    /// "IMG_7777.HEIC" -> "IMG_E7777.HEIC"
    static func editedName(_ name: String) -> String? {
        guard name.uppercased().hasPrefix("IMG_"), !name.uppercased().hasPrefix("IMG_E") else { return nil }
        return "IMG_E" + name.dropFirst(4)
    }

    /// Folder + name first. The AFC folder ("103APPLE") often differs from the
    /// ImageCaptureCore one ("202505_a"), so then fall back to name (+ size when given);
    /// the caller still requires exactly one hit.
    func candidates(for request: FileRequest) -> [CatalogEntry] {
        if let folder = request.folder, hasFolders,
           let exact = byKey[CatalogEntry.key(folder: folder, name: request.name)], !exact.isEmpty {
            return exact
        }
        let named = byName[request.name.lowercased()] ?? []
        // an edited photo is listed only as its render "IMG_E7777.HEIC" (with the .AAE
        // edit data attached); deleting that asset removes the original too
        if named.isEmpty, let edited = Self.editedName(request.name),
           let hits = byName[edited.lowercased()], hits.count == 1 {
            return hits
        }
        guard let size = request.size else { return named }
        let sameSize = named.filter { $0.size == size }
        if !sameSize.isEmpty { return sameSize }
        // files saved from other apps keep their original name here ("SCCM4527.MP4")
        // while AFC shows "IMG_7756.MP4": fall back to exact byte size + extension
        let ext = (request.name as NSString).pathExtension.lowercased()
        return (bySize[size] ?? []).filter { ($0.name as NSString).pathExtension.lowercased() == ext }
    }
}

/// Decides what to delete. Only files that were explicitly requested are ever sent to the device.
struct DeletePlan {
    private(set) var notFound: [String] = []
    private(set) var failed: [DeleteFailure] = []
    /// Requested entries that will be deleted (sidecars go together with their listed parent).
    private(set) var accepted: [(raw: String, entry: CatalogEntry)] = []
    /// Main files handed to ImageCaptureCore, each once.
    private(set) var deleteTargets: [CatalogEntry] = []

    init(requests: [FileRequest], index: CatalogIndex) {
        var resolved: [(raw: String, entry: CatalogEntry)] = []
        for request in requests {
            let matches = index.candidates(for: request)
            switch matches.count {
            case 0:
                notFound.append(request.raw)
            case 1:
                resolved.append((request.raw, matches[0]))
            default:
                let error = "ambiguous: \(matches.count) files on the phone match; pass FOLDER/NAME"
                failed.append(DeleteFailure(file: request.raw, error: error))
            }
        }
        let requestedIDs = Set(resolved.map { ObjectIdentifier($0.entry.file) })
        var targetIDs = Set<ObjectIdentifier>()
        for (raw, entry) in resolved {
            if let problem = Self.sidecarProblem(entry, requestedIDs: requestedIDs) {
                failed.append(DeleteFailure(file: raw, error: problem))
                continue
            }
            accepted.append((raw, entry))
            if entry.parent == nil, targetIDs.insert(ObjectIdentifier(entry.file)).inserted {
                deleteTargets.append(entry)
            }
        }
    }

    /// iOS deletes a whole asset (photo + Live Photo video + edits), so refuse partial requests.
    private static func sidecarProblem(_ entry: CatalogEntry, requestedIDs: Set<ObjectIdentifier>) -> String? {
        if let parent = entry.parent, !requestedIDs.contains(ObjectIdentifier(parent)) {
            return "attached to \(parent.name ?? "another file") (Live Photo video / edit data) and can only be "
                + "deleted together with it; list both"
        }
        // a photo's edit data (.AAE) and Live Photo video go with it, like deleting in Photos
        return nil
    }

    func output(outcome: DeleteLedger.Outcome, removed: Set<ObjectIdentifier>, answered: Bool) -> DeleteOutput {
        var deleted: [String] = []
        var failures = failed
        for (raw, entry) in accepted {
            let owner = ObjectIdentifier(entry.parent ?? entry.file)
            if outcome.succeeded.contains(owner) || removed.contains(ObjectIdentifier(entry.file)) {
                deleted.append(raw)
                continue
            }
            let reason = outcome.failures[owner]
                ?? outcome.error
                ?? (answered ? "the device did not confirm the deletion" : "timed out waiting for the device")
            failures.append(DeleteFailure(file: raw, error: reason))
        }
        return DeleteOutput(deleted: deleted, failed: failures, notFound: notFound)
    }
}

/// Collects delete results from ImageCaptureCore's completion blocks, which run on an arbitrary queue.
/// `@unchecked Sendable` is safe here because every mutable field is only touched while holding `lock`.
final class DeleteLedger: @unchecked Sendable {
    struct Outcome {
        var finished = false
        var succeeded = Set<ObjectIdentifier>()
        var failures: [ObjectIdentifier: String] = [:]
        var error: String?
    }

    private let lock = NSLock()
    private var outcome = Outcome()
    private let targetIDs: Set<ObjectIdentifier>
    private let idByKey: [String: ObjectIdentifier]

    init(targets: [CatalogEntry]) {
        targetIDs = Set(targets.map { ObjectIdentifier($0.file) })
        idByKey = Dictionary(targets.map { ($0.key, ObjectIdentifier($0.file)) }) { first, _ in first }
    }

    var isFinished: Bool { lock.withLock { outcome.finished } }
    var snapshot: Outcome { lock.withLock { outcome } }

    func recordFailure(_ item: ICCameraItem, reason: String) {
        guard let id = resolve(item) else { return }
        lock.withLock { outcome.failures[id] = "device refused: \(reason)" }
    }

    func complete(result: [ICDeleteResult: [ICCameraItem]], error: Error?) {
        let succeeded = (result[.successful] ?? []).compactMap(resolve)
        let failed = (result[.failed] ?? []).compactMap(resolve)
        let canceled = (result[.canceled] ?? []).compactMap(resolve)
        lock.withLock {
            outcome.succeeded.formUnion(succeeded)
            for id in failed where outcome.failures[id] == nil { outcome.failures[id] = "device refused to delete" }
            for id in canceled where outcome.failures[id] == nil { outcome.failures[id] = "deletion canceled" }
            outcome.error = error.map(ErrorText.describe)
            outcome.finished = true
        }
    }

    /// ImageCaptureCore normally hands back the same item objects; fall back to folder/name otherwise.
    private func resolve(_ item: ICCameraItem) -> ObjectIdentifier? {
        let id = ObjectIdentifier(item)
        if targetIDs.contains(id) { return id }
        return idByKey[CatalogEntry.key(folder: item.parentFolder?.name ?? "", name: item.name ?? "")]
    }
}
