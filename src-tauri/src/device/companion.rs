//! Talks to the WireShift companion app on the iPhone (ios/WireShiftCompanion).
//!
//! Big files go the fast way: AFC into the app's Documents/Inbox (house_arrest).
//! Commands are small JSON lines over a TCP connection that usbmuxd carries through
//! the USB cable. The app then moves the files into Photos or deletes assets there.
//! When the app is not installed or not open, every caller falls back to the old paths.

use crate::device::importer::{FileImporter, ImportResult};
use crate::device::native;
use serde::Serialize;
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::os::unix::net::UnixStream;
use std::time::Duration;

pub const BUNDLE_ID: &str = "uz.azimjondev.wireshift.companion";
const PORT: u16 = 47125;
// not "Inbox": iOS keeps Documents/Inbox for itself and refuses to create it over AFC (error 10)
const INBOX: &str = "Incoming";
/// hello must be quick: it runs before every phone action to pick the path
const HELLO_TIMEOUT: Duration = Duration::from_secs(3);
/// delete and replace wait for the user to tap "Allow" on the phone
const CONFIRM_TIMEOUT: Duration = Duration::from_secs(300);
/// moving files into Photos is quick, but thousands of files add up
const IMPORT_TIMEOUT: Duration = Duration::from_secs(1800);

#[derive(Debug, Clone, Serialize)]
pub struct Status {
    pub version: String,
    /// authorized | limited | denied | not_determined
    pub photos: String,
    /// unix seconds when the free-account signature runs out (reinstall then)
    pub expires: Option<f64>,
}

impl Status {
    pub fn usable(&self) -> bool {
        self.photos == "authorized"
    }
}

/// None when the app is not installed, not open, or the phone is not on USB.
pub fn status(udid: &str) -> Option<Status> {
    let reply = request(udid, json!({ "cmd": "hello" }), HELLO_TIMEOUT, &mut |_, _| {}).ok()?;
    Some(Status {
        version: reply.get("version").and_then(Value::as_str).unwrap_or("").to_string(),
        photos: reply.get("photos").and_then(Value::as_str).unwrap_or("").to_string(),
        expires: reply.get("expires").and_then(Value::as_f64),
    })
}

/// Copies Mac files into the app's inbox, then has the app move them into Photos.
pub fn import_to_photos(udid: &str, paths: &[String], progress: &mut dyn FnMut(usize, usize)) -> Result<Value, String> {
    ensure_ready(udid)?;
    let uploaded: ImportResult = FileImporter::import(udid, BUNDLE_ID, INBOX, paths)?;
    let files: Vec<Value> = uploaded.remote_paths.iter().map(|name| json!({ "name": name })).collect();
    request(udid, json!({ "cmd": "import", "files": files }), IMPORT_TIMEOUT, progress)
}

/// Deletes Photos assets by localIdentifier; the phone asks the user once for the batch.
pub fn delete(udid: &str, local_ids: &[String]) -> Result<Value, String> {
    request(udid, json!({ "cmd": "delete", "ids": local_ids }), CONFIRM_TIMEOUT, &mut |_, _| {})
}

/// Puts each compressed Mac file into Photos in place of its original
/// (same date, place, favorite flag and albums), then deletes the originals after one confirm.
pub fn replace(udid: &str, items: &[(String, String)], progress: &mut dyn FnMut(usize, usize)) -> Result<Value, String> {
    ensure_ready(udid)?;
    let locals: Vec<String> = items.iter().map(|(_, file)| file.clone()).collect();
    let uploaded = FileImporter::import(udid, BUNDLE_ID, INBOX, &locals)?;
    if uploaded.remote_paths.len() != items.len() {
        return Err("Hamma fayl telefonga yetib bormadi".into());
    }
    let pairs: Vec<Value> = items
        .iter()
        .zip(&uploaded.remote_paths)
        .map(|((original, _), name)| json!({ "original": original, "file": name }))
        .collect();
    request(udid, json!({ "cmd": "replace", "items": pairs }), CONFIRM_TIMEOUT, progress)
}

/// Checked before uploading gigabytes, so a closed app fails fast with a clear hint.
fn ensure_ready(udid: &str) -> Result<(), String> {
    match status(udid) {
        None => Err("iPhone'da WireShift ilovasini oching va ekranda qoldiring".into()),
        Some(s) if !s.usable() => Err("WireShift ilovasida Rasmlarga to'liq ruxsat bering (Settings → WireShift → Photos → Full Access)".into()),
        Some(_) => Ok(()),
    }
}

/// One request on a fresh connection: send a line, skip progress events, return the reply.
fn request(udid: &str, mut body: Value, timeout: Duration, progress: &mut dyn FnMut(usize, usize)) -> Result<Value, String> {
    const ID: i64 = 1;
    body["id"] = json!(ID);
    let stream = native::connect_port(udid, PORT)?;
    stream.set_read_timeout(Some(timeout)).map_err(|e| e.to_string())?;
    stream.set_write_timeout(Some(HELLO_TIMEOUT)).map_err(|e| e.to_string())?;
    let mut writer = stream.try_clone().map_err(|e| e.to_string())?;
    let mut line = serde_json::to_vec(&body).map_err(|e| e.to_string())?;
    line.push(b'\n');
    writer.write_all(&line).map_err(|e| format!("Ilovaga yuborib bo'lmadi: {}", e))?;
    read_reply(stream, ID, progress)
}

fn read_reply(stream: UnixStream, id: i64, progress: &mut dyn FnMut(usize, usize)) -> Result<Value, String> {
    let mut reader = BufReader::new(stream);
    let mut line = String::new();
    loop {
        line.clear();
        let n = reader.read_line(&mut line).map_err(|e| format!("Ilova javob bermadi: {}", e))?;
        if n == 0 {
            return Err("Ilova ulanishni yopdi (ilova ochiqmi?)".into());
        }
        let Ok(value) = serde_json::from_str::<Value>(line.trim()) else { continue };
        if value.get("event").and_then(Value::as_str) == Some("progress") {
            let done = value.get("done").and_then(Value::as_u64).unwrap_or(0) as usize;
            let total = value.get("total").and_then(Value::as_u64).unwrap_or(0) as usize;
            progress(done, total);
            continue;
        }
        if value.get("id").and_then(Value::as_i64) != Some(id) {
            continue;
        }
        return reply_result(value);
    }
}

fn reply_result(value: Value) -> Result<Value, String> {
    if value.get("ok").and_then(Value::as_bool) == Some(true) {
        return Ok(value);
    }
    Err(value.get("error").and_then(Value::as_str).unwrap_or("Ilova xato qaytardi").to_string())
}

/// Photos localIdentifier from the asset's ZUUID in Photos.sqlite
pub fn local_identifier(uuid: &str) -> String {
    format!("{}/L0/001", uuid)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_local_identifiers() {
        assert_eq!(local_identifier("ABC-123"), "ABC-123/L0/001");
    }

    #[test]
    fn reads_reply_after_progress_events() {
        let (mac, phone) = UnixStream::pair().unwrap();
        let mut phone = phone;
        phone
            .write_all(b"{\"event\":\"progress\",\"id\":1,\"done\":1,\"total\":2}\nnot json\n{\"id\":1,\"ok\":true,\"imported\":[]}\n")
            .unwrap();
        let mut seen = Vec::new();
        let reply = read_reply(mac, 1, &mut |d, t| seen.push((d, t))).unwrap();
        assert_eq!(seen, vec![(1, 2)]);
        assert!(reply.get("imported").is_some());
    }

    // WS_UDID=... cargo test companion_status_real -- --ignored --nocapture
    #[test]
    #[ignore]
    fn companion_status_real() {
        let udid = std::env::var("WS_UDID").expect("WS_UDID");
        println!("connect: {:?}", native::connect_port(&udid, PORT).map(|_| "ok"));
        println!("hello: {:?}", request(&udid, json!({ "cmd": "hello" }), HELLO_TIMEOUT, &mut |_, _| {}));
        println!("status: {:?}", status(&udid));
    }

    // WS_UDID=... cargo test companion_wake_real -- --ignored --nocapture
    #[tokio::test]
    #[ignore]
    async fn companion_wake_real() {
        let udid = std::env::var("WS_UDID").expect("WS_UDID");
        println!("closed status: {:?}", status(&udid).is_some());
        let started = std::time::Instant::now();
        println!("launch: {}", crate::device::companion_install::launch(&udid).await);
        for _ in 0..8 {
            tokio::time::sleep(std::time::Duration::from_millis(750)).await;
            if let Some(s) = status(&udid) {
                println!("awake after {:.1}s: {:?}", started.elapsed().as_secs_f64(), s);
                return;
            }
        }
        println!("still closed");
    }

    // Needs the phone with the app open. Adds WS_FILE to Photos and prints the speed:
    // WS_UDID=... WS_FILE=/path/video.mov cargo test companion_real -- --ignored --nocapture
    #[test]
    #[ignore]
    fn companion_real_import_speed() {
        let udid = std::env::var("WS_UDID").expect("WS_UDID");
        let file = std::env::var("WS_FILE").expect("WS_FILE");
        println!("hello: {:?}", request(&udid, json!({ "cmd": "hello" }), HELLO_TIMEOUT, &mut |_, _| {}));
        println!("status: {:?}", status(&udid));
        let mb = std::fs::metadata(&file).unwrap().len() as f64 / 1_048_576.0;
        let started = std::time::Instant::now();
        let reply = import_to_photos(&udid, &[file], &mut |d, t| println!("photos {}/{}", d, t)).expect("import");
        let secs = started.elapsed().as_secs_f64();
        println!("{:.0} MB in {:.1}s = {:.0} MB/s -> {}", mb, secs, mb / secs, reply);
    }

    #[test]
    fn error_replies_become_errors() {
        let err = reply_result(json!({ "id": 1, "ok": false, "error": "rad etildi" })).unwrap_err();
        assert_eq!(err, "rad etildi");
    }
}
