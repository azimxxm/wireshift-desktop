import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Cable,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Info,
} from "lucide-react";
import {
  ConnectedDevice,
  CableDiagnostic,
  CableBenchmarkResult,
  MediaCatalogSummary,
} from "../types";
import { PageHeader } from "./PageHeader";
import { CableGuide } from "./CableGuide";
import { formatBytes } from "../utils/format";
import { defineDict, useT } from "../i18n";

interface CableSpeedViewProps {
  device: ConnectedDevice | null;
  catalog: MediaCatalogSummary | null;
}

const dict = defineDict({
  uz: {
    title: "Kabel testi", undetected: "Aniqlanmadi",
    durS: "{n} soniya", durM: "{n} daqiqa", durH: "{h} soat {m} daqiqa",
    benchFailed: "Tezlikni o'lchab bo'lmadi.", noIphone: "iPhone ulanmagan",
    connectHint: "Kabel tezligini bilish uchun telefonni ulang.",
    okTitle: "Kabel to'liq tezlikda ishlayapti", okText: "Telefon USB 3 tezligida ulangan.",
    throttledTitle: "Kabel tezlikni cheklayapti",
    throttledText: "{name} USB 3 (10 Gbps) ni qo'llaydi, lekin bu kabel faqat USB 2.0 beradi. USB 3 yoki Thunderbolt kabel bilan ko'chirish taxminan 10 barobar tezlashadi.",
    maxTitle: "Bu telefon uchun maksimal tezlik",
    maxText: "{name} faqat USB 2.0 (480 Mbps) ni qo'llaydi — boshqa kabel tezlikni oshirmaydi.",
    recheck: "Qayta tekshirish", connection: "Ulanish", currentLink: "Hozirgi ulanish",
    phoneMax: "Telefon qo'llaydigan maksimum", speedTest: "Haqiqiy tezlik testi",
    benchTitle: "Telefondan 64 MB o'qib o'lchash",
    benchHint: "Faqat o'qiladi — telefonga ham, Mac'ga ham hech narsa yozilmaydi.",
    measuring: "O'lchanmoqda…", measure: "O'lchash", measuredSpeed: "O'lchangan tezlik",
    wholeLibrary: "Butun galereya ({size})", whichCable: "Qaysi kabel qancha tezlik beradi",
    footnote: "USB 3 tezliklari taxminiy — amalda telefon xotirasi va Mac'ga bog'liq. Hozirgi kabel uchun «O'lchash» natijasi ishlatiladi.",
  },
  en: {
    title: "Cable Test", undetected: "Not detected",
    durS: "{n} sec", durM: "{n} min", durH: "{h} h {m} min",
    benchFailed: "Couldn't measure the speed.", noIphone: "No iPhone connected",
    connectHint: "Connect your iPhone to check the cable speed.",
    okTitle: "The cable is running at full speed", okText: "The iPhone is connected at USB 3 speed.",
    throttledTitle: "The cable is limiting the speed",
    throttledText: "{name} supports USB 3 (10 Gbps), but this cable only provides USB 2.0. A USB 3 or Thunderbolt cable makes transfers about 10 times faster.",
    maxTitle: "Maximum speed for this iPhone",
    maxText: "{name} only supports USB 2.0 (480 Mbps) — a different cable won't make it faster.",
    recheck: "Check Again", connection: "Connection", currentLink: "Current connection",
    phoneMax: "iPhone maximum", speedTest: "Real Speed Test",
    benchTitle: "Measure by reading 64 MB from the iPhone",
    benchHint: "Read-only — nothing is written to the iPhone or the Mac.",
    measuring: "Measuring…", measure: "Measure", measuredSpeed: "Measured speed",
    wholeLibrary: "Entire library ({size})", whichCable: "Which cable gives what speed",
    footnote: "USB 3 speeds are approximate — in practice they depend on the iPhone's storage and your Mac. For the current cable, the “Measure” result is used.",
  },
  ru: {
    title: "Тест кабеля", undetected: "Не определено",
    durS: "{n} с", durM: "{n} мин", durH: "{h} ч {m} мин",
    benchFailed: "Не удалось измерить скорость.", noIphone: "iPhone не подключён",
    connectHint: "Подключите iPhone, чтобы узнать скорость кабеля.",
    okTitle: "Кабель работает на полной скорости", okText: "iPhone подключён на скорости USB 3.",
    throttledTitle: "Кабель ограничивает скорость",
    throttledText: "{name} поддерживает USB 3 (10 Gbps), но этот кабель даёт только USB 2.0. С кабелем USB 3 или Thunderbolt копирование ускорится примерно в 10 раз.",
    maxTitle: "Максимальная скорость для этого iPhone",
    maxText: "{name} поддерживает только USB 2.0 (480 Mbps) — другой кабель скорость не увеличит.",
    recheck: "Проверить снова", connection: "Подключение", currentLink: "Текущее подключение",
    phoneMax: "Максимум для iPhone", speedTest: "Тест реальной скорости",
    benchTitle: "Замер чтением 64 MB с iPhone",
    benchHint: "Только чтение — на iPhone и Mac ничего не записывается.",
    measuring: "Измерение…", measure: "Измерить", measuredSpeed: "Измеренная скорость",
    wholeLibrary: "Вся медиатека ({size})", whichCable: "Какой кабель какую скорость даёт",
    footnote: "Скорости USB 3 приблизительные — на практике зависят от памяти iPhone и Mac. Для текущего кабеля используется результат «Измерить».",
  },
});

type TFn = ReturnType<typeof useT<typeof dict.uz>>;

const linkLabel = (mbps: number, t: TFn) =>
  mbps >= 10000
    ? "USB 3 · 10 Gbps"
    : mbps >= 5000
      ? "USB 3 · 5 Gbps"
      : mbps > 0
        ? `USB 2.0 · ${mbps} Mbps`
        : t("undetected");

const formatDuration = (secs: number, t: TFn) => {
  if (secs < 60) return t("durS", { n: Math.max(Math.round(secs), 1) });
  const m = Math.round(secs / 60);
  return m < 60
    ? t("durM", { n: m })
    : t("durH", { h: Math.floor(m / 60), m: m % 60 });
};

const Row: React.FC<{ label: string; value: React.ReactNode }> = ({
  label,
  value,
}) => (
  <div className="ws-row !min-h-[36px]">
    <span className="text-[13px] text-[var(--ws-label-2)]">{label}</span>
    <span className="text-[13px] tabular-nums text-right">{value}</span>
  </div>
);

export const CableSpeedView: React.FC<CableSpeedViewProps> = ({
  device,
  catalog,
}) => {
  const t = useT(dict);
  const [diag, setDiag] = useState<CableDiagnostic | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [bench, setBench] = useState<CableBenchmarkResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [benchError, setBenchError] = useState<string | null>(null);

  const loadDiagnostic = async () => {
    if (!device) return;
    setIsLoading(true);
    try {
      setDiag(
        await invoke<CableDiagnostic>("diagnose_cable_speed", {
          udid: device.udid,
          productType: device.product_type,
        }),
      );
    } catch (e) {
      console.error("Cable diagnostic error:", e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setDiag(null);
    setBench(null);
    loadDiagnostic();
  }, [device?.udid]);

  const runBenchmark = async () => {
    if (!device || isRunning) return;
    setIsRunning(true);
    setBenchError(null);
    try {
      setBench(
        await invoke<CableBenchmarkResult>("run_cable_benchmark", {
          udid: device.udid,
        }),
      );
    } catch (e) {
      setBenchError(typeof e === "string" ? e : t("benchFailed"));
    } finally {
      setIsRunning(false);
    }
  };

  if (!device) {
    return (
      <>
        <PageHeader title={t("title")} />
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-1 pb-16">
          <Cable
            className="w-8 h-8 text-[var(--ws-label-3)] mb-2"
            strokeWidth={1.4}
          />
          <p className="text-[13px] font-medium text-white">{t("noIphone")}</p>
          <p className="text-[12px] text-[var(--ws-label-2)]">
            {t("connectHint")}
          </p>
        </div>
      </>
    );
  }

  const usb3Phone =
    (diag?.device_max_mbps ?? device.connection.max_bandwidth_mbps) > 480;
  const negotiated =
    diag?.negotiated_speed_mbps ?? device.connection.negotiated_speed_mbps;
  const throttled =
    diag?.is_cable_throttled ?? device.connection.is_cable_throttled;
  const fast = negotiated >= 5000;

  const verdict = fast
    ? {
        icon: CheckCircle2,
        color: "var(--ws-green)",
        title: t("okTitle"),
        text: t("okText"),
      }
    : throttled
      ? {
          icon: AlertTriangle,
          color: "var(--ws-orange)",
          title: t("throttledTitle"),
          text: t("throttledText", { name: device.marketing_name }),
        }
      : {
          icon: Info,
          color: "var(--ws-label-2)",
          title: t("maxTitle"),
          text: t("maxText", { name: device.marketing_name }),
        };
  const VerdictIcon = verdict.icon;

  // Real-measured speed beats the theoretical one for time estimates
  const libraryBytes = catalog?.total_bytes ?? device.storage?.used_bytes ?? 0;
  const estimateSecs =
    bench && bench.speed_mb_s > 0
      ? libraryBytes / (bench.speed_mb_s * 1024 * 1024)
      : null;

  return (
    <>
      <PageHeader title={t("title")} subtitle={device.name}>
        <button
          className="ws-icon-btn"
          onClick={loadDiagnostic}
          disabled={isLoading}
          title={t("recheck")}
        >
          <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
        </button>
      </PageHeader>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[720px] mx-auto px-6 py-6 space-y-6">
          <div className="ws-group p-4 flex gap-3">
            <VerdictIcon
              className="w-5 h-5 shrink-0 mt-0.5"
              style={{ color: verdict.color }}
            />
            <div>
              <div className="text-[14px] font-semibold text-white">
                {verdict.title}
              </div>
              <p className="text-[12px] text-[var(--ws-label-2)] mt-1 leading-relaxed">
                {verdict.text}
              </p>
            </div>
          </div>

          <section>
            <div className="ws-section-title">{t("connection")}</div>
            <div className="ws-group">
              <Row
                label={t("currentLink")}
                value={
                  <span
                    style={{
                      color: throttled ? "var(--ws-orange)" : undefined,
                    }}
                  >
                    {linkLabel(negotiated, t)}
                  </span>
                }
              />
              <Row
                label={t("phoneMax")}
                value={usb3Phone ? "USB 3 · 10 Gbps" : "USB 2.0 · 480 Mbps"}
              />
              <Row label="Mac" value={diag?.mac_model ?? "—"} />
            </div>
          </section>

          <section>
            <div className="ws-section-title">{t("speedTest")}</div>
            <div className="ws-group">
              <div className="ws-row">
                <div className="min-w-0">
                  <div className="text-[13px]">
                    {t("benchTitle")}
                  </div>
                  <div className="text-[11px] text-[var(--ws-label-2)] mt-0.5">
                    {t("benchHint")}
                  </div>
                </div>
                <button
                  className="ws-btn ws-btn-primary shrink-0"
                  onClick={runBenchmark}
                  disabled={isRunning}
                >
                  {isRunning ? t("measuring") : t("measure")}
                </button>
              </div>
              {bench && (
                <>
                  <Row
                    label={t("measuredSpeed")}
                    value={
                      <span className="text-[15px] font-semibold text-white">
                        {bench.speed_mb_s} MB/s
                        <span className="text-[12px] font-normal text-[var(--ws-label-2)]">
                          {" "}
                          · {bench.transferred_mb} MB / {bench.elapsed_seconds}{" "}
                          s
                        </span>
                      </span>
                    }
                  />
                  {estimateSecs !== null && libraryBytes > 0 && (
                    <Row
                      label={t("wholeLibrary", { size: formatBytes(libraryBytes) })}
                      value={`≈ ${formatDuration(estimateSecs, t)}`}
                    />
                  )}
                </>
              )}
              {benchError && (
                <div className="ws-row">
                  <span className="text-[12px] text-[var(--ws-red)]">
                    {benchError}
                  </span>
                </div>
              )}
            </div>
          </section>

          <section>
            <div className="ws-section-title">{t("whichCable")}</div>
            <CableGuide
              negotiatedMbps={negotiated}
              phoneMaxMbps={usb3Phone ? 10000 : 480}
              libraryBytes={libraryBytes}
              measuredMBs={bench?.speed_mb_s}
            />
            <p className="mt-2 px-1 text-[11px] text-[var(--ws-label-3)]">
              {t("footnote")}
            </p>
          </section>
        </div>
      </div>
    </>
  );
};
