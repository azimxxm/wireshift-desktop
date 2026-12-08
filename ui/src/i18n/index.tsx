import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

export type Lang = "uz" | "en" | "ru";
export const LANGS: { id: Lang; label: string }[] = [
  { id: "uz", label: "O'zbekcha" },
  { id: "en", label: "English" },
  { id: "ru", label: "Русский" },
];

/**
 * One dictionary per component: the Uzbek object is the source of truth for keys,
 * en and ru must have the same keys (TypeScript checks it).
 * "{name}" placeholders are filled from the vars object.
 */
export type Dict<T extends Record<string, string>> = { uz: T; en: T; ru: T };
export const defineDict = <T extends Record<string, string>>(d: Dict<T>) => d;

const KEY = "wireshift.lang";

const detect = (): Lang => {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "uz" || saved === "en" || saved === "ru") return saved;
  } catch {
    // no storage: use the default
  }
  // Uzbek until the user picks another language in Settings
  return "uz";
};

// plain helpers (formatShortDate etc.) read the language without a hook
let current: Lang = detect();
export const getLang = () => current;

const LangContext = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({
  lang: current,
  setLang: () => {},
});

export const LangProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [lang, setLangState] = useState<Lang>(current);
  const setLang = useCallback((l: Lang) => {
    current = l;
    document.documentElement.lang = l;
    try {
      localStorage.setItem(KEY, l);
    } catch {
      // language just won't persist
    }
    setLangState(l);
  }, []);
  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
};

export const useLang = () => useContext(LangContext);

export const fill = (text: string, vars?: Record<string, string | number>) =>
  vars
    ? text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m))
    : text;

/** const t = useT(dict); t("save") / t("savedCount", { n: 3 }) */
export const useT = <T extends Record<string, string>>(dict: Dict<T>) => {
  const { lang } = useLang();
  return useCallback(
    (key: keyof T, vars?: Record<string, string | number>) =>
      fill((dict[lang][key] ?? dict.uz[key]) as string, vars),
    [dict, lang],
  );
};
