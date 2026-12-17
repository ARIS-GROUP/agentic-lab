// PixiJS v8 generates its shaders with new Function: this module avoids relaxing the CSP (no unsafe-eval).
import "pixi.js/unsafe-eval";
import ReactDOM from "react-dom/client";
import { App } from "./app/App";
import { SettingsWindow } from "./app/SettingsWindow";
import { WebBar } from "./app/WebBar";
import type { SettingsPageId } from "./features/settings/SettingsPage";
import { loadAppConfig } from "./core/config";
import { followTheme } from "./core/theme";

// Colours of the chosen theme, before the first render (and in step with the other windows).
followTheme();
import "./styles/index.css";

// Studios, director name and brand come from the local configuration: load it before the first render.
// The settings window (index.html?window=settings) shows only the settings.
const params = new URLSearchParams(location.search);
const root = () =>
  params.get("window") === "webbar" ? (
    <WebBar url={params.get("url") ?? ""} />
  ) : params.get("window") === "settings" ? (
    <SettingsWindow start={(params.get("page") as SettingsPageId | null) ?? null} />
  ) : (
    <App />
  );
void loadAppConfig().finally(() => ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(root()));

// Every window error is reported to the local relay, which writes it to a log.
const report = (what: string) =>
  void fetch("/__agenticlab/voice/clienterror", { method: "POST", body: what.slice(0, 1500) }).catch(() => {});
window.addEventListener("error", (e) => report(`erreur : ${e.message} (${e.filename}:${e.lineno})`));
window.addEventListener("unhandledrejection", (e) =>
  report(`promesse rejetée : ${String(e.reason?.message ?? e.reason)}`),
);

// No browser context menu inside the application.
window.addEventListener("contextmenu", (e) => e.preventDefault());
