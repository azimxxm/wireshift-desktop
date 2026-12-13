import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import {
  ArrowLeft,
  Ban,
  Check,
  Copy,
  FileText,
  Film,
  Gauge,
  ImageOff,
  Layers,
  Maximize2,
  Play,
  RefreshCw,
  ScanSearch,
  Smartphone,
  Timer,
  Trash2,
  Shrink,
  Expand,
  CheckCircle2,
  Download,
  LayoutGrid,
  List as ListIcon,
  ArrowDown,
  ArrowUp,
} from "lucide-react";
import { estimatedSaving, formatDuration, heaviness, resolutionLabel } from "./mediaFormat";
import { PageHeader } from "../PageHeader";
import { QuickLook } from "../QuickLook";
import { DeleteDialog } from "../DeleteDialog";
import { CompressDialog, CompressTarget } from "./CompressDialog";
import { MediaItem } from "../../types";
import { Exclusions } from "../../hooks/useExclusions";
import { formatBytes, formatShortDate } from "../../utils/format";
import { defineDict, useT } from "../../i18n";

// --- types mirrored from src-tauri/src/device/analysis.rs ---
interface FileInfo {
  path: string;
  name: string;
  album: string;
  kind: string;
  size: number;
  date: string;
  width: number;
  height: number;
  duration: number;
  favorite: boolean;
  mb_per_min: number | null;
  norm_mb_per_min?: number | null;
}
interface Group {
  keep: string;
  others: string[];
}
interface Category {
  id: CategoryId;
  suggested: string[];
  groups: Group[];
  bytes: number;
}
interface Report {
  created_at: number;
  files: FileInfo[];
  categories: Category[];
  vision: boolean;
  notes: string[];
  took_ms?: number;
  similar?: number;
}
type CategoryId =
  | "exact_duplicates"
  | "similar"
  | "screen_recordings"
  | "recently_deleted"
  | "screenshots"
  | "documents"
  | "blurry"
  | "short_videos"
  | "large"
  | "heavy_videos";

const dict = defineDict({
  uz: {
    title: "Tozalash",
    analyze: "Tahlil qilish",
    reanalyze: "Qayta tahlil",
    intro:
      "Telefondagi rasm va videolar ko'chirmasdan tahlil qilinadi: dublikatlar, skrinshotlar, xira rasmlar va og'ir videolar topiladi. Hammasi shu Mac'da, internetsiz.",
    introNote:
      "Hech narsa o'zi o'chirilmaydi — har bir taklifni siz ko'rib tasdiqlaysiz.",
    noDevice: "iPhone ulanmagan",
    noDeviceHint: "Tahlil uchun telefonni kabel bilan ulang.",
    stage_catalog: "Fayllar ro'yxati o'qilmoqda…",
    stage_photosdb: "Rasmlar bazasi o'qilmoqda…",
    stage_thumbnails: "Kichik rasmlar yuklanmoqda · {done}/{total}",
    stage_vision: "Apple Vision tahlil qilmoqda · {done}/{total}",
    stage_categories: "Toifalarga ajratilmoqda…",
    canSave: "~{size} bo'shatish mumkin",
    analyzedAt: "Oxirgi tahlil: {when}",
    doneIn: "Tahlil tugadi: {n} ta fayl {secs} soniyada tekshirildi",
    tookShort: "{secs} s ({n} ta fayl)",
    noVision: "Apple Vision ishlamadi, o'xshash va xira rasmlar topilmadi",
    files: "{n} ta",
    groups: "{n} guruh",
    empty: "Topilmadi",
    cat_exact_duplicates: "Aniq nusxalar",
    desc_exact_duplicates: "Bir xil fayl bir necha marta saqlangan",
    cat_screen_recordings: "Ekran yozuvlari",
    desc_screen_recordings: "Telefon ekranidan yozib olingan videolar",
    cat_recently_deleted: "Yaqinda o'chirilganlar",
    desc_recently_deleted: "iPhone'da o'chirilgan, lekin 30 kun saqlanadigan fayllar. Galereya va eksportda ko'rinmaydi",
    saveToMac: "Mac'ga saqlash", savingToMac: "{n} ta fayl Mac'ga saqlanmoqda — Tez eksport sahifasida jarayon ko'rinadi",
    cat_similar: "O'xshash rasmlar",
    desc_similar:
      "Ketma-ket olingan deyarli bir xil rasmlar. Eng yaxshisi qoladi",
    cat_screenshots: "Skrinshotlar",
    desc_screenshots: "Ekran rasmlari",
    cat_documents: "Hujjat va cheklar",
    desc_documents: "Chek, hujjat, yozuvli rasmlar",
    cat_blurry: "Xira va qorong'i",
    desc_blurry: "Fokus chiqmagan yoki tasodifan olingan rasmlar",
    cat_short_videos: "Qisqa videolar",
    desc_short_videos: "2 soniyadan qisqa, tasodifiy yozuvlar",
    cat_large: "Katta fayllar",
    desc_large: "500 MB dan katta",
    cat_heavy_videos: "Og'ir videolar",
    desc_heavy_videos:
      "Hajmiga nisbatan juda katta — siqish bilan joy tejaladi",
    back: "Orqaga",
    keep: "Qoladi",
    selected: "{n} ta · {size}",
    selectAll: "Hammasini tanlash",
    selectNone: "Tanlovni bekor qilish",
    deletePhone: "O'chirish…",
    exclude: "Ko'chirmaslik",
    excluded: "Ko'chirilmaydi",
    compress: "Siqish…",
    excludedDone: "{n} ta fayl ko'chirishdan chiqarildi",
    favorite: "Sevimli",
    perMin: "{mb} MB/daq",
    refresh: "Yangilash", refreshHint: "Telefonni qayta o'qish (faqat yangi rasmlar tekshiriladi)",
    updating: "Yangilanmoqda…",
    viewMode: "Ko'rinish", viewGrid: "Rasmlar", viewList: "Jadval",
    saveAbout: "Siqilsa ~{size} tejaladi",
    perMinHint: "Bu videoning 1 daqiqasi {mb} MB joy oladi. Shu sifatdagi oddiy video uchun ~{norm} MB",
    timesHeavier: "{x}× og'ir",
    heavyLegend: "Har bir videoning 1 daqiqasi qancha joy olishi hisoblandi. Oddiy 1080p video uchun bu ~130 MB. Undan 2 baravar og'irlari siqishga taklif qilinadi — sifati deyarli o'zgarmaydi, joy tejaladi.",
    colName: "Nomi", colDate: "Sana", colDuration: "Davomiylik", colQuality: "Sifat", colSize: "Hajm",
    colRate: "1 daqiqasi", colRateHint: "Videoning bir daqiqasi qancha joy oladi",
    colSaving: "Tejash", colSavingHint: "Siqilsa taxminan qancha joy bo'shaydi",
    groupN: "{n}-guruh · {count} ta",
    speed: "{rate} ta/s · ~{left} s qoldi",
    sliderPending: "ro'yxat hozir {v} bo'yicha — qo'llash uchun Qayta tahlil bosing",
    similarLabel: "O'xshashlik", strict: "Aniq", loose: "Keng",
    sl1: "Faqat deyarli bir xil kadrlar. Poza farq qilsa guruhlanmaydi",
    sl2: "Bir lahzadagi seriya. Poza biroz farqli kadrlar ham tushishi mumkin",
    sl3: "Farqliroq kadrlar ham guruhlanadi — ko'rib chiqing",
    sl4: "Bir joyda olingan har xil rasmlar ham tushadi. Ehtiyot bo'ling",
    sl5: "Juda keng: butunlay boshqa rasmlar ham guruhlanadi",
    preview: "Ko'rish (ikki marta bosish)",
  },
  en: {
    title: "Clean Up",
    analyze: "Analyze",
    reanalyze: "Analyze again",
    intro:
      "Photos and videos on the phone are analyzed without copying them: duplicates, screenshots, blurry shots and heavy videos are found. Everything runs on this Mac, offline.",
    introNote:
      "Nothing is deleted on its own — you review and confirm every suggestion.",
    noDevice: "No iPhone connected",
    noDeviceHint: "Connect the phone with a cable to analyze it.",
    stage_catalog: "Reading the file list…",
    stage_photosdb: "Reading the Photos database…",
    stage_thumbnails: "Loading thumbnails · {done}/{total}",
    stage_vision: "Apple Vision is analyzing · {done}/{total}",
    stage_categories: "Sorting into categories…",
    canSave: "~{size} can be freed",
    analyzedAt: "Last analysis: {when}",
    doneIn: "Analysis done: {n} files checked in {secs} s",
    tookShort: "{secs} s ({n} files)",
    noVision:
      "Apple Vision didn't run, so similar and blurry photos weren't checked",
    files: "{n} files",
    groups: "{n} groups",
    empty: "Nothing found",
    cat_exact_duplicates: "Exact duplicates",
    desc_exact_duplicates: "The same file saved more than once",
    cat_screen_recordings: "Screen recordings",
    desc_screen_recordings: "Videos recorded from the phone screen",
    cat_recently_deleted: "Recently Deleted",
    desc_recently_deleted: "Deleted on the iPhone but kept for 30 days. Hidden from the gallery and exports",
    saveToMac: "Save to Mac", savingToMac: "Saving {n} files to the Mac — progress is on the Quick Export page",
    cat_similar: "Similar photos",
    desc_similar: "Near-identical shots taken in a row. The best one stays",
    cat_screenshots: "Screenshots",
    desc_screenshots: "Screen captures",
    cat_documents: "Documents & receipts",
    desc_documents: "Receipts, documents, photos of text",
    cat_blurry: "Blurry & dark",
    desc_blurry: "Out-of-focus or accidental shots",
    cat_short_videos: "Short videos",
    desc_short_videos: "Under 2 seconds, accidental recordings",
    cat_large: "Large files",
    desc_large: "Bigger than 500 MB",
    cat_heavy_videos: "Heavy videos",
    desc_heavy_videos: "Very big for their length — compressing frees space",
    back: "Back",
    keep: "Keep",
    selected: "{n} · {size}",
    selectAll: "Select all",
    selectNone: "Deselect all",
    deletePhone: "Delete…",
    exclude: "Don't copy",
    excluded: "Not copied",
    compress: "Compress…",
    excludedDone: "{n} files won't be copied",
    favorite: "Favorite",
    perMin: "{mb} MB/min",
    refresh: "Refresh", refreshHint: "Read the phone again (only new photos are checked)",
    updating: "Updating…",
    viewMode: "View", viewGrid: "Grid", viewList: "Table",
    saveAbout: "Compressing saves ~{size}",
    perMinHint: "One minute of this video takes {mb} MB. A normal video of this quality takes ~{norm} MB",
    timesHeavier: "{x}× heavier",
    heavyLegend: "We measured how much space one minute of each video takes. A normal 1080p video takes ~130 MB per minute. Videos over twice that are suggested for compression — quality barely changes, space is saved.",
    colName: "Name", colDate: "Date", colDuration: "Duration", colQuality: "Quality", colSize: "Size",
    colRate: "Per minute", colRateHint: "How much space one minute of the video takes",
    colSaving: "Saving", colSavingHint: "About how much space compression frees",
    groupN: "Group {n} · {count} files",
    speed: "{rate}/s · ~{left} s left",
    sliderPending: "the list still uses {v} — press Analyze again to apply",
    similarLabel: "Similarity", strict: "Strict", loose: "Loose",
    sl1: "Only near-identical shots. A new pose is not grouped",
    sl2: "A series from one moment. Slightly different poses may join",
    sl3: "Looser shots are grouped too — review them",
    sl4: "Different photos from the same place join too. Be careful",
    sl5: "Very loose: unrelated photos get grouped",
    preview: "Preview (double-click)",
  },
  ru: {
    title: "Очистка",
    analyze: "Анализировать",
    reanalyze: "Повторить анализ",
    intro:
      "Фото и видео на телефоне анализируются без копирования: находятся дубликаты, скриншоты, размытые снимки и тяжёлые видео. Всё работает на этом Mac, без интернета.",
    introNote:
      "Ничего не удаляется само — каждое предложение вы проверяете и подтверждаете.",
    noDevice: "iPhone не подключён",
    noDeviceHint: "Подключите телефон кабелем для анализа.",
    stage_catalog: "Чтение списка файлов…",
    stage_photosdb: "Чтение базы «Фото»…",
    stage_thumbnails: "Загрузка миниатюр · {done}/{total}",
    stage_vision: "Apple Vision анализирует · {done}/{total}",
    stage_categories: "Распределение по категориям…",
    canSave: "Можно освободить ~{size}",
    analyzedAt: "Последний анализ: {when}",
    doneIn: "Анализ завершён: {n} файлов проверено за {secs} с",
    tookShort: "{secs} с ({n} файлов)",
    noVision:
      "Apple Vision не запустился, похожие и размытые фото не проверены",
    files: "{n} шт.",
    groups: "{n} групп",
    empty: "Не найдено",
    cat_exact_duplicates: "Точные копии",
    desc_exact_duplicates: "Один и тот же файл сохранён несколько раз",
    cat_screen_recordings: "Записи экрана",
    desc_screen_recordings: "Видео, записанные с экрана телефона",
    cat_recently_deleted: "Недавно удалённые",
    desc_recently_deleted: "Удалены на iPhone, но хранятся 30 дней. Не видны в галерее и экспорте",
    saveToMac: "Сохранить на Mac", savingToMac: "Сохраняется {n} файлов — прогресс на странице «Быстрый экспорт»",
    cat_similar: "Похожие фото",
    desc_similar: "Почти одинаковые снимки подряд. Лучший остаётся",
    cat_screenshots: "Скриншоты",
    desc_screenshots: "Снимки экрана",
    cat_documents: "Документы и чеки",
    desc_documents: "Чеки, документы, фото текста",
    cat_blurry: "Размытые и тёмные",
    desc_blurry: "Не в фокусе или случайные снимки",
    cat_short_videos: "Короткие видео",
    desc_short_videos: "Короче 2 секунд, случайные записи",
    cat_large: "Большие файлы",
    desc_large: "Больше 500 МБ",
    cat_heavy_videos: "Тяжёлые видео",
    desc_heavy_videos:
      "Слишком большие для своей длины — сжатие освободит место",
    back: "Назад",
    keep: "Остаётся",
    selected: "{n} · {size}",
    selectAll: "Выбрать все",
    selectNone: "Снять выбор",
    deletePhone: "Удалить…",
    exclude: "Не копировать",
    excluded: "Не копируется",
    compress: "Сжать…",
    excludedDone: "{n} файлов не будут копироваться",
    favorite: "Избранное",
    perMin: "{mb} МБ/мин",
    refresh: "Обновить", refreshHint: "Перечитать телефон (проверяются только новые фото)",
    updating: "Обновляется…",
    viewMode: "Вид", viewGrid: "Сетка", viewList: "Таблица",
    saveAbout: "Сжатие сэкономит ~{size}",
    perMinHint: "Минута этого видео занимает {mb} МБ. Обычное видео такого качества — ~{norm} МБ",
    timesHeavier: "в {x}× тяжелее",
    heavyLegend: "Мы посчитали, сколько места занимает минута каждого видео. Обычное 1080p видео — ~130 МБ в минуту. Видео, вдвое тяжелее, предлагаются к сжатию — качество почти не меняется, место освобождается.",
    colName: "Имя", colDate: "Дата", colDuration: "Длительность", colQuality: "Качество", colSize: "Размер",
    colRate: "За минуту", colRateHint: "Сколько места занимает минута видео",
    colSaving: "Экономия", colSavingHint: "Сколько примерно освободит сжатие",
    groupN: "Группа {n} · {count} шт.",
    speed: "{rate}/с · ~{left} с осталось",
    sliderPending: "список пока по {v} — нажмите «Повторить анализ», чтобы применить",
    similarLabel: "Похожесть", strict: "Строго", loose: "Широко",
    sl1: "Только почти одинаковые кадры. Другая поза не группируется",
    sl2: "Серия одного момента. Кадры с немного другой позой могут попасть",
    sl3: "Группируются и менее похожие кадры — проверьте",
    sl4: "Попадут разные фото из одного места. Осторожно",
    sl5: "Очень широко: группируются совсем разные фото",
    preview: "Просмотр (двойной щелчок)",
  },
});
type Key = keyof typeof dict.uz;

const ICONS: Record<CategoryId, React.ElementType> = {
  exact_duplicates: Copy,
  similar: Layers,
  screen_recordings: Film,
  recently_deleted: Trash2,
  screenshots: Smartphone,
  documents: FileText,
  blurry: ImageOff,
  short_videos: Timer,
  large: Maximize2,
  heavy_videos: Gauge,
};
const GROUPED: CategoryId[] = ["exact_duplicates", "similar"];
const COMPRESSIBLE: CategoryId[] = ["heavy_videos", "large", "short_videos"];

interface Progress {
  stage: string;
  done: number;
  total: number;
}

interface Props {
  udid?: string;
  deviceName?: string;
  destinationDir: string;
  exclusions: Exclusions;
  /** Vision distance threshold from Settings */
  similar: number;
  onSimilarChange: (value: number) => void;
  /** copy files to the Mac (used for "Recently Deleted") */
  onSaveToMac?: (paths: string[]) => void;
}

const toMediaItem = (f: FileInfo): MediaItem => ({
  path: f.path,
  name: f.name,
  album: f.album,
  size_bytes: f.size,
  date: f.date,
  kind: f.kind as MediaItem["kind"],
  extension: f.name.split(".").pop()?.toUpperCase() ?? "",
});

export const CleanupView: React.FC<Props> = ({
  udid,
  deviceName,
  destinationDir,
  exclusions,
  similar,
  onSimilarChange,
  onSaveToMac,
}) => {
  const t = useT(dict);
  const [report, setReport] = useState<Report | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<CategoryId | null>(null);
  const stageStart = useRef({ stage: "", at: 0, done: 0 });
  const [regrouping, setRegrouping] = useState(false);
  // short "done in N s" banner after a scan
  const [doneMs, setDoneMs] = useState<number | null>(null);
  useEffect(() => {
    if (doneMs === null) return;
    const id = window.setTimeout(() => setDoneMs(null), DONE_BANNER_MS);
    return () => window.clearTimeout(id);
  }, [doneMs]);

  // deleted on the phone: take them out of the shown report right away (no rescan)
  const dropDeleted = (deleted: string[]) => {
    const gone = new Set(deleted);
    setReport((r) => {
      if (!r) return r;
      const sizes = new Map(r.files.map((f) => [f.path, f.size]));
      const categories = r.categories.map((c) => {
        // deleted photos now live in Recently Deleted: that page keeps (and later gains) them
        if (c.id === "recently_deleted") return c;
        const suggested = c.suggested.filter((p) => !gone.has(p));
        const groups = c.groups
          .map((g) => ({ keep: g.keep, others: g.others.filter((p) => !gone.has(p)) }))
          .filter((g) => !gone.has(g.keep) && g.others.length > 0);
        const freed = c.suggested.filter((p) => gone.has(p)).reduce((s, p) => s + (sizes.get(p) ?? 0), 0);
        // heavy videos count compression savings, not whole files; just never go below zero
        return { ...c, suggested, groups, bytes: Math.max(0, c.bytes - freed) };
      });
      // files stay: Recently Deleted still needs their names and sizes
      return { ...r, categories };
    });
  };

  // "Qayta tahlil" next to the slider: regroup from the saved Vision distances
  // (no phone, no Vision); an old report without them gets a full scan instead
  const applySimilar = async () => {
    if (!udid || running || regrouping) return;
    setRegrouping(true);
    try {
      const r = await invoke<Report | null>("regroup_similar", { udid, similar });
      if (r) setReport(r);
      else await analyze();
    } catch (e) {
      setError(String(e));
    } finally {
      setRegrouping(false);
    }
  };

  useEffect(() => {
    setReport(null);
    setOpen(null);
    if (!udid) return;
    invoke<Report | null>("cached_analysis", { udid })
      .then((r) => {
        if (!r) return;
        setReport(r);
        // a saved report may still list photos deleted since then: drop those
        invoke<{ trashed?: { path: string }[] }>("fetch_media_catalog", { udid })
          .then((c) => {
            const trashed = (c.trashed ?? []).map((i) => i.path);
            if (trashed.length) dropDeleted(trashed);
          })
          .catch((e) => console.debug("Trashed check failed:", e));
      })
      .catch((e) => console.debug("Cached analysis error:", e));
  }, [udid]);

  useEffect(() => {
    const off = listen<Progress>("analysis-progress", (e) => {
      const p = e.payload;
      // a new stage restarts the speed clock
      if (stageStart.current.stage !== p.stage) {
        stageStart.current = { stage: p.stage, at: Date.now(), done: p.done };
      }
      setProgress(p);
    });
    return () => {
      off.then((f) => f());
    };
  }, []);

  /** keepOpen: Refresh inside a category stays on that page */
  const analyze = async (keepOpen = false) => {
    if (!udid || running) return;
    setRunning(true);
    setDoneMs(null);
    if (!keepOpen) setOpen(null);
    setError(null);
    setProgress(null);
    try {
      const r = await invoke<Report>("analyze_library", { udid, similar });
      setReport(r);
      setDoneMs(r.took_ms ?? null);
    } catch (e) {
      setError(String(e));
    } finally {
      setRunning(false);
    }
  };

  const savings = useMemo(() => {
    if (!report) return 0;
    const sizes = new Map(report.files.map((f) => [f.path, f.size]));
    const counted = new Set<string>();
    let total = 0;
    for (const c of report.categories) {
      // heavy videos are an estimate of compression, the rest are whole files
      // trash is already deleted; heavy videos are an estimate counted below
      if (c.id === "heavy_videos" || c.id === "large" || c.id === "recently_deleted") continue;
      for (const p of c.suggested) {
        if (counted.has(p)) continue;
        counted.add(p);
        total += sizes.get(p) ?? 0;
      }
    }
    return (
      total +
      (report.categories.find((c) => c.id === "heavy_videos")?.bytes ?? 0)
    );
  }, [report]);

  if (!udid) {
    return (
      <Shell t={t}>
        <Centered
          icon={Smartphone}
          title={t("noDevice")}
          text={t("noDeviceHint")}
        />
      </Shell>
    );
  }

  const category = report?.categories.find((c) => c.id === open);
  if (report && category) {
    return (
      <ReviewView
        report={report}
        category={category}
        udid={udid}
        destinationDir={destinationDir}
        exclusions={exclusions}
        onBack={() => setOpen(null)}
        onPhoneChanged={dropDeleted}
        onSaveToMac={onSaveToMac}
        onRefresh={() => analyze(true)}
        refreshing={running}
        slider={
          category.id === "similar" ? (
            <SimilarSlider
              t={t}
              value={similar}
              applied={report.similar ?? null}
              onChange={onSimilarChange}
              onApply={applySimilar}
              busy={regrouping}
            />
          ) : undefined
        }
      />
    );
  }

  const speed = (() => {
    if (!progress || progress.total <= 1) return null;
    const secs = (Date.now() - stageStart.current.at) / 1000;
    const done = progress.done - stageStart.current.done;
    if (secs < 0.5 || done <= 0) return null;
    const rate = done / secs;
    const left = Math.max(0, Math.round((progress.total - progress.done) / rate));
    return t("speed", { rate: Math.round(rate), left });
  })();
  const stageText = progress
    ? t(`stage_${progress.stage}` as Key, {
        done: progress.done,
        total: progress.total,
      })
    : t("stage_catalog");

  return (
    <Shell
      t={t}
      subtitle={deviceName}
      action={
        <button
          className="ws-btn ws-btn-primary"
          onClick={() => analyze()}
          disabled={running}
        >
          {running ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <ScanSearch className="w-3.5 h-3.5" />
          )}
          {report ? t("reanalyze") : t("analyze")}
        </button>
      }
    >
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[860px] mx-auto px-6 py-6 space-y-5">
          {running && (
            <div className="ws-group p-4 space-y-2">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-white">{stageText}</span>
                {speed && (
                  <span className="tabular-nums text-[var(--ws-label-2)]">{speed}</span>
                )}
              </div>
              <div className="ws-progress">
                <div
                  style={{
                    width: `${progress && progress.total ? Math.max(3, (progress.done / progress.total) * 100) : 3}%`,
                  }}
                />
              </div>
            </div>
          )}
          {!running && doneMs !== null && report && (
            <div className="ws-group px-4 py-3 flex items-center gap-2.5 ws-sheet-in" role="status">
              <CheckCircle2 className="w-4 h-4 text-[var(--ws-green)] shrink-0" />
              <span className="text-[12.5px] text-white">
                {t("doneIn", { secs: formatSecs(doneMs), n: report.files.length })}
              </span>
            </div>
          )}
          {error && (
            <p className="text-[12px] text-[var(--ws-red,#ff453a)]">{error}</p>
          )}

          {!report ? (
            !running && (
              <div className="ws-group p-6 text-center space-y-2">
                <ScanSearch
                  className="w-9 h-9 mx-auto text-[var(--ws-accent)]"
                  strokeWidth={1.4}
                />
                <p className="text-[13px] text-[var(--ws-label)] leading-relaxed max-w-[520px] mx-auto">
                  {t("intro")}
                </p>
                <p className="text-[12px] text-[var(--ws-label-2)]">
                  {t("introNote")}
                </p>
              </div>
            )
          ) : (
            <>
              <div className="flex items-end justify-between">
                <div>
                  <div className="text-[22px] font-semibold text-white tabular-nums">
                    {t("canSave", { size: formatBytes(savings) })}
                  </div>
                  <div className="text-[11px] text-[var(--ws-label-3)] mt-0.5">
                    {t("analyzedAt", {
                      when: new Date(report.created_at * 1000).toLocaleString(),
                    })}
                    {!!report.took_ms &&
                      ` · ${t("tookShort", { secs: formatSecs(report.took_ms), n: report.files.length })}`}
                  </div>
                </div>
                {!report.vision && (
                  <span className="text-[11px] text-[var(--ws-orange)]">
                    {t("noVision")}
                  </span>
                )}
              </div>
              {report.vision && (
                <SimilarSlider
                  t={t}
                  value={similar}
                  applied={report.similar ?? null}
                  onChange={onSimilarChange}
                  onApply={applySimilar}
                  busy={regrouping}
                  disabled={running}
                />
              )}
              <div
                className="grid gap-2.5"
                style={{
                  gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))",
                }}
              >
                {report.categories.map((c) => (
                  <CategoryCard
                    key={c.id}
                    category={c}
                    t={t}
                    onOpen={() => setOpen(c.id)}
                    busy={running || (regrouping && c.id === "similar")}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </Shell>
  );
};

const DONE_BANNER_MS = 6000;
/** 2140 -> "2.1", 64000 -> "64" */
const formatSecs = (ms: number) => (ms < 10000 ? (ms / 1000).toFixed(1) : String(Math.round(ms / 1000)));
const SIMILAR_MIN = 0.05;
const SIMILAR_MAX = 1;

/** Strictness of "similar photos"; moving it regroups instantly */
const SimilarSlider: React.FC<{
  t: (k: Key, v?: Record<string, string | number>) => string;
  value: number;
  /** threshold the shown groups were made with; null = unknown */
  applied: number | null;
  onChange: (value: number) => void;
  onApply: () => void;
  busy: boolean;
  disabled?: boolean;
}> = ({ t, value, applied, onChange, onApply, busy, disabled }) => {
  const changed = applied !== null && Math.abs(value - applied) > 0.001;
  return (
    <div className="ws-group px-4 py-3 space-y-1.5">
      <div className="flex items-center gap-3">
        <span className="text-[12px] text-white shrink-0">{t("similarLabel")}</span>
        <span className="text-[11px] text-[var(--ws-label-3)]">{t("strict")}</span>
        <input
          type="range"
          min={SIMILAR_MIN}
          max={SIMILAR_MAX}
          step={0.05}
          value={value}
          onChange={(e) => onChange(Math.round(Number(e.target.value) * 100) / 100)}
          disabled={disabled || busy}
          className="ws-slider flex-1 disabled:opacity-40"
          aria-label={t("similarLabel")}
        />
        <span className="text-[11px] text-[var(--ws-label-3)]">{t("loose")}</span>
        <span className="w-9 text-right text-[12px] tabular-nums text-white">{value.toFixed(2)}</span>
        {(changed || busy) && (
          <button className="ws-btn ws-btn-primary shrink-0 ws-sheet-in" onClick={onApply} disabled={busy || disabled}>
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
            {t("reanalyze")}
          </button>
        )}
      </div>
      <p className={`text-[11px] ${value >= 0.4 ? "text-[var(--ws-orange)]" : "text-[var(--ws-label-2)]"}`}>
        {t(value <= 0.15 ? "sl1" : value <= 0.25 ? "sl2" : value <= 0.35 ? "sl3" : value <= 0.5 ? "sl4" : "sl5")}
        {changed && !busy && ` · ${t("sliderPending", { v: applied!.toFixed(2) })}`}
      </p>
    </div>
  );
};

const Shell: React.FC<{
  t: (k: Key, v?: Record<string, string | number>) => string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}> = ({ t, subtitle, action, children }) => (
  <div className="flex-1 min-h-0 flex flex-col">
    <PageHeader title={t("title")} subtitle={subtitle}>
      {action}
    </PageHeader>
    {children}
  </div>
);

const CategoryCard: React.FC<{
  category: Category;
  t: (k: Key, v?: Record<string, string | number>) => string;
  onOpen: () => void;
  /** a new scan is running: the numbers are the old ones */
  busy: boolean;
}> = ({ category: c, t, onOpen, busy }) => {
  const Icon = ICONS[c.id] ?? Film;
  const count = c.suggested.length;
  const grouped = GROUPED.includes(c.id);
  return (
    <button
      onClick={onOpen}
      disabled={count === 0 || busy}
      aria-busy={busy}
      className={`ws-group p-3.5 text-left hover:bg-white/[0.05] disabled:hover:bg-transparent transition-colors ${busy ? "opacity-60 cursor-progress" : "disabled:opacity-50"}`}
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-[9px] bg-white/[0.06] flex items-center justify-center shrink-0">
          <Icon className="w-[18px] h-[18px] text-[var(--ws-accent)]" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-white">
            {t(`cat_${c.id}` as Key)}
          </div>
          <div className="text-[11px] text-[var(--ws-label-2)] mt-0.5 leading-snug">
            {t(`desc_${c.id}` as Key)}
          </div>
          <div className="mt-2 text-[12px] tabular-nums text-[var(--ws-label)]">
            {busy ? (
              <span className="inline-flex items-center gap-1.5 text-[var(--ws-label-2)]">
                <RefreshCw className="w-3 h-3 animate-spin" />
                {t("updating")}
              </span>
            ) : count === 0 ? (
              <span className="text-[var(--ws-label-3)]">{t("empty")}</span>
            ) : (
              <>
                {grouped ? t("groups", { n: c.groups.length }) + " · " : ""}
                {t("files", { n: count })} ·{" "}
                <span className="text-white font-medium">
                  {formatBytes(c.bytes)}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </button>
  );
};

/** Category review: pre-selected suggestions, then delete / don't copy / compress */
const ReviewView: React.FC<{
  report: Report;
  category: Category;
  udid: string;
  destinationDir: string;
  exclusions: Exclusions;
  onBack: () => void;
  /** files just deleted on the phone: drop them from the list, no rescan */
  onPhoneChanged: (deleted: string[]) => void;
  onRefresh: () => void;
  refreshing: boolean;
  onSaveToMac?: (paths: string[]) => void;
  slider?: React.ReactNode;
}> = ({
  report,
  category,
  udid,
  destinationDir,
  exclusions,
  onBack,
  onPhoneChanged,
  onRefresh,
  refreshing,
  onSaveToMac,
  slider,
}) => {
  const t = useT(dict);
  const files = useMemo(
    () => new Map(report.files.map((f) => [f.path, f])),
    [report],
  );
  const grouped = GROUPED.includes(category.id);
  // everything shown: group keepers too, so they can be compared
  const shown = useMemo(
    () =>
      grouped
        ? category.groups.flatMap((g) => [g.keep, ...g.others])
        : category.suggested,
    [category, grouped],
  );
  const keepers = useMemo(
    () => new Set(category.groups.map((g) => g.keep)),
    [category],
  );
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(category.id === "recently_deleted" ? [] : category.suggested),
  );
  // ask the phone which of these still exist and take the rest off the list
  const dropMissing = (asked: string[]) => {
    if (!asked.length) return;
    invoke<{ items: { path: string }[]; trashed?: { path: string }[] }>("fetch_media_catalog", { udid })
      .then((c) => {
        // a photo in Recently Deleted is gone from the library (only that page still has it)
        const present = new Set(
          (category.id === "recently_deleted" ? c.trashed ?? [] : c.items).map((i) => i.path),
        );
        const gone = asked.filter((p) => !present.has(p));
        if (gone.length) onPhoneChanged(gone);
      })
      .catch((e) => console.debug("Recheck after delete failed:", e));
  };

  // regrouping changes the suggestions: start again from the new ones
  useEffect(() => {
    setSelected(new Set(category.id === "recently_deleted" ? [] : category.suggested));
  }, [category]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const items = useMemo(
    () => shown.map((p) => files.get(p)).filter(Boolean) as FileInfo[],
    [shown, files],
  );
  const mediaItems = useMemo(() => items.map(toMediaItem), [items]);

  // thumbnails come from the cache filled during analysis, so this is fast
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      for (let i = 0; i < items.length && !cancelled; i += 120) {
        const chunk = items.slice(i, i + 120);
        try {
          const res = await invoke<Record<string, string>>(
            "fetch_media_thumbnails_batch",
            {
              udid,
              items: chunk.map((f) => [f.album, f.name]),
            },
          );
          if (!cancelled) setThumbs((prev) => ({ ...prev, ...res }));
        } catch (e) {
          console.debug("Thumbnails error:", e);
        }
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [items, udid]);

  const toggle = useCallback(
    (p: string) =>
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(p)) next.delete(p);
        else next.add(p);
        return next;
      }),
    [],
  );

  const selectedList = Array.from(selected);
  const selectedBytes = selectedList.reduce(
    (s, p) => s + (files.get(p)?.size ?? 0),
    0,
  );
  const canCompress = COMPRESSIBLE.includes(category.id);
  // only videos can be re-encoded ("large" may also hold big photos)
  const compressTargets: CompressTarget[] = selectedList
    .map((p) => files.get(p))
    .filter((f): f is FileInfo => f?.kind === "video")
    .map((f) => ({ path: f.path, name: f.name, size: f.size }));
  // "Recently Deleted": only look and copy back; iOS removes them itself after 30 days
  const trash = category.id === "recently_deleted";
  const showSaving = COMPRESSIBLE.includes(category.id);
  const hasVideo = items.some((f) => f.kind === "video");
  const [view, setView] = useState<"grid" | "list">(
    () => (localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid"),
  );
  const pickView = (v: "grid" | "list") => {
    setView(v);
    localStorage.setItem(VIEW_KEY, v);
  };

  const renderTile = (f: FileInfo, index: number) => (
    <Tile
      key={f.path}
      file={f}
      thumb={thumbs[`${f.album}_${f.name}`]}
      selected={selected.has(f.path)}
      keeper={keepers.has(f.path)}
      excluded={exclusions.excluded.has(f.path)}
      t={t}
      onToggle={() => toggle(f.path)}
      onPreview={() => setPreview(index)}
      showSaving={showSaving}
    />
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <PageHeader
        title={t(`cat_${category.id}` as Key)}
        subtitle={t(`desc_${category.id}` as Key)}
      >
        <button className="ws-btn" onClick={onRefresh} disabled={refreshing} title={t("refreshHint")}>
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
          {t("refresh")}
        </button>
        <button className="ws-btn" onClick={onBack}>
          <ArrowLeft className="w-3.5 h-3.5" />
          {t("back")}
        </button>
      </PageHeader>

      <div className="h-11 shrink-0 flex items-center justify-between gap-3 px-5 border-b border-[var(--ws-separator)]">
        <div className="flex items-center gap-3 min-w-0">
        <div className="ws-segmented shrink-0" aria-label={t("viewMode")}>
          {(["grid", "list"] as const).map((v) => {
            const Icon = v === "grid" ? LayoutGrid : ListIcon;
            return (
              <button
                key={v}
                aria-pressed={view === v}
                title={t(v === "grid" ? "viewGrid" : "viewList")}
                onClick={() => pickView(v)}
              >
                <Icon className="w-3.5 h-3.5" />
                {t(v === "grid" ? "viewGrid" : "viewList")}
              </button>
            );
          })}
        </div>
        <span className="text-[12px] tabular-nums text-[var(--ws-label-2)] truncate">
          {message ??
            t("selected", {
              n: selected.size,
              size: formatBytes(selectedBytes),
            })}
        </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="ws-btn"
            onClick={() =>
              setSelected(
                selected.size ? new Set() : new Set(category.suggested),
              )
            }
          >
            {selected.size ? t("selectNone") : t("selectAll")}
          </button>
          {onSaveToMac && (
            <button
              className="ws-btn ws-btn-primary"
              disabled={!selected.size}
              onClick={() => {
                onSaveToMac(selectedList);
                setMessage(t("savingToMac", { n: selectedList.length }));
              }}
            >
              <Download className="w-3.5 h-3.5" />
              {t("saveToMac")}
            </button>
          )}
          {!trash && (
          <button
            className="ws-btn"
            disabled={!selected.size}
            onClick={() => {
              exclusions.add(selectedList);
              setMessage(t("excludedDone", { n: selectedList.length }));
              setSelected(new Set());
            }}
          >
            <Ban className="w-3.5 h-3.5" />
            {t("exclude")}
          </button>
          )}
          {canCompress && (
            <button
              className="ws-btn"
              disabled={!compressTargets.length}
              onClick={() => setCompressing(true)}
            >
              <Shrink className="w-3.5 h-3.5" />
              {t("compress")}
            </button>
          )}
          {!trash && (
            <button
              className="ws-btn ws-btn-danger"
              disabled={!selected.size}
              onClick={() => setDeleting(true)}
            >
              <Trash2 className="w-3.5 h-3.5" />
              {t("deletePhone")}
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-5 pt-4 pb-6">
        {slider && <div className="mb-4">{slider}</div>}
        {showSaving && hasVideo && (
          <p className="mb-3 text-[11.5px] text-[var(--ws-label-2)] leading-relaxed">
            {t("heavyLegend")}
          </p>
        )}
        {view === "list" ? (
          <ReviewTable
            t={t}
            items={items}
            groups={grouped ? category.groups : null}
            files={files}
            thumbs={thumbs}
            selected={selected}
            keepers={keepers}
            excluded={exclusions.excluded}
            showVideo={hasVideo}
            showSaving={showSaving}
            onToggle={toggle}
            onPreview={(f) => setPreview(items.indexOf(f))}
          />
        ) : grouped ? (
          <div className="space-y-4">
            {category.groups.map((g) => {
              const members = [g.keep, ...g.others]
                .map((p) => files.get(p))
                .filter(Boolean) as FileInfo[];
              return (
                <div key={g.keep} className="ws-group p-3">
                  <div
                    className="grid gap-2.5"
                    style={{
                      gridTemplateColumns:
                        "repeat(auto-fill, minmax(140px, 1fr))",
                    }}
                  >
                    {members.map((f) => renderTile(f, items.indexOf(f)))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div
            className="grid gap-2.5"
            style={{
              gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
            }}
          >
            {items.map((f, i) => renderTile(f, i))}
          </div>
        )}
      </div>

      {preview !== null && (
        <QuickLook
          items={mediaItems}
          index={preview}
          udid={udid}
          thumbnails={thumbs}
          isSelected={(p) => selected.has(p)}
          onToggleSelect={toggle}
          onNavigate={setPreview}
          onClose={() => setPreview(null)}
        />
      )}

      {compressing && (
        <CompressDialog
          targets={compressTargets}
          udid={udid}
          destinationDir={destinationDir}
          onClose={() => setCompressing(false)}
          onDeleted={(deleted, text) => {
            setCompressing(false);
            setSelected(new Set());
            setMessage(text);
            if (deleted.length) onPhoneChanged(deleted);
          }}
        />
      )}

      {deleting && (
        <DeleteDialog
          paths={selectedList}
          sizes={Object.fromEntries(selectedList.map((p) => [p, files.get(p)?.size ?? 0]))}
          savedPaths={new Set()}
          udid={udid}
          destinationDir={destinationDir}
          onClose={() => {
            // cancelled or failed: the phone may still have deleted some of them
            const asked = selectedList;
            setDeleting(false);
            dropMissing(asked);
          }}
          onDone={(r) => {
            const asked = selectedList;
            setDeleting(false);
            setSelected(new Set());
            setMessage(r.message);
            if (r.phoneDeleted.length) onPhoneChanged(r.phoneDeleted);
            dropMissing(asked);
          }}
        />
      )}
    </div>
  );
};

const VIEW_KEY = "ws.cleanupView";

type SortKey = "name" | "date" | "duration" | "size" | "rate" | "saving";

/** Table view: one row per file, video columns only when there are videos */
const ReviewTable: React.FC<{
  t: (k: Key, v?: Record<string, string | number>) => string;
  items: FileInfo[];
  groups: Group[] | null;
  files: Map<string, FileInfo>;
  thumbs: Record<string, string>;
  selected: Set<string>;
  keepers: Set<string>;
  excluded: Set<string>;
  showVideo: boolean;
  showSaving: boolean;
  onToggle: (path: string) => void;
  onPreview: (f: FileInfo) => void;
}> = ({ t, items, groups, files, thumbs, selected, keepers, excluded, showVideo, showSaving, onToggle, onPreview }) => {
  // groups keep their order; flat lists can be sorted (biggest first by default)
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({
    key: showSaving ? "saving" : "size",
    desc: true,
  });
  const value = (f: FileInfo): number | string => {
    switch (sort.key) {
      case "name": return f.name;
      case "date": return f.date;
      case "duration": return f.duration;
      case "rate": return f.mb_per_min ?? 0;
      case "saving": return estimatedSaving(f);
      default: return f.size;
    }
  };
  const sorted = useMemo(() => {
    if (groups) return items;
    const list = [...items];
    list.sort((a, b) => {
      const x = value(a);
      const y = value(b);
      const c = typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number);
      return sort.desc ? -c : c;
    });
    return list;
    // value only depends on sort
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, groups, sort]);

  const Head: React.FC<{ k?: SortKey; label: string; right?: boolean; title?: string }> = ({ k, label, right, title }) => (
    <th
      title={title}
      className={`sticky top-0 z-10 bg-[var(--ws-surface)] px-2.5 py-2 font-medium text-[11px] text-[var(--ws-label-2)] whitespace-nowrap ${right ? "text-right" : "text-left"} ${k && !groups ? "cursor-pointer hover:text-white select-none" : ""}`}
      onClick={() => k && !groups && setSort((s) => ({ key: k, desc: s.key === k ? !s.desc : true }))}
    >
      <span className="inline-flex items-center gap-0.5">
        {label}
        {k && !groups && sort.key === k && (sort.desc ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />)}
      </span>
    </th>
  );

  const row = (f: FileInfo) => {
    const isSel = selected.has(f.path);
    const heavy = heaviness(f);
    const saving = estimatedSaving(f);
    return (
      <tr
        key={f.path}
        onClick={() => onToggle(f.path)}
        onDoubleClick={() => onPreview(f)}
        className={`border-b border-[var(--ws-separator)] cursor-default ${isSel ? "bg-[var(--ws-red,#ff453a)]/[0.09]" : "hover:bg-white/[0.035]"} ${excluded.has(f.path) ? "opacity-50" : ""}`}
      >
        <td className="pl-2.5 pr-1 py-1.5 w-7">
          <span
            className={`w-4 h-4 rounded-full flex items-center justify-center ${isSel ? "bg-[var(--ws-red,#ff453a)] text-white" : "border-[1.5px] border-white/40"}`}
          >
            {isSel && <Check className="w-2.5 h-2.5" strokeWidth={3.5} />}
          </span>
        </td>
        <td className="px-1.5 py-1.5 w-12">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onPreview(f);
            }}
            title={t("preview")}
            className="relative block w-10 h-10 rounded-[6px] overflow-hidden bg-white/[0.06]"
          >
            {thumbs[`${f.album}_${f.name}`] && (
              <img src={thumbs[`${f.album}_${f.name}`]} alt="" className="w-full h-full object-cover" draggable={false} loading="lazy" />
            )}
            {f.kind === "video" && (
              <Play className="absolute bottom-0.5 left-0.5 w-2.5 h-2.5 text-white fill-current drop-shadow" />
            )}
          </button>
        </td>
        <td className="px-2.5 py-1.5 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[12.5px] text-[var(--ws-label)] truncate">{f.name}</span>
            {keepers.has(f.path) && (
              <span className="shrink-0 px-1.5 h-[18px] rounded-full bg-[var(--ws-green)] text-white text-[10px] font-semibold flex items-center gap-0.5">
                <Check className="w-2.5 h-2.5" strokeWidth={3} />
                {t("keep")}
              </span>
            )}
            {excluded.has(f.path) && (
              <span className="shrink-0 text-[10.5px] text-[var(--ws-label-3)]">{t("excluded")}</span>
            )}
          </div>
        </td>
        <td className="px-2.5 py-1.5 text-[12px] text-[var(--ws-label-2)] whitespace-nowrap tabular-nums">
          {formatShortDate(f.date)}
        </td>
        {showVideo && (
          <>
            <td className="px-2.5 py-1.5 text-[12px] text-right tabular-nums text-[var(--ws-label)]">
              {f.kind === "video" && f.duration ? formatDuration(f.duration) : "—"}
            </td>
            <td className="px-2.5 py-1.5 text-[12px] text-[var(--ws-label-2)] whitespace-nowrap">
              {resolutionLabel(f.width, f.height)}
            </td>
          </>
        )}
        <td className="px-2.5 py-1.5 text-[12px] text-right tabular-nums text-[var(--ws-label)] whitespace-nowrap">
          {formatBytes(f.size)}
        </td>
        {showVideo && (
          <td
            className="px-2.5 py-1.5 text-[12px] text-right tabular-nums whitespace-nowrap"
            title={f.mb_per_min ? t("perMinHint", { mb: Math.round(f.mb_per_min), norm: Math.round(f.norm_mb_per_min ?? 0) }) : undefined}
          >
            {f.mb_per_min ? (
              <>
                <span className="text-[var(--ws-label)]">{Math.round(f.mb_per_min)} MB</span>
                {heavy && heavy >= 1.5 && (
                  <span className={`ml-1.5 text-[11px] ${heavy >= 2 ? "text-[var(--ws-orange)]" : "text-[var(--ws-label-3)]"}`}>
                    {t("timesHeavier", { x: heavy.toFixed(1) })}
                  </span>
                )}
              </>
            ) : (
              "—"
            )}
          </td>
        )}
        {showSaving && (
          <td className="px-2.5 pr-3 py-1.5 text-[12px] text-right tabular-nums whitespace-nowrap text-[var(--ws-green)]">
            {saving > 0 ? `~${formatBytes(saving)}` : "—"}
          </td>
        )}
      </tr>
    );
  };

  const cols = 5 + (showVideo ? 3 : 0) + (showSaving ? 1 : 0);
  return (
    <div className="ws-group">
      <table className="w-full border-collapse table-auto">
        <thead>
          <tr className="border-b border-[var(--ws-separator)]">
            <Head label="" />
            <Head label="" />
            <Head k="name" label={t("colName")} />
            <Head k="date" label={t("colDate")} />
            {showVideo && <Head k="duration" label={t("colDuration")} right />}
            {showVideo && <Head label={t("colQuality")} />}
            <Head k="size" label={t("colSize")} right />
            {showVideo && <Head k="rate" label={t("colRate")} right title={t("colRateHint")} />}
            {showSaving && <Head k="saving" label={t("colSaving")} right title={t("colSavingHint")} />}
          </tr>
        </thead>
        <tbody>
          {groups
            ? groups.map((g, gi) => {
                const members = [g.keep, ...g.others].map((p) => files.get(p)).filter(Boolean) as FileInfo[];
                return (
                  <React.Fragment key={g.keep}>
                    <tr className="bg-white/[0.03] border-b border-[var(--ws-separator)]">
                      <td colSpan={cols} className="px-3 py-1 text-[11px] text-[var(--ws-label-3)]">
                        {t("groupN", { n: gi + 1, count: members.length })}
                      </td>
                    </tr>
                    {members.map(row)}
                  </React.Fragment>
                );
              })
            : sorted.map(row)}
        </tbody>
      </table>
    </div>
  );
};

const Tile: React.FC<{
  file: FileInfo;
  thumb?: string;
  selected: boolean;
  keeper: boolean;
  excluded: boolean;
  t: (k: Key, v?: Record<string, string | number>) => string;
  onToggle: () => void;
  onPreview: () => void;
  showSaving: boolean;
}> = ({
  file: f,
  showSaving,
  thumb,
  selected,
  keeper,
  excluded,
  t,
  onToggle,
  onPreview,
}) => (
  <div
    className="group min-w-0 cursor-default"
    onClick={onToggle}
    onDoubleClick={onPreview}
  >
    <div
      className={`relative aspect-square rounded-[7px] overflow-hidden bg-white/[0.045] ${excluded ? "opacity-50" : ""}`}
    >
      {thumb ? (
        <img
          src={thumb}
          alt=""
          draggable={false}
          className="w-full h-full object-cover"
          loading="lazy"
        />
      ) : (
        <div className="w-full h-full" />
      )}
      {f.kind === "video" && (
        <div className="absolute inset-x-0 bottom-0 h-7 bg-gradient-to-t from-black/60 to-transparent flex items-end justify-between px-1.5 pb-1 text-[10.5px] text-white tabular-nums pointer-events-none">
          <Play className="w-3 h-3 fill-current" />
          <span>{f.duration ? formatDuration(f.duration) : ""}</span>
        </div>
      )}
      {selected && (
        <div className="absolute inset-0 rounded-[7px] ring-[3px] ring-inset ring-[var(--ws-red,#ff453a)] pointer-events-none" />
      )}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onPreview();
        }}
        title={t("preview")}
        className={`absolute ${keeper ? "top-8" : "top-1.5"} right-1.5 w-6 h-6 rounded-md bg-black/50 text-white/90 flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-black/75 transition-opacity`}
      >
        <Expand className="w-3.5 h-3.5" />
      </button>
      {keeper && (
        <span className="absolute top-1.5 right-1.5 px-1.5 h-5 rounded-full bg-[var(--ws-green)] text-white text-[10px] font-semibold flex items-center gap-0.5 shadow">
          <Check className="w-3 h-3" strokeWidth={3} />
          {t("keep")}
        </span>
      )}
      <span
        className={`absolute top-1.5 left-1.5 w-5 h-5 rounded-full flex items-center justify-center ${
          selected
            ? "bg-[var(--ws-red,#ff453a)] text-white shadow"
            : "border-[1.5px] border-white/80 bg-black/20 opacity-0 group-hover:opacity-100"
        }`}
      >
        {selected && <Check className="w-3 h-3" strokeWidth={3.5} />}
      </span>
    </div>
    <div className="mt-1 px-0.5">
      <div className="text-[11.5px] truncate text-[var(--ws-label)]">
        {f.name}
      </div>
      <div className="text-[10.5px] text-[var(--ws-label-3)] truncate tabular-nums">
        {formatBytes(f.size)}
        {f.kind === "video"
          ? ` · ${resolutionLabel(f.width, f.height)}`
          : ` · ${formatShortDate(f.date)}`}
        {excluded && ` · ${t("excluded")}`}
      </div>
      {showSaving && estimatedSaving(f) > 0 && (
        <div
          className="text-[10.5px] text-[var(--ws-green)] truncate tabular-nums"
          title={t("perMinHint", {
            mb: Math.round(f.mb_per_min ?? 0),
            norm: Math.round(f.norm_mb_per_min ?? 0),
          })}
        >
          {t("saveAbout", { size: formatBytes(estimatedSaving(f)) })}
        </div>
      )}
    </div>
  </div>
);

const Centered: React.FC<{
  icon: React.ElementType;
  title: string;
  text: string;
}> = ({ icon: Icon, title, text }) => (
  <div className="flex-1 flex flex-col items-center justify-center text-center gap-1 pb-16">
    <Icon className="w-8 h-8 text-[var(--ws-label-3)] mb-2" strokeWidth={1.4} />
    <p className="text-[13px] font-medium text-white">{title}</p>
    <p className="text-[12px] text-[var(--ws-label-2)]">{text}</p>
  </div>
);
