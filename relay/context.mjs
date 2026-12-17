// Context fill of each session: read from its transcript (last token usage), never its content.
import fs from "node:fs";
import path from "node:path";
import { registry } from "./agents.mjs";
import { CLAUDE_SETTINGS, CTX_FULL, PROJECTS_DIR } from "./config.mjs";
import { push } from "./events.mjs";
import { addFeed } from "./feed.mjs";

const transcripts = new Map(); // sessionId → transcript path
/** Context fill of every live session: sessionId → 0..1. */
export const ctx = {};

/** Records where a session's transcript is (given by its hooks). */
export const setTranscript = (sid, file) => transcripts.set(sid, file);

function windowOf(model) {
  try {
    const s = JSON.parse(fs.readFileSync(CLAUDE_SETTINGS, "utf8"));
    return s.modelSettings?.[model]?.autoCompactWindow || 200_000;
  } catch {
    return 200_000;
  }
}

function findTranscript(sid) {
  if (transcripts.has(sid)) return transcripts.get(sid);
  try {
    for (const dir of fs.readdirSync(PROJECTS_DIR)) {
      const f = path.join(PROJECTS_DIR, dir, `${sid}.jsonl`);
      if (fs.existsSync(f)) return (transcripts.set(sid, f), f);
    }
  } catch {
    /* no such folder */
  }
  return null;
}

function readContext(sid, file = findTranscript(sid)) {
  if (!file) return null;
  try {
    transcripts.set(sid, file);
    const size = fs.statSync(file).size,
      len = Math.min(size, 600_000);
    const buf = Buffer.alloc(len),
      fd = fs.openSync(file, "r");
    fs.readSync(fd, buf, 0, len, size - len);
    fs.closeSync(fd);
    const lines = buf.toString("utf8").split("\n");
    for (let i = lines.length - 1; i > 0; i--) {
      if (!lines[i].includes('"usage"')) continue;
      try {
        const d = JSON.parse(lines[i]),
          u = d.message?.usage;
        if (!u || d.isSidechain) continue; // sub-agents have their own context
        const tokens = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
        return Math.min(1, tokens / windowOf(d.message.model));
      } catch {
        /* truncated line */
      }
    }
  } catch {
    /* unreadable transcript */
  }
  return null;
}

/** Re-reads the context fill of the given sessions. Returns true when something changed (and was pushed to the window). */
export function refreshContext(sids) {
  let changed = false;
  for (const sid of sids) {
    const v = readContext(sid);
    if (v === null) continue;
    const was = ctx[sid] ?? 0;
    if (Math.abs(v - was) >= 0.005) changed = true;
    ctx[sid] = v;
    if (was < CTX_FULL && v >= CTX_FULL) {
      const who = registry().get(sid);
      if (who?.name)
        addFeed({
          ts: Date.now(),
          sessionId: sid,
          session: who.name,
          cwd: who.cwd,
          cat: "session",
          title: `Contexte rempli à ${Math.round(v * 100)} % : préfère ne pas prendre de nouvelle tâche tout de suite`,
          body: "",
        });
    }
  }
  for (const sid of Object.keys(ctx)) {
    if (registry().has(sid)) continue;
    delete ctx[sid];
    changed = true;
  }
  if (changed) push.context(ctx);
  return changed;
}
