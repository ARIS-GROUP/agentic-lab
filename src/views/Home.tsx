import { t } from "../i18n";
import { useEffect, useState } from "react";
import type { AgentView, SystemSample } from "../core/types";
import type { Group } from "../core/groups";
import type { History } from "../core/history";
import { TaskPanel, type Task } from "../features/tasks/Tasks";
import { BrowserPanel } from "../features/home/BrowserPanel";
import { FloatPanel } from "../features/home/FloatPanel";
import { CampusWidgets, SystemWidgets } from "../features/home/HomeWidgets";
import type { Tool, Widget } from "../features/home/prefs";
import { ToolDock } from "../features/home/ToolDock";
import { ImagesPanel } from "../features/home/ImagesPanel";
import { VideoPanel } from "../features/home/VideoPanel";
import { VoicePicker } from "../features/voice/VoicePicker";

/**
 * Scale of the home view: widgets, panels, texts and dock grow on a large screen and shrink on a small one,
 * so that everything fits without scrolling. Reference: a 1920 x 1080 window.
 */
function useUiScale() {
  const calc = () =>
    Math.max(0.72, Math.min(1.35, Math.min(window.innerWidth / 1920, (window.innerHeight - 60) / 1020)));
  const [scale, setScale] = useState(calc);
  useEffect(() => {
    const onResize = () => setScale(calc());
    onResize(); // also after a hot update, which keeps the old value
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return Math.round(scale * 100) / 100;
}

/** Home view: the Aris core, the widgets, the floating panels and the tool dock. */
export function HomeView({
  setOrbHost,
  setChatHost,
  widgets,
  panels,
  togglePanel,
  agents,
  busyCount,
  waitCount,
  groups,
  openTasks,
  tasks,
  now,
  sys,
  hist: h,
  memPct,
}: {
  setOrbHost: (el: HTMLElement | null) => void;
  setChatHost: (el: HTMLElement | null) => void;
  widgets: Record<Widget, boolean>;
  panels: Record<Tool, boolean>;
  togglePanel: (id: Tool) => void;
  agents: AgentView[];
  busyCount: number;
  waitCount: number;
  groups: Group[];
  openTasks: Task[];
  tasks: Task[];
  now: number;
  sys: SystemSample | undefined;
  hist: History;
  memPct: number;
}) {
  return (
    <main className="workspace" style={{ zoom: useUiScale() }}>
      {/* The Aris core in the centre: one click to talk, one click to send. */}
      <div ref={setOrbHost} />
      {widgets.campus && (
        <CampusWidgets
          agents={agents}
          busyCount={busyCount}
          waitCount={waitCount}
          groups={groups}
          openTasks={openTasks}
        />
      )}
      {widgets.system && <SystemWidgets now={now} sys={sys} hist={h} memPct={memPct} />}
      <FloatPanel
        id="chat"
        title={t("Conversation")}
        open={panels.chat}
        onClose={() => togglePanel("chat")}
        className="float-chat"
      >
        <div ref={setChatHost} className="panel-fill" />
      </FloatPanel>
      <FloatPanel
        id="tasks"
        title={t("Tâches")}
        open={panels.tasks}
        onClose={() => togglePanel("tasks")}
        className="float-tasks"
      >
        <TaskPanel tasks={tasks} agents={agents} compact />
      </FloatPanel>
      <FloatPanel
        id="browser"
        title={t("Navigateur")}
        open={panels.browser}
        onClose={() => togglePanel("browser")}
        className="float-browser"
        resizable
      >
        <BrowserPanel />
      </FloatPanel>
      <FloatPanel
        id="video"
        title={t("Vidéo")}
        open={panels.video}
        onClose={() => togglePanel("video")}
        className="float-video"
        resizable
      >
        <VideoPanel open={panels.video} />
      </FloatPanel>
      <ImagesPanel />
      <VoicePicker />
      {/* Tool dock, macOS style: opens and closes the panels above. */}
      <ToolDock panels={panels} togglePanel={togglePanel} />
    </main>
  );
}
