import React, { useMemo, useState } from "react";
import {
  Smartphone,
  FolderOpen,
  ChevronRight,
  Check,
  Copy,
  AlertTriangle,
  ShieldAlert,
  BatteryCharging,
  Battery,
  Cable,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { ConnectedDevice, MediaCatalogSummary } from "../types";
import type { ExportResult } from "../App";
import { PageHeader } from "./PageHeader";
import { formatBytes } from "../utils/format";
import { defineDict, useT } from "../i18n";

const dict = defineDict({
  uz: {
    title: "Tez eksport", subtitle: "iPhone → Mac",
    copySerial: "Seriya raqamini nusxalash", cableTest: "Kabel testi",
    trustPrompt: "Telefon ekranini oching va «Ishonish» (Trust) tugmasini bosing.",
    storage: "Xotira", source: "Manba", noIphone: "iPhone ulanmagan",
    noIphoneHint: "Telefonni USB kabel bilan ulang va ekranida «Ishonish»ni bosing.",
    macDisk: "Mac diski", diskFree: "{free} bo'sh / {total}",
    diskAfter: "Ko'chiriladi: {need} · keyin ~{left} bo'sh qoladi",
    diskShort: "Joy yetmaydi: {need} kerak. Yana {more} bo'shating yoki boshqa disk tanlang",
    diskNothing: "Yangi fayl yo'q — diskka hech narsa yozilmaydi",
    saveTo: "Saqlash joyi", change: "O'zgartirish…", openInFinder: "Finder'da ochish",
    whatToCopy: "Nimalarni ko'chirish", optAll: "Hamma rasm va videolar",
    optVideo: "Faqat videolar", optPhoto: "Faqat rasmlar",
    countSize: "{n} ta · {size}", onlyNew: "Faqat yangi fayllar",
    onlyNewHint: "Shu papkada bor fayllar o'tkazib yuboriladi — keyingi safar tez tugaydi",
    pickFromGallery: "Galereyadan bittalab tanlash…",
    pickFromFiles: "Ilova papkalaridan fayl tanlash…",
    excludedRow: "{n} ta fayl ko'chirilmaydi (Tozalash'da belgilangan)",
    restore: "Qaytarish",
    preparing: "Tayyorlanmoqda…", copying: "Mac'ga ko'chirilmoqda",
    progressCount: "{c} / {t} ta · {size}", etaLeft: "{eta} qoldi", stop: "To'xtatish",
    savedFiles: "{n} ta fayl saqlandi.",
    savedFilesSkipped: "{n} ta fayl saqlandi, {s} tasi oldin bor edi.",
    noNewFiles: "Yangi fayl yo'q — {s} tasi oldin saqlangan.",
    show: "Ko'rsatish", copyToMac: "Mac'ga ko'chirish",
    stConnect: "Davom etish uchun iPhone ulang.", stTrust: "Telefonda «Ishonish»ni bosing.",
    stReading: "Telefon xotirasi o'qilmoqda…", stSkip: "Mac'da bor fayllar qayta ko'chirilmaydi.",
    stDefault: "Albomlar bo'yicha papkalarga, asl sifatda saqlanadi.",
  },
  en: {
    title: "Quick Export", subtitle: "iPhone → Mac",
    copySerial: "Copy serial number", cableTest: "Cable Test",
    trustPrompt: "Unlock your iPhone and tap “Trust”.",
    storage: "Storage", source: "Source", noIphone: "No iPhone connected",
    noIphoneHint: "Connect your iPhone with a USB cable and tap “Trust” on its screen.",
    macDisk: "Mac disk", diskFree: "{free} free of {total}",
    diskAfter: "Will copy {need} · about {left} stays free",
    diskShort: "Not enough space: {need} needed. Free {more} more or pick another disk",
    diskNothing: "No new files — nothing will be written",
    saveTo: "Save Location", change: "Change…", openInFinder: "Show in Finder",
    whatToCopy: "What to Copy", optAll: "All photos and videos",
    optVideo: "Videos only", optPhoto: "Photos only",
    countSize: "{n} items · {size}", onlyNew: "New files only",
    onlyNewHint: "Files already in this folder are skipped, so the next export is faster",
    pickFromGallery: "Choose from Gallery…",
    pickFromFiles: "Pick files from app folders…",
    excludedRow: "{n} files are skipped (marked in Clean Up)",
    restore: "Restore",
    preparing: "Preparing…", copying: "Copying to Mac",
    progressCount: "{c} / {t} items · {size}", etaLeft: "{eta} left", stop: "Stop",
    savedFiles: "{n} files saved.",
    savedFilesSkipped: "{n} files saved, {s} already existed.",
    noNewFiles: "No new files — {s} were already saved.",
    show: "Show", copyToMac: "Copy to Mac",
    stConnect: "Connect an iPhone to continue.", stTrust: "Tap “Trust” on your iPhone.",
    stReading: "Reading iPhone storage…", stSkip: "Files already on your Mac won't be copied again.",
    stDefault: "Saved in album folders at original quality.",
  },
  ru: {
    title: "Быстрый экспорт", subtitle: "iPhone → Mac",
    copySerial: "Скопировать серийный номер", cableTest: "Тест кабеля",
    trustPrompt: "Разблокируйте iPhone и нажмите «Доверять».",
    storage: "Память", source: "Источник", noIphone: "iPhone не подключён",
    noIphoneHint: "Подключите iPhone USB-кабелем и нажмите «Доверять» на его экране.",
    macDisk: "Диск Mac", diskFree: "свободно {free} из {total}",
    diskAfter: "Будет скопировано {need} · останется ~{left}",
    diskShort: "Не хватает места: нужно {need}. Освободите ещё {more} или выберите другой диск",
    diskNothing: "Новых файлов нет — ничего не будет записано",
    saveTo: "Папка сохранения", change: "Изменить…", openInFinder: "Показать в Finder",
    whatToCopy: "Что копировать", optAll: "Все фото и видео",
    optVideo: "Только видео", optPhoto: "Только фото",
    countSize: "{n} шт. · {size}", onlyNew: "Только новые файлы",
    onlyNewHint: "Файлы, уже находящиеся в папке, пропускаются — следующий экспорт будет быстрее",
    pickFromGallery: "Выбрать из галереи…",
    pickFromFiles: "Выбрать файлы из папок приложений…",
    excludedRow: "{n} файлов пропускаются (отмечены в Очистке)",
    restore: "Вернуть",
    preparing: "Подготовка…", copying: "Копирование на Mac",
    progressCount: "{c} / {t} шт. · {size}", etaLeft: "осталось {eta}", stop: "Остановить",
    savedFiles: "Сохранено файлов: {n}.",
    savedFilesSkipped: "Сохранено файлов: {n}, уже были: {s}.",
    noNewFiles: "Новых файлов нет — уже сохранено: {s}.",
    show: "Показать", copyToMac: "Копировать на Mac",
    stConnect: "Подключите iPhone, чтобы продолжить.", stTrust: "Нажмите «Доверять» на iPhone.",
    stReading: "Чтение памяти iPhone…", stSkip: "Файлы, уже имеющиеся на Mac, не копируются повторно.",
    stDefault: "Сохраняется в папки по альбомам в оригинальном качестве.",
  },
});

export type ExportScope = "all" | "video" | "photo";

export interface DiskSpace {
  free_bytes: number;
  total_bytes: number;
}
/** Bytes a bulk export would really write per scope (new, not excluded files) */
export type PendingBytes = Record<ExportScope, number>;
/** Keep this much free after a copy so macOS itself keeps working */
export const DISK_RESERVE_BYTES = 2 * 1024 ** 3;

interface TransferViewProps {
  device: ConnectedDevice | null;
  devices: ConnectedDevice[];
  onSelectDevice: (udid: string) => void;
  exportPath: string;
  onPickExportPath: () => void;
  onOpenFolder: () => void;
  catalog: MediaCatalogSummary | null;
  isCatalogLoading: boolean;
  skipExisting: boolean;
  onSkipExistingChange: (v: boolean) => void;
  onStart: (scope: ExportScope) => void;
  onCancel: () => void;
  isExporting: boolean;
  exportResult: ExportResult | null;
  progress: number;
  speedText: string;
  etaText: string;
  copiedCount: number;
  totalCount: number;
  copiedBytes: number;
  onOpenGallery: () => void;
  onOpenFiles: () => void;
  excludedCount: number;
  disk: DiskSpace | null;
  pendingBytes: PendingBytes | null;
  onClearExclusions: () => void;
  onOpenCleanup: () => void;
  onOpenCableSpeed: () => void;
}

const DeviceSummary: React.FC<{
  device: ConnectedDevice;
  devices: ConnectedDevice[];
  onSelect: (udid: string) => void;
  onOpenCableSpeed: () => void;
}> = ({ device, devices, onSelect, onOpenCableSpeed }) => {
  const t = useT(dict);
  const [copied, setCopied] = useState(false);
  const storage = device.storage;
  const usedPct = storage
    ? Math.round((storage.used_bytes / storage.total_bytes) * 100)
    : 0;
  const BatteryIcon = device.battery?.is_charging ? BatteryCharging : Battery;

  return (
    <div className="ws-group p-4">
      <div className="flex items-start gap-3.5">
        <div className="w-11 h-11 rounded-[10px] bg-white/[0.06] flex items-center justify-center shrink-0">
          <Smartphone
            className="w-5 h-5 text-[var(--ws-label)]"
            strokeWidth={1.6}
          />
        </div>
        <div className="flex-1 min-w-0">
          {devices.length > 1 ? (
            <select
              value={device.udid}
              onChange={(e) => onSelect(e.target.value)}
              className="ws-field text-[14px] font-semibold"
            >
              {devices.map((d) => (
                <option key={d.udid} value={d.udid}>
                  {d.name || d.marketing_name}
                </option>
              ))}
            </select>
          ) : (
            <h2 className="text-[15px] font-semibold text-white truncate">
              {device.name || device.marketing_name}
            </h2>
          )}
          <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[var(--ws-label-2)]">
            <span>{device.marketing_name}</span>
            <span className="text-[var(--ws-label-3)]">·</span>
            <span>iOS {device.ios_version || "—"}</span>
            {device.serial_number && (
              <>
                <span className="text-[var(--ws-label-3)]">·</span>
                <button
                  className="selectable inline-flex items-center gap-1 hover:text-white"
                  title={t("copySerial")}
                  onClick={() => {
                    navigator.clipboard.writeText(device.serial_number);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1400);
                  }}
                >
                  <span className="font-mono">{device.serial_number}</span>
                  {copied ? (
                    <Check className="w-3 h-3 text-[var(--ws-green)]" />
                  ) : (
                    <Copy className="w-3 h-3 opacity-60" />
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        <button
          onClick={onOpenCableSpeed}
          title={t("cableTest")}
          className={`shrink-0 inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-[11px] font-medium ${
            device.connection.is_cable_throttled
              ? "bg-[var(--ws-orange)]/15 text-[var(--ws-orange)]"
              : "bg-white/[0.07] text-[var(--ws-label-2)]"
          }`}
        >
          {device.connection.is_cable_throttled ? (
            <AlertTriangle className="w-3 h-3" />
          ) : (
            <Cable className="w-3 h-3" />
          )}
          {device.connection.bus_type}
        </button>
      </div>

      {!device.is_trusted && (
        <div className="mt-3 flex items-center gap-2 text-[12px] text-[var(--ws-orange)]">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          {t("trustPrompt")}
        </div>
      )}

      <div className="mt-4 grid grid-cols-[1fr_auto] gap-x-6 items-end">
        <div>
          <div className="flex justify-between text-[12px] mb-1.5">
            <span className="text-[var(--ws-label-2)]">{t("storage")}</span>
            <span className="tabular-nums text-[var(--ws-label)]">
              {storage
                ? `${formatBytes(storage.used_bytes)} / ${formatBytes(storage.total_bytes)}`
                : "—"}
            </span>
          </div>
          <div className="ws-progress">
            <div style={{ width: `${usedPct}%` }} />
          </div>
        </div>
        <div className="flex items-center gap-1.5 text-[12px] text-[var(--ws-label-2)] tabular-nums">
          <BatteryIcon
            className={`w-4 h-4 ${device.battery?.is_charging ? "text-[var(--ws-green)]" : ""}`}
          />
          {device.battery ? `${device.battery.charge_percent}%` : "—"}
        </div>
      </div>
    </div>
  );
};

const Radio: React.FC<{ checked: boolean }> = ({ checked }) => (
  <span
    className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 ${
      checked
        ? "bg-[var(--ws-accent)]"
        : "border border-white/30 bg-white/[0.06]"
    }`}
  >
    {checked && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
  </span>
);

const pct = (part: number, whole: number) =>
  whole > 0 ? Math.max(0, Math.min(100, (part / whole) * 100)) : 0;

export const TransferView: React.FC<TransferViewProps> = (p) => {
  const t = useT(dict);
  const [scope, setScope] = useState<ExportScope>("all");

  const stats = useMemo(() => {
    const s = {
      all: { n: 0, b: 0 },
      video: { n: 0, b: 0 },
      photo: { n: 0, b: 0 },
    };
    p.catalog?.items.forEach((i) => {
      if (i.kind === "sidecar") return;
      s.all.n++;
      s.all.b += i.size_bytes;
      if (i.kind === "video" || i.kind === "photo") {
        s[i.kind].n++;
        s[i.kind].b += i.size_bytes;
      }
    });
    return s;
  }, [p.catalog]);

  const options: { id: ExportScope; label: string }[] = [
    { id: "all", label: t("optAll") },
    { id: "video", label: t("optVideo") },
    { id: "photo", label: t("optPhoto") },
  ];

  const need = p.pendingBytes?.[scope] ?? null;
  const after = p.disk && need !== null ? p.disk.free_bytes - need : null;
  const noRoom = after !== null && after < DISK_RESERVE_BYTES;

  const canStart =
    !!p.device?.is_trusted &&
    !!p.catalog &&
    !p.isExporting &&
    stats[scope].n > 0 &&
    !noRoom;

  const status = (() => {
    if (!p.device) return t("stConnect");
    if (!p.device.is_trusted) return t("stTrust");
    if (p.isCatalogLoading && !p.catalog) return t("stReading");
    if (p.skipExisting) return t("stSkip");
    return t("stDefault");
  })();

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[720px] mx-auto px-6 py-6 space-y-6">
          <section>
            <div className="ws-section-title">{t("source")}</div>
            {p.device ? (
              <DeviceSummary
                device={p.device}
                devices={p.devices}
                onSelect={p.onSelectDevice}
                onOpenCableSpeed={p.onOpenCableSpeed}
              />
            ) : (
              <div className="ws-group px-4 py-8 flex flex-col items-center text-center">
                <Smartphone
                  className="w-8 h-8 text-[var(--ws-label-3)] mb-2"
                  strokeWidth={1.4}
                />
                <p className="text-[13px] font-medium text-white">
                  {t("noIphone")}
                </p>
                <p className="text-[12px] text-[var(--ws-label-2)] mt-0.5">
                  {t("noIphoneHint")}
                </p>
              </div>
            )}
          </section>

          <section>
            <div className="ws-section-title">{t("saveTo")}</div>
            <div className="ws-group">
              <div className="ws-row">
                <div className="flex items-center gap-3 min-w-0">
                  <FolderOpen className="w-4 h-4 text-[var(--ws-accent)] shrink-0" />
                  <span
                    className="selectable text-[13px] truncate"
                    title={p.exportPath}
                  >
                    {p.exportPath || "—"}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    className="ws-btn"
                    onClick={p.onPickExportPath}
                    disabled={p.isExporting}
                  >
                    {t("change")}
                  </button>
                  <button className="ws-btn" onClick={p.onOpenFolder}>
                    {t("openInFinder")}
                  </button>
                </div>
              </div>
              {p.disk && (
                <div className="ws-row !block space-y-1.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-[var(--ws-label-2)]">{t("macDisk")}</span>
                    <span className="tabular-nums text-[var(--ws-label)]">
                      {t("diskFree", {
                        free: formatBytes(p.disk.free_bytes),
                        total: formatBytes(p.disk.total_bytes),
                      })}
                    </span>
                  </div>
                  {/* used part, then the part this export would fill */}
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden flex">
                    <div
                      className="h-full bg-[var(--ws-label-3)]"
                      style={{ width: `${pct(p.disk.total_bytes - p.disk.free_bytes, p.disk.total_bytes)}%` }}
                    />
                    {need !== null && (
                      <div
                        className={`h-full ${noRoom ? "bg-[var(--ws-red,#ff453a)]" : "bg-[var(--ws-accent)]"}`}
                        style={{ width: `${pct(Math.min(need, p.disk.free_bytes), p.disk.total_bytes)}%` }}
                      />
                    )}
                  </div>
                  {need !== null && after !== null && (
                    <div className={`text-[11.5px] ${noRoom ? "text-[var(--ws-red,#ff453a)]" : "text-[var(--ws-label-2)]"}`}>
                      {need === 0
                        ? t("diskNothing")
                        : noRoom
                          ? t("diskShort", {
                              need: formatBytes(need),
                              more: formatBytes(DISK_RESERVE_BYTES - after),
                            })
                          : t("diskAfter", { need: formatBytes(need), left: formatBytes(after) })}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          <section>
            <div className="ws-section-title">{t("whatToCopy")}</div>
            <div className="ws-group">
              {options.map((o) => (
                <button
                  key={o.id}
                  disabled={p.isExporting}
                  onClick={() => setScope(o.id)}
                  className="ws-row w-full text-left hover:bg-white/[0.03] first:rounded-t-[10px]"
                >
                  <div className="flex items-center gap-3">
                    <Radio checked={scope === o.id} />
                    <span className="text-[13px]">{o.label}</span>
                  </div>
                  <span className="text-[12px] text-[var(--ws-label-2)] tabular-nums">
                    {p.catalog ? (
                      t("countSize", { n: stats[o.id].n, size: formatBytes(stats[o.id].b) })
                    ) : p.isCatalogLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      "—"
                    )}
                  </span>
                </button>
              ))}
              <div className="ws-row">
                <div className="min-w-0">
                  <div className="text-[13px]">{t("onlyNew")}</div>
                  <div className="text-[11px] text-[var(--ws-label-2)] mt-0.5">
                    {t("onlyNewHint")}
                  </div>
                </div>
                <button
                  role="switch"
                  aria-checked={p.skipExisting}
                  aria-label={t("onlyNew")}
                  className="ws-switch"
                  disabled={p.isExporting}
                  onClick={() => p.onSkipExistingChange(!p.skipExisting)}
                />
              </div>
              <button
                onClick={p.onOpenGallery}
                className="ws-row w-full text-left hover:bg-white/[0.03]"
              >
                <span className="text-[13px] text-[var(--ws-accent)]">
                  {t("pickFromGallery")}
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--ws-label-3)]" />
              </button>
              <button
                onClick={p.onOpenFiles}
                className={`ws-row w-full text-left hover:bg-white/[0.03] ${p.excludedCount ? "" : "rounded-b-[10px]"}`}
              >
                <span className="text-[13px] text-[var(--ws-accent)]">
                  {t("pickFromFiles")}
                </span>
                <ChevronRight className="w-4 h-4 text-[var(--ws-label-3)]" />
              </button>
              {p.excludedCount > 0 && (
                <div className="ws-row">
                  <button className="ws-link text-[12px]" onClick={p.onOpenCleanup}>
                    {t("excludedRow", { n: p.excludedCount })}
                  </button>
                  <button className="ws-btn" onClick={p.onClearExclusions}>
                    {t("restore")}
                  </button>
                </div>
              )}
            </div>
          </section>

          {p.isExporting ? (
            <section className="ws-group p-4 space-y-2.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="text-white font-medium">
                  {p.progress === 0 && p.copiedCount === 0
                    ? t("preparing")
                    : t("copying")}
                </span>
                <span className="tabular-nums text-white font-medium">
                  {p.progress}%
                </span>
              </div>
              <div className="ws-progress">
                <div style={{ width: `${Math.max(p.progress, 1)}%` }} />
              </div>
              <div className="flex items-center justify-between text-[12px] text-[var(--ws-label-2)] tabular-nums">
                <span>
                  {p.totalCount > 0 &&
                    t("progressCount", { c: p.copiedCount, t: p.totalCount, size: formatBytes(p.copiedBytes) })}
                  {p.speedText && ` · ${p.speedText}`}
                  {p.etaText && ` · ${t("etaLeft", { eta: p.etaText })}`}
                </span>
                <button className="ws-btn" onClick={p.onCancel}>
                  {t("stop")}
                </button>
              </div>
            </section>
          ) : (
            <div className="flex items-center justify-between gap-4">
              <div className="text-[12px] text-[var(--ws-label-2)] min-w-0">
                {p.exportResult ? (
                  <span className="inline-flex items-center gap-1.5 text-[var(--ws-green)]">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    {p.exportResult.copied > 0
                      ? p.exportResult.skipped > 0
                        ? t("savedFilesSkipped", { n: p.exportResult.copied, s: p.exportResult.skipped })
                        : t("savedFiles", { n: p.exportResult.copied })
                      : t("noNewFiles", { s: p.exportResult.skipped })}
                    <button className="ws-link ml-1" onClick={p.onOpenFolder}>
                      {t("show")}
                    </button>
                  </span>
                ) : (
                  status
                )}
              </div>
              <button
                className="ws-btn ws-btn-primary ws-btn-large shrink-0"
                disabled={!canStart}
                onClick={() => p.onStart(scope)}
              >
                {t("copyToMac")}
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
};
