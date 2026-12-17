// Text helpers shared by the whole relay. Pure: no I/O, no configuration.

/** Words ignored when indexing or searching (French first, a few English ones). */
export const STOP = new Set(
  "le la les un une des du de d l et ou a au aux en dans sur pour par avec sans que qui quoi dont est sont etre ete a ont avoir ce cet cette ces se sa son ses il elle ils elles on nous vous je tu me te ne pas plus y comment quel quelle quels quelles ou est ce the of to and in is for".split(
    " ",
  ),
);

/** Lower-cased text without diacritics. */
export const norm = (t) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Search tokens: normalized words, stop words removed, a trailing plural "s"/"x" dropped on words longer than four letters. */
export const tokens = (t) =>
  norm(t)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 4 ? w.replace(/[sx]$/, "") : w));

/** Rough phonetic key, so that a misheard name ("Fizzanime") still matches the real one ("Phys Anim"). */
export const sound = (t) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/ph/g, "f")
    .replace(/y/g, "i")
    .replace(/z/g, "s")
    .replace(/[^a-z0-9]/g, "")
    .replace(/(.)\1+/g, "$1")
    .replace(/e$/, "");

/** Levenshtein edit distance between two strings. */
export function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Collapses whitespace and cuts to `n` characters. */
export const oneLine = (x, n) =>
  String(x ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, n);

/** Collapses whitespace, without any length limit. */
export const flat = (t) =>
  String(t ?? "")
    .trim()
    .replace(/\s+/g, " ");

/** First meaningful line of a Markdown text, stripped of its leading markup: used as a feed title. */
export const firstLine = (text) =>
  oneLine(
    String(text)
      .split("\n")
      .map((l) => l.replace(/^[\s#>*`+\-!|]+/, "").trim())
      .find((l) => l.length > 3) ?? "",
    170,
  );
