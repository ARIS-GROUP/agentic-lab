// Version of this copy (the VERSION file at the root) and the latest one published on GitHub.
// The app only tells the director that an update exists: updating stays a manual step.
import fs from "node:fs";
import path from "node:path";
import { CONFIG, ROOT } from "./config.mjs";

const REPO = String(CONFIG.updateRepo || "ARIS-GROUP/agentic-lab");
const LATEST_URL = `https://raw.githubusercontent.com/${REPO}/main/VERSION`;
const HOUR = 3_600_000;

/** "0.2.0" from the VERSION file, or "0.0.0" when it cannot be read. */
export function localVersion() {
  try {
    return fs.readFileSync(path.join(ROOT, "VERSION"), "utf8").trim() || "0.0.0";
  } catch {
    return "0.0.0";
  }
}

/** True when version `a` is newer than `b` ("0.10.0" > "0.9.3"). Anything after a "-" is ignored. */
export function isNewer(a, b) {
  const parts = (v) =>
    String(v)
      .split("-")[0]
      .split(".")
      .map((n) => Number.parseInt(n, 10) || 0);
  const x = parts(a),
    y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  }
  return false;
}

let latest = { at: 0, value: null };

/** { current, latest, update, repo }: the published version is asked to GitHub at most once an hour. */
export async function versionStatus() {
  const current = localVersion();
  if (Date.now() - latest.at > HOUR) {
    latest.at = Date.now();
    try {
      const r = await fetch(LATEST_URL, { signal: AbortSignal.timeout(6000), cache: "no-store" });
      const v = r.ok ? (await r.text()).trim() : "";
      if (/^\d+(\.\d+){0,3}(-[\w.]+)?$/.test(v)) latest.value = v;
      else if (!latest.value) latest.at = Date.now() - HOUR + 10 * 60_000; // not published yet: ask again soon
    } catch {
      latest.at = Date.now() - HOUR + 10 * 60_000; // offline: try again in ten minutes
    }
  }
  return {
    current,
    latest: latest.value,
    update: !!latest.value && isNewer(latest.value, current),
    repo: `https://github.com/${REPO}`,
  };
}
