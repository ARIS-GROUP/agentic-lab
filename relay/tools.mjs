// Personal-assistant tools that need the machine or a key: machine state, web search.
// (The weather, which needs neither, is in weather.mjs.)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import { ENV_FILE } from "./config.mjs";

/** State of the machine: memory, and the graphics card when nvidia-smi answers. */
export function machineState(en) {
  const total = os.totalmem(),
    used = total - os.freemem(),
    go = (b) => (b / 2 ** 30).toFixed(1).replace(".", en ? "." : ",");
  let gpu = "";
  try {
    const out = execFileSync(
      "nvidia-smi",
      ["--query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu", "--format=csv,noheader,nounits"],
      { timeout: 4000, windowsHide: true },
    )
      .toString()
      .trim()
      .split(",")
      .map((x) => Number(x));
    gpu = en
      ? ` The graphics card is at ${out[0]}%, ${(out[1] / 1024).toFixed(1)} of ${(out[2] / 1024).toFixed(0)} GB, ${out[3]} degrees.`
      : ` La carte graphique est à ${out[0]} %, ${(out[1] / 1024).toFixed(1).replace(".", ",")} Go sur ${(out[2] / 1024).toFixed(0)}, ${Math.round(out[3])} degrés.`;
  } catch {
    /* no NVIDIA card, or the tool is missing */
  }
  return en
    ? `Memory: ${go(used)} of ${go(total)} GB used, ${os.cpus().length} processor threads.${gpu}`
    : `Mémoire vive : ${go(used)} Go utilisés sur ${go(total)}, ${os.cpus().length} fils de processeur.${gpu}`;
}

let machineCache = { at: 0, value: null };

/**
 * Detailed machine readings for the home widget: graphics card (nvidia-smi), drives, uptime, processor.
 * { cpu: { name, threads }, gpu: { name, util, memUsed, memTotal, temp, power } | null, disks: [{ name, used, total }],
 *   uptime }. Cached for 1.5 s: the window asks every 2 s.
 */
export function machineDetails() {
  if (Date.now() - machineCache.at < 1500 && machineCache.value) return machineCache.value;
  let gpu = null;
  try {
    const out = execFileSync(
      "nvidia-smi",
      [
        "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw",
        "--format=csv,noheader,nounits",
      ],
      { timeout: 3000, windowsHide: true },
    )
      .toString()
      .trim()
      .split("\n")[0]
      .split(",")
      .map((x) => x.trim());
    gpu = {
      name: out[0],
      util: Number(out[1]) || 0,
      memUsed: (Number(out[2]) || 0) * 2 ** 20,
      memTotal: (Number(out[3]) || 0) * 2 ** 20,
      temp: Number(out[4]) || 0,
      power: Number(out[5]) || 0,
    };
  } catch {
    /* no NVIDIA card, or the tool is missing */
  }
  const disks = [];
  const roots = process.platform === "win32" ? "CDEFGHIJ".split("").map((l) => `${l}:\\`) : ["/"];
  for (const root of roots) {
    try {
      const st = fs.statfsSync(root);
      const total = st.blocks * st.bsize;
      if (total > 0) disks.push({ name: root.replace(/\\$/, ""), used: total - st.bfree * st.bsize, total });
    } catch {
      /* no such drive */
    }
  }
  const cpus = os.cpus();
  machineCache = {
    at: Date.now(),
    value: {
      cpu: { name: cpus[0]?.model?.trim() ?? "", threads: cpus.length },
      memTotal: os.totalmem(),
      gpu,
      disks,
      uptime: os.uptime(),
    },
  };
  return machineCache.value;
}

/** Web search key (Tavily first, otherwise Brave), read on every call from tools/voice.env: { provider, key } or null. */
export function searchKey() {
  try {
    const env = fs.readFileSync(ENV_FILE, "utf8");
    for (const [provider, name] of [
      ["tavily", "TAVILY_API_KEY"],
      ["brave", "BRAVE_API_KEY"],
    ]) {
      const m = new RegExp(`^\\s*(?:ARIS_)?${name}\\s*=\\s*(\\S+)\\s*$`, "m").exec(env);
      if (m && !m[1].startsWith("colle-")) return { provider, key: m[1] };
    }
  } catch {
    /* no such file */
  }
  return null;
}

/** Web search: only the query is sent to the provider. Resolves to [{ title, url, text }], or null without a key. */
export async function webSearch(query, news) {
  const k = searchKey();
  if (!k) return null;
  if (k.provider === "tavily") {
    const r = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${k.key}` },
      body: JSON.stringify({
        query,
        max_results: 5,
        search_depth: "basic",
        include_answer: false,
        ...(news && { topic: "news", days: 7 }),
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) throw new Error(`Tavily a répondu ${r.status}`);
    return ((await r.json()).results ?? []).map((x) => ({
      title: String(x.title ?? ""),
      url: String(x.url ?? ""),
      text: String(x.content ?? "").slice(0, 900),
    }));
  }
  const u = new URL("https://api.search.brave.com/res/v1/web/search");
  u.search = new URLSearchParams({ q: query, count: "5", ...(news && { freshness: "pw" }) }).toString();
  const r = await fetch(u, {
    headers: { Accept: "application/json", "X-Subscription-Token": k.key },
    signal: AbortSignal.timeout(12_000),
  });
  if (!r.ok) throw new Error(`Brave a répondu ${r.status}`);
  return ((await r.json()).web?.results ?? []).map((x) => ({
    title: String(x.title ?? ""),
    url: String(x.url ?? ""),
    text: String(x.description ?? "")
      .replace(/<[^>]+>/g, "")
      .slice(0, 900),
  }));
}
