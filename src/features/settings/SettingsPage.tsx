// Settings, as a full page in the style of GNOME / Ubuntu Settings: categories on the left,
// grouped rows ("boxed lists") on the right. Every change applies at once.
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { appConfig } from "../../core/config";
import { MAX_LOGO, readBrand, saveBrand, useBrand } from "../../core/brand";
import { saveTheme, THEMES, useTheme } from "../../core/theme";
import { SecurityPage } from "../security/SecurityPage";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faAward,
  faCircleInfo,
  faHouse,
  faMagnifyingGlass,
  faMicrochip,
  faPalette,
  faMicrophone,
  faScrewdriverWrench,
  faShieldHalved,
  faUpRightFromSquare,
  faWaveSquare,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import type { Widget } from "../home/prefs";
import { FloatPanel } from "../home/FloatPanel";
import { CLOCK_FONTS, saveClockPrefs, useClockPrefs, type ClockPrefs } from "../home/clockPrefs";
import { saveMachinePrefs, useMachinePrefs } from "../home/machinePrefs";
import { VoiceList } from "../voice/VoiceList";
import { splitName, useVoices } from "../voice/useVoices";
import { LANGS, lang, setLang, t } from "../../i18n";

export type SettingsPageId = "home" | "custom" | "voice" | "model" | "tools" | "mic" | "security" | "about" | "credits";
type Page = SettingsPageId;
const PAGES: { id: Page; label: string; icon: IconDefinition }[] = [
  { id: "home", label: t("Accueil"), icon: faHouse },
  { id: "custom", label: t("Personnalisation"), icon: faPalette },
  { id: "voice", label: t("Voix d'Aris"), icon: faWaveSquare },
  { id: "model", label: t("Modèle d'Aris"), icon: faMicrochip },
  { id: "tools", label: t("Outils de la voix"), icon: faScrewdriverWrench },
  { id: "mic", label: t("Micro et écoute"), icon: faMicrophone },
  { id: "security", label: t("Sécurité"), icon: faShieldHalved },
  { id: "about", label: t("À propos"), icon: faCircleInfo },
  { id: "credits", label: t("Crédits"), icon: faAward },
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
  const [page, setPage] = useState<Page>(() => {
    // A page that no longer exists (an older version) falls back to the first one.
    const saved = localStorage.getItem(PAGE_KEY) as Page | null;
    return start || (saved && PAGES.some((p) => p.id === saved) ? saved : "home");
  });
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
        <nav className="settings-nav" aria-label={t("Catégories")}>
          <label className="settings-search">
            <input
              type="search"
              placeholder={t("Rechercher")}
              aria-label={t("Rechercher un réglage")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && found[0]) {
                  go(found[0].page);
                  setQuery("");
                }
              }}
            />
            {query && (
              <button
                className="settings-search-clear"
                onClick={() => setQuery("")}
                aria-label={t("Effacer la recherche")}
              >
                <FontAwesomeIcon icon={faXmark} />
              </button>
            )}
            <FontAwesomeIcon icon={faMagnifyingGlass} aria-hidden />
          </label>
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
                {page === "custom" && <CustomPage />}
                {page === "voice" && <VoicePage onOpenVoice={() => go("tools")} />}
                {page === "model" && <ModelPage />}
                {page === "tools" && <div className="settings-tools">{voiceTools}</div>}
                {page === "mic" && <MicPage micMuted={micMuted} onToggleMic={onToggleMic} />}
                {page === "security" && <SecurityPage Group={Group} Row={Row} Switch={Switch} />}
                {page === "about" && <AboutPage />}
                {page === "credits" && <CreditsPage />}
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
      title={t("Réglages")}
      open
      onClose={onClose}
      className="float-settings"
      minW={1010}
      minH={765}
      actions={
        onDetach && (
          <button
            className="float-panel-x"
            onClick={onDetach}
            aria-label={t("Sortir les réglages dans leur propre fenêtre")}
            title={t("Sortir dans une fenêtre (pour un autre écran)")}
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
      <Group title={t("Widgets")}>
        <Row title={t("Campus")} subtitle={t("Agents ouverts, labs et tâches, en haut à gauche")}>
          <Switch on={widgets.campus} onChange={() => onToggleWidget("campus")} label={t("Widgets du campus")} />
        </Row>
        <Row title={t("Machine")} subtitle={t("Heure, processeur et mémoire, en haut à droite")}>
          <Switch on={widgets.system} onChange={() => onToggleWidget("system")} label={t("Widgets de la machine")} />
        </Row>
      </Group>
      <ClockGroup />
      <MachineGroup />
      <Group title={t("Panneaux")}>
        <Row title={t("Position des panneaux")} subtitle={t("Remet chaque panneau déplacé à sa place d'origine")}>
          <button className="pref-button" onClick={resetPanels}>
            {t("Replacer")}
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
    <Group title={t("Widget Machine")} hint={t("Le processeur et la mémoire sont toujours affichés.")}>
      <Row title={t("Carte graphique")} subtitle={t("Charge, mémoire vidéo, température et puissance")}>
        <Switch
          on={prefs.gpu}
          onChange={() => saveMachinePrefs({ ...prefs, gpu: !prefs.gpu })}
          label={t("Carte graphique")}
        />
      </Row>
      <Row title={t("Disques")} subtitle={t("Place occupée sur chaque disque")}>
        <Switch
          on={prefs.disks}
          onChange={() => saveMachinePrefs({ ...prefs, disks: !prefs.disks })}
          label={t("Disques")}
        />
      </Row>
    </Group>
  );
}

/** The home clock: digital or analog, 24 or 12 hours, seconds, date. Applied at once. */
function ClockGroup() {
  const prefs = useClockPrefs();
  const set = (p: Partial<ClockPrefs>) => saveClockPrefs({ ...prefs, ...p });
  return (
    <Group title={t("Horloge")}>
      <Row title={t("Style")} subtitle={t("Grands chiffres, ou cadran à aiguilles")}>
        <span className="pref-segment" role="radiogroup" aria-label={t("Style de l'horloge")}>
          {(
            [
              ["digital", t("Numérique")],
              ["analog", t("Analogique")],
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
      <Row title={t("Police de l'heure")} subtitle={t("Seule l'heure change de style, pas le jour ni la date")}>
        <span className="pref-segment" role="radiogroup" aria-label={t("Police de l'heure")}>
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
      <Row title={t("Format 12 heures")} subtitle={t("AM et PM au lieu de 0 à 23 h")}>
        <Switch on={prefs.hour12} onChange={() => set({ hour12: !prefs.hour12 })} label={t("Format 12 heures")} />
      </Row>
      <Row title={t("Secondes")}>
        <Switch on={prefs.seconds} onChange={() => set({ seconds: !prefs.seconds })} label={t("Secondes")} />
      </Row>
      <Row title={t("Date")}>
        <Switch on={prefs.date} onChange={() => set({ date: !prefs.date })} label={t("Date")} />
      </Row>
    </Group>
  );
}

function VoicePage({ onOpenVoice }: { onOpenVoice: () => void }) {
  const { voices, current, currentVoice, choose, error } = useVoices();
  return (
    <>
      <Group title={t("Voix utilisée")}>
        <Row
          title={currentVoice ? splitName(currentVoice.name).short : t("Aucune voix ElevenLabs")}
          subtitle={
            currentVoice ? splitName(currentVoice.name).style : t("Aris parle alors avec une voix locale (Piper)")
          }
        />
      </Group>
      <Group
        title={t("Choisir une voix")}
        hint={t("Le changement s'applique à la phrase suivante. Le bouton lecture fait entendre un court exemple.")}
      >
        <div className="pref-voices">
          {error ? (
            <p className="pref-hint">{error}</p>
          ) : (
            <VoiceList voices={voices} current={current} onChoose={choose} />
          )}
        </div>
      </Group>
      <Group title={t("Avancé")}>
        <Row title={t("Moteurs et diagnostic")} subtitle={t("Reconnaissance vocale, modèle local, essais du micro")}>
          <button className="pref-button" onClick={onOpenVoice}>
            {t("Ouvrir")}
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
        <Row title={t("Micro")} subtitle={t("Coupé, Aris ne t'entend plus mais continue de répondre et de travailler")}>
          <Switch on={!micMuted} onChange={onToggleMic} label={t("Micro")} />
        </Row>
        <Row
          title={t("Mot d'éveil « Hey Aris »")}
          subtitle={t(
            "Aris écoute en continu et démarre quand il entend son nom. Pris en compte au prochain lancement.",
          )}
        >
          <Switch on={wake} onChange={toggleWake} label={t("Mot d'éveil")} />
        </Row>
        <Row
          title={t("Conversation continue")}
          subtitle={t(
            "Après chaque réponse, Aris t'écoute encore quelques secondes : tu enchaînes sans redire « Hey Aris »",
          )}
        >
          <Switch on={converse} onChange={toggleConverse} label={t("Conversation continue")} />
        </Row>
      </Group>
      <MicAccess />
      <Group
        title={t("Fin de phrase")}
        hint={t(
          "L'écoute s'arrête seule environ 0,8 seconde après ta dernière parole, si le modèle de détection est installé.",
        )}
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
        win.device === false && t("l'accès au micro de l'appareil"),
        win.apps === false && t("l'accès des applications au micro"),
        win.desktop === false && t("l'accès des applications de bureau au micro"),
      ].filter(Boolean)
    : [];
  return (
    <Group
      title={t("Autorisations")}
      hint={t("Ces réglages n'existent que dans l'application de bureau, pas dans un navigateur.")}
    >
      <Row
        title={t("Donner le micro à Aris sans demander")}
        subtitle={t(
          "AgenticLab autorise lui-même le micro pour sa propre page : la fenêtre de demande ne revient plus à chaque lancement.",
        )}
      >
        {auto === null ? (
          <span className="dim">{t("indisponible")}</span>
        ) : (
          <Switch on={auto} onChange={toggle} label={t("Micro sans demander")} />
        )}
      </Row>
      <Row
        title="Windows"
        subtitle={
          !win
            ? t("État inconnu.")
            : blocked.length
              ? t("Bloqué par Windows : {list}. Active-le dans les réglages de confidentialité.", {
                  list: blocked.join(", "),
                })
              : t("Windows autorise le micro pour AgenticLab.")
        }
      >
        <span className="pref-actions">
          <button className="tool" onClick={check}>
            {t("Vérifier")}
          </button>
          <button className="tool" onClick={() => invoke("open_mic_settings").catch(() => {})}>
            {t("Réglages Windows")}
          </button>
        </span>
      </Row>
    </Group>
  );
}

/** Every setting, by page, with the words someone may type to find it. */
const SETTINGS_INDEX: { page: Page; title: string; words: string }[] = [
  {
    page: "security",
    title: t("Sécurité : verrouillage, Windows Hello, code à 6 chiffres"),
    words:
      "securite mfa verrou windows hello totp code authentification security lock unlock authentication seguridad bloqueo desbloquear autenticacion",
  },
  {
    page: "security",
    title: t("Clés d'API : ElevenLabs, Tavily, Brave"),
    words: "cle api key elevenlabs tavily brave secret clave llave",
  },
  {
    page: "home",
    title: t("Widgets Campus et Machine"),
    words: "accueil widget campus machine afficher home show display inicio mostrar",
  },
  {
    page: "home",
    title: t("Horloge : style numérique ou analogique"),
    words: "heure horloge cadran aiguilles clock time analog digital reloj hora analogico",
  },
  {
    page: "home",
    title: t("Police de l'heure : Apple, Néon, Digital, Élégant"),
    words: "heure police style neon apple font clock typeface fuente reloj hora",
  },
  {
    page: "home",
    title: t("Format 12 heures, secondes, date"),
    words: "heure am pm secondes date hours seconds time 12 horas segundos fecha hora",
  },
  {
    page: "home",
    title: t("Widget Machine : carte graphique, disques"),
    words: "gpu disque processeur memoire disk disks processor memory ram cpu disco procesador memoria",
  },
  {
    page: "home",
    title: t("Position des panneaux"),
    words: "replacer panneaux fenetres position reset panels windows paneles ventanas restablecer",
  },
  {
    page: "custom",
    title: t("Personnalisation : nom et logo de l'application"),
    words:
      "nom logo marque studio lab titre image personnaliser name brand title customize nombre marca titulo personalizar imagen",
  },
  {
    page: "custom",
    title: t("Langue de l'application"),
    words: "langue language idioma anglais english espagnol spanish francais french",
  },
  {
    page: "voice",
    title: t("Voix d'Aris : choisir une voix"),
    words: "voix homme femme elevenlabs parler voice speak man woman voz hablar hombre mujer",
  },
  {
    page: "model",
    title: t("Modèle d'Aris : choisir, installer"),
    words: "modele ollama gemma qwen vram carte graphique llm ia model graphics card gpu modelo tarjeta grafica",
  },
  {
    page: "tools",
    title: t("Outils de la voix : moteurs, essais, modèle local"),
    words: "whisper ollama test diagnostic moteur engine speech recognition motor reconocimiento diagnostico prueba",
  },
  {
    page: "mic",
    title: t("Micro : couper ou rétablir"),
    words: "micro muet couper microphone mute mic silenciar microfono",
  },
  {
    page: "mic",
    title: t("Mot d'éveil « Hey Aris »"),
    words: "eveil hey aris ecoute wake word listen palabra activacion escuchar",
  },
  {
    page: "mic",
    title: t("Conversation continue"),
    words: "conversation ecoute suite enchainer continuous conversation follow up continua conversacion escuchar",
  },
  {
    page: "mic",
    title: t("Autorisations du micro (app et Windows)"),
    words:
      "autorisation permission windows confidentialite privacy permissions microphone permiso privacidad microfono",
  },
  {
    page: "credits",
    title: t("Crédits : contributeurs, moteurs, licences"),
    words:
      "credits licence police orbitron icones font awesome moteurs whisper ollama contributeurs mentions license licencia contributors engines motores colaboradores",
  },
  {
    page: "about",
    title: t("À propos : version, licence, moteurs"),
    words: "version licence mit mise a jour github license update about acerca licencia actualizacion",
  },
];

const fold = (text: string) =>
  text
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
  if (!found.length) return <p className="pref-hint">{t("Aucun réglage ne correspond.")}</p>;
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

interface ModelInfo {
  tag: string;
  label: string;
  sizeGB: number;
  vramGB: number;
  vramSource: string;
  tier: string;
  note: string;
}
interface ModelsState {
  active: string;
  cpuOnly: boolean;
  ollama: boolean;
  installed: { name: string; size: number; params: string }[];
  vramGB: number | null;
  catalog: ModelInfo[];
  pulls: Record<string, { status: string; done: number; total: number; error?: string }>;
}

const FIT_TEXT = {
  ok: t("Tient sur ta carte"),
  tight: t("Juste"),
  no: t("Trop gros pour ta carte"),
  unknown: "",
};

/** The language model of Aris: what fits this machine, switched at once, installed from here. */
function ModelPage() {
  const [st, setSt] = useState<ModelsState | null>(null);
  const [hw, setHw] = useState<{
    cpu: { name: string; threads: number };
    memTotal?: number;
    gpu: { name: string } | null;
  } | null>(null);
  useEffect(() => {
    void fetch("/__agenticlab/voice/machine")
      .then((r) => r.json())
      .then(setHw)
      .catch(() => {});
  }, []);
  const [err, setErr] = useState<string | null>(null);
  const load = () =>
    fetch("/__agenticlab/voice/models")
      .then((r) => r.json())
      .then((d: ModelsState) => setSt(d))
      .catch(() => setErr(t("Le relais ne répond pas.")));
  useEffect(() => {
    void load();
  }, []);
  // While something downloads, follow its progress.
  const pulling = !!st && Object.values(st.pulls).some((p) => p.status === "pulling");
  useEffect(() => {
    if (!pulling) return;
    const id = setInterval(() => void load(), 1500);
    return () => clearInterval(id);
  }, [pulling]);
  const post = (what: "use" | "pull", name: string) =>
    fetch(`/__agenticlab/voice/models/${what}`, { method: "POST", body: JSON.stringify({ name }) })
      .then((r) => r.json())
      .then((d: { error?: string }) => {
        setErr(d.error ?? null);
        void load();
      })
      .catch(() => setErr(t("Le relais ne répond pas.")));
  if (!st) return <p className="pref-hint">{err ?? t("Lecture des modèles…")}</p>;
  const has = (tag: string) => st.installed.some((m) => m.name === tag);
  const fit = (m: ModelInfo): keyof typeof FIT_TEXT =>
    st.vramGB === null ? "unknown" : m.vramGB <= st.vramGB - 0.5 ? "ok" : m.vramGB <= st.vramGB + 1 ? "tight" : "no";
  const others = st.installed.filter((m) => !st.catalog.some((c) => c.tag === m.name));
  // Advice: the largest model that leaves room on the graphics card (2 GB for the rest), or a light one
  // on the processor in game mode or without a card.
  const room = st.vramGB !== null && !st.cpuOnly ? st.vramGB - 2 : null;
  const advised =
    room !== null
      ? [...st.catalog].reverse().find((m) => m.vramGB <= room)
      : (st.catalog.find((m) => m.tag === "ministral-3:3b") ?? st.catalog[0]);
  return (
    <>
      <Group
        title={t("1. Vérification des composants")}
        hint={t("Lue sur ce PC, pour conseiller le modèle qui lui convient.")}
      >
        <Row title={t("Processeur")} subtitle={hw?.cpu.name || t("Lecture…")}>
          <span className="mono">{hw ? t("{n} fils", { n: hw.cpu.threads }) : "-"}</span>
        </Row>
        <Row title={t("Mémoire vive")}>
          <span className="mono">{hw?.memTotal ? t("{n} Go", { n: Math.round(hw.memTotal / 2 ** 30) }) : "-"}</span>
        </Row>
        <Row title={t("Carte graphique")} subtitle={hw?.gpu?.name ?? t("Aucune carte NVIDIA détectée")}>
          <span className="mono">{st.vramGB ? t("{n} Go de mémoire vidéo", { n: st.vramGB }) : "-"}</span>
        </Row>
        {advised && (
          <Row
            title={t("Conseillé : {label}", { label: advised.label })}
            subtitle={
              st.cpuOnly || room === null
                ? t("Un modèle léger, adapté au processeur")
                : t("Le plus complet qui laisse au moins 2 Go de mémoire vidéo libre ({need} Go sur {total})", {
                    need: advised.vramGB,
                    total: st.vramGB ?? 0,
                  })
            }
          >
            {st.active === advised.tag ? (
              <span className="pref-state" data-ok>
                {t("Utilisé")}
              </span>
            ) : has(advised.tag) ? (
              <button className="pref-button" onClick={() => void post("use", advised.tag)}>
                {t("Utiliser")}
              </button>
            ) : (
              <button className="pref-button" disabled={!st.ollama} onClick={() => void post("pull", advised.tag)}>
                {t("Installer")}
              </button>
            )}
          </Row>
        )}
      </Group>
      <Group
        hint={
          st.vramGB
            ? t("Ta carte graphique a {n} Go de mémoire vidéo. Le changement s'applique à la phrase suivante d'Aris.", {
                n: st.vramGB,
              })
            : t("Carte graphique non détectée : les petits modèles tournent aussi sur le processeur, plus lentement.")
        }
      >
        <Row
          title={t("Modèle utilisé")}
          subtitle={st.ollama ? t("Ollama, en local") : t("Ollama ne répond pas : lance-le pour changer de modèle")}
        >
          <span className="mono">{st.active}</span>
        </Row>
      </Group>
      <Group title={t("Mode jeu")}>
        <Row
          title={t("Aris sur le processeur")}
          subtitle={t(
            "Le modèle tourne sur le processeur et la mémoire vive : la carte graphique reste libre pour tes jeux. Réponses un peu plus lentes ; un petit modèle (Ministral 3 3B, Qwen 3.5 2B) est conseillé.",
          )}
        >
          <Switch
            on={st.cpuOnly}
            onChange={() =>
              void fetch("/__agenticlab/voice/models/game", {
                method: "POST",
                body: JSON.stringify({ on: !st.cpuOnly }),
              })
                .then((r) => r.json())
                .then((d: ModelsState) => setSt(d))
                .catch(() => setErr(t("Le relais ne répond pas.")))
            }
            label={t("Mode jeu")}
          />
        </Row>
      </Group>
      {err && <p className="pref-hint pref-err">{err}</p>}
      <Group
        title={t("Modèles conseillés")}
        hint={t("Du plus léger au plus gros. La mémoire indiquée compte une conversation longue.")}
      >
        {st.catalog.map((m) => {
          const p = st.pulls[m.tag];
          const f = fit(m);
          return (
            <div key={m.tag} className="pref-row model-row" data-fit={f}>
              <span className="pref-text">
                {m.label} <span className="mono dim">{m.tag}</span>
                <small>
                  {t(
                    m.vramSource === "estimated"
                      ? "{note} · {size} Go à télécharger · environ {vram} Go de mémoire vidéo (estimé)"
                      : "{note} · {size} Go à télécharger · environ {vram} Go de mémoire vidéo",
                    { note: m.note, size: m.sizeGB, vram: m.vramGB },
                  )}
                </small>
                {FIT_TEXT[f] && <small className="model-fit">{FIT_TEXT[f]}</small>}
              </span>
              {st.active === m.tag ? (
                <span className="pref-state" data-ok>
                  {t("Utilisé")}
                </span>
              ) : has(m.tag) ? (
                <button className="pref-button" onClick={() => void post("use", m.tag)}>
                  {t("Utiliser")}
                </button>
              ) : p?.status === "pulling" ? (
                <span className="model-progress" aria-label={t("Téléchargement")}>
                  <i style={{ width: `${p.total ? (p.done / p.total) * 100 : 3}%` }} />
                </span>
              ) : (
                <button className="pref-button" disabled={!st.ollama} onClick={() => void post("pull", m.tag)}>
                  {p?.status === "error" ? t("Réessayer") : t("Installer")}
                </button>
              )}
            </div>
          );
        })}
      </Group>
      {!!others.length && (
        <Group title={t("Autres modèles installés")}>
          {others.map((m) => (
            <Row
              key={m.name}
              title={m.name}
              subtitle={t("{params} · {size} Go", { params: m.params, size: (m.size / 1e9).toFixed(1) })}
            >
              {st.active === m.name ? (
                <span className="pref-state" data-ok>
                  {t("Utilisé")}
                </span>
              ) : (
                <button className="pref-button" onClick={() => void post("use", m.name)}>
                  {t("Utiliser")}
                </button>
              )}
            </Row>
          ))}
        </Group>
      )}
    </>
  );
}

/** Theme of the app: a set of colours that go together, and the accent on its own if wanted. */
function ThemeGroup() {
  const choice = useTheme();
  const current = THEMES.find((th) => th.id === choice.id) ?? THEMES[0];
  return (
    <Group
      title={t("Thème")}
      hint={t("Fond, panneaux, barre de titre, textes et boutons changent ensemble, tout de suite.")}
    >
      <div className="theme-grid">
        {THEMES.map((th) => (
          <button
            key={th.id}
            className={`theme-card ${th.id === current.id ? "on" : ""}`}
            onClick={() => saveTheme({ id: th.id, accent: "" })}
            aria-pressed={th.id === current.id}
            style={{ background: th.bg, color: th.text, borderColor: th.id === current.id ? th.accent : th.border }}
          >
            <span className="theme-bar" style={{ background: th.topbar }} />
            <span className="theme-body">
              <span className="theme-panel" style={{ background: th.surface2, borderColor: th.border }}>
                <i style={{ background: th.accent }} />
                <i style={{ background: th.muted }} />
              </span>
            </span>
            <span className="theme-name">{th.label}</span>
          </button>
        ))}
      </div>
      <Row
        title={t("Couleur d'accent")}
        subtitle={choice.accent ? t("Choisie à la main") : t("Celle du thème {name}", { name: current.label })}
      >
        <span className="pref-actions">
          <input
            type="color"
            className="pref-color"
            value={choice.accent || current.accent}
            onChange={(e) => saveTheme({ id: current.id, accent: e.target.value })}
            aria-label={t("Couleur d'accent")}
          />
          {choice.accent && (
            <button className="pref-button" onClick={() => saveTheme({ id: current.id, accent: "" })}>
              {t("Celle du thème")}
            </button>
          )}
        </span>
      </Row>
    </Group>
  );
}

/** Personalisation: the app's name and logo, shown in the title bar. Applied at once. */
function CustomPage() {
  const brand = useBrand();
  const [name, setName] = useState(brand.name);
  const [err, setErr] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!/^image\/(png|jpeg|webp|svg\+xml|gif)$/.test(f.type))
      return setErr(t("Choisis une image PNG, JPG, WebP, SVG ou GIF."));
    const r = new FileReader();
    r.onload = () => {
      const url = String(r.result ?? "");
      if (url.length > MAX_LOGO) return setErr(t("Image trop lourde : 400 Ko au plus."));
      setErr(null);
      saveBrand({ ...readBrand(), logo: url });
    };
    r.readAsDataURL(f);
  };
  return (
    <>
      <Group
        title={t("Langue")}
        hint={t(
          "L'application se recharge dans la langue choisie. Les traductions viennent des contributeurs sur GitHub.",
        )}
      >
        <Row title={t("Langue de l'application")}>
          <span className="pref-segment" role="radiogroup" aria-label={t("Langue de l'application")}>
            {LANGS.map((l) => (
              <button
                key={l.id}
                role="radio"
                aria-checked={lang === l.id}
                className={lang === l.id ? "on" : ""}
                onClick={() => lang !== l.id && setLang(l.id)}
              >
                {l.label}
              </button>
            ))}
          </span>
        </Row>
      </Group>
      <Group
        title={t("Application")}
        hint={t("En haut à gauche de la fenêtre : le logo s'il y en a un, sinon le nom.")}
      >
        <Row title={t("Nom")} subtitle={t("Par défaut : {name}", { name: appConfig.brand.name })}>
          <input
            className="pref-input"
            value={name}
            maxLength={32}
            placeholder={appConfig.brand.name}
            aria-label={t("Nom de l'application")}
            onChange={(e) => {
              setName(e.target.value);
              saveBrand({ ...readBrand(), name: e.target.value });
            }}
          />
        </Row>
        <Row title={t("Logo")} subtitle={t("Une image carrée de préférence, 400 Ko au plus")}>
          <span className="pref-actions">
            {brand.logo && <img className="pref-logo" src={brand.logo} alt={t("Logo actuel")} />}
            <button className="pref-button" onClick={() => file.current?.click()}>
              {brand.logo ? t("Changer") : t("Envoyer un logo")}
            </button>
            {brand.logo && (
              <button className="pref-button" onClick={() => saveBrand({ ...readBrand(), logo: "" })}>
                {t("Retirer")}
              </button>
            )}
          </span>
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
            hidden
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </Row>
        {err && <p className="pref-hint pref-err">{err}</p>}
      </Group>
      <ThemeGroup />
      <Group>
        <Row title={t("Revenir aux valeurs d'origine")} subtitle={t("Nom, logo et thème")}>
          <button
            className="pref-button"
            onClick={() => {
              setName("");
              saveBrand({ name: "", logo: "" });
              saveTheme({ id: "nuit", accent: "" });
            }}
          >
            {t("Réinitialiser")}
          </button>
        </Row>
      </Group>
    </>
  );
}

/** People who worked on AgenticLab (GitHub accounts). */
const CONTRIBUTORS = ["Kobunix", "vanatorr"];

function AboutPage() {
  const [version, setVersion] = useState<{ current: string; latest: string | null } | null>(null);
  useEffect(() => {
    void fetch("/__agenticlab/voice/version")
      .then((r) => r.json())
      .then(setVersion)
      .catch(() => {});
  }, []);
  return (
    <>
      <div className="about-card">
        <div className="about-name brand-name">AgenticLab</div>
        <p className="about-text">
          {t(
            "Un campus vivant pour tes sessions Claude Code. Chaque session est un agent assis à son bureau, rangé dans son lab : tu vois d'un coup d'œil qui travaille, qui attend une réponse et qui est libre.",
          )}
        </p>
      </div>
      <Group title={t("Application")}>
        <Row
          title={t("Version")}
          subtitle={version ? t("Dernière publiée : {v}", { v: version.latest ?? t("inconnue") }) : undefined}
        >
          <span className="mono">{version?.current ?? "-"}</span>
        </Row>
        <Row title={t("Licence")} subtitle={t("Logiciel libre : utilisation, modification et partage permis")}>
          <span>MIT</span>
        </Row>
        <Row
          title={t("Fonctionne en local")}
          subtitle={t("Reconnaissance vocale et modèle de langue sur cette machine")}
        />
      </Group>
    </>
  );
}

/** Who made AgenticLab, the engines it runs on, and the works it uses with their licences. */
function CreditsPage() {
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
  const link = (url: string) => () => void invoke("open_web", { url }).catch(() => {});
  return (
    <>
      <Group title={t("Contributeurs")}>
        {CONTRIBUTORS.map((c) => (
          <Row
            key={c}
            title={c}
            subtitle={c === "Kobunix" ? t("Conception et direction, KobuDEV, ARIS GROUP") : t("Contributeur")}
          >
            <button className="pref-button" onClick={link(`https://github.com/${c}`)}>
              GitHub
            </button>
          </Row>
        ))}
      </Group>
      <Group title={t("Moteurs utilisés")} hint={t("L'état est celui de cette machine, à l'instant.")}>
        <Row title={t("Reconnaissance vocale")} subtitle="whisper.cpp">
          {state(e.whisper?.running, t("En marche"), t("Arrêtée"))}
        </Row>
        <Row title={t("Modèle local")} subtitle={e.ollama?.[0] ?? "Ollama"}>
          {state(!!e.ollama?.length, t("Installé"), t("Absent"))}
        </Row>
        <Row title={t("Voix")} subtitle="ElevenLabs">
          {state(e.elevenlabs?.key, t("Clé présente"), t("Voix locale"))}
        </Row>
        <Row title={t("Recherche internet")} subtitle={e.search?.provider ?? t("Tavily ou Brave")}>
          {state(e.search?.key, t("Prête"), t("Sans clé"))}
        </Row>
        <Row title={t("Mot d'éveil")} subtitle={e.listening?.wakeword ?? "openWakeWord"}>
          {state(!!e.listening?.wakeword, t("Prêt"), t("Absent"))}
        </Row>
      </Group>
      <Group title={t("Intégrés à l'application")}>
        {SHIPPED.map(([name, use, licence, url]) => (
          <Row key={name} title={name} subtitle={`${use} · ${licence}`}>
            <button className="pref-button" onClick={link(url)}>
              {t("Site")}
            </button>
          </Row>
        ))}
      </Group>
      <Group title={t("Utilisés à côté")} hint={t("Installés séparément, chacun sous sa propre licence.")}>
        {RUNTIME.map(([name, use, licence, url]) => (
          <Row key={name} title={name} subtitle={`${use} · ${licence}`}>
            <button className="pref-button" onClick={link(url)}>
              {t("Site")}
            </button>
          </Row>
        ))}
      </Group>
      <Group title={t("Mentions")}>
        <Row
          title={t("Modèles de langue")}
          subtitle={t("Gemma, Qwen et Ministral gardent leur propre licence, indiquée sur leur page ollama.com")}
        />
        <Row title={t("Météo")} subtitle={t("Données Open-Meteo, licence CC BY 4.0")} />
        <Row
          title={t("Services en ligne (facultatifs)")}
          subtitle={t("ElevenLabs, Tavily et Brave suivent leurs propres conditions")}
        />
        <Row title="AgenticLab" subtitle={t("Licence MIT, détail complet dans docs/credits.md du dépôt")} />
      </Group>
    </>
  );
}

/** Works shipped with the app: name, use, licence, site. */
const SHIPPED: [string, string, string, string][] = [
  [
    "Orbitron",
    t("Police du logo, par The League of Moveable Type"),
    "SIL Open Font License 1.1",
    "https://github.com/theleagueof/orbitron",
  ],
  [
    "Font Awesome Free",
    t("Icônes de l'interface"),
    t("icônes CC BY 4.0, code MIT"),
    "https://fontawesome.com/license/free",
  ],
  ["PixiJS", t("Dessin de la ville"), "MIT", "https://pixijs.com"],
  ["React", t("Interface"), "MIT", "https://react.dev"],
  ["Tauri", t("Fenêtre de l'application"), t("MIT ou Apache 2.0"), "https://tauri.app"],
  ["ONNX Runtime Web", t("Moteur d'écoute"), "MIT", "https://onnxruntime.ai"],
];

/** Engines used at run time, installed separately. */
const RUNTIME: [string, string, string, string][] = [
  ["whisper.cpp", t("Reconnaissance vocale"), "MIT", "https://github.com/ggml-org/whisper.cpp"],
  ["Silero VAD", t("Fin de phrase"), "MIT", "https://github.com/snakers4/silero-vad"],
  ["openWakeWord", t("Mot d'éveil « Hey Aris »"), "Apache 2.0", "https://github.com/dscripka/openWakeWord"],
  ["Piper", t("Voix locale"), "MIT", "https://github.com/rhasspy/piper"],
  ["Ollama", t("Modèles de langue locaux"), "MIT", "https://ollama.com"],
];
