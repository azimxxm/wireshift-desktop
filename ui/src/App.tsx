import { useEffect, useState, useRef, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Sidebar, TabId } from "./components/Sidebar";
import {
  TransferView,
  ExportScope,
  DiskSpace,
  PendingBytes,
  DISK_RESERVE_BYTES,
} from "./components/TransferView";
import { MediaExplorer } from "./components/MediaExplorer";
import { AppFilesView } from "./components/AppFilesBrowser";
import { CableSpeedView } from "./components/CableSpeedView";
import { DiagnosticsView } from "./components/DiagnosticsView";
import { SettingsView } from "./components/SettingsView";
import { AboutModal } from "./components/AboutModal";
import { applyAppIcon, appIconSrc } from "./appIcons";
import { ImportView, ImportBusyState } from "./components/ImportView";
import { WifiView } from "./components/wifi/WifiView";
import { MacLinkView } from "./components/maclink/MacLinkView";
import { IncomingRequestSheet } from "./components/maclink/IncomingRequestSheet";
import {
  formatSpeed,
  isRecvLive,
  isSendLive,
  useMacLink,
} from "./components/maclink/useMacLink";
import {
  ConnectedDevice,
  SystemStatus,
  ExportProgress,
  MediaCatalogSummary,
  MediaItem,
  CompanionStatus,
} from "./types";
import { useSettings } from "./hooks/useSettings";
import { useExclusions } from "./hooks/useExclusions";
import { CleanupView } from "./components/cleanup/CleanupView";
import { CompanionSetup } from "./components/CompanionSetup";
import { formatBytes, sidecarKey } from "./utils/format";
import { defineDict, useT } from "./i18n";

/** shortest gap between two automatic catalog reads (each one lists DCIM over USB) */
const CATALOG_AUTO_REFRESH_MS = 10_000;
const COMPANION_POLL_MS = 5_000;
/** the reinstall sheet shows this many days before the free signing ends */
const COMPANION_WARN_DAYS = 2;

const sameCatalog = (a: MediaCatalogSummary, b: MediaCatalogSummary) =>
  a.items.length === b.items.length &&
  a.total_bytes === b.total_bytes &&
  (a.trashed?.length ?? 0) === (b.trashed?.length ?? 0) &&
  JSON.stringify(a.tags ?? {}) === JSON.stringify(b.tags ?? {}) &&
  a.items.every((item, i) => item.path === b.items[i].path);

const dict = defineDict({
  uz: {
    etaMin: "{m} daq {s} s",
    etaSec: "{s} s",
    pickFolder: "Fayllarni saqlash papkasini tanlang",
    exportError: "Eksport jarayonida xatolik yuz berdi: ",
    noSpace:
      "Mac diskida joy yetmaydi. Yana {need} bo'shating yoki boshqa diskni tanlang",
    copying: "Ko'chirilmoqda",
    toPeer: "{name}'ga",
    fromPeer: "{name}'dan",
  },
  en: {
    etaMin: "{m} min {s} s",
    etaSec: "{s} s",
    pickFolder: "Choose a folder to save files",
    exportError: "An error occurred during export: ",
    noSpace:
      "Not enough space on the Mac disk. Free {need} more or pick another disk",
    copying: "Copying",
    toPeer: "To {name}",
    fromPeer: "From {name}",
  },
  ru: {
    etaMin: "{m} мин {s} с",
    etaSec: "{s} с",
    pickFolder: "Выберите папку для сохранения файлов",
    exportError: "Ошибка при экспорте: ",
    noSpace:
      "На диске Mac не хватает места. Освободите ещё {need} или выберите другой диск",
    copying: "Копирование",
    toPeer: "Для {name}",
    fromPeer: "От {name}",
  },
});

export interface ExportResult {
  copied: number;
  skipped: number;
}

export function App() {
  const t = useT(dict);
  const formatEta = (secs: number) =>
    secs > 60
      ? t("etaMin", { m: Math.floor(secs / 60), s: secs % 60 })
      : t("etaSec", { s: secs });
  const [currentTab, setCurrentTab] = useState<TabId>("transfer");
  const [devices, setDevices] = useState<ConnectedDevice[]>([]);
  const [sourceUdid, setSourceUdid] = useState<string>("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [systemStatus, setSystemStatus] = useState<SystemStatus | null>(null);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const { settings, update: updateSetting } = useSettings();

  // Dock icon follows the logo picked in Settings (re-applied on every launch)
  useEffect(() => {
    applyAppIcon(settings.appIcon).catch((e) => console.warn("app icon", e));
  }, [settings.appIcon]);
  const exportPath = settings.exportPath;
  const setExportPath = (p: string) => updateSetting("exportPath", p);

  // Media catalog (everything in DCIM)
  const [catalog, setCatalog] = useState<MediaCatalogSummary | null>(null);
  const [isCatalogLoading, setIsCatalogLoading] = useState(false);
  const lastCatalogLoad = useRef(0);

  // Export progress
  const [isExporting, setIsExporting] = useState(false);
  const isExportingRef = useRef(false);
  isExportingRef.current = isExporting;
  const [progress, setProgress] = useState(0);
  const [speedText, setSpeedText] = useState("");
  const [etaText, setEtaText] = useState("");
  const [copiedCount, setCopiedCount] = useState(0);
  const [copiedBytes, setCopiedBytes] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const [disk, setDisk] = useState<DiskSpace | null>(null);
  const [pendingBytes, setPendingBytes] = useState<PendingBytes | null>(null);

  // Mac -> iPhone import (state lives in ImportView, this mirrors it for the sidebar)
  const [importBusy, setImportBusy] = useState<ImportBusyState>({
    active: false,
    progress: 0,
    label: "",
  });
  const isImportingRef = useRef(false);
  isImportingRef.current = importBusy.active;

  // Mac <-> Mac runs app-wide: the accept dialog shows on any page
  const mac = useMacLink();

  const refreshDevices = async () => {
    setIsRefreshing(true);
    try {
      if (sourceUdid) await invoke("refresh_device", { udid: sourceUdid });
      const list = await invoke<ConnectedDevice[]>("get_connected_devices");
      setDevices(list);
      if (list.length >= 1 && !list.some((d) => d.udid === sourceUdid))
        setSourceUdid(list[0].udid);
    } catch (err) {
      console.error("Failed to fetch devices:", err);
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    invoke<SystemStatus>("check_system_status")
      .then(setSystemStatus)
      .catch(console.error);
    if (!exportPath) {
      invoke<string>("get_default_export_dir")
        .then((dir) => dir && setExportPath(dir))
        .catch(console.error);
    }
    refreshDevices();

    // Poll every 3 s; keep the same array reference when nothing changed (no re-render)
    const interval = setInterval(async () => {
      // avoid USB contention while copying
      if (isExportingRef.current || isImportingRef.current) return;
      try {
        const list = await invoke<ConnectedDevice[]>("get_connected_devices");
        setDevices((prev) => {
          const same =
            prev.length === list.length &&
            prev.every((d, i) => {
              const n = list[i];
              return (
                d.udid === n.udid &&
                d.is_trusted === n.is_trusted &&
                d.battery?.charge_percent === n.battery?.charge_percent &&
                d.battery?.is_charging === n.battery?.is_charging &&
                d.storage?.available_bytes === n.storage?.available_bytes
              );
            });
          return same ? prev : list;
        });
      } catch (e) {
        console.debug("Polling check:", e);
      }
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  const sourceDevice =
    devices.find((d) => d.udid === sourceUdid) || devices[0] || null;
  const exclusions = useExclusions(sourceDevice?.udid);

  useEffect(() => {
    if (!sourceUdid && devices.length > 0) setSourceUdid(devices[0].udid);
  }, [devices, sourceUdid]);

  const loadMediaCatalog = async (udid?: string) => {
    const id = udid || sourceDevice?.udid;
    if (!id) return;
    setIsCatalogLoading(true);
    lastCatalogLoad.current = Date.now();
    try {
      const next = await invoke<MediaCatalogSummary>("fetch_media_catalog", {
        udid: id,
      });
      // same files as before: keep the old object so the gallery doesn't re-render
      setCatalog((prev) => (prev && sameCatalog(prev, next) ? prev : next));
    } catch (err) {
      console.error("Failed to load media catalog:", err);
    } finally {
      setIsCatalogLoading(false);
    }
  };

  // Export and gallery pages both need the catalog
  useEffect(() => {
    if (
      (currentTab === "media" ||
        currentTab === "transfer" ||
        currentTab === "cable") &&
      !catalog &&
      !isCatalogLoading &&
      sourceDevice?.is_trusted
    ) {
      loadMediaCatalog(sourceDevice.udid);
    }
  }, [currentTab, sourceDevice?.udid, sourceDevice?.is_trusted]);

  // The phone's library changes while it is plugged in (new shots, deletes), so reread the
  // catalog when its free space changes or the window comes back to the front
  const freeBytes = sourceDevice?.storage?.available_bytes;
  const autoRefreshCatalog = () => {
    const onCatalogPage = currentTab === "media" || currentTab === "transfer";
    if (!onCatalogPage || !catalog || isCatalogLoading) return;
    if (isExportingRef.current || isImportingRef.current) return;
    if (Date.now() - lastCatalogLoad.current < CATALOG_AUTO_REFRESH_MS) return;
    loadMediaCatalog();
  };
  const autoRefreshRef = useRef(autoRefreshCatalog);
  autoRefreshRef.current = autoRefreshCatalog;
  useEffect(() => {
    autoRefreshRef.current();
  }, [freeBytes, currentTab]);
  useEffect(() => {
    const onFocus = () => autoRefreshRef.current();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  // WireShift iPhone app: asked every few seconds so the phone shows "connected"
  // and the sidebar shows when its free signing runs out
  const [companion, setCompanion] = useState<CompanionStatus | null>(null);
  // null = not known yet; false shows the install sheet once per session
  const [companionInstalled, setCompanionInstalled] = useState<boolean | null>(null);
  const [setup, setSetup] = useState<"install" | "reinstall" | null>(null);
  const companionUdid = sourceDevice?.is_trusted ? sourceDevice.udid : undefined;
  const checkInstalled = useCallback(() => {
    if (!companionUdid) return;
    invoke<boolean>("companion_installed", { udid: companionUdid })
      .then(setCompanionInstalled)
      .catch(() => setCompanionInstalled(null));
  }, [companionUdid]);
  useEffect(() => {
    setCompanionInstalled(null);
    checkInstalled();
  }, [checkInstalled]);
  // offer the install (or a reinstall when the free signing is about to run out) once per session
  useEffect(() => {
    if (!companionUdid || setup) return;
    const key = `ws.companionAsked.${companionUdid}`;
    if (sessionStorage.getItem(key)) return;
    const daysLeft = companion?.expires != null ? (companion.expires - Date.now() / 1000) / 86_400 : null;
    const want =
      companionInstalled === false ? "install" : daysLeft !== null && daysLeft <= COMPANION_WARN_DAYS ? "reinstall" : null;
    if (!want) return;
    sessionStorage.setItem(key, "1");
    setSetup(want);
  }, [companionUdid, companionInstalled, companion, setup]);
  useEffect(() => {
    setCompanion(null);
    if (!companionUdid) return;
    const ask = () => {
      if (isExportingRef.current || isImportingRef.current) return;
      invoke<CompanionStatus | null>("companion_status", { udid: companionUdid })
        .then(setCompanion)
        .catch(() => setCompanion(null));
    };
    ask();
    const timer = setInterval(ask, COMPANION_POLL_MS);
    return () => clearInterval(timer);
  }, [companionUdid]);

  // A different (or no) phone -> forget the old catalog
  useEffect(() => {
    setCatalog(null);
    setExportResult(null);
  }, [sourceDevice?.udid]);

  // ⌘1-8 pages (sidebar order), ⌘, settings, ⌘R rescan
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey || e.altKey || e.ctrlKey) return;
      const tabs: Record<string, TabId> = {
        "1": "transfer",
        "2": "import",
        "3": "wifi",
        "4": "mac",
        "5": "media",
        "6": "files",
        "7": "cable",
        "8": "cleanup",
        "9": "diagnostics",
        ",": "settings",
      };
      if (tabs[e.key]) {
        e.preventDefault();
        setCurrentTab(tabs[e.key]);
      } else if (e.key === "r" && !e.shiftKey) {
        e.preventDefault();
        if (currentTab === "media" || currentTab === "transfer")
          loadMediaCatalog();
        if (currentTab !== "media") refreshDevices();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const handlePickExportFolder = async () => {
    try {
      const selected = await openDialog({
        directory: true,
        multiple: false,
        defaultPath: exportPath || undefined,
        title: t("pickFolder"),
      });
      if (selected && typeof selected === "string") setExportPath(selected);
    } catch (err) {
      console.error("Folder picker error:", err);
    }
  };

  const handleOpenExportFolder = useCallback(async () => {
    try {
      await invoke("open_folder_in_finder", { path: exportPath });
    } catch (err) {
      console.error("Open folder error:", err);
    }
  }, [exportPath]);

  /** Photos' .AAE edit files travel with their photo when the setting is on */
  const withSidecars = (items: MediaItem[]): MediaItem[] => {
    if (!settings.includeSidecars || !catalog) return items;
    const byKey = new Map<string, MediaItem>();
    catalog.items.forEach(
      (i) => i.kind === "sidecar" && byKey.set(sidecarKey(i.album, i.name), i),
    );
    const out = [...items];
    const seen = new Set(items.map((i) => i.path));
    items.forEach((i) => {
      if (i.kind !== "photo") return;
      const aae = byKey.get(sidecarKey(i.album, i.name));
      if (aae && !seen.has(aae.path)) {
        out.push(aae);
        seen.add(aae.path);
      }
    });
    return out;
  };

  /** One export path for everything: optional skip of already-saved files, then copy with live progress. */
  // Mac free space + what a bulk export would really add (new, not excluded files)
  useEffect(() => {
    if (isExporting) return;
    let cancelled = false;
    const dir = exportPath || "~/Pictures/WireShift_Exports";
    invoke<DiskSpace>("disk_space", { path: dir })
      .then((d) => !cancelled && setDisk(d))
      .catch((e) => console.debug("disk space", e));
    if (!catalog) {
      setPendingBytes(null);
      return;
    }
    const media = catalog.items.filter(
      (i) => i.kind !== "sidecar" && !exclusions.excluded.has(i.path),
    );
    const sum = (items: MediaItem[]) => {
      const out = { all: 0, video: 0, photo: 0 };
      for (const i of items) {
        out.all += i.size_bytes;
        if (i.kind === "video" || i.kind === "photo")
          out[i.kind] += i.size_bytes;
      }
      return out;
    };
    if (!settings.skipExisting) {
      setPendingBytes(sum(media));
      return;
    }
    invoke<string[]>("filter_new_files", {
      destinationDir: dir,
      items: media.map((i) => [i.path, i.size_bytes]),
      keepAlbums: true,
    })
      .then((fresh) => {
        if (cancelled) return;
        const set = new Set(fresh);
        setPendingBytes(sum(media.filter((i) => set.has(i.path))));
      })
      .catch((e) => console.debug("pending bytes", e));
    return () => {
      cancelled = true;
    };
  }, [
    catalog,
    exportPath,
    settings.skipExisting,
    exclusions.excluded,
    isExporting,
    exportResult,
  ]);

  const runExport = async (items: MediaItem[], keepAlbums: boolean) => {
    if (!sourceDevice || items.length === 0 || isExportingRef.current) return;
    let targetDir = exportPath;
    if (!targetDir) {
      targetDir = await invoke<string>("get_default_export_dir").catch(
        () => "~/Pictures/WireShift_Exports",
      );
      setExportPath(targetDir);
    }

    setIsExporting(true);
    setExportResult(null);
    setProgress(0);
    setSpeedText("");
    setEtaText("");
    setCopiedCount(0);
    setCopiedBytes(0);

    let progressTimer: ReturnType<typeof setInterval> | undefined;
    try {
      let todo = items;
      if (settings.skipExisting) {
        const fresh = new Set(
          await invoke<string[]>("filter_new_files", {
            destinationDir: targetDir,
            items: items.map((i) => [i.path, i.size_bytes]),
            keepAlbums,
          }),
        );
        todo = items.filter((i) => fresh.has(i.path));
      }
      const skipped = items.length - todo.length;
      if (todo.length === 0) {
        setExportResult({ copied: 0, skipped });
        return;
      }

      const totalBytes = todo.reduce((acc, i) => acc + i.size_bytes, 0) || 1;
      // a full disk mid-copy leaves half-written files: refuse up front
      const space = await invoke<DiskSpace>("disk_space", {
        path: targetDir,
      }).catch(() => null);
      if (space && space.free_bytes < totalBytes + DISK_RESERVE_BYTES) {
        alert(
          t("noSpace", {
            need: formatBytes(
              totalBytes + DISK_RESERVE_BYTES - space.free_bytes,
            ),
          }),
        );
        return;
      }
      setTotalCount(todo.length);

      // Files already in the folder must not count as progress
      const baseline = await invoke<ExportProgress>("get_export_progress", {
        destinationDir: targetDir,
      }).catch(() => ({
        copied_files: 0,
        copied_bytes: 0,
        current_album: "",
      }));
      const startTime = Date.now();
      progressTimer = setInterval(async () => {
        try {
          const prog = await invoke<ExportProgress>("get_export_progress", {
            destinationDir: targetDir,
          });
          const bytes = Math.max(prog.copied_bytes - baseline.copied_bytes, 0);
          setCopiedBytes(bytes);
          setCopiedCount(
            Math.min(
              Math.max(prog.copied_files - baseline.copied_files, 0),
              todo.length,
            ),
          );
          setProgress(Math.min(Math.round((bytes / totalBytes) * 100), 99));
          const mbPerSec =
            bytes /
            (1024 * 1024) /
            Math.max((Date.now() - startTime) / 1000, 0.5);
          if (mbPerSec > 0.5) {
            setSpeedText(`${mbPerSec.toFixed(1)} MB/s`);
            setEtaText(
              formatEta(
                Math.round(
                  Math.max(totalBytes - bytes, 0) / (mbPerSec * 1024 * 1024),
                ),
              ),
            );
          }
        } catch (e) {
          console.debug("Progress poll error:", e);
        }
      }, 500);

      await invoke("export_selected_media", {
        udid: sourceDevice.udid,
        destinationDir: targetDir,
        paths: todo.map((i) => i.path),
        keepAlbums,
        parallel: settings.parallelTransfers,
      });
      setProgress(100);
      setExportResult({ copied: todo.length, skipped });
      if (settings.openFinderAfterExport) handleOpenExportFolder();
    } catch (err) {
      console.error("Export error:", err);
      // cancel also lands here; only report real failures
      if (isExportingRef.current) alert(t("exportError") + err);
    } finally {
      if (progressTimer) clearInterval(progressTimer);
      setIsExporting(false);
    }
  };

  const handleCancelExport = async () => {
    setIsExporting(false);
    isExportingRef.current = false;
    setProgress(0);
    try {
      await invoke("cancel_export");
    } catch (e) {
      console.debug("Cancel export error:", e);
    }
  };

  const handleExportScope = (scope: ExportScope) => {
    if (!catalog) return;
    const picked = catalog.items.filter((i) =>
      scope === "video"
        ? i.kind === "video"
        : scope === "photo"
          ? i.kind === "photo"
          : i.kind !== "sidecar",
    );
    // files marked "don't copy" on the Clean Up page are skipped in bulk exports
    runExport(
      withSidecars(picked.filter((i) => !exclusions.excluded.has(i.path))),
      true,
    );
  };

  const handleExportSelectedMedia = async (paths: string[]) => {
    if (!catalog) return;
    const set = new Set(paths);
    await runExport(
      withSidecars(catalog.items.filter((i) => set.has(i.path))),
      false,
    );
  };

  // copy files back out of iPhone's "Recently Deleted" (Clean Up card)
  const handleSaveTrashed = async (paths: string[]) => {
    const set = new Set(paths);
    // any Clean Up category: normal files and Recently Deleted ones
    const items = [...(catalog?.items ?? []), ...(catalog?.trashed ?? [])].filter((i) => set.has(i.path));
    await runExport(items, false);
  };

  const progressLabel = `${t("copying")} · ${progress}%${speedText ? ` · ${speedText}` : ""}`;

  /** What the sidebar progress card shows: export, then iPhone import, then Mac <-> Mac */
  const sidebarJob = (() => {
    if (isExporting)
      return {
        progress,
        label: progressLabel,
        tab: "transfer" as TabId,
        cancel: handleCancelExport,
      };
    if (importBusy.active)
      return {
        progress: importBusy.progress,
        label: importBusy.label,
        tab: "import" as TabId,
        cancel: () => invoke("cancel_import").catch(console.debug),
      };
    const st = mac.status;
    const job = isSendLive(st) ? st?.send : isRecvLive(st) ? st?.receive : null;
    if (!job || !st) return null;
    const sending = job === st.send;
    const pct = job.total > 0 ? Math.floor((job.done / job.total) * 100) : 0;
    const speed = sending ? mac.speeds.send : mac.speeds.recv;
    const who =
      st.send && sending
        ? t("toPeer", { name: st.send.peer_name })
        : t("fromPeer", { name: st.receive?.from_name ?? "Mac" });
    return {
      progress: pct,
      label: `${who} · ${pct}%${speed > 0 ? ` · ${formatSpeed(speed)}` : ""}`,
      tab: "mac" as TabId,
      cancel: () =>
        invoke(sending ? "maclink_cancel_send" : "maclink_cancel_receive")
          .then(mac.refresh)
          .catch(console.debug),
    };
  })();

  return (
    <div className="flex h-screen text-white overflow-hidden">
      <Sidebar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        onOpenAbout={() => setIsAboutOpen(true)}
        onRefresh={refreshDevices}
        isRefreshing={isRefreshing}
        devices={devices}
        activeUdid={sourceDevice?.udid}
        onSelectDevice={setSourceUdid}
        isMigrating={!!sidebarJob}
        progress={sidebarJob?.progress ?? 0}
        progressLabel={sidebarJob?.label ?? ""}
        onCancel={() => sidebarJob?.cancel()}
        progressTab={sidebarJob?.tab ?? "transfer"}
        companion={companion}
        companionInstalled={companionInstalled}
        onCompanionClick={() => setSetup(companionInstalled && companion ? "reinstall" : "install")}
      />

      {setup && companionUdid && (
        <CompanionSetup
          udid={companionUdid}
          reinstall={setup === "reinstall"}
          onClose={() => setSetup(null)}
          onInstalled={checkInstalled}
        />
      )}

      <main className="ws-main flex-1 min-w-0 flex flex-col">
        {currentTab === "transfer" && (
          <TransferView
            device={sourceDevice}
            devices={devices}
            onSelectDevice={setSourceUdid}
            exportPath={exportPath}
            onPickExportPath={handlePickExportFolder}
            onOpenFolder={handleOpenExportFolder}
            catalog={catalog}
            isCatalogLoading={isCatalogLoading}
            skipExisting={settings.skipExisting}
            onSkipExistingChange={(v) => updateSetting("skipExisting", v)}
            onStart={handleExportScope}
            onCancel={handleCancelExport}
            isExporting={isExporting}
            exportResult={exportResult}
            progress={progress}
            speedText={speedText}
            etaText={etaText}
            copiedCount={copiedCount}
            totalCount={totalCount}
            copiedBytes={copiedBytes}
            onOpenGallery={() => setCurrentTab("media")}
            onOpenFiles={() => setCurrentTab("files")}
            excludedCount={exclusions.excluded.size}
            onClearExclusions={exclusions.clear}
            onOpenCleanup={() => setCurrentTab("cleanup")}
            onOpenCableSpeed={() => setCurrentTab("cable")}
            disk={disk}
            pendingBytes={pendingBytes}
          />
        )}

        {/* always mounted: an import keeps running while you look at other pages */}
        <div
          className={
            currentTab === "import" ? "flex-1 min-h-0 flex flex-col" : "hidden"
          }
        >
          <ImportView
            device={sourceDevice}
            devices={devices}
            onSelectDevice={setSourceUdid}
            isVisible={currentTab === "import"}
            preferredApp={settings.importApp}
            onPreferredAppChange={(v) => updateSetting("importApp", v)}
            onBusyChange={setImportBusy}
          />
        </div>

        {/* mounted only while visible: its Finder drop listener must not compete with ImportView */}
        {currentTab === "wifi" && <WifiView exportPath={exportPath} />}

        {/* mounted only while visible, for the same Finder-drop reason as WifiView */}
        {currentTab === "mac" && (
          <MacLinkView
            status={mac.status}
            speeds={mac.speeds}
            refresh={mac.refresh}
          />
        )}

        {currentTab === "media" && (
          <MediaExplorer
            catalog={catalog}
            isLoading={isCatalogLoading}
            hasDevice={!!sourceDevice}
            onRefreshCatalog={() => loadMediaCatalog()}
            destinationDir={exportPath}
            onExportSelected={handleExportSelectedMedia}
            isExporting={isExporting}
            exportProgress={progress}
            exportResult={exportResult}
            onOpenFolder={handleOpenExportFolder}
            onCancelExport={handleCancelExport}
            udid={sourceDevice?.udid}
            thumbSize={settings.thumbSize}
            onThumbSizeChange={(v) => updateSetting("thumbSize", v)}
          />
        )}

        {currentTab === "files" && (
          <AppFilesView
            udid={sourceDevice?.is_trusted ? sourceDevice.udid : undefined}
            destinationDir={exportPath}
          />
        )}

        {currentTab === "cleanup" && (
          <CleanupView
            udid={sourceDevice?.is_trusted ? sourceDevice.udid : undefined}
            deviceName={sourceDevice?.name}
            destinationDir={exportPath}
            exclusions={exclusions}
            similar={settings.similarThreshold}
            onSimilarChange={(v) => updateSetting("similarThreshold", v)}
            onSaveToMac={handleSaveTrashed}
          />
        )}

        {currentTab === "cable" && (
          <CableSpeedView device={sourceDevice} catalog={catalog} />
        )}

        {currentTab === "diagnostics" && (
          <DiagnosticsView
            device={sourceDevice}
            onRefresh={refreshDevices}
            isRefreshing={isRefreshing}
          />
        )}

        {currentTab === "settings" && (
          <SettingsView
            settings={settings}
            onUpdate={updateSetting}
            onPickExportPath={handlePickExportFolder}
            onOpenFolder={handleOpenExportFolder}
            status={systemStatus}
          />
        )}
      </main>

      <IncomingRequestSheet
        request={mac.status?.request ?? null}
        receiveDir={mac.status?.me.receive_dir ?? ""}
        onAnswered={(accepted) => {
          mac.refresh();
          if (accepted) setCurrentTab("mac");
        }}
      />

      <AboutModal
        iconSrc={appIconSrc(settings.appIcon)}
        isOpen={isAboutOpen}
        onClose={() => setIsAboutOpen(false)}
        status={systemStatus}
      />
    </div>
  );
}

export default App;
