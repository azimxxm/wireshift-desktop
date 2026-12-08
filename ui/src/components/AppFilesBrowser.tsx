import React, { useCallback, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Check,
  CheckCircle2,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  LayoutGrid,
  List,
  RefreshCw,
} from "lucide-react";
import { SharedApp } from "../types";
import { PageHeader } from "./PageHeader";
import { formatBytes, formatShortDate } from "../utils/format";
import { defineDict, useT } from "../i18n";

const dict = defineDict({
  uz: {
    files: "Fayllar", grid: "Katakchalar", list: "Ro'yxat",
    noDevice: "iPhone ulanmagan", noDeviceText: "Ilova papkalarini ko'rish uchun telefonni kabel bilan ulang.",
    apps: "Ilovalar", copying: "Ko'chirilmoqda…", stop: "To'xtatish",
    count: "{n} ta", cancel: "Bekor qilish", saveToMac: "Mac'ga saqlash", saveTo: "Saqlash joyi: {path}",
    savedCount: "{n} ta saqlandi", reveal: "Ko'rsatish", macFolder: "Mac'dagi papka", refresh: "Yangilash",
    openFailed: "Ochib bo'lmadi", reading: "O'qilmoqda…", aSecond: "Bir soniya.",
    emptyFolder: "Papka bo'sh", emptyFolderText: "Bu yerda fayl yo'q.",
    dblClick: "Ochish uchun ikki marta bosing", savedReveal: "Mac'ga saqlangan · Finder'da ko'rsatish",
    saved: "Saqlangan", folder: "Papka",
    colName: "Nomi", colSize: "Hajmi", colDate: "Sana", colAppId: "Ilova ID",
    readingApps: "Ilovalar o'qilmoqda…", noFolders: "Papkalar yo'q",
    noFoldersText: "Telefonda fayllarini ochiq qilgan ilova topilmadi.",
  },
  en: {
    files: "Files", grid: "Grid", list: "List",
    noDevice: "No iPhone connected", noDeviceText: "Connect your iPhone with a cable to browse app folders.",
    apps: "Apps", copying: "Copying…", stop: "Stop",
    count: "{n} items", cancel: "Cancel", saveToMac: "Save to Mac", saveTo: "Save location: {path}",
    savedCount: "{n} saved", reveal: "Show", macFolder: "Folder on Mac", refresh: "Refresh",
    openFailed: "Couldn't open", reading: "Loading…", aSecond: "One moment.",
    emptyFolder: "Folder is empty", emptyFolderText: "There are no files here.",
    dblClick: "Double-click to open", savedReveal: "Saved to Mac · Show in Finder",
    saved: "Saved", folder: "Folder",
    colName: "Name", colSize: "Size", colDate: "Date", colAppId: "App ID",
    readingApps: "Loading apps…", noFolders: "No folders",
    noFoldersText: "No apps with shared files were found on the iPhone.",
  },
  ru: {
    files: "Файлы", grid: "Сетка", list: "Список",
    noDevice: "iPhone не подключён", noDeviceText: "Подключите iPhone кабелем, чтобы просмотреть папки приложений.",
    apps: "Приложения", copying: "Копирование…", stop: "Остановить",
    count: "{n} шт.", cancel: "Отменить", saveToMac: "Сохранить на Mac", saveTo: "Папка сохранения: {path}",
    savedCount: "Сохранено: {n}", reveal: "Показать", macFolder: "Папка на Mac", refresh: "Обновить",
    openFailed: "Не удалось открыть", reading: "Загрузка…", aSecond: "Одну секунду.",
    emptyFolder: "Папка пуста", emptyFolderText: "Здесь нет файлов.",
    dblClick: "Дважды щёлкните, чтобы открыть", savedReveal: "Сохранено на Mac · Показать в Finder",
    saved: "Сохранено", folder: "Папка",
    colName: "Имя", colSize: "Размер", colDate: "Дата", colAppId: "ID приложения",
    readingApps: "Загрузка приложений…", noFolders: "Нет папок",
    noFoldersText: "На iPhone не найдено приложений с доступными файлами.",
  },
});

interface AppFileEntry {
  name: string;
  path: string;
  is_dir: boolean;
  size_bytes: number;
  date: string;
}

type ViewMode = "grid" | "list";
const VIEW_KEY = "ws.appFilesView";

interface Props {
  udid: string;
  destinationDir: string;
  viewMode: ViewMode;
}

type Status =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "done"; count: number }
  | { kind: "error"; text: string };

/** Sidebar page: app folders from Files > "On My iPhone" */
export const AppFilesView: React.FC<{ udid?: string; destinationDir: string }> = ({
  udid,
  destinationDir,
}) => {
  const t = useT(dict);
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid",
  );
  const pick = (m: ViewMode) => {
    setViewMode(m);
    localStorage.setItem(VIEW_KEY, m);
  };
  return (
  <div className="flex-1 min-h-0 flex flex-col">
    <PageHeader title={t("files")} subtitle="Files › On My iPhone">
      <div className="flex">
        <button
          className="ws-icon-btn"
          aria-pressed={viewMode === "grid"}
          onClick={() => pick("grid")}
          title={t("grid")}
        >
          <LayoutGrid className="w-4 h-4" />
        </button>
        <button
          className="ws-icon-btn"
          aria-pressed={viewMode === "list"}
          onClick={() => pick("list")}
          title={t("list")}
        >
          <List className="w-4 h-4" />
        </button>
      </div>
    </PageHeader>
    {udid ? (
      <AppFilesBrowser udid={udid} destinationDir={destinationDir} viewMode={viewMode} />
    ) : (
      <Empty
        title={t("noDevice")}
        text={t("noDeviceText")}
      />
    )}
  </div>
  );
};

/** Files > "On My iPhone": app folders, browse and save their files to the Mac */
const AppFilesBrowser: React.FC<Props> = ({ udid, destinationDir, viewMode }) => {
  const t = useT(dict);
  const [apps, setApps] = useState<SharedApp[] | null>(null);
  const [app, setApp] = useState<SharedApp | null>(null);
  const [path, setPath] = useState("");
  const [entries, setEntries] = useState<AppFileEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<Status>({ kind: "idle" });

  const loadApps = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setApps(await invoke<SharedApp[]>("list_shared_apps", { udid }));
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [udid]);

  const loadDir = useCallback(async () => {
    if (!app) return;
    setLoading(true);
    setError(null);
    try {
      setEntries(
        await invoke<AppFileEntry[]>("app_files_list", {
          udid,
          bundleId: app.bundle_id,
          path,
        }),
      );
    } catch (e) {
      setEntries([]);
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [udid, app, path]);

  // New phone -> back to the app list
  useEffect(() => {
    setApp(null);
    setPath("");
    loadApps();
  }, [loadApps]);

  useEffect(() => {
    setSelected(new Set());
    setEntries(null);
    loadDir();
  }, [loadDir]);

  // Saved marks: same file (name + size) under <export dir>/<app name>/...
  useEffect(() => {
    if (!app || !entries?.length || !destinationDir || status.kind === "saving")
      return;
    let cancelled = false;
    invoke<string[]>("app_files_saved", {
      destinationDir,
      appName: app.name,
      entries: entries.map((e) => [e.path, e.size_bytes, e.is_dir]),
    })
      .then((list) => !cancelled && setSaved(new Set(list)))
      .catch((e) => console.debug("Saved check error:", e));
    return () => {
      cancelled = true;
    };
  }, [app, entries, destinationDir, status.kind]);

  const reveal = (rel: string) => {
    if (!app) return;
    invoke("app_files_reveal", {
      destinationDir,
      appName: app.name,
      path: rel,
    }).catch((e) => setStatus({ kind: "error", text: String(e) }));
  };

  const toggle = (p: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });

  const open = (e: AppFileEntry) => {
    if (e.is_dir) setPath(e.path);
    else toggle(e.path);
  };

  const selectedBytes = useMemo(
    () =>
      (entries ?? [])
        .filter((e) => selected.has(e.path))
        .reduce((sum, e) => sum + e.size_bytes, 0),
    [entries, selected],
  );

  const save = async () => {
    if (!app || selected.size === 0) return;
    setStatus({ kind: "saving" });
    try {
      const count = await invoke<number>("app_files_export", {
        udid,
        bundleId: app.bundle_id,
        appName: app.name,
        destinationDir,
        paths: Array.from(selected),
      });
      setSelected(new Set());
      setStatus({ kind: "done", count });
    } catch (e) {
      setStatus({ kind: "error", text: String(e) });
    }
  };

  const cancelSave = () => {
    invoke("cancel_export").catch(console.debug);
  };

  const crumbs = path ? path.split("/") : [];

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* breadcrumb + actions */}
      <div className="h-10 shrink-0 flex items-center justify-between gap-4 px-5 border-b border-[var(--ws-separator)]">
        <nav className="flex items-center gap-1 min-w-0 text-[12px] text-[var(--ws-label-2)]">
          <button
            className="hover:text-white shrink-0"
            onClick={() => {
              setApp(null);
              setPath("");
            }}
          >
            {t("apps")}
          </button>
          {app && (
            <>
              <ChevronRight className="w-3 h-3 shrink-0" />
              <button
                className={`truncate ${crumbs.length ? "hover:text-white" : "text-white"}`}
                onClick={() => setPath("")}
              >
                {app.name}
              </button>
            </>
          )}
          {crumbs.map((c, i) => (
            <React.Fragment key={i}>
              <ChevronRight className="w-3 h-3 shrink-0" />
              <button
                className={`truncate ${i === crumbs.length - 1 ? "text-white" : "hover:text-white"}`}
                onClick={() => setPath(crumbs.slice(0, i + 1).join("/"))}
              >
                {c}
              </button>
            </React.Fragment>
          ))}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {status.kind === "saving" ? (
            <>
              <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--ws-label-2)]">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                {t("copying")}
              </span>
              <button className="ws-btn" onClick={cancelSave}>
                {t("stop")}
              </button>
            </>
          ) : selected.size > 0 ? (
            <>
              <span className="text-[12px] tabular-nums text-[var(--ws-label-2)]">
                <span className="text-white font-medium">
                  {t("count", { n: selected.size })}
                </span>
                {selectedBytes > 0 && ` · ${formatBytes(selectedBytes)}`}
              </span>
              <button className="ws-btn" onClick={() => setSelected(new Set())}>
                {t("cancel")}
              </button>
              <button
                className="ws-btn ws-btn-primary"
                onClick={save}
                title={
                  destinationDir
                    ? t("saveTo", { path: `${destinationDir}/${app?.name}` })
                    : undefined
                }
              >
                {t("saveToMac")}
              </button>
            </>
          ) : (
            <>
              {status.kind === "done" && (
                <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--ws-green)]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {t("savedCount", { n: status.count })}
                  <button className="ws-link" onClick={() => reveal("")}>
                    {t("reveal")}
                  </button>
                </span>
              )}
              {status.kind === "error" && (
                <span className="text-[12px] text-[var(--ws-red,#ff453a)] truncate max-w-80">
                  {status.text}
                </span>
              )}
              {app && saved.size > 0 && status.kind !== "done" && (
                <button className="ws-btn" onClick={() => reveal("")}>
                  <FolderOpen className="w-3.5 h-3.5" /> {t("macFolder")}
                </button>
              )}
              <button
                className="ws-icon-btn"
                onClick={app ? loadDir : loadApps}
                disabled={loading}
                title={t("refresh")}
              >
                <RefreshCw
                  className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}
                />
              </button>
            </>
          )}
        </div>
      </div>

      {error ? (
        <Empty title={t("openFailed")} text={error} />
      ) : !app ? (
        <AppGrid
          apps={apps}
          loading={loading}
          viewMode={viewMode}
          onOpen={(a) => {
            setStatus({ kind: "idle" });
            setSaved(new Set());
            setApp(a);
            setPath("");
          }}
        />
      ) : entries === null ? (
        <Empty title={t("reading")} text={t("aSecond")} spin />
      ) : entries.length === 0 ? (
        <Empty title={t("emptyFolder")} text={t("emptyFolderText")} />
      ) : viewMode === "grid" ? (
        <div className="flex-1 min-h-0 overflow-y-auto px-5 pt-4 pb-6">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))",
              gap: "14px 10px",
            }}
          >
            {entries.map((e) => {
              const isSelected = selected.has(e.path);
              const isSaved = saved.has(e.path);
              const ext = e.name.includes(".")
                ? e.name.split(".").pop()!.toUpperCase().slice(0, 5)
                : "";
              return (
                <div
                  key={e.path}
                  onClick={() => toggle(e.path)}
                  onDoubleClick={() => open(e)}
                  title={e.is_dir ? t("dblClick") : e.name}
                  className="group min-w-0 cursor-default"
                >
                  <div className="relative aspect-square rounded-[7px] bg-white/[0.045] hover:bg-white/[0.07] flex items-center justify-center">
                    <div
                      className={`flex flex-col items-center gap-1.5 ${isSaved && !isSelected ? "opacity-45" : ""}`}
                    >
                      {e.is_dir ? (
                        <Folder className="w-12 h-12 text-[var(--ws-accent)] fill-current" strokeWidth={1.2} />
                      ) : (
                        <>
                          <FileText className="w-9 h-9 text-[var(--ws-label-3)]" strokeWidth={1.3} />
                          {ext && (
                            <span className="text-[10px] font-semibold tracking-wide text-[var(--ws-label-3)]">
                              {ext}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                    {isSelected && (
                      <div className="absolute inset-0 rounded-[7px] ring-[3px] ring-inset ring-[var(--ws-accent)] pointer-events-none" />
                    )}
                    <span
                      className={`absolute top-1.5 left-1.5 w-5 h-5 rounded-full flex items-center justify-center transition-opacity ${
                        isSelected
                          ? "bg-[var(--ws-accent)] text-white opacity-100 shadow"
                          : "border-[1.5px] border-white/60 opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" strokeWidth={3.5} />}
                    </span>
                    {isSaved && (
                      <button
                        title={t("savedReveal")}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          reveal(e.path);
                        }}
                        onDoubleClick={(ev) => ev.stopPropagation()}
                        className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[var(--ws-green)] text-white flex items-center justify-center shadow hover:scale-110 transition-transform"
                      >
                        <Check className="w-3 h-3" strokeWidth={3.5} />
                      </button>
                    )}
                  </div>
                  <div className="mt-1.5 px-0.5">
                    <div
                      className={`text-[12px] truncate ${isSelected ? "text-[var(--ws-accent)]" : isSaved ? "text-[var(--ws-label-3)]" : "text-[var(--ws-label)]"}`}
                    >
                      {e.name}
                    </div>
                    <div className="text-[11px] text-[var(--ws-label-3)] truncate tabular-nums">
                      {isSaved && <span className="text-[var(--ws-green)]">{t("saved")} · </span>}
                      {e.is_dir ? t("folder") : formatBytes(e.size_bytes)} · {formatShortDate(e.date)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <table className="w-full text-left text-[12px] border-collapse">
            <thead className="sticky top-0 z-10 bg-[var(--ws-canvas)] text-[var(--ws-label-2)]">
              <tr className="border-b border-[var(--ws-separator)]">
                <th className="w-9 py-1.5 pl-5" />
                <th className="py-1.5 font-medium">{t("colName")}</th>
                <th className="py-1.5 font-medium w-24">{t("colSize")}</th>
                <th className="py-1.5 font-medium w-32 pr-5">{t("colDate")}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e, index) => {
                const isSelected = selected.has(e.path);
                const isSaved = saved.has(e.path);
                return (
                  <tr
                    key={e.path}
                    onClick={() => toggle(e.path)}
                    onDoubleClick={() => open(e)}
                    title={
                      e.is_dir ? t("dblClick") : undefined
                    }
                    className={`h-8 cursor-default ${
                      isSelected
                        ? "bg-[var(--ws-accent)]/25"
                        : index % 2
                          ? "bg-white/[0.02]"
                          : ""
                    } hover:bg-white/[0.05]`}
                  >
                    <td className="pl-5">
                      <span className="ws-checkbox" data-checked={isSelected}>
                        {isSelected && (
                          <Check className="w-2.5 h-2.5" strokeWidth={3.5} />
                        )}
                      </span>
                    </td>
                    <td
                      className={`truncate max-w-0 ${isSaved && !isSelected ? "text-[var(--ws-label-3)]" : "text-[var(--ws-label)]"}`}
                    >
                      <span className="inline-flex items-center gap-2">
                        {e.is_dir ? (
                          <Folder className="w-3.5 h-3.5 text-[var(--ws-accent)] fill-current" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 text-[var(--ws-label-3)]" />
                        )}
                        {e.is_dir ? (
                          <button
                            className="hover:underline"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              setPath(e.path);
                            }}
                          >
                            {e.name}
                          </button>
                        ) : (
                          e.name
                        )}
                        {isSaved && (
                          <button
                            title={t("savedReveal")}
                            onClick={(ev) => {
                              ev.stopPropagation();
                              reveal(e.path);
                            }}
                            onDoubleClick={(ev) => ev.stopPropagation()}
                            className="inline-flex"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--ws-green)]" />
                          </button>
                        )}
                      </span>
                    </td>
                    <td className="tabular-nums text-[var(--ws-label-2)]">
                      {e.is_dir ? "—" : formatBytes(e.size_bytes)}
                    </td>
                    <td className="tabular-nums text-[var(--ws-label-2)] pr-5">
                      {formatShortDate(e.date)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

const AppGrid: React.FC<{
  apps: SharedApp[] | null;
  loading: boolean;
  viewMode: ViewMode;
  onOpen: (a: SharedApp) => void;
}> = ({ apps, loading, viewMode, onOpen }) => {
  const t = useT(dict);
  if (!apps)
    return (
      <Empty title={t("readingApps")} text={t("aSecond")} spin={loading} />
    );
  if (apps.length === 0)
    return (
      <Empty
        title={t("noFolders")}
        text={t("noFoldersText")}
      />
    );
  if (viewMode === "list")
    return (
      <div className="flex-1 min-h-0 overflow-y-auto">
        <table className="w-full text-left text-[12px] border-collapse">
          <thead className="sticky top-0 z-10 bg-[var(--ws-canvas)] text-[var(--ws-label-2)]">
            <tr className="border-b border-[var(--ws-separator)]">
              <th className="py-1.5 pl-5 font-medium">{t("colName")}</th>
              <th className="py-1.5 pr-5 font-medium">{t("colAppId")}</th>
            </tr>
          </thead>
          <tbody>
            {apps.map((a, index) => (
              <tr
                key={a.bundle_id}
                onClick={() => onOpen(a)}
                className={`h-8 cursor-default ${index % 2 ? "bg-white/[0.02]" : ""} hover:bg-white/[0.05]`}
              >
                <td className="pl-5 text-[var(--ws-label)]">
                  <span className="inline-flex items-center gap-2">
                    <Folder className="w-3.5 h-3.5 text-[var(--ws-accent)] fill-current" />
                    {a.name}
                  </span>
                </td>
                <td className="pr-5 text-[var(--ws-label-3)] truncate max-w-0">
                  {a.bundle_id}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-5 pt-4 pb-6">
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
          gap: 10,
        }}
      >
        {apps.map((a) => (
          <button
            key={a.bundle_id}
            onClick={() => onOpen(a)}
            title={a.bundle_id}
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-[8px] bg-white/[0.04] hover:bg-white/[0.08] text-left min-w-0"
          >
            <Folder className="w-6 h-6 shrink-0 text-[var(--ws-accent)] fill-current" />
            <span className="text-[12.5px] text-[var(--ws-label)] truncate">
              {a.name}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};

const Empty: React.FC<{ title: string; text: string; spin?: boolean }> = ({
  title,
  text,
  spin,
}) => (
  <div className="flex-1 flex flex-col items-center justify-center text-center gap-1 pb-16 px-8">
    {spin ? (
      <RefreshCw
        className="w-7 h-7 text-[var(--ws-label-3)] mb-2 animate-spin"
        strokeWidth={1.4}
      />
    ) : (
      <Folder
        className="w-8 h-8 text-[var(--ws-label-3)] mb-2"
        strokeWidth={1.4}
      />
    )}
    <p className="text-[13px] font-medium text-white">{title}</p>
    <p className="text-[12px] text-[var(--ws-label-2)]">{text}</p>
  </div>
);
