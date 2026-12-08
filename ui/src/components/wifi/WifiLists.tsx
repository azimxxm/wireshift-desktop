import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Archive,
  CheckCircle2,
  File as FileIcon,
  FileImage,
  FilePlus2,
  FileVideo,
  FolderOpen,
  FolderPlus,
  FolderSearch,
  Send,
  X,
} from "lucide-react";
import { WifiIncoming, WifiOutgoing, WifiZip } from "../../types";
import { formatBytes } from "../../utils/format";
import { defineDict, useT } from "../../i18n";
const dict = defineDict({
  uz: {
    cancelledMac: "Bekor qilindi", cancelledPhone: "Telefonda bekor",
    dblClickOpen: "Ikki marta bosing — ochiladi", saved: "Saqlandi", open: "Ochish",
    showInFinder: "Finder'da ko'rsatish", cancelFile: "Bu faylni bekor qilish",
    incomingTitle: "Telefondan kelgan fayllar", savedCount: "{done} / {total} ta saqlandi",
    openFolder: "Papkani ochish", clearTip: "Ro'yxatni tozalaydi — saqlangan fayllar Mac'da qoladi",
    clear: "Tozalash", noFilesYet: "Hali fayl kelmadi — telefonda «Mac'ga yuborish»ni bosing.",
    downloading: "{n}% yuklanmoqda", sentToPhone: "Telefonga yuklandi", removeFromList: "Ro'yxatdan olib tashlash",
    zipSent: "Telefonga yuborildi", filesCount: "{n} ta fayl", outgoingTitle: "Telefonga yuborish ro'yxati",
    release: "Qo'yib yuboring", dropHere: "Video va rasmlarni shu yerga torting",
    dropHint: "Telefon sahifasidagi «Mac'dan olish» bo'limida darhol paydo bo'ladi",
    addFiles: "Fayl qo'shish…", addFolder: "Papka qo'shish…", itemsTotal: "{n} ta · {size}",
  },
  en: {
    cancelledMac: "Cancelled", cancelledPhone: "Cancelled on phone",
    dblClickOpen: "Double-click to open", saved: "Saved", open: "Open",
    showInFinder: "Show in Finder", cancelFile: "Cancel this file",
    incomingTitle: "Files from the phone", savedCount: "{done} of {total} saved",
    openFolder: "Open Folder", clearTip: "Clears the list — saved files stay on the Mac",
    clear: "Clear", noFilesYet: "No files yet — tap \"Send to Mac\" on the phone.",
    downloading: "{n}% downloading", sentToPhone: "Sent to phone", removeFromList: "Remove from list",
    zipSent: "Sent to phone", filesCount: "{n} files", outgoingTitle: "Send to phone list",
    release: "Release to add", dropHere: "Drag videos and photos here",
    dropHint: "They appear instantly in \"Get from Mac\" on the phone page",
    addFiles: "Add Files…", addFolder: "Add Folder…", itemsTotal: "{n} items · {size}",
  },
  ru: {
    cancelledMac: "Отменено", cancelledPhone: "Отменено на телефоне",
    dblClickOpen: "Дважды щёлкните, чтобы открыть", saved: "Сохранено", open: "Открыть",
    showInFinder: "Показать в Finder", cancelFile: "Отменить этот файл",
    incomingTitle: "Файлы с телефона", savedCount: "Сохранено {done} из {total}",
    openFolder: "Открыть папку", clearTip: "Очищает список — сохранённые файлы остаются на Mac",
    clear: "Очистить", noFilesYet: "Файлов пока нет — нажмите «Отправить на Mac» на телефоне.",
    downloading: "{n}% загружается", sentToPhone: "Отправлено на телефон", removeFromList: "Убрать из списка",
    zipSent: "Отправлено на телефон", filesCount: "Файлов: {n}", outgoingTitle: "Список для отправки на телефон",
    release: "Отпустите, чтобы добавить", dropHere: "Перетащите сюда видео и фото",
    dropHint: "Сразу появятся в разделе «Получить с Mac» на странице телефона",
    addFiles: "Добавить файлы…", addFolder: "Добавить папку…", itemsTotal: "{n} шт. · {size}",
  },
});
type Key = keyof typeof dict.uz;


const VIDEO_EXT = ["mov", "mp4", "m4v", "hevc", "avi", "mkv"];
const PHOTO_EXT = ["jpg", "jpeg", "heic", "heif", "png", "gif", "webp", "tif", "tiff", "dng"];
const kindOf = (name: string) => {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return VIDEO_EXT.includes(ext) ? "video" : PHOTO_EXT.includes(ext) ? "image" : "file";
};

/** previews survive page switches; "" = Quick Look had nothing */
const thumbCache = new Map<string, string>();

const Thumb: React.FC<{ previewKey: string | null; name: string }> = ({ previewKey, name }) => {
  const kind = kindOf(name);
  const [src, setSrc] = useState(() => (previewKey ? thumbCache.get(previewKey) : undefined));
  useEffect(() => {
    if (!previewKey || kind === "file" || thumbCache.has(previewKey)) return;
    let alive = true;
    invoke<string>("wifi_thumbnail", { key: previewKey })
      .then((url) => {
        thumbCache.set(previewKey, url);
        if (alive) setSrc(url);
      })
      .catch(() => thumbCache.set(previewKey, ""));
    return () => {
      alive = false;
    };
  }, [previewKey, kind]);
  if (src) return <img src={src} alt="" className="ws-wifi-thumb" draggable={false} />;
  const Icon = kind === "video" ? FileVideo : kind === "image" ? FileImage : FileIcon;
  return (
    <span className="ws-wifi-thumb">
      <Icon className="w-4 h-4 text-[var(--ws-label-2)]" />
    </span>
  );
};

const Progress: React.FC<{ percent: number; done: boolean }> = ({ percent, done }) => (
  <div className={`ws-progress ws-wifi-bar ${done ? "is-done" : ""}`}>
    <div style={{ width: `${done ? 100 : Math.max(percent, 1)}%` }} />
  </div>
);

const CancelledLabel: React.FC<{ by: "phone" | "mac" }> = ({ by }) => {
  const t = useT(dict);
  return <span className="text-[var(--ws-label-3)]">{by === "mac" ? t("cancelledMac") : t("cancelledPhone")}</span>;
};

const openReceived = (id: string, reveal: boolean) =>
  invoke("wifi_open_received", { id, reveal }).catch((e) => alert(String(e)));

const IncomingRow: React.FC<{ item: WifiIncoming; onCancel: () => void }> = ({ item, onCancel }) => {
  const t = useT(dict);
  const done = !!item.saved_as;
  const cancelled = item.cancelled_by;
  const percent = item.size ? Math.floor((item.received / item.size) * 100) : 100;
  return (
    <div
      className={`ws-row ws-wifi-fade group ${cancelled ? "opacity-60" : ""} ${done ? "cursor-pointer hover:bg-white/[0.03]" : ""}`}
      onDoubleClick={done ? () => openReceived(item.id, false) : undefined}
      title={done ? t("dblClickOpen") : undefined}
    >
      <Thumb previewKey={done ? `in-${item.id}` : null} name={item.name} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] truncate">{item.saved_as ?? item.name}</span>
          <span className="text-[12px] tabular-nums text-[var(--ws-label-2)] shrink-0">
            {done ? formatBytes(item.size) : `${formatBytes(item.received)} / ${formatBytes(item.size)}`}
          </span>
        </div>
        {!cancelled && <Progress percent={percent} done={done} />}
      </div>
      <span className="w-[120px] shrink-0 flex justify-end text-right text-[12px] tabular-nums">
        {done ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[var(--ws-green)] group-hover:hidden">
              <CheckCircle2 className="w-3.5 h-3.5" /> {t("saved")}
            </span>
            <button
              className="ws-btn !h-6 !px-2 !text-[11px] hidden group-hover:inline-flex"
              onClick={() => openReceived(item.id, false)}
            >
              {t("open")}
            </button>
            <button
              className="ws-icon-btn !w-6 !h-6 hidden group-hover:inline-flex"
              title={t("showInFinder")}
              onClick={() => openReceived(item.id, true)}
            >
              <FolderSearch className="w-3.5 h-3.5" />
            </button>
          </span>
        ) : cancelled ? (
          <CancelledLabel by={cancelled} />
        ) : (
          <span className="inline-flex items-center gap-2 text-white">
            {percent}%
            <button className="ws-icon-btn !w-5 !h-5" title={t("cancelFile")} onClick={onCancel}>
              <X className="w-3 h-3" />
            </button>
          </span>
        )}
      </span>
    </div>
  );
};

/** Files arriving from the phone, newest last, with per-file progress. */
export const IncomingList: React.FC<{
  items: WifiIncoming[];
  running: boolean;
  onCancel: (id: string) => void;
  onOpenFolder: () => void;
  onClear: () => void;
}> = ({ items, running, onCancel, onOpenFolder, onClear }) => {
  const t = useT(dict);
  if (!running && items.length === 0) return null;
  const saved = items.filter((i) => i.saved_as).length;
  return (
    <section>
      <div className="ws-section-title flex justify-between">
        <span>{t("incomingTitle")}</span>
        {items.length > 0 && (
          <span className="flex items-center gap-3">
            <span className="tabular-nums">
              {t("savedCount", { done: saved, total: items.length })}
            </span>
            <button className="ws-btn !h-6 !px-2 !text-[11px] inline-flex items-center gap-1" onClick={onOpenFolder}>
              <FolderOpen className="w-3.5 h-3.5" /> {t("openFolder")}
            </button>
            {items.some((i) => i.saved_as || i.cancelled_by) && (
              <button
                className="ws-link text-[11px]"
                title={t("clearTip")}
                onClick={onClear}
              >
                {t("clear")}
              </button>
            )}
          </span>
        )}
      </div>
      <div className="ws-group">
        {items.length === 0 ? (
          <p className="px-4 py-5 text-center text-[12px] text-[var(--ws-label-2)]">
            {t("noFilesYet")}
          </p>
        ) : (
          <div className="max-h-[320px] overflow-y-auto">
            {items.map((i) => (
              <IncomingRow key={i.id} item={i} onCancel={() => onCancel(i.id)} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

const OutgoingRow: React.FC<{ item: WifiOutgoing; onRemove: () => void }> = ({ item, onRemove }) => {
  const t = useT(dict);
  const sent = item.sent_bytes;
  // a download that stopped before the end (browser X, lost Wi-Fi) must not look stuck
  const status =
    item.active > 0
      ? t("downloading", { n: Math.min(99, Math.floor(((sent % (item.size || 1)) / (item.size || 1)) * 100)) })
      : sent >= item.size && item.size > 0
        ? t("sentToPhone")
        : sent > 0
          ? t("cancelledMac")
          : formatBytes(item.size);
  return (
    <div className="ws-row">
      <Thumb previewKey={item.kind === "file" ? null : `out-${item.id}`} name={item.name} />
      <span className="flex-1 min-w-0 text-[13px] truncate" title={item.path}>
        {item.name}
      </span>
      <span
        className={`text-[12px] tabular-nums shrink-0 ${sent >= item.size && item.size > 0 ? "text-[var(--ws-green)]" : "text-[var(--ws-label-2)]"}`}
      >
        {status}
      </span>
      <button className="ws-icon-btn !w-5 !h-5 shrink-0" title={t("removeFromList")} onClick={onRemove}>
        <X className="w-3 h-3" />
      </button>
    </div>
  );
};

const ZIP_TEXT: Record<Exclude<WifiZip["state"], "running">, Key> = {
  done: "zipSent",
  cancelled: "cancelledMac",
};

const ZipRow: React.FC<{ zip: WifiZip }> = ({ zip }) => {
  const t = useT(dict);
  const percent = zip.total ? Math.min(99, Math.floor((zip.sent / zip.total) * 100)) : 0;
  return (
    <div className={`ws-row ${zip.state === "cancelled" ? "opacity-60" : ""}`}>
      <span className="ws-wifi-thumb">
        <Archive className="w-4 h-4 text-[var(--ws-accent)]" />
      </span>
      <div className="flex-1 min-w-0">
        <div className="text-[13px] truncate">{zip.name}</div>
        <div className="text-[11px] text-[var(--ws-label-2)] tabular-nums">
          {t("filesCount", { n: zip.files })} · {formatBytes(zip.total)}
        </div>
      </div>
      <span
        className={`text-[12px] tabular-nums shrink-0 ${zip.state === "done" ? "text-[var(--ws-green)]" : zip.state === "cancelled" ? "text-[var(--ws-label-3)]" : "text-white"}`}
      >
        {zip.state === "running" ? t("downloading", { n: percent }) : t(ZIP_TEXT[zip.state])}
      </span>
    </div>
  );
};

interface OutgoingProps {
  items: WifiOutgoing[];
  zips: WifiZip[];
  isDragOver: boolean;
  onPickFiles: () => void;
  onPickFolder: () => void;
  onRemove: (id: number) => void;
  onClear: () => void;
}

/** "Telefonga yuborish ro'yxati": a drop zone; the phone page lists these files. */
export const OutgoingList: React.FC<OutgoingProps> = ({
  items,
  zips,
  isDragOver,
  onPickFiles,
  onPickFolder,
  onRemove,
  onClear,
}) => {
  const t = useT(dict);
  const total = items.reduce((a, i) => a + i.size, 0);
  return (
    <section>
      <div className="ws-section-title">{t("outgoingTitle")}</div>
      <div className={`ws-group ws-wifi-drop ${isDragOver ? "is-over" : ""}`}>
        {items.length === 0 ? (
          <div className="px-4 py-8 flex flex-col items-center text-center">
            <Send className="ws-wifi-drop-icon w-7 h-7 text-[var(--ws-label-3)] mb-2" strokeWidth={1.4} />
            <p className="text-[13px] font-medium text-white">
              {isDragOver ? t("release") : t("dropHere")}
            </p>
            <p className="text-[12px] text-[var(--ws-label-2)] mt-0.5">
              {t("dropHint")}
            </p>
          </div>
        ) : (
          <div className="max-h-[280px] overflow-y-auto">
            {zips.map((z, n) => (
              <ZipRow key={`${z.name}-${n}`} zip={z} />
            ))}
            {items.map((i) => (
              <OutgoingRow key={i.id} item={i} onRemove={() => onRemove(i.id)} />
            ))}
          </div>
        )}
        <div className="ws-row">
          <div className="flex items-center gap-1.5">
            <button className="ws-btn inline-flex items-center gap-1.5" onClick={onPickFiles}>
              <FilePlus2 className="w-3.5 h-3.5" /> {t("addFiles")}
            </button>
            <button className="ws-btn inline-flex items-center gap-1.5" onClick={onPickFolder}>
              <FolderPlus className="w-3.5 h-3.5" /> {t("addFolder")}
            </button>
          </div>
          {items.length > 0 && (
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[12px] text-[var(--ws-label-2)] tabular-nums">
                {t("itemsTotal", { n: items.length, size: formatBytes(total) })}
              </span>
              <button className="ws-link text-[12px]" onClick={onClear}>
                {t("clear")}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
