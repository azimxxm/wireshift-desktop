import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { AlertTriangle, CheckCircle2, Play, RefreshCw, Trash2 } from "lucide-react";
import { defineDict, useT } from "../../i18n";
import { formatBytes } from "../../utils/format";
import type { CompanionStatus, CompressItem, CompressProgress, SharedApp } from "../../types";

const dict = defineDict({
  uz: {
    title: "{n} ta videoni siqish · {size}",
    intro:
      "Video Mac'ga ko'chiriladi va shu yerda siqiladi. Telefondagi asl nusxa siz tasdiqlamaguningizcha o'chirilmaydi.",
    quality: "Sifat",
    saver: "Asl sifat — sifat avtomatik tekshiriladi (HEVC)",
    youtube1080: "1080p gacha kichraytirish (H.264)",
    back: "Telefonga qaytarish",
    airdrop: "AirDrop — to'g'ri Rasmlar (Photos)ga tushadi",
    photos: "Rasmlarda almashtirish — USB, WireShift ilovasi (sana va albomlar saqlanadi)",
    photosWorking: "iPhone'da almashtirilmoqda… «O'chirish»ga ruxsat bering",
    replaced: "Rasmlarda almashtirildi: {n} ta, bo'shagan joy ~{size}",
    keptOriginals: "Siqilgan nusxalar Rasmlarga qo'shildi, lekin asl nusxalarni o'chirish rad etildi.",
    photosFailed: "Rasmlarda almashtirib bo'lmadi.",
    folder: "USB — ilova papkasiga",
    macOnly: "Qaytarilmasin, Mac'da qolsin",
    noApps: "Telefonda fayl qabul qiladigan ilova topilmadi",
    effects: "Slow-mo va Cinematic videolar siqilgach oddiy videoga aylanadi.",
    start: "Siqish",
    cancel: "Bekor qilish",
    close: "Yopish",
    copying: "Telefondan ko'chirilmoqda",
    encoding: "Siqilmoqda",
    step: "{i} / {n} · {name}",
    summary: "Siqildi: {n} ta · {old} → {now} (−{saved})",
    skipped: "Foyda yo'q, o'tkazib yuborildi: {n} ta",
    failed: "Siqib bo'lmadi: {n} ta",
    nothing: "Hech bir video siqilmadi. Telefonda hech narsa o'zgarmadi.",
    airdropWait: "AirDrop oynasida iPhone'ni tanlang…",
    airdropFailed: "AirDrop yuborilmadi.",
    retryAirdrop: "AirDrop'ni qayta ochish",
    useUsb: "USB orqali yuborish",
    sending: "Telefonga yuborilmoqda…",
    sentAirdrop:
      "AirDrop orqali yuborildi. Telefonda Rasmlar ilovasida paydo bo'lganini tekshiring.",
    sentFolder:
      "Telefonga tushdi: Files → On My iPhone → {app} → {folder}. U yerda Select All → Share → Save to Photos.",
    sentMac: "Siqilgan videolar Mac'da: {folder}",
    deleteAsk:
      "Siqilgan nusxa telefonda borligini ko'rganingizdan keyin asl nusxalarni o'chiring. Asl videolar Mac'da ham saqlanib qoladi.",
    deleteBtn: "Asl nusxalarni telefondan o'chirish ({n} ta · {size})",
    deleting: "Telefondan o'chirilmoqda…",
    deleted: "Telefondan o'chirildi: {n} ta, bo'shagan joy ~{size}",
    reviewHint: "Ikkala nusxani ochib solishtiring. Yoqmasa — telefonda hech narsa o'zgarmaydi.",
    before: "Asl",
    after: "Siqilgan",
    keepAll: "Yoqmadi",
    confirmPhotos: "Rasmlarda almashtirish",
    confirmSend: "Telefonga yuborish",
    confirmMac: "Tayyor",
    qualityScore: "Sifat {n}/100",
    skipSlomo: "Slow-mo — siqilmadi: {n} ta (sekin qismi buziladi)",
    skipCinematic: "Cinematic — siqilmadi: {n} ta (fokus tahriri yo'qoladi)",
    skipNoSaving: "Sifat saqlangan holda 20% dan kam tejaydi — o'tkazib yuborildi: {n} ta",
    saverNew: "Asl sifat — sifat avtomatik tekshiriladi (HEVC)",
    searching: "Eng mos sifat tanlanmoqda",
    keptNothing: "Telefonda hech narsa o'zgarmadi. Siqilgan nusxalar Mac'da qoldi: {folder}",
  },
  en: {
    title: "Compress {n} videos · {size}",
    intro:
      "Videos are copied to this Mac and compressed here. Originals on the phone are not deleted until you confirm.",
    quality: "Quality",
    saver: "Original look — quality is checked automatically (HEVC)",
    youtube1080: "Downscale to 1080p (H.264)",
    back: "Send back to the phone",
    airdrop: "AirDrop — lands straight in Photos",
    photos: "Replace in Photos — USB, WireShift app (keeps date and albums)",
    photosWorking: "Replacing on the iPhone… allow «Delete» there",
    replaced: "Replaced in Photos: {n}, about {size} freed",
    keptOriginals: "The compressed copies were added to Photos, but deleting the originals was declined.",
    photosFailed: "Couldn't replace in Photos.",
    folder: "USB — into an app folder",
    macOnly: "Don't send back, keep on the Mac",
    noApps: "No app on the phone accepts files",
    effects:
      "Slow-mo and Cinematic videos become plain videos after compression.",
    start: "Compress",
    cancel: "Cancel",
    close: "Close",
    copying: "Copying from the phone",
    encoding: "Compressing",
    step: "{i} / {n} · {name}",
    summary: "Compressed: {n} · {old} → {now} (−{saved})",
    skipped: "No real saving, skipped: {n}",
    failed: "Couldn't compress: {n}",
    nothing: "No video was compressed. Nothing changed on the phone.",
    airdropWait: "Pick your iPhone in the AirDrop window…",
    airdropFailed: "AirDrop didn't send.",
    retryAirdrop: "Open AirDrop again",
    useUsb: "Send over USB",
    sending: "Sending to the phone…",
    sentAirdrop:
      "Sent with AirDrop. Check that the videos showed up in Photos on the phone.",
    sentFolder:
      "On the phone: Files → On My iPhone → {app} → {folder}. There: Select All → Share → Save to Photos.",
    sentMac: "Compressed videos are on the Mac: {folder}",
    deleteAsk:
      "Once you see the compressed copies on the phone, delete the originals. The original videos also stay on the Mac.",
    deleteBtn: "Delete originals from the phone ({n} · {size})",
    deleting: "Deleting from the phone…",
    deleted: "Deleted from the phone: {n}, about {size} freed",
    reviewHint: "Open both copies and compare. If you don't like it, nothing changes on the phone.",
    before: "Original",
    after: "Compressed",
    keepAll: "Keep original",
    confirmPhotos: "Replace in Photos",
    confirmSend: "Send to the phone",
    confirmMac: "Done",
    qualityScore: "Quality {n}/100",
    skipSlomo: "Slow-mo — not compressed: {n} (the slow part would break)",
    skipCinematic: "Cinematic — not compressed: {n} (focus editing would be lost)",
    skipNoSaving: "Saves under 20% at the same look — skipped: {n}",
    saverNew: "Original look — quality is checked automatically (HEVC)",
    searching: "Choosing the best quality",
    keptNothing: "Nothing changed on the phone. Compressed copies stay on the Mac: {folder}",
  },
  ru: {
    title: "Сжать видео: {n} · {size}",
    intro:
      "Видео копируются на Mac и сжимаются здесь. Оригиналы на телефоне не удаляются, пока вы не подтвердите.",
    quality: "Качество",
    saver: "Исходное качество — проверяется автоматически (HEVC)",
    youtube1080: "Уменьшить до 1080p (H.264)",
    back: "Вернуть на телефон",
    airdrop: "AirDrop — сразу в «Фото»",
    photos: "Заменить в «Фото» — USB, приложение WireShift (дата и альбомы сохраняются)",
    photosWorking: "Замена на iPhone… разрешите «Удалить»",
    replaced: "Заменено в «Фото»: {n}, освобождено ~{size}",
    keptOriginals: "Сжатые копии добавлены в «Фото», но удаление оригиналов отклонено.",
    photosFailed: "Не удалось заменить в «Фото».",
    folder: "USB — в папку приложения",
    macOnly: "Не возвращать, оставить на Mac",
    noApps: "На телефоне нет приложения, принимающего файлы",
    effects: "Замедленные и киноэффект-видео после сжатия станут обычными.",
    start: "Сжать",
    cancel: "Отменить",
    close: "Закрыть",
    copying: "Копирование с телефона",
    encoding: "Сжатие",
    step: "{i} / {n} · {name}",
    summary: "Сжато: {n} · {old} → {now} (−{saved})",
    skipped: "Нет выигрыша, пропущено: {n}",
    failed: "Не удалось сжать: {n}",
    nothing: "Ни одно видео не сжато. На телефоне ничего не изменилось.",
    airdropWait: "Выберите iPhone в окне AirDrop…",
    airdropFailed: "AirDrop не отправил файлы.",
    retryAirdrop: "Открыть AirDrop снова",
    useUsb: "Отправить по USB",
    sending: "Отправка на телефон…",
    sentAirdrop:
      "Отправлено через AirDrop. Проверьте, что видео появились в «Фото» на телефоне.",
    sentFolder:
      "На телефоне: Файлы → На iPhone → {app} → {folder}. Там: Выбрать все → Поделиться → Сохранить в Фото.",
    sentMac: "Сжатые видео на Mac: {folder}",
    deleteAsk:
      "Когда увидите сжатые копии на телефоне, удалите оригиналы. Оригиналы также остаются на Mac.",
    deleteBtn: "Удалить оригиналы с телефона ({n} · {size})",
    deleting: "Удаление с телефона…",
    deleted: "Удалено с телефона: {n}, освобождено ~{size}",
    reviewHint: "Откройте обе копии и сравните. Если не понравится — на телефоне ничего не изменится.",
    before: "Оригинал",
    after: "Сжатое",
    keepAll: "Не нравится",
    confirmPhotos: "Заменить в «Фото»",
    confirmSend: "Отправить на телефон",
    confirmMac: "Готово",
    qualityScore: "Качество {n}/100",
    skipSlomo: "Замедленные — не сжаты: {n} (замедление сломается)",
    skipCinematic: "Киноэффект — не сжаты: {n} (правка фокуса пропадёт)",
    skipNoSaving: "Экономия меньше 20% без потери качества — пропущено: {n}",
    saverNew: "Исходное качество — проверяется автоматически (HEVC)",
    searching: "Подбор качества",
    keptNothing: "На телефоне ничего не изменилось. Сжатые копии остались на Mac: {folder}",
  },
});

/** Folder inside the chosen app's Documents on the phone */
const PHONE_FOLDER = "WireShift Compressed";
const PRESETS = ["saver", "youtube1080"] as const;
type Preset = (typeof PRESETS)[number];
type ReturnWay = "photos" | "airdrop" | "folder" | "mac";
type Phase =
  "setup" | "working" | "review" | "kept" | "sending" | "sendFailed" | "sent" | "deleting";

export interface CompressTarget {
  path: string;
  name: string;
  size: number;
}

interface Props {
  targets: CompressTarget[];
  udid: string;
  destinationDir: string;
  onClose: () => void;
  /** originals removed from the phone after the user confirmed */
  onDeleted: (paths: string[], message: string) => void;
}

/** Compress on the Mac, send the result back, then (only on confirm) delete the originals */
export const CompressDialog: React.FC<Props> = ({
  targets,
  udid,
  destinationDir,
  onClose,
  onDeleted,
}) => {
  const t = useT(dict);
  const [phase, setPhase] = useState<Phase>("setup");
  const [preset, setPreset] = useState<Preset>("saver");
  const [way, setWay] = useState<ReturnWay>("airdrop");
  const [apps, setApps] = useState<SharedApp[]>([]);
  const [appId, setAppId] = useState("");
  const [progress, setProgress] = useState<CompressProgress | null>(null);
  const [results, setResults] = useState<CompressItem[]>([]);
  const [sentWay, setSentWay] = useState<ReturnWay>("mac");
  const [error, setError] = useState<string | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const totalBytes = targets.reduce((sum, f) => sum + f.size, 0);
  const done = results.filter((r) => r.status === "done");
  const outputs = done.map((r) => r.output ?? "");
  const oldBytes = done.reduce((sum, r) => sum + r.old_size, 0);
  const newBytes = done.reduce((sum, r) => sum + r.new_size, 0);
  const app = apps.find((a) => a.bundle_id === appId);
  // the WireShift iPhone app can swap the videos inside Photos: offer it first
  const [companion, setCompanion] = useState(false);

  useEffect(() => {
    invoke<CompanionStatus | null>("companion_status", { udid })
      .then((s) => {
        const ok = s?.photos === "authorized";
        setCompanion(ok);
        if (ok) setWay("photos");
      })
      .catch(() => setCompanion(false));
  }, [udid]);

  useEffect(() => {
    invoke<SharedApp[]>("list_shared_apps", { udid })
      .then((list) => {
        setApps(list);
        setAppId(
          (list.find((a) => a.visible_in_files) ?? list[0])?.bundle_id ?? "",
        );
      })
      .catch((e) => console.warn("shared apps", e));
  }, [udid]);

  useEffect(() => {
    const off = listen<CompressProgress>("compress-progress", (e) =>
      setProgress(e.payload),
    );
    return () => {
      off.then((stop) => stop());
    };
  }, []);

  const stopWork = () => {
    const now = phaseRef.current;
    if (now === "working") invoke("cancel_compress").catch(() => {});
    if (now === "sending") invoke("cancel_import").catch(() => {});
    if (now === "deleting") invoke("cancel_phone_delete").catch(() => {});
  };
  const close = () => {
    stopWork();
    onClose();
  };

  const send = async (how: ReturnWay, files: string[]) => {
    setError(null);
    setSentWay(how);
    if (how === "mac") return setPhase("sent");
    setPhase("sending");
    try {
      if (how === "airdrop") {
        const sent = await invoke<boolean>("airdrop_files", { paths: files });
        if (!sent) return setPhase("sendFailed");
      } else {
        await invoke("import_to_iphone", {
          udid,
          bundleId: appId,
          folder: PHONE_FOLDER,
          paths: files,
        });
      }
      setPhase("sent");
    } catch (e) {
      setError(String(e));
      setPhase("sendFailed");
    }
  };

  /** compressed copies go into Photos with the originals' date and albums; originals deleted after one confirm */
  const replaceInPhotos = async (items: CompressItem[]) => {
    setSentWay("photos");
    setPhase("sending");
    try {
      const r = await invoke<{ replaced: { path?: string }[]; kept_originals: boolean }>("companion_replace", {
        udid,
        items: items.map((i) => [i.path, i.output ?? ""]),
      });
      const swapped = r.replaced.map((x) => x.path ?? "").filter(Boolean);
      if (r.kept_originals) return setPhase("sent");
      const freed = items.filter((i) => swapped.includes(i.path)).reduce((sum, i) => sum + i.old_size, 0);
      onDeleted(swapped, t("replaced", { n: swapped.length, size: formatBytes(freed) }));
    } catch (e) {
      setError(`${t("photosFailed")} ${String(e)}`);
      setPhase("sendFailed");
    }
  };

  const start = async () => {
    setError(null);
    setPhase("working");
    try {
      const items = await invoke<CompressItem[]>("compress_videos", {
        udid,
        destinationDir,
        items: targets.map((f) => [f.path, f.size]),
        preset,
      });
      setResults(items);
      const files = items
        .filter((r) => r.status === "done")
        .map((r) => r.output ?? "");
      if (files.length === 0) return setPhase("sent");
      // nothing touches the phone until the user has compared before/after
      setPhase("review");
    } catch (e) {
      setError(String(e));
      setPhase("setup");
    }
  };

  const confirmReview = async () => {
    if (way === "photos") return replaceInPhotos(done);
    await send(way, outputs);
  };
  const preview = (path: string | null) => {
    if (path) invoke("open_video_preview", { path }).catch((e) => setError(String(e)));
  };

  const deleteOriginals = async () => {
    setError(null);
    setPhase("deleting");
    try {
      const r = await invoke<{ deleted: string[] }>("phone_delete_files", {
        udid,
        devicePaths: done.map((d) => d.path),
        sizes: done.map((d) => d.old_size),
      });
      const freed = done
        .filter((d) => r.deleted.includes(d.path))
        .reduce((sum, d) => sum + d.old_size, 0);
      onDeleted(
        r.deleted,
        t("deleted", { n: r.deleted.length, size: formatBytes(freed) }),
      );
    } catch (e) {
      setError(String(e));
      setPhase("sent");
    }
  };

  const busy =
    phase === "working" || phase === "sending" || phase === "deleting";
  const current = progress
    ? targets.find((f) => f.path === progress.path)
    : undefined;
  const skipped = results.filter((r) => r.status === "skipped").length;
  const failed = results.filter((r) => r.status === "failed").length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={() => !busy && close()}
    >
      <div
        className="ws-sheet-in w-[460px] rounded-xl bg-[var(--ws-elevated)] border border-white/10 shadow-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-[14px] font-semibold text-white">
          {t("title", { n: targets.length, size: formatBytes(totalBytes) })}
        </h2>

        {phase === "setup" && (
          <>
            <p className="mt-2 text-[12px] text-[var(--ws-label-2)] leading-snug">
              {t("intro")}
            </p>
            <Legend>{t("quality")}</Legend>
            <div className="ws-group">
              {PRESETS.map((p) => (
                <Choice
                  key={p}
                  name="preset"
                  checked={preset === p}
                  onPick={() => setPreset(p)}
                  label={t(p)}
                />
              ))}
            </div>
            <Legend>{t("back")}</Legend>
            <div className="ws-group">
              <Choice
                name="way"
                checked={way === "airdrop"}
                onPick={() => setWay("airdrop")}
                label={t("airdrop")}
              />
              {companion && (
                <Choice name="way" checked={way === "photos"} onPick={() => setWay("photos")} label={t("photos")} />
              )}
              <Choice
                name="way"
                checked={way === "folder"}
                disabled={apps.length === 0}
                onPick={() => setWay("folder")}
                label={
                  apps.length ? t("folder") : `${t("folder")} · ${t("noApps")}`
                }
              >
                {way === "folder" && (
                  <select
                    className="ws-field text-[13px] mt-1.5 w-full"
                    value={appId}
                    onChange={(e) => setAppId(e.target.value)}
                  >
                    {apps.map((a) => (
                      <option key={a.bundle_id} value={a.bundle_id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                )}
              </Choice>
              <Choice
                name="way"
                checked={way === "mac"}
                onPick={() => setWay("mac")}
                label={t("macOnly")}
              />
            </div>
            <Note>{t("effects")}</Note>
          </>
        )}

        {phase === "working" && (
          <div className="mt-4">
            <div className="text-[12px] text-[var(--ws-label-2)] truncate">
              {progress
                ? `${t(progress.stage === "copy" ? "copying" : progress.fraction < 0.25 ? "searching" : "encoding")} · ${t(
                    "step",
                    {
                      i: progress.index + 1,
                      n: progress.total,
                      name: current?.name ?? "",
                    },
                  )}`
                : t("copying")}
            </div>
            <div className="mt-2 h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[var(--ws-accent)] transition-[width] duration-200"
                style={{ width: `${overallPercent(progress)}%` }}
              />
            </div>
          </div>
        )}

        {phase !== "setup" && phase !== "working" && (
          <div className="mt-3 space-y-1 text-[12px] text-[var(--ws-label-2)]">
            {done.length > 0 ? (
              <div className="flex gap-1.5 text-[var(--ws-label)]">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--ws-green,#30d158)]" />
                {t("summary", {
                  n: done.length,
                  old: formatBytes(oldBytes),
                  now: formatBytes(newBytes),
                  saved: formatBytes(oldBytes - newBytes),
                })}
              </div>
            ) : (
              <div>{t("nothing")}</div>
            )}
            {(["slomo", "cinematic", "no_saving"] as const).map((why) => {
              const n = results.filter((r) => r.status === "skipped" && r.reason === why).length;
              if (!n) return null;
              const key = why === "slomo" ? "skipSlomo" : why === "cinematic" ? "skipCinematic" : "skipNoSaving";
              return <div key={why}>{t(key, { n })}</div>;
            })}
            {skipped - results.filter((r) => r.status === "skipped" && r.reason).length > 0 && (
              <div>{t("skipped", { n: skipped - results.filter((r) => r.status === "skipped" && r.reason).length })}</div>
            )}
            {failed > 0 && (
              <div className="text-[var(--ws-orange)]">
                {t("failed", { n: failed })}
                {results.find((r) => r.error)?.error
                  ? ` — ${results.find((r) => r.error)?.error}`
                  : ""}
              </div>
            )}
          </div>
        )}

        {phase === "review" && (
          <>
            <p className="mt-2 text-[12px] text-[var(--ws-label-2)] leading-snug">{t("reviewHint")}</p>
            <div className="mt-2 ws-group max-h-[240px] overflow-y-auto">
              {done.map((r) => {
                const name = targets.find((f) => f.path === r.path)?.name ?? r.path.split("/").pop();
                const pct = r.old_size ? Math.round((1 - r.new_size / r.old_size) * 100) : 0;
                return (
                  <div key={r.path} className="ws-row">
                    <span className="min-w-0">
                      <span className="block text-[13px] text-[var(--ws-label)] truncate">{name}</span>
                      <span className="block text-[11px] text-[var(--ws-label-2)]">
                        {formatBytes(r.old_size)} → {formatBytes(r.new_size)}{" "}
                        <span className="text-[var(--ws-green,#30d158)]">−{pct}%</span>
                        {r.vmaf != null && (
                          <span className={r.vmaf >= 95 ? "text-[var(--ws-green,#30d158)]" : "text-[var(--ws-orange)]"}>
                            {" · "}
                            {t("qualityScore", { n: Math.round(r.vmaf) })}
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="flex gap-1.5 shrink-0">
                      <button className="ws-btn" onClick={() => preview(r.original)} disabled={!r.original}>
                        <Play className="w-3 h-3" />
                        {t("before")}
                      </button>
                      <button className="ws-btn" onClick={() => preview(r.output)}>
                        <Play className="w-3 h-3" />
                        {t("after")}
                      </button>
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
        {phase === "kept" && (
          <p className="mt-3 text-[12px] text-[var(--ws-label)] leading-snug">
            {t("keptNothing", { folder: `${destinationDir}/Compressed` })}
          </p>
        )}

        {phase === "sending" && (
          <Busy>{sentWay === "airdrop" ? t("airdropWait") : sentWay === "photos" ? t("photosWorking") : t("sending")}</Busy>
        )}
        {phase === "deleting" && <Busy>{t("deleting")}</Busy>}

        {phase === "sendFailed" && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[12px] text-[var(--ws-orange)] mr-auto">
              {sentWay === "photos" ? t("photosFailed") : t("airdropFailed")}
            </span>
            <button className="ws-btn" onClick={() => send("airdrop", outputs)}>
              {t("retryAirdrop")}
            </button>
            {apps.length > 0 && (
              <button
                className="ws-btn"
                onClick={() => send("folder", outputs)}
              >
                {t("useUsb")}
              </button>
            )}
          </div>
        )}

        {phase === "sent" && done.length > 0 && (
          <>
            <p className="mt-3 text-[12px] text-[var(--ws-label)] leading-snug">
              {sentWay === "airdrop" && t("sentAirdrop")}
              {sentWay === "photos" && t("keptOriginals")}
              {sentWay === "folder" &&
                t("sentFolder", { app: app?.name ?? "", folder: PHONE_FOLDER })}
              {sentWay === "mac" &&
                t("sentMac", { folder: `${destinationDir}/Compressed` })}
            </p>
            <Note>{t("deleteAsk")}</Note>
          </>
        )}

        {error && (
          <p className="mt-3 text-[12px] text-[var(--ws-red,#ff453a)]">
            {error}
          </p>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {/* in review "Yoqmadi" already is the way out; a third button would not fit */}
          {phase !== "review" && (
            <button className="ws-btn" onClick={close}>
              {busy || phase === "setup" ? t("cancel") : t("close")}
            </button>
          )}
          {phase === "setup" && (
            <button
              className="ws-btn ws-btn-primary"
              onClick={start}
              disabled={targets.length === 0}
            >
              {t("start")}
            </button>
          )}
          {phase === "review" && (
            <>
              <button className="ws-btn" title={t("reviewHint")} onClick={() => setPhase("kept")}>
                {t("keepAll")}
              </button>
              <button className="ws-btn ws-btn-primary" onClick={confirmReview}>
                {t(way === "photos" ? "confirmPhotos" : way === "mac" ? "confirmMac" : "confirmSend")}
              </button>
            </>
          )}
          {phase === "sent" && done.length > 0 && (
            <button className="ws-btn ws-btn-danger" onClick={deleteOriginals}>
              <Trash2 className="w-3.5 h-3.5" />
              {t("deleteBtn", { n: done.length, size: formatBytes(oldBytes) })}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

/** Whole-job percent: finished files plus the current file's share (copy counts as its first tenth) */
const COPY_SHARE = 0.1;
const overallPercent = (p: CompressProgress | null) => {
  if (!p || p.total === 0) return 0;
  const inFile =
    p.stage === "copy" ? 0 : COPY_SHARE + p.fraction * (1 - COPY_SHARE);
  return Math.round(((p.index + inFile) / p.total) * 100);
};

const Legend: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="mt-4 mb-1.5 text-[11px] uppercase tracking-wide text-[var(--ws-label-3)]">
    {children}
  </div>
);

const Note: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="mt-3 flex gap-2 text-[12px] text-[var(--ws-orange)] leading-snug">
    <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
    <div>{children}</div>
  </div>
);

const Busy: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="mt-3 inline-flex items-center gap-1.5 text-[12px] text-[var(--ws-label-2)]">
    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
    {children}
  </div>
);

const Choice: React.FC<{
  name: string;
  checked: boolean;
  disabled?: boolean;
  onPick: () => void;
  label: string;
  children?: React.ReactNode;
}> = ({ name, checked, disabled, onPick, label, children }) => (
  <label className={`ws-row cursor-default ${disabled ? "opacity-50" : ""}`}>
    <span className="min-w-0 flex-1">
      <span className="block text-[13px] text-[var(--ws-label)]">{label}</span>
      {children}
    </span>
    <input
      type="radio"
      name={name}
      className="w-4 h-4"
      checked={checked}
      disabled={disabled}
      onChange={onPick}
    />
  </label>
);
