import React, { useState } from "react";
import { Check, Copy, FolderOpen, Loader2, Square, Wifi } from "lucide-react";
import { WifiInfo, WifiStatus } from "../../types";
import { defineDict, useT } from "../../i18n";

const dict = defineDict({
  uz: {
    macOnNet: "Mac tarmoqda ·", phoneSameWifi: "— telefon ham shu Wi-Fi'da bo'lishi kerak",
    noWifi: "Mac hech qanday Wi-Fi tarmog'iga ulanmagan. Wi-Fi'ni yoqing va telefon ulangan tarmoqqa ulang.",
    idleTitle: "iPhone bilan kabelsiz almashing",
    idleDesc: "Tugmani bosing — QR kod chiqadi. iPhone kamerasi bilan skanerlang va rasm, videolarni ikki tomonga yuboring. Telefonga ilova o'rnatish shart emas.",
    connect: "Wi-Fi orqali ulanish",
    waiting: "Telefon kutilmoqda", scanTitle: "QR kodni iPhone kamerasi bilan skanerlang",
    step1: "Kamera ilovasini oching va QR kodga qarating",
    step2: "Chiqqan sariq havolani bosing — sahifa Safari'da ochiladi",
    step3: "«Mac'ga yuborish» yoki «Mac'dan olish»ni tanlang",
    pageClosed: "{name} sahifasi yopildi yoki ekran o'chdi — sahifani qayta oching.",
    connected: "Ulangan", connectedTitle: "{name} ulandi",
    connectedDesc: "Telefondan «Mac'ga yuborish» bilan rasm va videolarni tanlang yoki pastdagi ro'yxatga fayl qo'shing — telefon sahifasida darhol paydo bo'ladi.",
    qrAlt: "Telefon uchun QR kod", copyLink: "Havolani nusxalash", stop: "To'xtatish",
  },
  en: {
    macOnNet: "Mac is on the network ·", phoneSameWifi: "— the phone must be on this Wi-Fi too",
    noWifi: "The Mac isn't connected to any Wi-Fi network. Turn on Wi-Fi and join the network your phone is on.",
    idleTitle: "Transfer wirelessly with your iPhone",
    idleDesc: "Click the button to get a QR code. Scan it with the iPhone camera and send photos and videos both ways. No app needed on the phone.",
    connect: "Connect over Wi-Fi",
    waiting: "Waiting for the phone", scanTitle: "Scan the QR code with the iPhone camera",
    step1: "Open the Camera app and point it at the QR code",
    step2: "Tap the yellow link that appears — the page opens in Safari",
    step3: "Choose \"Send to Mac\" or \"Get from Mac\"",
    pageClosed: "{name} closed the page or the screen turned off — reopen the page.",
    connected: "Connected", connectedTitle: "{name} connected",
    connectedDesc: "On the phone, pick photos and videos with \"Send to Mac\", or add files to the list below — they appear on the phone page instantly.",
    qrAlt: "QR code for the phone", copyLink: "Copy link", stop: "Stop",
  },
  ru: {
    macOnNet: "Mac в сети ·", phoneSameWifi: "— телефон тоже должен быть в этой сети Wi-Fi",
    noWifi: "Mac не подключён ни к одной сети Wi-Fi. Включите Wi-Fi и подключитесь к сети телефона.",
    idleTitle: "Обмен с iPhone без кабеля",
    idleDesc: "Нажмите кнопку — появится QR-код. Отсканируйте его камерой iPhone и отправляйте фото и видео в обе стороны. Приложение на телефон ставить не нужно.",
    connect: "Подключиться по Wi-Fi",
    waiting: "Ожидание телефона", scanTitle: "Отсканируйте QR-код камерой iPhone",
    step1: "Откройте Камеру и наведите её на QR-код",
    step2: "Нажмите жёлтую ссылку — страница откроется в Safari",
    step3: "Выберите «Отправить на Mac» или «Получить с Mac»",
    pageClosed: "{name}: страница закрыта или экран погас — откройте страницу снова.",
    connected: "Подключено", connectedTitle: "{name} подключён",
    connectedDesc: "На телефоне выберите фото и видео через «Отправить на Mac» или добавьте файлы в список ниже — они сразу появятся на странице телефона.",
    qrAlt: "QR-код для телефона", copyLink: "Копировать ссылку", stop: "Остановить",
  },
});


interface IdleProps {
  status: WifiStatus | null;
  starting: boolean;
  error: string;
  onStart: () => void;
}

const NetworkHint: React.FC<{ lanIp: string | null | undefined }> = ({ lanIp }) => {
  const t = useT(dict);
  return lanIp ? (
    <span className="inline-flex items-center gap-2 text-[12px] text-[var(--ws-label-2)]">
      <span className="ws-wifi-dot is-green" />
      {t("macOnNet")} <span className="selectable tabular-nums">{lanIp}</span> {t("phoneSameWifi")}
    </span>
  ) : (
    <span className="inline-flex items-center gap-2 text-[12px] text-[var(--ws-orange)]">
      <span className="ws-wifi-dot is-orange" />
      {t("noWifi")}
    </span>
  );
};

/** Before the server runs: one clear action. */
export const WifiIdleHero: React.FC<IdleProps> = ({ status, starting, error, onStart }) => {
  const t = useT(dict);
  return (
  <section className="ws-wifi-hero is-idle">
    <div className="ws-wifi-orb">
      <Wifi className="w-10 h-10" strokeWidth={1.8} />
    </div>
    <div className="max-w-[440px] space-y-2">
      <h2 className="ws-wifi-title">{t("idleTitle")}</h2>
      <p className="text-[13px] leading-relaxed text-[var(--ws-label-2)]">
        {t("idleDesc")}
      </p>
    </div>
    <button
      className="ws-btn ws-btn-primary ws-btn-large inline-flex items-center gap-2"
      onClick={onStart}
      disabled={starting || status?.lan_ip === null}
      autoFocus
    >
      {starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wifi className="w-4 h-4" />}
      {t("connect")}
    </button>
    {status && <NetworkHint lanIp={status.lan_ip} />}
    {(error || status?.stop_reason) && (
      <p className="text-[12px] text-[var(--ws-orange)] max-w-[480px]">{error || status?.stop_reason}</p>
    )}
  </section>
  );
};

interface LiveProps {
  info: WifiInfo;
  status: WifiStatus | null;
  onStop: () => void;
  onOpenFolder: () => void;
}

const WaitingText: React.FC<{ lastPhone?: string }> = ({ lastPhone }) => {
  const t = useT(dict);
  return (
  <div className="ws-wifi-fade space-y-3">
    <div className="ws-wifi-eyebrow">
      <span className="ws-wifi-dot is-pulse" /> {t("waiting")}
    </div>
    <h2 className="ws-wifi-title">{t("scanTitle")}</h2>
    <ol className="ws-wifi-steps">
      <li>{t("step1")}</li>
      <li>{t("step2")}</li>
      <li>{t("step3")}</li>
    </ol>
    {lastPhone && (
      <p className="text-[12px] text-[var(--ws-label-3)]">
        {t("pageClosed", { name: lastPhone })}
      </p>
    )}
  </div>
  );
};

const ConnectedText: React.FC<{ label: string; ip: string }> = ({ label, ip }) => {
  const t = useT(dict);
  return (
  <div className="ws-wifi-fade space-y-3">
    <div className="ws-wifi-eyebrow text-[var(--ws-green)]">
      <span className="ws-wifi-dot is-green" /> {t("connected")}
    </div>
    <h2 className="ws-wifi-title">{t("connectedTitle", { name: label })}</h2>
    <p className="text-[13px] leading-relaxed text-[var(--ws-label-2)]">
      {t("connectedDesc")}
    </p>
    <p className="text-[11px] text-[var(--ws-label-3)] tabular-nums selectable">{ip}</p>
  </div>
  );
};

/** Server running: QR hero, then a calm "connected" state once the phone opens the page. */
export const WifiLiveHero: React.FC<LiveProps> = ({ info, status, onStop, onOpenFolder }) => {
  const t = useT(dict);
  const [copied, setCopied] = useState(false);
  const phone = status?.phone ?? null;
  const connected = !!phone?.connected;
  const folderName = info.folder.split("/").pop() ?? info.folder;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(info.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch (e) {
      console.error("copy failed:", e);
    }
  };

  return (
    <section className={`ws-wifi-hero ${connected ? "is-connected" : "is-waiting"}`}>
      <div className="ws-wifi-qr-wrap">
        <span className="ws-wifi-ring" />
        <span className="ws-wifi-ring" />
        <span className="ws-wifi-ring" />
        <div className="ws-wifi-qr">
          <img
            src={`data:image/svg+xml;utf8,${encodeURIComponent(info.qr_svg)}`}
            alt={t("qrAlt")}
            draggable={false}
          />
        </div>
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-5">
        {connected && phone ? (
          <ConnectedText key="on" label={phone.label} ip={phone.ip} />
        ) : (
          <WaitingText key="off" lastPhone={phone?.label} />
        )}
        <div className="mt-auto space-y-3">
          <div className="ws-wifi-url">
            <span className="selectable truncate flex-1" title={info.url}>
              {info.url}
            </span>
            <button className="ws-icon-btn shrink-0" onClick={copy} title={t("copyLink")}>
              {copied ? (
                <Check className="w-3.5 h-3.5 text-[var(--ws-green)]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
          <div className="flex items-center justify-between gap-3">
            <button
              className="ws-link text-[12px] inline-flex items-center gap-1.5 min-w-0"
              onClick={onOpenFolder}
              title={info.folder}
            >
              <FolderOpen className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{folderName}</span>
            </button>
            <button className="ws-btn inline-flex items-center gap-1.5 shrink-0" onClick={onStop}>
              <Square className="w-3 h-3" /> {t("stop")}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
