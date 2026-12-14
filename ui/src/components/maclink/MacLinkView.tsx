import React, { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  ArrowRight,
  Cable,
  File,
  Folder,
  FolderOpen,
  Loader2,
  Play,
  Plus,
  Square,
  Upload,
  Wifi,
  X,
} from "lucide-react";
import { MacLinkStatus, MacPeer, MacPicked, NetInfo } from "../../types";
import { isSlowBand, NetworkCard } from "./NetworkCard";
import { NameEditor } from "./NameEditor";
import { formatBytes } from "../../utils/format";
import { useFileDrop } from "../../hooks/useFileDrop";
import { PageHeader } from "../PageHeader";
import { MacIcon } from "./MacIcon";
import { ReceiveCard, SendCard } from "./TransferCard";
import { isRecvLive, isSendLive, MacSpeeds } from "./useMacLink";
import { defineDict, useT } from "../../i18n";
const dict = defineDict({
  uz: {
    cable: "Kabel", searching: "Boshqa Mac qidirilmoqda…", visible: "{name} tarmoqda ko'rinib turibdi.",
    searchHint: "Ikkinchi Mac'da ham WireShift ochilib, «Boshlash» bosilgan bo'lishi kerak. Ikkalasi bitta Wi-Fi tarmog'ida yoki Thunderbolt kabel bilan ulangan bo'lsin.",
    rule1: "Ikkala Mac bitta Wi-Fi tarmog'ida (bitta routerda) yoki Thunderbolt kabel bilan ulangan bo'lsin",
    rule2: "Router 2.4 va 5 GHz tarmoq bersa — ikkala Mac'ni ham 5 GHz (…5G) tarmoqqa ulang: 5–10 marta tez",
    rule3: "Ikkala Mac'da WireShift ochiq va «Boshlash» bosilgan bo'lsin",
    rule4: "Birinchi marta «Local Network» ruxsati so'raladi — «Allow» bosing",
    rule5: "Yuborish vaqtida Mac uxlamaydi, lekin noutbuk qopqog'ini yopmang va quvvatga ulang",
    rule6: "Mehmon / jamoat Wi-Fi'larida qurilmalar bir-birini ko'rmasligi mumkin",
    introTitle: "Ikki Mac o'rtasida katta fayllar",
    introDesc: "Wi-Fi orqali istalgan hajmdagi fayl va papkalarni yuboring. File Sharing, parol yoki sozlama kerak emas. Aloqa uzilsa — to'xtagan joyidan davom etadi.",
    start: "Boshlash",
    dropTitle: "Fayl yoki papkalarni shu yerga tashlang", willSendTo: "{name}'ga yuboriladi · hajm cheklanmagan",
    files: "Fayllar…", folder: "Papka…", filesCount: "{n} ta fayl", removeFromList: "Ro'yxatdan olib tashlash",
    addMore: "Yana fayl qo'shish", add: "Qo'shish", clear: "Tozalash", sendTo: "{name}'ga yuborish",
    pickDirTitle: "Yuboriladigan papkalar", pickFilesTitle: "Yuboriladigan fayllar", recvDirTitle: "Qabul qilingan fayllar papkasi",
    thisMac: "Bu Mac", subtitle: "Wi-Fi orqali · sozlamasiz", subtitleCable: "Thunderbolt kabel orqali · sozlamasiz",
    whichMac: "Qaysi Mac'ga yuboramiz?", nearby: "{n} ta Mac yaqinda",
    onlineNote: "Yoqilgan — boshqa Mac'lar sizni ko'radi va yubora oladi", offlineNote: "O'chiq — boshqa Mac'lar sizni ko'rmaydi",
    finishFirst: "Avval yuborishni tugating", hide: "Tarmoqdan yashirinish", stop: "To'xtatish",
    receivedFiles: "Qabul qilingan fayllar", openInFinder: "Finder'da ochish", change: "O'zgartirish…",
    trustedMacs: "Ishonchli Mac'lar", trustedNote: "{names} — so'ramasdan qabul qilinadi", forget: "Unutish",
  },
  en: {
    cable: "Cable", searching: "Looking for another Mac…", visible: "{name} is visible on the network.",
    searchHint: "WireShift must be open on the other Mac with \"Start\" clicked. Both must be on the same Wi-Fi network or joined by a Thunderbolt cable.",
    rule1: "Both Macs must be on the same Wi-Fi network (the same router) or joined by a Thunderbolt cable",
    rule2: "If the router offers 2.4 and 5 GHz networks, connect both Macs to the 5 GHz (…5G) one: 5–10 times faster",
    rule3: "WireShift must be open on both Macs with \"Start\" clicked",
    rule4: "The first time, macOS asks for \"Local Network\" access — click \"Allow\"",
    rule5: "The Mac stays awake while sending, but don't close the laptop lid and keep it plugged in",
    rule6: "On guest or public Wi-Fi, devices may not see each other",
    introTitle: "Large files between two Macs",
    introDesc: "Send files and folders of any size over Wi-Fi. No File Sharing, password or setup needed. If the connection drops, it continues where it stopped.",
    start: "Start",
    dropTitle: "Drop files or folders here", willSendTo: "Will be sent to {name} · no size limit",
    files: "Files…", folder: "Folder…", filesCount: "{n} files", removeFromList: "Remove from list",
    addMore: "Add more files", add: "Add", clear: "Clear", sendTo: "Send to {name}",
    pickDirTitle: "Folders to send", pickFilesTitle: "Files to send", recvDirTitle: "Folder for received files",
    thisMac: "This Mac", subtitle: "Over Wi-Fi · no setup", subtitleCable: "Over Thunderbolt cable · no setup",
    whichMac: "Which Mac to send to?", nearby: "{n} Mac nearby",
    onlineNote: "On — other Macs can see you and send files", offlineNote: "Off — other Macs can't see you",
    finishFirst: "Finish sending first", hide: "Hide from the network", stop: "Stop",
    receivedFiles: "Received files", openInFinder: "Open in Finder", change: "Change…",
    trustedMacs: "Trusted Macs", trustedNote: "{names} — accepted without asking", forget: "Forget",
  },
  ru: {
    cable: "Кабель", searching: "Поиск другого Mac…", visible: "{name} виден в сети.",
    searchHint: "На втором Mac должен быть открыт WireShift с нажатой кнопкой «Начать». Оба должны быть в одной сети Wi-Fi или соединены кабелем Thunderbolt.",
    rule1: "Оба Mac должны быть в одной сети Wi-Fi (на одном роутере) или соединены кабелем Thunderbolt",
    rule2: "Если роутер раздаёт сети 2,4 и 5 ГГц — подключите оба Mac к сети 5 ГГц (…5G): в 5–10 раз быстрее",
    rule3: "На обоих Mac должен быть открыт WireShift с нажатой кнопкой «Начать»",
    rule4: "В первый раз появится запрос «Локальная сеть» — нажмите «Allow»",
    rule5: "Во время отправки Mac не засыпает, но не закрывайте крышку ноутбука и подключите питание",
    rule6: "В гостевых и общественных сетях Wi-Fi устройства могут не видеть друг друга",
    introTitle: "Большие файлы между двумя Mac",
    introDesc: "Отправляйте файлы и папки любого размера по Wi-Fi. Не нужны ни File Sharing, ни пароль, ни настройка. Если связь прервётся, передача продолжится с того же места.",
    start: "Начать",
    dropTitle: "Перетащите сюда файлы или папки", willSendTo: "Будет отправлено на {name} · размер не ограничен",
    files: "Файлы…", folder: "Папка…", filesCount: "Файлов: {n}", removeFromList: "Убрать из списка",
    addMore: "Добавить ещё файлы", add: "Добавить", clear: "Очистить", sendTo: "Отправить на {name}",
    pickDirTitle: "Папки для отправки", pickFilesTitle: "Файлы для отправки", recvDirTitle: "Папка для полученных файлов",
    thisMac: "Этот Mac", subtitle: "По Wi-Fi · без настройки", subtitleCable: "По кабелю Thunderbolt · без настройки",
    whichMac: "На какой Mac отправить?", nearby: "Mac поблизости: {n}",
    onlineNote: "Включено — другие Mac видят вас и могут отправлять файлы", offlineNote: "Выключено — другие Mac вас не видят",
    finishFirst: "Сначала завершите отправку", hide: "Скрыться из сети", stop: "Остановить",
    receivedFiles: "Полученные файлы", openInFinder: "Открыть в Finder", change: "Изменить…",
    trustedMacs: "Доверенные Mac", trustedNote: "{names} — принимаются без запроса", forget: "Забыть",
  },
});
type Key = keyof typeof dict.uz;

import "./maclink.css";

interface Props {
  status: MacLinkStatus | null;
  speeds: MacSpeeds;
  refresh: () => void;
}

const shortDir = (dir: string) => dir.replace(/^\/Users\/[^/]+/, "~");

const call = (cmd: string, args?: Record<string, unknown>) =>
  invoke(cmd, args).catch((e) => {
    console.error(`${cmd} failed:`, e);
    throw e;
  });

// ---------- nearby Macs ----------

const PeerTile: React.FC<{
  peer: MacPeer;
  selected: boolean;
  onSelect: () => void;
}> = ({ peer, selected, onSelect }) => {
  const t = useT(dict);
  return (
  <button
    className={`ws-mac-peer ${selected ? "is-selected" : ""}`}
    onClick={onSelect}
    aria-pressed={selected}
    title={`${peer.name} · ${peer.model}`}
  >
    <MacIcon model={peer.model} size={64} />
    <span className="ws-mac-peer-name">{peer.name}</span>
    <span className={`ws-mac-peer-meta ${isSlowBand(peer.net?.band) ? "is-slow" : ""}`}>
      {peer.cable ? (
        <Cable className="w-3 h-3" />
      ) : (
        <Wifi className="w-3 h-3" />
      )}
      {peer.cable
        ? t("cable")
        : peer.net?.kind === "ethernet"
          ? "Ethernet"
          : (peer.net?.band ?? peer.model)}
    </span>
  </button>
  );
};

const Searching: React.FC<{ myName: string; myModel: string }> = ({
  myName,
  myModel,
}) => {
  const t = useT(dict);
  return (
  <div className="flex flex-col items-center text-center gap-4 py-4">
    <div className="ws-mac-radar">
      <span />
      <span />
      <span />
      <MacIcon model={myModel} size={52} />
    </div>
    <div className="space-y-1.5">
      <h2 className="ws-mac-title">{t("searching")}</h2>
      <p className="text-[13px] text-[var(--ws-label-2)]">
        {t("visible", { name: myName })}
      </p>
    </div>
    <p className="text-[12px] text-[var(--ws-label-3)] max-w-[420px]">
      {t("searchHint")}
    </p>
  </div>
  );
};

// ---------- before "Boshlash" ----------

const RULES: Key[] = ["rule1", "rule2", "rule3", "rule4", "rule5", "rule6"];

const IdleIntro: React.FC<{
  myModel: string;
  starting: boolean;
  error: string | null;
  canStart: boolean;
  onStart: () => void;
}> = ({ myModel, starting, error, canStart, onStart }) => {
  const t = useT(dict);
  return (
  <section className="ws-mac-stage flex flex-col items-center text-center gap-5">
    <div className="ws-mac-pair" aria-hidden>
      <MacIcon model={myModel} size={56} />
      <span className="ws-mac-pair-line" />
      <MacIcon model={myModel.toLowerCase().includes("macbook") ? "Mac mini" : "MacBook Pro"} size={56} />
    </div>
    <div className="space-y-2 max-w-[480px]">
      <h2 className="ws-mac-title">{t("introTitle")}</h2>
      <p className="text-[13px] leading-relaxed text-[var(--ws-label-2)]">
        {t("introDesc")}
      </p>
    </div>
    <ol className="ws-mac-steps max-w-[520px]">
      {RULES.map((r) => (
        <li key={r}>{t(r)}</li>
      ))}
    </ol>
    <button
      className="ws-btn ws-btn-primary ws-btn-large inline-flex items-center gap-2"
      onClick={onStart}
      disabled={starting || !canStart}
      autoFocus
    >
      {starting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
      {t("start")}
    </button>
    {error && <p className="text-[12px] text-[var(--ws-orange)] max-w-[480px]">{error}</p>}
  </section>
  );
};

// ---------- what to send ----------

interface ComposeProps {
  peer: MacPeer;
  items: MacPicked[];
  inspecting: boolean;
  isDragOver: boolean;
  sending: boolean;
  error: string;
  onPick: (dir: boolean) => void;
  onRemove: (path: string) => void;
  onClear: () => void;
  onSend: () => void;
}

const Compose: React.FC<ComposeProps> = ({
  peer,
  items,
  inspecting,
  isDragOver,
  sending,
  error,
  onPick,
  onRemove,
  onClear,
  onSend,
}) => {
  const t = useT(dict);
  const total = items.reduce((a, i) => a + i.size, 0);
  const files = items.reduce((a, i) => a + i.files, 0);

  if (items.length === 0) {
    return (
      <section className={`ws-mac-drop ${isDragOver ? "is-over" : ""}`}>
        <div className="ws-mac-drop-icon">
          {inspecting ? (
            <Loader2 className="w-7 h-7 animate-spin" />
          ) : (
            <Upload className="w-7 h-7" strokeWidth={1.7} />
          )}
        </div>
        <h3 className="text-[15px] font-semibold text-white">
          {t("dropTitle")}
        </h3>
        <p className="text-[12px] text-[var(--ws-label-2)]">
          {t("willSendTo", { name: peer.name })}
        </p>
        <div className="flex gap-2 mt-1">
          <button
            className="ws-btn inline-flex items-center gap-1.5"
            onClick={() => onPick(false)}
          >
            <File className="w-3.5 h-3.5" /> {t("files")}
          </button>
          <button
            className="ws-btn inline-flex items-center gap-1.5"
            onClick={() => onPick(true)}
          >
            <Folder className="w-3.5 h-3.5" /> {t("folder")}
          </button>
        </div>
        {error && (
          <p className="text-[12px] text-[var(--ws-orange)]">{error}</p>
        )}
      </section>
    );
  }

  return (
    <section className={`ws-group ws-mac-list ${isDragOver ? "is-over" : ""}`}>
      <div className="max-h-[260px] overflow-y-auto">
        {items.map((i) => (
          <div key={i.path} className="ws-row !min-h-[44px] group">
            <div className="min-w-0 flex items-center gap-3">
              {i.is_dir ? (
                <Folder
                  className="w-5 h-5 shrink-0 text-[var(--ws-accent)]"
                  strokeWidth={1.7}
                />
              ) : (
                <File
                  className="w-5 h-5 shrink-0 text-[var(--ws-label-2)]"
                  strokeWidth={1.7}
                />
              )}
              <div className="min-w-0">
                <div className="text-[13px] text-white truncate" title={i.path}>
                  {i.name}
                </div>
                <div className="text-[11px] text-[var(--ws-label-3)] tabular-nums">
                  {i.is_dir ? `${t("filesCount", { n: i.files.toLocaleString("ru-RU") })} · ` : ""}
                  {formatBytes(i.size)}
                </div>
              </div>
            </div>
            <button
              className="ws-icon-btn shrink-0 opacity-60 group-hover:opacity-100"
              onClick={() => onRemove(i.path)}
              title={t("removeFromList")}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
      <div className="ws-row border-t border-[var(--ws-separator)] !py-3">
        <div className="flex items-center gap-1">
          <button
            className="ws-btn inline-flex items-center gap-1.5"
            onClick={() => onPick(false)}
            title={t("addMore")}
          >
            <Plus className="w-3.5 h-3.5" /> {t("add")}
          </button>
          <button className="ws-link text-[12px] px-2" onClick={onClear}>
            {t("clear")}
          </button>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[12px] text-[var(--ws-label-2)] tabular-nums">
            {t("filesCount", { n: files.toLocaleString("ru-RU") })} ·{" "}
            <b className="text-white font-semibold">{formatBytes(total)}</b>
          </span>
          <button
            className="ws-btn ws-btn-primary ws-btn-large inline-flex items-center gap-2"
            onClick={onSend}
            disabled={sending || inspecting}
            autoFocus
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
            {t("sendTo", { name: peer.name })}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
      {error && (
        <p className="px-4 pb-3 text-[12px] text-[var(--ws-orange)]">{error}</p>
      )}
    </section>
  );
};

// ---------- page ----------

export const MacLinkView: React.FC<Props> = ({ status, speeds, refresh }) => {
  const t = useT(dict);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [items, setItems] = useState<MacPicked[]>([]);
  const [inspecting, setInspecting] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [net, setNet] = useState<NetInfo | null>(null);
  const [toggling, setToggling] = useState(false);
  const [serviceError, setServiceError] = useState<string | null>(null);

  // network details refresh while this page is open (the Rust side caches ~10 s)
  useEffect(() => {
    let alive = true;
    const load = () =>
      invoke<NetInfo | null>("maclink_network")
        .then((n) => alive && n && setNet(n))
        .catch((e) => console.debug("maclink_network:", e));
    load();
    const id = setInterval(load, 5000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const toggleService = async (on: boolean) => {
    setToggling(true);
    setServiceError(null);
    try {
      await invoke(on ? "maclink_start" : "maclink_stop");
    } catch (e) {
      setServiceError(String(e));
    } finally {
      setToggling(false);
      refresh();
    }
  };

  const peers = status?.peers ?? [];
  const me = status?.me;
  // one Mac nearby -> it is the obvious target
  const selected =
    peers.find((p) => p.id === selectedId) ??
    (peers.length === 1 ? peers[0] : null);
  const send = status?.send ?? null;
  const receive = status?.receive ?? null;
  const sendLive = isSendLive(status);
  // a live transfer knows its real link; before that, a cable-reachable Mac nearby is enough
  const overCable = send?.link
    ? send.link === "cable"
    : receive?.link
      ? receive.link === "cable"
      : (selected?.cable ?? false);

  const addPaths = useCallback(async (paths: string[]) => {
    if (paths.length === 0) return;
    setInspecting(true);
    setError("");
    try {
      const picked = await invoke<MacPicked[]>("maclink_inspect", { paths });
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.path));
        return [...prev, ...picked.filter((p) => !seen.has(p.path))];
      });
    } catch (e) {
      setError(String(e));
    } finally {
      setInspecting(false);
    }
  }, []);
  const isDragOver = useFileDrop((paths) => {
    if (!sendLive) addPaths(paths);
  });

  const pick = async (directory: boolean) => {
    try {
      const picked = await openDialog({
        multiple: true,
        directory,
        title: directory ? t("pickDirTitle") : t("pickFilesTitle"),
      });
      if (picked) addPaths(Array.isArray(picked) ? picked : [picked]);
    } catch (e) {
      console.error("picker error:", e);
    }
  };

  const startSend = async () => {
    if (!selected || items.length === 0) return;
    setStarting(true);
    setError("");
    try {
      await invoke("maclink_send", {
        peerId: selected.id,
        paths: items.map((i) => i.path),
      });
      refresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setStarting(false);
    }
  };

  // a finished send clears the list, so "Yana yuborish" starts fresh
  useEffect(() => {
    if (send?.state === "done") setItems([]);
  }, [send?.state]);

  const closeFinished = () =>
    call("maclink_clear_finished")
      .then(refresh)
      .catch(() => {});

  const pickReceiveDir = async () => {
    try {
      const dir = await openDialog({
        directory: true,
        multiple: false,
        defaultPath: me?.receive_dir,
        title: t("recvDirTitle"),
      });
      if (typeof dir === "string")
        await call("maclink_set_receive_dir", { dir });
      refresh();
    } catch (e) {
      console.error("receive dir:", e);
    }
  };

  const myName = me?.name ?? t("thisMac");
  const myModel = me?.model ?? "Mac";

  return (
    <>
      <PageHeader title="Mac ↔ Mac" subtitle={t(overCable ? "subtitleCable" : "subtitle")} />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[760px] mx-auto px-6 py-6 space-y-5">
          {receive && (
            <ReceiveCard
              receive={receive}
              myName={myName}
              myModel={myModel}
              speed={speeds.recv}
              onCancel={() =>
                call("maclink_cancel_receive")
                  .then(refresh)
                  .catch(() => {})
              }
              onReveal={() => call("maclink_reveal_received").catch(() => {})}
              onClose={closeFinished}
            />
          )}

          {!me?.online && !send ? (
            <IdleIntro
              myModel={myModel}
              starting={toggling || !!me?.starting}
              error={serviceError ?? me?.error ?? null}
              canStart={!!me && net?.kind !== "none"}
              onStart={() => toggleService(true)}
            />
          ) : send ? (
            <SendCard
              send={send}
              myName={myName}
              myModel={myModel}
              speed={speeds.send}
              onPause={(p) => call("maclink_pause", { paused: p }).then(refresh).catch(() => {})}
              onCancel={() => call("maclink_cancel_send").then(refresh).catch(() => {})}
              onRetry={() => call("maclink_retry_send").then(refresh).catch(() => {})}
              onClose={closeFinished}
            />
          ) : (
            <>
              <section className="ws-mac-stage">
                {peers.length === 0 ? (
                  <Searching myName={myName} myModel={myModel} />
                ) : (
                  <>
                    <div className="flex items-baseline justify-between mb-4">
                      <h2 className="ws-mac-title">{t("whichMac")}</h2>
                      <span className="text-[12px] text-[var(--ws-label-3)]">{t("nearby", { n: peers.length })}</span>
                    </div>
                    <div className="flex flex-wrap gap-3">
                      {peers.map((p) => (
                        <PeerTile key={p.id} peer={p} selected={selected?.id === p.id} onSelect={() => setSelectedId(p.id)} />
                      ))}
                    </div>
                  </>
                )}
              </section>

              {selected && (
                <Compose
                  peer={selected}
                  items={items}
                  inspecting={inspecting}
                  isDragOver={isDragOver}
                  sending={starting}
                  error={error}
                  onPick={pick}
                  onRemove={(path) => setItems((prev) => prev.filter((i) => i.path !== path))}
                  onClear={() => setItems([])}
                  onSend={startSend}
                />
              )}
            </>
          )}
          <section className="ws-group">
            <div className="ws-row">
              <div className="min-w-0 flex items-center gap-3">
                <MacIcon
                  model={myModel}
                  size={28}
                  className="text-[var(--ws-label-2)] shrink-0"
                />
                <div className="min-w-0">
                  <NameEditor name={myName} onSaved={refresh} />
                  <div className="text-[11px] text-[var(--ws-label-3)] flex items-center gap-1.5">
                    <span
                      className={`ws-mac-dot ${me?.online ? "is-green" : "is-orange"}`}
                    />
                    {me?.online
                      ? t("onlineNote")
                      : t("offlineNote")}
                  </div>
                </div>
              </div>
              {me?.online ? (
                <button
                  className="ws-btn shrink-0 inline-flex items-center gap-1.5"
                  onClick={() => toggleService(false)}
                  disabled={toggling || isSendLive(status) || isRecvLive(status)}
                  title={isSendLive(status) || isRecvLive(status) ? t("finishFirst") : t("hide")}
                >
                  <Square className="w-3 h-3" /> {t("stop")}
                </button>
              ) : null}
            </div>
            {me?.online && serviceError && (
              <div className="ws-row text-[12px] text-[var(--ws-orange)]">{serviceError}</div>
            )}
            <NetworkCard net={net ?? me?.net ?? null} myName={myName} peer={selected ?? (peers.length === 1 ? peers[0] : null)} />
            <div className="ws-row">
              <div className="min-w-0">
                <div className="text-[13px] text-[var(--ws-label)]">
                  {t("receivedFiles")}
                </div>
                <div
                  className="text-[11px] text-[var(--ws-label-3)] truncate"
                  title={me?.receive_dir}
                >
                  {me ? shortDir(me.receive_dir) : "—"}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  className="ws-icon-btn"
                  title={t("openInFinder")}
                  onClick={() =>
                    me &&
                    call("open_folder_in_finder", {
                      path: me.receive_dir,
                    }).catch(() => {})
                  }
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                </button>
                <button className="ws-btn" onClick={pickReceiveDir}>
                  {t("change")}
                </button>
              </div>
            </div>
            {(status?.trusted.length ?? 0) > 0 && (
              <div className="ws-row">
                <div className="min-w-0">
                  <div className="text-[13px] text-[var(--ws-label)]">
                    {t("trustedMacs")}
                  </div>
                  <div className="text-[11px] text-[var(--ws-label-3)] truncate">
                    {t("trustedNote", { names: status?.trusted.join(", ") ?? "" })}
                  </div>
                </div>
                <button
                  className="ws-btn shrink-0"
                  onClick={() =>
                    call("maclink_forget_trusted")
                      .then(refresh)
                      .catch(() => {})
                  }
                >
                  {t("forget")}
                </button>
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
};
