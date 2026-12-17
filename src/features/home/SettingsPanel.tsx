import { useState } from "react";
import type { Widget } from "./prefs";

/** Settings of the home view. Advanced voice settings live on the Beta → Voice page. */
export function SettingsPanel({
  widgets,
  onToggleWidget,
  micMuted,
  onToggleMic,
  onOpenVoice,
}: {
  widgets: Record<Widget, boolean>;
  onToggleWidget: (id: Widget) => void;
  micMuted: boolean;
  onToggleMic: () => void;
  onOpenVoice: () => void;
}) {
  const [wake, setWake] = useState(() => localStorage.getItem("agenticlab.wake.v1") !== "0");
  const toggleWake = () => {
    localStorage.setItem("agenticlab.wake.v1", wake ? "0" : "1");
    setWake(!wake);
  };
  const resetPanels = () => {
    for (const k of Object.keys(localStorage)) if (/^agenticlab\.panel\..+\.v1$/.test(k)) localStorage.removeItem(k);
    location.reload();
  };
  return (
    <div className="settings">
      <h3 className="set-group">Accueil</h3>
      <SettingSwitch
        on={widgets.campus}
        onChange={() => onToggleWidget("campus")}
        label="Widgets du campus"
        hint="Agents, studios, tâches"
      />
      <SettingSwitch
        on={widgets.system}
        onChange={() => onToggleWidget("system")}
        label="Widgets de la machine"
        hint="Heure, processeur, mémoire"
      />
      <h3 className="set-group">Voix</h3>
      <SettingSwitch on={!micMuted} onChange={onToggleMic} label="Micro" hint="Coupé : Aris ne t'entend plus" />
      <SettingSwitch
        on={wake}
        onChange={toggleWake}
        label="Mot d'éveil « Hey Aris »"
        hint="Pris en compte au prochain lancement"
      />
      <div className="set-actions">
        <button className="tool" onClick={onOpenVoice}>
          Réglages avancés de la voix
        </button>
        <button className="tool" onClick={resetPanels}>
          Replacer les panneaux
        </button>
      </div>
    </div>
  );
}

function SettingSwitch({
  on,
  onChange,
  label,
  hint,
}: {
  on: boolean;
  onChange: () => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="set-row">
      <span className="set-label">
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" className="set-switch" checked={on} onChange={onChange} />
    </label>
  );
}
