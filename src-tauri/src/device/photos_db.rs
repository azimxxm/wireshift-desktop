//! iOS Photos library metadata, read from the phone's own `/PhotoData/Photos.sqlite`
//! (readable over plain AFC). Gives screenshot flags, durations, sizes, burst ids,
//! favourites and iOS's own duplicate detection without copying any photo.
//! Column names drift between iOS versions, so every optional column is checked first.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use rusqlite::{Connection, OpenFlags};
use tokio::io::AsyncWriteExt;

use super::{Bridge, FileExporter};

const DB_FILES: [&str; 3] = ["Photos.sqlite", "Photos.sqlite-wal", "Photos.sqlite-shm"];

/// Seconds between 1970-01-01 and 2001-01-01 (Core Data dates start in 2001)
const CORE_DATA_EPOCH: f64 = 978_307_200.0;

#[derive(Debug, Clone, Default, serde::Serialize, serde::Deserialize)]
pub struct AssetMeta {
    /// Same form as the gallery catalog: "/DCIM/107APPLE/IMG_7875.PNG"
    pub path: String,
    pub is_video: bool,
    pub width: i64,
    pub height: i64,
    pub duration: f64,
    pub favorite: bool,
    pub hidden: bool,
    pub screenshot: bool,
    pub live_photo: bool,
    /// Burst series id (photos shot in one burst share it)
    pub burst: Option<String>,
    /// iOS "Duplicates" album id: assets iOS itself considers duplicates share it
    pub ios_duplicate_group: Option<i64>,
    /// Hash of the original file bytes; equal hash = byte-identical copy
    pub original_hash: Option<String>,
    pub original_size: Option<i64>,
    /// iOS overall aesthetic score, 0..1 (0 when not computed yet)
    pub aesthetic: Option<f64>,
    /// Unix seconds
    pub created: Option<f64>,
}

fn cache_dir(udid: &str) -> PathBuf {
    FileExporter::cache_root().join("photosdb").join(udid)
}

/// Copy the database (+ WAL so recent changes are included) in one afcclient session
pub async fn fetch(udid: &str) -> Result<PathBuf, String> {
    let dir = cache_dir(udid);
    tokio::fs::create_dir_all(&dir)
        .await
        .map_err(|e| format!("Kesh papkasini yaratib bo'lmadi: {}", e))?;
    // stale WAL/SHM next to a fresh main file would corrupt the read
    for f in DB_FILES {
        let _ = tokio::fs::remove_file(dir.join(f)).await;
    }
    let mut script = String::new();
    for f in DB_FILES {
        script.push_str(&format!("get \"/PhotoData/{}\" \"{}\"\n", f, dir.join(f).display()));
    }
    script.push_str("exit\n");

    let mut child = Bridge::tokio_cmd("afcclient")
        .kill_on_drop(true)
        .arg("-u")
        .arg(udid)
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .map_err(|e| format!("afcclient ishga tushmadi: {}", e))?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(script.as_bytes()).await.map_err(|e| e.to_string())?;
    }
    let out = tokio::time::timeout(std::time::Duration::from_secs(300), child.wait_with_output())
        .await
        .map_err(|_| "Rasmlar bazasini ko'chirish juda uzoq davom etdi".to_string())?
        .map_err(|e| e.to_string())?;
    let main = dir.join(DB_FILES[0]);
    let ok = tokio::fs::metadata(&main).await.map(|m| m.len() > 0).unwrap_or(false);
    if !ok {
        return Err(format!(
            "Rasmlar bazasini o'qib bo'lmadi: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        ));
    }
    Ok(main)
}

fn columns(conn: &Connection, table: &str) -> HashSet<String> {
    let mut set = HashSet::new();
    if let Ok(mut stmt) = conn.prepare(&format!("PRAGMA table_info({})", table)) {
        if let Ok(rows) = stmt.query_map([], |r| r.get::<_, String>(1)) {
            set.extend(rows.flatten());
        }
    }
    set
}

/// "a.ZFAVORITE" when the column exists, otherwise "NULL" (keeps one query for every iOS)
fn col(cols: &HashSet<String>, alias: &str, name: &str) -> String {
    if cols.contains(name) {
        format!("{}.{}", alias, name)
    } else {
        "NULL".to_string()
    }
}

/// "DCIM/107APPLE" + "IMG_1.PNG" -> "/DCIM/107APPLE/IMG_1.PNG"
pub fn catalog_path(directory: &str, filename: &str) -> String {
    format!("/{}/{}", directory.trim_matches('/'), filename)
}

fn hash_hex(v: rusqlite::types::ValueRef) -> Option<String> {
    use rusqlite::types::ValueRef::*;
    match v {
        Blob(b) if !b.is_empty() => Some(b.iter().map(|x| format!("{:02x}", x)).collect()),
        Text(t) if !t.is_empty() => Some(String::from_utf8_lossy(t).into_owned()),
        _ => None,
    }
}

/// Device paths ("/DCIM/104APPLE/IMG_1.HEIC") of assets in "Recently Deleted".
/// Their files stay in DCIM for 30 days, so AFC still lists them.
pub fn trashed_paths(db: &Path) -> Result<std::collections::HashSet<String>, String> {
    let conn = rusqlite::Connection::open_with_flags(db, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| format!("Photos bazasi ochilmadi: {}", e))?;
    let has_col = conn
        .prepare("SELECT 1 FROM pragma_table_info('ZASSET') WHERE name = 'ZTRASHEDSTATE'")
        .and_then(|mut s| s.exists([]))
        .unwrap_or(false);
    if !has_col {
        return Ok(Default::default());
    }
    let mut stmt = conn
        .prepare("SELECT ZDIRECTORY, ZFILENAME FROM ZASSET WHERE ZTRASHEDSTATE = 1 AND ZDIRECTORY IS NOT NULL AND ZFILENAME IS NOT NULL")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| Ok(format!("/{}/{}", r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .map_err(|e| e.to_string())?;
    Ok(rows.filter_map(Result::ok).collect())
}

/// Photos localIdentifier UUIDs (ZUUID) for these device paths ("/DCIM/105APPLE/IMG_1.MOV")
pub fn uuids(db: &Path, paths: &[String]) -> Result<std::collections::HashMap<String, String>, String> {
    let conn = Connection::open_with_flags(db, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| format!("Photos bazasi ochilmadi: {}", e))?;
    let wanted: HashSet<&str> = paths.iter().map(String::as_str).collect();
    let mut stmt = conn
        .prepare("SELECT ZDIRECTORY, ZFILENAME, ZUUID FROM ZASSET WHERE ZUUID IS NOT NULL AND ZDIRECTORY IS NOT NULL AND ZFILENAME IS NOT NULL")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| Ok((catalog_path(&r.get::<_, String>(0)?, &r.get::<_, String>(1)?), r.get::<_, String>(2)?)))
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().filter(|(path, _)| wanted.contains(path.as_str())).collect())
}

/// Copied database for this phone, fetched again when it is missing
pub async fn cached_or_fetch(udid: &str) -> Result<PathBuf, String> {
    let main = cache_dir(udid).join(DB_FILES[0]);
    if tokio::fs::metadata(&main).await.map(|m| m.len() > 0).unwrap_or(false) {
        return Ok(main);
    }
    fetch(udid).await
}

/// "Recently saved / edited / shared" look this far back, like the Photos app
const RECENT_SECS: f64 = 30.0 * 86_400.0;
const CAMERA_BUNDLE: &str = "com.apple.camera";
const PRORES_CODECS: [&str; 6] = ["apcn", "apch", "apcs", "apco", "ap4h", "ap4x"];

/// Raw Photos.sqlite values that decide which Photos collections an asset belongs to
#[derive(Debug, Default)]
struct TagRow {
    is_video: bool,
    subtype: i64,
    depth: i64,
    front_camera: bool,
    screenshot: bool,
    favorite: bool,
    hidden: bool,
    duplicate: bool,
    codec: String,
    imported_by: String,
    /// Unix seconds; 0 = never
    added: f64,
    edited: f64,
    shared: f64,
}

/// Names match the collections in iOS Photos > Collections (Media Types, Utilities).
/// Column values were checked against a real iOS library; slo-mo and time-lapse subtypes
/// (101, 102) are the documented ones, that library had none to confirm.
fn classify(row: &TagRow, now: f64) -> Vec<&'static str> {
    let recent = |when: f64| when > 0.0 && now - when <= RECENT_SECS;
    let checks = [
        ("selfie", row.front_camera),
        ("live", !row.is_video && row.subtype == 2),
        ("portrait", !row.is_video && row.depth == 1),
        ("panorama", !row.is_video && row.subtype == 1),
        ("cinematic", row.is_video && row.depth == 2),
        ("slomo", row.is_video && row.subtype == 101),
        ("timelapse", row.is_video && row.subtype == 102),
        ("screenshot", row.screenshot),
        ("prores", row.is_video && PRORES_CODECS.contains(&row.codec.as_str())),
        ("favorite", row.favorite),
        ("hidden", row.hidden),
        ("duplicate", row.duplicate),
        ("saved", recent(row.added) && !row.imported_by.is_empty() && row.imported_by != CAMERA_BUNDLE),
        ("edited", recent(row.edited)),
        ("shared", recent(row.shared)),
    ];
    checks.into_iter().filter(|(_, on)| *on).map(|(tag, _)| tag).collect()
}

/// Photos collection tags per device path; assets without any tag are left out.
pub fn tags(db: &Path) -> Result<std::collections::HashMap<String, Vec<&'static str>>, String> {
    let conn = Connection::open_with_flags(db, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| format!("Photos bazasi ochilmadi: {}", e))?;
    let a = columns(&conn, "ZASSET");
    let b = columns(&conn, "ZADDITIONALASSETATTRIBUTES");
    let e = columns(&conn, "ZEXTENDEDATTRIBUTES");
    let join_b = b.contains("ZASSET");
    let join_e = e.contains("ZASSET");
    let or_null = |joined: bool, cols: &HashSet<String>, alias: &str, name: &str| {
        if joined { col(cols, alias, name) } else { "NULL".to_string() }
    };
    let sql = format!(
        "SELECT a.ZDIRECTORY, a.ZFILENAME, a.ZKIND, {sub}, {depth}, {front}, {shot}, {fav}, {hid},
                COALESCE({dup_meta}, {dup_look}), {codec}, {by}, {added}, {edited}, {shared}
         FROM ZASSET a {jb} {je}
         WHERE a.ZDIRECTORY IS NOT NULL AND a.ZFILENAME IS NOT NULL {trashed}",
        sub = col(&a, "a", "ZKINDSUBTYPE"),
        depth = col(&a, "a", "ZDEPTHTYPE"),
        front = col(&a, "a", "ZDERIVEDCAMERACAPTUREDEVICE"),
        shot = col(&a, "a", "ZISDETECTEDSCREENSHOT"),
        fav = col(&a, "a", "ZFAVORITE"),
        hid = col(&a, "a", "ZHIDDEN"),
        dup_meta = col(&a, "a", "ZDUPLICATEMETADATAMATCHINGALBUM"),
        dup_look = col(&a, "a", "ZDUPLICATEPERCEPTUALMATCHINGALBUM"),
        codec = or_null(join_e, &e, "e", "ZCODEC"),
        by = or_null(join_b, &b, "b", "ZIMPORTEDBYBUNDLEIDENTIFIER"),
        added = col(&a, "a", "ZADDEDDATE"),
        edited = col(&a, "a", "ZADJUSTMENTTIMESTAMP"),
        shared = col(&a, "a", "ZLASTSHAREDDATE"),
        jb = if join_b { "LEFT JOIN ZADDITIONALASSETATTRIBUTES b ON b.ZASSET = a.Z_PK" } else { "" },
        je = if join_e { "LEFT JOIN ZEXTENDEDATTRIBUTES e ON e.ZASSET = a.Z_PK" } else { "" },
        trashed = if a.contains("ZTRASHEDSTATE") { "AND a.ZTRASHEDSTATE = 0" } else { "" },
    );
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0);
    let int = |r: &rusqlite::Row, i: usize| r.get::<_, Option<i64>>(i).map(|v| v.unwrap_or(0));
    let date = |r: &rusqlite::Row, i: usize| {
        r.get::<_, Option<f64>>(i).map(|v| v.map(|d| d + CORE_DATA_EPOCH).unwrap_or(0.0))
    };
    let text = |r: &rusqlite::Row, i: usize| r.get::<_, Option<String>>(i).map(Option::unwrap_or_default);
    let mut stmt = conn.prepare(&sql).map_err(|e| format!("Rasmlar bazasi so'rovi xato: {}", e))?;
    let rows = stmt
        .query_map([], |r| {
            let subtype = int(r, 3)?;
            let row = TagRow {
                is_video: int(r, 2)? == 1,
                subtype,
                depth: int(r, 4)?,
                front_camera: int(r, 5)? == 1,
                // only real screenshots, like the Photos "Screenshots" album; ZISDETECTEDSCREENSHOT
                // is a guess that also flags screen recordings and photos of a screen
                screenshot: subtype == 10,
                favorite: int(r, 7)? == 1,
                hidden: int(r, 8)? == 1,
                duplicate: r.get::<_, Option<i64>>(9)?.is_some(),
                codec: text(r, 10)?,
                imported_by: text(r, 11)?,
                added: date(r, 12)?,
                edited: date(r, 13)?,
                shared: date(r, 14)?,
            };
            Ok((catalog_path(&r.get::<_, String>(0)?, &r.get::<_, String>(1)?), classify(&row, now)))
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().filter(|(_, tags)| !tags.is_empty()).collect())
}

/// Read every visible (not trashed) asset from a copied database
pub fn read(db: &Path) -> Result<Vec<AssetMeta>, String> {
    let conn = Connection::open_with_flags(db, OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX)
        .map_err(|e| format!("Rasmlar bazasini ochib bo'lmadi: {}", e))?;
    let a = columns(&conn, "ZASSET");
    for required in ["ZDIRECTORY", "ZFILENAME", "ZKIND"] {
        if !a.contains(required) {
            return Err(format!("Bu iOS versiyasidagi rasmlar bazasi tanish emas ({} yo'q)", required));
        }
    }
    let b = columns(&conn, "ZADDITIONALASSETATTRIBUTES");
    let join_b = b.contains("ZASSET");

    let dup = match (a.contains("ZDUPLICATEPERCEPTUALMATCHINGALBUM"), a.contains("ZDUPLICATEMETADATAMATCHINGALBUM")) {
        (true, true) => "COALESCE(a.ZDUPLICATEMETADATAMATCHINGALBUM, a.ZDUPLICATEPERCEPTUALMATCHINGALBUM)".to_string(),
        (true, false) => "a.ZDUPLICATEPERCEPTUALMATCHINGALBUM".to_string(),
        (false, true) => "a.ZDUPLICATEMETADATAMATCHINGALBUM".to_string(),
        _ => "NULL".to_string(),
    };
    let screenshot = if a.contains("ZISDETECTEDSCREENSHOT") {
        "(a.ZISDETECTEDSCREENSHOT = 1 OR a.ZKINDSUBTYPE = 10)".to_string()
    } else {
        "(a.ZKINDSUBTYPE = 10)".to_string()
    };
    let (hash, size) = if join_b {
        let h = if b.contains("ZORIGINALSTABLEHASH") {
            "b.ZORIGINALSTABLEHASH"
        } else if b.contains("ZORIGINALHASH") {
            "b.ZORIGINALHASH"
        } else {
            "NULL"
        };
        (h.to_string(), col(&b, "b", "ZORIGINALFILESIZE"))
    } else {
        ("NULL".to_string(), "NULL".to_string())
    };
    let trashed_filter = if a.contains("ZTRASHEDSTATE") { "AND a.ZTRASHEDSTATE = 0" } else { "" };

    let sql = format!(
        "SELECT a.ZDIRECTORY, a.ZFILENAME, a.ZKIND, {sub}, {w}, {h}, {dur}, {fav}, {hid}, {shot}, {burst}, {dup}, {hash}, {size}, {aes}, {created}
         FROM ZASSET a {join}
         WHERE a.ZDIRECTORY IS NOT NULL AND a.ZFILENAME IS NOT NULL {trashed}",
        sub = col(&a, "a", "ZKINDSUBTYPE"),
        w = col(&a, "a", "ZWIDTH"),
        h = col(&a, "a", "ZHEIGHT"),
        dur = col(&a, "a", "ZDURATION"),
        fav = col(&a, "a", "ZFAVORITE"),
        hid = col(&a, "a", "ZHIDDEN"),
        shot = screenshot,
        burst = col(&a, "a", "ZAVALANCHEUUID"),
        dup = dup,
        hash = hash,
        size = size,
        aes = col(&a, "a", "ZOVERALLAESTHETICSCORE"),
        created = col(&a, "a", "ZDATECREATED"),
        join = if join_b { "LEFT JOIN ZADDITIONALASSETATTRIBUTES b ON b.ZASSET = a.Z_PK" } else { "" },
        trashed = trashed_filter,
    );

    let mut stmt = conn.prepare(&sql).map_err(|e| format!("Rasmlar bazasi so'rovi xato: {}", e))?;
    let rows = stmt
        .query_map([], |r| {
            let dir: String = r.get(0)?;
            let file: String = r.get(1)?;
            let subtype: Option<i64> = r.get(3)?;
            Ok(AssetMeta {
                path: catalog_path(&dir, &file),
                is_video: r.get::<_, Option<i64>>(2)? == Some(1),
                live_photo: subtype == Some(2),
                width: r.get::<_, Option<i64>>(4)?.unwrap_or(0),
                height: r.get::<_, Option<i64>>(5)?.unwrap_or(0),
                duration: r.get::<_, Option<f64>>(6)?.unwrap_or(0.0),
                favorite: r.get::<_, Option<i64>>(7)?.unwrap_or(0) == 1,
                hidden: r.get::<_, Option<i64>>(8)?.unwrap_or(0) == 1,
                screenshot: r.get::<_, Option<i64>>(9)?.unwrap_or(0) == 1,
                burst: r.get::<_, Option<String>>(10)?.filter(|s| !s.is_empty()),
                ios_duplicate_group: r.get(11)?,
                original_hash: hash_hex(r.get_ref(12)?),
                original_size: r.get(13)?,
                aesthetic: r.get(14)?,
                created: r.get::<_, Option<f64>>(15)?.map(|d| d + CORE_DATA_EPOCH),
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.flatten().collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_like_the_photos_collections() {
        let now = 1_800_000_000.0;
        let cinematic = TagRow { is_video: true, depth: 2, codec: "hvc1".into(), ..Default::default() };
        assert_eq!(classify(&cinematic, now), vec!["cinematic"]);
        let prores = TagRow { is_video: true, codec: "apcn".into(), favorite: true, ..Default::default() };
        assert_eq!(classify(&prores, now), vec!["prores", "favorite"]);
        let selfie = TagRow { front_camera: true, depth: 1, subtype: 2, ..Default::default() };
        assert_eq!(classify(&selfie, now), vec!["selfie", "live", "portrait"]);
        let from_telegram = TagRow { added: now - 86_400.0, imported_by: "ph.telegra.Telegraph".into(), ..Default::default() };
        assert_eq!(classify(&from_telegram, now), vec!["saved"]);
        let shot_today = TagRow { added: now - 60.0, imported_by: CAMERA_BUNDLE.into(), ..Default::default() };
        assert!(classify(&shot_today, now).is_empty());
        let old_edit = TagRow { edited: now - 90.0 * 86_400.0, ..Default::default() };
        assert!(classify(&old_edit, now).is_empty());
    }

    #[test]
    fn builds_catalog_paths() {
        assert_eq!(catalog_path("DCIM/107APPLE", "IMG_1.PNG"), "/DCIM/107APPLE/IMG_1.PNG");
        assert_eq!(catalog_path("/DCIM/100APPLE/", "A.MOV"), "/DCIM/100APPLE/A.MOV");
    }

    /// A tiny database shaped like an old iOS: optional columns are missing
    #[test]
    fn reads_schema_without_optional_columns() {
        let dir = std::env::temp_dir().join(format!("ws-photosdb-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let db = dir.join("Photos.sqlite");
        let _ = std::fs::remove_file(&db);
        let conn = Connection::open(&db).unwrap();
        conn.execute_batch(
            "CREATE TABLE ZASSET (Z_PK INTEGER PRIMARY KEY, ZDIRECTORY TEXT, ZFILENAME TEXT, ZKIND INTEGER,
                                  ZKINDSUBTYPE INTEGER, ZDURATION REAL, ZTRASHEDSTATE INTEGER);
             INSERT INTO ZASSET VALUES (1, 'DCIM/100APPLE', 'IMG_1.PNG', 0, 10, 0, 0);
             INSERT INTO ZASSET VALUES (2, 'DCIM/100APPLE', 'IMG_2.MOV', 1, 0, 12.5, 0);
             INSERT INTO ZASSET VALUES (3, 'DCIM/100APPLE', 'IMG_3.JPG', 0, 0, 0, 1);",
        )
        .unwrap();
        drop(conn);
        let assets = read(&db).unwrap();
        assert_eq!(assets.len(), 2, "trashed asset must be skipped");
        let shot = assets.iter().find(|a| a.path.ends_with("IMG_1.PNG")).unwrap();
        assert!(shot.screenshot);
        let video = assets.iter().find(|a| a.path.ends_with("IMG_2.MOV")).unwrap();
        assert!(video.is_video);
        assert_eq!(video.duration, 12.5);
        assert!(video.original_hash.is_none());
        let _ = std::fs::remove_dir_all(&dir);
    }
}

/// Manual check against a real copied library: WS_PHOTOS_DB=/path/Photos.sqlite cargo test real_db -- --ignored --nocapture
#[cfg(test)]
#[test]
#[ignore]
fn real_db() {
    let p = std::env::var("WS_PHOTOS_DB").expect("set WS_PHOTOS_DB");
    let assets = read(Path::new(&p)).unwrap();
    let count = |f: &dyn Fn(&AssetMeta) -> bool| assets.iter().filter(|a| f(a)).count();
    println!(
        "assets={} videos={} screenshots={} live={} burst={} ios_dup={} hash={} fav={}",
        assets.len(),
        count(&|a| a.is_video),
        count(&|a| a.screenshot),
        count(&|a| a.live_photo),
        count(&|a| a.burst.is_some()),
        count(&|a| a.ios_duplicate_group.is_some()),
        count(&|a| a.original_hash.is_some()),
        count(&|a| a.favorite)
    );
    println!("{:?}", assets.iter().find(|a| a.is_video));
}
