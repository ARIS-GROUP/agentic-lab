import type { AgentView, Snapshot } from "../core/types";
import { STATUS_COLOR, fmtBytes } from "../core/agents";
import { countStatus } from "../core/status";
import type { Group } from "../core/groups";
import type { History } from "../core/history";
import { plural } from "../lib/format";
import { Kpi } from "../features/console/Kpi";
import { Lane } from "../features/console/Lane";
import { Topology } from "../features/console/Topology";

/** Console (beta): indicators, the agent network and one lane per studio. */
export function ConsoleView({
  agents,
  groups,
  visible,
  selected,
  setSelected,
  now,
  hist: h,
  ctxFill,
  moveTo,
  snap,
}: {
  agents: AgentView[];
  groups: Group[];
  visible: Group[];
  selected: string | null;
  setSelected: (k: string | null) => void;
  now: number;
  hist: History;
  ctxFill: Record<string, number>;
  moveTo: (a: AgentView, studio: string) => void;
  snap: Snapshot | null;
}) {
  return (
    <main className="center">
      <section className="kpis" aria-label="Indicateurs">
        <Kpi label="Sessions" value={agents.length} />
        <Kpi label="Occupés" value={countStatus(agents, "busy")} color={STATUS_COLOR.busy} />
        <Kpi
          label="En attente de toi"
          value={countStatus(agents, "waiting")}
          color={STATUS_COLOR.waiting}
          alert={countStatus(agents, "waiting") > 0}
        />
        <Kpi label="Disponibles" value={countStatus(agents, "idle")} color={STATUS_COLOR.idle} />
        <Kpi label="Studios actifs" value={`${groups.filter((g) => g.all.length).length} / ${groups.length}`} />
      </section>

      <section className="panel">
        <header className="panel-h">
          <h2 className="cap">Réseau des agents</h2>
          <span className="dim">Direction → studios → sessions</span>
        </header>
        <Topology groups={visible} selected={selected} onSelect={setSelected} />
      </section>

      <section className="lanes" style={{ gridTemplateColumns: `repeat(${visible.length}, minmax(220px, 1fr))` }}>
        {visible.map(({ def, all, shown }) => (
          <Lane
            key={def.id}
            def={def}
            all={all}
            shown={shown}
            agents={agents}
            now={now}
            hist={h}
            ctxFill={ctxFill}
            selected={selected}
            onSelect={setSelected}
            onMove={moveTo}
          />
        ))}
      </section>

      {snap && snap.unattributed.length > 0 && (
        <p className="foot">
          {plural(snap.unattributed.length, "processus")} claude.exe hors session :{" "}
          {snap.unattributed.map((u) => `PID ${u.pid} (${fmtBytes(u.workingSet)})`).join(", ")}
        </p>
      )}
      <p className="foot">
        Source : registre local Claude Code ({snap?.health.registryDir ?? "…"}), lecture seule. Glisse une carte vers un
        autre studio pour réaffecter un agent.
      </p>
    </main>
  );
}
