/** Appearance, theme, motion and single-key shortcuts. These four preferences are the only things this app stores in the browser. */
import { useSyncExternalStore } from "react";

export type Theme = "system" | "light" | "dark";
/** Two looks of one layout. Each has a light and a dark theme; the colours are in src/styles/tokens.css. */
export type Appearance = "mono" | "glow";
export const APPEARANCES: readonly { value: Appearance; label: string }[] = [
  { value: "mono", label: "Mono" },
  { value: "glow", label: "Glow" },
];
export type Motion = "system" | "reduced" | "full";

const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => listeners.delete(notify);
};

/** A stored choice between fixed values. The default is not stored. */
function setting<T extends string>(key: string, values: readonly T[], fallback: T) {
  let value = fallback;
  try {
    const stored = localStorage.getItem(key) as T | null;
    if (stored && values.includes(stored)) value = stored;
  } catch {
    // Storage can be switched off; a choice then lasts until the page is closed.
  }
  return {
    get: () => value,
    set(next: T) {
      value = next;
      try {
        if (next === fallback) localStorage.removeItem(key);
        else localStorage.setItem(key, next);
      } catch {
        // As above.
      }
      apply();
      for (const notify of listeners) notify();
    },
  };
}

const appearance = setting<Appearance>("tribunal-dashboard:appearance", ["mono", "glow"], "mono");
const theme = setting<Theme>("tribunal-dashboard:theme", ["system", "light", "dark"], "system");
const motion = setting<Motion>("tribunal-dashboard:motion", ["system", "reduced", "full"], "system");
/** Shortcuts of one letter. They can be switched off, because speech input and unsteady hands press keys by accident. */
const keys = setting<"on" | "off">("tribunal-dashboard:keys", ["on", "off"], "on");
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
const systemStill = window.matchMedia("(prefers-reduced-motion: reduce)");

/** True when nothing may move. For animation in scripts; style sheets read `html[data-motion]`. */
export const isStill = () => motion.get() === "reduced" || (motion.get() === "system" && systemStill.matches);

function apply() {
  const { classList, dataset } = document.documentElement;
  classList.toggle("dark", theme.get() === "dark" || (theme.get() === "system" && systemDark.matches));
  dataset.appearance = appearance.get();
  if (isStill()) dataset.motion = "reduced";
  else delete dataset.motion;
}
apply();
for (const query of [systemDark, systemStill]) {
  query.addEventListener("change", () => {
    apply();
    for (const notify of listeners) notify();
  });
}

/** For the few things that are drawn, not only coloured, in two ways. Everything else reads tokens. */
export const useAppearance = () => [useSyncExternalStore(subscribe, appearance.get, appearance.get), appearance.set] as const;
export const useTheme = () => [useSyncExternalStore(subscribe, theme.get), theme.set] as const;
export const useKeys = () => [useSyncExternalStore(subscribe, keys.get) === "on", (on: boolean) => keys.set(on ? "on" : "off")] as const;

export function useStill() {
  const still = useSyncExternalStore(subscribe, isStill);
  return [still, (next: boolean) => motion.set(next === systemStill.matches ? "system" : next ? "reduced" : "full")] as const;
}
