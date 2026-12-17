import type { AgentView } from "../core/types";
import { STATUS_COLOR, STATUS_LABEL, type Identity } from "../core/agents";
import type { History } from "../core/history";
import { clock } from "../lib/format";
import { Dock } from "../components/Dock";
import { Inspector } from "../components/Inspector";
import { TaskPanel, type Task } from "../features/tasks/Tasks";
import type { View } from "../views/navigation";

/** Right column: chat (beta), selected agent, tasks and the event journal. */
export function SideDocks({
  withChat,
  setChatHost,
  sel,
  now,
  ctxFill,
  hist: h,
  setSelected,
  assign,
  view,
  tasks,
  openTasks,
  agents,
}: {
  withChat: boolean;
  setChatHost: (el: HTMLElement | null) => void;
  sel: AgentView | null;
  now: number;
  ctxFill: Record<string, number>;
  hist: History;
  setSelected: (k: string | null) => void;
  assign: (identity: string, field: keyof Identity, value: string) => void;
  view: View;
  tasks: Task[];
  openTasks: Task[];
  agents: AgentView[];
}) {
  const keyBySession = new Map(agents.map((a) => [a.sessionId, a.key]));
  return (
    <aside className="side">
      {withChat && (
        <Dock id="aris" title="Aris" hint="conversation" grow>
          <div ref={setChatHost} className="dock-fill" />
        </Dock>
      )}
      {sel && (
        <Dock id="agent" title="Agent" hint={sel.displayName}>
          <Inspector
            a={sel}
            now={now}
            fill={ctxFill[sel.sessionId] ?? null}
            cpu={h.cpu.get(sel.sessionId) ?? []}
            onBack={() => setSelected(null)}
            onAssign={assign}
          />
        </Dock>
      )}
      {view !== "voice" && (
        <Dock id="taches" title="Tâches" hint={`${openTasks.length} en cours`}>
          <TaskPanel tasks={tasks} agents={agents} compact />
        </Dock>
      )}
      <Dock
        id="journal"
        title="Journal"
        hint={`${h.events.length} événement${h.events.length > 1 ? "s" : ""}`}
        startClosed
      >
        <ol className="feed">
          {h.events.map((e) => {
            const key = keyBySession.get(e.sessionId);
            return (
              <li key={e.id}>
                <button disabled={!key} onClick={() => key && setSelected(key)}>
                  <span className="mono dim">{clock(e.ts)}</span>
                  <span
                    className="sq"
                    style={{ background: e.kind === "close" ? "var(--text-3)" : STATUS_COLOR[e.status] }}
                  />
                  <span className="feed-t">
                    <b>{e.name}</b>{" "}
                    {e.kind === "msg"
                      ? `→ ${e.to} : « ${(e.text ?? "").slice(0, 160)} »`
                      : e.kind === "open"
                        ? "ouvre une session"
                        : e.kind === "close"
                          ? "ferme sa session"
                          : `passe à « ${STATUS_LABEL[e.status]} »`}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
        {!h.events.length && <p className="empty">Aucun changement d'état pour l'instant.</p>}
      </Dock>
    </aside>
  );
}
