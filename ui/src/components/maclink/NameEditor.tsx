import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Check, Pencil, X } from "lucide-react";
import { defineDict, useT } from "../../i18n";

const MAX = 40;

const dict = defineDict({
  uz: {
    rename: "Boshqa Mac'larda ko'rinadigan nomni o'zgartirish", placeholder: "Bo'sh qoldirsangiz — macOS nomi",
    label: "Bu Mac'ning nomi", save: "Saqlash (Enter)", cancel: "Bekor (Esc)",
  },
  en: {
    rename: "Change the name other Macs see", placeholder: "Leave empty to use the macOS name",
    label: "Name of this Mac", save: "Save (Enter)", cancel: "Cancel (Esc)",
  },
  ru: {
    rename: "Изменить имя, которое видят другие Mac", placeholder: "Если пусто — имя из macOS",
    label: "Имя этого Mac", save: "Сохранить (Enter)", cancel: "Отмена (Esc)",
  },
});

/** This Mac's name as other Macs see it; click the pencil to rename */
export const NameEditor: React.FC<{ name: string; onSaved: () => void }> = ({ name, onSaved }) => {
  const t = useT(dict);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setValue(name);
  }, [name, editing]);
  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  const save = async () => {
    try {
      await invoke("maclink_set_name", { name: value });
      setEditing(false);
      setError("");
      onSaved();
    } catch (e) {
      setError(String(e));
    }
  };

  if (!editing) {
    return (
      <button
        className="group inline-flex items-center gap-1.5 max-w-full text-[13px] text-white text-left"
        onClick={() => setEditing(true)}
        title={t("rename")}
      >
        <span className="truncate">{name}</span>
        <Pencil className="w-3 h-3 shrink-0 text-[var(--ws-label-3)] group-hover:text-[var(--ws-accent)]" />
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <input
          ref={input}
          className="ws-mac-name-input"
          value={value}
          maxLength={MAX}
          placeholder={t("placeholder")}
          aria-label={t("label")}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") {
              e.stopPropagation();
              setEditing(false);
            }
          }}
        />
        <button className="ws-icon-btn" onClick={save} title={t("save")}>
          <Check className="w-3.5 h-3.5 text-[var(--ws-green)]" />
        </button>
        <button className="ws-icon-btn" onClick={() => setEditing(false)} title={t("cancel")}>
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      {error && <span className="text-[11px] text-[var(--ws-orange)]">{error}</span>}
    </div>
  );
};
