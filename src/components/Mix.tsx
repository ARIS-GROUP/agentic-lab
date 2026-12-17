import type { AgentView } from "../core/types";
import { STATUS_COLOR } from "../core/agents";
import { STATUSES } from "../core/status";

/** Status breakdown of a group, as a segmented bar. */
export function Mix({ list }: { list: AgentView[] }) {
  if (!list.length) return <span className="mix" />;
  return (
    <span className="mix" aria-hidden>
      {STATUSES.map((st) => {
        const n = list.filter((a) => a.status === st).length;
        return n ? <i key={st} style={{ flex: n, background: STATUS_COLOR[st] }} /> : null;
      })}
    </span>
  );
}
