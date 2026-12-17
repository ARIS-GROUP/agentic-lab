// Activity feed of the campus, and the hand-over journal kept for each agent.
import fs from "node:fs";
import path from "node:path";
import { defaultPseudo, pseudoOf } from "./agents.mjs";
import { FEED_DIR, HANDOFF_DIR, today } from "./config.mjs";
import { push } from "./events.mjs";
import { oneLine } from "./text.mjs";

/** Today's events, oldest first (the last 400 are reloaded at start-up, 600 are kept in memory). */
export const feed = (() => {
  try {
    return fs
      .readFileSync(path.join(FEED_DIR, `${today()}.jsonl`), "utf8")
      .split("\n")
      .filter(Boolean)
      .slice(-400)
      .map((l) => JSON.parse(l));
  } catch {
    return []; // no activity yet today
  }
})();
let feedN = 0;

/** Appends an event to today's file. */
export const persistFeed = (item) => {
  fs.mkdirSync(FEED_DIR, { recursive: true });
  fs.appendFile(path.join(FEED_DIR, `${today()}.jsonl`), `${JSON.stringify(item)}\n`, () => {});
};

/** Adds an event to the feed and shows it in the window. `persist` is false when a summary will be written later. */
export function addFeed(item, persist = true) {
  item.id = `${Date.now()}-${++feedN}`;
  item.ts ??= Date.now();
  feed.push(item);
  if (feed.length > 600) feed.shift();
  push.feed({ type: "add", item });
  if (persist) persistFeed(item);
  return item;
}

// ── Hand-over journal: for each agent, what it did and where it stopped.
// Kept automatically from real events (summarized replies, tasks, compactions), for the agent itself
// after a compaction and for any agent that would pick up the same task later.
export const handoffFile = (name) =>
  path.join(
    HANDOFF_DIR,
    `${
      defaultPseudo(name)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^A-Za-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .toLowerCase() || "agent"
    }.md`,
  );

/** Adds a dated line (and an optional block of text) to an agent's journal. */
export function logHandoff(name, line, block = "") {
  if (!name) return;
  try {
    fs.mkdirSync(HANDOFF_DIR, { recursive: true });
    const file = handoffFile(name);
    if (!fs.existsSync(file)) {
      fs.writeFileSync(
        file,
        `# Journal de reprise — ${pseudoOf(name)}\n\nSession « ${name} ». Tenu automatiquement par AgenticLab : ce que l'agent a fait, où il s'est arrêté.\nÀ lire avant de reprendre son travail, ou une tâche qu'il a déjà traitée. Les entrées les plus récentes sont en bas.\n`,
      );
    }
    const day = new Date().toLocaleDateString("fr-FR"),
      hm = new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    const head = fs.readFileSync(file, "utf8").includes(`\n## ${day}\n`) ? "" : `\n## ${day}\n\n`;
    fs.appendFileSync(file, `${head}- ${hm} — ${oneLine(line, 400)}\n${block ? `\n${block.trim()}\n\n` : ""}`);
  } catch {
    /* the shared memory disk is unavailable */
  }
}
