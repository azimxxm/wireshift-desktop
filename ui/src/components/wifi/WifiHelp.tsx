import React, { useEffect } from "react";
import { X } from "lucide-react";
import { defineDict, useT } from "../../i18n";
const dict = defineDict({
  uz: {
    ariaLabel: "Wi-Fi orqali ulanish bo'yicha yordam", heading: "Wi-Fi orqali qanday ishlaydi",
    intro: "Mac shu tarmoq ichida kichik sahifa ochadi. Telefon uni Safari'da ochadi — ilova kerak emas, fayllar internetga chiqmaydi.",
    close: "Yopish",
    s1Title: "Bitta Wi-Fi tarmog'i",
    s1: "iPhone va Mac bitta routerga ulangan bo'lsin. «Mehmon» (guest) tarmoqlar va ba'zi ofis Wi-Fi'lari qurilmalarni bir-biridan ajratadi — unda sahifa ochilmaydi. Telefondagi VPN'ni vaqtincha o'chiring.",
    s2Title: "macOS ruxsat so'rasa — «Allow»",
    s2a: "Birinchi marta «WireShift kiruvchi ulanishlarni qabul qilsinmi?» oynasi chiqsa,", s2b: " bosing. Bosilmagan bo'lsa:", s2d: "→ WireShift →",
    s3Title: "QR kodni skanerlang",
    s3: "Kamera ilovasi QR ustidagi sariq havolani ko'rsatadi — bosing, sahifa Safari'da ochiladi. Har ulanishda yangi kalit yaratiladi, eski havola ishlamaydi.",
    s4Title: "Asl sifatda yuborish",
    s4a: "«Rasm va videolar» oynasida", s4b: " ni tanlang, aks holda iPhone videoni «Most Compatible» formatga o'girib yuborishi mumkin. «Fayllar»dan tanlanganlar doim asl holida ketadi. Yuborish tugaguncha telefon ekranini o'chirmang.",
    s5Title: "Mac'dan telefonga",
    s5a: "Fayllarni «Telefonga yuborish ro'yxati»ga torting. Telefonda «Yuklab olish» → fayl", s5b: "ga tushadi; u yerdan", s5c: "bilan «Rasmlar»ga saqlanadi. Rasmni ochib, uzoq bossangiz —",
    s6Title: "Xavfsizlik",
    s6: "Faqat shu tarmoqdagi va QR kalitiga ega qurilma ulanadi. Telefon faqat ro'yxatdagi fayllarni ko'radi. 15 daqiqa ishlatilmasa ulanish o'zi o'chadi.",
    ok: "Tushunarli",
  },
  en: {
    ariaLabel: "Help with Wi-Fi connection", heading: "How Wi-Fi transfer works",
    intro: "The Mac opens a small page on this network. The phone opens it in Safari — no app needed, and files never leave your network.",
    close: "Close",
    s1Title: "One Wi-Fi network",
    s1: "The iPhone and Mac must be on the same router. Guest networks and some office Wi-Fi isolate devices from each other, so the page won't open there. Turn off VPN on the phone for now.",
    s2Title: "If macOS asks for permission, click \"Allow\"",
    s2a: "If a \"Do you want WireShift to accept incoming connections?\" window appears the first time, click", s2b: ". If you missed it:", s2d: "→ WireShift →",
    s3Title: "Scan the QR code",
    s3: "The Camera app shows a yellow link over the QR code — tap it and the page opens in Safari. A new key is created for every connection, so old links stop working.",
    s4Title: "Send in original quality",
    s4a: "In the \"Photos and Videos\" window choose", s4b: ", otherwise the iPhone may convert videos to the \"Most Compatible\" format. Files picked from \"Files\" are always sent as they are. Don't lock the phone screen until sending finishes.",
    s5Title: "Mac to phone",
    s5a: "Drag files into the \"Send to phone\" list. On the phone tap \"Download\" — the file lands in", s5b: "; from there use", s5c: "to save it to Photos. Or open a picture and long-press it —",
    s6Title: "Security",
    s6: "Only devices on this network that have the QR key can connect. The phone only sees files in the list. The connection stops by itself after 15 minutes of inactivity.",
    ok: "Got it",
  },
  ru: {
    ariaLabel: "Справка по подключению через Wi-Fi", heading: "Как работает передача по Wi-Fi",
    intro: "Mac открывает небольшую страницу в этой сети. Телефон открывает её в Safari — приложение не нужно, файлы не уходят в интернет.",
    close: "Закрыть",
    s1Title: "Одна сеть Wi-Fi",
    s1: "iPhone и Mac должны быть подключены к одному роутеру. Гостевые сети и некоторые офисные Wi-Fi изолируют устройства друг от друга — страница там не откроется. Временно отключите VPN на телефоне.",
    s2Title: "Если macOS запросит разрешение — «Allow»",
    s2a: "Если при первом запуске появится окно «Разрешить WireShift входящие подключения?», нажмите", s2b: ". Если не нажали:", s2d: "→ WireShift →",
    s3Title: "Отсканируйте QR-код",
    s3: "Камера покажет жёлтую ссылку над QR-кодом — нажмите, страница откроется в Safari. Для каждого подключения создаётся новый ключ, старая ссылка не работает.",
    s4Title: "Отправка в оригинальном качестве",
    s4a: "В окне «Фото и видео» выберите", s4b: ", иначе iPhone может преобразовать видео в формат «Most Compatible». Файлы, выбранные из «Файлов», всегда уходят без изменений. Не блокируйте экран телефона до конца отправки.",
    s5Title: "С Mac на телефон",
    s5a: "Перетащите файлы в список «Отправка на телефон». На телефоне нажмите «Скачать» — файл попадёт в", s5b: "; оттуда через", s5c: "сохраните его в «Фото». Или откройте фото и удерживайте —",
    s6Title: "Безопасность",
    s6: "Подключиться могут только устройства из этой сети с ключом из QR-кода. Телефон видит только файлы из списка. Через 15 минут без активности соединение закрывается само.",
    ok: "Понятно",
  },
});


const Step: React.FC<{ n: number; title: string; children: React.ReactNode }> = ({ n, title, children }) => (
  <div className="flex gap-3">
    <span className="w-5 h-5 rounded-full bg-[var(--ws-accent)] text-white text-[11px] font-semibold flex items-center justify-center shrink-0 mt-0.5">
      {n}
    </span>
    <div className="min-w-0">
      <div className="text-[13px] font-medium text-white">{title}</div>
      <div className="text-[12px] text-[var(--ws-label-2)] mt-0.5 leading-relaxed">{children}</div>
    </div>
  </div>
);

/** How Wi-Fi transfer works and what to check when the phone can't open the page. */
export const WifiHelp: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
  const t = useT(dict);
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div
        className="ws-sheet-in w-[520px] max-h-[86vh] overflow-y-auto rounded-xl bg-[var(--ws-elevated)] border border-white/10 shadow-2xl p-6"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={t("ariaLabel")}
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-[15px] font-semibold text-white">{t("heading")}</h2>
            <p className="text-[12px] text-[var(--ws-label-2)] mt-0.5">
              {t("intro")}
            </p>
          </div>
          <button className="ws-icon-btn shrink-0" onClick={onClose} title={t("close")}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="space-y-4">
          <Step n={1} title={t("s1Title")}>
            {t("s1")}
          </Step>
          <Step n={2} title={t("s2Title")}>
            {t("s2a")} <b>Allow</b>
            {t("s2b")} <b>System Settings → Network → Firewall → Options</b> {t("s2d")}{" "}
            <b>Allow incoming connections</b>.
          </Step>
          <Step n={3} title={t("s3Title")}>
            {t("s3")}
          </Step>
          <Step n={4} title={t("s4Title")}>
            {t("s4a")} <b>Options → Current</b>
            {t("s4b")}
          </Step>
          <Step n={5} title={t("s5Title")}>
            {t("s5a")} <b>Files → Downloads</b>
            {t("s5b")} <b>Share → Save</b> {t("s5c")} <b>Save to Photos</b>.
          </Step>
          <Step n={6} title={t("s6Title")}>
            {t("s6")}
          </Step>
        </div>
        <button className="ws-btn ws-btn-primary mt-6 w-full" onClick={onClose} autoFocus>
          {t("ok")}
        </button>
      </div>
    </div>
  );
};
