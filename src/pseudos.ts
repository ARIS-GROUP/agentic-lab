import { STUDIOS } from "./studios";
// Agent nicknames ("pseudos"): free text (spaces allowed), stored in Agentic Mem by the local relay.
// An agent can change its own by writing "PSEUDO : …"; the director can change it from the agent card.
import { useEffect, useState } from "react";

export type Pseudos = Record<string, string>;
const API = "/__agenticlab/voice";

/** Readable default nickname: "game-flowmaster1-back" → "Flowmaster1 Back". Same rule as in the relay. */
export function defaultPseudo(name: string): string {
  const core = name
    .split("::")[0]
    .replace(/^[^\p{L}\p{N}]+/u, "")
    .trim();
  if (!core) return "Agent";
  if (/\s/.test(core)) return core.slice(0, 40);
  // A leading studio prefix ("game-", "agent-"…) is not part of the readable name.
  const prefix =
    STUDIOS.map((st) => st.prefix).find((p) => p && core.toLowerCase().startsWith(p)) ??
    (/^agent[-_]/i.test(core) ? core.slice(0, 6) : "");
  const words = core.slice(prefix.length).split(/[-_]+/).filter(Boolean);
  return (words.length ? words : [core])
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ")
    .slice(0, 40);
}

export const pseudoOf = (pseudos: Pseudos, name: string) => pseudos[name] || defaultPseudo(name);

export function usePseudos(): Pseudos {
  const [pseudos, setPseudos] = useState<Pseudos>({});
  useEffect(() => {
    fetch(`${API}/feed`)
      .then((r) => r.json())
      .then((d) => setPseudos(d.pseudos ?? {}))
      .catch(() => {});
    const hot = import.meta.hot;
    if (!hot) return;
    const on = (p: Pseudos) => setPseudos(p);
    hot.on("agenticlab:pseudos", on);
    return () => hot.off("agenticlab:pseudos", on);
  }, []);
  return pseudos;
}

/** Saves a nickname ("" = back to the default one). */
export const savePseudo = (name: string, pseudo: string) =>
  fetch(`${API}/pseudo`, { method: "POST", body: JSON.stringify({ name, pseudo }) }).catch(() => {});

/** Context window fill of each session (0 to 1), read by the relay from the transcripts. */
export function useContextFill(): Record<string, number> {
  const [ctx, setCtx] = useState<Record<string, number>>({});
  useEffect(() => {
    fetch(`${API}/feed`)
      .then((r) => r.json())
      .then((d) => setCtx(d.context ?? {}))
      .catch(() => {});
    const hot = import.meta.hot;
    if (!hot) return;
    const on = (c: Record<string, number>) => setCtx(c);
    hot.on("agenticlab:context", on);
    return () => hot.off("agenticlab:context", on);
  }, []);
  return ctx;
}
