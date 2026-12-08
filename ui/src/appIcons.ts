import { invoke } from "@tauri-apps/api/core";

/** Logos the user can pick in Settings: the bundled one, then the cut storyboard sets */
export interface AppIconOption {
  id: string;
  src: string;
  set: "default" | "flat" | "3d";
}

const range = (prefix: string, set: AppIconOption["set"]) =>
  Array.from({ length: 10 }, (_, i) => {
    const id = `${prefix}-${String(i + 1).padStart(2, "0")}`;
    return { id, src: `/logos/${id}.png`, set };
  });

export const APP_ICONS: AppIconOption[] = [
  { id: "default", src: "/app-icon.png", set: "default" },
  ...range("v1", "flat"),
  ...range("v2", "3d"),
];

export const appIconSrc = (id: string) =>
  (APP_ICONS.find((i) => i.id === id) ?? APP_ICONS[0]).src;

/** Pushes the chosen logo to the Dock; "default" restores the bundle icon */
export const applyAppIcon = async (id: string) => {
  if (id === "default" || !APP_ICONS.some((i) => i.id === id)) {
    await invoke("set_app_icon", { png: null });
    return;
  }
  const res = await fetch(appIconSrc(id));
  if (!res.ok) throw new Error(`logo ${id} not found`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  await invoke("set_app_icon", { png: Array.from(bytes) });
};
