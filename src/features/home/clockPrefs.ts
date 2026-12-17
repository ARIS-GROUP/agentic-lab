import { t } from "../../i18n";
import { useEffect, useState } from "react";

/** How the home clock looks, chosen in Settings > Accueil. */
export interface ClockPrefs {
  style: "digital" | "analog";
  hour12: boolean;
  seconds: boolean;
  date: boolean;
  /** Look of the time only (the day and date keep the app font). */
  font: ClockFont;
}

export type ClockFont = "apple" | "neon" | "digital" | "serif";
export const CLOCK_FONTS: [ClockFont, string][] = [
  ["apple", "Apple"],
  ["neon", t("Néon")],
  ["digital", "Digital"],
  ["serif", t("Élégant")],
];

const KEY = "agenticlab.clock.v1";
const EVENT = "agenticlab:clock-prefs";
export const DEFAULT_CLOCK: ClockPrefs = { style: "digital", hour12: false, seconds: false, date: true, font: "apple" };

export function readClockPrefs(): ClockPrefs {
  try {
    return { ...DEFAULT_CLOCK, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<ClockPrefs>) };
  } catch {
    return DEFAULT_CLOCK;
  }
}

export function saveClockPrefs(p: ClockPrefs) {
  localStorage.setItem(KEY, JSON.stringify(p));
  window.dispatchEvent(new CustomEvent(EVENT));
}

/** The clock preferences, updated at once when they change in the settings. */
export function useClockPrefs(): ClockPrefs {
  const [prefs, setPrefs] = useState(readClockPrefs);
  useEffect(() => {
    const update = () => setPrefs(readClockPrefs());
    const fromOther = (e: StorageEvent) => e.key === KEY && update(); // the settings window
    window.addEventListener(EVENT, update);
    window.addEventListener("storage", fromOther);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener("storage", fromOther);
    };
  }, []);
  return prefs;
}
