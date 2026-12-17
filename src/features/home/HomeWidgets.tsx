import type { AgentView, SystemSample } from "../../core/types";
import { STATUS_COLOR, fmtBytes } from "../../core/agents";
import { hexCss } from "../../core/studios";
import { countStatus } from "../../core/status";
import type { Group } from "../../core/groups";
import type { History } from "../../core/history";
import type { Task } from "../tasks/Tasks";
import { clock } from "../../lib/format";
import { Gauge } from "../../components/Gauge";

/** Left column of the home view: agents, studios, open tasks. */
export function CampusWidgets({
  agents,
  busyCount,
  waitCount,
  groups,
  openTasks,
}: {
  agents: AgentView[];
  busyCount: number;
  waitCount: number;
  groups: Group[];
  openTasks: Task[];
}) {
  return (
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
            {countStatus(agents, "idle")} disponible{countStatus(agents, "idle") > 1 ? "s" : ""}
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
  );
}

/** Right column of the home view: clock and machine load. */
export function SystemWidgets({
  now,
  sys,
  hist: h,
  memPct,
}: {
  now: number;
  sys: SystemSample | undefined;
  hist: History;
  memPct: number;
}) {
  return (
    <div className="widgets" data-side="right">
      <section className="widget widget-clock">
        <div className="clock-time">{clock(now).slice(0, 5)}</div>
        <div className="widget-sub">
          {new Date(now).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}
        </div>
      </section>
      <section className="widget">
        <div className="widget-title">Machine</div>
        <Gauge label="CPU" value={sys ? `${sys.cpuPct.toFixed(0)} %` : "—"} pct={sys?.cpuPct ?? 0} data={h.sysCpu} />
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
  );
}
