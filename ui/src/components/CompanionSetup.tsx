import React, { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { CheckCircle2, Loader2, RefreshCw, XCircle } from "lucide-react";
import { defineDict, useT } from "../i18n";

const dict = defineDict({
  uz: {
    title: "iPhone uchun WireShift ilovasi",
    reinstallTitle: "iPhone ilovasini qayta o'rnatish",
    intro:
      "Ilova bilan fayllar to'g'ridan-to'g'ri Rasmlarga tushadi, telefondan o'chirish tez ishlaydi, siqilgan videolar aslining o'rniga almashadi.",
    reinstallIntro:
      "Bepul Apple ID imzosi 7 kun ishlaydi. Qayta o'rnatsangiz yana 7 kun ishlaydi, ma'lumotlar o'chmaydi.",
    checking: "Tekshirilmoqda…",
    c_xcode: "Xcode o'rnatilgan",
    f_xcode: "App Store'dan Xcode'ni o'rnating (bepul).",
    c_xcode_ready: "Xcode sozlangan",
    f_xcode_ready: "Xcode'ni bir marta oching va litsenziyani qabul qiling.",
    c_apple_id: "Xcode'da Apple ID",
    f_apple_id: "Xcode → Settings → Accounts → «+» → Apple ID bilan kiring.",
    c_iphone: "iPhone ulangan va ishonchli",
    f_iphone: "Kabel bilan ulang, qulfni oching va «Trust»ni bosing.",
    c_developer_mode: "iPhone'da Developer Mode",
    f_developer_mode:
      "iPhone: Settings → Privacy & Security → Developer Mode → yoqing (telefon qayta yonadi).",
    c_disk: "Mac diskida joy (1,5 GB)",
    f_disk: "Mac diskida kamida 1,5 GB joy bo'shating.",
    appStore: "App Store",
    openXcode: "Xcode'ni ochish",
    recheck: "Qayta tekshirish",
    later: "Keyinroq",
    install: "O'rnatish",
    reinstall: "Qayta o'rnatish",
    close: "Yopish",
    s_build: "Build qilinmoqda… (birinchi marta 1–2 daqiqa)",
    s_install: "iPhone'ga o'rnatilmoqda…",
    s_launch: "Ilova ochilmoqda…",
    doneOpened:
      "O'rnatildi va iPhone'da ochildi. Ilovada «Ruxsat berish» → Full Access ni tanlang.",
    doneTrust:
      "O'rnatildi. Birinchi marta: iPhone → Settings → General → VPN & Device Management → developer → «Trust», keyin WireShift ilovasini oching.",
  },
  en: {
    title: "WireShift app for iPhone",
    reinstallTitle: "Reinstall the iPhone app",
    intro:
      "With the app, files go straight into Photos, deleting from the phone is fast, and compressed videos replace their originals.",
    reinstallIntro:
      "A free Apple ID signature lasts 7 days. Reinstalling gives 7 more days; nothing is lost.",
    checking: "Checking…",
    c_xcode: "Xcode installed",
    f_xcode: "Install Xcode from the App Store (free).",
    c_xcode_ready: "Xcode set up",
    f_xcode_ready: "Open Xcode once and accept the license.",
    c_apple_id: "Apple ID in Xcode",
    f_apple_id:
      "Xcode → Settings → Accounts → «+» → sign in with your Apple ID.",
    c_iphone: "iPhone connected and trusted",
    f_iphone: "Connect the cable, unlock the phone and tap «Trust».",
    c_developer_mode: "Developer Mode on the iPhone",
    f_developer_mode:
      "iPhone: Settings → Privacy & Security → Developer Mode → on (the phone restarts).",
    c_disk: "Free space on the Mac (1.5 GB)",
    f_disk: "Free at least 1.5 GB on the Mac.",
    appStore: "App Store",
    openXcode: "Open Xcode",
    recheck: "Check again",
    later: "Later",
    install: "Install",
    reinstall: "Reinstall",
    close: "Close",
    s_build: "Building… (1–2 minutes the first time)",
    s_install: "Installing on the iPhone…",
    s_launch: "Opening the app…",
    doneOpened:
      "Installed and opened on the iPhone. In the app, tap «Allow» → Full Access.",
    doneTrust:
      "Installed. First time only: iPhone → Settings → General → VPN & Device Management → developer → «Trust», then open WireShift.",
  },
  ru: {
    title: "Приложение WireShift для iPhone",
    reinstallTitle: "Переустановить приложение на iPhone",
    intro:
      "С приложением файлы попадают прямо в «Фото», удаление с телефона работает быстро, сжатые видео заменяют оригиналы.",
    reinstallIntro:
      "Подпись бесплатного Apple ID действует 7 дней. Переустановка даёт ещё 7 дней, данные не теряются.",
    checking: "Проверка…",
    c_xcode: "Xcode установлен",
    f_xcode: "Установите Xcode из App Store (бесплатно).",
    c_xcode_ready: "Xcode настроен",
    f_xcode_ready: "Откройте Xcode один раз и примите лицензию.",
    c_apple_id: "Apple ID в Xcode",
    f_apple_id: "Xcode → Settings → Accounts → «+» → войдите с Apple ID.",
    c_iphone: "iPhone подключён и доверяет Mac",
    f_iphone: "Подключите кабель, разблокируйте телефон и нажмите «Доверять».",
    c_developer_mode: "Режим разработчика на iPhone",
    f_developer_mode:
      "iPhone: Настройки → Конфиденциальность и безопасность → Режим разработчика → вкл. (перезагрузка).",
    c_disk: "Место на Mac (1,5 ГБ)",
    f_disk: "Освободите на Mac не меньше 1,5 ГБ.",
    appStore: "App Store",
    openXcode: "Открыть Xcode",
    recheck: "Проверить снова",
    later: "Позже",
    install: "Установить",
    reinstall: "Переустановить",
    close: "Закрыть",
    s_build: "Сборка… (первый раз 1–2 минуты)",
    s_install: "Установка на iPhone…",
    s_launch: "Открытие приложения…",
    doneOpened:
      "Установлено и открыто на iPhone. В приложении нажмите «Разрешить» → Полный доступ.",
    doneTrust:
      "Установлено. Только в первый раз: iPhone → Настройки → Основные → VPN и управление устройством → разработчик → «Доверять», затем откройте WireShift.",
  },
});

type CheckId =
  "xcode" | "xcode_ready" | "apple_id" | "iphone" | "developer_mode" | "disk";
interface Check {
  id: CheckId;
  ok: boolean;
  detail: string | null;
}
interface Checklist {
  checks: Check[];
  installed: boolean;
  ready: boolean;
}

/** Fix button per failed check: what to open */
const FIX_TARGET: Partial<Record<CheckId, "appstore" | "xcode">> = {
  xcode: "appstore",
  xcode_ready: "xcode",
  apple_id: "xcode",
};

interface Props {
  udid: string;
  /** already installed: the free signature is running out */
  reinstall: boolean;
  onClose: () => void;
  /** installed (and maybe opened): the parent re-checks the app state */
  onInstalled: () => void;
}

/** Checklist of what a free-Apple-ID install needs; Install is enabled only when every row is ✓ */
export const CompanionSetup: React.FC<Props> = ({
  udid,
  reinstall,
  onClose,
  onInstalled,
}) => {
  const t = useT(dict);
  const [list, setList] = useState<Checklist | null>(null);
  const [checking, setChecking] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [done, setDone] = useState<"opened" | "trust" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const check = useCallback(async () => {
    setChecking(true);
    try {
      setList(await invoke<Checklist>("companion_checklist", { udid }));
    } catch (e) {
      setError(String(e));
    } finally {
      setChecking(false);
    }
  }, [udid]);

  useEffect(() => {
    check();
  }, [check]);

  useEffect(() => {
    const off = listen<string>("companion-install", (e) => setStage(e.payload));
    return () => {
      off.then((stop) => stop());
    };
  }, []);

  const install = async () => {
    setError(null);
    setStage("build");
    try {
      const r = await invoke<{ launched: boolean }>("companion_install", {
        udid,
      });
      setDone(r.launched ? "opened" : "trust");
      onInstalled();
    } catch (e) {
      setError(String(e));
      check();
    } finally {
      setStage(null);
    }
  };

  const busy = stage !== null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={() => !busy && onClose()}
    >
      <div
        className="ws-sheet-in w-[470px] rounded-xl bg-[var(--ws-elevated)] border border-white/10 shadow-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-[14px] font-semibold text-white">
          {t(reinstall ? "reinstallTitle" : "title")}
        </h2>
        <p className="mt-1.5 text-[12px] text-[var(--ws-label-2)] leading-snug">
          {t(reinstall ? "reinstallIntro" : "intro")}
        </p>

        <div className="mt-4 ws-group">
          {!list ? (
            <div className="ws-row text-[12px] text-[var(--ws-label-2)]">
              <span className="inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                {t("checking")}
              </span>
            </div>
          ) : (
            list.checks.map((c) => (
              <div key={c.id} className="ws-row items-start">
                <span className="flex items-start gap-2.5 min-w-0">
                  {c.ok ? (
                    <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[var(--ws-green,#30d158)]" />
                  ) : (
                    <XCircle className="w-4 h-4 mt-0.5 shrink-0 text-[var(--ws-red,#ff453a)]" />
                  )}
                  <span className="min-w-0">
                    <span className="block text-[13px] text-[var(--ws-label)]">
                      {t(`c_${c.id}`)}
                      {c.ok && c.detail && c.id !== "xcode" && (
                        <span className="text-[var(--ws-label-3)]">
                          {" "}
                          · {c.detail}
                        </span>
                      )}
                    </span>
                    {!c.ok && (
                      <span className="block text-[11px] text-[var(--ws-orange)] mt-0.5 leading-snug">
                        {t(`f_${c.id}`)}
                      </span>
                    )}
                  </span>
                </span>
                {!c.ok && FIX_TARGET[c.id] && (
                  <button
                    className="ws-btn shrink-0"
                    onClick={() =>
                      invoke("companion_open_help", {
                        target: FIX_TARGET[c.id],
                      }).catch(console.warn)
                    }
                  >
                    {FIX_TARGET[c.id] === "appstore"
                      ? t("appStore")
                      : t("openXcode")}
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        {busy && (
          <div className="mt-3 inline-flex items-center gap-1.5 text-[12px] text-[var(--ws-label-2)]">
            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            {t(`s_${stage}` as "s_build")}
          </div>
        )}
        {done && (
          <p className="mt-3 text-[12px] text-[var(--ws-green,#30d158)] leading-snug">
            {t(done === "opened" ? "doneOpened" : "doneTrust")}
          </p>
        )}
        {error && (
          <p className="mt-3 text-[12px] text-[var(--ws-red,#ff453a)] leading-snug">
            {error}
          </p>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          {!done && (
            <button
              className="ws-btn mr-auto"
              onClick={check}
              disabled={busy || checking}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`}
              />
              {t("recheck")}
            </button>
          )}
          <button className="ws-btn" onClick={onClose} disabled={busy}>
            {done ? t("close") : t("later")}
          </button>
          {!done && (
            <button
              className="ws-btn ws-btn-primary"
              onClick={install}
              disabled={busy || !list?.ready}
            >
              {t(reinstall || list?.installed ? "reinstall" : "install")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
