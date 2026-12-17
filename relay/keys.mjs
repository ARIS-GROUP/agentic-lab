// API keys of the optional online services, kept in tools/voice.env (never in the repository).
// The window may set or remove a key, and learn whether one is set; a key's value is never sent back.
import fs from "node:fs";
import { ENV_FILE } from "./config.mjs";

/** The keys the app knows: name in voice.env, service, what it is for. */
export const KEYS = [
  { name: "ELEVENLABS_API_KEY", service: "ElevenLabs", use: "voix expressive d'Aris" },
  { name: "TAVILY_API_KEY", service: "Tavily", use: "recherche internet, images, YouTube" },
  { name: "BRAVE_API_KEY", service: "Brave Search", use: "recherche internet de secours" },
];

const read = () => {
  try {
    return fs.readFileSync(ENV_FILE, "utf8");
  } catch {
    return "";
  }
};

// [ \t]* rather than \s*: an empty "KEY=" line must not reach into the next line.
const lineOf = (name) => new RegExp(`^[ \\t]*(?:ARIS_)?${name}[ \\t]*=[ \\t]*(\\S*)[ \\t]*$`, "m");

/** [{ name, service, use, set }]: whether each key is set, never its value. */
export function keysState() {
  const env = read();
  return KEYS.map((k) => {
    const m = lineOf(k.name).exec(env);
    return { ...k, set: !!m && !!m[1] && !m[1].startsWith("colle-") };
  });
}

/** Sets a key (or removes it with an empty value). Only the known keys; one line, no spaces. */
export function setKey(name, value) {
  if (!KEYS.some((k) => k.name === name)) return { error: "Clé inconnue" };
  const v = String(value ?? "").trim();
  if (v && !/^[\w.:-]{8,200}$/.test(v)) return { error: "Clé invalide : une seule ligne, sans espace" };
  let env = read();
  const re = lineOf(name);
  if (re.test(env)) env = v ? env.replace(re, `${name}=${v}`) : env.replace(re, "").replace(/\n{3,}/g, "\n\n");
  else if (v) env = `${env.replace(/\s*$/, "")}${env.trim() ? "\n" : ""}${name}=${v}\n`;
  fs.writeFileSync(ENV_FILE, env);
  return { keys: keysState() };
}
