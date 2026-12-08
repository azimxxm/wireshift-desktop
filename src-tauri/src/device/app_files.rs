//! Read-only access to app folders shown in Files > "On My iPhone" (apps with
//! UIFileSharingEnabled), through `afcclient --documents <bundle id>`.
//! Saved copies go to <export dir>/<app name>/<path inside the app folder>.

use std::path::{Component, Path, PathBuf};
use tokio::io::AsyncWriteExt;

use super::{Bridge, FileExporter};

const DOCS_ROOT: &str = "/Documents";

#[derive(Debug, Clone, serde::Serialize)]
pub struct AppFileEntry {
    pub name: String,
    /// Path inside the app's Documents folder, e.g. "Videos/clip.mp4"
    pub path: String,
    pub is_dir: bool,
    pub size_bytes: u64,
    pub date: String,
}

/// Only plain relative paths: no "..", no absolute paths
fn checked_rel(rel: &str) -> Result<&str, String> {
    let rel = rel.trim_matches('/');
    let ok = Path::new(rel)
        .components()
        .all(|c| matches!(c, Component::Normal(_)));
    if ok {
        Ok(rel)
    } else {
        Err(format!("Noto'g'ri yo'l: {}", rel))
    }
}

fn device_path(rel: &str) -> String {
    if rel.is_empty() {
        DOCS_ROOT.to_string()
    } else {
        format!("{}/{}", DOCS_ROOT, rel)
    }
}

/// Folder name on the Mac for one app ("DJI Mimo"), safe for the file system
fn app_folder(dest: &Path, app_name: &str) -> PathBuf {
    let safe: String = app_name
        .chars()
        .map(|c| if c == '/' || c == ':' { '-' } else { c })
        .collect();
    let safe = safe.trim().trim_start_matches('.');
    dest.join(if safe.is_empty() { "App" } else { safe })
}

/// One `ls -l` line: "drwxr-xr-x 3 mobile mobile 128 04 Nov 2026 19:57:19 Name with spaces"
fn parse_ls_line(line: &str, parent: &str) -> Option<AppFileEntry> {
    // the first line carries the interactive prompt in front of it
    let clean = match line.find(" > ") {
        Some(i) if line[..i].contains("afc:") => &line[i + 3..],
        _ => line,
    };
    let parts: Vec<&str> = clean.split_whitespace().collect();
    if parts.len() < 10 {
        return None;
    }
    let kind = parts[0].chars().next()?;
    if kind != 'd' && kind != '-' {
        return None;
    }
    let name = parts[9..].join(" ");
    if name.is_empty() || name.starts_with('.') {
        return None;
    }
    let path = if parent.is_empty() {
        name.clone()
    } else {
        format!("{}/{}", parent, name)
    };
    Some(AppFileEntry {
        is_dir: kind == 'd',
        size_bytes: if kind == 'd' { 0 } else { parts[4].parse().unwrap_or(0) },
        date: format!("{} {} {} {}", parts[5], parts[6], parts[7], parts[8]),
        name,
        path,
    })
}

/// Run one afcclient session inside an app's Documents with the given commands
async fn run_session(udid: &str, bundle_id: &str, script: String) -> Result<std::process::Output, String> {
    let mut child = Bridge::tokio_cmd("afcclient")
        .kill_on_drop(true)
        .arg("-u")
        .arg(udid)
        .arg("--documents")
        .arg(bundle_id)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .map_err(|e| format!("afcclient ishga tushmadi: {}", e))?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(script.as_bytes()).await.map_err(|e| e.to_string())?;
        let _ = stdin.flush().await;
    }
    child.wait_with_output().await.map_err(|e| e.to_string())
}

/// Files and folders of one folder inside the app (folders first, then by name)
pub async fn list_dir(udid: &str, bundle_id: &str, rel: &str) -> Result<Vec<AppFileEntry>, String> {
    let rel = checked_rel(rel)?;
    let script = format!("ls -l \"{}\"\nexit\n", device_path(rel));
    let out = tokio::time::timeout(std::time::Duration::from_secs(30), run_session(udid, bundle_id, script))
        .await
        .map_err(|_| "Ilova papkasi javob bermadi".to_string())??;
    let stdout = String::from_utf8_lossy(&out.stdout);
    let stderr = String::from_utf8_lossy(&out.stderr);
    if stderr.contains("InstallationLookupFailed") || stderr.contains("ApplicationLookupFailed") {
        return Err("Bu ilova papkasini kabel orqali o'qib bo'lmaydi".into());
    }
    let mut entries: Vec<AppFileEntry> = stdout.lines().filter_map(|l| parse_ls_line(l, rel)).collect();
    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(entries)
}

/// Copy the picked files/folders to <dest>/<app name>/..., keeping their sub-folders
pub async fn export(
    udid: &str,
    bundle_id: &str,
    app_name: &str,
    destination_dir: &str,
    paths: Vec<String>,
) -> Result<usize, String> {
    FileExporter::reset_cancel();
    let root = app_folder(&FileExporter::resolve_path(destination_dir), app_name);
    let mut script = String::new();
    for p in &paths {
        let rel = checked_rel(p)?;
        let local = root.join(rel);
        if let Some(parent) = local.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|e| format!("Papka yaratib bo'lmadi ({}): {}", parent.display(), e))?;
        }
        script.push_str(&format!("get -rf \"{}\" \"{}\"\n", device_path(rel), local.display()));
    }
    script.push_str("exit\n");

    let out = run_session(udid, bundle_id, script).await?;
    if FileExporter::is_cancelled() {
        return Err("Eksport bekor qilindi".into());
    }
    if !out.status.success() {
        return Err(format!(
            "Ilova fayllarini ko'chirib bo'lmadi: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        ));
    }
    Ok(paths.len())
}

/// Which of these entries already have a copy on the Mac (files: same size, folders: exist)
pub async fn saved_paths(destination_dir: &str, app_name: &str, entries: Vec<(String, u64, bool)>) -> Vec<String> {
    let root = app_folder(&FileExporter::resolve_path(destination_dir), app_name);
    let mut saved = Vec::new();
    for (rel, size, is_dir) in entries {
        let Ok(clean) = checked_rel(&rel) else { continue };
        let ok = match tokio::fs::metadata(root.join(clean)).await {
            Ok(m) if is_dir => m.is_dir(),
            Ok(m) => m.is_file() && m.len() == size,
            Err(_) => false,
        };
        if ok {
            saved.push(rel);
        }
    }
    saved
}

/// Local path of a saved copy (to show it in Finder); the app folder when rel is empty
pub fn local_copy(destination_dir: &str, app_name: &str, rel: &str) -> Result<PathBuf, String> {
    let root = app_folder(&FileExporter::resolve_path(destination_dir), app_name);
    let rel = checked_rel(rel)?;
    Ok(if rel.is_empty() { root } else { root.join(rel) })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_prompt_and_spaces() {
        let e = parse_ls_line(
            "afc:/ > -rw-r--r--    1 mobile mobile          0 18 Nov 2026 17:42:02 Place media here",
            "",
        )
        .unwrap();
        assert_eq!(e.name, "Place media here");
        assert!(!e.is_dir);
        let d = parse_ls_line("drwxr-xr-x 3 mobile mobile 128 04 Nov 2026 19:57:19 UpgradeFile", "A").unwrap();
        assert!(d.is_dir);
        assert_eq!(d.path, "A/UpgradeFile");
    }

    #[test]
    fn rejects_parent_paths() {
        assert!(checked_rel("../etc").is_err());
        assert!(checked_rel("a/../../b").is_err());
        assert_eq!(checked_rel("/a/b/").unwrap(), "a/b");
        assert_eq!(checked_rel("").unwrap(), "");
    }
}
