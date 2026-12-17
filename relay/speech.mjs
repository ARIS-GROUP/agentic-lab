// Speech engines: Whisper (recognition) and Piper (synthesis), both local, and ElevenLabs (main synthesis)
// when a key is given in tools/voice.env. Nothing is played here: the sound is returned to the window.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import {
  ENV_FILE,
  PIPER_EXE,
  VOICE_DIR,
  VOICE_DIRS,
  WHISPER_DIR,
  WHISPER_EXE,
  WHISPER_MODEL,
  WHISPER_PORT,
} from "./config.mjs";
import { isGhostPhrase } from "./phrases.mjs";

const portOpen = (port) =>
  new Promise((resolve) => {
    const s = net.connect(port, "127.0.0.1");
    s.once("connect", () => (s.destroy(), resolve(true)));
    s.once("error", () => resolve(false));
  });

// ───────────────────────── Whisper ─────────────────────────
let whisper = null; // whisper-server process started by this relay
let whisperStarting = null;

export const whisperPresent = () => fs.existsSync(WHISPER_EXE) && fs.existsSync(WHISPER_MODEL);
export const whisperRunning = () => portOpen(WHISPER_PORT);
/** Stops the Whisper server, if this relay started it. */
export const stopWhisper = () => whisper?.kill();

/** Makes sure Whisper answers. Checked on every call: if it stopped in the meantime, it is started again. */
export async function ensureWhisper() {
  if (await portOpen(WHISPER_PORT)) return;
  whisperStarting ??= (async () => {
    if (!whisperPresent()) throw new Error(`Whisper introuvable dans ${VOICE_DIR}`);
    const p = spawn(
      WHISPER_EXE,
      ["-m", WHISPER_MODEL, "--host", "127.0.0.1", "--port", String(WHISPER_PORT), "-l", "fr"],
      {
        cwd: WHISPER_DIR,
        stdio: "ignore",
        windowsHide: true,
      },
    );
    whisper = p;
    p.once("exit", () => {
      if (whisper === p) whisper = null;
    });
    for (let i = 0; i < 80; i++) {
      await new Promise((r) => setTimeout(r, 500));
      if (await portOpen(WHISPER_PORT)) return;
      if (whisper !== p) break;
    }
    throw new Error("Whisper ne démarre pas");
  })().finally(() => (whisperStarting = null));
  return whisperStarting;
}

const inference = async (wav, format, language) => {
  const form = new FormData();
  form.append("file", new Blob([wav], { type: "audio/wav" }), "micro.wav");
  form.append("response_format", format);
  form.append("language", language);
  const r = await fetch(`http://127.0.0.1:${WHISPER_PORT}/inference`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(120_000),
  });
  return r.json();
};

/** Transcribes a WAV recording: { text, lang: "fr" | "en", ghost, ms, cold }. */
export async function transcribe(wav) {
  const t0 = Date.now();
  const cold = !(await portOpen(WHISPER_PORT));
  await ensureWhisper();
  let d = await inference(wav, "verbose_json", "auto");
  let lang = /^en/i.test(String(d.language ?? "")) ? "en" : /^fr/i.test(String(d.language ?? "")) ? "fr" : "";
  if (!lang) {
    // Neither French nor English recognized: listen again in French, the director's default language.
    d = await inference(wav, "json", "fr");
    lang = "fr";
  }
  let heard = String(d.text ?? "").trim();
  const ghost = isGhostPhrase(heard);
  if (ghost) heard = "";
  return { text: heard, lang, ghost, ms: Date.now() - t0, cold };
}

// ───────────────────────── Piper ─────────────────────────
export const piperPresent = () => fs.existsSync(PIPER_EXE);

/** French Piper voices found on the disk: { id, path }. */
export function piperVoices() {
  const seen = new Map();
  for (const dir of VOICE_DIRS) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      const m = /^(fr_FR-[\w-]+)\.onnx$/.exec(f);
      if (m && !seen.has(m[1]) && fs.existsSync(path.join(dir, `${f}.json`))) seen.set(m[1], path.join(dir, f));
    }
  }
  return [...seen].map(([id, p]) => ({ id, path: p }));
}

/** Synthesizes a text with Piper. Resolves to the WAV bytes. */
export function piperSpeak(text, voicePath) {
  return new Promise((resolve, reject) => {
    const out = path.join(os.tmpdir(), `agenticlab-tts-${Date.now()}-${Math.random().toString(36).slice(2)}.wav`);
    const p = spawn(PIPER_EXE, ["--model", voicePath, "--output_file", out], {
      cwd: path.dirname(PIPER_EXE),
      stdio: ["pipe", "ignore", "ignore"],
      windowsHide: true,
    });
    p.once("error", reject);
    p.once("exit", (code) => {
      try {
        if (code !== 0) throw new Error(`Piper a échoué (code ${code})`);
        const wav = fs.readFileSync(out);
        fs.unlink(out, () => {});
        resolve(wav);
      } catch (e) {
        reject(e);
      }
    });
    p.stdin.end(`${text.replace(/\s+/g, " ").trim()}\n`);
  });
}

// ───────────────────────── ElevenLabs ─────────────────────────
/** ElevenLabs key, read on every call from tools/voice.env (never returned to the window). */
export function elevenKey() {
  try {
    const m = /^\s*ELEVENLABS_API_KEY\s*=\s*(\S+)\s*$/m.exec(fs.readFileSync(ENV_FILE, "utf8"));
    return m && !m[1].startsWith("colle-") ? m[1] : null;
  } catch {
    return null;
  }
}

/** Calls the ElevenLabs API; throws with the reason given by the service when it refuses. */
export async function elevenFetch(url, init = {}) {
  const key = elevenKey();
  if (!key) throw new Error("Clé ElevenLabs absente (tools/voice.env)");
  const r = await fetch(`https://api.elevenlabs.io${url}`, {
    ...init,
    headers: { "xi-api-key": key, ...(init.headers || {}) },
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) {
    // The reason given by ElevenLabs (invalid key, missing permission…) is kept so it can be shown on screen.
    let why = "";
    try {
      const d = (await r.json()).detail;
      why = typeof d === "string" ? d : `${d?.status ?? ""} ${d?.message ?? ""}`.trim();
    } catch {
      /* no detail */
    }
    throw new Error(`ElevenLabs a répondu ${r.status}${why ? ` : ${why}` : ""}`);
  }
  return r;
}
