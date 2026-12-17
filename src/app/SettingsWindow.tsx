import { t } from "../i18n";
// The settings in a window of their own, to put on another screen. Same page as inside the app; every change is
// written to the shared local storage, which the main window follows (storage events), so both stay in step.
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";
import { loadOverrides, toAgentViews } from "../core/agents";
import type { AgentView, Snapshot } from "../core/types";
import { DEFAULT_WIDGETS, MIC_KEY, WIDGETS_KEY, type Widget } from "../features/home/prefs";
import { SettingsPage, type SettingsPageId } from "../features/settings/SettingsPage";
import { VoicePanel } from "../features/voice-settings/VoicePanel";
import { WindowControls } from "../components/WindowControls";

const readWidgets = (): Record<Widget, boolean> => {
  try {
    return {
      ...DEFAULT_WIDGETS,
      ...(JSON.parse(localStorage.getItem(WIDGETS_KEY) ?? "{}") as Partial<Record<Widget, boolean>>),
    };
  } catch {
    return DEFAULT_WIDGETS;
  }
};

export function SettingsWindow({ start }: { start: SettingsPageId | null }) {
  const [widgets, setWidgets] = useState(readWidgets);
  const [micMuted, setMicMuted] = useState(() => localStorage.getItem(MIC_KEY) === "1");
  const [agents, setAgents] = useState<AgentView[]>([]);
  const [now, setNow] = useState(Date.now());

  // The main window may change the same settings: follow it.
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === WIDGETS_KEY) setWidgets(readWidgets());
      if (e.key === MIC_KEY) setMicMuted(e.newValue === "1");
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  // The voice tools test Aris with the real state of the agents.
  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
      invoke<Snapshot | null>("get_snapshot")
        .then((s) => s && setAgents(toAgentViews(s.sessions, loadOverrides())))
        .catch(() => {});
    };
    tick();
    const id = setInterval(tick, 2000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="settings-window">
      {/* Same title bar as the app: drag area, then the window buttons. */}
      <header className="titlebar settings-window-bar" data-tauri-drag-region>
        <div className="tb-brand" data-tauri-drag-region>
          <svg viewBox="0 0 200 200" className="brand-mark" aria-hidden data-tauri-drag-region>
            <circle cx="100" cy="100" r="74" className="core-ring core-ring-outer" />
            <circle cx="100" cy="100" r="46" className="core-ring core-ring-inner" />
            <circle cx="100" cy="100" r="22" className="core-heart" />
          </svg>
          <span className="brand-name" data-tauri-drag-region>
            {t("Réglages")}
          </span>
        </div>
        <div className="tb-spacer" data-tauri-drag-region />
        <WindowControls />
      </header>
      <SettingsPage
        start={start}
        widgets={widgets}
        onToggleWidget={(id) => {
          const next = { ...widgets, [id]: !widgets[id] };
          localStorage.setItem(WIDGETS_KEY, JSON.stringify(next));
          setWidgets(next);
        }}
        micMuted={micMuted}
        onToggleMic={() => {
          localStorage.setItem(MIC_KEY, micMuted ? "0" : "1");
          setMicMuted(!micMuted);
        }}
        voiceTools={<VoicePanel agents={agents} now={now} tasks={[]} ctx={{}} />}
        windowed
        onClose={() => void getCurrentWindow().close()}
      />
    </div>
  );
}
