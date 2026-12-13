import Foundation
import Photos

/// Turns one request line into a reply line. Progress goes out through `emit` while it runs.
enum Handler {
    static func handle(_ line: Data, model: CompanionModel, emit: @escaping (Data) -> Void) async -> Data {
        guard let request = try? JSONDecoder().decode(Request.self, from: line) else {
            return Json.line(["ok": false, "error": "bad request"])
        }
        let id = request.id
        switch request.cmd {
        case "hello":
            return Json.line(hello(id))
        case "import", "delete", "replace":
            guard PhotoLibrary.status() == .authorized else {
                return Json.line(["id": id, "ok": false, "error": PhotoError.notAllowed.localizedDescription, "code": "not_allowed"])
            }
            return await photosCommand(request, model: model, emit: emit)
        default:
            return Json.line(["id": id, "ok": false, "error": "unknown command \(request.cmd)"])
        }
    }

    private static func hello(_ id: Int) -> [String: Any] {
        var reply: [String: Any] = [
            "id": id, "ok": true, "app": "WireShift", "version": Wire.version,
            "photos": PhotoLibrary.statusName(PhotoLibrary.status()),
            "inbox": Wire.inboxFolder
        ]
        if let expires = Provisioning.expirationDate { reply["expires"] = expires.timeIntervalSince1970 }
        return reply
    }

    private static func photosCommand(_ request: Request, model: CompanionModel, emit: @escaping (Data) -> Void) async -> Data {
        let id = request.id
        let progress: (Int, Int) -> Void = { done, total in
            emit(Json.line(["event": "progress", "id": id, "done": done, "total": total]))
            Task { @MainActor in model.progress(done: done, total: total) }
        }
        switch request.cmd {
        case "import":
            let files = request.files ?? []
            await model.begin("Rasmlarga saqlanmoqda: \(files.count) ta")
            let (imported, failed) = await PhotoLibrary.importFiles(files, progress: progress)
            await model.finish("Rasmlarga saqlandi: \(imported.count) ta" + (failed.isEmpty ? "" : ", xato: \(failed.count)"))
            return Json.line(["id": id, "ok": true, "imported": Json.encodable(imported), "failed": Json.encodable(failed)])
        case "delete":
            let ids = request.ids ?? []
            await model.begin("O'chirish: \(ids.count) ta — tasdiqlang")
            do {
                let result = try await PhotoLibrary.delete(ids)
                await model.finish("O'chirildi: \(result.deleted.count) ta")
                return Json.line(["id": id, "ok": true, "deleted": result.deleted, "missing": result.missing])
            } catch {
                await model.finish(error.localizedDescription)
                let code = (error as? PhotoError).map { "\($0)" } ?? "failed"
                return Json.line(["id": id, "ok": false, "error": error.localizedDescription, "code": code])
            }
        default:
            let items = request.items ?? []
            await model.begin("Siqilgan videolar almashtirilmoqda: \(items.count) ta")
            let outcome = await PhotoLibrary.replace(items, progress: progress)
            await model.finish("Almashtirildi: \(outcome.replaced.count) ta")
            return Json.line([
                "id": id, "ok": true, "replaced": outcome.replaced,
                "failed": Json.encodable(outcome.failed), "kept_originals": outcome.keptOriginals
            ])
        }
    }
}

/// The free-account signature lasts 7 days; the Mac shows when to reinstall.
enum Provisioning {
    static var expirationDate: Date? {
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let data = try? Data(contentsOf: url),
              let start = data.range(of: Data("<?xml".utf8)),
              let end = data.range(of: Data("</plist>".utf8)) else { return nil }
        let plistData = data[start.lowerBound..<end.upperBound]
        let plist = try? PropertyListSerialization.propertyList(from: plistData, format: nil) as? [String: Any]
        return plist?["ExpirationDate"] as? Date
    }
}
