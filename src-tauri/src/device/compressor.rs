//! Shrinks phone videos on the Mac: copy the original (if it is not saved yet),
//! re-encode it with `wsmedia compress` (VideoToolbox) and check the result.
//! Nothing on the phone is changed here; deleting the originals is a separate, confirmed step.

use crate::device::{Bridge, FileExporter};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use tokio::io::{AsyncBufReadExt, AsyncReadExt, BufReader};

/// Folder inside the export folder that receives the compressed files
const OUTPUT_FOLDER: &str = "Compressed";
/// A result bigger than this share of the original is not worth replacing it
/// replacing the original is only worth it for a clear saving
const MAX_USEFUL_RATIO: f64 = 0.8;
/// Encoded and original length may differ by a frame or two, never by more
const DURATION_TOLERANCE_SECS: f64 = 0.5;
const PRESETS: [&str; 5] = ["saver", "youtube1080", "youtube4k", "reels", "tiktok"];

static CANCELLED: AtomicBool = AtomicBool::new(false);
static HELPER_PID: AtomicU32 = AtomicU32::new(0);

#[derive(Debug, Clone, Serialize)]
pub struct CompressItem {
    /// device path the UI knows the file by
    pub path: String,
    /// compressed file on the Mac (only when status is "done")
    pub output: Option<String>,
    /// the original copied to the Mac (for the before/after preview)
    pub original: Option<String>,
    /// VMAF of the quality-check samples (95+ = looks the same)
    pub vmaf: Option<f64>,
    /// why a video was left alone: slomo | cinematic | no_saving
    pub reason: Option<String>,
    pub old_size: u64,
    pub new_size: u64,
    /// done | skipped (no real saving) | failed
    pub status: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CompressProgress {
    pub path: String,
    pub index: usize,
    pub total: usize,
    /// copy | encode
    pub stage: String,
    pub fraction: f64,
}

pub fn cancel() {
    CANCELLED.store(true, Ordering::SeqCst);
    FileExporter::cancel_export();
    let pid = HELPER_PID.swap(0, Ordering::SeqCst);
    if pid != 0 {
        // SAFETY: plain kill(2) on the helper we spawned; it removes its partial output
        unsafe { libc::kill(pid as libc::pid_t, libc::SIGTERM) };
    }
}

fn is_cancelled() -> bool {
    CANCELLED.load(Ordering::SeqCst)
}

pub fn worth_keeping(old_size: u64, new_size: u64) -> bool {
    new_size > 0 && (new_size as f64) < old_size as f64 * MAX_USEFUL_RATIO
}

pub fn durations_match(original: f64, encoded: f64) -> bool {
    original > 0.0 && (original - encoded).abs() <= DURATION_TOLERANCE_SECS
}

/// "<export dir>/Compressed/IMG_1234.mov" (QuickTime keeps the Apple date / camera keys)
pub fn output_path(destination_dir: &str, device_path: &str) -> PathBuf {
    let stem = Path::new(device_path).file_stem().unwrap_or_default().to_string_lossy().into_owned();
    FileExporter::resolve_path(destination_dir).join(OUTPUT_FOLDER).join(format!("{}.mov", stem))
}

/// Compress every (device path, size) pair; one bad file never stops the rest.
pub async fn compress_videos(
    udid: &str,
    destination_dir: &str,
    items: Vec<(String, u64)>,
    preset: &str,
    progress: &(dyn Fn(CompressProgress) + Send + Sync),
) -> Result<Vec<CompressItem>, String> {
    if !PRESETS.contains(&preset) {
        return Err(format!("Noma'lum preset: {}", preset));
    }
    CANCELLED.store(false, Ordering::SeqCst);
    let total = items.len();
    let mut results = Vec::with_capacity(total);
    for (index, (path, size)) in items.into_iter().enumerate() {
        if is_cancelled() {
            return Err("Bekor qilindi".into());
        }
        let report = |stage: &str, fraction: f64| {
            progress(CompressProgress { path: path.clone(), index, total, stage: stage.into(), fraction })
        };
        let outcome = compress_one(udid, destination_dir, &path, size, preset, &report).await;
        if is_cancelled() {
            return Err("Bekor qilindi".into());
        }
        results.push(match outcome {
            Ok(item) => item,
            Err(error) => {
                tracing::warn!("compress {} failed: {}", path, error);
                CompressItem { path, output: None, original: None, vmaf: None, reason: None, old_size: size, new_size: 0, status: "failed".into(), error: Some(error) }
            }
        });
    }
    Ok(results)
}

async fn compress_one(
    udid: &str,
    destination_dir: &str,
    path: &str,
    size: u64,
    preset: &str,
    report: &(dyn Fn(&str, f64) + Sync),
) -> Result<CompressItem, String> {
    report("copy", 0.0);
    let original = saved_original(udid, destination_dir, path, size).await?;
    let original_duration = probe_duration(&original).await?;

    let output = output_path(destination_dir, path);
    if let Some(parent) = output.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Papka yaratib bo'lmadi ({}): {}", parent.display(), e))?;
    }
    report("encode", 0.0);
    let encoded = run_helper(
        &["compress", "--in", &original.to_string_lossy(), "--out", &output.to_string_lossy(), "--preset", preset],
        &|fraction| report("encode", fraction),
    )
    .await?;
    if let Some(reason) = encoded.get("skipped").and_then(|v| v.as_str()) {
        // slow-motion, Cinematic, or no saving at a quality that looks the same
        return Ok(CompressItem {
            path: path.into(), output: None, original: None, vmaf: None, reason: Some(reason.into()),
            old_size: size, new_size: 0, status: "skipped".into(), error: None,
        });
    }
    let new_size = encoded.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
    let new_duration = encoded.get("duration").and_then(|v| v.as_f64()).unwrap_or(0.0);

    if !durations_match(original_duration, new_duration) {
        let _ = tokio::fs::remove_file(&output).await;
        return Err(format!(
            "Siqilgan video uzunligi mos kelmadi ({:.1} s o'rniga {:.1} s)",
            original_duration, new_duration
        ));
    }
    if !worth_keeping(size, new_size) {
        // already compact: keep the original as it is
        let _ = tokio::fs::remove_file(&output).await;
        return Ok(CompressItem { path: path.into(), output: None, original: None, vmaf: None, reason: Some("no_saving".into()), old_size: size, new_size, status: "skipped".into(), error: None });
    }
    Ok(CompressItem {
        path: path.into(),
        output: Some(output.to_string_lossy().into_owned()),
        original: Some(original.to_string_lossy().into_owned()),
        vmaf: encoded.get("vmaf").and_then(|v| v.as_f64()),
        reason: None,
        old_size: size,
        new_size,
        status: "done".into(),
        error: None,
    })
}

/// The Mac copy of the original; copied from the phone first when missing or incomplete.
async fn saved_original(udid: &str, destination_dir: &str, path: &str, size: u64) -> Result<PathBuf, String> {
    if let Some(local) = complete_copy(destination_dir, path, size).await {
        return Ok(local);
    }
    FileExporter::export_selected_items(udid, destination_dir, vec![path.to_string()], false, 1).await?;
    complete_copy(destination_dir, path, size)
        .await
        .ok_or_else(|| "Videoni telefondan to'liq ko'chirib bo'lmadi".to_string())
}

async fn complete_copy(destination_dir: &str, path: &str, size: u64) -> Option<PathBuf> {
    let local = FileExporter::find_saved_copy(destination_dir, path)?;
    let len = tokio::fs::metadata(&local).await.ok()?.len();
    (len == size).then_some(local)
}

async fn probe_duration(file: &Path) -> Result<f64, String> {
    let info = run_helper(&["probe", "--in", &file.to_string_lossy()], &|_| {}).await?;
    info.get("duration").and_then(|v| v.as_f64()).ok_or_else(|| "Video uzunligini aniqlab bo'lmadi".to_string())
}

/// Runs one wsmedia command: JSON result on stdout, `{"progress": 0..1}` lines on stderr.
async fn run_helper(args: &[&str], on_progress: &(dyn Fn(f64) + Sync)) -> Result<serde_json::Value, String> {
    let mut child = Bridge::tokio_cmd("wsmedia")
        .kill_on_drop(true)
        .args(args)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .map_err(|e| format!("wsmedia ishga tushmadi: {}", e))?;
    HELPER_PID.store(child.id().unwrap_or(0), Ordering::SeqCst);
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let read_out = async {
        let mut buf = Vec::new();
        if let Some(mut out) = stdout {
            let _ = out.read_to_end(&mut buf).await;
        }
        buf
    };
    let read_err = async {
        let Some(err) = stderr else { return };
        let mut lines = BufReader::new(err).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            match serde_json::from_str::<serde_json::Value>(&line) {
                Ok(v) => {
                    if let Some(fraction) = v.get("progress").and_then(|p| p.as_f64()) {
                        on_progress(fraction);
                    }
                }
                Err(_) => tracing::info!("wsmedia: {}", line),
            }
        }
    };
    let (out, _) = tokio::join!(read_out, read_err);
    let status = child.wait().await.map_err(|e| format!("wsmedia xatosi: {}", e));
    HELPER_PID.store(0, Ordering::SeqCst);
    let status = status?;
    let json: serde_json::Value = serde_json::from_slice(&out).unwrap_or(serde_json::Value::Null);
    if !status.success() {
        return Err(json
            .get("error")
            .and_then(|e| e.as_str())
            .map(String::from)
            .unwrap_or_else(|| format!("wsmedia xato bilan tugadi ({})", status)));
    }
    Ok(json)
}

/// Opens the system AirDrop sheet with these Mac files and waits for the outcome.
pub async fn airdrop(paths: &[String]) -> Result<bool, String> {
    if paths.is_empty() {
        return Err("Yuboriladigan fayl yo'q".into());
    }
    let list = FileExporter::cache_root().join("airdrop-paths.txt");
    if let Some(parent) = list.parent() {
        tokio::fs::create_dir_all(parent).await.map_err(|e| e.to_string())?;
    }
    tokio::fs::write(&list, paths.join("\n")).await.map_err(|e| e.to_string())?;
    let result = run_helper(&["airdrop", "--paths-file", &list.to_string_lossy()], &|_| {}).await;
    let _ = tokio::fs::remove_file(&list).await;
    let json = result?;
    if json.get("sent").and_then(|s| s.as_bool()) == Some(true) {
        return Ok(true);
    }
    match json.get("error").and_then(|e| e.as_str()) {
        Some(error) => Err(error.to_string()),
        None => Ok(false),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_only_real_savings() {
        assert!(worth_keeping(1000, 450));
        assert!(!worth_keeping(1000, 900));
        assert!(!worth_keeping(1000, 850));
        assert!(!worth_keeping(1000, 1200));
        assert!(!worth_keeping(1000, 0));
    }

    #[test]
    fn duration_must_match_the_original() {
        assert!(durations_match(38.4, 38.37));
        assert!(!durations_match(38.4, 20.0));
        assert!(!durations_match(0.0, 0.0));
    }

    #[test]
    fn output_goes_to_the_compressed_folder_as_mov() {
        let out = output_path("/tmp/export", "/DCIM/105APPLE/IMG_5519.MOV");
        assert_eq!(out, PathBuf::from("/tmp/export/Compressed/IMG_5519.mov"));
    }
}
