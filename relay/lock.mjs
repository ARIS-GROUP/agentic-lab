// The launch lock of the desktop app (Settings > Sécurité) also closes the relay: while the app is locked,
// a browser opened on the dev server gets nothing (agents, feed, memory, tasks, keys, messages).
// The app writes "unlocked.pid" in its config folder once a verification succeeds, and deletes it at start.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT } from "./config.mjs";

const appId = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, "src-tauri", "tauri.conf.json"), "utf8")).identifier;
  } catch {
    return "io.github.aris-group.agenticlab";
  }
})();
const DIR =
  process.platform === "win32"
    ? path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), appId)
    : process.platform === "darwin"
      ? path.join(os.homedir(), "Library", "Application Support", appId)
      : path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), appId);

let cache = { at: 0, locked: false };

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** True while the app's launch lock is on and no verification succeeded in the running app. */
export function relayLocked() {
  if (Date.now() - cache.at < 1000) return cache.locked;
  let locked = false;
  const prefs = path.join(DIR, "security.json");
  if (fs.existsSync(prefs)) {
    let lock = true; // unreadable settings keep the lock on
    try {
      const p = JSON.parse(fs.readFileSync(prefs, "utf8"));
      lock = p.lock === true || p.hello === true;
    } catch {
      /* stays locked */
    }
    if (lock) {
      let pid = 0;
      try {
        pid = Number(fs.readFileSync(path.join(DIR, "unlocked.pid"), "utf8").trim());
      } catch {
        /* no unlock in this run */
      }
      locked = !(pid > 0 && alive(pid));
    }
  }
  cache = { at: Date.now(), locked };
  return locked;
}
