// PixiJS v8 generates its shaders with new Function: this module avoids relaxing the CSP (no unsafe-eval).
import "pixi.js/unsafe-eval";
import ReactDOM from "react-dom/client";
import { App } from "./app/App";
import { loadAppConfig } from "./core/config";
import "./styles/index.css";

// Studios, director name and brand come from the local configuration: load it before the first render.
void loadAppConfig().finally(() => ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(<App />));

// Every window error is reported to the local relay, which writes it to a log.
const report = (what: string) =>
  void fetch("/__agenticlab/voice/clienterror", { method: "POST", body: what.slice(0, 1500) }).catch(() => {});
window.addEventListener("error", (e) => report(`erreur : ${e.message} (${e.filename}:${e.lineno})`));
window.addEventListener("unhandledrejection", (e) =>
  report(`promesse rejetée : ${String(e.reason?.message ?? e.reason)}`),
);

// No browser context menu inside the application.
window.addEventListener("contextmenu", (e) => e.preventDefault());
