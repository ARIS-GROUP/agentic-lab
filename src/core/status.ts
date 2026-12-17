import type { AgentView } from "./types";

export type Status = AgentView["status"];
export const STATUSES: Status[] = ["busy", "waiting", "idle", "unknown"];
export const asStatus = (s: string | null): Status => (s === "busy" || s === "idle" || s === "waiting" ? s : "unknown");

/** Number of agents of a list in a given status. */
export const countStatus = (list: AgentView[], st: Status) => list.filter((a) => a.status === st).length;
