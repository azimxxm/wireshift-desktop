import React, { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { FolderOpen } from "lucide-react";
import { PageHeader } from "./PageHeader";
import { AppSettings } from "../hooks/useSettings";
import { SystemStatus } from "../types";
import { formatBytes } from "../utils/format";
import { defineDict, LANGS, useLang, useT } from "../i18n";
import { APP_ICONS, AppIconOption } from "../appIcons";

const dict = defineDict({
  uz: {
    title: "Sozlamalar", language: "Til", languageHint: "Ilova shu zahoti yangi tilga o'tadi",
    save: "Saqlash", folder: "Saqlash papkasi", change: "O'zgartirish…", openInFinder: "Finder'da ochish",
    openAfter: "Tugagach Finder'da ochish", openAfterHint: "Ko'chirish tugashi bilan papka avtomatik ochiladi",
    parallel: "Bir vaqtda ko'chirish", parallelHint: "Nechta fayl birga tortiladi. Ko'proq = tezroq (USB 3). Eski telefon yoki USB 2 kabelda 1–2 qo'ying", parallelValue: "{n} ta",
    onlyNew: "Faqat yangi fayllar", onlyNewHint: "Mac'da shu nom va hajmda bor fayllar qayta ko'chirilmaydi",
    gallery: "Galereya",
    aae: "Rasm tahrirlarini ham ko'chirish",
    aaeHint: "iPhone'da qilingan kesish va filtrlar alohida .AAE faylida turadi. Yoqilsa, shu fayl rasm bilan birga ko'chadi",
    thumb: "Rasmlar kattaligi", thumbHint: "Galereyadagi kichik rasmlar o'lchami",
    icon: "Ilova ikonkasi", iconHint: "Dock va \"Ilova haqida\" oynasidagi logo. Tanlov darhol qo'llanadi va saqlanadi",
    iconDefault: "Asl", iconFlat: "Tekis", icon3d: "3D",
    cleanup: "Tozalash", similar: "O'xshash rasmlar qat'iyligi",
    similarHint: "Rasmlar qanchalik o'xshash bo'lsa, bitta guruhga tushishini belgilaydi. Chapda — faqat deyarli bir xil kadrlar, o'ngda — farqliroqlari ham. O'zgartirgandan keyin Tozalash'da \"Qayta tahlil\"ni bosing",
    similarStrict: "Aniq", similarWide: "Keng",
    similarL1: "Faqat deyarli bir xil kadrlar (burst). Eng ishonchli, poza farqi bo'lsa guruhlanmaydi. Tavsiya etiladi",
    similarL2: "Bir lahzadagi seriya. Qo'l yoki poza biroz farq qilsa ham guruhga tushishi mumkin — ko'rib chiqing",
    similarL3: "Farqliroq kadrlar ham guruhlanadi. O'chirishdan oldin guruhlarni ko'rib chiqing",
    similarL4: "Keng: bir joyda olingan har xil rasmlar, boshqa odamlar ham tushishi mumkin. Ehtiyot bo'ling",
    similarL5: "Juda keng: butunlay boshqa rasmlar ham bitta guruhga tushadi. Faqat sinab ko'rish uchun",
    cache: "Kesh", cacheTitle: "Kichik rasmlar keshi",
    cacheHint: "Galereya tez ochilishi uchun Mac'da saqlangan kichik nusxalar. Tozalansa, keyingi safar qayta yuklanadi. Telefondagi fayllarga tegmaydi",
    clearing: "Tozalanmoqda…", clear: "Tozalash",
    system: "Tizim", usbmuxd: "usbmuxd xizmati", bridge: "MobileDevice ko'prigi",
    running: "Ishlayapti", ready: "Tayyor", notFound: "Topilmadi", version: "Versiya",
  },
  en: {
    title: "Settings", language: "Language", languageHint: "The app switches right away",
    save: "Saving", folder: "Save folder", change: "Change…", openInFinder: "Open in Finder",
    openAfter: "Open in Finder when done", openAfterHint: "The folder opens as soon as the copy finishes",
    parallel: "Parallel transfers", parallelHint: "How many files are pulled at once. More = faster on USB 3. Use 1–2 for older phones or USB 2 cables", parallelValue: "{n}",
    onlyNew: "Only new files", onlyNewHint: "Files already on the Mac with the same name and size are skipped",
    gallery: "Gallery",
    aae: "Also copy photo edits",
    aaeHint: "Crops and filters made on the iPhone live in a separate .AAE file. When on, it is copied with the photo",
    thumb: "Thumbnail size", thumbHint: "Size of the small pictures in Gallery",
    icon: "App icon", iconHint: "The logo in the Dock and the About window. Applied right away and saved",
    iconDefault: "Original", iconFlat: "Flat", icon3d: "3D",
    cleanup: "Clean Up", similar: "Similar photos strictness",
    similarHint: "Decides how alike photos must be to land in one group. Left — only near-identical shots, right — looser matches too. After changing it, press \"Analyze again\" in Clean Up",
    similarStrict: "Strict", similarWide: "Loose",
    similarL1: "Only near-identical shots (bursts). Most reliable, a new pose is not grouped. Recommended",
    similarL2: "A series from one moment. Shots with a different pose or hands may be grouped too — review them",
    similarL3: "Looser shots are grouped too. Review groups before deleting",
    similarL4: "Loose: different photos taken in the same place, even other people, may appear. Be careful",
    similarL5: "Very loose: unrelated photos land in one group too. For experiments only",
    cache: "Cache", cacheTitle: "Thumbnail cache",
    cacheHint: "Small copies kept on this Mac so Gallery opens fast. If cleared, they load again next time. Phone files are not touched",
    clearing: "Clearing…", clear: "Clear",
    system: "System", usbmuxd: "usbmuxd service", bridge: "MobileDevice bridge",
    running: "Running", ready: "Ready", notFound: "Not found", version: "Version",
  },
  ru: {
    title: "Настройки", language: "Язык", languageHint: "Приложение переключится сразу",
    save: "Сохранение", folder: "Папка сохранения", change: "Изменить…", openInFinder: "Открыть в Finder",
    openAfter: "Открыть в Finder по завершении", openAfterHint: "Папка откроется сразу после копирования",
    parallel: "Параллельная передача", parallelHint: "Сколько файлов копируется одновременно. Больше = быстрее по USB 3. Для старых телефонов или USB 2 ставьте 1–2", parallelValue: "{n}",
    onlyNew: "Только новые файлы", onlyNewHint: "Файлы с тем же именем и размером на Mac не копируются повторно",
    gallery: "Галерея",
    aae: "Копировать и правки фото",
    aaeHint: "Обрезка и фильтры, сделанные на iPhone, хранятся в отдельном файле .AAE. Если включено, он копируется вместе с фото",
    thumb: "Размер миниатюр", thumbHint: "Размер маленьких картинок в Галерее",
    icon: "Иконка приложения", iconHint: "Логотип в Dock и окне «О программе». Применяется сразу и сохраняется",
    iconDefault: "Исходная", iconFlat: "Плоские", icon3d: "3D",
    cleanup: "Очистка", similar: "Строгость похожих фото",
    similarHint: "Определяет, насколько похожими должны быть фото, чтобы попасть в одну группу. Слева — только почти одинаковые кадры, справа — и менее похожие. После изменения нажмите «Повторить анализ» в Очистке",
    similarStrict: "Строго", similarWide: "Широко",
    similarL1: "Только почти одинаковые кадры (серии). Надёжнее всего, другая поза не группируется. Рекомендуется",
    similarL2: "Серия одного момента. Кадры с другой позой могут попасть в группу — проверьте",
    similarL3: "Группируются и менее похожие кадры. Проверьте группы перед удалением",
    similarL4: "Широко: могут попасть разные фото, снятые в одном месте, даже с другими людьми. Осторожно",
    similarL5: "Очень широко: в одну группу попадут совсем разные фото. Только для экспериментов",
    cache: "Кэш", cacheTitle: "Кэш миниатюр",
    cacheHint: "Маленькие копии на этом Mac, чтобы Галерея открывалась быстро. После очистки загрузятся снова. Файлы на телефоне не затрагиваются",
    clearing: "Очистка…", clear: "Очистить",
    system: "Система", usbmuxd: "Служба usbmuxd", bridge: "Мост MobileDevice",
    running: "Работает", ready: "Готов", notFound: "Не найден", version: "Версия",
  },
});

interface SettingsViewProps {
  settings: AppSettings;
  onUpdate: <K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K],
  ) => void;
  onPickExportPath: () => void;
  onOpenFolder: () => void;
  status: SystemStatus | null;
}

const Switch: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}> = ({ checked, onChange, label }) => (
  <button
    role="switch"
    aria-checked={checked}
    aria-label={label}
    className="ws-switch"
    onClick={() => onChange(!checked)}
  />
);

const SettingRow: React.FC<{
  title: string;
  hint?: string;
  children: React.ReactNode;
}> = ({ title, hint, children }) => (
  <div className="ws-row">
    <div className="min-w-0">
      <div className="text-[13px] text-[var(--ws-label)]">{title}</div>
      {hint && (
        <div className="text-[11px] text-[var(--ws-label-2)] mt-0.5">
          {hint}
        </div>
      )}
    </div>
    <div className="shrink-0 flex items-center gap-1.5">{children}</div>
  </div>
);

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <section>
    <div className="ws-section-title">{title}</div>
    <div className="ws-group">{children}</div>
  </section>
);

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdate,
  onPickExportPath,
  onOpenFolder,
  status,
}) => {
  const t = useT(dict);
  const { lang, setLang } = useLang();
  const [cacheBytes, setCacheBytes] = useState<number | null>(null);
  const [clearing, setClearing] = useState(false);

  const loadCacheSize = () =>
    invoke<number>("get_cache_size")
      .then(setCacheBytes)
      .catch(() => setCacheBytes(null));

  useEffect(() => {
    loadCacheSize();
  }, []);

  const clearCache = async () => {
    setClearing(true);
    try {
      await invoke("clear_thumbnail_cache");
    } catch (e) {
      console.error("Clear cache error:", e);
    } finally {
      await loadCacheSize();
      setClearing(false);
    }
  };

  return (
    <>
      <PageHeader title={t("title")} />
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-[640px] mx-auto px-6 py-6 space-y-6">
          <Section title={t("language")}>
            <SettingRow title={t("language")} hint={t("languageHint")}>
              <div className="ws-segmented">
                {LANGS.map((l) => (
                  <button
                    key={l.id}
                    aria-pressed={lang === l.id}
                    onClick={() => setLang(l.id)}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </SettingRow>
          </Section>

          <Section title={t("save")}>
            <SettingRow
              title={t("folder")}
              hint={settings.exportPath || "—"}
            >
              <button className="ws-btn" onClick={onPickExportPath}>
                {t("change")}
              </button>
              <button
                className="ws-icon-btn"
                onClick={onOpenFolder}
                title={t("openInFinder")}
              >
                <FolderOpen className="w-4 h-4" />
              </button>
            </SettingRow>
            <SettingRow
              title={t("openAfter")}
              hint={t("openAfterHint")}
            >
              <Switch
                label={t("openAfter")}
                checked={settings.openFinderAfterExport}
                onChange={(v) => onUpdate("openFinderAfterExport", v)}
              />
            </SettingRow>
          <SettingRow title={t("parallel")} hint={t("parallelHint")}>
              <input
                type="range"
                min={1}
                max={4}
                step={1}
                value={settings.parallelTransfers}
                onChange={(e) => onUpdate("parallelTransfers", Number(e.target.value))}
                className="ws-slider w-28"
                aria-label={t("parallel")}
              />
              <span className="w-8 text-right text-[12px] tabular-nums text-[var(--ws-label-2)]">
                {t("parallelValue", { n: settings.parallelTransfers })}
              </span>
            </SettingRow>
          <SettingRow
              title={t("onlyNew")}
              hint={t("onlyNewHint")}
            >
              <Switch
                label={t("onlyNew")}
                checked={settings.skipExisting}
                onChange={(v) => onUpdate("skipExisting", v)}
              />
            </SettingRow>
          </Section>

          <Section title={t("gallery")}>
            <SettingRow
              title={t("aae")}
              hint={t("aaeHint")}
            >
              <Switch
                label={t("aae")}
                checked={settings.includeSidecars}
                onChange={(v) => onUpdate("includeSidecars", v)}
              />
            </SettingRow>
            <SettingRow title={t("thumb")} hint={t("thumbHint")}>
              <input
                type="range"
                min={110}
                max={300}
                step={2}
                value={settings.thumbSize}
                onChange={(e) => onUpdate("thumbSize", Number(e.target.value))}
                className="ws-slider w-36"
              />
            </SettingRow>
          </Section>

          <Section title={t("icon")}>
            <div className="ws-row !items-start flex-col !gap-2.5">
              <div className="text-[11px] text-[var(--ws-label-2)]">{t("iconHint")}</div>
              {(["default", "flat", "3d"] as AppIconOption["set"][]).map((set) => (
                <div key={set} className="w-full">
                  <div className="text-[11px] uppercase tracking-wide text-[var(--ws-label-3)] mb-1.5">
                    {t(set === "default" ? "iconDefault" : set === "flat" ? "iconFlat" : "icon3d")}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {APP_ICONS.filter((i) => i.set === set).map((icon) => {
                      const active = settings.appIcon === icon.id;
                      return (
                        <button
                          key={icon.id}
                          onClick={() => onUpdate("appIcon", icon.id)}
                          title={icon.id}
                          aria-pressed={active}
                          className={`w-12 h-12 rounded-[12px] p-0.5 transition ${active ? "ring-2 ring-[var(--ws-accent)] ring-offset-2 ring-offset-[var(--ws-elevated)]" : "opacity-80 hover:opacity-100"}`}
                        >
                          <img src={icon.src} alt="" className="w-full h-full rounded-[10px]" draggable={false} />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </Section>

          <Section title={t("cleanup")}>
            <div className="ws-row !items-start flex-col !gap-2">
              <div className="w-full flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[13px] text-[var(--ws-label)]">{t("similar")}</div>
                  <div className="text-[11px] text-[var(--ws-label-2)] mt-0.5">{t("similarHint")}</div>
                </div>
                <span className="shrink-0 text-[12px] tabular-nums text-white font-medium">
                  {settings.similarThreshold.toFixed(2)}
                </span>
              </div>
              <div className="w-full flex items-center gap-2.5">
                <span className="text-[11px] text-[var(--ws-label-3)]">{t("similarStrict")}</span>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={settings.similarThreshold}
                  onChange={(e) => onUpdate("similarThreshold", Math.round(Number(e.target.value) * 100) / 100)}
                  className="ws-slider flex-1"
                  aria-label={t("similar")}
                />
                <span className="text-[11px] text-[var(--ws-label-3)]">{t("similarWide")}</span>
              </div>
              <div
                className={`text-[11.5px] ${Math.round(settings.similarThreshold * 100) >= 40 ? "text-[var(--ws-orange)]" : "text-[var(--ws-label-2)]"}`}
              >
                {t(
                  Math.round(settings.similarThreshold * 100) <= 15
                    ? "similarL1"
                    : Math.round(settings.similarThreshold * 100) <= 25
                      ? "similarL2"
                      : Math.round(settings.similarThreshold * 100) <= 35
                        ? "similarL3"
                        : Math.round(settings.similarThreshold * 100) <= 50
                          ? "similarL4"
                          : "similarL5",
                )}
              </div>
            </div>
          </Section>

          <Section title={t("cache")}>
            <SettingRow
              title={t("cacheTitle")}
              hint={t("cacheHint")}
            >
              <span className="text-[12px] text-[var(--ws-label-2)] tabular-nums mr-1">
                {cacheBytes === null ? "—" : formatBytes(cacheBytes)}
              </span>
              <button
                className="ws-btn"
                onClick={clearCache}
                disabled={clearing || !cacheBytes}
              >
                {clearing ? t("clearing") : t("clear")}
              </button>
            </SettingRow>
          </Section>

          <Section title={t("system")}>
            <SettingRow title={t("usbmuxd")}>
              <StatusDot
                ok={!!status?.usbmuxd}
                text={status?.usbmuxd ? t("running") : t("notFound")}
              />
            </SettingRow>
            <SettingRow title={t("bridge")}>
              <StatusDot
                ok={!!status?.libimobiledevice}
                text={status?.libimobiledevice ? t("ready") : t("notFound")}
              />
            </SettingRow>
            <SettingRow title={t("version")}>
              <span className="text-[12px] text-[var(--ws-label-2)] tabular-nums">
                {status?.version ?? "—"}
              </span>
            </SettingRow>
          </Section>
        </div>
      </div>
    </>
  );
};

const StatusDot: React.FC<{ ok: boolean; text: string }> = ({ ok, text }) => (
  <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--ws-label-2)]">
    <span
      className={`w-2 h-2 rounded-full ${ok ? "bg-[var(--ws-green)]" : "bg-[var(--ws-orange)]"}`}
    />
    {text}
  </span>
);
