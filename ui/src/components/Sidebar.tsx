import React from "react";
import {
  ArrowLeftRight,
  Activity,
  Sparkles,
  Settings,
  Info,
  RefreshCw,
  Images,
  FolderOpen,
  Gauge,
  Smartphone,
  X,
  Upload,
  Wifi,
  Laptop,
} from "lucide-react";
import { ConnectedDevice } from "../types";
import { titlebarProps } from "../utils/windowDrag";
import { defineDict, useT } from "../i18n";

export type TabId = "transfer" | "import" | "wifi" | "mac" | "media" | "files" | "cable" | "cleanup" | "diagnostics" | "settings";

interface SidebarProps {
  currentTab: TabId;
  setCurrentTab: (tab: TabId) => void;
  onOpenAbout: () => void;
  onRefresh: () => void;
  isRefreshing: boolean;
  devices: ConnectedDevice[];
  activeUdid?: string;
  onSelectDevice: (udid: string) => void;
  isMigrating: boolean;
  progress: number;
  progressLabel: string;
  onCancel: () => void;
  /** page the progress card opens when clicked */
  progressTab: TabId;
}

const dict = defineDict({
  uz: {
    groupTransfer: "Ko'chirish", groupBrowse: "Ko'rish", groupTools: "Asboblar",
    transfer: "Tez eksport", import: "Mac → iPhone", wifi: "Wi-Fi ulashish", mac: "Mac ↔ Mac",
    media: "Galereya", files: "Fayllar", cable: "Kabel testi", cleanup: "Tozalash", diagnostics: "Qurilma holati",
    devices: "Qurilmalar", rescan: "Qayta skanerlash (⌘R)", noDevice: "iPhone ulanmagan",
    stop: "To'xtatish", settings: "Sozlamalar", about: "WireShift haqida",
  },
  en: {
    groupTransfer: "Transfer", groupBrowse: "Browse", groupTools: "Tools",
    transfer: "Quick Export", import: "Mac → iPhone", wifi: "Wi-Fi Share", mac: "Mac ↔ Mac",
    media: "Gallery", files: "Files", cable: "Cable Test", cleanup: "Clean Up", diagnostics: "Device Info",
    devices: "Devices", rescan: "Rescan (⌘R)", noDevice: "No iPhone connected",
    stop: "Stop", settings: "Settings", about: "About WireShift",
  },
  ru: {
    groupTransfer: "Передача", groupBrowse: "Просмотр", groupTools: "Инструменты",
    transfer: "Быстрый экспорт", import: "Mac → iPhone", wifi: "Wi-Fi обмен", mac: "Mac ↔ Mac",
    media: "Галерея", files: "Файлы", cable: "Тест кабеля", cleanup: "Очистка", diagnostics: "Состояние устройства",
    devices: "Устройства", rescan: "Обновить (⌘R)", noDevice: "iPhone не подключён",
    stop: "Остановить", settings: "Настройки", about: "О WireShift",
  },
});
type Key = keyof typeof dict.uz;

type NavItem = {
  id: TabId & Key;
  label?: never;
  icon: React.ElementType;
  shortcut: string;
};

// grouped by what the page does; shortcuts follow this order (⌘1-8)
const NAV_GROUPS: { title: Key; items: NavItem[] }[] = [
  {
    title: "groupTransfer",
    items: [
      { id: "transfer",  icon: ArrowLeftRight, shortcut: "⌘1" },
      { id: "import",  icon: Upload, shortcut: "⌘2" },
      { id: "wifi",  icon: Wifi, shortcut: "⌘3" },
      { id: "mac",  icon: Laptop, shortcut: "⌘4" },
    ],
  },
  {
    title: "groupBrowse",
    items: [
      { id: "media",  icon: Images, shortcut: "⌘5" },
      { id: "files",  icon: FolderOpen, shortcut: "⌘6" },
    ],
  },
  {
    title: "groupTools",
    items: [
      { id: "cable",  icon: Gauge, shortcut: "⌘7" },
      { id: "cleanup",  icon: Sparkles, shortcut: "⌘8" },
      { id: "diagnostics",  icon: Activity, shortcut: "⌘9" },
    ],
  },
];

const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="block px-2 mb-1 text-[11px] font-semibold text-[var(--ws-label-3)]">
    {children}
  </span>
);

const SidebarItem: React.FC<{
  active: boolean;
  onClick: () => void;
  icon: React.ElementType;
  label: string;
  title?: string;
  trailing?: React.ReactNode;
}> = ({ active, onClick, icon: Icon, label, title, trailing }) => (
  <button
    onClick={onClick}
    title={title}
    className={`w-full h-7 flex items-center gap-2 px-2 rounded-md text-[13px] transition-colors ${
      active
        ? "bg-white/[0.13] text-white"
        : "text-[var(--ws-label)] hover:bg-white/[0.06]"
    }`}
  >
    <Icon
      className={`w-4 h-4 shrink-0 ${active ? "text-[var(--ws-accent)]" : "text-[var(--ws-label-2)]"}`}
      strokeWidth={1.8}
    />
    <span className="truncate flex-1 text-left">{label}</span>
    {trailing}
  </button>
);

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  setCurrentTab,
  onOpenAbout,
  onRefresh,
  isRefreshing,
  devices,
  activeUdid,
  onSelectDevice,
  isMigrating,
  progress,
  progressLabel,
  onCancel,
  progressTab,
}) => {
  const t = useT(dict);
  return (
  <aside className="w-[220px] shrink-0 flex flex-col border-r border-black/40 bg-black/[0.12]">
    {/* traffic-light zone, drags the window like a real titlebar */}
    <div {...titlebarProps} className="h-[52px] shrink-0" />

    <nav className="px-2.5 space-y-4">
      {NAV_GROUPS.map((group) => (
        <div key={group.title}>
          <SectionTitle>{t(group.title)}</SectionTitle>
          <div className="space-y-0.5">
            {group.items.map((item) => (
              <SidebarItem
                key={item.id}
                active={currentTab === item.id}
                onClick={() => setCurrentTab(item.id)}
                icon={item.icon}
                label={t(item.id)}
                title={`${t(item.id)} (${item.shortcut})`}
              />
            ))}
          </div>
        </div>
      ))}
    </nav>

    <div className="mt-4 px-2.5">
      <div className="flex items-center justify-between px-2 mb-1">
        <span className="text-[11px] font-semibold text-[var(--ws-label-3)]">
          {t("devices")}
        </span>
        <button
          onClick={onRefresh}
          disabled={isRefreshing}
          title={t("rescan")}
          className="ws-icon-btn !w-5 !h-5"
        >
          <RefreshCw
            className={`w-3 h-3 ${isRefreshing ? "animate-spin" : ""}`}
          />
        </button>
      </div>

      {devices.length === 0 ? (
        <p className="px-2 py-1 text-[12px] text-[var(--ws-label-3)]">
          {t("noDevice")}
        </p>
      ) : (
        <div className="space-y-0.5">
          {devices.map((d) => (
            <SidebarItem
              key={d.udid}
              active={d.udid === activeUdid && currentTab === "diagnostics"}
              onClick={() => {
                onSelectDevice(d.udid);
                setCurrentTab("diagnostics");
              }}
              icon={Smartphone}
              label={d.name || d.marketing_name}
              title={`${d.marketing_name} · iOS ${d.ios_version}`}
              trailing={
                d.battery ? (
                  <span className="text-[11px] tabular-nums text-[var(--ws-label-3)]">
                    {d.battery.charge_percent}%
                  </span>
                ) : null
              }
            />
          ))}
        </div>
      )}
    </div>

    <div className="flex-1" {...titlebarProps} />

    {isMigrating && (
      <div className="mx-2.5 mb-2 p-2.5 rounded-lg bg-white/[0.06] border border-white/[0.06]">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <button
            onClick={() => setCurrentTab(progressTab)}
            className="text-[12px] font-medium text-white truncate text-left"
          >
            {progressLabel}
          </button>
          <button
            onClick={onCancel}
            title={t("stop")}
            className="ws-icon-btn !w-5 !h-5 shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
        <div className="ws-progress">
          <div style={{ width: `${Math.max(progress, 2)}%` }} />
        </div>
      </div>
    )}

    <div className="px-2.5 pb-3 space-y-0.5">
      <SidebarItem
        active={currentTab === "settings"}
        onClick={() => setCurrentTab("settings")}
        icon={Settings}
        label={t("settings")}
        title={`${t("settings")} (⌘,)`}
      />
      <SidebarItem
        active={false}
        onClick={onOpenAbout}
        icon={Info}
        label={t("about")}
      />
    </div>
  </aside>
);
};
