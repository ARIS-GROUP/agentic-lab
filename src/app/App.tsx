import { openUrlIn } from "../lib/ui-events";
import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { AgentView, SessionInfo, Snapshot } from "../core/types";
import { toAgentViews, loadOverrides, saveOverrides, type Identity, type Overrides } from "../core/agents";
import { jobById, studioById } from "../core/studios";
import { useContextFill, usePseudos } from "../core/pseudos";
import { countStatus, type Status } from "../core/status";
import { groupByStudio } from "../core/groups";
import { ingest, type History } from "../core/history";
import { OfficeScene } from "../campus/scene";
import { Activity } from "../features/activity/Activity";
import { ArisOrb } from "../features/assistant/ArisOrb";
import { MIC_KEY } from "../features/home/prefs";
import { useHomePanels } from "../features/home/useHomePanels";
import { useTasks } from "../features/tasks/Tasks";
import { SettingsPage, type SettingsPageId } from "../features/settings/SettingsPage";
import { VoicePanel } from "../features/voice-settings/VoicePanel";
import { LockScreen } from "../features/security/LockScreen";
import { FirstRun, firstRunDone } from "../features/security/FirstRun";
import { securityState, type SecurityState } from "../features/security/security";
import { BetaView } from "../views/Beta";
import { CampusView } from "../views/Campus";
import { ConsoleView } from "../views/Console";
import { HomeView } from "../views/Home";
import { VIEW_KEY, type View } from "../views/navigation";
import { SideDocks } from "./SideDocks";
import { StatusBar } from "./StatusBar";
import { StudiosRail } from "./StudiosRail";
import { TitleBar } from "./TitleBar";
import { useEngines } from "./useEngines";
import { useHookMessages } from "./useHookMessages";

const STALE_MS = 6000;

/** The application shell: shared state, routing between the views, and the layout around them. */
export function App() {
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
  // The settings window (on another screen) writes the same storage: follow its microphone switch.
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === MIC_KEY) setMicMuted(e.newValue === "1");
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  // Home tools opened from the dock (each one remembers whether it is open).
  const { panels, togglePanel, setPanel, widgets, toggleWidget } = useHomePanels();
  const [view, setView] = useState<View>(() => {
    const v = localStorage.getItem(VIEW_KEY);
    return v === "console" || v === "activity" || v === "city" ? v : "home";
  });
  // Launch lock state (Windows Hello or a 6-digit code, chosen in Settings > Sécurité).
  const [firstRun, setFirstRun] = useState(firstRunDone);
  // undefined while asked, null outside the desktop app (no lock there).
  const [security, setSecurity] = useState<SecurityState | null | undefined>(undefined);
  useEffect(() => {
    // In the desktop app, a lock state that cannot be read keeps the app locked (it never opens by accident);
    // only a plain browser, with no lock of its own, goes on (the relay still refuses it while locked).
    const inApp = "__TAURI_INTERNALS__" in window;
    const ask = (tries: number): void =>
      void securityState()
        .then(setSecurity)
        .catch(() =>
          !inApp
            ? setSecurity(null)
            : tries > 0
              ? void setTimeout(() => ask(tries - 1), 600)
              : setSecurity({
                  helloAvailable: false,
                  totpSet: false,
                  lock: true,
                  primary: "hello",
                  fallback: "totp",
                  locked: true,
                  waitSecs: 0,
                }),
        );
    ask(2);
  }, []);
  // Settings, over any view: opened from the dock or from the cog of the title bar (voice tools).
  const [settingsPage, setSettingsPage] = useState<SettingsPageId | null>(null);
  const openSettings = (page?: SettingsPageId) => {
    setSettingsPage(page ?? null);
    setPanel("settings", true);
  };
  // State of the voice engines, for the status bar
  const engines = useEngines();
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
  // Disconnected agents (closed sessions known to the registry): they stay at their desk, dimmed.
  const [offline, setOffline] = useState<{ name: string; pseudo: string; cwd?: string | null }[]>([]);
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
      sc.setAgents(cityRef.current);
      sc.setContext(ctxRef.current);
      sc.select(selectedRef.current);
    });
    return () => {
      sc.destroy();
      if (scene.current === sc) scene.current = null;
    };
  }, [view]);
  // The city also seats the disconnected agents, so that nobody wanders outside.
  const cityAgents = useMemo(() => {
    const live = new Set(agents.map((a) => a.identity));
    const gone = offline
      .filter((o) => !live.has(o.name))
      .map((o): SessionInfo => ({
        sessionId: `offline:${o.name}`,
        pid: 0,
        name: o.name,
        nameSource: "user",
        agent: null,
        cwd: o.cwd ?? null,
        kind: null,
        entrypoint: null,
        status: null,
        statusSince: null,
        startedAt: null,
        version: null,
        identityVerified: false,
        proc: null,
      }));
    return [...agents, ...toAgentViews(gone, overrides, pseudos)];
  }, [agents, offline, overrides, pseudos]);
  const cityRef = useRef(cityAgents);
  cityRef.current = cityAgents;
  useEffect(() => scene.current?.setAgents(cityAgents), [cityAgents]);
  useEffect(() => scene.current?.select(selected), [selected]);
  // Messages between agents (Claude Code hook): speech bubble in the city + a line in the log
  useHookMessages(agentsRef, hist, scene, setNow);

  const switchView = (v: View) => {
    localStorage.setItem(VIEW_KEY, v);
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

  // One group per studio; "Indépendants" only appears when occupied.
  const groups = groupByStudio(agents, matches);
  const visible = groups.filter((g) => !focus || g.def.id === focus);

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

  const busyCount = countStatus(agents, "busy"),
    waitCount = countStatus(agents, "waiting");
  const openTasks = tasks.filter((t) => t.status !== "faite");

  // The rail and the side docks are shared by the city and beta views.
  const rail = {
    agents,
    groups,
    focus,
    focusOn,
    statusFilter,
    setStatusFilter,
    sys,
    hist: h,
    memPct,
  };
  const side = {
    setChatHost,
    sel,
    now,
    ctxFill,
    hist: h,
    setSelected,
    assign,
    view,
    tasks,
    openTasks,
    agents,
  };

  // Launch lock (Settings > Sécurité): nothing of the campus is shown, and no agent data comes, until it succeeds.
  if (security === undefined) return <div className="shell" data-view="home" />;
  // First launch: the language, then whether to protect the app; asked once, in the desktop app only.
  if (security && !security.locked && !firstRun)
    return (
      <div className="shell" data-view="home">
        <FirstRun onDone={() => setFirstRun(true)} />
      </div>
    );
  if (security?.locked)
    return (
      <div className="shell" data-view="home">
        <TitleBar
          view={view}
          switchView={() => {}}
          onOpenTools={() => {}}
          agents={[]}
          busyCount={0}
          waitCount={0}
          now={now}
          micMuted
          toggleMic={() => {}}
          onTop={onTop}
          toggleTop={toggleTop}
        />
        <LockScreen
          state={security}
          onUnlocked={() =>
            void securityState()
              .then(setSecurity)
              .catch(() => {})
          }
        />
      </div>
    );

  return (
    <div className="shell" data-view={view}>
      {/* Top bar (window without native decorations): only the areas marked
          data-tauri-drag-region drag the window. */}
      <TitleBar
        view={view}
        switchView={switchView}
        onOpenTools={() => openSettings("tools")}
        agents={agents}
        busyCount={busyCount}
        waitCount={waitCount}
        now={now}
        micMuted={micMuted}
        toggleMic={toggleMic}
        onTop={onTop}
        toggleTop={toggleTop}
      />

      <div className="work">
        {view === "home" && (
          <HomeView
            setOrbHost={setOrbHost}
            setChatHost={setChatHost}
            widgets={widgets}
            panels={panels}
            togglePanel={togglePanel}
            agents={agents}
            busyCount={busyCount}
            waitCount={waitCount}
            groups={groups}
            openTasks={openTasks}
            tasks={tasks}
            now={now}
            sys={sys}
            hist={h}
            memPct={memPct}
          />
        )}

        {view === "city" && (
          <>
            <StudiosRail {...rail} />
            <CampusView host={host} setOrbHost={setOrbHost} setChatHost={setChatHost} />
            <SideDocks withChat={false} {...side} />
          </>
        )}

        {view === "activity" && (
          <div className="beta">
            <Activity agents={agents} pseudos={pseudos} />
          </div>
        )}

        {view === "console" && (
          <BetaView query={query} setQuery={setQuery}>
            <ConsoleView
              agents={agents}
              groups={groups}
              visible={visible}
              selected={selected}
              setSelected={setSelected}
              now={now}
              hist={h}
              ctxFill={ctxFill}
              moveTo={moveTo}
              snap={snap}
            />
          </BetaView>
        )}

        {panels.settings && (
          <SettingsPage
            key={settingsPage ?? "last"}
            start={settingsPage}
            widgets={widgets}
            onToggleWidget={toggleWidget}
            micMuted={micMuted}
            onToggleMic={toggleMic}
            voiceTools={<VoicePanel agents={agents} now={now} tasks={tasks} ctx={ctxFill} />}
            onDetach={(page) => {
              setPanel("settings", false);
              invoke("open_settings", { page }).catch(() => {});
            }}
            onClose={() => setPanel("settings", false)}
          />
        )}
      </div>

      {/* Status bar */}
      <StatusBar connected={connected} snap={snap} engines={engines} agents={agents} openTasks={openTasks} sys={sys} />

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
        floating
        micMuted={micMuted}
        onMove={(m) => {
          // The move is shown on the map: the agent walks from its lab to the new one.
          const apply = () =>
            m.agents.forEach((name) => {
              const a = agentsRef.current.find((x) => x.codeName === name);
              if (a) moveTo(a, m.studio);
            });
          if (view === "city") apply();
          else {
            switchView("city");
            setTimeout(apply, 1800);
          }
        }}
        onUi={(ui) => {
          // Panels live on the home view: go there first.
          if (view !== "home") switchView("home");
          if (ui.panel !== "images") setPanel(ui.panel, ui.open);
          if (ui.url && (ui.panel === "browser" || ui.panel === "video")) {
            const panel = ui.panel;
            setTimeout(() => openUrlIn(panel, ui.url!), 60);
          }
        }}
      />
    </div>
  );
}
