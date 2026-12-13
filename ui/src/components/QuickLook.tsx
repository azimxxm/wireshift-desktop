import React, { useEffect, useState } from "react";
import {
  X,
  ChevronLeft,
  ChevronRight,
  Check,
  FileText,
  Loader2,
  AlertTriangle,
  Trash2,
} from "lucide-react";
import { MediaItem } from "../types";
import { formatBytes, mediaUrl } from "../utils/format";
import { titlebarProps } from "../utils/windowDrag";
import { defineDict, useT } from "../i18n";

const dict = defineDict({
  uz: {
    zoomHint: "Ikki marta bosing yoki ⌘ + scroll — kattalashtirish",
    select: "Tanlash",
    selectHint: "Tanlash (Enter)",
    selected: "Tanlangan",
    closeHint: "Yopish (Esc)",
    deleteHint: "O'chirish… (⌫)",
    readFailed: "Faylni telefondan o'qib bo'lmadi",
    aaeTitle: "Rasm tahriri fayli (AAE)",
    checkPhone: "Telefon ulanganini va ekrani ochiqligini tekshiring.",
    aaeDesc: "iPhone Photos'dagi kesish, filtr va boshqa tahrirlar shu faylda saqlanadi. Rasm bilan birga saqlansa, tahrirlar yo'qolmaydi.",
    noPreview: "Bu fayl turini oldindan ko'rib bo'lmaydi.",
    prev: "Oldingi (←)",
    next: "Keyingi (→)",
  },
  en: {
    zoomHint: "Double-click or ⌘ + scroll to zoom",
    select: "Select",
    selectHint: "Select (Enter)",
    selected: "Selected",
    closeHint: "Close (Esc)",
    deleteHint: "Delete… (⌫)",
    readFailed: "Couldn't read the file from the iPhone",
    aaeTitle: "Photo edit file (AAE)",
    checkPhone: "Make sure the iPhone is connected and unlocked.",
    aaeDesc: "Crops, filters and other edits made in iPhone Photos are stored in this file. If you export it with the photo, your edits are preserved.",
    noPreview: "This file type can't be previewed.",
    prev: "Previous (←)",
    next: "Next (→)",
  },
  ru: {
    select: "Выбрать",
    zoomHint: "Двойной щелчок или ⌘ + прокрутка — увеличить",
    selectHint: "Выбрать (Enter)",
    selected: "Выбрано",
    closeHint: "Закрыть (Esc)",
    deleteHint: "Удалить… (⌫)",
    readFailed: "Не удалось прочитать файл с iPhone",
    aaeTitle: "Файл правок фото (AAE)",
    checkPhone: "Убедитесь, что iPhone подключён и разблокирован.",
    aaeDesc: "Обрезка, фильтры и другие правки из «Фото» на iPhone хранятся в этом файле. Если сохранить его вместе с фото, правки не потеряются.",
    noPreview: "Предпросмотр этого типа файла недоступен.",
    prev: "Назад (←)",
    next: "Вперёд (→)",
  },
});

interface QuickLookProps {
  items: MediaItem[];
  index: number;
  udid: string;
  thumbnails: Record<string, string>;
  isSelected: (path: string) => boolean;
  onToggleSelect: (path: string) => void;
  onNavigate: (index: number) => void;
  onClose: () => void;
  /** shows the trash button; the owner opens its own delete dialog */
  onDelete?: (path: string) => void;
  /** another dialog is on top: leave the keyboard to it */
  paused?: boolean;
}

/** Quick Look style preview. Video and full-size photos stream from the phone (no download). */
const MAX_ZOOM = 5;
const DOUBLE_CLICK_ZOOM = 2.5;

export const QuickLook: React.FC<QuickLookProps> = ({
  items,
  index,
  udid,
  thumbnails,
  isSelected,
  onToggleSelect,
  onNavigate,
  onClose,
  onDelete,
  paused,
}) => {
  const t = useT(dict);
  const item = items[index];
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  // photo zoom: 1 = fit; the zoom point follows the mouse so moving it pans
  const [zoom, setZoom] = useState(1);
  const [origin, setOrigin] = useState("50% 50%");

  useEffect(() => {
    setLoading(true);
    setFailed(false);
    setZoom(1);
    setOrigin("50% 50%");
  }, [item?.path]);

  const followMouse = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 100;
    const y = ((e.clientY - r.top) / r.height) * 100;
    setOrigin(`${Math.min(100, Math.max(0, x))}% ${Math.min(100, Math.max(0, y))}%`);
  };
  const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(1, z));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (paused) return;
      if ((e.key === "Backspace" || e.key === "Delete") && item && onDelete) {
        e.preventDefault();
        onDelete(item.path);
      } else if (e.key === "Escape" || e.key === " ") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowRight" && index < items.length - 1) {
        e.preventDefault();
        onNavigate(index + 1);
      } else if (e.key === "ArrowLeft" && index > 0) {
        e.preventDefault();
        onNavigate(index - 1);
      } else if ((e.key === "+" || e.key === "=") && item?.kind === "photo") {
        e.preventDefault();
        setZoom((z) => clampZoom(z * 1.5));
      } else if (e.key === "-" && item?.kind === "photo") {
        e.preventDefault();
        setZoom((z) => clampZoom(z / 1.5));
      } else if (e.key === "0") {
        e.preventDefault();
        setZoom(1);
      } else if (e.key === "Enter" && item) {
        e.preventDefault();
        onToggleSelect(item.path);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [index, items.length, item, onClose, onNavigate, onToggleSelect, onDelete, paused]);

  if (!item) return null;

  const thumb = thumbnails[`${item.album}_${item.name}`];
  const src = mediaUrl(udid, item.path);
  const selected = isSelected(item.path);

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/85 backdrop-blur-xl ws-sheet-in"
      onClick={onClose}
    >
      {/* top bar */}
      {/* left padding keeps clear of the traffic lights; bar still drags the window */}
      <div
        {...titlebarProps}
        className="h-[52px] shrink-0 flex items-center justify-between gap-4 pl-[88px] pr-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex items-baseline gap-2.5">
          <span className="text-[13px] font-semibold text-white truncate">
            {item.name}
          </span>
          <span className="text-[12px] text-white/50 truncate tabular-nums">
            {formatBytes(item.size_bytes)} · {item.date} · {item.album}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] text-white/40 tabular-nums mr-2">
            {index + 1} / {items.length}
          </span>
          <button
            className={`ws-btn ${selected ? "ws-btn-primary" : ""}`}
            onClick={() => onToggleSelect(item.path)}
            title={t("selectHint")}
          >
            {selected && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
            {selected ? t("selected") : t("select")}
          </button>
          {onDelete && (
            <button
              className="ws-icon-btn ws-btn-danger"
              onClick={() => onDelete(item.path)}
              title={t("deleteHint")}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            className="ws-icon-btn"
            onClick={onClose}
            title={t("closeHint")}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* media */}
      <div className="relative flex-1 min-h-0 flex items-center justify-center px-16 pb-8">
        <div
          className="relative max-w-full max-h-full flex items-center justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          {item.kind === "video" && !failed && (
            <video
              key={item.path}
              src={src}
              poster={thumb}
              controls
              autoPlay
              playsInline
              onLoadedData={() => setLoading(false)}
              onPlaying={() => setLoading(false)}
              onWaiting={() => setLoading(true)}
              onError={() => {
                setFailed(true);
                setLoading(false);
              }}
              className="max-w-full max-h-[calc(100vh-88px)] rounded-md bg-black"
            />
          )}

          {item.kind === "photo" && !failed && (
            <>
              {thumb && loading && (
                <img
                  src={thumb}
                  alt=""
                  className="max-w-full max-h-[calc(100vh-88px)] rounded-md blur-[2px]"
                />
              )}
              <div
                className="overflow-hidden rounded-md"
                onMouseMove={(e) => zoom > 1 && followMouse(e)}
                onWheel={(e) => {
                  // trackpad pinch arrives as ctrl+wheel; ⌘+scroll zooms too
                  if (!e.ctrlKey && !e.metaKey) return;
                  followMouse(e);
                  setZoom((z) => clampZoom(z * Math.exp(-e.deltaY * 0.01)));
                }}
                onDoubleClick={(e) => {
                  followMouse(e);
                  setZoom((z) => (z > 1 ? 1 : DOUBLE_CLICK_ZOOM));
                }}
                title={t("zoomHint")}
              >
                <img
                  key={item.path}
                  src={src}
                  alt={item.name}
                  draggable={false}
                  onLoad={() => setLoading(false)}
                  onError={() => {
                    setFailed(true);
                    setLoading(false);
                  }}
                  style={{ transform: `scale(${zoom})`, transformOrigin: origin }}
                  className={`max-w-full max-h-[calc(100vh-88px)] transition-transform duration-100 ${zoom > 1 ? "cursor-zoom-out" : "cursor-zoom-in"} ${loading ? "absolute opacity-0" : ""}`}
                />
              </div>
              {zoom > 1 && (
                <span className="absolute bottom-2 right-2 px-2 h-6 rounded-md bg-black/60 text-white text-[11px] tabular-nums flex items-center pointer-events-none">
                  {Math.round(zoom * 100)}%
                </span>
              )}
            </>
          )}

          {(failed || (item.kind !== "video" && item.kind !== "photo")) && (
            <div className="flex flex-col items-center text-center text-white/60 gap-2 px-10 py-12">
              {thumb ? (
                <img
                  src={thumb}
                  alt=""
                  className="max-h-[50vh] rounded-md mb-2"
                />
              ) : failed ? (
                <AlertTriangle className="w-8 h-8 text-[var(--ws-orange)]" />
              ) : (
                <FileText className="w-10 h-10" strokeWidth={1.3} />
              )}
              <p className="text-[13px] text-white">
                {failed
                  ? t("readFailed")
                  : item.kind === "sidecar"
                    ? t("aaeTitle")
                    : item.extension}
              </p>
              <p className="text-[12px] max-w-sm">
                {failed
                  ? t("checkPhone")
                  : item.kind === "sidecar"
                    ? t("aaeDesc")
                    : t("noPreview")}
              </p>
            </div>
          )}

          {loading &&
            !failed &&
            (item.kind === "video" || item.kind === "photo") && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <Loader2 className="w-7 h-7 text-white/70 animate-spin" />
              </div>
            )}
        </div>

        {index > 0 && (
          <button
            className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate(index - 1);
            }}
            title={t("prev")}
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        {index < items.length - 1 && (
          <button
            className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate(index + 1);
            }}
            title={t("next")}
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>
    </div>
  );
};
