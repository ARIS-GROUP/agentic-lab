import type { AgentView } from "./types";
import { ALL_STUDIOS, FREELANCE, type StudioDef } from "./studios";

export type Group = { def: StudioDef; all: AgentView[]; shown: AgentView[] };

/** One group per studio; "Indépendants" only appears when occupied. */
export function groupByStudio(agents: AgentView[], matches: (a: AgentView) => boolean): Group[] {
  return ALL_STUDIOS.map((def) => {
    const all = agents.filter((a) => a.studio === def.id);
    return { def, all, shown: all.filter(matches) };
  }).filter((g) => g.def.id !== FREELANCE.id || g.all.length > 0);
}
