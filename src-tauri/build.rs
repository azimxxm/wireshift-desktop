use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::SystemTime;

const WSMEDIA_SRC_DIR: &str = "helpers/wsmedia";
const WSMEDIA_OUT: &str = "resources/bin/wsmedia";
const WSMEDIA_TARGET: &str = "arm64-apple-macos13.0";
const WSMEDIA_FRAMEWORKS: [&str; 6] = [
    "ImageCaptureCore",
    "Vision",
    "AVFoundation",
    "CoreMedia",
    "VideoToolbox",
    "ImageIO",
];

fn main() {
    // Build the helper first so the bundled resources/bin folder is complete for tauri_build.
    build_wsmedia();
    tauri_build::build()
}

/// Compiles the ImageCaptureCore helper (macOS only) when it is missing or older than its sources.
fn build_wsmedia() {
    println!("cargo:rerun-if-changed={WSMEDIA_SRC_DIR}");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("macos") {
        return;
    }

    let sources = swift_sources(Path::new(WSMEDIA_SRC_DIR));
    if sources.is_empty() {
        panic!("no .swift files found in {WSMEDIA_SRC_DIR}");
    }
    let out = Path::new(WSMEDIA_OUT);
    if is_up_to_date(out, &sources) {
        return;
    }
    if let Some(dir) = out.parent() {
        fs::create_dir_all(dir)
            .unwrap_or_else(|err| panic!("cannot create {}: {err}", dir.display()));
    }

    let output = Command::new("swiftc")
        .args(["-O", "-target", WSMEDIA_TARGET])
        .args(WSMEDIA_FRAMEWORKS.iter().flat_map(|name| ["-framework", name]))
        .args(["-o", WSMEDIA_OUT])
        .args(&sources)
        .output()
        .unwrap_or_else(|err| {
            panic!("could not run swiftc (are Xcode / Command Line Tools installed?): {err}")
        });
    if !output.status.success() {
        panic!(
            "swiftc failed to build {WSMEDIA_OUT} ({}):\n{}{}",
            output.status,
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
    }
}

fn swift_sources(dir: &Path) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = fs::read_dir(dir)
        .map(|entries| {
            entries
                .filter_map(Result::ok)
                .map(|entry| entry.path())
                .filter(|path| path.extension().is_some_and(|ext| ext == "swift"))
                .collect()
        })
        .unwrap_or_default();
    files.sort();
    files
}

fn modified(path: &Path) -> Option<SystemTime> {
    fs::metadata(path).and_then(|meta| meta.modified()).ok()
}

/// True when the output exists and no source file is newer than it.
fn is_up_to_date(out: &Path, sources: &[PathBuf]) -> bool {
    let Some(built) = modified(out) else {
        return false;
    };
    sources
        .iter()
        .all(|src| modified(src).is_some_and(|changed| changed <= built))
}
