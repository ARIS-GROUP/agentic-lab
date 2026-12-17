// The language model Aris uses: chosen in the settings, switched at once, installed from the settings too.
// Every call to the model reads activeModel(), so a change applies to the very next sentence.
import { CHAT_MODEL, OLLAMA } from "./config.mjs";
import { arisSettings, saveArisSettings } from "./memory.mjs";
import { CATALOG } from "./model-catalog.mjs";
import { machineDetails } from "./tools.mjs";

/** The model Aris talks with: the one chosen in the settings, otherwise the default one. */
export const activeModel = () => {
  const m = arisSettings().model;
  return typeof m === "string" && m ? m : CHAT_MODEL;
};

/**
 * Game mode: the model runs on the processor and main memory only, leaving the graphics card to games.
 * Returns the Ollama options to merge into every request.
 */
export const cpuOnly = () => arisSettings().cpuOnly === true;
export const gpuOptions = () => (cpuOnly() ? { num_gpu: 0 } : {});

/** Switches game mode on or off; the next request reloads the model where it now belongs. */
export async function setGameMode(on) {
  saveArisSettings({ cpuOnly: !!on });
  return modelsState();
}

/** Downloads in progress: tag → { done, total, status, error }. */
const pulls = new Map();

/** Installed models, the catalogue with what fits this machine, the active model and the downloads. */
export async function modelsState() {
  let installed = null;
  try {
    const r = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(2000) });
    installed = ((await r.json()).models ?? []).map((m) => ({
      name: m.name,
      size: m.size,
      params: m.details?.parameter_size ?? "",
    }));
  } catch {
    /* Ollama is stopped */
  }
  const vram = machineDetails().gpu?.memTotal ?? 0;
  return {
    active: activeModel(),
    cpuOnly: cpuOnly(),
    ollama: installed !== null,
    installed: installed ?? [],
    vramGB: vram ? Math.round((vram / 2 ** 30) * 10) / 10 : null,
    catalog: CATALOG,
    pulls: Object.fromEntries(pulls),
  };
}

const TAG = /^[a-z0-9][\w.-]*(:[\w.-]+)?$/i;

/** Makes `name` Aris's model (it must be installed). Returns the new state, or an error. */
export async function useModel(name) {
  const state = await modelsState();
  if (!TAG.test(String(name)) || !state.installed.some((m) => m.name === name))
    return { error: "Ce modèle n'est pas installé." };
  saveArisSettings({ model: name });
  return modelsState();
}

/** Starts downloading a model of the catalogue through Ollama; progress is read with modelsState(). */
export function pullModel(name) {
  if (!CATALOG.some((m) => m.tag === name)) return { error: "Modèle inconnu du catalogue." };
  if (pulls.get(name)?.status === "pulling") return { ok: true };
  pulls.set(name, { status: "pulling", done: 0, total: 0 });
  void (async () => {
    try {
      const r = await fetch(`${OLLAMA}/api/pull`, {
        method: "POST",
        body: JSON.stringify({ model: name, stream: true }),
      });
      if (!r.ok || !r.body) throw new Error(`Ollama a répondu ${r.status}`);
      let buf = "";
      for await (const chunk of r.body) {
        buf += Buffer.from(chunk).toString("utf8");
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const d = JSON.parse(line);
          if (d.error) throw new Error(d.error);
          const p = pulls.get(name);
          if (d.total) Object.assign(p, { done: d.completed ?? 0, total: d.total });
          if (d.status === "success") p.status = "done";
        }
      }
      const p = pulls.get(name);
      if (p.status !== "done") p.status = "done";
    } catch (e) {
      pulls.set(name, { status: "error", done: 0, total: 0, error: e instanceof Error ? e.message : String(e) });
    }
  })();
  return { ok: true };
}
