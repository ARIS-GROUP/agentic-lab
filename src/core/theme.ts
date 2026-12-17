import { t } from "../i18n";
import { useEffect, useState } from "react";

/**
 * Themes of the app: every colour that has to go with the others (backgrounds, surfaces, panels, title and
 * status bars, texts, accent). Chosen in Settings > Personnalisation; the accent can be set on its own too.
 */
export interface Theme {
  id: string;
  label: string;
  bg: string;
  surface: string;
  surface2: string;
  surface3: string;
  border: string;
  text: string;
  muted: string;
  faint: string;
  accent: string;
  /** Floating panels (translucent) and the settings window (solid). */
  panel: string;
  panelSolid: string;
  topbar: string;
  statusbar: string;
  brand: string;
}

export const THEMES: Theme[] = [
  {
    id: "nuit",
    label: t("Nuit"),
    bg: "#06080c",
    surface: "rgba(13, 17, 24, 0.94)",
    surface2: "#121823",
    surface3: "#18202d",
    border: "#1c2531",
    text: "#d8e0eb",
    muted: "#7a8698",
    faint: "#4e5868",
    accent: "#5ac8fa",
    panel: "rgba(10, 14, 21, 0.88)",
    panelSolid: "#10141b",
    topbar: "linear-gradient(180deg, #0b0f15, #080b10)",
    statusbar: "#080b10",
    brand: "#eef4fb",
  },
  {
    id: "graphite",
    label: t("Graphite"),
    bg: "#09090b",
    surface: "rgba(22, 22, 25, 0.94)",
    surface2: "#18181b",
    surface3: "#222226",
    border: "#26262b",
    text: "#e4e4e7",
    muted: "#8b8b94",
    faint: "#55555d",
    accent: "#c8ced8",
    panel: "rgba(18, 18, 21, 0.9)",
    panelSolid: "#141417",
    topbar: "linear-gradient(180deg, #121214, #0c0c0e)",
    statusbar: "#0c0c0e",
    brand: "#fafafa",
  },
  {
    id: "ocean",
    label: t("Océan"),
    bg: "#04100f",
    surface: "rgba(8, 24, 24, 0.94)",
    surface2: "#0b1f1f",
    surface3: "#102a29",
    border: "#163332",
    text: "#d5ece9",
    muted: "#6f9692",
    faint: "#46625f",
    accent: "#2dd4bf",
    panel: "rgba(6, 20, 20, 0.9)",
    panelSolid: "#0a1a1a",
    topbar: "linear-gradient(180deg, #071717, #051111)",
    statusbar: "#051111",
    brand: "#ecfdfa",
  },
  {
    id: "amethyste",
    label: t("Améthyste"),
    bg: "#09060f",
    surface: "rgba(20, 14, 30, 0.94)",
    surface2: "#170f22",
    surface3: "#20162e",
    border: "#2a1e3a",
    text: "#e6defa",
    muted: "#8c7fa6",
    faint: "#5a4f70",
    accent: "#a78bfa",
    panel: "rgba(16, 11, 25, 0.9)",
    panelSolid: "#130d1d",
    topbar: "linear-gradient(180deg, #120c1c, #0c0814)",
    statusbar: "#0c0814",
    brand: "#f5f0ff",
  },
  {
    id: "braise",
    label: t("Braise"),
    bg: "#0d0806",
    surface: "rgba(28, 17, 12, 0.94)",
    surface2: "#1f130d",
    surface3: "#2a1a12",
    border: "#36231a",
    text: "#f0e2d8",
    muted: "#a88d7c",
    faint: "#6d584b",
    accent: "#fb923c",
    panel: "rgba(23, 14, 10, 0.9)",
    panelSolid: "#1a110c",
    topbar: "linear-gradient(180deg, #190f0a, #110a07)",
    statusbar: "#110a07",
    brand: "#fff5ec",
  },
  {
    id: "foret",
    label: t("Forêt"),
    bg: "#050b07",
    surface: "rgba(12, 22, 15, 0.94)",
    surface2: "#0f1d13",
    surface3: "#15281a",
    border: "#1c3323",
    text: "#dcebdf",
    muted: "#7a9682",
    faint: "#4c6353",
    accent: "#4ade80",
    panel: "rgba(9, 18, 12, 0.9)",
    panelSolid: "#0c170f",
    topbar: "linear-gradient(180deg, #0a150d, #060e08)",
    statusbar: "#060e08",
    brand: "#f0fdf4",
  },
];

export interface ThemeChoice {
  id: string;
  /** Accent chosen on its own ("" = the theme's). */
  accent: string;
}

const KEY = "agenticlab.theme.v1";
const EVENT = "agenticlab:theme";

export function readTheme(): ThemeChoice {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<ThemeChoice>;
    return { id: typeof v.id === "string" ? v.id : "nuit", accent: typeof v.accent === "string" ? v.accent : "" };
  } catch {
    return { id: "nuit", accent: "" };
  }
}

export function saveTheme(c: ThemeChoice) {
  localStorage.setItem(KEY, JSON.stringify(c));
  applyTheme(c);
  window.dispatchEvent(new CustomEvent(EVENT));
}

const rgb = (hex: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0x5ac8fa;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** Writes the colours of the chosen theme on the page. */
export function applyTheme(c: ThemeChoice = readTheme()) {
  const t = THEMES.find((x) => x.id === c.id) ?? THEMES[0];
  const accent = /^#[0-9a-f]{6}$/i.test(c.accent) ? c.accent : t.accent;
  const [r, g, b] = rgb(accent);
  const vars: Record<string, string> = {
    "--a-bg": t.bg,
    "--a-surface": t.surface,
    "--a-surface-2": t.surface2,
    "--a-surface-3": t.surface3,
    "--a-border": t.border,
    "--a-text": t.text,
    "--a-muted": t.muted,
    "--a-faint": t.faint,
    "--a-accent": accent,
    "--a-accent-rgb": `${r} ${g} ${b}`,
    "--a-accent-soft": `rgba(${r}, ${g}, ${b}, 0.14)`,
    "--a-panel": t.panel,
    "--a-panel-solid": t.panelSolid,
    "--a-topbar-bg": t.topbar,
    "--a-statusbar-bg": t.statusbar,
    "--a-brand": t.brand,
  };
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(vars)) root.setProperty(k, v);
}

/** Applies the theme now, and again whenever it changes here or in another window of the app. */
export function followTheme() {
  applyTheme();
  window.addEventListener("storage", (e) => e.key === KEY && applyTheme());
}

/** The theme choice, updated at once when it changes. */
export function useTheme(): ThemeChoice {
  const [c, setC] = useState(readTheme);
  useEffect(() => {
    const update = () => setC(readTheme());
    const fromOther = (e: StorageEvent) => e.key === KEY && update();
    window.addEventListener(EVENT, update);
    window.addEventListener("storage", fromOther);
    return () => {
      window.removeEventListener(EVENT, update);
      window.removeEventListener("storage", fromOther);
    };
  }, []);
  return c;
}
