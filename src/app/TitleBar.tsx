import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import {
  faCity,
  faHouse,
  faMicrophone,
  faMicrophoneSlash,
  faGear,
  faTerminal,
  faWaveSquare,
  faThumbtack,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { appConfig } from "../core/config";
import type { AgentView } from "../core/types";
import { clock } from "../lib/format";
import { WindowControls } from "../components/WindowControls";
import { UpdateButton } from "./UpdateButton";
import type { View } from "../views/navigation";

/** Top bar of the frameless window: brand, section tabs, summary, tools and window buttons. */
export function TitleBar({
  view,
  switchView,
  onOpenTools,
  agents,
  busyCount,
  waitCount,
  now,
  micMuted,
  toggleMic,
  onTop,
  toggleTop,
}: {
  view: View;
  switchView: (v: View) => void;
  /** Opens the settings at the voice tools. */
  onOpenTools: () => void;
  agents: AgentView[];
  busyCount: number;
  waitCount: number;
  now: number;
  micMuted: boolean;
  toggleMic: () => void;
  onTop: boolean;
  toggleTop: () => void;
}) {
  // Sections of the application, shown as full-height tabs in the title bar.
  const sections: { id: string; label: string; hint: string; on: boolean; go: () => void; icon: IconDefinition }[] = [
    {
      id: "home",
      label: "Accueil",
      hint: "Aris et le campus en un coup d'œil",
      on: view === "home",
      go: () => switchView("home"),
      icon: faHouse,
    },
    {
      id: "city",
      label: "Ville",
      hint: "Le campus en vue isométrique",
      on: view === "city",
      go: () => switchView("city"),
      icon: faCity,
    },
    {
      id: "console",
      label: "Console",
      hint: "Indicateurs, réseau des agents et une file par lab",
      on: view === "console",
      go: () => switchView("console"),
      icon: faTerminal,
    },
    {
      id: "activity",
      label: "Activité",
      hint: "Tout ce que font les agents, en direct",
      on: view === "activity",
      go: () => switchView("activity"),
      icon: faWaveSquare,
    },
  ];
  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="tb-brand" data-tauri-drag-region>
        <svg viewBox="0 0 200 200" className="brand-mark" aria-hidden data-tauri-drag-region>
          <circle cx="100" cy="100" r="74" className="core-ring core-ring-outer" />
          <circle cx="100" cy="100" r="46" className="core-ring core-ring-inner" />
          <circle cx="100" cy="100" r="22" className="core-heart" />
        </svg>
        <span className="brand-name" data-tauri-drag-region>
          {appConfig.brand.name}
        </span>
        {appConfig.brand.by && (
          <span className="brand-by" data-tauri-drag-region>
            {appConfig.brand.by}
          </span>
        )}
      </div>
      <nav className="tb-switch" role="tablist" aria-label="Sections">
        {sections.map((it) => (
          <button key={it.id} className="tb-tab" role="tab" aria-selected={it.on} title={it.hint} onClick={it.go}>
            <FontAwesomeIcon icon={it.icon} />
            <span>{it.label}</span>
          </button>
        ))}
      </nav>
      <div className="tb-spacer" data-tauri-drag-region>
        <span className="tb-summary" data-tauri-drag-region>
          {agents.length} agent{agents.length > 1 ? "s" : ""} · {busyCount} occupé{busyCount > 1 ? "s" : ""}
          {waitCount > 0 && <b className="warn"> · {waitCount} en attente de toi</b>}
        </span>
      </div>
      <div className="tb-tools">
        <span className="tb-clock" data-tauri-drag-region>
          {clock(now)}
        </span>
        <button
          className={`tb-icon ${micMuted ? "danger on" : "listen"}`}
          onClick={toggleMic}
          aria-pressed={micMuted}
          aria-label={micMuted ? "Rétablir le micro" : "Couper le micro"}
          title={
            micMuted
              ? "Micro coupé : Aris ne t'entend plus (il continue de répondre et de travailler)"
              : "Couper le micro"
          }
        >
          <FontAwesomeIcon icon={micMuted ? faMicrophoneSlash : faMicrophone} />
        </button>
        <button
          className="tb-icon"
          onClick={onOpenTools}
          aria-label="Réglages et outils de la voix"
          title="Réglages et outils de la voix"
        >
          <FontAwesomeIcon icon={faGear} />
        </button>
        <button
          className={`tb-icon ${onTop ? "on" : ""}`}
          onClick={toggleTop}
          aria-pressed={onTop}
          aria-label="Premier plan"
          title="Garder la fenêtre au premier plan"
        >
          <FontAwesomeIcon icon={faThumbtack} />
        </button>
        <UpdateButton />
      </div>
      <WindowControls />
    </header>
  );
}
