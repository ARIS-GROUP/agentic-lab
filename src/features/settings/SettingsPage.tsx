// Settings, as a full page in the style of GNOME / Ubuntu Settings: categories on the left,
// grouped rows ("boxed lists") on the right. Every change applies at once.
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faCircleInfo,
  faHouse,
  faMicrophone,
  faScrewdriverWrench,
  faUpRightFromSquare,
  faWaveSquare,
} from "@fortawesome/free-solid-svg-icons";
import type { Widget } from "../home/prefs";
import { FloatPanel } from "../home/FloatPanel";
import { CLOCK_FONTS, saveClockPrefs, useClockPrefs, type ClockPrefs } from "../home/clockPrefs";
import { saveMachinePrefs, useMachinePrefs } from "../home/machinePrefs";
import { VoiceList } from "../voice/VoiceList";
import { splitName, useVoices } from "../voice/useVoices";

export type SettingsPageId = "home" | "voice" | "tools" | "mic" | "about";
type Page = SettingsPageId;
const PAGES: { id: Page; label: string; icon: IconDefinition }[] = [
  { id: "home", label: "Accueil", icon: faHouse },
  { id: "voice", label: "Voix d'Aris", icon: faWaveSquare },
  { id: "tools", label: "Outils de la voix", icon: faScrewdriverWrench },
  { id: "mic", label: "Micro et écoute", icon: faMicrophone },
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
  windowed = false,
  onDetach,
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
  /** In a window of its own (no floating panel around it). */
  windowed?: boolean;
  /** Takes the settings out of the app's window, into a window of their own. */
  onDetach?: (page: Page) => void;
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
  // Search across every setting: the matches replace the page until the query is cleared.
  const [query, setQuery] = useState("");
  const found = searchSettings(query);
  return (
    <SettingsFrame windowed={windowed} onClose={onClose} onDetach={onDetach && (() => onDetach(page))}>
      <div className="settings-page">
        <nav className="settings-nav" aria-label="Catégories">
          <div className="settings-nav-h">Réglages</div>
          <input
            className="settings-search"
            type="search"
            placeholder="Rechercher un réglage"
            aria-label="Rechercher un réglage"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && found[0]) {
                go(found[0].page);
                setQuery("");
              }
            }}
          />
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
          <div className="settings-content">
            {query.trim() ? (
              <SearchResults
                found={found}
                onPick={(p) => {
                  go(p);
                  setQuery("");
                }}
              />
            ) : (
              <>
                {page === "home" && <HomePage widgets={widgets} onToggleWidget={onToggleWidget} />}
                {page === "voice" && <VoicePage onOpenVoice={() => go("tools")} />}
                {page === "tools" && <div className="settings-tools">{voiceTools}</div>}
                {page === "mic" && <MicPage micMuted={micMuted} onToggleMic={onToggleMic} />}
                {page === "about" && <AboutPage />}
              </>
            )}
          </div>
        </div>
      </div>
    </SettingsFrame>
  );
}

/** Around the settings: a floating panel of the app window, or nothing in a window of their own. */
function SettingsFrame({
  windowed,
  onClose,
  onDetach,
  children,
}: {
  windowed: boolean;
  onClose: () => void;
  onDetach?: () => void;
  children: React.ReactNode;
}) {
  if (windowed) return <>{children}</>;
  return (
    <FloatPanel
      id="settings"
      title="Réglages"
      open
      onClose={onClose}
      className="float-settings"
      actions={
        onDetach && (
          <button
            className="float-panel-x"
            onClick={onDetach}
            aria-label="Sortir les réglages dans leur propre fenêtre"
            title="Sortir dans une fenêtre (pour un autre écran)"
          >
            <FontAwesomeIcon icon={faUpRightFromSquare} />
          </button>
        )
      }
    >
      {children}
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
      <MachineGroup />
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

/** The machine widget: which parts it shows. */
function MachineGroup() {
  const prefs = useMachinePrefs();
  return (
    <Group title="Widget Machine" hint="Le processeur et la mémoire sont toujours affichés.">
      <Row title="Carte graphique" subtitle="Charge, mémoire vidéo, température et puissance">
        <Switch
          on={prefs.gpu}
          onChange={() => saveMachinePrefs({ ...prefs, gpu: !prefs.gpu })}
          label="Carte graphique"
        />
      </Row>
      <Row title="Disques" subtitle="Place occupée sur chaque disque">
        <Switch on={prefs.disks} onChange={() => saveMachinePrefs({ ...prefs, disks: !prefs.disks })} label="Disques" />
      </Row>
    </Group>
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

/** Every setting, by page, with the words someone may type to find it. */
const SETTINGS_INDEX: { page: Page; title: string; words: string }[] = [
  { page: "home", title: "Widgets Campus et Machine", words: "accueil widget campus machine afficher" },
  { page: "home", title: "Horloge : style numérique ou analogique", words: "heure horloge cadran aiguilles" },
  { page: "home", title: "Police de l'heure : Apple, Néon, Digital, Élégant", words: "heure police style neon apple" },
  { page: "home", title: "Format 12 heures, secondes, date", words: "heure am pm secondes date" },
  { page: "home", title: "Widget Machine : carte graphique, disques", words: "gpu disque processeur memoire" },
  { page: "home", title: "Position des panneaux", words: "replacer panneaux fenetres position" },
  { page: "voice", title: "Voix d'Aris : choisir une voix", words: "voix homme femme elevenlabs parler" },
  {
    page: "tools",
    title: "Outils de la voix : moteurs, essais, modèle local",
    words: "whisper ollama test diagnostic moteur",
  },
  { page: "mic", title: "Micro : couper ou rétablir", words: "micro muet couper" },
  { page: "mic", title: "Mot d'éveil « Hey Aris »", words: "eveil hey aris ecoute" },
  { page: "mic", title: "Conversation continue", words: "conversation ecoute suite enchainer" },
  {
    page: "mic",
    title: "Autorisations du micro (app et Windows)",
    words: "autorisation permission windows confidentialite",
  },
  { page: "about", title: "À propos : version, licence, moteurs", words: "version licence mit mise a jour github" },
];

const fold = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Settings whose title or words contain every word of the query. */
function searchSettings(query: string) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return SETTINGS_INDEX.filter((it) => {
    const hay = fold(`${it.title} ${it.words} ${PAGES.find((p) => p.id === it.page)?.label ?? ""}`);
    return words.every((w) => hay.includes(w));
  });
}

function SearchResults({ found, onPick }: { found: typeof SETTINGS_INDEX; onPick: (p: Page) => void }) {
  if (!found.length) return <p className="pref-hint">Aucun réglage ne correspond.</p>;
  return (
    <Group>
      {found.map((it) => (
        <button key={it.title} className="pref-row pref-result" onClick={() => onPick(it.page)}>
          <span className="pref-text">
            {it.title}
            <small>{PAGES.find((p) => p.id === it.page)?.label}</small>
          </span>
          <span className="pref-go" aria-hidden>
            ›
          </span>
        </button>
      ))}
    </Group>
  );
}

function AboutPage() {
  const [engines, setEngines] = useState<Record<string, unknown> | null>(null);
  const [version, setVersion] = useState<{ current: string; latest: string | null } | null>(null);
  useEffect(() => {
    void fetch("/__agenticlab/voice/version")
      .then((r) => r.json())
      .then(setVersion)
      .catch(() => {});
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
        <div className="about-name">AgenticLab</div>
        <p className="about-text">
          Un campus vivant pour tes sessions Claude Code : chaque session est un agent à son bureau, rangé dans son lab.
          Aris, l'assistant vocal local, te dit ce qu'ils font et leur transmet tes demandes.
        </p>
      </div>
      <Group title="Application">
        <Row title="Version" subtitle={version ? `Dernière publiée : ${version.latest ?? "inconnue"}` : undefined}>
          <span className="mono">{version?.current ?? "-"}</span>
        </Row>
        <Row title="Licence" subtitle="Logiciel libre : utilisation, modification et partage permis">
          <span>MIT</span>
        </Row>
        <Row title="Fonctionne en local" subtitle="Reconnaissance vocale et modèle de langue sur cette machine" />
      </Group>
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
