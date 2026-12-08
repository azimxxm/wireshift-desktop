import React, { useState } from "react";
import { Smartphone, Copy, Check, RefreshCw, Info } from "lucide-react";
import { ConnectedDevice } from "../types";
import { PageHeader } from "./PageHeader";
import { formatBytes } from "../utils/format";
import { defineDict, useT } from "../i18n";

interface DiagnosticsViewProps {
  device: ConnectedDevice | null;
  onRefresh: () => void;
  isRefreshing: boolean;
}

const dict = defineDict({
  uz: {
    title: "Qurilma holati", copy: "Nusxalash", noIphone: "iPhone ulanmagan",
    emptyHint: "Batareya, xotira va qurilma ma'lumotlari shu yerda chiqadi.",
    reread: "Qayta o'qish (⌘R)", batteryHealth: "Batareya salomatligi",
    cycles: "{n} sikl", good: "Yaxshi holatda", replace: "Almashtirish tavsiya etiladi",
    capacityLine: "{now} / {design} mAh (hozirgi / zavod sig'imi)",
    diagTimeout: "Diagnostika xizmati javob bermadi — telefon ekranini ochib, qayta o'qing.",
    storage: "Xotira", freeSpace: "{size} bo'sh", usedOf: "/ {size} band",
    storageNote: "Tizim qismi va keshlar ham hisobga olingan.",
    battery: "Batareya", charge: "Zaryad", charging: " · quvvatlanmoqda",
    chargeCycles: "Zaryadlash sikllari", currentCapacity: "Hozirgi sig'im",
    designCapacity: "Zavod sig'imi", voltage: "Kuchlanish", powerSource: "Quvvat manbai",
    device: "Qurilma", model: "Model", region: "Hudud", serial: "Seriya raqami",
    identifier: "Identifikator", processor: "Protsessor", modem: "Modem dasturi",
    connectivity: "Aloqa", phoneNumber: "Telefon raqami", wifiAddress: "Wi‑Fi manzili",
    status: "Holat", activation: "Aktivatsiya", activated: "Faollashtirilgan",
    screen: "Ekran", locked: "Qulflangan", unlocked: "Ochiq",
    trustLabel: "Kompyuterga ishonch", trusted: "Berilgan", pending: "Kutilmoqda",
    cable: "Kabel", timeZone: "Vaqt mintaqasi",
    partsNote: "Displey, kamera yoki batareya almashtirilganini kabel orqali aniqlab bo'lmaydi. iPhone'da ko'ring: Sozlamalar → Umumiy → Haqida → «Qismlar va servis tarixi».",
    simReady: "Tayyor", simNone: "SIM yo'q", simPin: "PIN bilan qulflangan",
    regJA: "Yaponiya — kamera ovozini o'chirib bo'lmaydi", regLL: "AQSh", regZD: "Yevropa",
    regZP: "Gonkong", regZA: "Singapur", regCH: "Xitoy (2 ta jismoniy SIM)",
    regKH: "Janubiy Koreya — kamera ovozi doimiy", regB: "Buyuk Britaniya",
    regX: "Avstraliya", regRU: "Rossiya", regAE: "BAA", regTU: "Turkiya",
    regHN: "Hindiston", regVN: "Vyetnam", regAA: "Yaqin Sharq",
  },
  en: {
    title: "Device Info", copy: "Copy", noIphone: "No iPhone connected",
    emptyHint: "Battery, storage and device details will appear here.",
    reread: "Reload (⌘R)", batteryHealth: "Battery Health",
    cycles: "{n} cycles", good: "In good condition", replace: "Replacement recommended",
    capacityLine: "{now} / {design} mAh (current / design capacity)",
    diagTimeout: "The diagnostics service didn't respond — unlock the iPhone and reload.",
    storage: "Storage", freeSpace: "{size} free", usedOf: "/ {size} used",
    storageNote: "System data and caches are included.",
    battery: "Battery", charge: "Charge", charging: " · charging",
    chargeCycles: "Charge cycles", currentCapacity: "Current capacity",
    designCapacity: "Design capacity", voltage: "Voltage", powerSource: "Power source",
    device: "Device", model: "Model", region: "Region", serial: "Serial number",
    identifier: "Identifier", processor: "Chip", modem: "Modem firmware",
    connectivity: "Connectivity", phoneNumber: "Phone number", wifiAddress: "Wi‑Fi address",
    status: "Status", activation: "Activation", activated: "Activated",
    screen: "Screen", locked: "Locked", unlocked: "Unlocked",
    trustLabel: "Computer trust", trusted: "Granted", pending: "Pending",
    cable: "Cable", timeZone: "Time zone",
    partsNote: "A replaced display, camera or battery can't be detected over the cable. Check on the iPhone: Settings → General → About → “Parts and Service History”.",
    simReady: "Ready", simNone: "No SIM", simPin: "Locked with PIN",
    regJA: "Japan — camera shutter sound can't be turned off", regLL: "United States", regZD: "Europe",
    regZP: "Hong Kong", regZA: "Singapore", regCH: "China (2 physical SIMs)",
    regKH: "South Korea — camera shutter sound is always on", regB: "United Kingdom",
    regX: "Australia", regRU: "Russia", regAE: "UAE", regTU: "Türkiye",
    regHN: "India", regVN: "Vietnam", regAA: "Middle East",
  },
  ru: {
    title: "Состояние устройства", copy: "Копировать", noIphone: "iPhone не подключён",
    emptyHint: "Здесь появятся данные о батарее, памяти и устройстве.",
    reread: "Обновить (⌘R)", batteryHealth: "Состояние батареи",
    cycles: "Циклов: {n}", good: "В хорошем состоянии", replace: "Рекомендуется замена",
    capacityLine: "{now} / {design} mAh (текущая / заводская ёмкость)",
    diagTimeout: "Служба диагностики не ответила — разблокируйте iPhone и обновите.",
    storage: "Память", freeSpace: "свободно {size}", usedOf: "/ {size} занято",
    storageNote: "Системные данные и кэш учтены.",
    battery: "Батарея", charge: "Заряд", charging: " · заряжается",
    chargeCycles: "Циклы зарядки", currentCapacity: "Текущая ёмкость",
    designCapacity: "Заводская ёмкость", voltage: "Напряжение", powerSource: "Источник питания",
    device: "Устройство", model: "Модель", region: "Регион", serial: "Серийный номер",
    identifier: "Идентификатор", processor: "Процессор", modem: "Прошивка модема",
    connectivity: "Связь", phoneNumber: "Номер телефона", wifiAddress: "Адрес Wi‑Fi",
    status: "Статус", activation: "Активация", activated: "Активирован",
    screen: "Экран", locked: "Заблокирован", unlocked: "Разблокирован",
    trustLabel: "Доверие компьютеру", trusted: "Предоставлено", pending: "Ожидается",
    cable: "Кабель", timeZone: "Часовой пояс",
    partsNote: "Замену дисплея, камеры или батареи нельзя определить по кабелю. Посмотрите на iPhone: Настройки → Основные → Об этом устройстве → «Детали и история обслуживания».",
    simReady: "Готова", simNone: "Нет SIM", simPin: "Заблокирована PIN-кодом",
    regJA: "Япония — звук затвора камеры нельзя отключить", regLL: "США", regZD: "Европа",
    regZP: "Гонконг", regZA: "Сингапур", regCH: "Китай (2 физические SIM)",
    regKH: "Южная Корея — звук затвора всегда включён", regB: "Великобритания",
    regX: "Австралия", regRU: "Россия", regAE: "ОАЭ", regTU: "Турция",
    regHN: "Индия", regVN: "Вьетнам", regAA: "Ближний Восток",
  },
});

// Apple region suffix from the model number (MYWN3 + J/A) -> dict key
const REGIONS = {
  "J/A": "regJA", "LL/A": "regLL", "ZD/A": "regZD", "ZP/A": "regZP",
  "ZA/A": "regZA", "CH/A": "regCH", "KH/A": "regKH", "B/A": "regB",
  "X/A": "regX", "RU/A": "regRU", "AE/A": "regAE", "TU/A": "regTU",
  "HN/A": "regHN", "VN/A": "regVN", "AA/A": "regAA",
} as const;

const SIM_STATUS = {
  kCTSIMSupportSIMStatusReady: "simReady",
  kCTSIMSupportSIMStatusNotInserted: "simNone",
  kCTSIMSupportSIMStatusPINLocked: "simPin",
} as const;

const Row: React.FC<{
  label: string;
  value?: React.ReactNode;
  copy?: string | null;
  mono?: boolean;
}> = ({ label, value, copy, mono }) => {
  const t = useT(dict);
  const [copied, setCopied] = useState(false);
  return (
    <div className="ws-row !min-h-[34px] !py-1.5">
      <span className="text-[13px] text-[var(--ws-label-2)] shrink-0">
        {label}
      </span>
      <span
        className={`selectable flex items-center gap-1.5 text-[13px] text-right min-w-0 ${mono ? "font-mono text-[12px]" : ""}`}
      >
        <span className="truncate">{value ?? "—"}</span>
        {copy && (
          <button
            className="ws-icon-btn !w-5 !h-5 shrink-0"
            title={t("copy")}
            onClick={() => {
              navigator.clipboard.writeText(copy);
              setCopied(true);
              setTimeout(() => setCopied(false), 1400);
            }}
          >
            {copied ? (
              <Check className="w-3 h-3 text-[var(--ws-green)]" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
          </button>
        )}
      </span>
    </div>
  );
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <section>
    <div className="ws-section-title">{title}</div>
    <div className="ws-group">{children}</div>
  </section>
);

const Meter: React.FC<{ percent: number; color: string }> = ({
  percent,
  color,
}) => (
  <div className="ws-progress !h-1.5">
    <div
      style={{
        width: `${Math.min(Math.max(percent, 0), 100)}%`,
        background: color,
      }}
    />
  </div>
);

export const DiagnosticsView: React.FC<DiagnosticsViewProps> = ({
  device,
  onRefresh,
  isRefreshing,
}) => {
  const t = useT(dict);
  if (!device) {
    return (
      <>
        <PageHeader title={t("title")} />
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-1 pb-16">
          <Smartphone
            className="w-8 h-8 text-[var(--ws-label-3)] mb-2"
            strokeWidth={1.4}
          />
          <p className="text-[13px] font-medium text-white">{t("noIphone")}</p>
          <p className="text-[12px] text-[var(--ws-label-2)]">
            {t("emptyHint")}
          </p>
        </div>
      </>
    );
  }

  const { battery, storage, details: d } = device;
  const health = battery?.health_percent ?? null;
  const healthColor =
    health === null
      ? "var(--ws-label-3)"
      : health >= 80
        ? "var(--ws-green)"
        : "var(--ws-orange)";
  const usedPct = storage
    ? (storage.used_bytes / storage.total_bytes) * 100
    : 0;
  const model =
    d.model_number && d.region_info
      ? `${d.model_number}${d.region_info}`
      : d.model_number;
  const regionKey = d.region_info
    ? (REGIONS as Record<string, keyof typeof dict.uz>)[d.region_info]
    : undefined;
  const region = regionKey ? t(regionKey) : undefined;

  return (
    <>
      <PageHeader title={t("title")} subtitle={device.name}>
        <button
          className="ws-icon-btn"
          onClick={onRefresh}
          disabled={isRefreshing}
          title={t("reread")}
        >
          <RefreshCw
            className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`}
          />
        </button>
      </PageHeader>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[980px] mx-auto px-6 py-6 space-y-6">
          {/* hero */}
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-xl bg-white/[0.06] flex items-center justify-center">
              <Smartphone className="w-7 h-7" strokeWidth={1.4} />
            </div>
            <div className="min-w-0">
              <h2 className="text-[20px] font-semibold text-white leading-tight">
                {device.marketing_name}
              </h2>
              <p className="text-[12px] text-[var(--ws-label-2)] mt-0.5">
                iOS {device.ios_version}
                {d.build_version && ` (${d.build_version})`}
                {model && ` · ${model}`}
                {storage && ` · ${formatBytes(storage.total_bytes)}`}
              </p>
            </div>
          </div>

          {/* key metrics */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="ws-group p-4">
              <div className="flex items-baseline justify-between">
                <span className="text-[12px] text-[var(--ws-label-2)]">
                  {t("batteryHealth")}
                </span>
                <span className="text-[12px] text-[var(--ws-label-2)] tabular-nums">
                  {battery?.cycle_count != null
                    ? t("cycles", { n: battery.cycle_count })
                    : ""}
                </span>
              </div>
              <div className="mt-1 mb-3 flex items-baseline gap-2">
                <span
                  className="text-[28px] font-semibold tabular-nums"
                  style={{ color: health === null ? undefined : healthColor }}
                >
                  {health !== null ? `${health}%` : "—"}
                </span>
                {health !== null && (
                  <span className="text-[12px] text-[var(--ws-label-2)]">
                    {health >= 80
                      ? t("good")
                      : t("replace")}
                  </span>
                )}
              </div>
              <Meter percent={health ?? 0} color={healthColor} />
              <p className="mt-2 text-[11px] text-[var(--ws-label-3)] tabular-nums">
                {battery?.nominal_capacity_mah && battery?.design_capacity_mah
                  ? t("capacityLine", { now: battery.nominal_capacity_mah, design: battery.design_capacity_mah })
                  : t("diagTimeout")}
              </p>
            </div>

            <div className="ws-group p-4">
              <div className="flex items-baseline justify-between">
                <span className="text-[12px] text-[var(--ws-label-2)]">
                  {t("storage")}
                </span>
                <span className="text-[12px] text-[var(--ws-label-2)] tabular-nums">
                  {storage
                    ? t("freeSpace", { size: formatBytes(storage.available_bytes) })
                    : ""}
                </span>
              </div>
              <div className="mt-1 mb-3 flex items-baseline gap-2">
                <span className="text-[28px] font-semibold tabular-nums text-white">
                  {storage ? formatBytes(storage.used_bytes) : "—"}
                </span>
                {storage && (
                  <span className="text-[12px] text-[var(--ws-label-2)]">
                    {t("usedOf", { size: formatBytes(storage.total_bytes) })}
                  </span>
                )}
              </div>
              <Meter percent={usedPct} color="var(--ws-accent)" />
              <p className="mt-2 text-[11px] text-[var(--ws-label-3)]">
                {t("storageNote")}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-4 gap-y-6 items-start">
            <div className="space-y-6">
              <Section title={t("battery")}>
                <Row
                  label={t("charge")}
                  value={
                    battery
                      ? `${battery.charge_percent}%${battery.is_charging ? t("charging") : ""}`
                      : undefined
                  }
                />
                <Row
                  label={t("chargeCycles")}
                  value={battery?.cycle_count ?? undefined}
                />
                <Row
                  label={t("currentCapacity")}
                  value={
                    battery?.nominal_capacity_mah
                      ? `${battery.nominal_capacity_mah} mAh`
                      : undefined
                  }
                />
                <Row
                  label={t("designCapacity")}
                  value={
                    battery?.design_capacity_mah
                      ? `${battery.design_capacity_mah} mAh`
                      : undefined
                  }
                />
                <Row
                  label={t("voltage")}
                  value={
                    battery?.voltage_mv
                      ? `${(battery.voltage_mv / 1000).toFixed(2)} V`
                      : undefined
                  }
                />
                {battery?.adapter_watts ? (
                  <Row
                    label={t("powerSource")}
                    value={`${battery.adapter_watts} W`}
                  />
                ) : null}
              </Section>

              <Section title={t("device")}>
                <Row label={t("model")} value={model} copy={model} />
                <Row
                  label={t("region")}
                  value={
                    d.region_info
                      ? `${d.region_info}${region ? ` · ${region}` : ""}`
                      : undefined
                  }
                />
                <Row
                  label={t("serial")}
                  value={device.serial_number}
                  copy={device.serial_number}
                  mono
                />
                <Row
                  label={t("identifier")}
                  value={`${device.product_type} · ${d.hardware_model ?? ""}`}
                />
                <Row label={t("processor")} value={d.chip} />
                <Row label={t("modem")} value={d.baseband_version} />
                <Row label="UDID" value={device.udid} copy={device.udid} mono />
              </Section>
            </div>

            <div className="space-y-6">
              <Section title={t("connectivity")}>
                <Row label="IMEI" value={d.imei} copy={d.imei} mono />
                {d.imei2 && (
                  <Row label="IMEI 2" value={d.imei2} copy={d.imei2} mono />
                )}
                <Row
                  label={t("phoneNumber")}
                  value={d.phone_number}
                  copy={d.phone_number}
                />
                <Row
                  label="SIM"
                  value={
                    d.sim_status
                      ? (SIM_STATUS[d.sim_status as keyof typeof SIM_STATUS]
                          ? t(SIM_STATUS[d.sim_status as keyof typeof SIM_STATUS])
                          : d.sim_status)
                      : undefined
                  }
                />
                <Row label={t("wifiAddress")} value={d.wifi_address} mono />
                <Row label="Bluetooth" value={d.bluetooth_address} mono />
              </Section>

              <Section title={t("status")}>
                <Row
                  label={t("activation")}
                  value={
                    d.activation_state === "Activated"
                      ? t("activated")
                      : d.activation_state
                  }
                />
                <Row
                  label={t("screen")}
                  value={
                    d.screen_locked == null
                      ? undefined
                      : d.screen_locked
                        ? t("locked")
                        : t("unlocked")
                  }
                />
                <Row
                  label={t("trustLabel")}
                  value={device.is_trusted ? t("trusted") : t("pending")}
                />
                <Row label={t("cable")} value={device.connection.bus_type} />
                <Row label={t("timeZone")} value={d.time_zone} />
              </Section>

              <div className="flex gap-2 px-1 text-[11px] text-[var(--ws-label-3)] leading-relaxed">
                <Info className="w-3.5 h-3.5 shrink-0 mt-px" />
                <span>
                  {t("partsNote")}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
