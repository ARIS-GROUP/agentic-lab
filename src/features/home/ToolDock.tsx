import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { TOOLS, type Tool } from "./prefs";

/** Tool dock, macOS style: opens and closes the floating panels of the home view. */
export function ToolDock({ panels, togglePanel }: { panels: Record<Tool, boolean>; togglePanel: (id: Tool) => void }) {
  return (
    <div className="tooldock" role="toolbar" aria-label="Outils">
      {TOOLS.map((t) => (
        <button
          key={t.id}
          className="tooldock-btn"
          data-on={panels[t.id] || undefined}
          aria-pressed={panels[t.id]}
          aria-label={t.label}
          style={{ "--tool-from": t.from, "--tool-to": t.to } as React.CSSProperties}
          onClick={() => togglePanel(t.id)}
        >
          <span className="tooldock-tile">
            <FontAwesomeIcon icon={t.icon} />
          </span>
          <span className="tooldock-tip">{t.label}</span>
          <i className="tooldock-dot" aria-hidden />
        </button>
      ))}
    </div>
  );
}
