// Files the listening engine of the window needs: its ONNX models and its WebAssembly runtime.
// The relay only serves them; detection itself runs in the page.
import fs from "node:fs";
import path from "node:path";
import { LISTEN_MODELS_DIR, ORT_DIST } from "./config.mjs";

/** Wake-word models, in order of preference: the trained one first, then openWakeWord's stock model. */
const WAKE_MODELS = ["hey_aris.onnx", "hey_jarvis_v0.1.onnx"];
const MODELS = new Set([
  "vad/silero_vad.onnx",
  "wakeword/melspectrogram.onnx",
  "wakeword/embedding_model.onnx",
  ...WAKE_MODELS.map((m) => `wakeword/${m}`),
]);
const RUNTIME = /^ort-wasm-simd-threaded(\.jsep|\.asyncify|\.jspi)?\.(wasm|mjs)$/;

const has = (name) => fs.existsSync(path.join(LISTEN_MODELS_DIR, name));

/** What is installed: { vad, wakeword } where wakeword is the model file to use, or null. */
export function listeningStatus() {
  const pipeline = has("wakeword/melspectrogram.onnx") && has("wakeword/embedding_model.onnx");
  return {
    vad: has("vad/silero_vad.onnx"),
    wakeword: (pipeline && WAKE_MODELS.find((m) => has(`wakeword/${m}`))) || null,
  };
}

/** Absolute path of a served file, or null when the name is not on the allow-list (no path traversal). */
export function servedFile(kind, name) {
  if (kind === "model") return MODELS.has(name) && has(name) ? path.join(LISTEN_MODELS_DIR, name) : null;
  if (kind === "ort")
    return RUNTIME.test(name) && fs.existsSync(path.join(ORT_DIST, name)) ? path.join(ORT_DIST, name) : null;
  return null;
}

export const contentType = (file) =>
  file.endsWith(".wasm") ? "application/wasm" : file.endsWith(".mjs") ? "text/javascript" : "application/octet-stream";

const IMAGE_TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
};
/** Largest image the relay serves to the window. */
const MAX_IMAGE_BYTES = 60 * 1024 * 1024;

/**
 * A local image named in the activity feed: absolute path, image extension, existing regular file.
 * Returns { file, type } or null. Nothing but image files can be read this way.
 */
export function localImage(raw) {
  const file = path.resolve(String(raw ?? ""));
  if (!raw || !path.isAbsolute(String(raw))) return null;
  const type = IMAGE_TYPES[path.extname(file).toLowerCase()];
  if (!type) return null;
  try {
    const st = fs.statSync(file);
    return st.isFile() && st.size <= MAX_IMAGE_BYTES ? { file, type } : null;
  } catch {
    return null;
  }
}
