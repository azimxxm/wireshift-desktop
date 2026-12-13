import CoreLocation
import Foundation
import Photos

enum PhotoError: LocalizedError {
    case notAllowed
    case declined
    case notMedia(String)
    case missingFile(String)
    case missingAsset(String)

    var errorDescription: String? {
        switch self {
        case .notAllowed: return "Rasmlarga to'liq ruxsat berilmagan"
        case .declined: return "O'chirish telefonda rad etildi"
        case .notMedia(let name): return "Rasm yoki video emas: \(name)"
        case .missingFile(let name): return "Fayl topilmadi: \(name)"
        case .missingAsset(let id): return "Rasmlarda topilmadi: \(id)"
        }
    }
}

/// Everything that touches the Photos library. Files from the Mac are moved (not copied)
/// into the library, so a 5 GB video needs no extra space and takes no time to "save".
enum PhotoLibrary {
    private static let videoExtensions: Set<String> = ["mov", "mp4", "m4v", "3gp"]
    private static let photoExtensions: Set<String> = ["heic", "heif", "jpg", "jpeg", "png", "gif", "tif", "tiff", "dng", "webp"]

    static var documents: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    }

    static func status() -> PHAuthorizationStatus {
        PHPhotoLibrary.authorizationStatus(for: .readWrite)
    }

    static func requestAccess() async -> PHAuthorizationStatus {
        await PHPhotoLibrary.requestAuthorization(for: .readWrite)
    }

    static func statusName(_ status: PHAuthorizationStatus) -> String {
        switch status {
        case .authorized: return "authorized"
        case .limited: return "limited"
        case .denied, .restricted: return "denied"
        default: return "not_determined"
        }
    }

    // MARK: - Import

    /// Imports one file at a time so one bad file never blocks the rest.
    static func importFiles(_ files: [ImportFile], progress: (Int, Int) -> Void) async -> ([ImportedAsset], [Failure]) {
        var imported: [ImportedAsset] = []
        var failed: [Failure] = []
        for (index, file) in files.enumerated() {
            do {
                let id = try await importOne(file)
                imported.append(ImportedAsset(name: file.name, localId: id))
            } catch {
                failed.append(Failure(name: file.name, error: error.localizedDescription))
            }
            progress(index + 1, files.count)
        }
        return (imported, failed)
    }

    private static func importOne(_ file: ImportFile) async throws -> String {
        let url = try fileURL(file.name)
        let type = try resourceType(url)
        var placeholder: PHObjectPlaceholder?
        try await PHPhotoLibrary.shared().performChanges {
            let request = PHAssetCreationRequest.forAsset()
            request.addResource(with: type, fileURL: url, options: moveOptions(url))
            if let created = file.created { request.creationDate = Date(timeIntervalSince1970: created) }
            if let lat = file.lat, let lon = file.lon { request.location = CLLocation(latitude: lat, longitude: lon) }
            request.isFavorite = file.favorite ?? false
            placeholder = request.placeholderForCreatedAsset
        }
        return placeholder?.localIdentifier ?? ""
    }

    // MARK: - Delete

    /// iOS shows its own "Allow WireShift to delete N items?" sheet once for the whole batch.
    static func delete(_ ids: [String]) async throws -> (deleted: [String], missing: [String]) {
        let assets = fetch(ids)
        let found = assets.map(\.localIdentifier)
        let missing = ids.filter { !found.contains($0) }
        guard !assets.isEmpty else { return ([], missing) }
        do {
            try await PHPhotoLibrary.shared().performChanges {
                PHAssetChangeRequest.deleteAssets(assets as NSArray)
            }
        } catch {
            throw isUserCancel(error) ? PhotoError.declined : error
        }
        return (found, missing)
    }

    // MARK: - Replace

    struct ReplaceOutcome {
        var replaced: [[String: String]] = []
        var failed: [Failure] = []
        /// new copies were added but the user declined deleting the originals
        var keptOriginals = false
    }

    /// Adds each new file with the original's date, place, favorite flag and albums,
    /// then deletes all originals in one confirmed batch.
    static func replace(_ items: [ReplaceItem], progress: (Int, Int) -> Void) async -> ReplaceOutcome {
        var outcome = ReplaceOutcome()
        var originals: [PHAsset] = []
        for (index, item) in items.enumerated() {
            do {
                guard let original = fetch([item.original]).first else { throw PhotoError.missingAsset(item.original) }
                let newId = try await addCopy(of: original, file: item.file)
                originals.append(original)
                outcome.replaced.append(["original": item.original, "local_id": newId])
            } catch {
                outcome.failed.append(Failure(name: item.file, error: error.localizedDescription))
            }
            progress(index + 1, items.count)
        }
        guard !originals.isEmpty else { return outcome }
        do {
            try await PHPhotoLibrary.shared().performChanges {
                PHAssetChangeRequest.deleteAssets(originals as NSArray)
            }
        } catch {
            outcome.keptOriginals = true
        }
        return outcome
    }

    private static func addCopy(of original: PHAsset, file: String) async throws -> String {
        let url = try fileURL(file)
        let type = try resourceType(url)
        let albums = editableAlbums(containing: original)
        var placeholder: PHObjectPlaceholder?
        try await PHPhotoLibrary.shared().performChanges {
            let request = PHAssetCreationRequest.forAsset()
            request.addResource(with: type, fileURL: url, options: moveOptions(url))
            request.creationDate = original.creationDate
            request.location = original.location
            request.isFavorite = original.isFavorite
            request.isHidden = original.isHidden
            guard let created = request.placeholderForCreatedAsset else { return }
            placeholder = created
            for album in albums {
                PHAssetCollectionChangeRequest(for: album)?.addAssets([created] as NSArray)
            }
        }
        return placeholder?.localIdentifier ?? ""
    }

    // MARK: - Helpers

    private static func fetch(_ ids: [String]) -> [PHAsset] {
        let result = PHAsset.fetchAssets(withLocalIdentifiers: ids, options: nil)
        var assets: [PHAsset] = []
        result.enumerateObjects { asset, _, _ in assets.append(asset) }
        return assets
    }

    /// User albums only; smart albums (Favorites, Videos…) follow the asset's flags by themselves.
    private static func editableAlbums(containing asset: PHAsset) -> [PHAssetCollection] {
        let result = PHAssetCollection.fetchAssetCollectionsContaining(asset, with: .album, options: nil)
        var albums: [PHAssetCollection] = []
        result.enumerateObjects { album, _, _ in
            if album.canPerform(.addContent) { albums.append(album) }
        }
        return albums
    }

    /// Only names inside Documents are accepted, so a request can't point anywhere else.
    private static func fileURL(_ name: String) throws -> URL {
        let root = documents.standardizedFileURL
        let url = root.appendingPathComponent(name).standardizedFileURL
        guard url.path.hasPrefix(root.path + "/"), FileManager.default.fileExists(atPath: url.path) else {
            throw PhotoError.missingFile(name)
        }
        return url
    }

    private static func resourceType(_ url: URL) throws -> PHAssetResourceType {
        let ext = url.pathExtension.lowercased()
        if videoExtensions.contains(ext) { return .video }
        if photoExtensions.contains(ext) { return .photo }
        throw PhotoError.notMedia(url.lastPathComponent)
    }

    private static func moveOptions(_ url: URL) -> PHAssetResourceCreationOptions {
        let options = PHAssetResourceCreationOptions()
        options.shouldMoveFile = true
        options.originalFilename = url.lastPathComponent
        return options
    }

    private static func isUserCancel(_ error: Error) -> Bool {
        let ns = error as NSError
        return ns.domain == PHPhotosErrorDomain && ns.code == PHPhotosError.userCancelled.rawValue
    }
}
