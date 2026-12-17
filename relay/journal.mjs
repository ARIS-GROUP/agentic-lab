// Structured journal of the conversations with Aris, and the director's feedback on them.
// One JSON line per turn, so that weak answers can be reviewed and the assistant improved.
import fs from "node:fs";
import path from "node:path";
import { MEM, today } from "./config.mjs";

export const JOURNAL_DIR = path.join(MEM, "aris/journal");
export const FEEDBACK_FILE = path.join(MEM, "aris/retours.jsonl");

let counter = 0;
let lastTurnId = null;

const append = (file, entry) => {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${JSON.stringify(entry)}\n`);
  } catch {
    /* the journal is optional: a write error must never break a turn */
  }
};

const readLines = (file) => {
  try {
    return fs
      .readFileSync(file, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  } catch {
    return [];
  }
};

/** Records one turn and returns its id. `step` names the part of the assistant that answered. */
export function recordTurn({ said, lang, step, body }) {
  const id = `${Date.now().toString(36)}-${(++counter).toString(36)}`;
  append(path.join(JOURNAL_DIR, `${today()}.jsonl`), {
    id,
    ts: Date.now(),
    said,
    lang,
    step,
    text: body.text ?? "",
    tone: body.tone ?? null,
    sources: (body.sources ?? []).map((s) => s.name),
    to: body.to ?? null,
    ms: body.ms ?? 0,
  });
  lastTurnId = id;
  return id;
}

/** Records the director's verdict on a turn (the last one when no id is given). Returns the turn id, or null. */
export function recordFeedback({ id, verdict, note = "" }) {
  const turn = id || lastTurnId;
  if (!turn || (verdict !== "good" && verdict !== "bad")) return null;
  append(FEEDBACK_FILE, { ts: Date.now(), turn, verdict, note: String(note).slice(0, 500) });
  return turn;
}

/** The last `n` turns of the given day (today by default), each with its verdicts. */
export function readJournal(n = 50, day = today()) {
  const verdicts = new Map();
  for (const f of readLines(FEEDBACK_FILE)) verdicts.set(f.turn, [...(verdicts.get(f.turn) ?? []), f]);
  return readLines(path.join(JOURNAL_DIR, `${day}.jsonl`))
    .slice(-n)
    .map((t) => ({ ...t, feedback: verdicts.get(t.id) ?? [] }));
}
