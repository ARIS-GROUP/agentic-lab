import { useEffect, useState } from "react";

/** What the machine widget shows, chosen in Settings > Accueil. */
export interface MachinePrefs {
  gpu: boolean;
  disks: boolean;
}

const KEY = "agenticlab.machine.v1";
const EVENT = "agenticlab:machine-prefs";
const DEFAULT: MachinePrefs = { gpu: true, disks: true };

const read = (): MachinePrefs => {
  try {
    return { ...DEFAULT, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<MachinePrefs>) };
  } catch {
    return DEFAULT;
  }
};

export function saveMachinePrefs(p: MachinePrefs) {
  localStorage.setItem(KEY, JSON.stringify(p));
  window.dispatchEvent(new CustomEvent(EVENT));
}

/** The machine widget preferences, updated at once when they change in the settings. */
export function useMachinePrefs(): MachinePrefs {
  const [prefs, setPrefs] = useState(read);
  useEffect(() => {
    const update = () => setPrefs(read());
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
