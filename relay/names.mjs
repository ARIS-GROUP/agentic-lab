// Agent names: default pseudo, and recognition of the agents meant by a dictated sentence.
// Pure: every function receives the roster or the studios it works on.
//
// A roster entry is { name, pseudo, sessionId, studio, studioId }: `name` is the Claude Code session name,
// `pseudo` the readable name shown and spoken in the application.
import { lev, norm, sound } from "./text.mjs";

/**
 * Readable default pseudo: "game-flowmaster1-back" → "Flowmaster1 Back" (the studio prefix is dropped).
 * Same rule as in the window.
 */
export function derivePseudo(name, studios = []) {
  const core = String(name ?? "")
    .split("::")[0]
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .trim();
  if (!core) return "Agent";
  if (/\s/.test(core)) return core.slice(0, 40);
  const prefix =
    studios.map((st) => st.prefix).find((x) => x && core.toLowerCase().startsWith(x)) ??
    (/^agent[-_]/i.test(core) ? core.slice(0, 6) : "");
  const words = core.slice(prefix.length).split(/[-_]+/).filter(Boolean);
  return (words.length ? words : [core])
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ")
    .slice(0, 40);
}

/** Finds the targeted agents from the names given (misheard or not), from a studio name, or from "all". */
export function resolveAgents(wanted, roster) {
  const out = new Map();
  const keys = wanted.map((w) => sound(String(w))).filter(Boolean);
  const inStudio = (k) =>
    roster.filter(
      (a) =>
        k.length > 4 &&
        (sound(a.studio).includes(k) || k.includes(sound(a.studio)) || k.includes(sound(a.studio.split(" ")[0]))),
    );
  const anyStudio = keys.some((k) => inStudio(k).length); // "all the agents of <studio>": the studio wins over "all"
  for (const k of keys) {
    const st = inStudio(k);
    if (st.length) {
      st.forEach((a) => out.set(a.name, a));
      continue;
    }
    if (/^(tou|tout|touslesagent|toutlemonde|chacun)/.test(k)) {
      if (!anyStudio) roster.forEach((a) => out.set(a.name, a));
      continue;
    }
    const exact = roster.find((a) => sound(a.pseudo) === k || sound(a.name) === k);
    if (exact) {
      out.set(exact.name, exact);
      continue;
    }
    if (k.length < 3) continue;
    let best = null,
      bestD = 9;
    for (const a of roster) {
      const ka = sound(a.pseudo),
        kn = sound(a.name);
      if (ka === k || kn === k || (k.length > 3 && (ka.includes(k) || k.includes(ka)))) {
        best = a;
        bestD = 0;
        break;
      }
      const dd = lev(k, ka) / Math.max(k.length, ka.length);
      if (dd < 0.34 && dd < bestD) {
        best = a;
        bestD = dd;
      }
    }
    if (best) out.set(best.name, best);
  }
  return [...out.values()];
}

/**
 * Pseudos recognized in a dictated sentence, even when misheard ("Fizzanime" = Phys Anim).
 * Returns a Map of session name → pseudo, in order of appearance.
 */
export function namedIn(text, roster) {
  const words = String(text)
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean),
    found = new Map();
  for (let i = 0; i < words.length; i++)
    for (const n of [3, 2, 1]) {
      const chunk = words.slice(i, i + n).join(" ");
      const short = roster.find((x) => norm(x.pseudo) === norm(chunk) && norm(chunk).length > 2); // short pseudo said as is ("App")
      if (short) found.set(short.name, short.pseudo);
      if (sound(chunk).length < 5) continue;
      const ag = roster.find(
        (x) =>
          sound(x.pseudo) === sound(chunk) ||
          (sound(x.pseudo).length > 4 && lev(sound(chunk), sound(x.pseudo)) / sound(x.pseudo).length < 0.3),
      );
      if (ag) found.set(ag.name, ag.pseudo);
      if (n === 1) {
        const stem = roster.find((x) => {
          const first = norm(x.pseudo).split(/[^a-z0-9]+/)[0];
          return first.length >= 4 && norm(chunk).length > first.length && norm(chunk).startsWith(first);
        });
        if (stem && !found.size) found.set(stem.name, stem.pseudo);
      }
    }
  return found;
}
