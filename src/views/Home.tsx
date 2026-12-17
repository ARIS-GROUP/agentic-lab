import type { AgentView, SystemSample } from "../core/types";
import type { Group } from "../core/groups";
import type { History } from "../core/history";
import { TaskPanel, type Task } from "../features/tasks/Tasks";
import { BrowserPanel } from "../features/home/BrowserPanel";
import { FloatPanel } from "../features/home/FloatPanel";
import { CampusWidgets, SystemWidgets } from "../features/home/HomeWidgets";
import type { Tool, Widget } from "../features/home/prefs";
import { SettingsPage } from "../features/settings/SettingsPage";
import { ToolDock } from "../features/home/ToolDock";
import { ImagesPanel } from "../features/home/ImagesPanel";
import { VideoPanel } from "../features/home/VideoPanel";
import { VoicePicker } from "../features/voice/VoicePicker";
import type { View } from "./navigation";

/** Home view: the Aris core, the widgets, the floating panels and the tool dock. */
export function HomeView({
  setOrbHost,
  setChatHost,
  widgets,
  toggleWidget,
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
  micMuted,
  toggleMic,
  switchView,
}: {
  setOrbHost: (el: HTMLElement | null) => void;
  setChatHost: (el: HTMLElement | null) => void;
  widgets: Record<Widget, boolean>;
  toggleWidget: (id: Widget) => void;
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
  micMuted: boolean;
  toggleMic: () => void;
  switchView: (v: View) => void;
}) {
  return (
    <main className="workspace">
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
        <VideoPanel open={panels.video} />
      </FloatPanel>
      <ImagesPanel />
      {panels.settings && (
        <SettingsPage
          widgets={widgets}
          onToggleWidget={toggleWidget}
          micMuted={micMuted}
          onToggleMic={toggleMic}
          onOpenVoice={() => {
            togglePanel("settings");
            switchView("voice");
          }}
          onClose={() => togglePanel("settings")}
        />
      )}
      <VoicePicker />
      {/* Tool dock, macOS style: opens and closes the panels above. */}
      <ToolDock panels={panels} togglePanel={togglePanel} />
    </main>
  );
}
