import React, { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { HelpCircle } from "lucide-react";
import { WifiInfo } from "../../types";
import { PageHeader } from "../PageHeader";
import { WifiHelp } from "./WifiHelp";
import { WifiIdleHero, WifiLiveHero } from "./WifiHero";
import { WifiSpeed } from "./WifiSpeed";
import { IncomingList, OutgoingList } from "./WifiLists";
import { useWifiStatus } from "./useWifiStatus";
import { useFileDrop } from "../../hooks/useFileDrop";
import { defineDict, useT } from "../../i18n";
import "./wifi.css";
const dict = defineDict({
  uz: {
    title: "Wi-Fi ulashish", subtitle: "iPhone ↔ Mac · kabelsiz", howItWorks: "Qanday ishlaydi?",
    pickFolder: "Papkani tanlang", pickFiles: "Telefonga yuboriladigan fayllar",
    sameNetwork: "Telefon va Mac bitta Wi-Fi tarmog'ida bo'lishi kerak. Sahifa ochilmasa —",
    whatToDo: "nima qilish kerak?",
  },
  en: {
    title: "Wi-Fi Share", subtitle: "iPhone ↔ Mac · wireless", howItWorks: "How does it work?",
    pickFolder: "Choose a folder", pickFiles: "Files to send to the phone",
    sameNetwork: "The phone and Mac must be on the same Wi-Fi network. If the page won't open —",
    whatToDo: "what to do?",
  },
  ru: {
    title: "Wi-Fi обмен", subtitle: "iPhone ↔ Mac · без кабеля", howItWorks: "Как это работает?",
    pickFolder: "Выберите папку", pickFiles: "Файлы для отправки на телефон",
    sameNetwork: "Телефон и Mac должны быть в одной сети Wi-Fi. Если страница не открывается —",
    whatToDo: "что делать?",
  },
});


interface WifiViewProps {
  /** settings.exportPath; empty = the default export folder */
  exportPath: string;
}

const sessionFolderName = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `Wi-Fi ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}.${pad(d.getMinutes())}`;
};

export const WifiView: React.FC<WifiViewProps> = ({ exportPath }) => {
  const t = useT(dict);
  const { status, speeds, refresh } = useWifiStatus();
  const [info, setInfo] = useState<WifiInfo | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);

  const running = !!status?.running;
  // info only counts for the session that is running now (a slow poll can't wipe it)
  const liveInfo = info && status?.url === info.url ? info : null;
  // coming back to the page while the server runs: get the QR again
  useEffect(() => {
    if (running && !liveInfo) invoke<WifiInfo | null>("wifi_info").then(setInfo).catch(console.debug);
  }, [running, liveInfo]);

  const start = async () => {
    setStarting(true);
    setError("");
    try {
      setInfo(await invoke<WifiInfo>("wifi_start", { exportDir: exportPath, folderName: sessionFolderName() }));
      refresh();
    } catch (e) {
      setError(String(e));
    } finally {
      setStarting(false);
    }
  };

  const stop = async () => {
    try {
      await invoke("wifi_stop");
    } catch (e) {
      console.debug("wifi stop:", e);
    }
    refresh();
  };

  const addPaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      try {
        await invoke("wifi_add_outgoing", { paths });
        refresh();
      } catch (e) {
        console.error("wifi_add_outgoing failed:", e);
      }
    },
    [refresh],
  );
  const isDragOver = useFileDrop(addPaths);

  const pick = async (directory: boolean) => {
    try {
      const picked = await openDialog({
        multiple: true,
        directory,
        title: directory ? t("pickFolder") : t("pickFiles"),
      });
      if (picked) addPaths(Array.isArray(picked) ? picked : [picked]);
    } catch (e) {
      console.error("picker error:", e);
    }
  };

  const callAndRefresh = (cmd: string, args?: Record<string, unknown>) =>
    invoke(cmd, args).then(refresh).catch((e) => console.error(`${cmd} failed:`, e));

  const openFolder = () => {
    const path = liveInfo?.folder ?? status?.folder;
    if (path) invoke("open_folder_in_finder", { path }).catch((e) => console.error("open folder:", e));
  };

  const hasTraffic = !!status && status.received_total + status.sent_total > 0;

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")}>
        <button className="ws-btn inline-flex items-center gap-1.5" onClick={() => setHelpOpen(true)}>
          <HelpCircle className="w-3.5 h-3.5" /> {t("howItWorks")}
        </button>
      </PageHeader>
      <WifiHelp isOpen={helpOpen} onClose={() => setHelpOpen(false)} />

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[760px] mx-auto px-6 py-6 space-y-6">
          {running && liveInfo ? (
            <WifiLiveHero info={liveInfo} status={status} onStop={stop} onOpenFolder={openFolder} />
          ) : (
            <WifiIdleHero status={status} starting={starting} error={error} onStart={start} />
          )}
          {(status?.phone?.connected || hasTraffic) && status && (
            <WifiSpeed speeds={speeds} received={status.received_total} sent={status.sent_total} />
          )}
          <IncomingList
            items={status?.incoming ?? []}
            running={running}
            onCancel={(id) => callAndRefresh("wifi_cancel_upload", { id })}
            onOpenFolder={openFolder}
            onClear={() => callAndRefresh("wifi_clear_history", {})}
          />
          <OutgoingList
            items={status?.outgoing ?? []}
            zips={status?.zips ?? []}
            isDragOver={isDragOver}
            onPickFiles={() => pick(false)}
            onPickFolder={() => pick(true)}
            onRemove={(id) => callAndRefresh("wifi_remove_outgoing", { id })}
            onClear={() => callAndRefresh("wifi_clear_outgoing")}
          />
          {running && (
            <p className="text-[12px] text-[var(--ws-label-3)] text-center">
              {t("sameNetwork")}{" "}
              <button className="ws-link" onClick={() => setHelpOpen(true)}>
                {t("whatToDo")}
              </button>
            </p>
          )}
        </div>
      </div>
    </>
  );
};
