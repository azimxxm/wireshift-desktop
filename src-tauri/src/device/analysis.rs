//! Library clean-up analysis: joins the gallery catalog, the phone's Photos database
//! and Apple Vision results (wsmedia analyze on cached thumbnails) into categories
//! of suggestions. Nothing here deletes or copies originals.

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use tokio::io::{AsyncBufReadExt, BufReader};

use super::exporter::MediaItem;
use super::photos_db::{self, AssetMeta};
use super::{Bridge, FileExporter};

const THUMB_CHUNK: usize = 200;
const SHORT_VIDEO_SECS: f64 = 2.0;
/// Typical iPhone 1080p H.264 size per minute; heavier than 2x the norm for its
/// resolution = worth compressing
const NORM_MB_PER_MIN_1080P: f64 = 130.0;
const HEAVY_FACTOR: f64 = 2.0;
/// "Bad photo" rule. Laplacian sharpness alone flagged good portraits with soft
/// backgrounds (checked by eye on a real library), so Apple Vision's overall
/// quality score (-1..1) decides and sharpness/darkness only count when Vision agrees
const BAD_QUALITY: f64 = 0.0;
const BLUR_SHARPNESS: f64 = 40.0;
const BLUR_MAX_QUALITY: f64 = 0.15;
const DARK_MAX_QUALITY: f64 = 0.3;
/// Vision feature-print distance for "same moment" (user can change it in Settings).
/// Real repeats measured 0.16-0.32; 0.45 pulled in a different person standing in the
/// same spot (0.439), so the allowed range stops there
pub const SIMILAR_DEFAULT: f64 = 0.15;
/// Measured: near-identical repeats 0.16, same place but a new pose 0.21-0.28
const SIMILAR_MIN: f64 = 0.05;
/// unrelated scenes sit around 0.75-1.1, so 1.0 lets the user go "very loose" on purpose
const SIMILAR_MAX: f64 = 1.0;
const DARK_BRIGHTNESS: f64 = 0.06;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct VisionItem {
    pub id: String,
    pub aesthetic: Option<f64>,
    pub utility: Option<bool>,
    pub brightness: Option<f64>,
    pub sharpness: Option<f64>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct VisionGroup {
    pub ids: Vec<String>,
    #[serde(default)]
    pub max_distance: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct VisionReport {
    pub items: Vec<VisionItem>,
    pub similar_groups: Vec<VisionGroup>,
    #[serde(default)]
    pub threshold: f64,
    /// Every compared pair `(item index, item index, distance)`: lets the slider regroup without Vision
    #[serde(default)]
    pub pairs: Vec<(usize, usize, f64)>,
}

impl VisionReport {
    /// Rebuilds `similar_groups` for a new threshold from the saved pairs (no Vision run)
    pub fn regroup(&mut self, threshold: f64) {
        if self.pairs.is_empty() {
            return;
        }
        let items = &self.items;
        self.similar_groups = self
            .pairs
            .iter()
            .filter(|(_, _, d)| *d < threshold)
            .filter_map(|&(a, b, d)| {
                Some(VisionGroup { ids: vec![items.get(a)?.id.clone(), items.get(b)?.id.clone()], max_distance: d })
            })
            .collect();
        self.threshold = threshold;
    }
}

/// What a report is built from, saved so the slider can rebuild it in a moment
#[derive(Serialize, Deserialize)]
struct Inputs {
    media: Vec<MediaItem>,
    assets: HashMap<String, AssetMeta>,
    vision: Option<VisionReport>,
    large_bytes: u64,
    notes: Vec<String>,
    #[serde(default)]
    trashed: Vec<MediaItem>,
}

/// One file with everything we know about it
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct FileInfo {
    pub path: String,
    pub name: String,
    pub album: String,
    pub kind: String,
    pub size: u64,
    pub date: String,
    pub width: i64,
    pub height: i64,
    pub duration: f64,
    pub favorite: bool,
    pub hidden: bool,
    pub screenshot: bool,
    pub utility: bool,
    pub aesthetic: Option<f64>,
    /// Apple Vision overall quality score, -1..1 (only from Vision, never the iOS 0..1 score)
    #[serde(default)]
    pub quality: Option<f64>,
    pub sharpness: Option<f64>,
    pub brightness: Option<f64>,
    /// Size per minute for videos
    pub mb_per_min: Option<f64>,
    /// Normal MB per minute for this video's resolution (what a compressed copy weighs)
    #[serde(default)]
    pub norm_mb_per_min: Option<f64>,
}

/// A set of look-alike files: keep one, the rest are suggestions
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct Group {
    pub keep: String,
    pub others: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Category {
    /// exact_duplicates | similar | screenshots | screen_recordings | documents | blurry | short_videos | large | heavy_videos
    pub id: String,
    /// Files suggested for the action (pre-selected in the review)
    pub suggested: Vec<String>,
    /// For duplicate-style categories: the groups, keep first
    pub groups: Vec<Group>,
    /// Bytes freed if every suggestion is removed (heavy videos: estimated compression saving)
    pub bytes: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Report {
    pub udid: String,
    pub created_at: u64,
    pub files: Vec<FileInfo>,
    pub categories: Vec<Category>,
    /// false when Vision could not run (categories that need it are empty)
    pub vision: bool,
    pub notes: Vec<String>,
    /// how long the last full scan took (a slider regroup keeps it)
    #[serde(default)]
    pub took_ms: u64,
    /// similarity threshold these "similar" groups were made with
    #[serde(default)]
    pub similar: f64,
}

fn report_path(udid: &str) -> PathBuf {
    FileExporter::cache_root().join("analysis").join(format!("{}.json", udid))
}

fn inputs_path(udid: &str) -> PathBuf {
    FileExporter::cache_root().join("analysis").join(format!("{}-inputs.json", udid))
}

async fn save_json<T: Serialize>(path: PathBuf, value: &T) {
    let Ok(json) = serde_json::to_vec(value) else { return };
    if let Some(parent) = path.parent() {
        let _ = tokio::fs::create_dir_all(parent).await;
    }
    if let Err(e) = tokio::fs::write(&path, json).await {
        tracing::warn!("could not save {}: {}", path.display(), e);
    }
}

/// Only the similarity threshold changed: regroup from the saved Vision pairs.
/// Returns None when there is nothing saved yet (a full analysis is needed).
pub async fn regroup(udid: &str, similar: f64) -> Option<Report> {
    let bytes = tokio::fs::read(inputs_path(udid)).await.ok()?;
    let mut inputs: Inputs = serde_json::from_slice(&bytes).ok()?;
    let v = inputs.vision.as_mut()?;
    if v.pairs.is_empty() {
        return None;
    }
    v.regroup(similar.clamp(SIMILAR_MIN, SIMILAR_MAX));
    let mut report = build_report(udid, &inputs.media, &inputs.assets, inputs.vision.as_ref(), inputs.large_bytes, inputs.notes);
    add_trashed(&mut report, &inputs.trashed);
    // keep the time of the real scan, the phone was not read again
    if let Some(old) = load_cached(udid).await {
        report.created_at = old.created_at;
        report.took_ms = old.took_ms;
    }
    save_json(report_path(udid), &report).await;
    Some(report)
}

fn thumb_path(udid: &str, album: &str, name: &str) -> PathBuf {
    FileExporter::cache_root()
        .join("thumbnails")
        .join(udid)
        .join(format!("{}_{}.jpg", album, name))
}

/// Last saved report, shown at once when the page opens
pub async fn load_cached(udid: &str) -> Option<Report> {
    let bytes = tokio::fs::read(report_path(udid)).await.ok()?;
    serde_json::from_slice(&bytes).ok()
}

/// Progress callback: (stage, done, total)
pub type Progress<'a> = &'a (dyn Fn(&str, usize, usize) + Send + Sync);

pub async fn run(udid: &str, large_bytes: u64, similar: f64, progress: Progress<'_>) -> Result<Report, String> {
    let similar = similar.clamp(SIMILAR_MIN, SIMILAR_MAX);
    let started = std::time::Instant::now();
    progress("catalog", 0, 1);
    // files in "Recently Deleted" are not analyzed; they get their own card
    let (catalog, trashed) = super::exporter::MediaCatalogSummary::fetch_visible(udid).await?;
    let trashed: Vec<MediaItem> = trashed.into_iter().filter(|i| i.kind != "sidecar").collect();
    let media: Vec<MediaItem> = catalog
        .items
        .into_iter()
        .filter(|i| i.kind == "photo" || i.kind == "video")
        .collect();

    progress("photosdb", 0, 1);
    let mut notes = Vec::new();
    let assets: HashMap<String, AssetMeta> = match photos_db::fetch(udid).await {
        Ok(db) => tokio::task::spawn_blocking(move || photos_db::read(&db))
            .await
            .map_err(|e| e.to_string())?
            .map(|list| list.into_iter().map(|a| (a.path.clone(), a)).collect())
            .unwrap_or_else(|e| {
                notes.push(e);
                HashMap::new()
            }),
        Err(e) => {
            notes.push(e);
            HashMap::new()
        }
    };

    ensure_thumbnails(udid, &media, progress).await;

    let vision = match run_vision(udid, &media, similar, progress).await {
        Ok(v) => Some(v),
        Err(e) => {
            notes.push(e);
            None
        }
    };

    progress("categories", 0, 1);
    let mut vision = vision;
    if let Some(v) = vision.as_mut() {
        // group from pairs too, so a full scan and a slider regroup give the same result
        v.regroup(similar);
    }
    let mut report = build_report(udid, &media, &assets, vision.as_ref(), large_bytes, notes.clone());
    add_trashed(&mut report, &trashed);
    report.took_ms = started.elapsed().as_millis() as u64;
    save_json(report_path(udid), &report).await;
    save_json(inputs_path(udid), &Inputs { media, assets, vision, large_bytes, notes, trashed }).await;
    Ok(report)
}

/// Download the thumbnails that are not cached yet (reuses the gallery's fetcher)
async fn ensure_thumbnails(udid: &str, media: &[MediaItem], progress: Progress<'_>) {
    let missing: Vec<(String, String)> = media
        .iter()
        .filter(|i| !thumb_path(udid, &i.album, &i.name).exists())
        .map(|i| (i.album.clone(), i.name.clone()))
        .collect();
    let total = missing.len();
    for (n, chunk) in missing.chunks(THUMB_CHUNK).enumerate() {
        progress("thumbnails", n * THUMB_CHUNK, total);
        FileExporter::fetch_media_thumbnails_batch(udid, chunk.to_vec()).await;
    }
    progress("thumbnails", total, total);
}

async fn run_vision(udid: &str, media: &[MediaItem], similar: f64, progress: Progress<'_>) -> Result<VisionReport, String> {
    // the video half of a Live Photo shows the same picture as its photo: never compare it
    let live = live_photo_videos(media);
    let list: Vec<serde_json::Value> = media
        .iter()
        .filter(|i| !live.contains(&i.path))
        .filter_map(|i| {
            let thumb = thumb_path(udid, &i.album, &i.name);
            thumb.exists().then(|| {
                // path + size: an edited photo gets a new key and is analyzed again
                serde_json::json!({
                    "id": i.path,
                    "thumb": thumb,
                    "time": parse_afc_date(&i.date),
                    "key": format!("{}|{}", i.path, i.size_bytes),
                })
            })
        })
        .collect();
    if list.is_empty() {
        return Err("Tahlil uchun kichik rasmlar topilmadi".into());
    }
    let input = FileExporter::cache_root().join("analysis").join(format!("{}-input.json", udid));
    if let Some(parent) = input.parent() {
        tokio::fs::create_dir_all(parent).await.map_err(|e| e.to_string())?;
    }
    tokio::fs::write(&input, serde_json::to_vec(&list).map_err(|e| e.to_string())?)
        .await
        .map_err(|e| e.to_string())?;

    let mut child = Bridge::tokio_cmd("wsmedia")
        .kill_on_drop(true)
        .arg("analyze")
        .arg("--input")
        .arg(&input)
        .arg("--similar")
        .arg(format!("{:.2}", similar))
        .arg("--cache")
        .arg(FileExporter::cache_root().join("analysis").join(format!("{}-vision.json", udid)))
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .spawn()
        .map_err(|e| format!("wsmedia ishga tushmadi: {}", e))?;

    let total = list.len();
    let stderr = child.stderr.take();
    let stdout = child.stdout.take();
    let read_out = async {
        let mut buf = Vec::new();
        if let Some(mut out) = stdout {
            let _ = tokio::io::AsyncReadExt::read_to_end(&mut out, &mut buf).await;
        }
        buf
    };
    let read_err = async {
        if let Some(err) = stderr {
            let mut lines = BufReader::new(err).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                if let Ok(v) = serde_json::from_str::<serde_json::Value>(&line) {
                    if let Some(n) = v.get("progress").and_then(|p| p.as_u64()) {
                        progress("vision", n as usize, total);
                    }
                }
            }
        }
    };
    let work = async {
        let (out, _) = tokio::join!(read_out, read_err);
        let status = child.wait().await.map_err(|e| e.to_string())?;
        Ok::<_, String>((out, status))
    };
    let (out, status) = tokio::time::timeout(std::time::Duration::from_secs(900), work)
        .await
        .map_err(|_| "Vision tahlili juda uzoq davom etdi".to_string())??;
    let _ = tokio::fs::remove_file(&input).await;
    if !status.success() {
        let msg = serde_json::from_slice::<serde_json::Value>(&out)
            .ok()
            .and_then(|v| v.get("error").and_then(|e| e.as_str()).map(String::from))
            .unwrap_or_else(|| "Vision tahlili xato bilan tugadi".into());
        return Err(msg);
    }
    serde_json::from_slice(&out).map_err(|e| format!("Vision javobi tushunarsiz: {}", e))
}

/// afcclient dates: "08 Dec 2026 09:40:36" or "Dec 08 2026 09:40:36" -> unix seconds
pub fn parse_afc_date(raw: &str) -> Option<f64> {
    const MONTHS: [&str; 12] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    let parts: Vec<&str> = raw.split_whitespace().collect();
    let month = parts.iter().find_map(|p| MONTHS.iter().position(|m| m == p))? as i64 + 1;
    let day: i64 = parts.iter().find(|p| p.len() <= 2 && p.chars().all(|c| c.is_ascii_digit()))?.parse().ok()?;
    let year: i64 = parts.iter().find(|p| p.len() == 4 && p.chars().all(|c| c.is_ascii_digit()))?.parse().ok()?;
    let time = parts.iter().find(|p| p.contains(':'))?;
    let hms: Vec<i64> = time.split(':').filter_map(|x| x.parse().ok()).collect();
    if hms.len() != 3 {
        return None;
    }
    // days from civil (Howard Hinnant), good for any Gregorian date
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (month + 9) % 12;
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe - 719_468;
    Some((days * 86_400 + hms[0] * 3600 + hms[1] * 60 + hms[2]) as f64)
}

fn norm_mb_per_min(width: i64, height: i64) -> f64 {
    let pixels = (width.max(1) * height.max(1)) as f64;
    (NORM_MB_PER_MIN_1080P * pixels / (1920.0 * 1080.0)).max(30.0)
}

/// Higher = better candidate to keep
fn keep_score(f: &FileInfo) -> f64 {
    let mut s = 0.0;
    if f.favorite {
        s += 1_000.0;
    }
    s += (f.width * f.height) as f64 / 1_000_000.0 * 10.0;
    s += f.sharpness.unwrap_or(0.0).min(500.0) / 50.0;
    s += f.aesthetic.unwrap_or(0.0) * 5.0;
    s += f.size as f64 / 1e9;
    s
}

fn make_group(mut members: Vec<&FileInfo>) -> Option<Group> {
    if members.len() < 2 {
        return None;
    }
    members.sort_by(|a, b| keep_score(b).partial_cmp(&keep_score(a)).unwrap_or(std::cmp::Ordering::Equal));
    let keep = members[0].path.clone();
    let others = members[1..]
        .iter()
        .filter(|f| !f.favorite && !f.hidden)
        .map(|f| f.path.clone())
        .collect::<Vec<_>>();
    (!others.is_empty()).then_some(Group { keep, others })
}

/// "IMG_1.MOV" next to "IMG_1.HEIC" in one album = the video half of a Live Photo
fn live_photo_videos(media: &[MediaItem]) -> HashSet<String> {
    let stem = |n: &str| n.rsplit_once('.').map(|(s, _)| s.to_uppercase()).unwrap_or_else(|| n.to_uppercase());
    let photos: HashSet<(String, String)> = media
        .iter()
        .filter(|i| i.kind == "photo")
        .map(|i| (i.album.clone(), stem(&i.name)))
        .collect();
    media
        .iter()
        .filter(|i| i.kind == "video" && photos.contains(&(i.album.clone(), stem(&i.name))))
        .map(|i| i.path.clone())
        .collect()
}

pub fn build_report(
    udid: &str,
    media: &[MediaItem],
    assets: &HashMap<String, AssetMeta>,
    vision: Option<&VisionReport>,
    large_bytes: u64,
    notes: Vec<String>,
) -> Report {
    let vis: HashMap<&str, &VisionItem> = vision
        .map(|v| v.items.iter().map(|i| (i.id.as_str(), i)).collect())
        .unwrap_or_default();

    let files: Vec<FileInfo> = media
        .iter()
        .map(|m| {
            let a = assets.get(&m.path);
            let v = vis.get(m.path.as_str()).filter(|v| v.error.is_none());
            let duration = a.map(|a| a.duration).unwrap_or(0.0);
            let is_video = m.kind == "video";
            FileInfo {
                path: m.path.clone(),
                name: m.name.clone(),
                album: m.album.clone(),
                kind: m.kind.clone(),
                size: m.size_bytes,
                date: m.date.clone(),
                width: a.map(|a| a.width).unwrap_or(0),
                height: a.map(|a| a.height).unwrap_or(0),
                duration,
                favorite: a.map(|a| a.favorite).unwrap_or(false),
                hidden: a.map(|a| a.hidden).unwrap_or(false),
                screenshot: a.map(|a| a.screenshot).unwrap_or(false),
                utility: v.and_then(|v| v.utility).unwrap_or(false),
                aesthetic: v.and_then(|v| v.aesthetic).or_else(|| a.and_then(|a| a.aesthetic)),
                quality: v.and_then(|v| v.aesthetic),
                sharpness: v.and_then(|v| v.sharpness),
                brightness: v.and_then(|v| v.brightness),
                mb_per_min: (is_video && duration >= 1.0)
                    .then(|| m.size_bytes as f64 / 1_048_576.0 / (duration / 60.0)),
                norm_mb_per_min: (is_video && duration >= 1.0).then(|| norm_mb_per_min(a.map(|a| a.width).unwrap_or(0), a.map(|a| a.height).unwrap_or(0))),
            }
        })
        .collect();
    let by_path: HashMap<&str, &FileInfo> = files.iter().map(|f| (f.path.as_str(), f)).collect();
    let protected = |f: &FileInfo| f.favorite || f.hidden;
    let sum = |paths: &[String]| paths.iter().filter_map(|p| by_path.get(p.as_str())).map(|f| f.size).sum::<u64>();
    let mut categories = Vec::new();

    // 1. byte-identical copies (same original hash from the Photos database)
    let mut by_hash: HashMap<&str, Vec<&FileInfo>> = HashMap::new();
    for f in &files {
        if let Some(h) = assets.get(&f.path).and_then(|a| a.original_hash.as_deref()) {
            by_hash.entry(h).or_default().push(f);
        }
    }
    let exact: Vec<Group> = by_hash.into_values().filter_map(make_group).collect();
    let in_exact: HashSet<String> = exact
        .iter()
        .flat_map(|g| std::iter::once(g.keep.clone()).chain(g.others.iter().cloned()))
        .collect();
    categories.push(group_category("exact_duplicates", exact, &sum));

    let live = live_photo_videos(media);

    // 2. look-alikes: Vision groups + iOS duplicate album + burst series, merged
    let mut parent: HashMap<String, String> = HashMap::new();
    fn find(parent: &mut HashMap<String, String>, x: &str) -> String {
        let p = parent.get(x).cloned().unwrap_or_else(|| x.to_string());
        if p == x {
            return p;
        }
        let root = find(parent, &p);
        parent.insert(x.to_string(), root.clone());
        root
    }
    let mut union = |ids: &[String]| {
        let ids: Vec<&String> = ids.iter().filter(|i| by_path.contains_key(i.as_str())).collect();
        // every member must be a key, or it is lost when clusters are collected
        for id in &ids {
            parent.entry((*id).clone()).or_insert_with(|| (*id).clone());
        }
        for w in ids.windows(2) {
            let (a, b) = (find(&mut parent, w[0]), find(&mut parent, w[1]));
            if a != b {
                parent.insert(a, b);
            }
        }
    };
    if let Some(v) = vision {
        for g in &v.similar_groups {
            union(&g.ids);
        }
    }
    let mut by_ios: HashMap<i64, Vec<String>> = HashMap::new();
    let mut by_burst: HashMap<&str, Vec<String>> = HashMap::new();
    for a in assets.values() {
        if let Some(g) = a.ios_duplicate_group {
            by_ios.entry(g).or_default().push(a.path.clone());
        }
        if let Some(b) = a.burst.as_deref() {
            by_burst.entry(b).or_default().push(a.path.clone());
        }
    }
    for ids in by_ios.values().chain(by_burst.values()) {
        union(ids);
    }
    let keys: Vec<String> = parent.keys().cloned().collect();
    let mut clusters: HashMap<String, Vec<&FileInfo>> = HashMap::new();
    for k in keys {
        let root = find(&mut parent, &k);
        if let Some(f) = by_path.get(k.as_str()) {
            clusters.entry(root).or_default().push(f);
        }
    }
    let similar: Vec<Group> = clusters
        .into_values()
        .map(|mut c| {
            c.sort_by(|a, b| a.path.cmp(&b.path));
            c.dedup_by(|a, b| a.path == b.path);
            c.retain(|f| !in_exact.contains(&f.path) && !live.contains(&f.path));
            c
        })
        // photos are only compared with photos, videos with videos
        .flat_map(|c| {
            let (photos, videos): (Vec<&FileInfo>, Vec<&FileInfo>) = c.into_iter().partition(|f| f.kind == "photo");
            [photos, videos]
        })
        .filter_map(make_group)
        .collect();
    categories.push(group_category("similar", similar, &sum));

    // 3. simple per-file categories
    let pick = |id: &str, pred: &dyn Fn(&FileInfo) -> bool| {
        let suggested: Vec<String> = files.iter().filter(|f| !protected(f) && pred(f)).map(|f| f.path.clone()).collect();
        Category { id: id.into(), bytes: sum(&suggested), suggested, groups: vec![] }
    };
    // iOS flags screen recordings as "screenshot" too: keep them apart from pictures
    categories.push(pick("screenshots", &|f| f.screenshot && f.kind == "photo"));
    categories.push(pick("screen_recordings", &|f| f.screenshot && f.kind == "video"));
    categories.push(pick("documents", &|f| f.utility && !f.screenshot && f.kind == "photo"));
    categories.push(pick("blurry", &is_bad_photo));
    categories.push(pick("short_videos", &|f| {
        f.kind == "video" && f.duration > 0.0 && f.duration < SHORT_VIDEO_SECS && !live.contains(&f.path)
    }));
    // big files stay suggestions even when favourite: the action is usually "compress", not delete
    let mut large: Vec<&FileInfo> = files.iter().filter(|f| f.size >= large_bytes).collect();
    large.sort_by(|a, b| b.size.cmp(&a.size));
    let large_paths: Vec<String> = large.iter().map(|f| f.path.clone()).collect();
    categories.push(Category { id: "large".into(), bytes: sum(&large_paths), suggested: large_paths, groups: vec![] });

    let heavy: Vec<&FileInfo> = files
        .iter()
        .filter(|f| {
            f.mb_per_min
                .is_some_and(|r| r > HEAVY_FACTOR * norm_mb_per_min(f.width, f.height))
        })
        .collect();
    // estimated saving: everything above the normal size for that resolution
    let heavy_saving: u64 = heavy
        .iter()
        .map(|f| {
            let normal = norm_mb_per_min(f.width, f.height) * (f.duration / 60.0) * 1_048_576.0;
            f.size.saturating_sub(normal as u64)
        })
        .sum();
    categories.push(Category {
        id: "heavy_videos".into(),
        suggested: heavy.iter().map(|f| f.path.clone()).collect(),
        groups: vec![],
        bytes: heavy_saving,
    });

    Report {
        udid: udid.into(),
        created_at: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0),
        files,
        categories,
        vision: vision.is_some(),
        notes,
        took_ms: 0,
        similar: vision.map(|v| v.threshold).unwrap_or(0.0),
    }
}

/// "Recently Deleted" card: files iOS still keeps for 30 days (view / copy only)
fn add_trashed(report: &mut Report, trashed: &[MediaItem]) {
    if trashed.is_empty() {
        return;
    }
    for t in trashed {
        report.files.push(FileInfo {
            path: t.path.clone(),
            name: t.name.clone(),
            album: t.album.clone(),
            kind: t.kind.clone(),
            size: t.size_bytes,
            date: t.date.clone(),
            ..Default::default()
        });
    }
    report.categories.push(Category {
        id: "recently_deleted".into(),
        suggested: trashed.iter().map(|t| t.path.clone()).collect(),
        groups: vec![],
        bytes: trashed.iter().map(|t| t.size_bytes).sum(),
    });
}

/// Low Vision quality, or blurry / dark *and* Vision doesn't rate it well
fn is_bad_photo(f: &FileInfo) -> bool {
    if f.kind != "photo" || f.screenshot || f.utility {
        return false;
    }
    let Some(q) = f.quality else { return false };
    q < BAD_QUALITY
        || (f.sharpness.is_some_and(|s| s < BLUR_SHARPNESS) && q < BLUR_MAX_QUALITY)
        || (f.brightness.is_some_and(|b| b < DARK_BRIGHTNESS) && q < DARK_MAX_QUALITY)
}

fn group_category(id: &str, groups: Vec<Group>, sum: &dyn Fn(&[String]) -> u64) -> Category {
    let suggested: Vec<String> = groups.iter().flat_map(|g| g.others.clone()).collect();
    Category { id: id.into(), bytes: sum(&suggested), suggested, groups }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(path: &str, kind: &str, size: u64) -> MediaItem {
        let (album, name) = path.trim_start_matches("/DCIM/").split_once('/').unwrap();
        MediaItem {
            path: path.into(),
            name: name.into(),
            album: album.into(),
            size_bytes: size,
            date: "08 Dec 2026 09:40:36".into(),
            kind: kind.into(),
            extension: name.rsplit('.').next().unwrap().into(),
        }
    }

    fn asset(path: &str) -> AssetMeta {
        AssetMeta { path: path.into(), width: 1920, height: 1080, ..Default::default() }
    }

    fn cat<'a>(r: &'a Report, id: &str) -> &'a Category {
        r.categories.iter().find(|c| c.id == id).unwrap()
    }

    #[test]
    fn parses_afc_dates() {
        assert_eq!(parse_afc_date("01 Jan 1970 00:00:00"), Some(0.0));
        assert_eq!(parse_afc_date("Dec 08 2026 09:40:36"), parse_afc_date("08 Dec 2026 09:40:36"));
        assert_eq!(parse_afc_date("garbage"), None);
    }

    #[test]
    fn exact_duplicates_keep_favourite() {
        let media = vec![item("/DCIM/100APPLE/A.JPG", "photo", 100), item("/DCIM/100APPLE/B.JPG", "photo", 100)];
        let mut a = asset("/DCIM/100APPLE/A.JPG");
        a.original_hash = Some("h".into());
        let mut b = asset("/DCIM/100APPLE/B.JPG");
        b.original_hash = Some("h".into());
        b.favorite = true;
        let assets = [a, b].into_iter().map(|a| (a.path.clone(), a)).collect();
        let r = build_report("u", &media, &assets, None, u64::MAX, vec![]);
        let c = cat(&r, "exact_duplicates");
        assert_eq!(c.groups, vec![Group { keep: "/DCIM/100APPLE/B.JPG".into(), others: vec!["/DCIM/100APPLE/A.JPG".into()] }]);
        assert_eq!(c.bytes, 100);
        assert!(cat(&r, "similar").groups.is_empty(), "exact copies are not repeated as similar");
    }

    #[test]
    fn screenshots_skip_favourites_and_short_videos_skip_live_photos() {
        let media = vec![
            item("/DCIM/100APPLE/S1.PNG", "photo", 10),
            item("/DCIM/100APPLE/S2.PNG", "photo", 10),
            item("/DCIM/100APPLE/L.HEIC", "photo", 10),
            item("/DCIM/100APPLE/L.MOV", "video", 10),
            item("/DCIM/100APPLE/V.MOV", "video", 10),
        ];
        let mut s1 = asset("/DCIM/100APPLE/S1.PNG");
        s1.screenshot = true;
        let mut s2 = asset("/DCIM/100APPLE/S2.PNG");
        s2.screenshot = true;
        s2.favorite = true;
        let mut l = asset("/DCIM/100APPLE/L.MOV");
        l.duration = 1.5;
        let mut v = asset("/DCIM/100APPLE/V.MOV");
        v.duration = 1.2;
        let assets = [s1, s2, l, v].into_iter().map(|a| (a.path.clone(), a)).collect();
        let r = build_report("u", &media, &assets, None, u64::MAX, vec![]);
        assert_eq!(cat(&r, "screenshots").suggested, vec!["/DCIM/100APPLE/S1.PNG".to_string()]);
        assert_eq!(cat(&r, "short_videos").suggested, vec!["/DCIM/100APPLE/V.MOV".to_string()]);
    }

    #[test]
    fn live_photo_halves_and_mixed_kinds_are_not_similar() {
        let media = vec![
            item("/DCIM/100APPLE/L.HEIC", "photo", 10),
            item("/DCIM/100APPLE/L.MOV", "video", 10),
            item("/DCIM/100APPLE/V.MOV", "video", 10),
        ];
        let vision = VisionReport {
            items: vec![],
            similar_groups: vec![VisionGroup {
                ids: vec!["/DCIM/100APPLE/L.HEIC".into(), "/DCIM/100APPLE/L.MOV".into(), "/DCIM/100APPLE/V.MOV".into()],
                max_distance: 0.1,
            }],
            threshold: 0.45,
            pairs: vec![],
        };
        let r = build_report("u", &media, &HashMap::new(), Some(&vision), u64::MAX, vec![]);
        assert!(cat(&r, "similar").groups.is_empty());
    }

    #[test]
    fn soft_portrait_is_not_bad_but_low_quality_is() {
        let base = FileInfo { kind: "photo".into(), ..Default::default() };
        // soft background portrait: low sharpness, good Vision score
        let portrait = FileInfo { sharpness: Some(36.0), quality: Some(0.23), ..base.clone() };
        assert!(!is_bad_photo(&portrait));
        let blurry = FileInfo { sharpness: Some(52.0), quality: Some(-0.28), ..base.clone() };
        assert!(is_bad_photo(&blurry));
        let dark_ok = FileInfo { brightness: Some(0.04), quality: Some(0.6), ..base.clone() };
        assert!(!is_bad_photo(&dark_ok));
        let no_vision = FileInfo { sharpness: Some(5.0), ..base };
        assert!(!is_bad_photo(&no_vision), "without Vision nothing is called bad");
    }

    #[test]
    fn regroup_uses_saved_pairs() {
        let mut v = VisionReport {
            items: vec![
                VisionItem { id: "a".into(), ..Default::default() },
                VisionItem { id: "b".into(), ..Default::default() },
                VisionItem { id: "c".into(), ..Default::default() },
            ],
            similar_groups: vec![],
            threshold: 0.0,
            pairs: vec![(0, 1, 0.16), (1, 2, 0.24)],
        };
        v.regroup(0.15);
        assert!(v.similar_groups.is_empty());
        v.regroup(0.2);
        assert_eq!(v.similar_groups.len(), 1);
        v.regroup(0.3);
        assert_eq!(v.similar_groups.len(), 2);
    }

    #[test]
    fn heavy_and_similar_groups() {
        // 10 s, 4 GB, 1080p -> far above the norm
        let media = vec![
            item("/DCIM/100APPLE/BIG.MOV", "video", 4_000_000_000),
            item("/DCIM/100APPLE/OK.MOV", "video", 20_000_000),
            item("/DCIM/100APPLE/P1.JPG", "photo", 5),
            item("/DCIM/100APPLE/P2.JPG", "photo", 6),
        ];
        let mut big = asset("/DCIM/100APPLE/BIG.MOV");
        big.duration = 10.0;
        let mut ok = asset("/DCIM/100APPLE/OK.MOV");
        ok.duration = 10.0;
        let assets = [big, ok].into_iter().map(|a| (a.path.clone(), a)).collect();
        let vision = VisionReport {
            items: vec![],
            similar_groups: vec![VisionGroup {
                ids: vec!["/DCIM/100APPLE/P1.JPG".into(), "/DCIM/100APPLE/P2.JPG".into()],
                max_distance: 0.1,
            }],
            threshold: 0.3,
            pairs: vec![],
        };
        let r = build_report("u", &media, &assets, Some(&vision), 1_000_000_000, vec![]);
        assert_eq!(cat(&r, "heavy_videos").suggested, vec!["/DCIM/100APPLE/BIG.MOV".to_string()]);
        assert_eq!(cat(&r, "large").suggested, vec!["/DCIM/100APPLE/BIG.MOV".to_string()]);
        let sim = &cat(&r, "similar").groups;
        assert_eq!(sim.len(), 1);
        assert_eq!(sim[0].others.len(), 1);
    }
}

/// Real phone: cargo test --lib real_analysis -- --ignored --nocapture
#[cfg(test)]
#[tokio::test]
#[ignore]
async fn real_analysis() {
    crate::device::Bridge::init_environment();
    let udid = crate::device::DeviceDetector::list_udids().await.unwrap().remove(0);
    let started = std::time::Instant::now();
    let report = run(&udid, 500 * 1024 * 1024, SIMILAR_DEFAULT, &|stage, done, total| {
        if done == 0 || done == total {
            println!("  {stage} {done}/{total}");
        }
    })
    .await
    .unwrap();
    println!("took {:.1}s, files={} vision={} notes={:?}", started.elapsed().as_secs_f64(), report.files.len(), report.vision, report.notes);
    for c in &report.categories {
        println!("  {:<17} files={:<4} groups={:<3} MB={}", c.id, c.suggested.len(), c.groups.len(), c.bytes / 1_048_576);
    }
}

/// cargo test --lib real_regroup -- --ignored --nocapture (after real_analysis)
#[cfg(test)]
#[tokio::test]
#[ignore]
async fn real_regroup() {
    let udid = std::env::var("WS_UDID").unwrap_or_else(|_| "00008140-00180D9226E3001C".into());
    for th in [0.10, 0.15, 0.25, 0.35, 0.5] {
        let t = std::time::Instant::now();
        let r = regroup(&udid, th).await.expect("saved scan");
        let c = r.categories.iter().find(|c| c.id == "similar").unwrap();
        let files: usize = c.groups.iter().map(|g| g.others.len() + 1).sum();
        println!("th={th:.2} groups={} files={} took={:?}", c.groups.len(), files, t.elapsed());
    }
}
