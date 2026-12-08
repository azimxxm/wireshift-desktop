import React, { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import { defineDict, useT } from "../i18n";

const dict = defineDict({
  uz: {
    ariaLabel: "iPhone'ga yuborish bo'yicha yordam", close: "Yopish",
    title: "Fayllar iPhone'ga qanday tushadi",
    intro: "iOS tashqi dasturga «Rasmlar»ga to'g'ridan-to'g'ri yozishga ruxsat bermaydi. Shuning uchun fayllar telefondagi ilova papkasiga tushadi, «Rasmlar»ga esa o'zingiz bir bosishda saqlaysiz.",
    selectedApp: "Tanlangan ilova", failedFolder: "papka yarata olmadi:",
    checkSteps: "Quyidagi 1–2 qadamni tekshiring va qayta yuboring.",
    st1: "To'g'ri ilovani tanlang",
    st1a: "Ro'yxatdagi ilova telefonda", st1b: "ichida o'z papkasiga ega bo'lishi kerak. Eng ishonchlisi —", st1c: "(bepul, App Store). «Files'da ko'rinmaydi» deb belgilanganlari mos emas. VPN, brauzer yoki reklama ilovalari ba'zan papkani yopib qo'yadi — boshqasini tanlang.",
    st2: "Ilovani telefonda bir marta oching",
    st2a: "Yangi o'rnatilgan ilova papkasi birinchi ochilgandan keyin paydo bo'ladi. Ilovani oching, yoping, keyin WireShift'da ↻ tugmasini bosib ro'yxatni yangilang. Telefon ekrani ochiq va «Ishonish» bosilgan bo'lsin.",
    st3: "Mac'dan yuboring",
    st3a: "Fayllarni torting yoki «Fayl qo'shish…» bilan tanlang, papka nomini qoldiring va", st3b: "ni bosing. Hamma fayllar bitta yangi papkaga tushadi — telefondagi hech narsa o'chirilmaydi.",
    sendBtn: "iPhone'ga yuborish",
    st4: "Telefonda papkani toping", st4app: "ilova nomi", st4folder: "papkasi.",
    st4pre: "", st4from: "ilovasi → pastdan", st4folderWord: "WireShift …",
    st5: "«Rasmlar»ga saqlang",
    st5a: "Yuqori o'ngdagi", st5b: "→ pastdagi", st5c: ". Rasm va videolar galereyaga tushadi, sanasi va sifati saqlanadi.",
    st6: "Joyni bo'shating (ixtiyoriy)",
    st6a: "Saqlangandan keyin Files'dagi WireShift papkasini o'chirsangiz bo'ladi — aks holda fayllar ikki marta joy egallaydi.",
    ok: "Tushunarli",
  },
  en: {
    ariaLabel: "Help with sending to iPhone", close: "Close",
    title: "How files reach your iPhone",
    intro: "iOS doesn't let third-party apps write directly to Photos. Files land in an app folder on the iPhone instead, and you save them to Photos yourself in one tap.",
    selectedApp: "The selected app", failedFolder: "couldn't create the folder:",
    checkSteps: "Check steps 1–2 below and send again.",
    st1: "Pick the right app",
    st1a: "The app in the list must have its own folder under", st1b: "on your iPhone. The most reliable choice is", st1c: "(free, App Store). Apps marked “not visible in Files” won't work. VPN, browser or ad apps sometimes block the folder — pick another one.",
    st2: "Open the app on your iPhone once",
    st2a: "A newly installed app's folder appears only after it has been opened once. Open the app, close it, then tap ↻ in WireShift to refresh the list. Keep the iPhone unlocked and “Trust” accepted.",
    st3: "Send from your Mac",
    st3a: "Drag in your files or choose them with “Add File…”, keep the folder name and click", st3b: ". All files go into one new folder — nothing on the iPhone is deleted.",
    sendBtn: "Send to iPhone",
    st4: "Find the folder on your iPhone", st4app: "app name", st4folder: "folder.",
    st4pre: "Open the ", st4from: "app → at the bottom,", st4folderWord: "WireShift …",
    st5: "Save to Photos",
    st5a: "Tap", st5b: "→ then", st5c: ". Photos and videos go to your library with their date and quality intact.",
    st6: "Free up space (optional)",
    st6a: "After saving, you can delete the WireShift folder in Files — otherwise the files take up space twice.",
    ok: "Got It",
  },
  ru: {
    ariaLabel: "Справка по отправке на iPhone", close: "Закрыть",
    title: "Как файлы попадают на iPhone",
    intro: "iOS не позволяет сторонним программам писать прямо в «Фото». Поэтому файлы попадают в папку приложения на iPhone, а в «Фото» вы сохраняете их сами одним нажатием.",
    selectedApp: "Выбранное приложение", failedFolder: "не смогло создать папку:",
    checkSteps: "Проверьте шаги 1–2 ниже и отправьте снова.",
    st1: "Выберите подходящее приложение",
    st1a: "У приложения из списка должна быть своя папка в", st1b: "на iPhone. Надёжнее всего", st1c: "(бесплатно, App Store). Приложения с пометкой «не видно в Files» не подходят. VPN, браузеры и рекламные приложения иногда блокируют папку — выберите другое.",
    st2: "Один раз откройте приложение на iPhone",
    st2a: "Папка нового приложения появляется только после первого запуска. Откройте приложение, закройте, затем нажмите ↻ в WireShift, чтобы обновить список. Экран iPhone должен быть разблокирован, а «Доверять» нажато.",
    st3: "Отправьте с Mac",
    st3a: "Перетащите файлы или выберите их через «Добавить файл…», оставьте имя папки и нажмите", st3b: ". Все файлы попадут в одну новую папку — ничего на iPhone не удаляется.",
    sendBtn: "Отправить на iPhone",
    st4: "Найдите папку на iPhone", st4app: "имя приложения", st4folder: "папка.",
    st4pre: "Откройте приложение ", st4from: "→ внизу", st4folderWord: "WireShift …",
    st5: "Сохраните в «Фото»",
    st5a: "Нажмите", st5b: "→ затем", st5c: ". Фото и видео попадут в медиатеку с сохранением даты и качества.",
    st6: "Освободите место (по желанию)",
    st6a: "После сохранения папку WireShift в Files можно удалить — иначе файлы займут место дважды.",
    ok: "Понятно",
  },
});

interface ImportHelpProps {
  isOpen: boolean;
  onClose: () => void;
  /** set when the help was opened by a failed send */
  errorText?: string;
  appName?: string;
}

const Step: React.FC<{
  n: number;
  title: string;
  children: React.ReactNode;
}> = ({ n, title, children }) => (
  <div className="flex gap-3">
    <span className="w-5 h-5 rounded-full bg-[var(--ws-accent)] text-white text-[11px] font-semibold flex items-center justify-center shrink-0 mt-0.5">
      {n}
    </span>
    <div className="min-w-0">
      <div className="text-[13px] font-medium text-white">{title}</div>
      <div className="text-[12px] text-[var(--ws-label-2)] mt-0.5 leading-relaxed">
        {children}
      </div>
    </div>
  </div>
);

/** How Mac -> iPhone works and what to do when the phone refuses the folder. */
export const ImportHelp: React.FC<ImportHelpProps> = ({
  isOpen,
  onClose,
  errorText,
  appName,
}) => {
  const t = useT(dict);
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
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
        className="ws-sheet-in w-[520px] max-h-[86vh] overflow-y-auto rounded-xl bg-[var(--ws-elevated)] border border-white/10 shadow-2xl p-6"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={t("ariaLabel")}
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-[15px] font-semibold text-white">
              {t("title")}
            </h2>
            <p className="text-[12px] text-[var(--ws-label-2)] mt-0.5">
              {t("intro")}
            </p>
          </div>
          <button
            className="ws-icon-btn shrink-0"
            onClick={onClose}
            title={t("close")}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {errorText && (
          <div className="mb-4 p-3 rounded-lg bg-[var(--ws-red)]/10 border border-[var(--ws-red)]/30 flex gap-2">
            <AlertTriangle className="w-4 h-4 text-[var(--ws-red)] shrink-0 mt-0.5" />
            <div className="text-[12px] text-[var(--ws-label)]">
              <b>{appName ?? t("selectedApp")}</b> {t("failedFolder")}{" "}
              {errorText}
              <div className="text-[var(--ws-label-2)] mt-1">
                {t("checkSteps")}
              </div>
            </div>
          </div>
        )}

        <div className="space-y-4">
          <Step n={1} title={t("st1")}>
            {t("st1a")} <b>Files → On My iPhone</b> {t("st1b")} <b>VLC</b>{" "}
            {t("st1c")}
          </Step>
          <Step n={2} title={t("st2")}>
            {t("st2a")}
          </Step>
          <Step n={3} title={t("st3")}>
            {t("st3a")} <b>{t("sendBtn")}</b>
            {t("st3b")}
          </Step>
          <Step n={4} title={t("st4")}>
            {t("st4pre")}<b>Files</b> {t("st4from")} <b>Browse</b> → <b>On My iPhone</b> →{" "}
            <b>{appName ?? t("st4app")}</b> → <b>{t("st4folderWord")}</b> {t("st4folder")}
          </Step>
          <Step n={5} title={t("st5")}>
            {t("st5a")} <b>⋯</b> → <b>Select</b> → <b>Select All</b> → <b>Share</b>{" "}
            {t("st5b")} <b>Save N Items</b>
            {t("st5c")}
          </Step>
          <Step n={6} title={t("st6")}>
            {t("st6a")}
          </Step>
        </div>

        <button
          className="ws-btn ws-btn-primary mt-6 w-full"
          onClick={onClose}
          autoFocus
        >
          {t("ok")}
        </button>
      </div>
    </div>
  );
};
