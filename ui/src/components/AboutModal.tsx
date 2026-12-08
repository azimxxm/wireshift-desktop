import React, { useEffect } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Github,
  Globe,
  Instagram,
  Linkedin,
  Mail,
  Phone,
  Send,
} from "lucide-react";
import { SystemStatus } from "../types";
import { defineDict, useT } from "../i18n";

const dict = defineDict({
  uz: {
    version: "Versiya {v}",
    desc: "iPhone'dan Mac'ga kabel orqali tez ko'chirish va qurilma diagnostikasi.",
    running: "ishlayapti",
    ready: "tayyor",
    notFound: "topilmadi",
    close: "Yopish",
    developer: "Dasturchi",
    name: "Azimjon Abdurasulov",
    role: "iOS va Mac dasturchi",
    contact: "Taklif yoki xato bo'lsa, yozing",
  },
  en: {
    version: "Version {v}",
    desc: "Fast cable transfer from iPhone to Mac and device diagnostics.",
    running: "running",
    ready: "ready",
    notFound: "not found",
    close: "Close",
    developer: "Developer",
    name: "Azimjon Abdurasulov",
    role: "iOS & Mac developer",
    contact: "Ideas or bugs? Get in touch",
  },
  ru: {
    version: "Версия {v}",
    desc: "Быстрая передача с iPhone на Mac по кабелю и диагностика устройства.",
    running: "работает",
    ready: "готово",
    notFound: "не найдено",
    close: "Закрыть",
    developer: "Разработчик",
    name: "Азимжон Абдурасулов",
    role: "iOS и Mac разработчик",
    contact: "Есть идея или ошибка? Напишите",
  },
});

const WEBSITE = "https://azimjondev.uz";
const EMAIL = "azimjondevuz@gmail.com";
const PHONE = "+998 99 409 01 29";

const SOCIALS: { label: string; url: string; icon: React.ElementType }[] = [
  { label: "Telegram", url: "https://t.me/azimjondevuz", icon: Send },
  { label: "Telegram kanal", url: "https://t.me/azimjondasturchi", icon: Send },
  {
    label: "Instagram",
    url: "https://www.instagram.com/azimjondevuz",
    icon: Instagram,
  },
  { label: "GitHub", url: "https://github.com/azimxxm", icon: Github },
  {
    label: "LinkedIn",
    url: "https://www.linkedin.com/in/azimjon-abdurasulov",
    icon: Linkedin,
  },
];

// links open in the default browser / mail / phone app, never inside the webview
const open = (url: string) => {
  openUrl(url).catch((e) => console.debug("Open link error:", e));
};

interface AboutModalProps {
  /** Logo chosen in Settings */
  iconSrc?: string;
  isOpen: boolean;
  onClose: () => void;
  status: SystemStatus | null;
}

export const AboutModal: React.FC<AboutModalProps> = ({
  iconSrc,
  isOpen,
  onClose,
  status,
}) => {
  const t = useT(dict);
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onClose}
    >
      <div
        className="ws-sheet-in w-[340px] rounded-xl bg-[var(--ws-elevated)] border border-white/10 shadow-2xl px-6 pt-7 pb-5 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={iconSrc ?? "/app-icon.png"}
          alt=""
          className="w-16 h-16 mx-auto mb-3 rounded-[14px]"
        />
        <h2 className="text-[15px] font-semibold text-white">WireShift</h2>
        <p className="text-[12px] text-[var(--ws-label-2)] mt-0.5">
          {t("version", { v: status?.version ?? "—" })}
        </p>
        <p className="text-[12px] text-[var(--ws-label-2)] mt-3 leading-relaxed">
          {t("desc")}
        </p>
        <div className="mt-3 text-[11px] text-[var(--ws-label-3)] space-y-0.5">
          <div>usbmuxd: {status?.usbmuxd ? t("running") : t("notFound")}</div>
          <div>
            MobileDevice:{" "}
            {status?.libimobiledevice ? t("ready") : t("notFound")}
          </div>
        </div>

        {/* developer card */}
        <div className="mt-5 rounded-[10px] bg-white/[0.04] border border-white/[0.06] p-3 text-left">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--ws-label-3)] mb-2">
            {t("developer")}
          </div>
          <div className="flex items-center gap-3">
            <div className="w-14 h-14 shrink-0 rounded-full overflow-hidden bg-gradient-to-b from-[#1d2b45] to-[#0f1626] ring-1 ring-white/10">
              <img
                src="/azimjon.png"
                alt={t("name")}
                draggable={false}
                className="w-full h-full object-cover object-top scale-[1.35] origin-top"
              />
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-white truncate">
                {t("name")}
              </div>
              <div className="text-[11px] text-[var(--ws-label-2)] truncate">
                {t("role")}
              </div>
              <button
                className="ws-link text-[11.5px] inline-flex items-center gap-1 mt-0.5"
                onClick={() => open(WEBSITE)}
              >
                <Globe className="w-3 h-3" />
                azimjondev.uz
              </button>
            </div>
          </div>

          <div className="mt-3 pt-3 border-t border-white/[0.06] space-y-1.5 text-[11.5px]">
            <div className="text-[11px] text-[var(--ws-label-3)]">
              {t("contact")}
            </div>
            <button
              className="flex items-center gap-2 text-[var(--ws-label)] hover:text-white"
              onClick={() => open(`mailto:${EMAIL}`)}
            >
              <Mail className="w-3.5 h-3.5 text-[var(--ws-label-2)]" />
              {EMAIL}
            </button>
            <button
              className="flex items-center gap-2 text-[var(--ws-label)] hover:text-white tabular-nums"
              onClick={() => open(`tel:${PHONE.replace(/\s/g, "")}`)}
            >
              <Phone className="w-3.5 h-3.5 text-[var(--ws-label-2)]" />
              {PHONE}
            </button>
          </div>

          <div className="mt-3 flex items-center gap-1.5">
            {SOCIALS.map(({ label, url, icon: Icon }) => (
              <button
                key={url}
                title={label}
                aria-label={label}
                onClick={() => open(url)}
                className="w-8 h-8 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[var(--ws-label)] hover:text-white flex items-center justify-center transition-colors"
              >
                <Icon className="w-4 h-4" />
              </button>
            ))}
          </div>
        </div>

        <button className="ws-btn mt-5 w-full" onClick={onClose} autoFocus>
          {t("close")}
        </button>
        <p className="mt-3 text-[10px] text-[var(--ws-label-3)]">
          © 2026 WireShift · azimjondev.uz
        </p>
      </div>
    </div>
  );
};
