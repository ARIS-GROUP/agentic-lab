// Live Claude Code sessions and the pseudos of the agents.
import fs from "node:fs";
import path from "node:path";
import { CFG_STUDIOS, DOCS_INDEX, PSEUDOS_FILE, SESSIONS_DIR } from "./config.mjs";
import { push } from "./events.mjs";
import { readText } from "./memory.mjs";
import { derivePseudo } from "./names.mjs";
import { oneLine } from "./text.mjs";

/** True for a working folder used by the relay's own short sessions: they are not agents. */
export const isRelayCwd = (cwd) => /agenticlab-relay/i.test(cwd);

let regCache = { at: 0, map: new Map() };
/** Running Claude Code sessions: id → { name, cwd } (read-only access to the local registry). */
export function registry() {
  if (Date.now() - regCache.at < 4000) return regCache.map;
  const map = new Map();
  try {
    for (const f of fs.readdirSync(SESSIONS_DIR)) {
      if (!f.endsWith(".json")) continue;
      try {
        const d = JSON.parse(fs.readFileSync(path.join(SESSIONS_DIR, f), "utf8"));
        if (!d.sessionId) continue;
        try {
          process.kill(d.pid, 0); // signal 0: only tests whether the process still exists
        } catch {
          continue; // closed session: its file is still lying in the registry
        }
        map.set(d.sessionId, { name: d.agent || d.name || "", cwd: d.cwd || "" });
      } catch {
        /* file being written */
      }
    }
  } catch {
    /* no registry */
  }
  regCache = { at: Date.now(), map };
  return map;
}

/** Readable default pseudo of a session, with the configured studio prefixes dropped. */
export const defaultPseudo = (name) => derivePseudo(name, CFG_STUDIOS);

/** Pseudos chosen by the agents or the director: session name → pseudo. */
export const pseudos = (() => {
  try {
    return JSON.parse(fs.readFileSync(PSEUDOS_FILE, "utf8"));
  } catch {
    return {}; // no pseudo chosen yet
  }
})();
export const pseudoOf = (name) => pseudos[name] || defaultPseudo(name);
/** Sets the pseudo of a session; an empty pseudo goes back to the default one. */
export function setPseudo(name, pseudo) {
  if (!name) return;
  const p = oneLine(pseudo, 40)
    .replace(/^[@[]+|\]+$/g, "")
    .trim();
  if (p) pseudos[name] = p;
  else delete pseudos[name];
  fs.mkdirSync(path.dirname(PSEUDOS_FILE), { recursive: true });
  fs.writeFileSync(PSEUDOS_FILE, JSON.stringify(pseudos, null, 2));
  push.pseudos(pseudos);
}

/** The document index as Aris must read it: pseudos instead of session names, and no ambiguous wording. */
export function docsIndexForAris() {
  let text = readText(DOCS_INDEX, 6000);
  if (!text) return "";
  const names = new Set(Object.keys(pseudos));
  try {
    for (const f of fs.readdirSync(SESSIONS_DIR)) {
      if (!f.endsWith(".json")) continue;
      try {
        const d = JSON.parse(fs.readFileSync(path.join(SESSIONS_DIR, f), "utf8"));
        if (d.agent || d.name) names.add(d.agent || d.name);
      } catch {
        /* ignored */
      }
    }
  } catch {
    /* no registry */
  }
  // Longest names first, so that "game-flowmaster1-back" is not cut into "game-flowmaster".
  for (const n of [...names].sort((a, b) => b.length - a.length)) {
    const short = n
      .split("::")[0]
      .replace(/^[^\p{L}\p{N}]+/u, "")
      .trim();
    if (short.length < 4 || /\s/.test(short)) continue;
    text = text.split(short).join(pseudoOf(n));
  }
  return text.replace(/à désigner/g, "aucun agent référent pour l'instant");
}

/** Sessions known to the registry whose process is gone: disconnected agents, most recent first. */
export function offlineAgents() {
  const live = new Set([...registry().values()].map((x) => x.name));
  const seen = new Map();
  try {
    for (const f of fs.readdirSync(SESSIONS_DIR)) {
      if (!f.endsWith(".json")) continue;
      try {
        const file = path.join(SESSIONS_DIR, f),
          d = JSON.parse(fs.readFileSync(file, "utf8"));
        const name = d.agent || d.name;
        if (!name || live.has(name) || isRelayCwd(d.cwd || "")) continue;
        const at = fs.statSync(file).mtimeMs;
        if (!seen.has(name) || seen.get(name).at < at) seen.set(name, { at, cwd: d.cwd || null });
      } catch {
        /* ignored */
      }
    }
  } catch {
    /* no registry */
  }
  return [...seen]
    .sort((x, y) => y[1].at - x[1].at)
    .slice(0, 40)
    .map(([name, { cwd }]) => ({ name, pseudo: pseudoOf(name), cwd }));
}
