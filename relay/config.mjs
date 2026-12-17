// Local configuration and every path the relay uses.
// Read once at start-up: agenticlab.config.json at the repository root (git-ignored, every key optional),
// overridden by a few AGENTICLAB_* environment variables.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Repository root (this file lives in <root>/relay). */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const expandHome = (p) => String(p).replace(/^~(?=$|[\\/])/, os.homedir());
/** Resolves a configured path: "~" is the home folder, a relative path starts at the repository root. */
export const fromRoot = (p) => (path.isAbsolute(expandHome(p)) ? expandHome(p) : path.join(ROOT, expandHome(p)));

export const CONFIG = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, "agenticlab.config.json"), "utf8"));
  } catch {
    return {};
  }
})();
export const DIRECTOR = String(CONFIG.director || "Director");
/** Extra query-expansion pairs for the document search, e.g. { "character": ["metahuman"] }. */
export const SEARCH_SYNONYMS =
  CONFIG.searchSynonyms && typeof CONFIG.searchSynonyms === "object" ? CONFIG.searchSynonyms : {};
/** Studios as configured: used to recognize a studio named in a sentence and to scope the session briefing. */
export const CFG_STUDIOS = Array.isArray(CONFIG.studios) ? CONFIG.studios.filter((x) => x && x.id && x.label) : [];

// Speech engines (whisper.cpp server, Piper) live in one folder: bin/whisper, bin/piper, models/whisper, models/piper.
export const VOICE_DIR = fromRoot(process.env.AGENTICLAB_VOICE_DIR || CONFIG.voiceDir || "tools/voice-bin");
export const WHISPER_DIR = path.join(VOICE_DIR, "bin/whisper");
export const WHISPER_EXE = path.join(WHISPER_DIR, "whisper-server.exe");
export const WHISPER_MODEL = path.join(VOICE_DIR, "models/whisper/ggml-large-v3-turbo-q5_0.bin");
export const WHISPER_PORT = 8917;
export const PIPER_EXE = path.join(VOICE_DIR, "bin/piper/piper.exe");
/** Models of the listening engine that runs in the window: voice activity and wake word. */
export const LISTEN_MODELS_DIR = path.join(VOICE_DIR, "models");
/** WebAssembly runtime of the listening engine, served from the installed package. */
export const ORT_DIST = path.join(ROOT, "node_modules/onnxruntime-web/dist");
export const VOICE_DIRS = [
  path.join(VOICE_DIR, "models/piper"),
  ...(Array.isArray(CONFIG.extraVoiceDirs) ? CONFIG.extraVoiceDirs.map(fromRoot) : []),
];
/** API keys (ElevenLabs, web search). Read on every call, never sent to the window. */
export const ENV_FILE = path.join(ROOT, "tools", "voice.env");

// Local language model (Ollama).
/** Dev-server and relay port. */
export const PORT = Number(process.env.AGENTICLAB_PORT) || 1440;
export const OLLAMA = "http://127.0.0.1:11434";
export const CHAT_MODEL = process.env.AGENTICLAB_CHAT_MODEL || "gemma4:e4b"; // measured: honest when it does not know (qwen3.5:4b makes things up), 5 GB on the graphics card
/** The model stays loaded this long after the last sentence, then frees the graphics card. */
export const KEEP = process.env.AGENTICLAB_CHAT_KEEP || "2m";

// Claude Code.
export const CLAUDE_EXE = process.env.AGENTICLAB_CLAUDE || path.join(os.homedir(), ".local/bin/claude.exe");
export const RELAY_DIR = path.join(os.tmpdir(), "agenticlab-relay"); // sessions started from here are hidden in the city
export const SESSIONS_DIR = path.join(os.homedir(), ".claude/sessions");
export const PROJECTS_DIR = path.join(os.homedir(), ".claude/projects");
export const CLAUDE_SETTINGS = path.join(os.homedir(), ".claude/settings.json");

// Shared memory of the agents, kept outside Claude's own settings.
export const MEM = fromRoot(process.env.AGENTICLAB_MEM || CONFIG.memoryDir || "~/.agenticlab/memory").replace(
  /\\/g,
  "/",
);
export const RULES_FILE = path.join(MEM, "aris/regles.md");
export const MEMORY_FILE = path.join(MEM, "aris/memoire.md");
export const VOICE_PREF = path.join(MEM, "aris/voix.json"); // Aris's voice: { voice: "elevenlabs:<id>" | "piper:<id>", model }
export const SETTINGS_FILE = path.join(MEM, "aris/reglages.json");
export const CONVERSATIONS_DIR = path.join(MEM, "aris/conversations");
export const DOCS_INDEX = path.join(MEM, "docs/_index.md");
export const TASKS_JSON = path.join(MEM, "taches/taches.json");
export const TASKS_MD = path.join(MEM, "taches/taches.md");
export const LEARN_DIR = path.join(MEM, "appris");
export const PSEUDOS_FILE = path.join(MEM, "agents/pseudos.json");
export const FEED_DIR = path.join(MEM, "activite");
export const HANDOFF_DIR = path.join(MEM, "reprises");

/** Context fill from which an agent reports it and is not handed a new task right away. */
export const CTX_FULL = 0.8;

/** Today's date as YYYY-MM-DD (local time). */
export const today = () => new Date().toLocaleDateString("fr-CA");
