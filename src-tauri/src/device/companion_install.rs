//! Installs the WireShift iPhone app from inside the Mac app.
//!
//! A free Apple ID can only sign through Xcode, so this checks the requirements one by one
//! (shown as a checklist), then builds the bundled project (resources/companion) with
//! `xcodebuild -allowProvisioningUpdates`, installs it with `devicectl` and opens it.

use crate::device::{companion, FileExporter};
use serde::Serialize;
use std::path::{Path, PathBuf};
use tokio::process::Command;

const PROJECT: &str = "WireShiftCompanion.xcodeproj";
const SCHEME: &str = "WireShiftCompanion";
/// a clean build plus derived data takes about this much
const MIN_FREE_BYTES: u64 = 1536 * 1024 * 1024;
const XCODE_APP_STORE: &str = "macappstore://apps.apple.com/app/id497799835";

#[derive(Debug, Clone, Serialize)]
pub struct Check {
    /// xcode | xcode_ready | apple_id | iphone | developer_mode | disk
    pub id: &'static str,
    pub ok: bool,
    /// extra info for the row (team name, free space…)
    pub detail: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Checklist {
    pub checks: Vec<Check>,
    pub installed: bool,
    pub ready: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct InstallOutcome {
    /// false = installed, but the phone has not trusted the developer yet
    pub launched: bool,
}

pub async fn checklist(udid: &str) -> Checklist {
    let xcode = xcode_path().await;
    let xcode_ok = xcode.is_some();
    let first_launch_ok = xcode_ok && run_ok("xcodebuild", &["-checkFirstLaunchStatus"]).await;
    let team = free_team().await;
    let device = device_info(udid).await;
    let paired = device.as_ref().is_some_and(|d| d.paired);
    let dev_mode = device.as_ref().is_some_and(|d| d.developer_mode);
    let free = free_bytes(&FileExporter::cache_root()).unwrap_or(0);
    let checks = vec![
        Check { id: "xcode", ok: xcode_ok, detail: xcode },
        Check { id: "xcode_ready", ok: first_launch_ok, detail: None },
        Check { id: "apple_id", ok: team.is_some(), detail: team.map(|t| t.name) },
        Check { id: "iphone", ok: paired, detail: None },
        Check { id: "developer_mode", ok: dev_mode, detail: None },
        Check { id: "disk", ok: free >= MIN_FREE_BYTES, detail: Some(format!("{:.1} GB", free as f64 / 1e9)) },
    ];
    let ready = checks.iter().all(|c| c.ok);
    let installed = installed(udid).await;
    Checklist { checks, installed, ready }
}

pub async fn installed(udid: &str) -> bool {
    let udid = udid.to_string();
    tokio::task::spawn_blocking(move || {
        crate::device::native::list_shared_apps(&udid)
            .map(|apps| apps.iter().any(|a| a.bundle_id == companion::BUNDLE_ID))
            .unwrap_or(false)
    })
    .await
    .unwrap_or(false)
}

/// Build -> install -> open. `stage` gets build | install | launch.
pub async fn install(udid: &str, stage: &(dyn Fn(&str) + Send + Sync)) -> Result<InstallOutcome, String> {
    let list = checklist(udid).await;
    if let Some(missing) = list.checks.iter().find(|c| !c.ok) {
        return Err(format!("Shart bajarilmagan: {}", missing.id));
    }
    let team = free_team().await.ok_or("Xcode'da Apple ID topilmadi")?;
    let work = FileExporter::cache_root().join("companion");
    let src = work.join("src");
    copy_project(&src).await?;

    stage("build");
    let app = build(udid, &src, &work.join("build"), &team.id).await?;
    stage("install");
    let out = Command::new("xcrun")
        .args(["devicectl", "device", "install", "app", "--device", udid])
        .arg(&app)
        .output()
        .await
        .map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(explain(&String::from_utf8_lossy(&out.stderr), "Telefonga o'rnatib bo'lmadi"));
    }
    stage("launch");
    let launched = launch(udid).await;
    Ok(InstallOutcome { launched })
}

/// Brings the installed app to the front on the phone (needs the phone unlocked).
pub async fn launch(udid: &str) -> bool {
    Command::new("xcrun")
        .args(["devicectl", "device", "process", "launch", "--device", udid, companion::BUNDLE_ID])
        .output()
        .await
        .map(|o| o.status.success())
        .unwrap_or(false)
}

/// Opens what the user needs to fix a failed check.
pub async fn open_help(target: &str) -> Result<(), String> {
    let status = match target {
        "appstore" => Command::new("/usr/bin/open").arg(XCODE_APP_STORE).status().await,
        "xcode" => Command::new("/usr/bin/open").args(["-a", "Xcode"]).status().await,
        _ => return Err("unknown target".into()),
    };
    status.map_err(|e| e.to_string())?;
    Ok(())
}

async fn build(udid: &str, src: &Path, derived: &Path, team: &str) -> Result<PathBuf, String> {
    let out = Command::new("xcodebuild")
        .arg("-project")
        .arg(src.join(PROJECT))
        .args(["-scheme", SCHEME, "-destination"])
        .arg(format!("id={}", udid))
        .arg("-derivedDataPath")
        .arg(derived)
        .args(["-allowProvisioningUpdates", "-quiet", "build"])
        .arg(format!("DEVELOPMENT_TEAM={}", team))
        .output()
        .await
        .map_err(|e| format!("xcodebuild ishga tushmadi: {}", e))?;
    if !out.status.success() {
        let text = format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr));
        tracing::warn!("companion build failed: {}", text.lines().filter(|l| l.contains("error")).collect::<Vec<_>>().join(" | "));
        return Err(explain(&text, "Ilovani build qilib bo'lmadi"));
    }
    let app = derived.join("Build/Products/Debug-iphoneos/WireShift.app");
    if !app.exists() {
        return Err("Build tugadi, lekin ilova fayli topilmadi".into());
    }
    Ok(app)
}

/// Turns the usual Xcode / devicectl failures into a sentence the user can act on.
fn explain(output: &str, fallback: &str) -> String {
    let lower = output.to_lowercase();
    let hint = if lower.contains("no account") || lower.contains("sign in") {
        "Xcode → Settings → Accounts'da Apple ID bilan kiring"
    } else if lower.contains("developer mode") {
        "iPhone'da Developer Mode'ni yoqing (Settings → Privacy & Security)"
    } else if lower.contains("maximum number") || lower.contains("app ids") {
        "Bepul Apple ID haftalik limitiga yetdi — 7 kundan keyin urinib ko'ring"
    } else if lower.contains("locked") {
        "iPhone qulfini oching va qayta urinib ko'ring"
    } else if lower.contains("no space") {
        "Mac diskida joy yetmaydi"
    } else {
        return fallback.to_string();
    };
    format!("{}: {}", fallback, hint)
}

/// The project shipped inside the app (copied by build.rs), into a writable folder.
async fn copy_project(dest: &Path) -> Result<(), String> {
    let source = bundled_project().ok_or("Ilova loyihasi Mac ilovasi ichida topilmadi")?;
    let _ = tokio::fs::remove_dir_all(dest).await;
    if let Some(parent) = dest.parent() {
        tokio::fs::create_dir_all(parent).await.map_err(|e| format!("Kesh papkasi yaratilmadi: {}", e))?;
    }
    let status = Command::new("/bin/cp")
        .arg("-R")
        .arg(&source)
        .arg(dest)
        .status()
        .await
        .map_err(|e| e.to_string())?;
    if !status.success() {
        return Err("Loyihani nusxalab bo'lmadi".into());
    }
    Ok(())
}

fn bundled_project() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(contents) = std::env::current_exe().ok().and_then(|e| e.parent()?.parent().map(Path::to_path_buf)) {
        candidates.push(contents.join("Resources/resources/companion"));
        candidates.push(contents.join("Resources/companion"));
    }
    candidates.push(PathBuf::from("resources/companion"));
    candidates.push(PathBuf::from("src-tauri/resources/companion"));
    candidates.into_iter().find(|p| p.join(PROJECT).exists())
}

async fn xcode_path() -> Option<String> {
    let out = Command::new("xcode-select").arg("-p").output().await.ok()?;
    let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
    // Command Line Tools alone can't build iPhone apps
    (path.contains(".app/Contents/Developer") && Path::new(&path).join("usr/bin/xcodebuild").exists()).then_some(path)
}

async fn run_ok(tool: &str, args: &[&str]) -> bool {
    Command::new(tool).args(args).output().await.map(|o| o.status.success()).unwrap_or(false)
}

#[derive(Debug, Clone, PartialEq)]
struct Team {
    id: String,
    name: String,
}

/// Xcode's signed-in teams; the free "Personal Team" first, as the user chose.
async fn free_team() -> Option<Team> {
    let out = Command::new("defaults")
        .args(["read", "com.apple.dt.Xcode", "IDEProvisioningTeamByIdentifier"])
        .output()
        .await
        .ok()?;
    pick_team(&String::from_utf8_lossy(&out.stdout))
}

fn pick_team(text: &str) -> Option<Team> {
    let field = |block: &str, key: &str| -> Option<String> {
        let line = block.lines().find(|l| l.trim_start().starts_with(key))?;
        let value = line.split_once('=')?.1.trim().trim_end_matches(';').trim().trim_matches('"');
        Some(value.to_string())
    };
    let mut teams: Vec<(bool, Team)> = text
        .split('}')
        .filter_map(|block| {
            let id = field(block, "teamID")?;
            let name = field(block, "teamName").unwrap_or_else(|| id.clone());
            let free = field(block, "isFreeProvisioningTeam").as_deref() == Some("1");
            Some((free, Team { id, name }))
        })
        .collect();
    teams.sort_by_key(|(free, _)| !free);
    teams.into_iter().next().map(|(_, team)| team)
}

struct DeviceInfo {
    paired: bool,
    developer_mode: bool,
}

async fn device_info(udid: &str) -> Option<DeviceInfo> {
    let file = FileExporter::cache_root().join(format!("devicectl-{}.json", udid));
    let ok = Command::new("xcrun")
        .args(["devicectl", "device", "info", "details", "--device", udid, "--json-output"])
        .arg(&file)
        .output()
        .await
        .map(|o| o.status.success())
        .unwrap_or(false);
    let text = tokio::fs::read_to_string(&file).await.ok();
    let _ = tokio::fs::remove_file(&file).await;
    if !ok {
        return None;
    }
    let json: serde_json::Value = serde_json::from_str(&text?).ok()?;
    let result = json.get("result")?;
    Some(DeviceInfo {
        paired: result.pointer("/connectionProperties/pairingState").and_then(|v| v.as_str()) == Some("paired"),
        developer_mode: result.pointer("/deviceProperties/developerModeStatus").and_then(|v| v.as_str()) == Some("enabled"),
    })
}

fn free_bytes(path: &Path) -> Option<u64> {
    use std::os::unix::ffi::OsStrExt;
    let mut dir = path.to_path_buf();
    while !dir.exists() {
        dir = dir.parent()?.to_path_buf();
    }
    let c = std::ffi::CString::new(dir.as_os_str().as_bytes()).ok()?;
    let mut st: libc::statvfs = unsafe { std::mem::zeroed() };
    // SAFETY: c is a valid NUL-terminated path and st is a writable statvfs
    if unsafe { libc::statvfs(c.as_ptr(), &mut st) } != 0 {
        return None;
    }
    Some(st.f_bavail as u64 * st.f_frsize as u64)
}

#[cfg(test)]
mod tests {
    use super::*;

    const XCODE_TEAMS: &str = r#"{
    "469975A7" =     (
                {
            isFreeProvisioningTeam = 0;
            teamID = ZDBP5RSRZF;
            teamName = "Vipads MCHJ";
            teamType = Company;
        },
                {
            isFreeProvisioningTeam = 1;
            teamID = L685975CKQ;
            teamName = "Coding Tech (Personal Team)";
            teamType = "Personal Team";
        }
    );
}"#;

    #[test]
    fn picks_the_free_personal_team_first() {
        let team = pick_team(XCODE_TEAMS).unwrap();
        assert_eq!(team, Team { id: "L685975CKQ".into(), name: "Coding Tech (Personal Team)".into() });
    }

    #[test]
    fn no_teams_means_no_apple_id() {
        assert_eq!(pick_team(""), None);
    }

    // Rebuilds and reinstalls the iPhone app on a real phone:
    // WS_UDID=... cargo test companion_install_real -- --ignored --nocapture
    #[tokio::test]
    #[ignore]
    async fn companion_install_real() {
        let udid = std::env::var("WS_UDID").expect("WS_UDID");
        let list = checklist(&udid).await;
        println!("{}", serde_json::to_string_pretty(&list).unwrap());
        let started = std::time::Instant::now();
        let outcome = install(&udid, &|s| println!("stage: {}", s)).await;
        println!("{:?} in {:.0}s", outcome, started.elapsed().as_secs_f64());
    }

    #[test]
    fn explains_common_failures() {
        assert!(explain("error: No Account for Team", "x").contains("Accounts"));
        assert!(explain("Developer Mode disabled", "x").contains("Developer Mode"));
        assert_eq!(explain("something else", "Fallback"), "Fallback");
    }
}
