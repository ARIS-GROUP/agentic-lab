import { t } from "../../i18n";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { TOOLS, type Tool } from "./prefs";

/** Tool dock, macOS style: opens and closes the floating panels of the home view. */
export function ToolDock({ panels, togglePanel }: { panels: Record<Tool, boolean>; togglePanel: (id: Tool) => void }) {
  return (
    <div className="tooldock" role="toolbar" aria-label={t("Outils")}>
      {TOOLS.map((tool) => (
        <button
          key={tool.id}
          className="tooldock-btn"
          data-on={panels[tool.id] || undefined}
          aria-pressed={panels[tool.id]}
          aria-label={tool.label}
          style={{ "--tool-from": tool.from, "--tool-to": tool.to } as React.CSSProperties}
          onClick={() => togglePanel(tool.id)}
        >
          <span className="tooldock-tile">
            <FontAwesomeIcon icon={tool.icon} />
          </span>
          <span className="tooldock-tip">{tool.label}</span>
          <i className="tooldock-dot" aria-hidden />
        </button>
      ))}
    </div>
  );
}
