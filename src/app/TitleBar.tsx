import { t } from "../i18n";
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
import { brandName, useBrand } from "../core/brand";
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
  const brand = useBrand();
  // Sections of the application, shown as full-height tabs in the title bar.
  const sections: { id: string; label: string; hint: string; on: boolean; go: () => void; icon: IconDefinition }[] = [
    {
      id: "home",
      label: t("Accueil"),
      hint: t("Aris et le campus en un coup d'œil"),
      on: view === "home",
      go: () => switchView("home"),
      icon: faHouse,
    },
    {
      id: "city",
      label: t("Ville"),
      hint: t("Le campus en vue isométrique"),
      on: view === "city",
      go: () => switchView("city"),
      icon: faCity,
    },
    {
      id: "console",
      label: t("Console"),
      hint: t("Indicateurs, réseau des agents et une file par lab"),
      on: view === "console",
      go: () => switchView("console"),
      icon: faTerminal,
    },
    {
      id: "activity",
      label: t("Activité"),
      hint: t("Tout ce que font les agents, en direct"),
      on: view === "activity",
      go: () => switchView("activity"),
      icon: faWaveSquare,
    },
  ];
  return (
    <header className={`titlebar ${brand.logo ? "with-logo" : ""}`} data-tauri-drag-region>
      <div className="tb-brand" data-tauri-drag-region>
        {/* The logo when one is set, otherwise the name: never both. */}
        {brand.logo ? (
          <img className="brand-logo" src={brand.logo} alt={brandName(brand)} data-tauri-drag-region />
        ) : (
          <span className="brand-name" data-tauri-drag-region>
            {brandName(brand)}
          </span>
        )}
      </div>
      <nav className="tb-switch" role="tablist" aria-label={t("Sections")}>
        {sections.map((it) => (
          <button key={it.id} className="tb-tab" role="tab" aria-selected={it.on} onClick={it.go}>
            <FontAwesomeIcon icon={it.icon} />
            <span>{it.label}</span>
          </button>
        ))}
      </nav>
      <div className="tb-spacer" data-tauri-drag-region>
        <span className="tb-summary" data-tauri-drag-region>
          {t("{agents} · {busy}", {
            agents: agents.length > 1 ? t("{n} agents", { n: agents.length }) : t("{n} agent", { n: agents.length }),
            busy: busyCount > 1 ? t("{n} occupés", { n: busyCount }) : t("{n} occupé", { n: busyCount }),
          })}
          {waitCount > 0 && <b className="warn"> · {t("{n} en attente de toi", { n: waitCount })}</b>}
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
          aria-label={micMuted ? t("Rétablir le micro") : t("Couper le micro")}
          data-tip={
            micMuted
              ? t("Micro coupé : Aris ne t'entend plus (il continue de répondre et de travailler)")
              : t("Couper le micro")
          }
        >
          <FontAwesomeIcon icon={micMuted ? faMicrophoneSlash : faMicrophone} />
        </button>
        <button
          className="tb-icon"
          onClick={onOpenTools}
          aria-label={t("Réglages et outils de la voix")}
          data-tip={t("Réglages et outils de la voix")}
        >
          <FontAwesomeIcon icon={faGear} />
        </button>
        <button
          className={`tb-icon ${onTop ? "on" : ""}`}
          onClick={toggleTop}
          aria-pressed={onTop}
          aria-label={t("Premier plan")}
          data-tip={t("Garder la fenêtre au premier plan")}
        >
          <FontAwesomeIcon icon={faThumbtack} />
        </button>
        <UpdateButton />
      </div>
      <WindowControls />
    </header>
  );
}
