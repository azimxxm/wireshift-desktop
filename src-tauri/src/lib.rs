mod app_icon;
pub mod device;
mod maclink;
mod media_protocol;
mod wifi;

use device::{Bridge, ConnectedDevice, DeviceDetector, FileExporter, FileImporter};

#[tauri::command]
async fn get_connected_devices() -> Result<Vec<ConnectedDevice>, String> {
    Ok(DeviceDetector::scan_all_devices().await)
}

#[tauri::command]
async fn refresh_device(udid: String) -> Result<ConnectedDevice, String> {
    DeviceDetector::invalidate_cache();
    DeviceDetector::inspect_device(&udid).await
}

#[tauri::command]
async fn get_default_export_dir() -> Result<String, String> {
    Ok(FileExporter::default_export_dir())
}

#[tauri::command]
async fn fetch_media_catalog(udid: String) -> Result<serde_json::Value, String> {
    // "Recently Deleted" files still sit in DCIM; the gallery and exports must not see them
    let (catalog, trashed, tags) = device::exporter::MediaCatalogSummary::fetch_visible_tagged(&udid).await?;
    let mut value = serde_json::to_value(catalog).map_err(|e| e.to_string())?;
    value["trashed"] = serde_json::to_value(trashed).map_err(|e| e.to_string())?;
    value["tags"] = serde_json::to_value(tags).map_err(|e| e.to_string())?;
    Ok(value)
}

#[tauri::command]
async fn export_selected_media(
    udid: String,
    destination_dir: String,
    paths: Vec<String>,
    keep_albums: bool,
    parallel: Option<usize>,
) -> Result<usize, String> {
    FileExporter::export_selected_items(&udid, &destination_dir, paths, keep_albums, parallel.unwrap_or(2)).await
}

/// Which of these (path, size) pairs are not saved on the Mac yet
#[tauri::command]
async fn filter_new_files(
    destination_dir: String,
    items: Vec<(String, u64)>,
    keep_albums: bool,
) -> Result<Vec<String>, String> {
    Ok(FileExporter::filter_new_files(&destination_dir, items, keep_albums).await)
}

#[tauri::command]
async fn get_media_thumbnail(udid: String, album: String, filename: String) -> Result<String, String> {
    FileExporter::fetch_media_thumbnail(&udid, &album, &filename).await
}

#[tauri::command]
async fn fetch_media_thumbnails_batch(
    udid: String,
    items: Vec<(String, String)>,
) -> Result<std::collections::HashMap<String, String>, String> {
    Ok(FileExporter::fetch_media_thumbnails_batch(&udid, items).await)
}

#[tauri::command]
async fn get_export_progress(destination_dir: String) -> Result<serde_json::Value, String> {
    let progress = FileExporter::get_export_progress(&destination_dir);
    Ok(serde_json::to_value(progress).unwrap_or_default())
}

#[tauri::command]
async fn cancel_export() -> Result<(), String> {
    FileExporter::cancel_export();
    Ok(())
}

/// Apps on the phone that accept files from the Mac (Mac -> iPhone target)
#[tauri::command]
async fn list_shared_apps(udid: String) -> Result<Vec<device::native::SharedApp>, String> {
    tokio::task::spawn_blocking(move || device::native::list_shared_apps(&udid))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn inspect_local_paths(paths: Vec<String>) -> Result<Vec<device::importer::LocalItem>, String> {
    tokio::task::spawn_blocking(move || FileImporter::inspect_local(&paths))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn import_to_iphone(
    udid: String,
    bundle_id: String,
    folder: String,
    paths: Vec<String>,
) -> Result<device::importer::ImportResult, String> {
    tokio::task::spawn_blocking(move || FileImporter::import(&udid, &bundle_id, &folder, &paths))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn get_import_progress() -> Result<device::importer::ImportProgress, String> {
    Ok(FileImporter::progress())
}

#[tauri::command]
async fn cancel_import() -> Result<(), String> {
    FileImporter::cancel();
    Ok(())
}

#[tauri::command]
async fn diagnose_cable_speed(udid: String, product_type: String) -> Result<serde_json::Value, String> {
    let diag = DeviceDetector::diagnose_cable(&udid, &product_type).await;
    Ok(serde_json::to_value(diag).map_err(|e| e.to_string())?)
}

#[tauri::command]
async fn run_cable_benchmark(udid: String) -> Result<serde_json::Value, String> {
    let res = FileExporter::run_cable_speed_test(&udid).await?;
    Ok(serde_json::to_value(res).map_err(|e| e.to_string())?)
}

/// Files > "On My iPhone" app folders: list one folder inside an app
#[tauri::command]
async fn app_files_list(udid: String, bundle_id: String, path: String) -> Result<Vec<device::app_files::AppFileEntry>, String> {
    device::app_files::list_dir(&udid, &bundle_id, &path).await
}

#[tauri::command]
async fn app_files_export(
    udid: String,
    bundle_id: String,
    app_name: String,
    destination_dir: String,
    paths: Vec<String>,
) -> Result<usize, String> {
    device::app_files::export(&udid, &bundle_id, &app_name, &destination_dir, paths).await
}

#[tauri::command]
async fn app_files_saved(
    destination_dir: String,
    app_name: String,
    entries: Vec<(String, u64, bool)>,
) -> Result<Vec<String>, String> {
    Ok(device::app_files::saved_paths(&destination_dir, &app_name, entries).await)
}

/// Show the saved copy (or the app's folder when path is empty) in Finder
#[tauri::command]
async fn app_files_reveal(destination_dir: String, app_name: String, path: String) -> Result<(), String> {
    let local = device::app_files::local_copy(&destination_dir, &app_name, &path)?;
    if !local.exists() {
        return Err("Fayl Mac'da topilmadi".into());
    }
    let mut cmd = tokio::process::Command::new("/usr/bin/open");
    if !path.is_empty() {
        cmd.arg("-R");
    }
    let status = cmd.arg(&local).status().await.map_err(|e| e.to_string())?;
    if !status.success() {
        return Err("Finder'da ochib bo'lmadi".into());
    }
    Ok(())
}

#[derive(serde::Serialize)]
struct TrashResult {
    trashed: Vec<String>,
    missing: Vec<String>,
}

/// Move the Mac copies of these phone files to the Trash (can be put back from Finder)
#[tauri::command]
async fn trash_saved_files(destination_dir: String, device_paths: Vec<String>) -> Result<TrashResult, String> {
    let mut found = Vec::new();
    let mut result = TrashResult { trashed: Vec::new(), missing: Vec::new() };
    for p in device_paths {
        match FileExporter::find_saved_copy(&destination_dir, &p) {
            Some(local) => found.push((p, local)),
            None => result.missing.push(p),
        }
    }
    if found.is_empty() {
        return Ok(result);
    }
    let locals: Vec<_> = found.iter().map(|(_, l)| l.clone()).collect();
    tokio::task::spawn_blocking(move || trash::delete_all(&locals))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("Savatga tashlab bo'lmadi: {}", e))?;
    result.trashed = found.into_iter().map(|(p, _)| p).collect();
    Ok(result)
}

/// "/DCIM/107APPLE/IMG_1.PNG" -> "107APPLE/IMG_1.PNG" (what the ImageCapture helper expects)
fn camera_file_id(device_path: &str) -> Option<String> {
    let mut parts = device_path.trim_start_matches('/').split('/');
    match (parts.next(), parts.next(), parts.next(), parts.next()) {
        (Some("DCIM"), Some(album), Some(name), None) => Some(format!("{}/{}", album, name)),
        _ => None,
    }
}

static PHONE_DELETE_PID: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
static PHONE_DELETE_CANCELLED: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// seconds one helper run waits for an unlocked, allowed phone
const PHONE_DELETE_ATTEMPT_SECS: u64 = 8;
/// 15 x 8 s = about 2 minutes in total, like before
const PHONE_DELETE_ATTEMPTS: u32 = 15;
/// After any ImageCaptureCore session closes (our last delete, Photos, Image Capture) macOS
/// hides the phone for about 10 s (measured), longer than one attempt, so "not found" is retried too.
const PHONE_NOT_FOUND_ATTEMPTS: u32 = 3;

/// Stops a running phone delete (Cancel in the dialog). Files already deleted stay deleted.
#[tauri::command]
fn cancel_phone_delete() {
    PHONE_DELETE_CANCELLED.store(true, std::sync::atomic::Ordering::SeqCst);
    let pid = PHONE_DELETE_PID.swap(0, std::sync::atomic::Ordering::SeqCst);
    if pid != 0 {
        // SAFETY: plain kill(2) on the helper we spawned
        unsafe { libc::kill(pid as libc::pid_t, libc::SIGTERM) };
    }
}

/// One helper run; returns its exit status and stdout. Progress lines go to the log live.
async fn run_phone_delete_once(udid: &str, ids: &[String]) -> Result<(std::process::ExitStatus, Vec<u8>), String> {
    let mut child = Bridge::tokio_cmd("wsmedia")
        .kill_on_drop(true)
        .arg("phone-delete")
        .arg("--udid")
        .arg(udid)
        .arg("--timeout")
        .arg(PHONE_DELETE_ATTEMPT_SECS.to_string())
        .arg("--files")
        .arg(ids.join(","))
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .map_err(|e| format!("wsmedia ishga tushmadi: {}", e))?;
    PHONE_DELETE_PID.store(child.id().unwrap_or(0), std::sync::atomic::Ordering::SeqCst);
    let stderr = child.stderr.take();
    let log_task = tokio::spawn(async move {
        use tokio::io::AsyncBufReadExt;
        if let Some(err) = stderr {
            let mut lines = tokio::io::BufReader::new(err).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                tracing::info!("wsmedia: {}", line);
            }
        }
    });
    let mut stdout_buf = Vec::new();
    let stdout = child.stdout.take();
    let run = async {
        if let Some(mut so) = stdout {
            let _ = tokio::io::AsyncReadExt::read_to_end(&mut so, &mut stdout_buf).await;
        }
        child.wait().await
    };
    // the helper has its own timeout; this one only guards against a hung process
    let status = tokio::time::timeout(std::time::Duration::from_secs(PHONE_DELETE_ATTEMPT_SECS + 60), run).await;
    PHONE_DELETE_PID.store(0, std::sync::atomic::Ordering::SeqCst);
    let _ = log_task.await;
    let status = status
        .map_err(|_| "Telefon javob bermadi".to_string())?
        .map_err(|e| format!("wsmedia xatosi: {}", e))?;
    tracing::info!("phone delete attempt: status={} stdout={}", status, String::from_utf8_lossy(&stdout_buf).trim());
    Ok((status, stdout_buf))
}

/// Delete photos/videos on the iPhone through ImageCaptureCore (wsmedia helper),
/// so iOS Photos removes them properly. Only files listed here are touched.
#[tauri::command]
async fn phone_delete_files(
    udid: String,
    device_paths: Vec<String>,
    sizes: Option<Vec<u64>>,
) -> Result<serde_json::Value, String> {
    let mut ids = Vec::new();
    let mut unsupported = Vec::new();
    // helper answers with the ids we sent; remember which device path each one was
    let mut by_id: std::collections::HashMap<String, String> = std::collections::HashMap::new();
    for (i, p) in device_paths.iter().enumerate() {
        match camera_file_id(p) {
            Some(id) => {
                // the size tells same-named files apart when folder names differ
                let id = match sizes.as_ref().and_then(|s| s.get(i)) {
                    Some(size) => format!("{}#{}", id, size),
                    None => id,
                };
                by_id.insert(id.clone(), p.clone());
                ids.push(id);
            }
            None => unsupported.push(p.clone()),
        }
    }
    if ids.is_empty() {
        return Err("Bu fayllarni telefondan o'chirib bo'lmaydi".into());
    }
    // The companion app deletes through Photos directly (fast, one confirm on the phone);
    // without it we go through ImageCaptureCore as before
    if let Some(result) = companion_delete(&udid, &device_paths).await {
        let mut json = result?;
        json["unsupported"] = serde_json::json!(unsupported);
        return Ok(json);
    }
    tracing::info!("phone delete: {} file(s)", ids.len());
    PHONE_DELETE_CANCELLED.store(false, std::sync::atomic::Ordering::SeqCst);
    // A helper started before the user clicks "Allow" (or unlocks the phone) keeps seeing
    // the phone as restricted, so short attempts are retried with a fresh process instead.
    let mut attempt = 0;
    let mut not_found_attempts = 0;
    let out = loop {
        attempt += 1;
        let (status, stdout_buf) = run_phone_delete_once(&udid, &ids).await?;
        if PHONE_DELETE_CANCELLED.load(std::sync::atomic::Ordering::SeqCst) || status.code().is_none() {
            return Err("Bekor qilindi".into());
        }
        let code = serde_json::from_slice::<serde_json::Value>(&stdout_buf)
            .ok()
            .and_then(|v| v.get("code").and_then(|c| c.as_str()).map(String::from));
        if code.as_deref() == Some("device_not_found") && not_found_attempts < PHONE_NOT_FOUND_ATTEMPTS {
            not_found_attempts += 1;
            tracing::info!("phone delete: phone not visible yet, retrying ({}/{})", not_found_attempts, PHONE_NOT_FOUND_ATTEMPTS);
            continue;
        }
        let locked = code.as_deref() == Some("locked");
        if locked && attempt < PHONE_DELETE_ATTEMPTS {
            tracing::info!("phone delete: phone locked or not allowed yet, retrying ({}/{})", attempt, PHONE_DELETE_ATTEMPTS);
            continue;
        }
        break std::process::Output { status, stdout: stdout_buf, stderr: Vec::new() };
    };
    let mut json: serde_json::Value = serde_json::from_slice(&out.stdout)
        .map_err(|_| format!("wsmedia javobi tushunarsiz: {}", String::from_utf8_lossy(&out.stderr).trim()))?;
    if let Some(err) = json.get("error").and_then(|e| e.as_str()) {
        return Err(err.to_string());
    }
    // map "107APPLE/IMG_1.PNG" back to the full device paths the UI uses
    let back = |v: &serde_json::Value| -> serde_json::Value {
        match v.as_str() {
            Some(id) => serde_json::Value::String(by_id.get(id).cloned().unwrap_or_else(|| format!("/DCIM/{}", id))),
            None => v.clone(),
        }
    };
    for key in ["deleted", "not_found"] {
        if let Some(arr) = json.get_mut(key).and_then(|a| a.as_array_mut()) {
            for item in arr.iter_mut() {
                *item = back(item);
            }
        }
    }
    json["unsupported"] = serde_json::json!(unsupported);
    Ok(json)
}

/// Device paths -> Photos localIdentifiers, from the copied Photos database
/// (fetched again once when some files are newer than the copy).
async fn local_ids(udid: &str, paths: &[String]) -> Result<std::collections::HashMap<String, String>, String> {
    let lookup = |db: std::path::PathBuf| {
        let paths = paths.to_vec();
        async move {
            tokio::task::spawn_blocking(move || device::photos_db::uuids(&db, &paths))
                .await
                .map_err(|e| e.to_string())?
        }
    };
    let mut found = lookup(device::photos_db::cached_or_fetch(udid).await?).await?;
    if found.len() < paths.len() {
        found = lookup(device::photos_db::fetch(udid).await?).await?;
    }
    Ok(found
        .into_iter()
        .map(|(path, uuid)| (path, device::companion::local_identifier(&uuid)))
        .collect())
}

/// None = companion app not reachable (use the old path). Some(result) otherwise.
/// Companion status; if the app is installed but closed, opens it on the phone and waits for it.
/// ImageCaptureCore says "deleted" for edited photos but Photos keeps them, so a closed app
/// must not quietly push the delete onto that path.
async fn companion_status_waking(udid: &str) -> Option<device::companion::Status> {
    let read = |udid: String| async move {
        tokio::task::spawn_blocking(move || device::companion::status(&udid)).await.ok().flatten()
    };
    if let Some(s) = read(udid.to_string()).await {
        return Some(s);
    }
    if !device::companion_install::installed(udid).await || !device::companion_install::launch(udid).await {
        return None;
    }
    for _ in 0..COMPANION_WAKE_TRIES {
        tokio::time::sleep(std::time::Duration::from_millis(COMPANION_WAKE_STEP_MS)).await;
        if let Some(s) = read(udid.to_string()).await {
            tracing::info!("companion app opened for the delete");
            return Some(s);
        }
    }
    None
}
const COMPANION_WAKE_TRIES: u32 = 8;
const COMPANION_WAKE_STEP_MS: u64 = 750;

async fn all_in_trash(udid: &str, device_paths: &[String]) -> bool {
    let Ok(db) = device::photos_db::cached_or_fetch(udid).await else { return false };
    let paths = device_paths.to_vec();
    tokio::task::spawn_blocking(move || {
        device::photos_db::trashed_paths(&db).is_ok_and(|t| !paths.is_empty() && paths.iter().all(|p| t.contains(p)))
    })
    .await
    .unwrap_or(false)
}

async fn companion_delete(udid: &str, device_paths: &[String]) -> Option<Result<serde_json::Value, String>> {
    // permanent delete from Recently Deleted: PhotoKit can't do that, ImageCaptureCore can
    if all_in_trash(udid, device_paths).await {
        return None;
    }
    let status = companion_status_waking(udid).await?;
    if !status.usable() {
        return None;
    }
    let result = async {
        let ids = local_ids(udid, device_paths).await?;
        // already in Recently Deleted: Photos can't find them any more, but they are deleted
        let db = device::photos_db::cached_or_fetch(udid).await?;
        let trashed: std::collections::HashSet<String> = tokio::task::spawn_blocking(move || device::photos_db::trashed_paths(&db))
            .await
            .map_err(|e| e.to_string())?
            .unwrap_or_default()
            .into_iter()
            .collect();
        let wanted: Vec<String> = ids.iter().filter(|(p, _)| !trashed.contains(*p)).map(|(_, id)| id.clone()).collect();
        if wanted.is_empty() {
            // all of them already deleted: nothing to ask the phone
            return Ok(serde_json::json!({ "deleted": device_paths, "failed": [], "not_found": [], "via": "companion" }));
        }
        let id = udid.to_string();
        let reply = tokio::task::spawn_blocking(move || device::companion::delete(&id, &wanted))
            .await
            .map_err(|e| e.to_string())??;
        let gone: std::collections::HashSet<&str> = reply
            .get("deleted")
            .and_then(|d| d.as_array())
            .map(|a| a.iter().filter_map(|v| v.as_str()).collect())
            .unwrap_or_default();
        let (deleted, not_found): (Vec<String>, Vec<String>) = device_paths
            .iter()
            .cloned()
            .partition(|p| trashed.contains(p) || ids.get(p).is_some_and(|id| gone.contains(id.as_str())));
        tracing::info!("phone delete via companion: {} deleted, {} not found", deleted.len(), not_found.len());
        Ok(serde_json::json!({ "deleted": deleted, "failed": [], "not_found": not_found, "via": "companion" }))
    }
    .await;
    Some(result)
}

/// Requirements for installing the iPhone app (checklist rows) + whether it is installed
#[tauri::command]
async fn companion_checklist(udid: String) -> Result<device::companion_install::Checklist, String> {
    Ok(device::companion_install::checklist(&udid).await)
}

/// Builds and installs the iPhone app with the free Apple ID in Xcode; stages go out as
/// "companion-install" events (build | install | launch)
#[tauri::command]
async fn companion_install(app: tauri::AppHandle, udid: String) -> Result<device::companion_install::InstallOutcome, String> {
    use tauri::Emitter;
    let stage = move |s: &str| {
        let _ = app.emit("companion-install", s);
    };
    device::companion_install::install(&udid, &stage).await
}

/// Is the WireShift iPhone app installed on this phone (cheap, no Xcode checks)
#[tauri::command]
async fn companion_installed(udid: String) -> Result<bool, String> {
    Ok(device::companion_install::installed(&udid).await)
}

/// Opens the App Store page of Xcode or Xcode itself (fix buttons in the checklist)
#[tauri::command]
async fn companion_open_help(target: String) -> Result<(), String> {
    device::companion_install::open_help(&target).await
}

/// Companion app state for the UI (None = not installed / not open / no USB)
#[tauri::command]
async fn companion_status(udid: String) -> Result<Option<device::companion::Status>, String> {
    tokio::task::spawn_blocking(move || device::companion::status(&udid)).await.map_err(|e| e.to_string())
}

/// Mac files -> straight into iPhone Photos through the companion app.
/// Upload progress: get_import_progress; Photos step: "companion-progress" events.
#[tauri::command]
async fn companion_import(app: tauri::AppHandle, udid: String, paths: Vec<String>) -> Result<serde_json::Value, String> {
    use tauri::Emitter;
    tokio::task::spawn_blocking(move || {
        device::companion::import_to_photos(&udid, &paths, &mut |done, total| {
            let _ = app.emit("companion-progress", serde_json::json!({ "done": done, "total": total }));
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Compressed Mac files replace their originals in Photos: (device path, Mac file) pairs.
#[tauri::command]
async fn companion_replace(
    app: tauri::AppHandle,
    udid: String,
    items: Vec<(String, String)>,
) -> Result<serde_json::Value, String> {
    use tauri::Emitter;
    let paths: Vec<String> = items.iter().map(|(p, _)| p.clone()).collect();
    let ids = local_ids(&udid, &paths).await?;
    let mut pairs = Vec::new();
    let mut back = std::collections::HashMap::new();
    for (path, file) in items {
        match ids.get(&path) {
            Some(id) => {
                back.insert(id.clone(), path);
                pairs.push((id.clone(), file));
            }
            None => tracing::warn!("replace: {} not in Photos database", path),
        }
    }
    let mut reply = tokio::task::spawn_blocking(move || {
        device::companion::replace(&udid, &pairs, &mut |done, total| {
            let _ = app.emit("companion-progress", serde_json::json!({ "done": done, "total": total }));
        })
    })
    .await
    .map_err(|e| e.to_string())??;
    // answer with device paths, which is what the UI knows
    if let Some(list) = reply.get_mut("replaced").and_then(|r| r.as_array_mut()) {
        for item in list.iter_mut() {
            let path = item.get("original").and_then(|o| o.as_str()).and_then(|o| back.get(o)).cloned();
            if let Some(path) = path {
                item["path"] = serde_json::json!(path);
            }
        }
    }
    Ok(reply)
}

/// Clean-up analysis of the phone library; progress goes out as "analysis-progress" events
#[tauri::command]
async fn analyze_library(
    app: tauri::AppHandle,
    udid: String,
    large_mb: Option<u64>,
    similar: Option<f64>,
) -> Result<device::analysis::Report, String> {
    use tauri::Emitter;
    let large = large_mb.unwrap_or(500) * 1024 * 1024;
    let emit = move |stage: &str, done: usize, total: usize| {
        let _ = app.emit("analysis-progress", serde_json::json!({ "stage": stage, "done": done, "total": total }));
    };
    let similar = similar.unwrap_or(device::analysis::SIMILAR_DEFAULT);
    device::analysis::run(&udid, large, similar, &emit).await
}

/// Last analysis for this phone (instant, from the cache)
#[tauri::command]
async fn cached_analysis(udid: String) -> Result<Option<device::analysis::Report>, String> {
    Ok(device::analysis::load_cached(&udid).await)
}

/// Select the saved copy of a phone file in Finder
#[tauri::command]
async fn reveal_saved_file(destination_dir: String, device_path: String) -> Result<(), String> {
    let local = FileExporter::find_saved_copy(&destination_dir, &device_path)
        .ok_or_else(|| "Fayl Mac'da topilmadi".to_string())?;
    let status = tokio::process::Command::new("/usr/bin/open")
        .arg("-R")
        .arg(&local)
        .status()
        .await
        .map_err(|e| e.to_string())?;
    if !status.success() {
        return Err("Finder'da ochib bo'lmadi".into());
    }
    Ok(())
}

/// Opens a compressed or original video in QuickTime for the before/after check
#[tauri::command]
async fn open_video_preview(path: String) -> Result<(), String> {
    // only real video files: this runs `open`, so never hand it apps or scripts
    let p = std::path::Path::new(&path);
    let ext = p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    if !["mov", "mp4", "m4v"].contains(&ext.as_str()) || !p.is_file() {
        return Err("Video fayl topilmadi".into());
    }
    let status = tokio::process::Command::new("/usr/bin/open")
        .args(["-a", "QuickTime Player"])
        .arg(p)
        .status()
        .await
        .map_err(|e| e.to_string())?;
    if !status.success() {
        return Err("Videoni ochib bo'lmadi".into());
    }
    Ok(())
}

#[tauri::command]
async fn open_folder_in_finder(path: String) -> Result<(), String> {
    let resolved = FileExporter::resolve_path(&path);
    let _ = tokio::fs::create_dir_all(&resolved).await;
    let _ = tokio::process::Command::new("open")
        .arg(&resolved)
        .spawn()
        .map_err(|e| format!("Failed to open folder: {}", e))?;
    Ok(())
}

#[tauri::command]
async fn check_system_status() -> Result<serde_json::Value, String> {
    let usbmuxd_running = std::path::Path::new("/var/run/usbmuxd").exists() || cfg!(target_os = "windows");
    let has_ideviceinfo = Bridge::is_available().await;

    Ok(serde_json::json!({
        "usbmuxd": usbmuxd_running,
        "libimobiledevice": has_ideviceinfo,
        "bundle": "uz.azimjondev.wireshift",
        "version": env!("CARGO_PKG_VERSION")
    }))
}

/// Double-click on our custom titlebar: follow System Settings >
/// Desktop & Dock > "Double-click a window's title bar to" (Zoom / Minimize / nothing).
#[tauri::command]
async fn titlebar_double_click(window: tauri::WebviewWindow) -> Result<(), String> {
    let action = tokio::process::Command::new("defaults")
        .args(["read", "-g", "AppleActionOnDoubleClick"])
        .output()
        .await
        .ok()
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default();

    match action.as_str() {
        "Minimize" => window.minimize().map_err(|e| e.to_string()),
        "None" | "Do Nothing" => Ok(()),
        // "Maximize" (Zoom), "Fill" or unset -> zoom, same as a native titlebar
        _ => {
            if window.is_maximized().unwrap_or(false) {
                window.unmaximize().map_err(|e| e.to_string())
            } else {
                window.maximize().map_err(|e| e.to_string())
            }
        }
    }
}

fn dir_size(path: &std::path::Path) -> u64 {
    let Ok(entries) = std::fs::read_dir(path) else { return 0 };
    entries
        .flatten()
        .map(|e| match e.file_type() {
            Ok(t) if t.is_dir() => dir_size(&e.path()),
            Ok(_) => e.metadata().map(|m| m.len()).unwrap_or(0),
            Err(_) => 0,
        })
        .sum()
}

/// Size of the local thumbnail cache on this Mac (never touches the phone)
#[tauri::command]
async fn get_cache_size() -> Result<u64, String> {
    let root = FileExporter::cache_root().join("thumbnails");
    Ok(tokio::task::spawn_blocking(move || dir_size(&root)).await.unwrap_or(0))
}

/// Delete only the local thumbnail cache on this Mac (regenerable, phone untouched)
#[tauri::command]
async fn clear_thumbnail_cache() -> Result<(), String> {
    let root = FileExporter::cache_root().join("thumbnails");
    if root.exists() {
        tokio::fs::remove_dir_all(&root).await.map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Wi-Fi transfer: start the LAN server, files from the phone go to export_dir/folder_name
#[tauri::command]
async fn wifi_start(export_dir: String, folder_name: String) -> Result<wifi::WifiInfo, String> {
    let dir = if export_dir.trim().is_empty() { FileExporter::default_export_dir() } else { export_dir };
    wifi::start(FileExporter::resolve_path(&dir), &folder_name).await
}

#[tauri::command]
async fn wifi_stop() -> Result<(), String> {
    wifi::stop(None);
    Ok(())
}

#[tauri::command]
async fn wifi_info() -> Result<Option<wifi::WifiInfo>, String> {
    Ok(wifi::info())
}

#[tauri::command]
async fn wifi_status() -> Result<wifi::WifiStatus, String> {
    Ok(wifi::status())
}

#[tauri::command]
async fn wifi_add_outgoing(paths: Vec<String>) -> Result<Vec<wifi::OutgoingView>, String> {
    tokio::task::spawn_blocking(move || wifi::add_outgoing(&paths))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn wifi_remove_outgoing(id: u32) -> Result<(), String> {
    wifi::remove_outgoing(id);
    Ok(())
}

/// Photo/video preview for the Wi-Fi page lists ("in-<id>" or "out-<n>")
#[tauri::command]
async fn wifi_thumbnail(key: String) -> Result<String, String> {
    wifi::preview(&key).await
}

/// Click on a received file: open it, or show it in Finder
#[tauri::command]
async fn wifi_open_received(id: String, reveal: bool) -> Result<(), String> {
    wifi::open_received(&id, reveal).await
}

/// "Tozalash": clear finished rows from the Wi-Fi page (files on disk stay)
#[tauri::command]
async fn wifi_clear_history() -> Result<(), String> {
    wifi::clear_history();
    Ok(())
}

/// ✕ on an incoming row: stop that upload, the phone sees "Mac bekor qildi"
#[tauri::command]
async fn wifi_cancel_upload(id: String) -> Result<(), String> {
    tokio::task::spawn_blocking(move || wifi::cancel_upload(&id)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn wifi_clear_outgoing() -> Result<(), String> {
    wifi::clear_outgoing();
    Ok(())
}

// ---------- Mac <-> Mac ----------

#[tauri::command]
async fn maclink_status() -> Result<maclink::MacLinkStatus, String> {
    tokio::task::spawn_blocking(maclink::status).await.map_err(|e| e.to_string())
}

/// "Boshlash": become visible to other Macs
#[tauri::command]
async fn maclink_start() -> Result<(), String> {
    maclink::start().await
}

#[tauri::command]
async fn maclink_stop() -> Result<(), String> {
    maclink::turn_off()
}

/// Wi-Fi band / channel / speed of this Mac (Mac ↔ Mac page)
#[tauri::command]
async fn maclink_network() -> Result<Option<maclink::NetInfo>, String> {
    Ok(maclink::network())
}

/// Name other Macs see; empty = back to the macOS computer name
#[tauri::command]
async fn maclink_set_name(name: String) -> Result<String, String> {
    maclink::set_name(&name)
}

/// Opens System Settings > Wi-Fi (to switch to the 5 GHz network)
#[tauri::command]
async fn maclink_open_wifi_settings() -> Result<(), String> {
    tokio::process::Command::new("/usr/bin/open")
        .arg("x-apple.systempreferences:com.apple.wifi-settings-extension")
        .status()
        .await
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Sizes of dropped / picked files and folders before sending
#[tauri::command]
async fn maclink_inspect(paths: Vec<String>) -> Result<Vec<maclink::Picked>, String> {
    tokio::task::spawn_blocking(move || maclink::inspect(&paths)).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn maclink_send(peer_id: String, paths: Vec<String>) -> Result<(), String> {
    tokio::task::spawn_blocking(move || maclink::send(&peer_id, paths)).await.map_err(|e| e.to_string())?
}

#[tauri::command]
async fn maclink_pause(paused: bool) -> Result<(), String> {
    maclink::pause(paused);
    Ok(())
}

#[tauri::command]
async fn maclink_cancel_send() -> Result<(), String> {
    maclink::cancel_send();
    Ok(())
}

#[tauri::command]
async fn maclink_retry_send() -> Result<(), String> {
    maclink::retry_send()
}

/// Accept / decline dialog on the receiving Mac
#[tauri::command]
async fn maclink_respond(id: String, accept: bool, trust: bool) -> Result<(), String> {
    maclink::respond(&id, accept, trust)
}

#[tauri::command]
async fn maclink_cancel_receive() -> Result<(), String> {
    maclink::cancel_receive();
    Ok(())
}

#[tauri::command]
async fn maclink_clear_finished() -> Result<(), String> {
    maclink::clear_finished();
    Ok(())
}

#[tauri::command]
async fn maclink_set_receive_dir(dir: String) -> Result<(), String> {
    maclink::set_receive_dir(&dir)
}

#[tauri::command]
async fn maclink_forget_trusted() -> Result<(), String> {
    maclink::forget_trusted();
    Ok(())
}

/// Show what arrived in Finder (selects the folder or file)
#[tauri::command]
async fn maclink_reveal_received() -> Result<(), String> {
    let path = maclink::received_folder().ok_or("Hali hech narsa qabul qilinmagan")?;
    let status = tokio::process::Command::new("/usr/bin/open").arg("-R").arg(&path).status().await.map_err(|e| e.to_string())?;
    if !status.success() {
        return Err("Finder'da ochib bo'lmadi".into());
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
/// Chosen logo from Settings, PNG bytes (None = the bundle icon)
#[tauri::command]
async fn set_app_icon(app: tauri::AppHandle, png: Option<Vec<u8>>) -> Result<(), String> {
    const MAX_ICON_BYTES: usize = 4 * 1024 * 1024;
    if png.as_ref().is_some_and(|b| b.len() > MAX_ICON_BYTES) {
        return Err("icon is too large".into());
    }
    let (tx, rx) = tokio::sync::oneshot::channel();
    app.run_on_main_thread(move || {
        let _ = tx.send(app_icon::set_dock_icon(png.as_deref()));
    })
    .map_err(|e| e.to_string())?;
    rx.await.map_err(|e| e.to_string())?
}

/// Slider moved: rebuild "similar" from saved Vision distances (no phone, no Vision).
/// Copy (when needed) and re-encode phone videos on the Mac; the phone itself is not changed.
/// Progress goes out as "compress-progress" events.
#[tauri::command]
async fn compress_videos(
    app: tauri::AppHandle,
    udid: String,
    destination_dir: String,
    items: Vec<(String, u64)>,
    preset: String,
) -> Result<Vec<device::compressor::CompressItem>, String> {
    use tauri::Emitter;
    let progress = move |p: device::compressor::CompressProgress| {
        let _ = app.emit("compress-progress", p);
    };
    device::compressor::compress_videos(&udid, &destination_dir, items, &preset, &progress).await
}

#[tauri::command]
fn cancel_compress() {
    device::compressor::cancel();
}

/// System AirDrop sheet for these Mac files; true when they were sent
#[tauri::command]
async fn airdrop_files(paths: Vec<String>) -> Result<bool, String> {
    device::compressor::airdrop(&paths).await
}

/// None = no saved scan yet, the UI runs a full analysis instead.
#[tauri::command]
async fn regroup_similar(udid: String, similar: f64) -> Result<Option<device::analysis::Report>, String> {
    Ok(device::analysis::regroup(&udid, similar).await)
}

#[derive(serde::Serialize)]
struct DiskSpace {
    free_bytes: u64,
    total_bytes: u64,
}

/// Free space on the volume that holds `path` (the folder may not exist yet)
#[tauri::command]
async fn disk_space(path: String) -> Result<DiskSpace, String> {
    let mut dir = FileExporter::resolve_path(&path);
    while !dir.exists() {
        dir = dir.parent().ok_or("no existing folder in path")?.to_path_buf();
    }
    tokio::task::spawn_blocking(move || {
        use std::os::unix::ffi::OsStrExt;
        let c = std::ffi::CString::new(dir.as_os_str().as_bytes()).map_err(|e| e.to_string())?;
        let mut st: libc::statvfs = unsafe { std::mem::zeroed() };
        // SAFETY: c is a valid NUL-terminated path and st is a writable statvfs
        if unsafe { libc::statvfs(c.as_ptr(), &mut st) } != 0 {
            return Err(std::io::Error::last_os_error().to_string());
        }
        let frag = st.f_frsize as u64;
        Ok(DiskSpace { free_bytes: st.f_bavail as u64 * frag, total_bytes: st.f_blocks as u64 * frag })
    })
    .await
    .map_err(|e| e.to_string())?
}

pub fn run() {
    // logs go to stderr (Console.app / terminal); without this every tracing call is dropped
    let _ = tracing_subscriber::fmt().with_max_level(tracing::Level::INFO).with_target(false).try_init();
    Bridge::init_environment();

    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .register_asynchronous_uri_scheme_protocol("wsmedia", |_ctx, request, responder| {
            // AFC reads block, keep them off the main thread
            std::thread::spawn(move || responder.respond(media_protocol::handle(request)));
        })
        .setup(|app| {
            maclink::init(app.handle().clone());
            Ok(())
        })
        .on_window_event(|_window, event| {
            if let tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Destroyed = event {
                FileExporter::cancel_export();
                FileImporter::cancel();
                wifi::stop(None);
                maclink::stop();
            }
        })
        .invoke_handler(tauri::generate_handler![
            set_app_icon,
            cancel_phone_delete,
            compress_videos,
            companion_status,
            companion_checklist,
            open_video_preview,
            companion_installed,
            companion_install,
            companion_open_help,
            companion_import,
            companion_replace,
            cancel_compress,
            airdrop_files,
            disk_space,
            regroup_similar,
            get_connected_devices,
            refresh_device,
            check_system_status,
            get_default_export_dir,
            get_export_progress,
            fetch_media_catalog,
            filter_new_files,
            export_selected_media,
            open_folder_in_finder,
            diagnose_cable_speed,
            run_cable_benchmark,
            get_media_thumbnail,
            fetch_media_thumbnails_batch,
            cancel_export,
            titlebar_double_click,
            get_cache_size,
            clear_thumbnail_cache,
            list_shared_apps,
            inspect_local_paths,
            import_to_iphone,
            get_import_progress,
            cancel_import,
            wifi_start,
            wifi_stop,
            wifi_info,
            wifi_status,
            wifi_add_outgoing,
            wifi_remove_outgoing,
            wifi_clear_outgoing,
            wifi_thumbnail,
            wifi_open_received,
            wifi_clear_history,
            wifi_cancel_upload,
            maclink_status,
            maclink_start,
            maclink_network,
            maclink_set_name,
            maclink_open_wifi_settings,
            maclink_stop,
            maclink_inspect,
            maclink_send,
            maclink_pause,
            maclink_cancel_send,
            maclink_retry_send,
            maclink_respond,
            maclink_cancel_receive,
            maclink_clear_finished,
            maclink_set_receive_dir,
            maclink_forget_trusted,
            maclink_reveal_received,
            reveal_saved_file,
            trash_saved_files,
            phone_delete_files,
            analyze_library,
            cached_analysis,
            app_files_list,
            app_files_export,
            app_files_saved,
            app_files_reveal
        ])
        .run(tauri::generate_context!())
        .expect("error while running WireShift desktop application");
}
