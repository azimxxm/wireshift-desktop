import React from "react";
import { invoke } from "@tauri-apps/api/core";
import { AlertTriangle, Cable, Settings2, Wifi, WifiOff } from "lucide-react";
import { MacPeer, NetInfo, PeerNet } from "../../types";
import { defineDict, fill, getLang, useT } from "../../i18n";
const dict = defineDict({
  uz: {
    sigExcellent: "Signal a'lo", sigGood: "Signal yaxshi", sigFair: "Signal o'rtacha",
    sigWeak: "Signal zaif — routerga yaqinroq o'tiring",
    ethernet: "Ethernet (kabel)", noNetwork: "Tarmoqsiz", channel: "kanal {n}",
    checking: "Tarmoq tekshirilmoqda…", notConnected: "{name} hech qanday tarmoqqa ulanmagan. Wi-Fi'ni yoqing.",
    ethernetBest: "Ethernet (kabel) — eng barqaror", wifiNetwork: "Wi-Fi tarmog'i",
    ssidHidden: "· nomini macOS yashiradi", approx: "taxminiy · 70 GB ≈ {n} daq",
    noInfo: "ma'lumot yo'q",
    slowPre: "{name}", slowPost: "'da — bu sekin (~5–10 MB/s). Routeringizda ikkinchi, odatda «…5G» nomli tarmoq bor: ikkala Mac'ni ham o'shanga ulang.",
    wifiSettings: "Wi-Fi sozlamalari",
    cableTitle: "Thunderbolt kabel — eng tez", cableNote: "{name} bilan to'g'ridan-to'g'ri · fayllar kabel orqali ketadi",
    diffChannel: "Ikki Mac har xil kanalda ({a} va {b}) — ehtimol routerning har xil tarmoqlarida. Ikkalasini ham 5G tarmoqqa ulang.",
  },
  en: {
    sigExcellent: "Excellent signal", sigGood: "Good signal", sigFair: "Fair signal",
    sigWeak: "Weak signal — move closer to the router",
    ethernet: "Ethernet (cable)", noNetwork: "No network", channel: "channel {n}",
    checking: "Checking network…", notConnected: "{name} isn't connected to any network. Turn on Wi-Fi.",
    ethernetBest: "Ethernet (cable) — most stable", wifiNetwork: "Wi-Fi network",
    ssidHidden: "· macOS hides the name", approx: "estimate · 70 GB ≈ {n} min",
    noInfo: "no info",
    slowPre: "{name} is on", slowPost: " — that's slow (~5–10 MB/s). Your router usually has a second network, often named \"…5G\": connect both Macs to it.",
    wifiSettings: "Wi-Fi Settings",
    cableTitle: "Thunderbolt cable — fastest", cableNote: "Direct to {name} · files go over the cable",
    diffChannel: "The two Macs are on different channels ({a} and {b}) — probably different networks of the router. Connect both to the 5G network.",
  },
  ru: {
    sigExcellent: "Отличный сигнал", sigGood: "Хороший сигнал", sigFair: "Средний сигнал",
    sigWeak: "Слабый сигнал — подойдите ближе к роутеру",
    ethernet: "Ethernet (кабель)", noNetwork: "Нет сети", channel: "канал {n}",
    checking: "Проверка сети…", notConnected: "{name} не подключён ни к одной сети. Включите Wi-Fi.",
    ethernetBest: "Ethernet (кабель) — самое стабильное", wifiNetwork: "Сеть Wi-Fi",
    ssidHidden: "· имя скрыто macOS", approx: "примерно · 70 ГБ ≈ {n} мин",
    noInfo: "нет данных",
    slowPre: "{name} работает на", slowPost: " — это медленно (~5–10 МБ/с). У роутера обычно есть вторая сеть, чаще всего с именем «…5G»: подключите оба Mac к ней.",
    wifiSettings: "Настройки Wi-Fi",
    cableTitle: "Кабель Thunderbolt — быстрее всего", cableNote: "Напрямую с {name} · файлы идут по кабелю",
    diffChannel: "Два Mac на разных каналах ({a} и {b}) — вероятно, в разных сетях роутера. Подключите оба к сети 5G.",
  },
});
type Key = keyof typeof dict.uz;
// plain helpers (signalLabel, netSummary) have no hook: read the current language directly
const tr = (key: Key, vars?: Record<string, string | number>) => fill(dict[getLang()][key], vars);


/** Real file speed is roughly half the Wi-Fi link rate (radio overhead, both directions share the air) */
export const estimateMBps = (rateMbps: number | null | undefined) =>
  rateMbps ? Math.round((rateMbps * 0.5) / 8) : null;

const signalLabel = (dbm: number | null) => {
  if (dbm === null) return null;
  if (dbm >= -55) return { text: tr("sigExcellent"), tone: "good" };
  if (dbm >= -67) return { text: tr("sigGood"), tone: "good" };
  if (dbm >= -75) return { text: tr("sigFair"), tone: "warn" };
  return { text: tr("sigWeak"), tone: "warn" };
};

export const isSlowBand = (band: string | null | undefined) =>
  !!band && band.startsWith("2.4");

const Chip: React.FC<{
  tone?: "good" | "warn" | "plain";
  children: React.ReactNode;
}> = ({ tone = "plain", children }) => (
  <span className={`ws-mac-chip is-${tone}`}>{children}</span>
);

/** One line describing a network: "Wi-Fi · 5 GHz · kanal 44 · 720 Mbit/s" */
export const netSummary = (n: PeerNet | NetInfo | null | undefined) => {
  if (!n) return null;
  if (n.kind === "ethernet") return tr("ethernet");
  if (n.kind !== "wifi") return tr("noNetwork");
  return [
    "Wi-Fi",
    n.band,
    n.channel && tr("channel", { n: n.channel }),
    n.rate_mbps && `${n.rate_mbps} Mbit/s`,
  ]
    .filter(Boolean)
    .join(" · ");
};

interface Props {
  net: NetInfo | null;
  myName: string;
  /** the selected / only other Mac, to compare bands */
  peer?: MacPeer | null;
}

/** Which network this Mac is on, how fast it is, and what to fix when it is slow */
export const NetworkCard: React.FC<Props> = ({ net, myName, peer }) => {
  const t = useT(dict);
  if (!net) {
    return (
      <div className="ws-row">
        <span className="text-[12px] text-[var(--ws-label-3)]">
          {t("checking")}
        </span>
      </div>
    );
  }

  if (net.kind === "none") {
    return (
      <div className="ws-row">
        <div className="flex items-center gap-3 text-[13px] text-[var(--ws-red)]">
          <WifiOff className="w-4 h-4" /> {t("notConnected", { name: myName })}
        </div>
      </div>
    );
  }

  const signal = signalLabel(net.signal_dbm);
  // a cable to the peer beats any Wi-Fi advice: transfers go over it
  const cable = !!peer?.cable;
  const slowHere = isSlowBand(net.band);
  const peerNet = peer?.net;
  const slowThere = isSlowBand(peerNet?.band);
  const differentChannel =
    net.kind === "wifi" &&
    peerNet?.kind === "wifi" &&
    !!net.channel &&
    !!peerNet.channel &&
    net.channel !== peerNet.channel;
  // the pair is only as fast as the slower Mac
  const rates = [net.rate_mbps, peerNet?.rate_mbps].filter(
    (r): r is number => !!r,
  );
  const pairMBps =
    cable || (net.kind === "ethernet" && !peerNet?.rate_mbps)
      ? null
      : estimateMBps(rates.length ? Math.min(...rates) : null);

  return (
    <div className="px-[14px] py-3 space-y-2.5 border-t border-[var(--ws-separator)]">
      {cable && peer && (
        <div className="flex items-center gap-3">
          <Cable className="w-4 h-4 shrink-0 text-[var(--ws-green)]" />
          <div className="min-w-0">
            <div className="text-[13px] text-white truncate">{t("cableTitle")}</div>
            <div className="text-[11px] text-[var(--ws-label-3)] truncate">
              {t("cableNote", { name: peer.name })}
            </div>
          </div>
        </div>
      )}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex items-center gap-3">
          {net.kind === "ethernet" ? (
            <Cable className="w-4 h-4 shrink-0 text-[var(--ws-green)]" />
          ) : (
            <Wifi
              className={`w-4 h-4 shrink-0 ${slowHere ? "text-[var(--ws-orange)]" : "text-[var(--ws-green)]"}`}
            />
          )}
          <div className="min-w-0">
            <div className="text-[13px] text-white truncate">
              {net.kind === "ethernet"
                ? t("ethernetBest")
                : (net.ssid ?? t("wifiNetwork"))}
              {net.kind === "wifi" && !net.ssid && (
                <span className="text-[11px] text-[var(--ws-label-3)]">
                  {" "}
                  {t("ssidHidden")}
                </span>
              )}
            </div>
            {net.ip && (
              <div className="text-[11px] text-[var(--ws-label-3)] tabular-nums selectable">
                {net.ip}
              </div>
            )}
          </div>
        </div>
        {pairMBps !== null && (
          <div className="text-right shrink-0">
            <div className="text-[15px] font-semibold text-white tabular-nums">
              ~{pairMBps} MB/s
            </div>
            <div className="text-[11px] text-[var(--ws-label-3)]">
              {t("approx", { n: Math.max(1, Math.round((70 * 1024) / pairMBps / 60)) })}
            </div>
          </div>
        )}
      </div>

      {net.kind === "wifi" && (
        <div className="flex flex-wrap gap-1.5">
          {net.band && (
            <Chip tone={slowHere ? "warn" : "good"}>{net.band}</Chip>
          )}
          {net.channel && <Chip>{t("channel", { n: net.channel })}</Chip>}
          {net.standard && <Chip>{net.standard}</Chip>}
          {net.rate_mbps && <Chip>{net.rate_mbps} Mbit/s</Chip>}
          {signal && (
            <Chip tone={signal.tone as "good" | "warn"}>{signal.text}</Chip>
          )}
        </div>
      )}

      {peer && (
        <div className="text-[12px] text-[var(--ws-label-2)]">
          {peer.name}:{" "}
          <span
            className={
              slowThere ? "text-[var(--ws-orange)]" : "text-[var(--ws-label)]"
            }
          >
            {netSummary(peerNet) ?? t("noInfo")}
          </span>
        </div>
      )}

      {!cable && (slowHere || slowThere) && (
        <div className="ws-mac-warn">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <div className="flex-1 text-[12px] leading-relaxed">
            {t("slowPre", { name: (slowHere ? myName : peer?.name) ?? "" })} <b>2.4 GHz</b>
            {t("slowPost")}
          </div>
          {slowHere && (
            <button
              className="ws-btn shrink-0 inline-flex items-center gap-1.5"
              onClick={() =>
                invoke("maclink_open_wifi_settings").catch(console.error)
              }
            >
              <Settings2 className="w-3.5 h-3.5" /> {t("wifiSettings")}
            </button>
          )}
        </div>
      )}
      {!cable && !slowHere && !slowThere && differentChannel && (
        <p className="text-[12px] text-[var(--ws-orange)]">
          {t("diffChannel", { a: net.channel ?? "", b: peerNet?.channel ?? "" })}
        </p>
      )}
    </div>
  );
};
