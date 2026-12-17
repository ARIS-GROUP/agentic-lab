// HTTP routes of the relay, served under /__agenticlab/voice by the dev server. Local only.
import { isForeignOrigin } from "./origin.mjs";
import { relayLocked } from "./lock.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { offlineAgents, pseudos, setPseudo } from "./agents.mjs";
import { chat } from "./chat.mjs";
import { contentType, listeningStatus, localImage, servedFile } from "./listening.mjs";
import { remoteImage } from "./media.mjs";
import { readJournal, recordFeedback } from "./journal.mjs";
import { relaySend } from "./claude.mjs";
import { CFG_STUDIOS, CONFIG, DIRECTOR, FEED_DIR, MEM, TASKS_MD, VOICE_DIR, PORT } from "./config.mjs";
import { ctx } from "./context.mjs";
import { docIndexStats, searchDocs } from "./docs.mjs";
import { feed } from "./feed.mjs";
import { installedModels, warmChat } from "./llm.mjs";
import { memoryState, saveVoicePref, voicePref, writeMemory } from "./memory.mjs";
import { directMessage } from "./messages.mjs";
import {
  elevenFetch,
  elevenKey,
  piperPresent,
  piperSpeak,
  piperVoices,
  transcribe,
  whisperPresent,
  whisperRunning,
} from "./speech.mjs";
import { addTask, applyTaskAction, dispatchTasks, saveTasks, tasks } from "./tasks.mjs";
import { oneLine } from "./text.mjs";
import { machineDetails, searchKey } from "./tools.mjs";
import { versionStatus } from "./version.mjs";
import { keysState, setKey } from "./keys.mjs";
import { modelsState, pullModel, setGameMode, useModel } from "./models.mjs";

const readBody = (req, max = 20_000_000) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let n = 0;
    req.on("data", (c) => {
      n += c.length;
      if (n > max) return (reject(new Error("corps trop gros")), req.destroy());
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
const readJson = async (req, max) => JSON.parse((await readBody(req, max)).toString("utf8"));

const ANSWERED = Symbol("answered");
/** A handler returns the JSON body of a 200 response, or what send() gave back when it answered by itself. */
const send = (res, code, body) => {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
  return ANSWERED;
};

async function status() {
  const ollama = await installedModels();
  return {
    voiceDir: VOICE_DIR,
    whisper: { present: whisperPresent(), running: await whisperRunning() },
    piper: { present: piperPresent(), voices: piperVoices().map((v) => v.id) },
    ollama,
    elevenlabs: { key: !!elevenKey() },
    search: { key: !!searchKey(), provider: searchKey()?.provider ?? null },
    listening: listeningStatus(),
  };
}

async function elevenVoices() {
  const r = await elevenFetch("/v1/voices");
  const d = await r.json();
  return (d.voices || []).map((v) => ({
    id: v.voice_id,
    name: v.name,
    gender: v.labels?.gender ?? null,
    accent: v.labels?.accent ?? null,
    age: v.labels?.age ?? null,
    preview: v.preview_url ?? null,
  }));
}

async function voicePreference({ req }) {
  if (req.method === "POST") saveVoicePref(await readJson(req, 2000));
  return voicePref();
}

/** Aris's voice as a stream: the sound leaves for the window as ElevenLabs produces it. */
async function speakStream({ res, url }) {
  const text = String(url.searchParams.get("text") ?? "")
    .trim()
    .slice(0, 1500);
  if (!text) return send(res, 400, { error: "Texte vide" });
  const pref = voicePref();
  const chosen = String(url.searchParams.get("voice") || pref.voice || "");
  const cut = chosen.indexOf(":"),
    provider = chosen.slice(0, cut),
    id = chosen.slice(cut + 1);
  if (provider === "elevenlabs" && elevenKey()) {
    try {
      const r = await elevenFetch(`/v1/text-to-speech/${encodeURIComponent(id)}/stream?output_format=mp3_44100_128`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "audio/mpeg" },
        body: JSON.stringify(
          ((model) => ({ text: /_v[34]/.test(model) ? text : text.replace(/\[[a-z ]+\]\s*/gi, ""), model_id: model }))(
            url.searchParams.get("model") || pref.model || "eleven_flash_v2_5",
          ),
        ),
      });
      res.statusCode = 200;
      res.setHeader("Content-Type", "audio/mpeg");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Voice", "elevenlabs");
      for await (const chunk of r.body) res.write(chunk);
      res.end();
      return ANSWERED;
    } catch (e) {
      if (res.headersSent) return (res.end(), ANSWERED);
      // ElevenLabs is unavailable: fall back to the local voice.
    }
  }
  const v = piperVoices().find((x) => x.id === id) ?? piperVoices()[0];
  if (!v) return send(res, 500, { error: "Aucune voix disponible" });
  const wav = await piperSpeak(text, v.path);
  res.statusCode = 200;
  res.setHeader("Content-Type", "audio/wav");
  res.setHeader("X-Voice", "piper");
  res.end(wav);
  return ANSWERED;
}

/** Synthesis of a text with a given voice (voice tests in the window). */
async function speak({ req, res }) {
  const { text, voice, provider } = await readJson(req, 100_000);
  if (!text || String(text).length > 1500) return send(res, 400, { error: "Texte vide ou trop long" });
  const t0 = Date.now();
  let audio, type;
  if (provider === "elevenlabs") {
    const r = await elevenFetch(`/v1/text-to-speech/${encodeURIComponent(voice)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({ text, model_id: "eleven_multilingual_v2" }),
    });
    audio = Buffer.from(await r.arrayBuffer());
    type = "audio/mpeg";
  } else {
    const v = piperVoices().find((x) => x.id === voice);
    if (!v) return send(res, 400, { error: "Voix Piper inconnue" });
    audio = await piperSpeak(String(text), v.path);
    type = "audio/wav";
  }
  res.statusCode = 200;
  res.setHeader("Content-Type", type);
  res.setHeader("X-Synth-Ms", String(Date.now() - t0));
  res.end(audio);
  return ANSWERED;
}

function search({ url }) {
  const t0 = performance.now();
  const hits = searchDocs(url.searchParams.get("q") ?? "", 5);
  return {
    ms: Math.round((performance.now() - t0) * 10) / 10,
    index: docIndexStats(),
    hits: hits.map((h) => ({ ...h, text: h.text.slice(0, 200) })),
  };
}

/** An error raised in the window, kept in a local log for debugging. */
async function clientError({ req }) {
  const line = oneLine((await readBody(req, 8000)).toString("utf8"), 1500);
  const dir = path.join(os.tmpdir(), "agenticlab-dev");
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, "client-errors.log"), `${new Date().toISOString()} ${line}\n`);
  return {};
}

async function pseudo({ req }) {
  const { name, pseudo } = await readJson(req, 5000);
  setPseudo(String(name ?? ""), String(pseudo ?? ""));
  return { pseudos };
}

async function taskList({ req, res }) {
  if (req.method === "POST") {
    const b = await readJson(req, 50_000);
    if (b.action === "add") {
      if (!b.to || !oneLine(b.text, 10)) return send(res, 400, { error: "Agent ou demande manquant" });
      const t = addTask(b);
      saveTasks();
      dispatchTasks();
      return { task: t };
    }
    const t = tasks.find((x) => x.id === b.id);
    if (!t) return send(res, 404, { error: "Tâche inconnue" });
    applyTaskAction(t, b.action);
    saveTasks();
    dispatchTasks();
  }
  return { tasks, file: TASKS_MD };
}

async function memory({ req }) {
  if (req.method === "POST") writeMemory(await readJson(req, 100_000));
  return memoryState();
}

async function sendMessage({ req, res }) {
  const { to, message } = await readJson(req, 50_000);
  if (!to || !message || String(message).length > 4000)
    return send(res, 400, { error: "Destinataire ou message manquant" });
  const t0 = Date.now();
  return { ...(await relaySend(String(to), directMessage(message, MEM))), ms: Date.now() - t0 };
}

/** Route table, in matching order: [path, method (null = any), handler]. */
const ROUTES = [
  ["/status", null, status],
  ["/eleven-voices", null, elevenVoices],
  ["/transcribe", "POST", async ({ req }) => transcribe(await readBody(req))],
  ["/voice-pref", null, voicePreference],
  ["/speak", "GET", speakStream],
  ["/speak", "POST", speak],
  ["/chat", "POST", async ({ req }) => chat(await readJson(req, 200_000))],
  ["/feedback", "POST", async ({ req }) => ({ turn: recordFeedback(await readJson(req, 4000)) })],
  ["/journal", "GET", ({ url }) => ({ turns: readJournal(Number(url.searchParams.get("n")) || 50) })],
  [
    "/config",
    null,
    () => ({
      director: DIRECTOR,
      brand: { name: String(CONFIG.brand?.name || "AGENTIC LAB"), by: String(CONFIG.brand?.by ?? "") },
      studios: CFG_STUDIOS,
      placements: CONFIG.placements && typeof CONFIG.placements === "object" ? CONFIG.placements : {},
    }),
  ],
  ["/version", null, versionStatus],
  ["/machine", null, machineDetails],
  ["/keys", "GET", () => ({ keys: keysState() })],
  [
    "/keys",
    "POST",
    async ({ req }) => {
      const b = await readJson(req, 2000);
      return setKey(String(b.name ?? ""), String(b.value ?? ""));
    },
  ],
  ["/models", "GET", modelsState],
  ["/models/use", "POST", async ({ req }) => useModel(String((await readJson(req, 2000)).name ?? ""))],
  ["/models/game", "POST", async ({ req }) => setGameMode((await readJson(req, 2000)).on === true)],
  ["/models/pull", "POST", async ({ req }) => pullModel(String((await readJson(req, 2000)).name ?? ""))],
  ["/warm", null, () => (void warmChat(), { ok: true })],
  ["/search", null, search],
  ["/clienterror", "POST", clientError],
  ["/offline", null, () => ({ offline: offlineAgents() })],
  ["/feed", null, () => ({ feed, pseudos, context: ctx, dir: FEED_DIR })],
  ["/pseudo", "POST", pseudo],
  ["/tasks", null, taskList],
  ["/memory", null, memory],
  ["/send", "POST", sendMessage],
];

/** Connect middleware: answers every request under the mount point. */
export async function handleRequest(req, res) {
  if (isForeignOrigin(req.headers, PORT)) return send(res, 403, { error: "Origine refusée" });
  // Launch lock of the desktop app: nothing is served until a verification succeeds there.
  if (relayLocked()) return send(res, 423, { error: "Application verrouillée" });
  const url = new URL(req.url, "http://localhost");
  try {
    // Models and WebAssembly runtime of the listening engine: /model/<name> and /ort/<file>.
    // Images named in the activity feed, shown as thumbnails and in the viewer.
    if (url.pathname === "/image") {
      const img = localImage(url.searchParams.get("path"));
      if (!img) return send(res, 404, { error: "Inconnu" });
      res.statusCode = 200;
      res.setHeader("Content-Type", img.type);
      res.setHeader("Cache-Control", "max-age=60");
      return fs.createReadStream(img.file).pipe(res);
    }
    // Images found on the internet by Aris, served by their opaque id: no other address can be fetched.
    if (url.pathname === "/found-image") {
      const img = await remoteImage(url.searchParams.get("id"));
      if (!img) return send(res, 404, { error: "Indisponible" });
      res.statusCode = 200;
      res.setHeader("Content-Type", img.type);
      res.setHeader("Cache-Control", "max-age=600");
      return res.end(img.data);
    }
    const asset = /^\/(model|ort)\/(.+)$/.exec(url.pathname);
    if (asset) {
      const file = servedFile(asset[1], asset[2]);
      if (!file) return send(res, 404, { error: "Inconnu" });
      res.statusCode = 200;
      res.setHeader("Content-Type", contentType(file));
      res.setHeader("Cache-Control", "max-age=3600");
      return fs.createReadStream(file).pipe(res);
    }
    const route = ROUTES.find(([p, method]) => p === url.pathname && (!method || method === req.method));
    if (!route) return send(res, 404, { error: "Inconnu" });
    const body = await route[2]({ req, res, url });
    if (body !== ANSWERED) send(res, 200, body);
  } catch (e) {
    send(res, 500, { error: e instanceof Error ? e.message : String(e) });
  }
}
