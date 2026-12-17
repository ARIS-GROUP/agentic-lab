import type { AgentView } from "../../core/types";
import { STATUS_LABEL, fmtAgo } from "../../core/agents";
import { ALL_STUDIOS, jobById } from "../../core/studios";
import { TASK_LABEL, type Task } from "../tasks/Tasks";

/** Actual campus state, in plain text: what Aris knows at the time of the question. */
export function campusContext(agents: AgentView[], now: number, tasks: Task[], ctx: Record<string, number>) {
  const open = tasks.filter((t) => t.status !== "faite").slice(-15);
  const done = tasks.filter((t) => t.status === "faite").slice(-5);
  const line = (t: Task) =>
    `- tâche ${t.id} pour ${t.alias} : ${TASK_LABEL[t.status].toLowerCase()} : ${t.text.slice(0, 140)}${t.status === "faite" && t.result ? ` → ${t.result.slice(0, 200)}` : ""}`;
  // Ready-made lists: a small model should not have to count or sort by itself.
  const names = (st: AgentView["status"]) =>
    agents
      .filter((a) => a.status === st)
      .map((a) => a.displayName)
      .join(", ") || "aucun";
  const full =
    agents
      .filter((a) => (ctx[a.sessionId] ?? 0) >= 0.8)
      .map((a) => `${a.displayName} (${Math.round((ctx[a.sessionId] ?? 0) * 100)} %)`)
      .join(", ") || "aucun";
  const summary = `EN BREF : ${agents.length} agents ouverts. Occupés : ${names("busy")}. En attente de ta réponse : ${names("waiting")}. Disponibles : ${names("idle")}. Contexte presque plein : ${full}.`;
  const head = `TÂCHES : ${open.length} en cours ou en file, ${tasks.length - open.length} faites.\n${[...open, ...done].map(line).join("\n") || "(aucune)"}`;
  const studios = ALL_STUDIOS.map((st) => {
    const mine = agents.filter((a) => a.studio === st.id);
    if (!mine.length) return st.id === "other" ? "" : `${st.label} (${st.tagline}) : aucun agent.`;
    const n = (s: AgentView["status"]) => mine.filter((a) => a.status === s).length;
    return [
      `${st.label} (${st.tagline}) : ${mine.length} agent${mine.length > 1 ? "s" : ""}, ${n("busy")} occupé${n("busy") > 1 ? "s" : ""}, ${n("waiting")} en attente de réponse, ${n("idle")} disponible${n("idle") > 1 ? "s" : ""}.`,
      ...mine.map((a) => {
        const full = ctx[a.sessionId] ?? 0;
        return `- ${a.displayName} (${jobById(a.job).label}${a.shared ? ", partagé" : ""}) : ${STATUS_LABEL[a.status].toLowerCase()} depuis ${fmtAgo(a.session.statusSince, now)}${full >= 0.8 ? `, contexte rempli à ${Math.round(full * 100)} %` : ""}`;
      }),
    ].join("\n");
  });
  return `${summary}\n\n${head}\n\n${studios.filter(Boolean).join("\n")}`;
}
