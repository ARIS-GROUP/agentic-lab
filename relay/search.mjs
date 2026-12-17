// Word index (BM25) over Markdown excerpts split by heading.
// Pure: the index lives in memory and is passed to every function; docs.mjs feeds it from the disk.
import { norm, tokens } from "./text.mjs";

/** Query expansion between French and English: the documentation may be in either language. */
export const SYNONYMS = {
  personnage: ["character"],
  avancement: ["etat", "statut"],
  eau: ["water"],
  meteo: ["weather"],
  arme: ["weapon"],
  // Questions asked in English: the documentation is in French.
  water: ["eau"],
  rework: ["refonte"],
  character: ["personnage"],
  statu: ["etat", "avancement"],
  progres: ["avancement", "etat"],
  weapon: ["arme"],
  weather: ["meteo"],
  roadmap: ["feuille", "route"],
  task: ["tache"],
  security: ["securite"],
  server: ["serveur"],
  shader: ["shader"],
};

/**
 * Words that name a studio in a sentence, as [word, studio label] pairs: its id, or the first word of its label
 * ("orbit" → "Orbit Project").
 */
export function studioWords(studios) {
  return [
    ...new Map(
      [
        ...studios.flatMap((st) => [
          [norm(st.id), st.label],
          [norm(st.label).split(/[^a-z0-9]+/)[0], st.label],
        ]),
        ["agentic", "Agentic Lab"],
      ].filter(([w]) => w.length > 2),
    ),
  ];
}

/** An index under construction: add documents with addDocument(), then close it with finishIndex(). */
export const newIndex = () => ({ chunks: [], df: new Map(), files: 0 });

/**
 * Splits one Markdown document by heading and adds its excerpts to the index.
 * An excerpt keeps the trail of its headings, so that it stays understandable out of context.
 */
export function addDocument(index, { studio, file, rel, name, text }) {
  const { chunks, df } = index;
  index.files++;
  const heads = [];
  let cur = { title: name, body: [] };
  const flush = () => {
    const body = cur.body.join("\n").trim();
    for (let i = 0; i < body.length; i += 1300) {
      const part = body.slice(i, i + 1500);
      if (part.length < 40) continue;
      const tk = tokens(`${name} ${rel} ${cur.title} ${cur.title} ${part}`);
      const tf = new Map();
      for (const w of tk) tf.set(w, (tf.get(w) || 0) + 1);
      for (const w of tf.keys()) df.set(w, (df.get(w) || 0) + 1);
      chunks.push({ studio, file, rel, name, title: cur.title, text: part, tf, len: tk.length });
    }
  };
  for (const line of text.split("\n")) {
    const h = /^(#{1,4})\s+(.+)/.exec(line);
    if (h) {
      flush();
      heads[h[1].length - 1] = h[2].trim();
      heads.length = h[1].length;
      cur = { title: heads.filter(Boolean).join(" › "), body: [] };
    } else cur.body.push(line);
  }
  flush();
}

/** Closes an index: computes the average excerpt length used by the scoring. */
export function finishIndex({ chunks, df, files }, ms = 0) {
  return {
    chunks,
    df,
    avg: chunks.reduce((s, c) => s + c.len, 0) / (chunks.length || 1),
    files,
    builtAt: Date.now(),
    ms,
  };
}

/** The index before the first build. */
export const emptyIndex = () => ({ chunks: [], df: new Map(), avg: 1, files: 0, builtAt: 0, ms: 0 });

/** Best excerpts for a question (BM25). A few milliseconds. `words` comes from studioWords(). */
export function searchIndex(index, words, question, k = 6, extraSynonyms = {}) {
  const qn = norm(question);
  // A studio named in the question: only its documents are searched.
  const studio = words.find(([w]) => qn.includes(w))?.[1];
  const base = tokens(question).filter(
    (w) => !words.some(([sw]) => w.startsWith(sw)) && w !== "project" && w !== "projet",
  );
  const q = [...new Set(base.flatMap((w) => [w, ...(SYNONYMS[w] ?? []), ...(extraSynonyms[w] ?? [])]))];
  // Progress question: the tracking tables (active tasks, roadmap) come first.
  const status =
    /avancement|etat|statut|ou en est|en sont|reste a faire|termine|status|progress|where are we|how far/.test(qn);
  const all = index.chunks,
    { df, avg } = index;
  const chunks = studio ? all.filter((c) => c.studio === studio) : all;
  if (!q.length || !chunks.length) return [];
  const N = chunks.length,
    scored = [];
  for (const c of chunks) {
    let s = 0;
    for (const w of q) {
      const f = c.tf.get(w);
      if (!f) continue;
      const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5));
      s += (idf * f * 2.4) / (f + 1.4 * (0.25 + (0.75 * c.len) / avg));
    }
    if (s > 0) scored.push({ c, s: status && /^(ACTIVE_TASKS|ROADMAP)$/i.test(c.name) ? s * 1.8 : s });
  }
  scored.sort((a, b) => b.s - a.s);
  const top = scored.slice(0, 12),
    best = top[0]?.s ?? 0,
    out = [],
    seen = new Map();
  for (const { c, s } of top) {
    if (s < best * 0.45 || out.length >= k) break;
    if ((seen.get(c.file) || 0) >= 2) continue; // at most two excerpts from the same document
    seen.set(c.file, (seen.get(c.file) || 0) + 1);
    out.push({
      studio: c.studio,
      name: c.name,
      rel: c.rel,
      title: c.title,
      text: c.text,
      score: Math.round(s * 10) / 10,
    });
  }
  return out;
}
