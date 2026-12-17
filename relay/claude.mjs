// Delivery of a message to an existing Claude Code session.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { CLAUDE_EXE, RELAY_DIR } from "./config.mjs";
import { parseRelayResult, relayPrompt } from "./messages.mjs";

/**
 * Forwards a message to an existing Claude session. There is no documented direct access:
 * a short headless Claude session is started, allowed only two tools (list the agents, send a message).
 * Resolves to { sent, name, detail }.
 */
export function relaySend(to, message) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(RELAY_DIR, { recursive: true });
    const p = spawn(
      CLAUDE_EXE,
      ["-p", "--model", "haiku", "--allowedTools", "ListAgents,SendMessage", "--output-format", "json"],
      {
        cwd: RELAY_DIR,
        stdio: ["pipe", "pipe", "ignore"],
        windowsHide: true,
      },
    );
    let out = "";
    const timer = setTimeout(() => p.kill(), 90_000);
    p.stdout.on("data", (c) => (out += c));
    p.once("error", reject);
    p.once("exit", () => {
      clearTimeout(timer);
      try {
        resolve(parseRelayResult(out));
      } catch {
        reject(new Error("Le relais Claude n'a pas répondu"));
      }
    });
    p.stdin.end(relayPrompt(to, message));
  });
}
