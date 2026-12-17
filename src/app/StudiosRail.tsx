import { t } from "../i18n";
import type { AgentView, SystemSample } from "../core/types";
import { STATUS_COLOR, STATUS_LABEL, fmtBytes } from "../core/agents";
import { hexCss } from "../core/studios";
import { STATUSES, countStatus, type Status } from "../core/status";
import type { Group } from "../core/groups";
import type { History } from "../core/history";
import { Gauge } from "../components/Gauge";
import { Mix } from "../components/Mix";

/** Left rail of the city and beta views: studio focus, status filter, machine load. */
export function StudiosRail({
  agents,
  groups,
  focus,
  focusOn,
  statusFilter,
  setStatusFilter,
  sys,
  hist: h,
  memPct,
}: {
  agents: AgentView[];
  groups: Group[];
  focus: string | null;
  focusOn: (id: string | null) => void;
  statusFilter: Status | null;
  setStatusFilter: (st: Status | null) => void;
  sys: SystemSample | undefined;
  hist: History;
  memPct: number;
}) {
  return (
    <nav className="rail" aria-label="Labs">
      <h2 className="cap">Labs</h2>
      <button className={`nav ${focus === null ? "cur" : ""}`} onClick={() => focusOn(null)}>
        <span className="swatch" style={{ background: "var(--text-2)" }} />
        <span className="nav-name">{t("Vue d'ensemble")}</span>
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

      <h2 className="cap">{t("État")}</h2>
      {STATUSES.filter((st) => st !== "unknown" || countStatus(agents, st) > 0).map((st) => (
        <button
          key={st}
          className={`nav flat ${statusFilter === st ? "cur" : ""}`}
          onClick={() => setStatusFilter(statusFilter === st ? null : st)}
        >
          <span className="sq" style={{ background: STATUS_COLOR[st] }} />
          <span className="nav-name">{STATUS_LABEL[st]}</span>
          <span className="mono">{countStatus(agents, st)}</span>
        </button>
      ))}

      <span className="grow" />
      <h2 className="cap">{t("Machine")}</h2>
      <Gauge label="CPU" value={sys ? `${sys.cpuPct.toFixed(0)} %` : "-"} pct={sys?.cpuPct ?? 0} data={h.sysCpu} />
      <Gauge
        label="RAM"
        value={sys ? `${fmtBytes(sys.memUsed)} / ${fmtBytes(sys.memTotal)}` : "-"}
        pct={memPct}
        data={h.sysMem}
        title={t("Utilisée / totale (le cache standby récupérable compte comme disponible)")}
      />
    </nav>
  );
}
