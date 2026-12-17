// Local search in the documentation.
// Aris searches the .md files of each project himself: everything happens on this machine, with no call to Claude.
// The index (see search.mjs) is rebuilt at start-up, then every 10 minutes.
import fs from "node:fs";
import path from "node:path";
import { CFG_STUDIOS, CONFIG, fromRoot, MEM, ROOT, SEARCH_SYNONYMS } from "./config.mjs";
import { addDocument, emptyIndex, finishIndex, newIndex, searchIndex, studioWords } from "./search.mjs";

const DOC_ROOTS = [
  ...(Array.isArray(CONFIG.docRoots)
    ? CONFIG.docRoots
        .filter((r) => r && r.dir)
        .map((r) => ({ studio: String(r.studio || path.basename(r.dir)), dir: fromRoot(r.dir) }))
    : []),
  { studio: "Agentic Lab", dir: ROOT },
  { studio: "Campus (Agentic Mem)", dir: MEM, skip: ["docs", "taches", "appris", "aris", "activite"] }, // the document indexes are already given to Aris
];
const SKIP_DIRS = new Set([
  "node_modules",
  "target",
  ".git",
  "binaries",
  "intermediate",
  "saved",
  "deriveddatacache",
  "dist",
  "build",
  ".vs",
  ".idea",
  "__pycache__",
  "venv",
  ".venv",
  "content",
  "plugins",
  "copie",
  "activite",
  "worktrees",
]);

/** Words that name a configured studio in a sentence: [word, studio label] pairs. */
export const STUDIO_WORDS = studioWords(CFG_STUDIOS);

let docIndex = emptyIndex();

async function walkDocs(dir, out, depth = 0, skip = []) {
  if (depth > 7) return;
  let entries;
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (
        SKIP_DIRS.has(e.name.toLowerCase()) ||
        skip.includes(e.name.toLowerCase()) ||
        (e.name.startsWith(".") && e.name !== ".claude")
      )
        continue;
      await walkDocs(p, out, depth + 1, skip);
    } else if (/\.md$/i.test(e.name) && !/\.bak$|secret|credential|token|\.env/i.test(e.name)) out.push(p);
  }
}

/** Reads every Markdown file of the documentation roots and replaces the index. */
export async function buildDocIndex() {
  const t0 = Date.now(),
    index = newIndex();
  for (const root of DOC_ROOTS) {
    const list = [];
    await walkDocs(root.dir, list, 0, root.skip ?? []);
    for (const file of list) {
      let text;
      try {
        const st = await fs.promises.stat(file);
        if (st.size > 400_000 || st.size < 40) continue;
        text = await fs.promises.readFile(file, "utf8");
      } catch {
        continue;
      }
      addDocument(index, {
        studio: root.studio,
        file,
        rel: path.relative(root.dir, file),
        name: path.basename(file, ".md"),
        text,
      });
    }
  }
  docIndex = finishIndex(index, Date.now() - t0);
}

/** Best excerpts of the documentation for a question. */
export const searchDocs = (question, k = 6) => searchIndex(docIndex, STUDIO_WORDS, question, k, SEARCH_SYNONYMS);

/** Size of the index, as reported by GET /search. */
export const docIndexStats = () => ({
  files: docIndex.files,
  extraits: docIndex.chunks.length,
  constructionMs: docIndex.ms,
});
