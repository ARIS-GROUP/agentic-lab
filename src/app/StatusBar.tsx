import { t } from "../i18n";
import { appConfig } from "../core/config";
import type { AgentView, Snapshot, SystemSample } from "../core/types";
import { fmtBytes } from "../core/agents";
import type { Task } from "../features/tasks/Tasks";
import type { Engines } from "./useEngines";

/** Bottom status bar: live feed, voice engines, counters and the app's own footprint. */
export function StatusBar({
  connected,
  snap,
  engines,
  agents,
  openTasks,
  sys,
}: {
  connected: boolean;
  snap: Snapshot | null;
  engines: Engines | null;
  agents: AgentView[];
  openTasks: Task[];
  sys: SystemSample | undefined;
}) {
  return (
    <footer className="statusbar" role="status">
      <span className="status-item" data-status={connected ? "operational" : "unavailable"}>
        <span className="dot" />
        {connected ? t("Flux en direct") : snap ? (snap.health.registryDetail ?? t("Flux perdu")) : t("Démarrage…")}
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
        title={engines?.web ? t("Recherche internet prête") : t("Recherche internet : clé absente")}
      >
        <span className="dot" />
        Web
      </span>
      <span className="spacer" />
      <span className="status-item muted">
        {t("{agents} · {tasks}", {
          agents: agents.length > 1 ? t("{n} agents", { n: agents.length }) : t("{n} agent", { n: agents.length }),
          tasks:
            openTasks.length > 1
              ? t("{n} tâches en cours", { n: openTasks.length })
              : t("{n} tâche en cours", { n: openTasks.length }),
        })}
      </span>
      <span className="status-item muted" title={t("Mémoire privée et CPU d'AgenticLab (app + WebView2)")}>
        APP {sys ? `${fmtBytes(sys.appPrivateBytes)} · ${sys.appCpuPct.toFixed(1)} %` : "-"}
      </span>
      {appConfig.brand.by && <span className="status-item status-by">{appConfig.brand.by}</span>}
    </footer>
  );
}
