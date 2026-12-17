import { useEffect, useState } from "react";
import { appConfig } from "./config";

/**
 * The app's name and logo, chosen in Settings > Personnalisation. Empty values fall back to the configuration
 * (brand.name) and to no logo. The logo is kept as a data URL in local storage, so nothing leaves the machine.
 */
export interface Brand {
  name: string;
  logo: string;
}

const KEY = "agenticlab.brand.v1";
const EVENT = "agenticlab:brand";
/** Largest logo accepted (data URL length): about 400 KB of image. */
export const MAX_LOGO = 550_000;

export function readBrand(): Brand {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Brand>;
    return { name: typeof v.name === "string" ? v.name : "", logo: typeof v.logo === "string" ? v.logo : "" };
  } catch {
    return { name: "", logo: "" };
  }
}

export function saveBrand(b: Brand) {
  localStorage.setItem(KEY, JSON.stringify(b));
  window.dispatchEvent(new CustomEvent(EVENT));
}

/** The name to show: the chosen one, otherwise the configured one. */
export const brandName = (b: Brand) => b.name.trim() || appConfig.brand.name;

/** The brand, updated at once when it changes here or in the settings window. */
export function useBrand(): Brand {
  const [b, setB] = useState(readBrand);
  useEffect(() => {
    const update = () => setB(readBrand());
    const fromOther = (e: StorageEvent) => e.key === KEY && update();
    window.addEventListener(EVENT, update);
    window.addEventListener("storage", fromOther);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener("storage", fromOther);
    };
  }, []);
  return b;
}
