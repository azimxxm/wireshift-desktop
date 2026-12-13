import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertTriangle, Laptop, RefreshCw, Smartphone } from "lucide-react";
import { defineDict, useT } from "../i18n";
import type { CompanionStatus } from "../types";

const dict = defineDict({
  uz: {
    title: "{n} ta faylni o'chirish",
    mac: "Mac'dagi nusxasi",
    macHint:
      "{n} tasi Mac'da saqlangan. Savatga tushadi, Finder'dan qaytarib olish mumkin",
    macNone: "Bularning hech biri Mac'da saqlanmagan",
    phone: "Telefondagi asl fayl",
    phoneHint: "iPhone'ning Rasmlar ilovasidan o'chiriladi",
    phoneWarn: "Telefondan o'chirilgan faylni bu ilova qaytara olmaydi.",
    notSaved:
      "{n} tasi hali Mac'da saqlanmagan — ular butunlay yo'qolishi mumkin.",
    cancel: "Bekor qilish",
    delete: "O'chirish",
    working: "O'chirilmoqda…",
    phoneBusy: "Telefon bilan ulanilmoqda, iPhone qulfini oching",
    companionBusy: "iPhone'da «O'chirish»ga ruxsat bering",
    doneMac: "Savatga tashlandi: {n} ta",
    donePhone: "Telefondan o'chirildi: {n} ta",
    failed: "O'chmadi: {n} ta",
    skip: "Qaytib so'rama — shu tanlov bilan darrov o'chirilsin",
    askAgain: "Keyingi safar so'ra",
  },
  en: {
    title: "Delete {n} files",
    mac: "Copy on this Mac",
    macHint:
      "{n} are saved on the Mac. They go to the Trash and can be put back from Finder",
    macNone: "None of these are saved on the Mac",
    phone: "Original on the iPhone",
    phoneHint: "Removed from the iPhone Photos app",
    phoneWarn: "This app can't bring back files deleted from the phone.",
    notSaved: "{n} are not saved on the Mac yet — they may be lost for good.",
    cancel: "Cancel",
    delete: "Delete",
    working: "Deleting…",
    phoneBusy: "Talking to the phone, unlock your iPhone",
    companionBusy: "Tap «Delete» on the iPhone to allow it",
    doneMac: "Moved to Trash: {n}",
    donePhone: "Deleted from phone: {n}",
    failed: "Not deleted: {n}",
    skip: "Don't ask again — delete right away with this choice",
    askAgain: "Ask next time",
  },
  ru: {
    title: "Удалить файлы: {n}",
    mac: "Копия на этом Mac",
    macHint:
      "{n} сохранены на Mac. Они попадут в Корзину, их можно вернуть через Finder",
    macNone: "Ни один из них не сохранён на Mac",
    phone: "Оригинал на iPhone",
    phoneHint: "Удаляется из приложения «Фото» на iPhone",
    phoneWarn: "Это приложение не сможет вернуть файлы, удалённые с телефона.",
    notSaved: "{n} ещё не сохранены на Mac — они могут пропасть навсегда.",
    cancel: "Отменить",
    delete: "Удалить",
    working: "Удаление…",
    phoneBusy: "Связь с телефоном, разблокируйте iPhone",
    companionBusy: "Разрешите удаление на iPhone",
    doneMac: "В Корзине: {n}",
    donePhone: "Удалено с телефона: {n}",
    failed: "Не удалено: {n}",
    skip: "Больше не спрашивать — удалять сразу с этим выбором",
    askAgain: "Спрашивать снова",
  },
});

export interface DeleteOutcome {
  trashed: string[];
  phoneDeleted: string[];
  message: string;
}

interface Props {
  paths: string[];
  savedPaths: Set<string>;
  udid?: string;
  destinationDir: string;
  /** byte size per device path; lets the phone find files whose folder name differs */
  sizes?: Record<string, number>;
  onClose: () => void;
  onDone: (outcome: DeleteOutcome) => void;
}

const CHOICE_KEY = "ws.delete.choice";
const SKIP_KEY = "ws.delete.skip";
interface Choice {
  mac: boolean;
  phone: boolean;
}
/** last choice; the phone is the default because the Mac copy is usually cleaned up separately */
const loadChoice = (): Choice => {
  try {
    const saved = JSON.parse(localStorage.getItem(CHOICE_KEY) ?? "null");
    if (saved && typeof saved.phone === "boolean") return saved;
  } catch {
    /* broken value: use the default */
  }
  return { mac: false, phone: true };
};

/** Confirm sheet: delete the Mac copy (to Trash), the phone original, or both */
export const DeleteDialog: React.FC<Props> = ({
  paths,
  savedPaths,
  udid,
  destinationDir,
  onClose,
  sizes,
  onDone,
}) => {
  const t = useT(dict);
  const savedCount = paths.filter((p) => savedPaths.has(p)).length;
  const notSaved = paths.length - savedCount;
  const [initial] = useState(loadChoice);
  const [mac, setMac] = useState(initial.mac && savedCount > 0);
  const [phone, setPhone] = useState(initial.phone && !!udid);
  const [skip, setSkip] = useState(() => localStorage.getItem(SKIP_KEY) === "1");
  // "don't ask again" was chosen before: start deleting as soon as the sheet opens
  const [auto] = useState(() => localStorage.getItem(SKIP_KEY) === "1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // the companion app deletes through Photos: the phone asks once, no unlock dance
  const [companion, setCompanion] = useState(false);

  useEffect(() => {
    if (!udid) return;
    invoke<CompanionStatus | null>("companion_status", { udid })
      .then((s) => setCompanion(s?.photos === "authorized"))
      .catch(() => setCompanion(false));
  }, [udid]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (busy) invoke("cancel_phone_delete").catch(() => {});
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const run = async () => {
    localStorage.setItem(CHOICE_KEY, JSON.stringify({ mac, phone }));
    if (skip) localStorage.setItem(SKIP_KEY, "1");
    else localStorage.removeItem(SKIP_KEY);
    setBusy(true);
    setError(null);
    const parts: string[] = [];
    let trashed: string[] = [];
    let phoneDeleted: string[] = [];
    try {
      if (mac && savedCount > 0) {
        const r = await invoke<{ trashed: string[]; missing: string[] }>(
          "trash_saved_files",
          {
            destinationDir,
            devicePaths: paths.filter((p) => savedPaths.has(p)),
          },
        );
        trashed = r.trashed;
        parts.push(t("doneMac", { n: r.trashed.length }));
      }
      if (phone && udid) {
        const r = await invoke<{
          deleted: string[];
          failed: unknown[];
          not_found: string[];
          unsupported: string[];
        }>("phone_delete_files", {
          udid,
          devicePaths: paths,
          sizes: sizes ? paths.map((p) => sizes[p] ?? 0) : null,
        });
        phoneDeleted = r.deleted;
        parts.push(t("donePhone", { n: r.deleted.length }));
        const missed =
          r.failed.length + r.not_found.length + r.unsupported.length;
        if (missed > 0) parts.push(t("failed", { n: missed }));
      }
      onDone({ trashed, phoneDeleted, message: parts.join(" · ") });
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  const nothing = !(mac && savedCount > 0) && !phone;

  const started = React.useRef(false);
  useEffect(() => {
    if (!auto || started.current) return;
    started.current = true;
    if (nothing) {
      // the saved choice does not fit these files (e.g. no phone): ask this time
      localStorage.removeItem(SKIP_KEY);
      setSkip(false);
      return;
    }
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={() => !busy && onClose()}
    >
      <div
        className="ws-sheet-in w-[400px] rounded-xl bg-[var(--ws-elevated)] border border-white/10 shadow-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-[14px] font-semibold text-white">
          {t("title", { n: paths.length })}
        </h2>

        <div className="mt-4 ws-group">
          <Option
            icon={Laptop}
            checked={mac && savedCount > 0}
            disabled={savedCount === 0 || busy}
            onChange={setMac}
            title={t("mac")}
            hint={
              savedCount > 0 ? t("macHint", { n: savedCount }) : t("macNone")
            }
          />
          <Option
            icon={Smartphone}
            checked={phone}
            disabled={!udid || busy}
            onChange={setPhone}
            title={t("phone")}
            hint={t("phoneHint")}
          />
        </div>

        {phone && (
          <div className="mt-3 flex gap-2 text-[12px] text-[var(--ws-orange)] leading-snug">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-px" />
            <div>
              {t("phoneWarn")}
              {notSaved > 0 && (
                <div className="font-medium mt-0.5">
                  {t("notSaved", { n: notSaved })}
                </div>
              )}
            </div>
          </div>
        )}

        <label className="mt-3 flex items-center gap-2 text-[12px] text-[var(--ws-label-2)] cursor-default">
          <input
            type="checkbox"
            className="w-3.5 h-3.5"
            checked={skip}
            disabled={busy}
            onChange={(e) => setSkip(e.target.checked)}
          />
          {t("skip")}
        </label>
        {auto && skip && (
          <button
            className="mt-1 text-[11px] text-[var(--ws-accent,#0a84ff)] hover:underline"
            onClick={() => {
              localStorage.removeItem(SKIP_KEY);
              setSkip(false);
            }}
          >
            {t("askAgain")}
          </button>
        )}

        {error && (
          <p className="mt-3 text-[12px] text-[var(--ws-red,#ff453a)]">
            {error}
          </p>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          {busy && (
            <span className="mr-auto inline-flex items-center gap-1.5 text-[12px] text-[var(--ws-label-2)]">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              {phone ? t(companion ? "companionBusy" : "phoneBusy") : t("working")}
            </span>
          )}
          <button
            className="ws-btn"
            onClick={() => {
              // stop the helper too, otherwise it keeps deleting in the background
              if (busy) invoke("cancel_phone_delete").catch(() => {});
              onClose();
            }}
          >
            {t("cancel")}
          </button>
          <button
            className="ws-btn ws-btn-danger"
            onClick={run}
            disabled={busy || nothing}
          >
            {t("delete")}
          </button>
        </div>
      </div>
    </div>
  );
};

const Option: React.FC<{
  icon: React.ElementType;
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
  title: string;
  hint: string;
}> = ({ icon: Icon, checked, disabled, onChange, title, hint }) => (
  <label className={`ws-row cursor-default ${disabled ? "opacity-50" : ""}`}>
    <span className="flex items-start gap-2.5 min-w-0">
      <Icon className="w-4 h-4 mt-0.5 shrink-0 text-[var(--ws-label-2)]" />
      <span className="min-w-0">
        <span className="block text-[13px] text-[var(--ws-label)]">
          {title}
        </span>
        <span className="block text-[11px] text-[var(--ws-label-2)] mt-0.5">
          {hint}
        </span>
      </span>
    </span>
    <input
      type="checkbox"
      className="w-4 h-4 accent-[var(--ws-red,#ff453a)]"
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
    />
  </label>
);
