import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { appConfig } from "./config";
import type { AgentView, Snapshot } from "./types";
import {
  toAgentViews,
  loadOverrides,
  saveOverrides,
  STATUS_COLOR,
  STATUS_LABEL,
  fmtBytes,
  fmtAgo,
  type Identity,
  type Overrides,
} from "./agents";
import { ALL_STUDIOS, FREELANCE, JOBS, hexCss, jobById, studioById, type StudioDef } from "./studios";
import { OfficeScene } from "./office/scene";
import VoicePanel from "./VoicePanel";
import TaskPanel, { useTasks } from "./Tasks";
import Activity from "./Activity";
import ArisOrb from "./ArisOrb";
import { savePseudo, useContextFill, usePseudos } from "./pseudos";
import "./App.css";

type View = "home" | "city" | "console" | "activity" | "voice";
const BETA: View[] = ["console", "activity", "voice"];
const NAV_KEY = "agenticlab.nav.open.v1",
  BETA_KEY = "agenticlab.beta.last.v1";
const VIEW_KEY = "agenticlab.view.v2"; // v2: the home view is the default view

const STALE_MS = 6000;
const HIST = 60; // samples kept for the charts (≈ 2 min)
const MAX_EVENTS = 120;

type Status = AgentView["status"];
const STATUSES: Status[] = ["busy", "waiting", "idle", "unknown"];
const asStatus = (s: string | null): Status => (s === "busy" || s === "idle" || s === "waiting" ? s : "unknown");

/** Event actually observed since the app was opened (no made-up activity). */
interface Ev {
  id: number;
  ts: number;
  sessionId: string;
  name: string;
  kind: "open" | "close" | "status" | "msg";
  status: Status;
  /** For a message between agents: recipient and text. */
  to?: string | null;
  text?: string;
}

/** Message between sessions reported by the Claude Code hook. */
interface HookMsg {
  kind?: "msg" | "stop";
  ts: number;
  sessionId: string;
  tool: string;
  to: string | null;
  message: string;
}

interface History {
  ts: number;
  primed: boolean;
  sysCpu: number[];
  sysMem: number[];
  cpu: Map<string, number[]>;
  last: Map<string, { name: string; status: Status }>;
  events: Ev[];
  seq: number;
}

const push = (a: number[], v: number) => {
  a.push(v);
  if (a.length > HIST) a.shift();
};

/** Merges a snapshot into the local history (charts + transition log). */
function ingest(h: History, s: Snapshot) {
  if (s.ts <= h.ts) return;
  h.ts = s.ts;
  push(h.sysCpu, s.system.cpuPct);
  push(h.sysMem, s.system.memTotal ? (s.system.memUsed / s.system.memTotal) * 100 : 0);
  const seen = new Map<string, { name: string; status: Status }>();
  const ev = (sessionId: string, name: string, kind: Ev["kind"], status: Status) => {
    h.events.unshift({ id: ++h.seq, ts: s.ts, sessionId, name, kind, status });
    if (h.events.length > MAX_EVENTS) h.events.pop();
  };
  for (const x of s.sessions) {
    const name = x.agent ?? x.name ?? `Session ${x.sessionId.slice(0, 8)}`;
    const status = asStatus(x.status);
    seen.set(x.sessionId, { name, status });
    let c = h.cpu.get(x.sessionId);
    if (!c) h.cpu.set(x.sessionId, (c = []));
    push(c, x.proc?.cpuPct ?? 0);
    const prev = h.last.get(x.sessionId);
    if (!h.primed) continue;
    if (!prev) ev(x.sessionId, name, "open", status);
    else if (prev.status !== status) ev(x.sessionId, name, "status", status);
  }
  for (const [id, p] of h.last) {
    if (!seen.has(id)) {
      ev(id, p.name, "close", "unknown");
      h.cpu.delete(id);
    }
  }
  h.last = seen;
  h.primed = true;
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString("fr-FR", { hour12: false });
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? "s" : ""}`;

export default function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [lastRx, setLastRx] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [focus, setFocus] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<Status | null>(null);
  const [onTop, setOnTop] = useState(false);
  const [micMuted, setMicMuted] = useState(() => localStorage.getItem(MIC_KEY) === "1");
  const toggleMic = () => setMicMuted((m) => (localStorage.setItem(MIC_KEY, m ? "0" : "1"), !m));
  // Home tools opened from the dock (each one remembers whether it is open).
  const [panels, setPanels] = useState<Record<Tool, boolean>>(() => {
    try {
      return {
        ...DEFAULT_PANELS,
        ...(JSON.parse(localStorage.getItem(PANELS_KEY) ?? "{}") as Partial<Record<Tool, boolean>>),
      };
    } catch {
      return DEFAULT_PANELS;
    }
  });
  const togglePanel = (id: Tool) =>
    setPanels((p) => {
      const next = { ...p, [id]: !p[id] };
      localStorage.setItem(PANELS_KEY, JSON.stringify(next));
      return next;
    });
  const [view, setView] = useState<View>(() => {
    const v = localStorage.getItem(VIEW_KEY);
    return v === "console" || v === "voice" || v === "activity" || v === "city" ? v : "home";
  });
  const [navOpen, setNavOpen] = useState(() => localStorage.getItem(NAV_KEY) === "1");
  const isBeta = BETA.includes(view);
  // State of the voice engines, for the status bar
  const [engines, setEngines] = useState<{ llm: boolean; stt: boolean; tts: boolean; web: boolean } | null>(null);
  useEffect(() => {
    const load = () =>
      fetch("/__agenticlab/voice/status")
        .then((r) => r.json())
        .then((d) =>
          setEngines({
            llm: Array.isArray(d.ollama) && d.ollama.length > 0,
            stt: !!d.whisper?.running,
            tts: !!d.elevenlabs?.key || !!d.piper?.present,
            web: !!d.search?.key,
          }),
        )
        .catch(() => setEngines({ llm: false, stt: false, tts: false, web: false }));
    void load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "KeyB" || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.repeat) return;
      e.preventDefault();
      setNavOpen((o) => (localStorage.setItem(NAV_KEY, o ? "0" : "1"), !o));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<OfficeScene | null>(null);
  const [overrides, setOverrides] = useState<Overrides>(loadOverrides);
  const tasks = useTasks();
  const [orbHost, setOrbHost] = useState<HTMLElement | null>(null);
  const [chatHost, setChatHost] = useState<HTMLElement | null>(null);
  const pseudos = usePseudos();
  const ctxFill = useContextFill();
  const ctxRef = useRef(ctxFill);
  ctxRef.current = ctxFill;
  useEffect(() => scene.current?.setContext(ctxFill), [ctxFill]);
  // Disconnected agents (closed sessions known to the registry): shown asleep at the hotel.
  const [offline, setOffline] = useState<{ name: string; pseudo: string }[]>([]);
  const offlineRef = useRef(offline);
  offlineRef.current = offline;
  useEffect(() => {
    const load = () =>
      fetch("/__agenticlab/voice/offline")
        .then((r) => r.json())
        .then((d) => setOffline(d.offline ?? []))
        .catch(() => {});
    void load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => scene.current?.setOffline(offline), [offline]);
  const hist = useRef<History>({
    ts: 0,
    primed: false,
    sysCpu: [],
    sysMem: [],
    cpu: new Map(),
    last: new Map(),
    events: [],
    seq: 0,
  });

  useEffect(() => {
    const rx = (s: Snapshot | null) => {
      if (!s) return;
      ingest(hist.current, s);
      setSnap(s);
      setLastRx(Date.now());
    };
    invoke<Snapshot | null>("get_snapshot").then(rx);
    const subs = [
      listen<Snapshot>("monitor://snapshot", (e) => rx(e.payload)),
      listen<boolean>("app://always-on-top", (e) => setOnTop(e.payload)),
      listen<boolean>("app://visible", (e) => scene.current?.setVisible(e.payload)),
      listen<boolean>("app://focused", (e) => scene.current?.setFocus(e.payload)),
    ];
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      clearInterval(tick);
      subs.forEach((p) => p.then((u) => u()));
    };
  }, []);

  const agents = useMemo(() => toAgentViews(snap?.sessions ?? [], overrides, pseudos), [snap, overrides, pseudos]);
  const h = hist.current;

  // City mode: the scene only exists while this mode is displayed.
  const agentsRef = useRef(agents);
  agentsRef.current = agents;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  useEffect(() => {
    if (view !== "city" || !host.current) return;
    const sc = new OfficeScene((k) => setSelected(k));
    scene.current = sc;
    sc.init(host.current).then(() => {
      if (scene.current !== sc) return;
      sc.setAgents(agentsRef.current);
      sc.setContext(ctxRef.current);
      sc.setOffline(offlineRef.current);
      sc.select(selectedRef.current);
    });
    return () => {
      sc.destroy();
      if (scene.current === sc) scene.current = null;
    };
  }, [view]);
  useEffect(() => scene.current?.setAgents(agents), [agents]);
  useEffect(() => scene.current?.select(selected), [selected]);
  // Messages between agents (Claude Code hook): speech bubble in the city + a line in the log
  useEffect(() => {
    const hot = import.meta.hot;
    if (!hot) return;
    const onMsg = (m: HookMsg) => {
      const list = agentsRef.current;
      const from = list.find((a) => a.sessionId === m.sessionId);
      if (m.kind === "stop") {
        // End of turn of a known agent: its last sentence, in the log
        if (!from || !m.message.trim()) return;
        const hh = hist.current;
        hh.events.unshift({
          id: ++hh.seq,
          ts: m.ts,
          sessionId: m.sessionId,
          name: from.displayName,
          kind: "msg",
          status: from.status,
          to: "toi",
          text: m.message,
        });
        if (hh.events.length > MAX_EVENTS) hh.events.pop();
        return setNow(Date.now());
      }
      const target = list.find((a) => m.to && [a.codeName, a.displayName, a.sessionId, a.key].includes(m.to));
      const to = target?.displayName ?? (m.to && !/^local_|^[0-9a-f-]{20,}$/i.test(m.to) ? m.to : "une autre session");
      const hh = hist.current;
      hh.events.unshift({
        id: ++hh.seq,
        ts: m.ts,
        sessionId: m.sessionId,
        name: from?.displayName ?? "Session inconnue",
        kind: "msg",
        status: from?.status ?? "unknown",
        to,
        text: m.message,
      });
      if (hh.events.length > MAX_EVENTS) hh.events.pop();
      // In the city, the bubble is only a hint: a short phrase, not the actual message (which stays in the log).
      if (from) scene.current?.say(from.key, GAGS[Math.floor(Math.random() * GAGS.length)], null);
      setNow(Date.now());
    };
    hot.on("agenticlab:hook", onMsg);
    return () => hot.off("agenticlab:hook", onMsg);
  }, []);

  const switchView = (v: View) => {
    localStorage.setItem(VIEW_KEY, v);
    if (BETA.includes(v)) localStorage.setItem(BETA_KEY, v);
    setView(v);
  };
  const focusOn = (id: string | null) => {
    setFocus(id);
    scene.current?.focusStudio(id);
  };
  const connected = !!snap && now - lastRx < STALE_MS && snap.health.registry === "ok";
  const sys = snap?.system;
  const sel = agents.find((a) => a.key === selected) ?? null;
  const q = query.trim().toLowerCase();
  const matches = (a: AgentView) =>
    (!statusFilter || a.status === statusFilter) &&
    (!q ||
      [a.displayName, a.codeName, a.project, studioById(a.studio).label, jobById(a.job).label].some((t) =>
        t.toLowerCase().includes(q),
      ));
  const count = (list: AgentView[], st: Status) => list.filter((a) => a.status === st).length;

  // One group per studio; "Indépendants" only appears when occupied.
  const groups = ALL_STUDIOS.map((def) => {
    const all = agents.filter((a) => a.studio === def.id);
    return { def, all, shown: all.filter(matches) };
  }).filter((g) => g.def.id !== FREELANCE.id || g.all.length > 0);
  const visible = groups.filter((g) => !focus || g.def.id === focus);
  const keyBySession = new Map(agents.map((a) => [a.sessionId, a.key]));

  /** Edits an agent's identity card ("" = back to the automatic value). */
  const assign = (identity: string, field: keyof Identity, value: string) => {
    setOverrides((prev) => {
      const cur = { ...prev[identity] };
      if (value) cur[field] = value;
      else delete cur[field];
      const next = { ...prev };
      if (Object.keys(cur).length) next[identity] = cur;
      else delete next[identity];
      saveOverrides(next);
      return next;
    });
  };
  const moveTo = (a: AgentView, studio: string) => assign(a.identity, "studio", studio === a.studioAuto ? "" : studio);

  const toggleTop = () => {
    const v = !onTop;
    invoke("set_always_on_top", { value: v }).then(() => setOnTop(v));
  };

  const memPct = sys && sys.memTotal ? (sys.memUsed / sys.memTotal) * 100 : 0;

  const busyCount = count(agents, "busy"),
    waitCount = count(agents, "waiting");
  const openTasks = tasks.filter((t) => t.status !== "faite");
  const navItems: { id: string; label: string; hint: string; on: boolean; go: () => void; icon: React.ReactNode }[] = [
    {
      id: "home",
      label: "Accueil",
      hint: "Aris, le campus en un coup d'œil",
      on: view === "home",
      go: () => switchView("home"),
      icon: <path d="M3 9.5 10 3l7 6.5V17h-4.5v-5h-5v5H3z" />,
    },
    {
      id: "city",
      label: "Ville",
      hint: "Le campus en vue isométrique",
      on: view === "city",
      go: () => switchView("city"),
      icon: <path d="M3 17V8l4-2v11M7 17V4l6 3v10M13 17v-7l4 2v5M2 17h16" />,
    },
  ];
  const betaItem = {
    id: "beta",
    label: "Bêta",
    hint: "Console, activité et réglages de la voix",
    on: isBeta,
    go: () => switchView((localStorage.getItem(BETA_KEY) as View) || "console"),
    icon: <path d="M8 3h4M9 3v5l-4.5 7.5A1.5 1.5 0 0 0 5.8 18h8.4a1.5 1.5 0 0 0 1.3-2.5L11 8V3M6.5 13h7" />,
  };
  const NavBtn = ({ it }: { it: (typeof navItems)[number] }) => (
    <li>
      <button
        className="sidebar-item"
        data-open={it.on || undefined}
        data-tip={navOpen ? undefined : it.label}
        title={navOpen ? it.hint : undefined}
        aria-label={it.label}
        onClick={it.go}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          {it.icon}
        </svg>
        {navOpen && <span className="sidebar-title">{it.label}</span>}
        {it.on && <span className="sidebar-dot" aria-hidden />}
      </button>
    </li>
  );
  const docks = (withChat: boolean) => (
    <aside className="side">
      {withChat && (
        <Dock id="aris" title="Aris" hint="conversation" grow>
          <div ref={setChatHost} className="dock-fill" />
        </Dock>
      )}
      {sel && (
        <Dock id="agent" title="Agent" hint={sel.displayName}>
          <Inspector
            a={sel}
            now={now}
            fill={ctxFill[sel.sessionId] ?? null}
            cpu={h.cpu.get(sel.sessionId) ?? []}
            onBack={() => setSelected(null)}
            onAssign={assign}
          />
        </Dock>
      )}
      {view !== "voice" && (
        <Dock id="taches" title="Tâches" hint={`${openTasks.length} en cours`}>
          <TaskPanel tasks={tasks} agents={agents} compact />
        </Dock>
      )}
      <Dock
        id="journal"
        title="Journal"
        hint={`${h.events.length} événement${h.events.length > 1 ? "s" : ""}`}
        startClosed
      >
        <ol className="feed">
          {h.events.map((e) => {
            const key = keyBySession.get(e.sessionId);
            return (
              <li key={e.id}>
                <button disabled={!key} onClick={() => key && setSelected(key)}>
                  <span className="mono dim">{clock(e.ts)}</span>
                  <span
                    className="sq"
                    style={{ background: e.kind === "close" ? "var(--text-3)" : STATUS_COLOR[e.status] }}
                  />
                  <span className="feed-t">
                    <b>{e.name}</b>{" "}
                    {e.kind === "msg"
                      ? `→ ${e.to} : « ${(e.text ?? "").slice(0, 160)} »`
                      : e.kind === "open"
                        ? "ouvre une session"
                        : e.kind === "close"
                          ? "ferme sa session"
                          : `passe à « ${STATUS_LABEL[e.status]} »`}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        {!h.events.length && <p className="empty">Aucun changement d'état pour l'instant.</p>}
      </Dock>
    </aside>
  );
  const studiosRail = (
    <nav className="rail" aria-label="Studios">
      <h2 className="cap">Studios</h2>
      <button className={`nav ${focus === null ? "cur" : ""}`} onClick={() => focusOn(null)}>
        <span className="swatch" style={{ background: "var(--text-2)" }} />
        <span className="nav-name">Vue d'ensemble</span>
        <span className="mono">{agents.length}</span>
      </button>
      {groups.map(({ def, all }) => (
        <button
          key={def.id}
          className={`nav ${focus === def.id ? "cur" : ""}`}
          onClick={() => focusOn(focus === def.id ? null : def.id)}
        >
          <span className="swatch" style={{ background: hexCss(def.accent) }} />
          <span className="nav-name">
            {def.label}
            <small>{def.tagline}</small>
          </span>
          <span className="mono">{all.length}</span>
          <Mix list={all} />
        </button>
      ))}

      <h2 className="cap">État</h2>
      {STATUSES.filter((st) => st !== "unknown" || count(agents, st) > 0).map((st) => (
        <button
          key={st}
          className={`nav flat ${statusFilter === st ? "cur" : ""}`}
          onClick={() => setStatusFilter(statusFilter === st ? null : st)}
        >
          <span className="sq" style={{ background: STATUS_COLOR[st] }} />
          <span className="nav-name">{STATUS_LABEL[st]}</span>
          <span className="mono">{count(agents, st)}</span>
        </button>
      ))}

      <span className="grow" />
      <h2 className="cap">Machine</h2>
      <Gauge label="CPU" value={sys ? `${sys.cpuPct.toFixed(0)} %` : "—"} pct={sys?.cpuPct ?? 0} data={h.sysCpu} />
      <Gauge
        label="RAM"
        value={sys ? `${fmtBytes(sys.memUsed)} / ${fmtBytes(sys.memTotal)}` : "—"}
        pct={memPct}
        data={h.sysMem}
        title="Utilisée / totale (le cache standby récupérable compte comme disponible)"
      />
    </nav>
  );

  return (
    <div className="shell" data-view={isBeta ? "beta" : view}>
      {/* Top bar (window without native decorations): only the areas marked
          data-tauri-drag-region drag the window. */}
      <header className="topbar" data-tauri-drag-region>
        <div className="brand" data-tauri-drag-region>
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
        <div className="topbar-center" data-tauri-drag-region>
          <span className="scope" data-tauri-drag-region>
            Campus
          </span>
          <span className="project-select" data-tauri-drag-region>
            {agents.length} agent{agents.length > 1 ? "s" : ""} · {busyCount} occupé{busyCount > 1 ? "s" : ""}
            {waitCount > 0 && <b className="warn"> · {waitCount} en attente de toi</b>}
          </span>
        </div>
        <div className="topbar-right">
          <button
            className={`mic-switch ${micMuted ? "off" : ""}`}
            onClick={toggleMic}
            aria-pressed={micMuted}
            title={
              micMuted
                ? "Micro coupé : Aris ne t'entend plus (il continue de répondre et de travailler)"
                : "Couper le micro"
            }
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              aria-hidden
            >
              <rect x="7.5" y="2.5" width="5" height="9" rx="2.5" />
              <path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" />
              {micMuted && <path d="M3 3l14 14" />}
            </svg>
            <span>{micMuted ? "Micro coupé" : "Micro"}</span>
          </button>
          <span className="mono dim" data-tauri-drag-region>
            {clock(now)}
          </span>
          <button
            className={`focus-toggle ${onTop ? "on" : ""}`}
            onClick={toggleTop}
            aria-pressed={onTop}
            title="Garder la fenêtre au premier plan"
          >
            Premier plan
          </button>
          <WindowControls />
        </div>
      </header>

      {/* Floating side rail: collapsed = icons, expanded = icons and labels. Ctrl+B toggles it. */}
      <nav className="sidebar" data-open={navOpen} aria-label="Navigation">
        <div className="sidebar-rail">
          <div className="sidebar-brand" aria-hidden>
            <svg viewBox="0 0 200 200" className="sidebar-mark">
              <circle cx="100" cy="100" r="74" className="core-ring core-ring-outer" />
              <circle cx="100" cy="100" r="46" className="core-ring core-ring-inner" />
              <circle cx="100" cy="100" r="22" className="core-heart" />
            </svg>
            {navOpen && <span className="sidebar-name">ARIS</span>}
          </div>
          <div className="sidebar-scroll">
            <section className="sidebar-group">
              {navOpen && <h3 className="sidebar-section">Assistant</h3>}
              <ul className="sidebar-list">
                {navItems.map((it) => (
                  <NavBtn key={it.id} it={it} />
                ))}
              </ul>
            </section>
            <section className="sidebar-group">
              {navOpen && <h3 className="sidebar-section">Système</h3>}
              <ul className="sidebar-list">
                <NavBtn it={betaItem} />
              </ul>
            </section>
          </div>
          <div className="sidebar-foot">
            <button
              className="sidebar-toggle"
              aria-expanded={navOpen}
              aria-label={navOpen ? "Réduire le menu" : "Ouvrir le menu"}
              data-tip={navOpen ? undefined : "Ouvrir le menu · Ctrl+B"}
              onClick={() => setNavOpen((o) => (localStorage.setItem(NAV_KEY, o ? "0" : "1"), !o))}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden
              >
                <path d={navOpen ? "M12 5l-5 5 5 5" : "M8 5l5 5-5 5"} />
              </svg>
            </button>
          </div>
        </div>
      </nav>

      <div className="work">
        {view === "home" && (
          <main className="workspace">
            {/* The Aris core in the centre: one click to talk, one click to send. */}
            <div ref={setOrbHost} />
            {panels.campus && (
              <div className="widgets" data-side="left">
                <section className="widget">
                  <div className="widget-title">Campus</div>
                  <div className="widget-big">
                    {agents.length}
                    <small>
                      agent{agents.length > 1 ? "s" : ""} ouvert{agents.length > 1 ? "s" : ""}
                    </small>
                  </div>
                  <div className="widget-sub">
                    <span>
                      <i style={{ background: STATUS_COLOR.busy }} />
                      {busyCount} occupé{busyCount > 1 ? "s" : ""}
                    </span>
                    <span>
                      <i style={{ background: STATUS_COLOR.waiting }} />
                      {waitCount} en attente
                    </span>
                    <span>
                      <i style={{ background: STATUS_COLOR.idle }} />
                      {count(agents, "idle")} disponible{count(agents, "idle") > 1 ? "s" : ""}
                    </span>
                  </div>
                </section>
                <section className="widget">
                  <div className="widget-title">Studios</div>
                  <ul className="widget-list">
                    {groups.map(({ def, all }) => (
                      <li key={def.id}>
                        <i style={{ background: hexCss(def.accent) }} />
                        {def.label}
                        <b>{all.length}</b>
                      </li>
                    ))}
                  </ul>
                </section>
                <section className="widget">
                  <div className="widget-title">Tâches</div>
                  {openTasks.length ? (
                    <ul className="widget-list">
                      {openTasks.slice(-4).map((t) => (
                        <li key={t.id} title={t.text}>
                          <i style={{ background: "var(--a-accent)" }} />
                          <span className="clip">
                            {t.alias} — {t.text}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="widget-sub">Aucune tâche en cours.</div>
                  )}
                </section>
              </div>
            )}
            {panels.system && (
              <div className="widgets" data-side="right">
                <section className="widget widget-clock">
                  <div className="clock-time">{clock(now).slice(0, 5)}</div>
                  <div className="widget-sub">
                    {new Date(now).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}
                  </div>
                </section>
                <section className="widget">
                  <div className="widget-title">Machine</div>
                  <Gauge
                    label="CPU"
                    value={sys ? `${sys.cpuPct.toFixed(0)} %` : "—"}
                    pct={sys?.cpuPct ?? 0}
                    data={h.sysCpu}
                  />
                  <Gauge
                    label="RAM"
                    value={sys ? `${fmtBytes(sys.memUsed)} / ${fmtBytes(sys.memTotal)}` : "—"}
                    pct={memPct}
                    data={h.sysMem}
                  />
                  <div className="widget-sub">
                    AgenticLab : {sys ? `${fmtBytes(sys.appPrivateBytes)} · ${sys.appCpuPct.toFixed(1)} %` : "—"}
                  </div>
                </section>
              </div>
            )}
            <FloatPanel
              id="chat"
              title="Conversation"
              open={panels.chat}
              onClose={() => togglePanel("chat")}
              className="float-chat"
            >
              <div ref={setChatHost} className="panel-fill" />
            </FloatPanel>
            <FloatPanel
              id="tasks"
              title="Tâches"
              open={panels.tasks}
              onClose={() => togglePanel("tasks")}
              className="float-tasks"
            >
              <TaskPanel tasks={tasks} agents={agents} compact />
            </FloatPanel>
            <FloatPanel
              id="browser"
              title="Navigateur"
              open={panels.browser}
              onClose={() => togglePanel("browser")}
              className="float-browser"
              resizable
            >
              <BrowserPanel />
            </FloatPanel>
            <FloatPanel
              id="video"
              title="Vidéo"
              open={panels.video}
              onClose={() => togglePanel("video")}
              className="float-video"
              resizable
            >
              <VideoPanel />
            </FloatPanel>
            {/* Tool dock, macOS style: opens and closes the panels above. */}
            <div className="tooldock" role="toolbar" aria-label="Outils">
              {TOOLS.map((t) => (
                <button
                  key={t.id}
                  className="tooldock-btn"
                  data-on={panels[t.id] || undefined}
                  aria-pressed={panels[t.id]}
                  title={t.label}
                  onClick={() => togglePanel(t.id)}
                >
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d={t.icon} />
                  </svg>
                  <span className="tooldock-tip">{t.label}</span>
                  <i className="tooldock-dot" aria-hidden />
                </button>
              ))}
            </div>
          </main>
        )}

        {view === "city" && (
          <>
            {studiosRail}
            <main className="stage">
              <div className="canvas" ref={host} />
              <div ref={setOrbHost} />
              <div className="hud">
                <span>
                  <i style={{ background: STATUS_COLOR.busy }} />
                  Occupé
                </span>
                <span>
                  <i style={{ background: STATUS_COLOR.waiting }} />
                  En attente de toi
                </span>
                <span>
                  <i style={{ background: STATUS_COLOR.idle }} />
                  Disponible
                </span>
                <span className="dim">Glisser pour déplacer · molette pour zoomer</span>
              </div>
              {/* The Aris chat lives inside the scene, at the top right. */}
              <div ref={setChatHost} className="float-chat in-game" />
            </main>
            {docks(false)}
          </>
        )}

        {isBeta && (
          <>
            {studiosRail}
            <div className="beta">
              <div className="beta-bar">
                <span className="beta-tag">Bêta · debug</span>
                <div className="seg" role="tablist" aria-label="Pages de test">
                  <button
                    role="tab"
                    aria-selected={view === "console"}
                    className={view === "console" ? "on" : ""}
                    onClick={() => switchView("console")}
                  >
                    Console
                  </button>
                  <button
                    role="tab"
                    aria-selected={view === "activity"}
                    className={view === "activity" ? "on" : ""}
                    onClick={() => switchView("activity")}
                  >
                    Activité
                  </button>
                  <button
                    role="tab"
                    aria-selected={view === "voice"}
                    className={view === "voice" ? "on" : ""}
                    onClick={() => switchView("voice")}
                  >
                    Voix
                  </button>
                </div>
                <input
                  className="search"
                  type="search"
                  placeholder="Filtrer : agent, studio, métier, projet"
                  aria-label="Filtrer les agents"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              {view === "activity" ? (
                <Activity agents={agents} pseudos={pseudos} />
              ) : view === "voice" ? (
                <VoicePanel agents={agents} now={now} tasks={tasks} ctx={ctxFill} />
              ) : (
                <main className="center">
                  <section className="kpis" aria-label="Indicateurs">
                    <Kpi label="Sessions" value={agents.length} />
                    <Kpi label="Occupés" value={count(agents, "busy")} color={STATUS_COLOR.busy} />
                    <Kpi
                      label="En attente de toi"
                      value={count(agents, "waiting")}
                      color={STATUS_COLOR.waiting}
                      alert={count(agents, "waiting") > 0}
                    />
                    <Kpi label="Disponibles" value={count(agents, "idle")} color={STATUS_COLOR.idle} />
                    <Kpi
                      label="Studios actifs"
                      value={`${groups.filter((g) => g.all.length).length} / ${groups.length}`}
                    />
                  </section>

                  <section className="panel">
                    <header className="panel-h">
                      <h2 className="cap">Réseau des agents</h2>
                      <span className="dim">Direction → studios → sessions</span>
                    </header>
                    <Topology groups={visible} selected={selected} onSelect={setSelected} />
                  </section>

                  <section
                    className="lanes"
                    style={{ gridTemplateColumns: `repeat(${visible.length}, minmax(220px, 1fr))` }}
                  >
                    {visible.map(({ def, all, shown }) => (
                      <Lane
                        key={def.id}
                        def={def}
                        all={all}
                        shown={shown}
                        agents={agents}
                        now={now}
                        hist={h}
                        ctxFill={ctxFill}
                        selected={selected}
                        onSelect={setSelected}
                        onMove={moveTo}
                      />
                    ))}
                  </section>

                  {snap && snap.unattributed.length > 0 && (
                    <p className="foot">
                      {plural(snap.unattributed.length, "processus")} claude.exe hors session :{" "}
                      {snap.unattributed.map((u) => `PID ${u.pid} (${fmtBytes(u.workingSet)})`).join(", ")}
                    </p>
                  )}
                  <p className="foot">
                    Source : registre local Claude Code ({snap?.health.registryDir ?? "…"}), lecture seule. Glisse une
                    carte vers un autre studio pour réaffecter un agent.
                  </p>
                </main>
              )}
            </div>
            {docks(true)}
          </>
        )}
      </div>

      {/* Status bar */}
      <footer className="statusbar" role="status">
        <span className="status-item" data-status={connected ? "operational" : "unavailable"}>
          <span className="dot" />
          {connected ? "Flux en direct" : snap ? (snap.health.registryDetail ?? "Flux perdu") : "Démarrage…"}
        </span>
        <span className="status-item" data-status={engines?.llm ? "operational" : "unavailable"}>
          <span className="dot" />
          LLM
        </span>
        <span className="status-item" data-status={engines?.stt ? "operational" : "unavailable"}>
          <span className="dot" />
          STT
        </span>
        <span className="status-item" data-status={engines?.tts ? "operational" : "unavailable"}>
          <span className="dot" />
          TTS
        </span>
        <span
          className="status-item"
          data-status={engines?.web ? "operational" : "off"}
          title={engines?.web ? "Recherche internet prête" : "Recherche internet : clé absente"}
        >
          <span className="dot" />
          Web
        </span>
        <span className="spacer" />
        <span className="status-item muted">
          {agents.length} agent{agents.length > 1 ? "s" : ""} · {openTasks.length} tâche
          {openTasks.length > 1 ? "s" : ""} en cours
        </span>
        <span className="status-item muted" title="Mémoire privée et CPU d'AgenticLab (app + WebView2)">
          APP {sys ? `${fmtBytes(sys.appPrivateBytes)} · ${sys.appCpuPct.toFixed(1)} %` : "—"}
        </span>
      </footer>

      <ArisOrb
        agents={agents}
        now={now}
        tasks={tasks}
        ctx={ctxFill}
        target={sel}
        onClearTarget={() => setSelected(null)}
        orbHost={view === "home" || view === "city" ? orbHost : null}
        orbKind={view === "home" ? "core" : "ring"}
        chatHost={chatHost}
        floating={!isBeta}
        micMuted={micMuted}
      />
    </div>
  );
}

/** Short phrases for the city speech bubbles, when an agent writes to another. */
const GAGS = [
  "Psst… t'as une minute ?",
  "Toc toc !",
  "Devine quoi ?",
  "J'ai une idée géniale.",
  "Tu peux relire ça ?",
  "C'est pas moi, c'est le code.",
  "Ça compile ! Enfin… presque.",
  "Café ?",
  "J'ai tout cassé. Mais j'ai réparé.",
  "Regarde ça, c'est beau.",
  "Tu me dois un croissant.",
  "Allô la Terre ?",
  "Promis, c'est le dernier message.",
  "Chut, je me concentre.",
  "Qui a touché à mon fichier ?",
  "On fait équipe ?",
  "Bip bip.",
  "J'arrive, deux secondes.",
  "T'as vu le bug ? Moi non plus.",
  "Mission acceptée !",
  "Bien reçu, chef.",
  "Bla bla bla…",
];

/** Collapsible panel of the right-hand column. Its state (open or collapsed) is remembered across runs. */
function Dock({
  id,
  title,
  hint,
  grow,
  startClosed,
  children,
}: {
  id: string;
  title: string;
  hint?: string;
  grow?: boolean;
  startClosed?: boolean;
  children: React.ReactNode;
}) {
  const key = `agenticlab.dock.${id}`;
  const [open, setOpen] = useState(() => (localStorage.getItem(key) ?? (startClosed ? "0" : "1")) === "1");
  const toggle = () => {
    localStorage.setItem(key, open ? "0" : "1");
    setOpen(!open);
  };
  return (
    <section className={`dock ${open ? "open" : ""} ${grow && open ? "grow" : ""}`}>
      <button className="dock-h" onClick={toggle} aria-expanded={open}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <path d="M3 2l4 3-4 3" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <span className="cap">{title}</span>
        {hint && <span className="dock-hint">{hint}</span>}
      </button>
      {/* The content stays mounted while the panel is collapsed, so it keeps updating live. */}
      <div className="dock-body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}

/** Title bar window buttons: minimize, maximize or restore, close (hides the app to the system tray). */
/** Tools of the home dock. Icons are 24×24 stroke paths. */
type Tool = "chat" | "campus" | "system" | "tasks" | "browser" | "video";
const MIC_KEY = "agenticlab.mic.muted.v1";
const PANELS_KEY = "agenticlab.home.panels.v1";
const DEFAULT_PANELS: Record<Tool, boolean> = {
  chat: true,
  campus: true,
  system: true,
  tasks: false,
  browser: false,
  video: false,
};
const TOOLS: { id: Tool; label: string; icon: string }[] = [
  { id: "chat", label: "Conversation", icon: "M4 5h16v11H9l-5 4z" },
  { id: "tasks", label: "Tâches", icon: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" },
  {
    id: "browser",
    label: "Navigateur",
    icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  },
  { id: "video", label: "Vidéo", icon: "M4 6h12v12H4zM16 10l4-2v8l-4-2" },
  { id: "campus", label: "Campus", icon: "M4 20V9l5-3v14M9 20V5l6 3v12M15 20v-8l5 2v6M3 20h18" },
  { id: "system", label: "Machine", icon: "M4 5h16v11H4zM9 20h6M12 16v4" },
];

/** A floating panel of the home view: dragged by its header, position remembered, optionally resizable. */
function FloatPanel({
  id,
  title,
  open,
  onClose,
  className = "",
  resizable = false,
  children,
}: {
  id: string;
  title: string;
  open: boolean;
  onClose: () => void;
  className?: string;
  resizable?: boolean;
  children: React.ReactNode;
}) {
  const key = `agenticlab.panel.${id}.v1`;
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null");
    } catch {
      return null;
    }
  });
  const box = useRef<HTMLElement>(null);
  const drag = (e: React.PointerEvent) => {
    const el = box.current,
      parent = el?.offsetParent as HTMLElement | null;
    if (!el || !parent || (e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const start = { x: e.clientX - el.offsetLeft, y: e.clientY - el.offsetTop };
    const move = (m: PointerEvent) => {
      // Keep the header reachable: the panel cannot leave the workspace.
      const x = Math.max(0, Math.min(parent.clientWidth - 80, m.clientX - start.x));
      const y = Math.max(0, Math.min(parent.clientHeight - 40, m.clientY - start.y));
      setPos({ x, y });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setPos((p) => (p && localStorage.setItem(key, JSON.stringify(p)), p));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  // Kept mounted while closed, so that its content (the chat, a video) is not lost.
  return (
    <section
      ref={box}
      className={`float-panel ${className}`}
      data-resizable={resizable || undefined}
      hidden={!open}
      style={pos ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto" } : undefined}
    >
      <header className="float-panel-h" onPointerDown={drag}>
        <span className="cap">{title}</span>
        <button className="float-panel-x" onClick={onClose} aria-label={`Fermer ${title}`} title="Fermer">
          <svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="1.5" aria-hidden>
            <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
          </svg>
        </button>
      </header>
      <div className="float-panel-body">{children}</div>
    </section>
  );
}

const withScheme = (u: string) => (/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : `https://${u}`);

/** A simple embedded browser. Sites that forbid being framed stay blank: that is their choice, not a bug. */
function BrowserPanel() {
  const [url, setUrl] = useState(() => localStorage.getItem("agenticlab.browser.url.v1") ?? "");
  const [input, setInput] = useState(url);
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const next = input.trim() ? withScheme(input.trim()) : "";
    localStorage.setItem("agenticlab.browser.url.v1", next);
    setUrl(next);
    setInput(next);
  };
  return (
    <div className="browser">
      <form className="browser-bar" onSubmit={go}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Adresse (ex. wikipedia.org)"
          aria-label="Adresse"
          spellCheck={false}
        />
        <button className="tool" type="submit">
          Ouvrir
        </button>
      </form>
      {url ? (
        <iframe
          key={url}
          src={url}
          title="Navigateur"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          referrerPolicy="no-referrer"
        />
      ) : (
        <p className="empty">
          Saisis une adresse. Certains sites refusent de s'afficher dans une fenêtre intégrée : la page reste alors
          blanche.
        </p>
      )}
    </div>
  );
}

/** YouTube link → privacy-friendly embed address; any other address is played as a media file. */
function videoSource(raw: string): { kind: "embed" | "file"; src: string } | null {
  const u = raw.trim();
  if (!u) return null;
  const yt = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(u);
  if (yt) return { kind: "embed", src: `https://www.youtube-nocookie.com/embed/${yt[1]}` };
  return { kind: "file", src: withScheme(u) };
}

function VideoPanel() {
  const [url, setUrl] = useState(() => localStorage.getItem("agenticlab.video.url.v1") ?? "");
  const [input, setInput] = useState(url);
  const src = videoSource(url);
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem("agenticlab.video.url.v1", input.trim());
    setUrl(input.trim());
  };
  return (
    <div className="browser">
      <form className="browser-bar" onSubmit={go}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Lien YouTube ou adresse d'une vidéo"
          aria-label="Adresse de la vidéo"
          spellCheck={false}
        />
        <button className="tool" type="submit">
          Lire
        </button>
      </form>
      {!src ? (
        <p className="empty">Colle un lien YouTube ou l'adresse d'un fichier vidéo.</p>
      ) : src.kind === "embed" ? (
        <iframe
          key={src.src}
          src={src.src}
          title="Vidéo"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <video key={src.src} src={src.src} controls />
      )}
    </div>
  );
}

function WindowControls() {
  const win = useMemo(() => getCurrentWindow(), []);
  const [max, setMax] = useState(false);
  useEffect(() => {
    const sync = () =>
      void win
        .isMaximized()
        .then(setMax)
        .catch(() => {});
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, [win]);
  const ico = {
    width: 14,
    height: 14,
    viewBox: "0 0 14 14",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.2,
  } as const;
  return (
    <div className="winctl">
      <button aria-label="Réduire" title="Réduire" onClick={() => void win.minimize()}>
        <svg {...ico}>
          <path d="M3 7.5h8" />
        </svg>
      </button>
      <button
        aria-label={max ? "Restaurer" : "Agrandir"}
        title={max ? "Restaurer" : "Agrandir"}
        onClick={() => void win.toggleMaximize()}
      >
        <svg {...ico}>
          {max ? <path d="M4.5 4.5V3h6.5v6.5H9.5M3 4.5h6.5V11H3z" /> : <rect x="3" y="3" width="8" height="8" />}
        </svg>
      </button>
      <button
        className="close"
        aria-label="Fermer"
        title="Fermer (l'application reste dans la zone de notification)"
        onClick={() => void win.close()}
      >
        <svg {...ico}>
          <path d="M3.5 3.5l7 7M10.5 3.5l-7 7" />
        </svg>
      </button>
    </div>
  );
}

function Kpi({
  label,
  value,
  color,
  alert,
}: {
  label: string;
  value: React.ReactNode;
  color?: string;
  alert?: boolean;
}) {
  return (
    <div className={`kpi ${alert ? "alert" : ""}`}>
      <span className="cap">{label}</span>
      <span className="kpi-v mono" style={color ? { color } : undefined}>
        {value}
      </span>
    </div>
  );
}

/** Status breakdown of a group, as a segmented bar. */
function Mix({ list }: { list: AgentView[] }) {
  if (!list.length) return <span className="mix" />;
  return (
    <span className="mix" aria-hidden>
      {STATUSES.map((st) => {
        const n = list.filter((a) => a.status === st).length;
        return n ? <i key={st} style={{ flex: n, background: STATUS_COLOR[st] }} /> : null;
      })}
    </span>
  );
}

function Spark({
  data,
  max,
  color = "var(--blue)",
  w = 96,
  h = 22,
}: {
  data: number[];
  max?: number;
  color?: string;
  w?: number;
  h?: number;
}) {
  if (data.length < 2) return <svg className="spark" width={w} height={h} aria-hidden />;
  const m = Math.max(max ?? 0, ...data, 1);
  const step = w / (HIST - 1);
  const x0 = w - (data.length - 1) * step;
  const pts = data.map((v, i) => `${(x0 + i * step).toFixed(1)},${(h - 1 - (v / m) * (h - 2)).toFixed(1)}`).join(" ");
  return (
    <svg className="spark" width={w} height={h} aria-hidden>
      <polyline points={`${x0},${h} ${pts} ${w},${h}`} fill={color} opacity="0.12" stroke="none" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.25" />
    </svg>
  );
}

function Gauge({
  label,
  value,
  pct,
  data,
  title,
}: {
  label: string;
  value: string;
  pct: number;
  data: number[];
  title?: string;
}) {
  const color = pct > 90 ? "var(--red)" : pct > 80 ? "var(--orange)" : "var(--blue)";
  return (
    <div className="gauge" title={title}>
      <div className="gauge-h">
        <span className="cap">{label}</span>
        <span className="mono">{value}</span>
      </div>
      <Spark data={data} max={100} color={color} w={188} h={26} />
    </div>
  );
}

type Group = { def: StudioDef; all: AgentView[]; shown: AgentView[] };

/** Link graph: director → studios → sessions. */
function Topology({
  groups,
  selected,
  onSelect,
}: {
  groups: Group[];
  selected: string | null;
  onSelect: (k: string | null) => void;
}) {
  // Drawn at the panel's actual size (no scaling): text keeps its size on large screens.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(920);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(620, Math.floor(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const ROW = 26,
    GAP = 14,
    PAD = 12;
  const link = Math.min(120, Math.max(40, W * 0.06));
  const X_ROOT = 12,
    W_ROOT = 150,
    X_ST = X_ROOT + W_ROOT + link,
    W_ST = 196,
    X_AG = X_ST + W_ST + link;
  const R = Math.min(W - 12, X_AG + 560); // right edge of the agent rows
  let y = PAD;
  const blocks = groups.map((g) => {
    const rows = Math.max(1, g.shown.length);
    const top = y;
    y += rows * ROW + GAP;
    return { ...g, top, mid: top + (rows * ROW) / 2 };
  });
  const H = Math.max(y - GAP + PAD, 80);
  const rootY = H / 2;
  const curve = (x1: number, y1: number, x2: number, y2: number) => {
    const mx = (x1 + x2) / 2;
    return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
  };
  const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  return (
    <div className="topo" ref={box}>
      <svg width={W} height={H} role="img" aria-label="Graphe des studios et de leurs agents">
        {blocks.map((b) => (
          <path key={b.def.id} className="wire" d={curve(X_ROOT + W_ROOT, rootY, X_ST, b.mid)} />
        ))}
        <g>
          <rect className="node" x={X_ROOT} y={rootY - 20} width={W_ROOT} height={40} />
          <rect x={X_ROOT} y={rootY - 20} width={3} height={40} fill="var(--violet)" />
          <text className="t-cap" x={X_ROOT + 14} y={rootY - 4}>
            DIRECTION
          </text>
          <text className="t-name" x={X_ROOT + 14} y={rootY + 12}>
            {appConfig.director}
          </text>
        </g>
        {blocks.map((b) => {
          const c = hexCss(b.def.accent);
          const busy = b.all.filter((a) => a.status === "busy").length;
          return (
            <g key={b.def.id}>
              {b.shown.map((a, i) => {
                const ay = b.top + i * ROW + ROW / 2;
                return (
                  <path
                    key={a.key}
                    className={`wire ${a.status === "busy" ? "live" : ""}`}
                    style={{ stroke: c }}
                    d={curve(X_ST + W_ST, b.mid, X_AG, ay)}
                  />
                );
              })}
              <rect className="node" x={X_ST} y={b.mid - 20} width={W_ST} height={40} />
              <rect x={X_ST} y={b.mid - 20} width={3} height={40} fill={c} />
              <text className="t-name" x={X_ST + 14} y={b.mid - 3}>
                {b.def.label}
              </text>
              <text className="t-sub" x={X_ST + 14} y={b.mid + 12}>
                {b.all.length ? `${plural(b.all.length, "agent")} · ${plural(busy, "occupé")}` : "aucun agent"}
              </text>
              {!b.shown.length && (
                <text className="t-sub" x={X_AG} y={b.mid + 4}>
                  — aucune session à afficher
                </text>
              )}
              {b.shown.map((a, i) => {
                const ay = b.top + i * ROW + ROW / 2;
                return (
                  <g
                    key={a.key}
                    className={`leaf ${selected === a.key ? "sel" : ""}`}
                    tabIndex={0}
                    role="button"
                    aria-label={`${a.displayName}, ${STATUS_LABEL[a.status]}`}
                    onClick={() => onSelect(a.key)}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(a.key)}
                  >
                    <rect className="leaf-bg" x={X_AG - 8} y={ay - ROW / 2 + 2} width={R - X_AG + 8} height={ROW - 4} />
                    <rect
                      className={a.status === "waiting" ? "blink" : ""}
                      x={X_AG}
                      y={ay - 4}
                      width={8}
                      height={8}
                      fill={STATUS_COLOR[a.status]}
                    />
                    <text className="t-name" x={X_AG + 18} y={ay + 4}>
                      {cut(a.displayName, W < 900 ? 22 : 38)}
                    </text>
                    <text className="t-sub" x={R - 96} y={ay + 4} textAnchor="end">
                      {jobById(a.job).label}
                    </text>
                    <text
                      className="t-sub"
                      x={R - 10}
                      y={ay + 4}
                      textAnchor="end"
                      style={{ fill: STATUS_COLOR[a.status] }}
                    >
                      {STATUS_LABEL[a.status]}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Lane({
  def,
  all,
  shown,
  agents,
  now,
  hist,
  ctxFill,
  selected,
  onSelect,
  onMove,
}: Group & {
  agents: AgentView[];
  ctxFill: Record<string, number>;
  now: number;
  hist: History;
  selected: string | null;
  onSelect: (k: string) => void;
  onMove: (a: AgentView, studio: string) => void;
}) {
  const [over, setOver] = useState(false);
  const c = hexCss(def.accent);
  return (
    <section
      className={`lane ${over ? "over" : ""}`}
      style={{ "--accent": c } as React.CSSProperties}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const a = agents.find((x) => x.key === e.dataTransfer.getData("text/plain"));
        if (a && a.studio !== def.id) onMove(a, def.id);
      }}
    >
      <header className="lane-h">
        <div>
          <h3>{def.label}</h3>
          <span className="dim">{def.tagline}</span>
        </div>
        <span className="lane-n mono">{all.length}</span>
      </header>
      <Mix list={all} />
      <ul>
        {shown.map((a) => {
          const cpu = hist.cpu.get(a.sessionId) ?? [];
          return (
            <li key={a.key}>
              <button
                className={`card ${selected === a.key ? "sel" : ""} ${a.status}`}
                style={{ "--st": STATUS_COLOR[a.status] } as React.CSSProperties}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", a.key);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onClick={() => onSelect(a.key)}
              >
                <span className="card-top">
                  <span className="card-name">{a.displayName}</span>
                  <span className="card-st">{STATUS_LABEL[a.status]}</span>
                </span>
                <span className="card-sub">
                  <span>
                    {jobById(a.job).label}
                    {a.shared && " · partagé"}
                    {(ctxFill[a.sessionId] ?? 0) >= 0.8 && (
                      <b className="bad"> · contexte {Math.round(ctxFill[a.sessionId] * 100)} %</b>
                    )}
                  </span>
                  <span className="mono">{fmtAgo(a.session.statusSince, now)}</span>
                </span>
                <span className="card-met">
                  <Spark data={cpu} max={5} color="var(--st)" w={84} h={18} />
                  <span className="mono">CPU {a.session.proc ? a.session.proc.cpuPct.toFixed(1) : "—"} %</span>
                  <span className="mono">RAM {a.session.proc ? fmtBytes(a.session.proc.workingSet) : "—"}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {!shown.length && (
        <p className="empty">
          {all.length ? "Aucun agent ne correspond au filtre." : "Aucun agent dans ce studio pour l'instant."}
        </p>
      )}
    </section>
  );
}

function Inspector({
  a,
  now,
  fill,
  cpu,
  onBack,
  onAssign,
}: {
  a: AgentView;
  now: number;
  fill: number | null;
  cpu: number[];
  onBack: () => void;
  onAssign: (identity: string, field: keyof Identity, value: string) => void;
}) {
  const s = a.session;
  const st = studioById(a.studio);
  const rows: [string, React.ReactNode][] = [
    [
      "Contexte",
      fill === null ? (
        "—"
      ) : (
        <span style={{ color: fill >= 0.8 ? "var(--red)" : undefined }}>
          {Math.round(fill * 100)} % rempli{fill >= 0.8 ? " — il vaut mieux le compacter avant une nouvelle tâche" : ""}
        </span>
      ),
    ],
    ["Dossier", s.cwd ?? "—"],
    ["Session", <code>{s.sessionId}</code>],
    [
      "Nom",
      `${s.name ?? "—"} (${s.nameSource === "user" ? "choisi" : s.nameSource === "derived" ? "généré" : "origine inconnue"})`,
    ],
    ["Agent (--agent)", s.agent ?? "—"],
    ["Démarrée il y a", fmtAgo(s.startedAt, now)],
    ["PID", `${s.pid} · ${s.identityVerified ? "identité vérifiée" : "non vérifiée"}`],
    ["Mémoire", s.proc ? `${fmtBytes(s.proc.workingSet)} WS · ${fmtBytes(s.proc.privateBytes)} privée` : "—"],
    ["Type", `${s.kind ?? "—"} / ${s.entrypoint ?? "—"} · v${s.version ?? "?"}`],
  ];
  return (
    <div
      className="insp"
      style={{ "--accent": hexCss(st.accent), "--st": STATUS_COLOR[a.status] } as React.CSSProperties}
    >
      <button className="tool" onClick={onBack}>
        ← Journal
      </button>
      <p className="cap insp-studio">{st.label}</p>
      <h2>{a.displayName}</h2>
      <p className="insp-st">
        <span className="sq" style={{ background: "var(--st)" }} />
        {STATUS_LABEL[a.status]} <span className="dim">depuis {fmtAgo(s.statusSince, now)}</span>
      </p>

      <div className="insp-cpu">
        <div className="gauge-h">
          <span className="cap">CPU du processus</span>
          <span className="mono">{s.proc ? `${s.proc.cpuPct.toFixed(1)} %` : "—"}</span>
        </div>
        <Spark data={cpu} max={5} color="var(--st)" w={308} h={40} />
      </div>

      <h3 className="cap">Identité</h3>
      <label className="field">
        <span>Pseudo</span>
        <input
          type="text"
          value={a.surname}
          placeholder={`${a.displayName} (par défaut)`}
          maxLength={40}
          onChange={(e) => void savePseudo(a.codeName, e.target.value)}
        />
      </label>
      <div className="field">
        <span>Session</span>
        <code>{a.codeName}</code>
      </div>
      <label className="field">
        <span>Métier</span>
        <select value={a.job === a.jobAuto ? "" : a.job} onChange={(e) => onAssign(a.identity, "job", e.target.value)}>
          <option value="">Auto — {jobById(a.jobAuto).label}</option>
          {JOBS.filter((j) => j.id !== a.jobAuto).map((j) => (
            <option key={j.id} value={j.id}>
              {j.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Studio</span>
        <select
          value={a.studio === a.studioAuto ? "" : a.studio}
          onChange={(e) => onAssign(a.identity, "studio", e.target.value)}
        >
          <option value="">Auto — {studioById(a.studioAuto).label}</option>
          {ALL_STUDIOS.filter((d) => d.id !== a.studioAuto).map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field check">
        <span>Autres studios</span>
        <span>
          <input
            type="checkbox"
            checked={a.shared}
            onChange={(e) => onAssign(a.identity, "shared", e.target.checked ? "1" : "")}
          />
          {a.shared ? "Peut être utilisé par d'autres studios" : `Réservé à ${st.label}`}
        </span>
      </label>

      <h3 className="cap">Session</h3>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k} className="row">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>

      <div className="channel">
        <h2 className="cap">Canal agent</h2>
        <p>
          Non connecté. L'activité détaillée (outils, erreurs) et l'envoi de messages demandent les hooks et
          l'orchestrateur, pas encore installés.
        </p>
      </div>
      <p className="foot">CPU et mémoire : processus claude.exe principal uniquement, sans ses processus enfants.</p>
    </div>
  );
}
