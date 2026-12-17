// Campus task list: a single list, maintained by the local relay and stored in Agentic Mem.
import { useEffect, useState } from "react";
import type { AgentView } from "../../core/types";
import { ALL_STUDIOS, hexCss, jobById, studioById } from "../../core/studios";

const API = "/__agenticlab/voice/tasks";

export type TaskStatus = "file" | "envoi" | "cours" | "faite" | "bloquee";
export interface Task {
  id: number;
  status: TaskStatus;
  text: string;
  to: string;
  alias: string;
  sessionId: string;
  studio: string;
  studioId: string;
  createdAt: number;
  doneAt?: number;
  result: string;
  /** Request made through Aris: he reports the answer aloud. */
  viaAris?: boolean;
  /** Summary of the answer, ready to be spoken. */
  spoken?: string;
}

export const TASK_LABEL: Record<TaskStatus, string> = {
  file: "En file",
  envoi: "Transmission",
  cours: "En cours",
  faite: "Faite",
  bloquee: "Bloquée",
};
const TASK_COLOR: Record<TaskStatus, string> = {
  file: "var(--text-3)",
  envoi: "var(--orange)",
  cours: "var(--blue)",
  faite: "var(--green)",
  bloquee: "var(--red)",
};

/** Live list: loaded once, then pushed by the relay on every change. */
export function useTasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  useEffect(() => {
    fetch(API)
      .then((r) => r.json())
      .then((d) => setTasks(d.tasks ?? []))
      .catch(() => {});
    const hot = import.meta.hot;
    if (!hot) return;
    const on = (t: Task[]) => setTasks(t);
    hot.on("agenticlab:tasks", on);
    return () => hot.off("agenticlab:tasks", on);
  }, []);
  return tasks;
}

/** Adds a task for an agent: it shows up immediately, then is delivered as soon as the agent is free. */
export async function addTask(agent: AgentView, text: string): Promise<Task> {
  const st = studioById(agent.studio);
  const r = await fetch(API, {
    method: "POST",
    body: JSON.stringify({
      action: "add",
      text,
      to: agent.codeName,
      alias: agent.displayName,
      sessionId: agent.sessionId,
      studio: st.label,
      studioId: st.id,
    }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error ?? "ajout impossible");
  return d.task;
}

const act = (id: number, action: "remove" | "done" | "retry" | "force") =>
  fetch(API, { method: "POST", body: JSON.stringify({ action, id }) });
const hhmm = (ms: number) => new Date(ms).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

export function TaskPanel({
  tasks,
  agents,
  compact = false,
}: {
  tasks: Task[];
  agents: AgentView[];
  compact?: boolean;
}) {
  const [text, setText] = useState("");
  const [to, setTo] = useState("");
  const [open, setOpen] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const agent = agents.find((a) => a.key === to) ?? null;
  const active = tasks.filter((t) => t.status !== "faite").length;
  const list = [...tasks]
    .sort((a, b) => Number(a.status === "faite") - Number(b.status === "faite") || b.id - a.id)
    .slice(0, compact ? 12 : 60);

  const submit = async () => {
    if (!agent || !text.trim()) return;
    try {
      await addTask(agent, text);
      setText("");
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className={`tasks ${compact ? "compact" : "panel"}`}>
      <header className="panel-h">
        <h2 className="cap">Tâches</h2>
        <span className="dim">
          {active} en cours ou en file · {tasks.length - active} faite{tasks.length - active > 1 ? "s" : ""}
        </span>
      </header>
      <form
        className="task-add"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <select value={to} onChange={(e) => setTo(e.target.value)} aria-label="Agent">
          <option value="">Agent…</option>
          {ALL_STUDIOS.map((st) => {
            const mine = agents.filter((a) => a.studio === st.id);
            return mine.length ? (
              <optgroup key={st.id} label={st.label}>
                {mine.map((a) => (
                  <option key={a.key} value={a.key}>
                    {a.displayName} — {jobById(a.job).label}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </select>
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Nouvelle tâche…"
          maxLength={3000}
          aria-label="Nouvelle tâche"
        />
        <button className="tool on" disabled={!agent || !text.trim()}>
          Ajouter
        </button>
      </form>
      {err && <p className="v-err">{err}</p>}
      <ol className="task-list">
        {list.map((t) => (
          <li
            key={t.id}
            className={t.status}
            style={
              { "--ts": TASK_COLOR[t.status], "--accent": hexCss(studioById(t.studioId).accent) } as React.CSSProperties
            }
          >
            <button
              className="task-row"
              onClick={() => setOpen(open === t.id ? null : t.id)}
              aria-expanded={open === t.id}
            >
              <span className="mono task-id">#{t.id}</span>
              <span className="task-text">{t.text}</span>
              <span className="task-who">{t.alias}</span>
              <span className="task-st">{TASK_LABEL[t.status]}</span>
            </button>
            {open === t.id && (
              <div className="task-more">
                <p className="foot">
                  {t.studio} · nom de code {t.to} · créée à {hhmm(t.createdAt)}
                  {t.doneAt ? ` · close à ${hhmm(t.doneAt)}` : ""}
                </p>
                {t.result && <p className="task-res">{t.result}</p>}
                <div className="v-line">
                  {t.status !== "faite" && (
                    <button className="tool" onClick={() => void act(t.id, "done")}>
                      Marquer faite
                    </button>
                  )}
                  {t.status === "bloquee" && (
                    <button className="tool" onClick={() => void act(t.id, "retry")}>
                      Relancer
                    </button>
                  )}
                  {t.status === "file" && t.result.startsWith("En file :") && (
                    <button className="tool" onClick={() => void act(t.id, "force")}>
                      Envoyer quand même
                    </button>
                  )}
                  <button className="tool" onClick={() => void act(t.id, "remove")}>
                    Retirer
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ol>
      {!tasks.length && (
        <p className="empty">
          Aucune tâche. Dicte-en une à un agent dans l'onglet Voix, ou écris-la ici : elle s'ajoute tout de suite et
          l'agent la traite dès qu'il est libre.
        </p>
      )}
    </section>
  );
}
