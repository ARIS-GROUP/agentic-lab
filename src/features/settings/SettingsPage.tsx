// Settings, as a full page in the style of GNOME / Ubuntu Settings: categories on the left,
// grouped rows ("boxed lists") on the right. Every change applies at once.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCircleInfo,
  faHouse,
  faKeyboard,
  faMicrophone,
  faScrewdriverWrench,
  faWaveSquare,
} from "@fortawesome/free-solid-svg-icons";
import type { Widget } from "../home/prefs";
import { FloatPanel } from "../home/FloatPanel";
import { CLOCK_FONTS, saveClockPrefs, useClockPrefs, type ClockPrefs } from "../home/clockPrefs";
import { VoiceList } from "../voice/VoiceList";
import { splitName, useVoices } from "../voice/useVoices";

export type SettingsPageId = "home" | "voice" | "tools" | "mic" | "keys" | "about";
type Page = SettingsPageId;
const PAGES: { id: Page; label: string; icon: IconDefinition }[] = [
  { id: "home", label: "Accueil", icon: faHouse },
  { id: "voice", label: "Voix d'Aris", icon: faWaveSquare },
  { id: "tools", label: "Outils de la voix", icon: faScrewdriverWrench },
  { id: "mic", label: "Micro et écoute", icon: faMicrophone },
  { id: "keys", label: "Raccourcis", icon: faKeyboard },
  { id: "about", label: "À propos", icon: faCircleInfo },
];
const PAGE_KEY = "agenticlab.settings.page.v1";
const WAKE_KEY = "agenticlab.wake.v1";
const CONVERSE_KEY = "agenticlab.converse.v1";

export function SettingsPage({
  widgets,
  onToggleWidget,
  micMuted,
  onToggleMic,
  voiceTools,
  start,
  onClose,
}: {
  widgets: Record<Widget, boolean>;
  onToggleWidget: (id: Widget) => void;
  micMuted: boolean;
  onToggleMic: () => void;
  /** The voice engines, tests and models (former Voix page of the beta tab). */
  voiceTools: React.ReactNode;
  /** Page to open on; the last one seen otherwise. */
  start?: Page | null;
  onClose: () => void;
}) {
  const [page, setPage] = useState<Page>(() => start || (localStorage.getItem(PAGE_KEY) as Page | null) || "home");
  const go = (p: Page) => {
    localStorage.setItem(PAGE_KEY, p);
    setPage(p);
  };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  const title = PAGES.find((p) => p.id === page)?.label ?? "";
  return (
    <FloatPanel id="settings" title="Réglages" open onClose={onClose} className="float-settings">
      <div className="settings-page">
        <nav className="settings-nav" aria-label="Catégories">
          <div className="settings-nav-h">Réglages</div>
          {PAGES.map((p) => (
            <button
              key={p.id}
              className="settings-cat"
              aria-current={page === p.id ? "page" : undefined}
              onClick={() => go(p.id)}
            >
              <FontAwesomeIcon icon={p.icon} fixedWidth />
              <span>{p.label}</span>
            </button>
          ))}
        </nav>
        <div className="settings-main">
          <header className="settings-head">
            <h2>{title}</h2>
          </header>
          <div className="settings-content">
            {page === "home" && <HomePage widgets={widgets} onToggleWidget={onToggleWidget} />}
            {page === "voice" && <VoicePage onOpenVoice={() => go("tools")} />}
            {page === "tools" && <div className="settings-tools">{voiceTools}</div>}
            {page === "mic" && <MicPage micMuted={micMuted} onToggleMic={onToggleMic} />}
            {page === "keys" && <KeysPage />}
            {page === "about" && <AboutPage />}
          </div>
        </div>
      </div>
    </FloatPanel>
  );
}

/** A titled group of rows. */
function Group({ title, hint, children }: { title?: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="pref-group">
      {title && <h3>{title}</h3>}
      {hint && <p className="pref-hint">{hint}</p>}
      <div className="pref-list">{children}</div>
    </div>
  );
}

function Row({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="pref-row">
      <span className="pref-text">
        {title}
        {subtitle && <small>{subtitle}</small>}
      </span>
      {children}
    </div>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <input type="checkbox" role="switch" className="pref-switch" checked={on} onChange={onChange} aria-label={label} />
  );
}

function HomePage({
  widgets,
  onToggleWidget,
}: {
  widgets: Record<Widget, boolean>;
  onToggleWidget: (id: Widget) => void;
}) {
  const resetPanels = () => {
    for (const k of Object.keys(localStorage)) if (/^agenticlab\.panel\..+\.v1$/.test(k)) localStorage.removeItem(k);
    location.reload();
  };
  return (
    <>
      <Group title="Widgets">
        <Row title="Campus" subtitle="Agents ouverts, labs et tâches, en haut à gauche">
          <Switch on={widgets.campus} onChange={() => onToggleWidget("campus")} label="Widgets du campus" />
        </Row>
        <Row title="Machine" subtitle="Heure, processeur et mémoire, en haut à droite">
          <Switch on={widgets.system} onChange={() => onToggleWidget("system")} label="Widgets de la machine" />
        </Row>
      </Group>
      <ClockGroup />
      <Group title="Panneaux">
        <Row title="Position des panneaux" subtitle="Remet chaque panneau déplacé à sa place d'origine">
          <button className="pref-button" onClick={resetPanels}>
            Replacer
          </button>
        </Row>
      </Group>
    </>
  );
}

/** The home clock: digital or analog, 24 or 12 hours, seconds, date. Applied at once. */
function ClockGroup() {
  const prefs = useClockPrefs();
  const set = (p: Partial<ClockPrefs>) => saveClockPrefs({ ...prefs, ...p });
  return (
    <Group title="Horloge">
      <Row title="Style" subtitle="Grands chiffres, ou cadran à aiguilles">
        <span className="pref-segment" role="radiogroup" aria-label="Style de l'horloge">
          {(
            [
              ["digital", "Numérique"],
              ["analog", "Analogique"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              role="radio"
              aria-checked={prefs.style === id}
              className={prefs.style === id ? "on" : ""}
              onClick={() => set({ style: id })}
            >
              {label}
            </button>
          ))}
        </span>
      </Row>
      <Row title="Police de l'heure" subtitle="Seule l'heure change de style, pas le jour ni la date">
        <span className="pref-segment" role="radiogroup" aria-label="Police de l'heure">
          {CLOCK_FONTS.map(([id, label]) => (
            <button
              key={id}
              role="radio"
              aria-checked={prefs.font === id}
              className={prefs.font === id ? "on" : ""}
              onClick={() => set({ font: id })}
            >
              {label}
            </button>
          ))}
        </span>
      </Row>
      <Row title="Format 12 heures" subtitle="AM et PM au lieu de 0 à 23 h">
        <Switch on={prefs.hour12} onChange={() => set({ hour12: !prefs.hour12 })} label="Format 12 heures" />
      </Row>
      <Row title="Secondes">
        <Switch on={prefs.seconds} onChange={() => set({ seconds: !prefs.seconds })} label="Secondes" />
      </Row>
      <Row title="Date">
        <Switch on={prefs.date} onChange={() => set({ date: !prefs.date })} label="Date" />
      </Row>
    </Group>
  );
}

function VoicePage({ onOpenVoice }: { onOpenVoice: () => void }) {
  const { voices, current, currentVoice, choose, error } = useVoices();
  return (
    <>
      <Group title="Voix utilisée">
        <Row
          title={currentVoice ? splitName(currentVoice.name).short : "Aucune voix ElevenLabs"}
          subtitle={currentVoice ? splitName(currentVoice.name).style : "Aris parle alors avec une voix locale (Piper)"}
        />
      </Group>
      <Group
        title="Choisir une voix"
        hint="Le changement s'applique à la phrase suivante. Le bouton lecture fait entendre un court exemple."
      >
        <div className="pref-voices">
          {error ? (
            <p className="pref-hint">{error}</p>
          ) : (
            <VoiceList voices={voices} current={current} onChoose={choose} />
          )}
        </div>
      </Group>
      <Group title="Avancé">
        <Row title="Moteurs et diagnostic" subtitle="Reconnaissance vocale, modèle local, essais du micro">
          <button className="pref-button" onClick={onOpenVoice}>
            Ouvrir
          </button>
        </Row>
      </Group>
    </>
  );
}

function MicPage({ micMuted, onToggleMic }: { micMuted: boolean; onToggleMic: () => void }) {
  const [wake, setWake] = useState(() => localStorage.getItem(WAKE_KEY) !== "0");
  const toggleWake = () => {
    localStorage.setItem(WAKE_KEY, wake ? "0" : "1");
    setWake(!wake);
  };
  const [converse, setConverse] = useState(() => localStorage.getItem(CONVERSE_KEY) !== "0");
  const toggleConverse = () => {
    localStorage.setItem(CONVERSE_KEY, converse ? "0" : "1");
    setConverse(!converse);
  };
  return (
    <>
      <Group>
        <Row title="Micro" subtitle="Coupé, Aris ne t'entend plus mais continue de répondre et de travailler">
          <Switch on={!micMuted} onChange={onToggleMic} label="Micro" />
        </Row>
        <Row
          title="Mot d'éveil « Hey Aris »"
          subtitle="Aris écoute en continu et démarre quand il entend son nom. Pris en compte au prochain lancement."
        >
          <Switch on={wake} onChange={toggleWake} label="Mot d'éveil" />
        </Row>
        <Row
          title="Conversation continue"
          subtitle="Après chaque réponse, Aris t'écoute encore quelques secondes : tu enchaînes sans redire « Hey Aris »"
        >
          <Switch on={converse} onChange={toggleConverse} label="Conversation continue" />
        </Row>
      </Group>
      <MicAccess />
      <Group
        title="Fin de phrase"
        hint="L'écoute s'arrête seule environ 0,8 seconde après ta dernière parole, si le modèle de détection est installé."
      />
    </>
  );
}

interface WindowsMic {
  device: boolean | null;
  apps: boolean | null;
  desktop: boolean | null;
}

/** Who lets Aris use the microphone: the app itself (no prompt at every launch), and Windows. */
function MicAccess() {
  const [auto, setAuto] = useState<boolean | null>(null);
  const [win, setWin] = useState<WindowsMic | null>(null);
  const check = () => {
    invoke<boolean>("mic_auto").then(setAuto, () => setAuto(null));
    invoke<WindowsMic>("mic_windows_status").then(setWin, () => setWin(null));
  };
  useEffect(check, []);
  const toggle = () => {
    const next = !auto;
    invoke("set_mic_auto", { value: next }).then(
      () => setAuto(next),
      () => {},
    );
  };
  const blocked = win
    ? [
        win.device === false && "l'accès au micro de l'appareil",
        win.apps === false && "l'accès des applications au micro",
        win.desktop === false && "l'accès des applications de bureau au micro",
      ].filter(Boolean)
    : [];
  return (
    <Group
      title="Autorisations"
      hint="Ces réglages n'existent que dans l'application de bureau, pas dans un navigateur."
    >
      <Row
        title="Donner le micro à Aris sans demander"
        subtitle="AgenticLab autorise lui-même le micro pour sa propre page : la fenêtre de demande ne revient plus à chaque lancement."
      >
        {auto === null ? (
          <span className="dim">indisponible</span>
        ) : (
          <Switch on={auto} onChange={toggle} label="Micro sans demander" />
        )}
      </Row>
      <Row
        title="Windows"
        subtitle={
          !win
            ? "État inconnu."
            : blocked.length
              ? `Bloqué par Windows : ${blocked.join(", ")}. Active-le dans les réglages de confidentialité.`
              : "Windows autorise le micro pour AgenticLab."
        }
      >
        <span className="pref-actions">
          <button className="tool" onClick={check}>
            Vérifier
          </button>
          <button className="tool" onClick={() => invoke("open_mic_settings").catch(() => {})}>
            Réglages Windows
          </button>
        </span>
      </Row>
    </Group>
  );
}

const KEYS: [string, string][] = [
  ["Espace", "Parler à Aris, puis envoyer"],
  ["Échap", "Fermer une fenêtre, les réglages ou la visionneuse"],
  ["Molette", "Zoomer dans la ville ou dans une image"],
  ["Glisser", "Déplacer la ville, un panneau ou une image"],
  ["← →", "Image précédente ou suivante dans la visionneuse"],
];

function KeysPage() {
  return (
    <Group>
      {KEYS.map(([k, what]) => (
        <Row key={k} title={what}>
          <kbd className="pref-kbd">{k}</kbd>
        </Row>
      ))}
    </Group>
  );
}

function AboutPage() {
  const [engines, setEngines] = useState<Record<string, unknown> | null>(null);
  useEffect(() => {
    void fetch("/__agenticlab/voice/status")
      .then((r) => r.json())
      .then(setEngines)
      .catch(() => setEngines({}));
  }, []);
  const e = (engines ?? {}) as {
    whisper?: { running?: boolean };
    ollama?: string[];
    elevenlabs?: { key?: boolean };
    search?: { key?: boolean; provider?: string | null };
    listening?: { vad?: boolean; wakeword?: string | null };
  };
  const state = (ok: boolean | undefined, yes: string, no: string) => (
    <span className="pref-state" data-ok={ok || undefined}>
      {ok ? yes : no}
    </span>
  );
  return (
    <>
      <div className="about-card">
        <svg viewBox="0 0 200 200" className="about-mark" aria-hidden>
          <circle cx="100" cy="100" r="74" className="core-ring core-ring-outer" />
          <circle cx="100" cy="100" r="46" className="core-ring core-ring-inner" />
          <circle cx="100" cy="100" r="22" className="core-heart" />
        </svg>
        <div className="about-name">AgenticLab</div>
        <div className="pref-hint">Version 0.1.0 · Licence MIT · Logiciel libre</div>
      </div>
      <Group title="Moteurs">
        <Row title="Reconnaissance vocale" subtitle="whisper.cpp">
          {state(e.whisper?.running, "En marche", "Arrêtée")}
        </Row>
        <Row title="Modèle local" subtitle={e.ollama?.[0] ?? "Ollama"}>
          {state(!!e.ollama?.length, "Installé", "Absent")}
        </Row>
        <Row title="Voix" subtitle="ElevenLabs">
          {state(e.elevenlabs?.key, "Clé présente", "Voix locale")}
        </Row>
        <Row title="Recherche internet" subtitle={e.search?.provider ?? "Tavily ou Brave"}>
          {state(e.search?.key, "Prête", "Sans clé")}
        </Row>
        <Row title="Mot d'éveil" subtitle={e.listening?.wakeword ?? "openWakeWord"}>
          {state(!!e.listening?.wakeword, "Prêt", "Absent")}
        </Row>
      </Group>
      <Group title="Projet">
        <Row title="Code source" subtitle="github.com/ARIS-GROUP/agentic-lab" />
      </Group>
    </>
  );
}
