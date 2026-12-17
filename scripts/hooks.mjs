#!/usr/bin/env node
// Installs, removes or reports the Claude Code hooks that feed AgenticLab.
//
//   node scripts/hooks.mjs install     add the hooks to ~/.claude/settings.json (a backup is written first)
//   node scripts/hooks.mjs uninstall   remove them, leaving every other setting untouched
//   node scripts/hooks.mjs status      say whether they are installed
//
// The hooks only POST the event payload to the local relay (http://localhost:<port>/__agenticlab/hook).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HOOK_PATH = "/__agenticlab/hook";
const TOOL_MATCHER = "Bash|PowerShell|Edit|Write|NotebookEdit|Agent|SendMessage|mcp__ccd_session_mgmt__send_message";

/** Shell command run by Claude Code for one event. `quiet` discards the reply; SessionStart needs it. */
export function hookCommand(port, quiet = true) {
  const url = `http://localhost:${port}${HOOK_PATH}`;
  const post = `curl -s -m 2 -X POST -H "Content-Type: application/json" --data-binary @- ${url}`;
  return quiet ? `${post} >/dev/null 2>&1 || true` : `${post} 2>/dev/null || true`;
}

/** The hook entries AgenticLab needs, keyed by Claude Code event name. */
export function wantedHooks(port) {
  const fire = { type: "command", command: hookCommand(port), async: true };
  return {
    PreToolUse: { matcher: TOOL_MATCHER, hooks: [fire] },
    Stop: { hooks: [fire] },
    UserPromptSubmit: { hooks: [fire] },
    // Synchronous: its reply carries the briefing injected into the new session.
    SessionStart: { hooks: [{ type: "command", command: hookCommand(port, false) }] },
    PostCompact: { hooks: [fire] },
  };
}

const isOurs = (entry) =>
  (entry?.hooks ?? []).some((h) => typeof h.command === "string" && h.command.includes(HOOK_PATH));

/** Returns a copy of `settings` without any AgenticLab hook. Other hooks and settings are kept as they are. */
export function removeHooks(settings) {
  const next = structuredClone(settings ?? {});
  for (const [event, entries] of Object.entries(next.hooks ?? {})) {
    const kept = (Array.isArray(entries) ? entries : []).filter((e) => !isOurs(e));
    if (kept.length) next.hooks[event] = kept;
    else delete next.hooks[event];
  }
  if (next.hooks && !Object.keys(next.hooks).length) delete next.hooks;
  return next;
}

/** Returns a copy of `settings` with the AgenticLab hooks present exactly once (safe to run repeatedly). */
export function addHooks(settings, port) {
  const next = removeHooks(settings);
  next.hooks ??= {};
  for (const [event, entry] of Object.entries(wantedHooks(port))) (next.hooks[event] ??= []).push(entry);
  return next;
}

export function hasHooks(settings) {
  return Object.values(settings?.hooks ?? {}).some((entries) => (Array.isArray(entries) ? entries : []).some(isOurs));
}

function main() {
  const action = process.argv[2];
  const port = Number(process.env.AGENTICLAB_PORT || 1440);
  const dir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude");
  const file = path.join(dir, "settings.json");
  let settings = {};
  if (fs.existsSync(file)) {
    try {
      settings = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (err) {
      console.error(`Cannot parse ${file}: ${err.message}\nNothing was changed.`);
      process.exit(1);
    }
  }
  if (action === "status") {
    console.log(
      hasHooks(settings) ? `AgenticLab hooks are installed in ${file}` : `AgenticLab hooks are not installed (${file})`,
    );
    return;
  }
  if (action !== "install" && action !== "uninstall") {
    console.error("Usage: node scripts/hooks.mjs install | uninstall | status");
    process.exit(1);
  }
  const next = action === "install" ? addHooks(settings, port) : removeHooks(settings);
  fs.mkdirSync(dir, { recursive: true });
  if (fs.existsSync(file)) {
    const backup = `${file}.before-agenticlab.bak`;
    fs.copyFileSync(file, backup);
    console.log(`Backup written: ${backup}`);
  }
  fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
  console.log(
    action === "install"
      ? `Hooks installed (relay port ${port}). Sessions opened from now on report to AgenticLab.`
      : "Hooks removed.",
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
