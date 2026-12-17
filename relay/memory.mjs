// Aris's own files in the shared memory: the director's rules, what he asked to remember,
// the chosen voice and a few settings.
import fs from "node:fs";
import path from "node:path";
import { DOCS_INDEX, MEMORY_FILE, RULES_FILE, SETTINGS_FILE, VOICE_PREF } from "./config.mjs";
import { parseRememberCommand } from "./phrases.mjs";

/** Start of a text file, or "" when it cannot be read. */
export const readText = (file, max = 4000) => {
  try {
    return fs.readFileSync(file, "utf8").slice(0, max).trim();
  } catch {
    return "";
  }
};

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return {};
  }
};

/** Aris's voice: { voice: "elevenlabs:<id>" | "piper:<id>", model }. */
export const voicePref = () => readJson(VOICE_PREF);
export function saveVoicePref({ voice, model, name }) {
  const next = {
    ...voicePref(),
    ...(voice ? { voice: String(voice) } : {}),
    ...(name ? { name: String(name) } : {}),
    ...(model ? { model: String(model) } : {}),
  };
  fs.mkdirSync(path.dirname(VOICE_PREF), { recursive: true });
  fs.writeFileSync(VOICE_PREF, JSON.stringify(next, null, 2));
}

/** Aris's settings (for instance the default city for the weather). */
export const arisSettings = () => readJson(SETTINGS_FILE);
export const saveArisSettings = (patch) => {
  fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true });
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify({ ...arisSettings(), ...patch }, null, 2));
};

/** Records a "remember this" / "new rule" command in its file. Returns { kind, text }, or null for any other sentence. */
export function rememberCommand(said) {
  const cmd = parseRememberCommand(said);
  if (!cmd) return null;
  const { kind, text } = cmd;
  const file = kind === "rule" ? RULES_FILE : MEMORY_FILE;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(
    file,
    `- ${text}${/[.!?]$/.test(text) ? "" : "."} [noté le ${new Date().toLocaleDateString("fr-FR")}]\n`,
  );
  return { kind, text };
}

/** Rules and memory as given to the model. */
export const rulesForAris = () => readText(RULES_FILE);
export const memoryForAris = () => readText(MEMORY_FILE);

/** Rules and memory as edited in the window. */
export function memoryState() {
  return {
    dir: path.dirname(RULES_FILE),
    rules: readText(RULES_FILE, 20_000),
    memory: readText(MEMORY_FILE, 20_000),
    docsIndex: !!readText(DOCS_INDEX, 50),
  };
}
export function writeMemory({ rules, memory }) {
  fs.mkdirSync(path.dirname(RULES_FILE), { recursive: true });
  if (typeof rules === "string") fs.writeFileSync(RULES_FILE, rules.replace(/\r\n/g, "\n"));
  if (typeof memory === "string") fs.writeFileSync(MEMORY_FILE, memory.replace(/\r\n/g, "\n"));
}
