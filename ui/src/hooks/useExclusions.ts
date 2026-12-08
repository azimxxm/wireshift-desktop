import { useCallback, useEffect, useState } from "react";

/** Phone files the user chose not to copy to the Mac, kept per device */
const keyFor = (udid: string) => `wireshift.exclusions.${udid}`;

const load = (udid?: string): Set<string> => {
  if (!udid) return new Set();
  try {
    const raw = localStorage.getItem(keyFor(udid));
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
};

export const useExclusions = (udid?: string) => {
  const [excluded, setExcluded] = useState<Set<string>>(() => load(udid));

  useEffect(() => {
    setExcluded(load(udid));
  }, [udid]);

  const save = useCallback(
    (next: Set<string>) => {
      setExcluded(next);
      if (!udid) return;
      try {
        localStorage.setItem(keyFor(udid), JSON.stringify(Array.from(next)));
      } catch {
        // storage full or blocked: the list just won't survive a restart
      }
    },
    [udid],
  );

  const add = useCallback(
    (paths: string[]) => save(new Set([...excluded, ...paths])),
    [excluded, save],
  );
  const remove = useCallback(
    (paths: string[]) => {
      const next = new Set(excluded);
      paths.forEach((p) => next.delete(p));
      save(next);
    },
    [excluded, save],
  );
  const clear = useCallback(() => save(new Set()), [save]);

  return { excluded, add, remove, clear };
};

export type Exclusions = ReturnType<typeof useExclusions>;
