import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  Smartphone,
  FilePlus2,
  FolderPlus,
  Folder,
  FileVideo,
  FileImage,
  File as FileIcon,
  X,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Upload,
  HelpCircle,
} from "lucide-react";
import {
  ConnectedDevice,
  SharedApp,
  LocalItem,
  ImportProgress,
  ImportResult,
  COMPANION_BUNDLE,
} from "../types";
import { PageHeader } from "./PageHeader";
import { ImportHelp } from "./ImportHelp";
import { formatBytes } from "../utils/format";
import { defineDict, useT } from "../i18n";

const dict = defineDict({
  uz: {
    pickFilesTitle: "iPhone'ga yuboriladigan fayllar", filterMedia: "Video va rasmlar",
    filterAll: "Hamma fayllar", pickFolderTitle: "Papkani tanlang",
    busyLabel: "iPhone'ga · {p}%",
    subtitle: "Ilova papkasiga yuborish", howItWorks: "Qanday ishlaydi?",
    recipient: "Qabul qiluvchi", noIphone: "iPhone ulanmagan", freeSpace: "{size} bo'sh",
    appOnPhone: "Telefondagi ilova",
    appHint: "Fayllar shu ilovaning papkasiga tushadi (Files → On My iPhone)",
    notInFiles: " (Files'da ko'rinmaydi)", reloadApps: "Ilovalarni qayta o'qish",
    connectHint: "Telefonni USB kabel bilan ulang va ekranida «Ishonish»ni bosing.",
    trustHint: "Telefonda «Ishonish»ni bosing.",
    noApps: "Telefonda fayl qabul qiladigan ilova topilmadi. VLC, LumaFusion yoki «Documents» kabi Files'da papkasi bor ilova kerak.",
    appHidden: "{app} papkasi Files ilovasida ko'rinmaydi — fayllarni faqat shu ilova ichida ochasiz. «Save to Photos» uchun Files'da ko'rinadigan ilovani tanlang.",
    files: "Fayllar", dropHere: "Video va rasmlarni shu yerga torting",
    dropHint: "yoki pastdagi tugmalar bilan tanlang — papka ichidagilar ham qo'shiladi",
    dirCount: "{n} ta · ", remove: "Olib tashlash", addFile: "Fayl qo'shish…",
    addFolder: "Papka qo'shish…", totalCount: "{n} ta · {size}", clear: "Tozalash",
    folderName: "Telefondagi papka nomi", sending: "Yuborilmoqda: {file}",
    preparing: "Tayyorlanmoqda…", progressCount: "{d} / {t} ta · {size}", stop: "To'xtatish",
    whatToDo: "Nima qilish kerak?", sent: "{n} ta fayl telefonga yuborildi.",
    photosSent: "{n} ta fayl to'g'ridan-to'g'ri Rasmlarga saqlandi.", photosFailed: "Saqlanmadi: {n} ta",
    photosHint: "WireShift ilovasi orqali fayllar to'g'ridan-to'g'ri Rasmlarga tushadi. Ish tugaguncha ilova iPhone ekranida ochiq tursin.",
    noDelete: "Telefonda hech narsa o'chirilmaydi — fayllar yangi papkaga qo'shiladi.",
    send: "iPhone'ga yuborish", saveToPhotos: "Rasmlar ilovasiga saqlash (telefonda)",
    s1pre: "", s1post: "ilovasini oching →",
    s2pre: "Yuqoridagi", s2mid: "→ pastda",
    s3pre: "", s3post: "tugmasi →", s3alt: "(yoki «Save Images / Videos»)",
    cleanupNote: "Saqlangandan keyin papkani Files'dan o'chirsangiz bo'ladi — joy ikki marta band bo'lmaydi.",
  },
  en: {
    pickFilesTitle: "Files to send to iPhone", filterMedia: "Videos and photos",
    filterAll: "All files", pickFolderTitle: "Choose a folder",
    busyLabel: "To iPhone · {p}%",
    subtitle: "Send to an app folder", howItWorks: "How It Works",
    recipient: "Recipient", noIphone: "No iPhone connected", freeSpace: "{size} free",
    appOnPhone: "App on iPhone",
    appHint: "Files go into this app's folder (Files → On My iPhone)",
    notInFiles: " (not visible in Files)", reloadApps: "Reload apps",
    connectHint: "Connect your iPhone with a USB cable and tap “Trust” on its screen.",
    trustHint: "Tap “Trust” on your iPhone.",
    noApps: "No app that accepts files was found on the iPhone. You need an app with a folder in Files, such as VLC, LumaFusion or Documents.",
    appHidden: "The {app} folder isn't visible in the Files app — you can only open the files inside that app. To use “Save to Photos”, choose an app that appears in Files.",
    files: "Files", dropHere: "Drag videos and photos here",
    dropHint: "or choose them with the buttons below — folder contents are added too",
    dirCount: "{n} items · ", remove: "Remove", addFile: "Add File…",
    addFolder: "Add Folder…", totalCount: "{n} items · {size}", clear: "Clear",
    folderName: "Folder name on iPhone", sending: "Sending: {file}",
    preparing: "Preparing…", progressCount: "{d} / {t} items · {size}", stop: "Stop",
    whatToDo: "What should I do?", sent: "{n} files sent to iPhone.",
    photosSent: "{n} files saved straight into Photos.", photosFailed: "Not saved: {n}",
    photosHint: "With the WireShift app, files go straight into Photos. Keep the app open on the iPhone until it finishes.",
    noDelete: "Nothing on the iPhone is deleted — files are added to a new folder.",
    send: "Send to iPhone", saveToPhotos: "Save to Photos (on iPhone)",
    s1pre: "Open the ", s1post: "app →",
    s2pre: "Tap", s2mid: "→ then",
    s3pre: "Tap ", s3post: "→", s3alt: "(or “Save Images / Videos”)",
    cleanupNote: "After saving, you can delete the folder in Files — it won't take up space twice.",
  },
  ru: {
    pickFilesTitle: "Файлы для отправки на iPhone", filterMedia: "Видео и фото",
    filterAll: "Все файлы", pickFolderTitle: "Выберите папку",
    busyLabel: "На iPhone · {p}%",
    subtitle: "Отправка в папку приложения", howItWorks: "Как это работает?",
    recipient: "Получатель", noIphone: "iPhone не подключён", freeSpace: "свободно {size}",
    appOnPhone: "Приложение на iPhone",
    appHint: "Файлы попадут в папку этого приложения (Files → On My iPhone)",
    notInFiles: " (не видно в Files)", reloadApps: "Обновить список приложений",
    connectHint: "Подключите iPhone USB-кабелем и нажмите «Доверять» на его экране.",
    trustHint: "Нажмите «Доверять» на iPhone.",
    noApps: "На iPhone не найдено приложений, принимающих файлы. Нужно приложение с папкой в Files, например VLC, LumaFusion или Documents.",
    appHidden: "Папка {app} не отображается в приложении Files — файлы можно открыть только внутри этого приложения. Для «Save to Photos» выберите приложение, видимое в Files.",
    files: "Файлы", dropHere: "Перетащите сюда видео и фото",
    dropHint: "или выберите кнопками ниже — содержимое папок тоже добавится",
    dirCount: "{n} шт. · ", remove: "Убрать", addFile: "Добавить файл…",
    addFolder: "Добавить папку…", totalCount: "{n} шт. · {size}", clear: "Очистить",
    folderName: "Имя папки на iPhone", sending: "Отправка: {file}",
    preparing: "Подготовка…", progressCount: "{d} / {t} шт. · {size}", stop: "Остановить",
    whatToDo: "Что делать?", sent: "Файлов отправлено на iPhone: {n}.",
    photosSent: "Сохранено прямо в «Фото»: {n}.", photosFailed: "Не сохранено: {n}",
    photosHint: "Через приложение WireShift файлы попадают прямо в «Фото». Держите приложение открытым на iPhone до конца.",
    noDelete: "Ничего на iPhone не удаляется — файлы добавляются в новую папку.",
    send: "Отправить на iPhone", saveToPhotos: "Сохранение в «Фото» (на iPhone)",
    s1pre: "Откройте приложение ", s1post: "→",
    s2pre: "Нажмите", s2mid: "→ затем",
    s3pre: "Нажмите ", s3post: "→", s3alt: "(или «Save Images / Videos»)",
    cleanupNote: "После сохранения папку в Files можно удалить — место не будет занято дважды.",
  },
});

export interface ImportBusyState {
  active: boolean;
  progress: number;
  label: string;
}

interface ImportViewProps {
  device: ConnectedDevice | null;
  devices: ConnectedDevice[];
  onSelectDevice: (udid: string) => void;
  /** page is on screen: only then Finder drops land here */
  isVisible: boolean;
  preferredApp: string;
  onPreferredAppChange: (bundleId: string) => void;
  onBusyChange: (state: ImportBusyState) => void;
}

const VIDEO_EXT = ["mov", "mp4", "m4v", "hevc", "avi", "mkv"];
const PHOTO_EXT = [
  "jpg",
  "jpeg",
  "heic",
  "heif",
  "png",
  "gif",
  "tif",
  "tiff",
  "dng",
  "webp",
  "raw",
];

/** Good default targets when the user hasn't picked one yet (media players / file managers) */
const MEDIA_APPS = [
  "org.videolan.vlc-ios",
  "com.readdle.ReaddleDocsIPad",
  "com.luma-touch.LumaFusion",
  "com.blackmagic-design.DaVinciCamera",
  "com.dji.mimo",
];

const extOf = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";

const defaultFolderName = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `WireShift ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}`;
};

const ItemIcon: React.FC<{ item: LocalItem }> = ({ item }) => {
  const cls = "w-4 h-4 shrink-0";
  if (item.is_dir)
    return <Folder className={`${cls} text-[var(--ws-accent)]`} />;
  const ext = extOf(item.name);
  if (VIDEO_EXT.includes(ext))
    return <FileVideo className={`${cls} text-[var(--ws-label-2)]`} />;
  if (PHOTO_EXT.includes(ext))
    return <FileImage className={`${cls} text-[var(--ws-label-2)]`} />;
  return <FileIcon className={`${cls} text-[var(--ws-label-2)]`} />;
};

export const ImportView: React.FC<ImportViewProps> = ({
  device,
  devices,
  onSelectDevice,
  isVisible,
  preferredApp,
  onPreferredAppChange,
  onBusyChange,
}) => {
  const t = useT(dict);
  const [apps, setApps] = useState<SharedApp[] | null>(null);
  const [appsLoading, setAppsLoading] = useState(false);
  const [appsError, setAppsError] = useState("");
  const [items, setItems] = useState<LocalItem[]>([]);
  const [folderName, setFolderName] = useState(defaultFolderName);
  const [isDragOver, setIsDragOver] = useState(false);

  const [isImporting, setIsImporting] = useState(false);
  const [prog, setProg] = useState<ImportProgress | null>(null);
  const [speedText, setSpeedText] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");
  const cancelledRef = useRef(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const udid = device?.is_trusted ? device.udid : "";
  const selectedApp =
    apps?.find((a) => a.bundle_id === preferredApp) ??
    // our own app saves straight into Photos, so it wins when installed
    apps?.find((a) => a.bundle_id === COMPANION_BUNDLE) ??
    MEDIA_APPS.map((id) => apps?.find((a) => a.bundle_id === id)).find(Boolean) ??
    apps?.find((a) => a.visible_in_files) ??
    apps?.[0] ??
    null;

  const loadApps = useCallback(async () => {
    if (!udid) return;
    setAppsLoading(true);
    setAppsError("");
    try {
      setApps(await invoke<SharedApp[]>("list_shared_apps", { udid }));
    } catch (e) {
      setApps(null);
      setAppsError(String(e));
    } finally {
      setAppsLoading(false);
    }
  }, [udid]);

  useEffect(() => {
    setApps(null);
    if (udid) loadApps();
  }, [udid, loadApps]);

  const addPaths = useCallback(async (paths: string[]) => {
    if (paths.length === 0) return;
    try {
      const found = await invoke<LocalItem[]>("inspect_local_paths", { paths });
      setItems((prev) => {
        const seen = new Set(prev.map((i) => i.path));
        return [
          ...prev,
          ...found.filter((i) => i.file_count > 0 && !seen.has(i.path)),
        ];
      });
      setResult(null);
      setError("");
    } catch (e) {
      console.error("inspect_local_paths failed:", e);
    }
  }, []);

  // Finder drag & drop straight onto the window
  const visibleRef = useRef(isVisible);
  visibleRef.current = isVisible;
  const busyRef = useRef(isImporting);
  busyRef.current = isImporting;
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (!visibleRef.current || busyRef.current) return;
        const kind = event.payload.type;
        if (kind === "enter" || kind === "over") setIsDragOver(true);
        else if (kind === "leave") setIsDragOver(false);
        else if (kind === "drop") {
          setIsDragOver(false);
          addPaths(event.payload.paths);
        }
      })
      .then((fn) => (unlisten = fn))
      .catch((e) => console.error("drag-drop listener failed:", e));
    return () => unlisten?.();
  }, [addPaths]);

  const pickFiles = async () => {
    try {
      const picked = await openDialog({
        multiple: true,
        title: t("pickFilesTitle"),
        filters: [
          {
            name: t("filterMedia"),
            extensions: [...VIDEO_EXT, ...PHOTO_EXT],
          },
          { name: t("filterAll"), extensions: ["*"] },
        ],
      });
      if (picked) addPaths(Array.isArray(picked) ? picked : [picked]);
    } catch (e) {
      console.error("File picker error:", e);
    }
  };

  const pickFolder = async () => {
    try {
      const picked = await openDialog({
        directory: true,
        multiple: true,
        title: t("pickFolderTitle"),
      });
      if (picked) addPaths(Array.isArray(picked) ? picked : [picked]);
    } catch (e) {
      console.error("Folder picker error:", e);
    }
  };

  const totals = useMemo(
    () =>
      items.reduce(
        (acc, i) => ({ n: acc.n + i.file_count, b: acc.b + i.size_bytes }),
        { n: 0, b: 0 },
      ),
    [items],
  );

  const percent =
    prog && prog.total_bytes > 0
      ? Math.min(Math.round((prog.done_bytes / prog.total_bytes) * 100), 100)
      : 0;

  useEffect(() => {
    onBusyChange({
      active: isImporting,
      progress: percent,
      label: `${t("busyLabel", { p: percent })}${speedText ? ` · ${speedText}` : ""}`,
    });
  }, [isImporting, percent, speedText, onBusyChange, t]);

  const toPhotos = selectedApp?.bundle_id === COMPANION_BUNDLE;

  const start = async () => {
    if (!udid || !selectedApp || items.length === 0 || isImporting) return;
    cancelledRef.current = false;
    setIsImporting(true);
    setResult(null);
    setError("");
    setProg(null);
    setSpeedText("");

    const startedAt = Date.now();
    const timer = setInterval(async () => {
      try {
        const p = await invoke<ImportProgress>("get_import_progress");
        setProg(p);
        const mbPerSec =
          p.done_bytes /
          (1024 * 1024) /
          Math.max((Date.now() - startedAt) / 1000, 0.5);
        if (mbPerSec > 0.5) setSpeedText(`${mbPerSec.toFixed(1)} MB/s`);
      } catch (e) {
        console.debug("Import progress poll error:", e);
      }
    }, 400);

    try {
      const paths = items.map((i) => i.path);
      const res = toPhotos
        ? await invoke<{ imported: unknown[]; failed: unknown[] }>("companion_import", { udid, paths }).then(
            (r): ImportResult => ({ copied: r.imported.length, folder: "", photos: true, failed: r.failed.length }),
          )
        : await invoke<ImportResult>("import_to_iphone", {
            udid,
            bundleId: selectedApp.bundle_id,
            folder: folderName,
            paths,
          });
      setResult(res);
      setItems([]);
      setFolderName(defaultFolderName());
    } catch (e) {
      if (!cancelledRef.current && String(e) !== "cancelled") {
        setError(String(e));
        // the phone refused the app folder: show how to fix it right away
        if (!toPhotos && !String(e).includes("joy yetmaydi")) setHelpOpen(true);
      }
    } finally {
      clearInterval(timer);
      setIsImporting(false);
    }
  };

  const cancel = async () => {
    cancelledRef.current = true;
    try {
      await invoke("cancel_import");
    } catch (e) {
      console.debug("Cancel import error:", e);
    }
  };

  const canStart =
    !!udid &&
    !!selectedApp &&
    items.length > 0 &&
    !isImporting &&
    (toPhotos || folderName.trim().length > 0);

  return (
    <>
      <PageHeader title="Mac → iPhone" subtitle={t("subtitle")}>
        <button
          className="ws-btn inline-flex items-center gap-1.5"
          onClick={() => setHelpOpen(true)}
        >
          <HelpCircle className="w-3.5 h-3.5" /> {t("howItWorks")}
        </button>
      </PageHeader>

      <ImportHelp
        isOpen={helpOpen}
        onClose={() => setHelpOpen(false)}
        errorText={error || undefined}
        appName={selectedApp?.name}
      />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[720px] mx-auto px-6 py-6 space-y-6">
          <section>
            <div className="ws-section-title">{t("recipient")}</div>
            <div className="ws-group">
              <div className="ws-row">
                <div className="flex items-center gap-3 min-w-0">
                  <Smartphone className="w-4 h-4 text-[var(--ws-accent)] shrink-0" />
                  {devices.length > 1 && device ? (
                    <select
                      value={device.udid}
                      disabled={isImporting}
                      onChange={(e) => onSelectDevice(e.target.value)}
                      className="ws-field text-[13px]"
                    >
                      {devices.map((d) => (
                        <option key={d.udid} value={d.udid}>
                          {d.name || d.marketing_name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-[13px] truncate">
                      {device
                        ? device.name || device.marketing_name
                        : t("noIphone")}
                    </span>
                  )}
                </div>
                {device?.storage && (
                  <span className="text-[12px] text-[var(--ws-label-2)] tabular-nums shrink-0">
                    {t("freeSpace", { size: formatBytes(device.storage.available_bytes) })}
                  </span>
                )}
              </div>

              <div className="ws-row">
                <div className="min-w-0">
                  <div className="text-[13px]">{t("appOnPhone")}</div>
                  <div className="text-[11px] text-[var(--ws-label-2)] mt-0.5">
                    {t("appHint")}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {appsLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--ws-label-2)]" />
                  ) : apps && apps.length > 0 ? (
                    <select
                      value={selectedApp?.bundle_id ?? ""}
                      disabled={isImporting}
                      onChange={(e) => onPreferredAppChange(e.target.value)}
                      className="ws-field text-[13px] max-w-[220px]"
                    >
                      {apps.map((a) => (
                        <option key={a.bundle_id} value={a.bundle_id}>
                          {a.name}
                          {a.visible_in_files ? "" : t("notInFiles")}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-[12px] text-[var(--ws-label-3)]">
                      —
                    </span>
                  )}
                  <button
                    className="ws-icon-btn"
                    title={t("reloadApps")}
                    disabled={!udid || appsLoading || isImporting}
                    onClick={loadApps}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {!device && (
              <p className="mt-2 text-[12px] text-[var(--ws-label-2)]">
                {t("connectHint")}
              </p>
            )}
            {device && !device.is_trusted && (
              <p className="mt-2 text-[12px] text-[var(--ws-orange)]">
                {t("trustHint")}
              </p>
            )}
            {appsError && (
              <p className="mt-2 text-[12px] text-[var(--ws-red)]">
                {appsError}
              </p>
            )}
            {apps && apps.length === 0 && (
              <p className="mt-2 text-[12px] text-[var(--ws-orange)]">
                {t("noApps")}
              </p>
            )}
            {selectedApp && !selectedApp.visible_in_files && (
              <p className="mt-2 text-[12px] text-[var(--ws-orange)]">
                {t("appHidden", { app: selectedApp.name })}
              </p>
            )}
          </section>

          <section>
            <div className="ws-section-title">{t("files")}</div>
            <div
              className={`ws-group transition-colors ${
                isDragOver
                  ? "outline outline-2 outline-[var(--ws-accent)] bg-[var(--ws-accent)]/10"
                  : ""
              }`}
            >
              {items.length === 0 ? (
                <div className="px-4 py-8 flex flex-col items-center text-center">
                  <Upload
                    className="w-7 h-7 text-[var(--ws-label-3)] mb-2"
                    strokeWidth={1.4}
                  />
                  <p className="text-[13px] font-medium text-white">
                    {t("dropHere")}
                  </p>
                  <p className="text-[12px] text-[var(--ws-label-2)] mt-0.5">
                    {t("dropHint")}
                  </p>
                </div>
              ) : (
                <div className="max-h-[260px] overflow-y-auto">
                  {items.map((i) => (
                    <div key={i.path} className="ws-row">
                      <div className="flex items-center gap-3 min-w-0">
                        <ItemIcon item={i} />
                        <span className="text-[13px] truncate" title={i.path}>
                          {i.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[12px] text-[var(--ws-label-2)] tabular-nums">
                          {i.is_dir ? t("dirCount", { n: i.file_count }) : ""}
                          {formatBytes(i.size_bytes)}
                        </span>
                        <button
                          className="ws-icon-btn !w-5 !h-5"
                          title={t("remove")}
                          disabled={isImporting}
                          onClick={() =>
                            setItems((prev) =>
                              prev.filter((x) => x.path !== i.path),
                            )
                          }
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="ws-row">
                <div className="flex items-center gap-1.5">
                  <button
                    className="ws-btn inline-flex items-center gap-1.5"
                    onClick={pickFiles}
                    disabled={isImporting}
                  >
                    <FilePlus2 className="w-3.5 h-3.5" /> {t("addFile")}
                  </button>
                  <button
                    className="ws-btn inline-flex items-center gap-1.5"
                    onClick={pickFolder}
                    disabled={isImporting}
                  >
                    <FolderPlus className="w-3.5 h-3.5" /> {t("addFolder")}
                  </button>
                </div>
                {items.length > 0 && (
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[12px] text-[var(--ws-label-2)] tabular-nums">
                      {t("totalCount", { n: totals.n, size: formatBytes(totals.b) })}
                    </span>
                    <button
                      className="ws-link text-[12px]"
                      disabled={isImporting}
                      onClick={() => setItems([])}
                    >
                      {t("clear")}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>

          {toPhotos ? (
            <p className="text-[12px] text-[var(--ws-label-2)] leading-snug">{t("photosHint")}</p>
          ) : (
          <section>
            <div className="ws-section-title">{t("folderName")}</div>
            <div className="ws-group">
              <div className="ws-row">
                <input
                  value={folderName}
                  disabled={isImporting}
                  onChange={(e) => setFolderName(e.target.value)}
                  className="ws-field text-[13px] w-full"
                  aria-label={t("folderName")}
                />
              </div>
            </div>
          </section>
          )}

          {isImporting ? (
            <section className="ws-group p-4 space-y-2.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-white font-medium truncate">
                  {prog?.current_file
                    ? t("sending", { file: prog.current_file })
                    : t("preparing")}
                </span>
                <span className="tabular-nums text-white font-medium">
                  {percent}%
                </span>
              </div>
              <div className="ws-progress">
                <div style={{ width: `${Math.max(percent, 1)}%` }} />
              </div>
              <div className="flex items-center justify-between text-[12px] text-[var(--ws-label-2)] tabular-nums">
                <span>
                  {prog &&
                    t("progressCount", { d: prog.done_files, t: prog.total_files, size: formatBytes(prog.done_bytes) })}
                  {speedText && ` · ${speedText}`}
                </span>
                <button className="ws-btn" onClick={cancel}>
                  {t("stop")}
                </button>
              </div>
            </section>
          ) : (
            <div className="flex items-center justify-between gap-4">
              <div className="text-[12px] text-[var(--ws-label-2)] min-w-0">
                {error ? (
                  <span className="inline-flex items-center gap-1.5 text-[var(--ws-red)]">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {error}
                    <button className="ws-link ml-1" onClick={() => setHelpOpen(true)}>
                      {t("whatToDo")}
                    </button>
                  </span>
                ) : result ? (
                  <span className="inline-flex items-center gap-1.5 text-[var(--ws-green)]">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    {result.photos ? t("photosSent", { n: result.copied }) : t("sent", { n: result.copied })}
                    {!!result.failed && ` · ${t("photosFailed", { n: result.failed })}`}
                  </span>
                ) : (
                  t("noDelete")
                )}
              </div>
              <button
                className="ws-btn ws-btn-primary ws-btn-large shrink-0"
                disabled={!canStart}
                onClick={start}
              >
                {t("send")}
              </button>
            </div>
          )}

          {result && selectedApp && !result.photos && (
            <section className="ws-group p-4">
              <div className="text-[13px] font-medium text-white mb-2">
                {t("saveToPhotos")}
              </div>
              <ol className="list-decimal pl-5 space-y-1 text-[12px] text-[var(--ws-label)]">
                <li>
                  {t("s1pre")}<b>Files</b> {t("s1post")} <b>On My iPhone</b> →{" "}
                  <b>{selectedApp.name}</b> →{" "}
                  <b className="selectable">{result.folder}</b>
                </li>
                <li>
                  {t("s2pre")} <b>⋯</b> → <b>Select</b> {t("s2mid")} <b>Select All</b>
                </li>
                <li>
                  {t("s3pre")}<b>Share</b> {t("s3post")} <b>Save {result.copied} Items</b>{" "}
                  {t("s3alt")}
                </li>
              </ol>
              <p className="mt-2 text-[11px] text-[var(--ws-label-2)]">
                {t("cleanupNote")}
              </p>
            </section>
          )}
        </div>
      </div>
    </>
  );
};
