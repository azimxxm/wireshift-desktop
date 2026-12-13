import React, {
  useState,
  useMemo,
  useEffect,
  useRef,
  useCallback,
} from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Search,
  RefreshCw,
  LayoutGrid,
  List,
  Check,
  Play,
  Expand,
  FileText,
  Music,
  Smartphone,
  Image as ImageIcon,
  CheckCircle2,
  FolderOpen,
  Trash2,
} from "lucide-react";
import { MediaCatalogSummary, MediaItem } from "../types";
import { PageHeader } from "./PageHeader";
import { QuickLook } from "./QuickLook";
import { formatBytes, formatShortDate } from "../utils/format";
import type { ExportResult } from "../App";
import { defineDict, useT } from "../i18n";
import { DeleteDialog, DeleteOutcome } from "./DeleteDialog";

const dict = defineDict({
  uz: {
    all: "Barchasi", videos: "Videolar", photos: "Rasmlar", other: "Boshqa",
    collection: "Turi: barchasi", mediaTypes: "Media turlari", utilities: "Foydali",
    c_selfie: "Selfi", c_live: "Live Photos", c_portrait: "Portret", c_panorama: "Panorama",
    c_cinematic: "Kinematik", c_slomo: "Sekinlashtirilgan", c_timelapse: "Taymlaps",
    c_screenshot: "Skrinshotlar", c_prores: "ProRes", c_favorite: "Sevimlilar", c_hidden: "Yashirin",
    c_duplicate: "Dublikatlar", c_saved: "Yaqinda saqlangan", c_edited: "Yaqinda tahrirlangan",
    c_shared: "Yaqinda ulashilgan",
    gallery: "Galereya", count: "{n} ta", search: "Qidirish", sort: "Saralash",
    newest: "Eng yangilari", oldest: "Eng eskilari", sizeDesc: "Eng kattalari", byName: "Nomi bo'yicha",
    grid: "Katakchalar", list: "Ro'yxat",
    openFolder: "Saqlash papkasini ochish", openFolderAt: "Saqlash papkasini ochish: {path}",
    refresh: "Yangilash (⌘R)", stop: "To'xtatish", cancel: "Bekor qilish",
    saveToMac: "Mac'ga saqlash", deleteBtn: "O'chirish…", saveTo: "Saqlash joyi: {path}",
    savedCount: "{n} ta saqlandi", allSaved: "Hammasi oldin saqlangan", reveal: "Ko'rsatish",
    thumbSize: "Katakcha o'lchami", selectAll: "Hammasini tanlash",
    noDevice: "iPhone ulanmagan", noDeviceText: "Galereyani ko'rish uchun telefonni kabel bilan ulang.",
    reading: "iPhone xotirasi o'qilmoqda…", readingText: "Bir necha soniya vaqt oladi.",
    nothing: "Hech narsa topilmadi", nothingText: "Boshqa so'z yoki bo'limni tanlab ko'ring.",
    savedReveal: "Mac'ga saqlangan · Finder'da ko'rsatish",
    view: "Ko'rish (Space)", saved: "Saqlangan",
    colName: "Nomi", colSize: "Hajmi", colAlbum: "Albom", colDate: "Sana",
  },
  en: {
    all: "All", videos: "Videos", photos: "Photos", other: "Other",
    collection: "Type: all", mediaTypes: "Media Types", utilities: "Utilities",
    c_selfie: "Selfies", c_live: "Live Photos", c_portrait: "Portrait", c_panorama: "Panoramas",
    c_cinematic: "Cinematic", c_slomo: "Slo-mo", c_timelapse: "Time-lapse",
    c_screenshot: "Screenshots", c_prores: "ProRes", c_favorite: "Favorites", c_hidden: "Hidden",
    c_duplicate: "Duplicates", c_saved: "Recently Saved", c_edited: "Recently Edited",
    c_shared: "Recently Shared",
    gallery: "Gallery", count: "{n} items", search: "Search", sort: "Sort",
    newest: "Newest First", oldest: "Oldest First", sizeDesc: "Largest First", byName: "By Name",
    grid: "Grid", list: "List",
    openFolder: "Open Save Folder", openFolderAt: "Open Save Folder: {path}",
    refresh: "Refresh (⌘R)", stop: "Stop", cancel: "Cancel",
    saveToMac: "Save to Mac", deleteBtn: "Delete…", saveTo: "Save location: {path}",
    savedCount: "{n} saved", allSaved: "All already saved", reveal: "Show",
    thumbSize: "Thumbnail size", selectAll: "Select All",
    noDevice: "No iPhone connected", noDeviceText: "Connect your iPhone with a cable to browse the gallery.",
    reading: "Reading iPhone storage…", readingText: "This takes a few seconds.",
    nothing: "Nothing found", nothingText: "Try a different search term or category.",
    savedReveal: "Saved to Mac · Show in Finder",
    view: "Preview (Space)", saved: "Saved",
    colName: "Name", colSize: "Size", colAlbum: "Album", colDate: "Date",
  },
  ru: {
    all: "Все", videos: "Видео", photos: "Фото", other: "Другое",
    collection: "Тип: все", mediaTypes: "Типы медиафайлов", utilities: "Утилиты",
    c_selfie: "Селфи", c_live: "Live Photos", c_portrait: "Портреты", c_panorama: "Панорамы",
    c_cinematic: "Киноэффект", c_slomo: "Замедленные", c_timelapse: "Таймлапс",
    c_screenshot: "Снимки экрана", c_prores: "ProRes", c_favorite: "Избранное", c_hidden: "Скрытые",
    c_duplicate: "Дубликаты", c_saved: "Недавно сохранённые", c_edited: "Недавно изменённые",
    c_shared: "Недавно отправленные",
    gallery: "Галерея", count: "{n} шт.", search: "Поиск", sort: "Сортировка",
    newest: "Сначала новые", oldest: "Сначала старые", sizeDesc: "Сначала крупные", byName: "По имени",
    grid: "Сетка", list: "Список",
    openFolder: "Открыть папку сохранения", openFolderAt: "Открыть папку сохранения: {path}",
    refresh: "Обновить (⌘R)", stop: "Остановить", cancel: "Отменить",
    saveToMac: "Сохранить на Mac", deleteBtn: "Удалить…", saveTo: "Папка сохранения: {path}",
    savedCount: "Сохранено: {n}", allSaved: "Всё уже сохранено", reveal: "Показать",
    thumbSize: "Размер миниатюр", selectAll: "Выбрать все",
    noDevice: "iPhone не подключён", noDeviceText: "Подключите iPhone кабелем, чтобы открыть галерею.",
    reading: "Чтение памяти iPhone…", readingText: "Это займёт несколько секунд.",
    nothing: "Ничего не найдено", nothingText: "Попробуйте другой запрос или раздел.",
    savedReveal: "Сохранено на Mac · Показать в Finder",
    view: "Просмотр (Пробел)", saved: "Сохранено",
    colName: "Имя", colSize: "Размер", colAlbum: "Альбом", colDate: "Дата",
  },
});

type FilterTab = "video" | "photo" | "other" | "all";

/** iOS Photos > Collections, in the same order (tags come from src-tauri/src/device/photos_db.rs) */
const MEDIA_TYPES = ["selfie", "live", "portrait", "panorama", "cinematic", "slomo", "timelapse", "screenshot", "prores"] as const;
const UTILITIES = ["favorite", "hidden", "duplicate", "saved", "edited", "shared"] as const;
type Collection = (typeof MEDIA_TYPES)[number] | (typeof UTILITIES)[number];
type SortKey = "newest" | "oldest" | "size-desc" | "name";

interface MediaExplorerProps {
  catalog: MediaCatalogSummary | null;
  isLoading: boolean;
  hasDevice: boolean;
  onRefreshCatalog: () => void;
  destinationDir: string;
  onExportSelected: (paths: string[]) => Promise<void>;
  isExporting: boolean;
  exportProgress: number;
  exportResult: ExportResult | null;
  onOpenFolder: () => void;
  onCancelExport?: () => void;
  udid?: string;
  thumbSize: number;
  onThumbSizeChange: (size: number) => void;
}

const PAGE = 90;

// Number from the name without its extension: "IMG_7240.MP4" -> 7240 (not 72404)
const extractNum = (s: string) => {
  const digits = s.replace(/\.[^.]+$/, "").replace(/\D/g, "");
  return digits ? parseInt(digits, 10) : 0;
};


const sorters: Record<SortKey, (a: MediaItem, b: MediaItem) => number> = {
  // Newest first: highest album number (107 > 106), then highest file number
  newest: (a, b) =>
    extractNum(b.album) - extractNum(a.album) ||
    extractNum(b.name) - extractNum(a.name) ||
    b.name.localeCompare(a.name),
  oldest: (a, b) =>
    extractNum(a.album) - extractNum(b.album) ||
    extractNum(a.name) - extractNum(b.name) ||
    a.name.localeCompare(b.name),
  "size-desc": (a, b) => b.size_bytes - a.size_bytes,
  name: (a, b) => a.name.localeCompare(b.name),
};

const hasThumbnail = (item: MediaItem) =>
  item.kind === "photo" || item.kind === "video";

const FileGlyph: React.FC<{ item: MediaItem; size?: number }> = ({
  item,
  size = 28,
}) => {
  const Icon =
    item.kind === "audio"
      ? Music
      : item.kind === "photo"
        ? ImageIcon
        : FileText;
  return (
    <div className="flex flex-col items-center gap-1.5 text-[var(--ws-label-3)]">
      <Icon style={{ width: size, height: size }} strokeWidth={1.3} />
      <span className="text-[10px] font-semibold tracking-wide">
        {item.extension}
      </span>
    </div>
  );
};

export const MediaExplorer: React.FC<MediaExplorerProps> = ({
  catalog,
  isLoading,
  hasDevice,
  onRefreshCatalog,
  destinationDir,
  onExportSelected,
  isExporting,
  exportProgress,
  exportResult,
  onOpenFolder,
  onCancelExport,
  udid,
  thumbSize,
  onThumbSizeChange,
}) => {
  const t = useT(dict);
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [collection, setCollection] = useState<Collection | "">("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("newest");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)
  const [visibleLimit, setVisibleLimit] = useState(PAGE);
  const [anchorIndex, setAnchorIndex] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const requestedThumbs = useRef<Set<string>>(new Set());
  // Paths already on the Mac (same name + size), shown dimmed with a green check
  const [savedPaths, setSavedPaths] = useState<Set<string>>(new Set());
  const [deleteOpen, setDeleteOpen] = useState(false);
  // set when the delete was asked from the preview: only that file, not the selection
  const [previewDelete, setPreviewDelete] = useState<string | null>(null);
  const [deleteMessage, setDeleteMessage] = useState<string | null>(null);
  // bumped after files go to the Trash so the saved marks are re-checked
  const [savedVersion, setSavedVersion] = useState(0);

  const counts = useMemo(() => {
    const c = {
      video: 0,
      photo: 0,
      other: 0,
      all: 0,
      videoBytes: 0,
      photoBytes: 0,
    };
    catalog?.items.forEach((i) => {
      if (i.kind === "video") {
        c.video++;
        c.videoBytes += i.size_bytes;
      } else if (i.kind === "photo") {
        c.photo++;
        c.photoBytes += i.size_bytes;
      } else if (i.kind !== "sidecar") c.other++;
      if (i.kind !== "sidecar") c.all++;
    });
    return c;
  }, [catalog]);

  // how many visible files each Photos collection has (empty ones are not offered)
  const collectionCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const item of catalog?.items ?? []) {
      for (const tag of catalog?.tags?.[item.path] ?? []) c[tag] = (c[tag] ?? 0) + 1;
    }
    return c;
  }, [catalog]);

  const filteredItems = useMemo(() => {
    if (!catalog?.items) return [];
    const query = searchQuery.trim().toLowerCase();
    const list = catalog.items.filter((item) => {
      if (activeTab === "video" && item.kind !== "video") return false;
      if (activeTab === "photo" && item.kind !== "photo") return false;
      if (
        activeTab === "other" &&
        (item.kind === "video" || item.kind === "photo")
      )
        return false;
      // AAE edit files are never shown; they are saved together with their photo
      if (item.kind === "sidecar") return false;
      if (collection && !catalog.tags?.[item.path]?.includes(collection)) return false;
      if (!query) return true;
      return (
        item.name.toLowerCase().includes(query) ||
        item.album.toLowerCase().includes(query) ||
        item.extension.toLowerCase().includes(query)
      );
    });
    return list.sort(sorters[sortBy]);
  }, [catalog, activeTab, collection, searchQuery, sortBy]);

  // Reset paging when the filter changes or a catalog first arrives; a background
  // refresh of the same phone keeps the scroll position
  const hasCatalog = !!catalog;
  useEffect(() => {
    setVisibleLimit(PAGE);
    setAnchorIndex(null);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [activeTab, collection, searchQuery, sortBy, hasCatalog]);

  // Infinite scroll
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || visibleLimit >= filteredItems.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting)
          setVisibleLimit((prev) =>
            Math.min(prev + PAGE, filteredItems.length),
          );
      },
      { root: scrollRef.current, rootMargin: "800px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [filteredItems.length, visibleLimit, viewMode]);

  // Lazy-load thumbnails for visible photos/videos only (AAE & files have none)
  useEffect(() => {
    if (!udid) return;
    const missing = filteredItems
      .slice(0, visibleLimit)
      .filter(hasThumbnail)
      .filter((i) => {
        const key = `${i.album}_${i.name}`
        return !thumbnails[key] && !requestedThumbs.current.has(key)
      })
      .slice(0, 60);
    if (missing.length === 0) return;
    missing.forEach((i) => requestedThumbs.current.add(`${i.album}_${i.name}`));
    invoke<Record<string, string>>("fetch_media_thumbnails_batch", {
      udid,
      items: missing.map((i) => [i.album, i.name]),
    })
      .then((res) => {
        if (res && Object.keys(res).length > 0)
          setThumbnails((prev) => ({ ...prev, ...res }));
      })
      .catch((e) => console.debug("Thumbnails fetch error:", e));
  }, [filteredItems, udid, visibleLimit, thumbnails]);

  // A refreshed catalog may retry thumbnails that failed before
  useEffect(() => {
    requestedThumbs.current.clear()
  }, [catalog])

  // Check which files are already saved. Gallery saves flat, the Transfer page keeps
  // album folders, so a file counts as saved if it exists in either layout.
  // Re-runs when an export ends (isExporting flips back to false).
  useEffect(() => {
    if (!catalog?.items.length || !destinationDir || isExporting) return;
    let cancelled = false;
    const items = catalog.items.map((i) => [i.path, i.size_bytes]);
    const check = (keepAlbums: boolean) =>
      invoke<string[]>("filter_new_files", {
        destinationDir,
        items,
        keepAlbums,
      });
    Promise.all([check(false), check(true)])
      .then(([flatNew, albumNew]) => {
        if (cancelled) return;
        const missingFlat = new Set(flatNew);
        const missingAlbum = new Set(albumNew);
        setSavedPaths(
          new Set(
            catalog.items
              .filter((i) => !missingFlat.has(i.path) || !missingAlbum.has(i.path))
              .map((i) => i.path),
          ),
        );
      })
      .catch((e) => console.debug("Saved-files check error:", e));
    return () => {
      cancelled = true;
    };
  }, [catalog, destinationDir, isExporting, savedVersion]);

  const revealSaved = (path: string) => {
    invoke("reveal_saved_file", { destinationDir, devicePath: path }).catch(
      (e) => console.debug("Reveal error:", e),
    );
  };

  // New phone -> fresh thumbnails
  useEffect(() => {
    requestedThumbs.current.clear();
    setThumbnails({});
    setSelectedPaths(new Set());
  }, [udid]);

  const selectedTotalBytes = useMemo(() => {
    if (!catalog?.items) return 0;
    let total = 0;
    for (const item of catalog.items)
      if (selectedPaths.has(item.path)) total += item.size_bytes;
    return total;
  }, [catalog, selectedPaths]);

  // Clear the selection once an export finished successfully
  const wasExporting = useRef(false);
  useEffect(() => {
    if (wasExporting.current && !isExporting && exportResult)
      setSelectedPaths(new Set());
    wasExporting.current = isExporting;
  }, [isExporting, exportResult]);

  const handleItemClick = useCallback(
    (index: number, e: React.MouseEvent) => {
      const item = filteredItems[index];
      if (!item) return;
      setSelectedPaths((prev) => {
        const next = new Set(prev);
        if (e.shiftKey && anchorIndex !== null) {
          const [from, to] =
            anchorIndex < index ? [anchorIndex, index] : [index, anchorIndex];
          for (let i = from; i <= to; i++) next.add(filteredItems[i].path);
        } else if (next.has(item.path)) {
          next.delete(item.path);
        } else {
          next.add(item.path);
        }
        return next;
      });
      setAnchorIndex(index);
    },
    [filteredItems, anchorIndex],
  );

  const toggleOne = useCallback((path: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  }, []);

  const selectAllFiltered = () =>
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      filteredItems.forEach((i) => next.add(i.path));
      return next;
    });

  // AAE edit files are added by the app when the setting is on
  const handleStartExport = () => {
    if (selectedPaths.size === 0 || isExporting) return;
    onExportSelected(Array.from(selectedPaths));
  };

  const deleteTargets = previewDelete ? [previewDelete] : Array.from(selectedPaths);

  // the previewed file was deleted and the list got shorter: stay on a real item
  useEffect(() => {
    if (previewIndex === null || previewIndex < filteredItems.length) return;
    setPreviewIndex(filteredItems.length ? filteredItems.length - 1 : null);
  }, [filteredItems.length, previewIndex]);

  // Keyboard: ⌘A select all, Esc clear, Space preview, ⌫ delete, ⌘F search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (previewIndex !== null) return;
      const typing =
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLSelectElement;
      if (e.metaKey && e.key === "f") {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (typing) {
        if (e.key === "Escape") (document.activeElement as HTMLElement).blur();
        return;
      }
      if (e.metaKey && e.key === "a") {
        e.preventDefault();
        selectAllFiltered();
      } else if ((e.key === "Backspace" || e.key === "Delete") && selectedPaths.size > 0 && !deleteOpen) {
        e.preventDefault();
        setDeleteOpen(true);
      } else if (e.key === "Escape") {
        setSelectedPaths(new Set());
      } else if (e.key === " " && filteredItems.length > 0) {
        e.preventDefault();
        setPreviewIndex(anchorIndex ?? 0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const visibleItems = filteredItems.slice(0, visibleLimit);
  const tabs: { id: FilterTab; label: string; count: number }[] = [
    { id: "all", label: t("all"), count: counts.all },
    { id: "video", label: t("videos"), count: counts.video },
    { id: "photo", label: t("photos"), count: counts.photo },
    // only when the phone really has non-media files (e.g. old voice memos)
    ...(counts.other > 0
      ? [{ id: "other" as FilterTab, label: t("other"), count: counts.other }]
      : []),
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <PageHeader
        title={t("gallery")}
        subtitle={
          catalog
            ? `${t("count", { n: counts.all })} · ${formatBytes(catalog.total_bytes)}`
            : undefined
        }
      >
        <div className="relative" data-no-drag>
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--ws-label-3)]" />
          <input
            ref={searchRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("search")}
            className="ws-field w-48 pl-7 pr-2"
          />
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          className="ws-field"
          title={t("sort")}
        >
          <option value="newest">{t("newest")}</option>
          <option value="oldest">{t("oldest")}</option>
          <option value="size-desc">{t("sizeDesc")}</option>
          <option value="name">{t("byName")}</option>
        </select>
        <div className="flex">
          <button
            className="ws-icon-btn"
            aria-pressed={viewMode === "grid"}
            onClick={() => setViewMode("grid")}
            title={t("grid")}
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            className="ws-icon-btn"
            aria-pressed={viewMode === "list"}
            onClick={() => setViewMode("list")}
            title={t("list")}
          >
            <List className="w-4 h-4" />
          </button>
        </div>
        <button
          className="ws-icon-btn"
          onClick={onOpenFolder}
          disabled={!destinationDir}
          title={
            destinationDir
              ? t("openFolderAt", { path: destinationDir })
              : t("openFolder")
          }
        >
          <FolderOpen className="w-4 h-4" />
        </button>
        <button
          className="ws-icon-btn"
          onClick={onRefreshCatalog}
          disabled={isLoading || !hasDevice}
          title={t("refresh")}
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
        </button>
      </PageHeader>

      {/* filter + selection bar */}
      <div className="h-11 shrink-0 flex items-center justify-between gap-4 px-5 border-b border-[var(--ws-separator)]">
        <div className="ws-segmented">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              aria-pressed={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
              <span className="tabular-nums opacity-60">{tab.count}</span>
            </button>
          ))}
        </div>
        {Object.keys(collectionCounts).length > 0 && (
          <select
            className="ws-field text-[12px] max-w-[200px] mr-auto"
            value={collection}
            onChange={(e) => setCollection(e.target.value as Collection | "")}
          >
            <option value="">{t("collection")}</option>
            {(
              [
                ["mediaTypes", MEDIA_TYPES],
                ["utilities", UTILITIES],
              ] as const
            ).map(([group, ids]) => (
              <optgroup key={group} label={t(group)}>
                {ids
                  .filter((id) => collectionCounts[id] || id === collection)
                  .map((id) => (
                    <option key={id} value={id}>
                      {t(`c_${id}`)} · {collectionCounts[id] ?? 0}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        )}

        <div className="flex items-center gap-3 min-w-0">
          {isExporting ? (
            <>
              <div className="w-28 ws-progress">
                <div style={{ width: `${Math.max(exportProgress, 2)}%` }} />
              </div>
              <span className="text-[12px] tabular-nums text-[var(--ws-label-2)]">
                {exportProgress}%
              </span>
              {onCancelExport && (
                <button className="ws-btn" onClick={onCancelExport}>
                  {t("stop")}
                </button>
              )}
            </>
          ) : selectedPaths.size > 0 ? (
            <>
              <span className="text-[12px] tabular-nums text-[var(--ws-label-2)] whitespace-nowrap">
                <span className="text-white font-medium">
                  {t("count", { n: selectedPaths.size })}
                </span>{" "}
                · {formatBytes(selectedTotalBytes)}
              </span>
              <button
                className="ws-btn"
                onClick={() => setSelectedPaths(new Set())}
                title="Esc"
              >
                {t("cancel")}
              </button>
              <button
                className="ws-btn ws-btn-danger"
                onClick={() => setDeleteOpen(true)}
                title="⌫"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t("deleteBtn")}
              </button>
              <button
                className="ws-btn ws-btn-primary"
                onClick={handleStartExport}
                title={
                  destinationDir ? t("saveTo", { path: destinationDir }) : undefined
                }
              >
                {t("saveToMac")}
              </button>
            </>
          ) : (
            <>
              {deleteMessage && (
                <span className="text-[12px] text-[var(--ws-label-2)] truncate max-w-72">
                  {deleteMessage}
                </span>
              )}
              {exportResult && !deleteMessage && (
                <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--ws-green)]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {exportResult.copied > 0
                    ? t("savedCount", { n: exportResult.copied })
                    : t("allSaved")}
                  <button className="ws-link" onClick={onOpenFolder}>
                    {t("reveal")}
                  </button>
                </span>
              )}
              {viewMode === "grid" && (
                <input
                  type="range"
                  min={110}
                  max={300}
                  step={2}
                  value={thumbSize}
                  onChange={(e) => onThumbSizeChange(Number(e.target.value))}
                  className="ws-slider w-24"
                  title={t("thumbSize")}
                />
              )}
              <button
                className="ws-btn"
                onClick={selectAllFiltered}
                disabled={filteredItems.length === 0}
                title="⌘A"
              >
                {t("selectAll")}
              </button>
            </>
          )}
        </div>
      </div>

      {/* content */}
      {!hasDevice ? (
        <EmptyState
          icon={Smartphone}
          title={t("noDevice")}
          text={t("noDeviceText")}
        />
      ) : isLoading && !catalog ? (
        <EmptyState
          icon={RefreshCw}
          spin
          title={t("reading")}
          text={t("readingText")}
        />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={Search}
          title={t("nothing")}
          text={t("nothingText")}
        />
      ) : viewMode === "grid" ? (
        <div
          ref={scrollRef}
          className="flex-1 min-h-0 overflow-y-auto px-5 pt-4 pb-6"
        >
          <div
            role="grid"
            aria-multiselectable
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(auto-fill, minmax(${thumbSize}px, 1fr))`,
              gap: "14px 10px",
            }}
          >
            {visibleItems.map((item, index) => {
              const isSelected = selectedPaths.has(item.path);
              const isSaved = savedPaths.has(item.path);
              const thumbUrl = thumbnails[`${item.album}_${item.name}`];
              return (
                <div
                  key={item.path}
                  role="gridcell"
                  aria-selected={isSelected}
                  onClick={(e) => handleItemClick(index, e)}
                  onDoubleClick={() => setPreviewIndex(index)}
                  className="group min-w-0"
                >
                  <div className="relative aspect-square rounded-[7px] overflow-hidden bg-white/[0.045] flex items-center justify-center">
                    <div
                      className={`w-full h-full flex items-center justify-center transition-[filter,opacity] ${
                        isSaved && !isSelected ? "grayscale opacity-45" : ""
                      }`}
                    >
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt=""
                        draggable={false}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    ) : hasThumbnail(item) ? (
                      <div className="w-full h-full bg-white/[0.03]" />
                    ) : (
                      <FileGlyph item={item} />
                    )}
                    </div>

                    {isSaved && (
                      <button
                        title={t("savedReveal")}
                        onClick={(e) => {
                          e.stopPropagation();
                          revealSaved(item.path);
                        }}
                        onDoubleClick={(e) => e.stopPropagation()}
                        className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[var(--ws-green)] text-white flex items-center justify-center shadow hover:scale-110 transition-transform"
                      >
                        <Check className="w-3 h-3" strokeWidth={3.5} />
                      </button>
                    )}

                    {item.kind === "video" && (
                      <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/60 to-transparent flex items-end justify-between px-1.5 pb-1 text-[11px] font-medium text-white tabular-nums pointer-events-none">
                        <Play className="w-3 h-3 fill-current" />
                        <span>{formatBytes(item.size_bytes)}</span>
                      </div>
                    )}

                    {isSelected && (
                      <div className="absolute inset-0 rounded-[7px] ring-[3px] ring-inset ring-[var(--ws-accent)] bg-black/10 pointer-events-none" />
                    )}

                    <span
                      className={`absolute top-1.5 left-1.5 w-5 h-5 rounded-full flex items-center justify-center transition-opacity ${
                        isSelected
                          ? "bg-[var(--ws-accent)] text-white opacity-100 shadow"
                          : "border-[1.5px] border-white/80 bg-black/20 opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      {isSelected && (
                        <Check className="w-3 h-3" strokeWidth={3.5} />
                      )}
                    </span>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setPreviewIndex(index);
                      }}
                      title={t("view")}
                      className={`absolute top-1.5 ${isSaved ? "right-8" : "right-1.5"} w-6 h-6 rounded-md bg-black/45 text-white/90 flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-black/70 transition-opacity`}
                    >
                      <Expand className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="mt-1.5 px-0.5">
                    <div
                      className={`text-[12px] truncate ${isSelected ? "text-[var(--ws-accent)]" : "text-[var(--ws-label)]"}`}
                    >
                      {item.name}
                    </div>
                    <div className="text-[11px] text-[var(--ws-label-3)] truncate tabular-nums">
                      {isSaved && (
                        <span className="text-[var(--ws-green)]">{t("saved")} · </span>
                      )}
                      {formatBytes(item.size_bytes)} ·{" "}
                      {formatShortDate(item.date)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div ref={sentinelRef} className="h-px" />
        </div>
      ) : (
        <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto">
          <table className="w-full text-left text-[12px] border-collapse">
            <thead className="sticky top-0 z-10 bg-[var(--ws-canvas)] text-[var(--ws-label-2)]">
              <tr className="border-b border-[var(--ws-separator)]">
                <th className="w-9 py-1.5 pl-5" />
                <th className="py-1.5 font-medium">{t("colName")}</th>
                <th className="py-1.5 font-medium w-24">{t("colSize")}</th>
                <th className="py-1.5 font-medium w-28">{t("colAlbum")}</th>
                <th className="py-1.5 font-medium w-44 pr-5">{t("colDate")}</th>
              </tr>
            </thead>
            <tbody>
              {visibleItems.map((item, index) => {
                const isSelected = selectedPaths.has(item.path);
                const isSaved = savedPaths.has(item.path);
                return (
                  <tr
                    key={item.path}
                    onClick={(e) => handleItemClick(index, e)}
                    onDoubleClick={() => setPreviewIndex(index)}
                    className={`h-7 ${
                      isSelected
                        ? "bg-[var(--ws-accent)]/25"
                        : index % 2
                          ? "bg-white/[0.02]"
                          : ""
                    } hover:bg-white/[0.05]`}
                  >
                    <td className="pl-5">
                      <span className="ws-checkbox" data-checked={isSelected}>
                        {isSelected && (
                          <Check className="w-2.5 h-2.5" strokeWidth={3.5} />
                        )}
                      </span>
                    </td>
                    <td
                      className={`truncate max-w-0 ${isSaved && !isSelected ? "text-[var(--ws-label-3)]" : "text-[var(--ws-label)]"}`}
                    >
                      <span className="inline-flex items-center gap-2">
                        {item.kind === "video" ? (
                          <Play className="w-3.5 h-3.5 text-[var(--ws-label-2)]" />
                        ) : item.kind === "photo" ? (
                          <ImageIcon className="w-3.5 h-3.5 text-[var(--ws-label-2)]" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 text-[var(--ws-label-3)]" />
                        )}
                        {item.name}
                        {isSaved && (
                          <button
                            title={t("savedReveal")}
                            onClick={(e) => {
                              e.stopPropagation();
                              revealSaved(item.path);
                            }}
                            onDoubleClick={(e) => e.stopPropagation()}
                            className="inline-flex"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--ws-green)]" />
                          </button>
                        )}
                      </span>
                    </td>
                    <td className="tabular-nums text-[var(--ws-label-2)]">
                      {formatBytes(item.size_bytes)}
                    </td>
                    <td className="text-[var(--ws-label-2)]">{item.album}</td>
                    <td className="tabular-nums text-[var(--ws-label-2)] pr-5">
                      {item.date}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div ref={sentinelRef} className="h-px" />
        </div>
      )}

      {previewIndex !== null && udid && (
        <QuickLook
          items={filteredItems}
          index={previewIndex}
          udid={udid}
          thumbnails={thumbnails}
          isSelected={(p) => selectedPaths.has(p)}
          onToggleSelect={toggleOne}
          onNavigate={(i) => {
            setPreviewIndex(i);
            setAnchorIndex(i);
            if (i >= visibleLimit - 5)
              setVisibleLimit((v) => Math.min(v + PAGE, filteredItems.length));
          }}
          onClose={() => setPreviewIndex(null)}
          onDelete={(path) => {
            setPreviewDelete(path);
            setDeleteOpen(true);
          }}
          paused={deleteOpen}
        />
      )}

      {deleteOpen && (
        <DeleteDialog
          paths={deleteTargets}
          sizes={Object.fromEntries(
            (catalog?.items ?? [])
              .filter((i) => deleteTargets.includes(i.path))
              .map((i) => [i.path, i.size_bytes]),
          )}
          savedPaths={savedPaths}
          udid={udid}
          destinationDir={destinationDir}
          onClose={() => {
            setDeleteOpen(false);
            setPreviewDelete(null);
            // cancelled or failed: the phone may still have deleted some files
            onRefreshCatalog();
          }}
          onDone={(r: DeleteOutcome) => {
            setDeleteOpen(false);
            setPreviewDelete(null);
            setSelectedPaths(new Set());
            setDeleteMessage(r.message);
            if (r.trashed.length) setSavedVersion((v) => v + 1);
            // the phone changed: read the catalog again
            if (r.phoneDeleted.length) onRefreshCatalog();
          }}
        />
      )}
    </div>
  );
};

const EmptyState: React.FC<{
  icon: React.ElementType;
  title: string;
  text: string;
  spin?: boolean;
}> = ({ icon: Icon, title, text, spin }) => (
  <div className="flex-1 flex flex-col items-center justify-center text-center gap-1 pb-16">
    <Icon
      className={`w-8 h-8 text-[var(--ws-label-3)] mb-2 ${spin ? "animate-spin" : ""}`}
      strokeWidth={1.4}
    />
    <p className="text-[13px] font-medium text-white">{title}</p>
    <p className="text-[12px] text-[var(--ws-label-2)]">{text}</p>
  </div>
);
