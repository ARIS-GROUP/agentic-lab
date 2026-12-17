// Task list of the campus.
// A single list, stored in the shared memory. A task is added right away, then handed to its agent
// as soon as it is free (one task at a time per agent). The agent signals the end with a line "TACHE n FAITE".
//
// Status values (stored on disk): "file" queued, "envoi" being handed over, "cours" in progress,
// "faite" done, "bloquee" blocked.
import fs from "node:fs";
import path from "node:path";
import { relaySend } from "./claude.mjs";
import { CTX_FULL, LEARN_DIR, MEM, TASKS_JSON, TASKS_MD } from "./config.mjs";
import { ctx } from "./context.mjs";
import { push } from "./events.mjs";
import { addFeed, logHandoff } from "./feed.mjs";
import { shortSpoken } from "./llm.mjs";
import { parseTaskMarker, taskMessage } from "./messages.mjs";
import { oneLine } from "./text.mjs";

const LABEL = { file: "en file", envoi: "transmission", cours: "en cours", faite: "faite", bloquee: "bloquée" };

/** Every task, oldest first. */
export const tasks = (() => {
  try {
    return JSON.parse(fs.readFileSync(TASKS_JSON, "utf8"));
  } catch {
    return []; // first use
  }
})();
// When the relay restarts, an interrupted hand-over goes back to the queue.
for (const t of tasks) if (t.status === "envoi") t.status = "file";

const nextId = () => tasks.reduce((m, x) => Math.max(m, x.id), 0) + 1;

/** Writes the list (JSON for the relay, a Markdown table for the agents) and pushes it to the window. */
export function saveTasks() {
  fs.mkdirSync(path.dirname(TASKS_JSON), { recursive: true });
  fs.writeFileSync(TASKS_JSON, JSON.stringify(tasks, null, 2));
  const rows = [...tasks]
    .reverse()
    .map(
      (t) =>
        `| ${t.id} | ${LABEL[t.status]} | ${t.alias} (${t.to}) | ${t.studio} | ${oneLine(t.text, 160).replace(/\|/g, "/")} | ${oneLine(t.result, 200).replace(/\|/g, "/")} |`,
    );
  fs.writeFileSync(
    TASKS_MD,
    `# Tâches du campus\n\nListe tenue par AgenticLab. Dernière mise à jour : ${new Date().toLocaleString("fr-FR")}.\n\n| N° | État | Agent | Studio | Demande | Résultat |\n|---|---|---|---|---|---|\n${rows.join("\n")}\n`,
  );
  push.tasks(tasks);
}

/** Records a step of a task in the activity feed and in the agent's hand-over journal. */
const taskFeed = (t, what) => {
  logHandoff(
    t.to,
    `Tâche ${t.id} ${what} : ${oneLine(t.text, 200)}${what === "faite" || what === "bloquée" ? ` → ${oneLine(t.result, 200)}` : ""}`,
  );
  return addFeed({
    ts: Date.now(),
    sessionId: t.sessionId,
    session: t.to,
    cwd: "",
    cat: "tache",
    title: `Tâche ${t.id} ${what} — ${oneLine(t.text, 120)}`,
    body: t.result || t.text,
  });
};

/** Queues a task dictated to Aris for a roster agent. `said` is the director's sentence, quoted to the agent. */
export function addTaskFor(a, text, said = "") {
  const t = {
    viaAris: true,
    said: String(said).trim().slice(0, 1500),
    id: nextId(),
    status: "file",
    text: String(text).trim().slice(0, 3000),
    to: a.name,
    alias: a.pseudo || a.name,
    sessionId: a.sessionId || "",
    studio: a.studio || "",
    studioId: a.studioId || "",
    createdAt: Date.now(),
    result: "",
  };
  tasks.push(t);
  taskFeed(t, "ajoutée");
  return t;
}

/** Queues a task typed in the window (POST /tasks, action "add"). */
export function addTask(b) {
  const t = {
    id: nextId(),
    status: "file",
    text: String(b.text).trim().slice(0, 3000),
    to: String(b.to),
    alias: String(b.alias || b.to),
    sessionId: String(b.sessionId || ""),
    studio: String(b.studio || ""),
    studioId: String(b.studioId || ""),
    createdAt: Date.now(),
    result: "",
  };
  tasks.push(t);
  taskFeed(t, "ajoutée");
  return t;
}

/** Applies an action of the window to a task: "remove", "done", "retry" or "force". */
export function applyTaskAction(t, action) {
  if (action === "remove") tasks.splice(tasks.indexOf(t), 1);
  else if (action === "done") {
    t.status = "faite";
    t.doneAt = Date.now();
    t.result ||= "Marquée faite à la main.";
  } else if (action === "retry") {
    t.status = "file";
    t.result = "";
  } else if (action === "force") t.force = true; // send despite a full context
}

/** Hands the next queued task to every agent that has none in progress. */
export function dispatchTasks() {
  for (const to of new Set(tasks.filter((t) => t.status === "file").map((t) => t.to))) {
    if (tasks.some((t) => t.to === to && (t.status === "envoi" || t.status === "cours"))) continue;
    const t = tasks.find((x) => x.to === to && x.status === "file");
    const full = ctx[t.sessionId] ?? 0;
    if (full >= CTX_FULL && !t.force) {
      const why = `En file : le contexte de ${t.alias} est rempli à ${Math.round(full * 100)} %. Il vaut mieux qu'il le compacte avant.`;
      if (t.result !== why) {
        t.result = why;
        saveTasks();
      }
      continue;
    }
    if (t.result.startsWith("En file :")) t.result = "";
    t.status = "envoi";
    saveTasks();
    relaySend(t.to, taskMessage(t, MEM))
      .then((r) => {
        if (t.status !== "envoi") return; // removed or changed in the meantime
        t.status = r.sent ? "cours" : "bloquee";
        t.sentAt = Date.now();
        if (!r.sent) t.result = `Non transmise : ${r.detail || "agent introuvable"}`;
        taskFeed(t, r.sent ? "transmise" : "non transmise");
      })
      .catch((e) => {
        t.status = "bloquee";
        t.result = `Non transmise : ${e.message}`;
      })
      .finally(() => {
        saveTasks();
        dispatchTasks();
      });
  }
}

/** What the studio has learned: every finished task leaves a trace the agents can read again. */
function learn(t) {
  fs.mkdirSync(LEARN_DIR, { recursive: true });
  const file = path.join(LEARN_DIR, `${t.studioId || "divers"}.md`);
  if (!fs.existsSync(file))
    fs.writeFileSync(
      file,
      `# Ce que le studio ${t.studio} a appris\n\nUne entrée par tâche terminée, ajoutée automatiquement par AgenticLab.\n`,
    );
  fs.appendFileSync(
    file,
    `\n## Tâche ${t.id} — ${new Date().toLocaleDateString("fr-FR")} — ${t.alias} (${t.to})\n\n**Demande :** ${oneLine(t.text, 600)}\n\n**Résultat :** ${oneLine(t.result, 1200)}\n`,
  );
}

/** Summarizes the result of a task so that Aris can say it. */
async function speakable(t) {
  t.spoken = await shortSpoken(t.said || t.text, t.result);
  saveTasks();
}

/** Claude Code hook events: an end of turn that carries the marker closes the task. */
export function handleHook(msg) {
  if (msg.kind !== "stop") return;
  for (const t of tasks) {
    if (t.status !== "cours" || t.sessionId !== msg.sessionId) continue;
    const end = parseTaskMarker(msg.message, t.id);
    if (!end) continue;
    t.status = end.status;
    t.doneAt = Date.now();
    t.result = end.result;
    if (t.status === "faite") learn(t);
    taskFeed(t, t.status === "faite" ? "faite" : "bloquée");
    if (t.viaAris) void speakable(t); // Aris reports the reply: it is summarized to be spoken
    saveTasks();
    dispatchTasks();
  }
}
