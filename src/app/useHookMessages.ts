import { useEffect, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { AgentView } from "../core/types";
import { MAX_EVENTS, type History } from "../core/history";
import type { OfficeScene } from "../campus/scene";

/** Message between sessions reported by the Claude Code hook. */
interface HookMsg {
  kind?: "msg" | "stop";
  ts: number;
  sessionId: string;
  tool: string;
  to: string | null;
  message: string;
}

/** Messages between agents (Claude Code hook): speech bubble in the city + a line in the log. */
export function useHookMessages(
  agentsRef: RefObject<AgentView[]>,
  hist: RefObject<History>,
  scene: RefObject<OfficeScene | null>,
  setNow: Dispatch<SetStateAction<number>>,
) {
  useEffect(() => {
    const hot = import.meta.hot;
    if (!hot) return;
    const onMsg = (m: HookMsg) => {
      const list = agentsRef.current;
      const from = list.find((a) => a.sessionId === m.sessionId);
      if (m.kind === "stop") {
        // End of turn of a known agent: its last sentence, in the log
        if (!from || !m.message.trim()) return;
        const hh = hist.current;
        hh.events.unshift({
          id: ++hh.seq,
          ts: m.ts,
          sessionId: m.sessionId,
          name: from.displayName,
          kind: "msg",
          status: from.status,
          to: "toi",
          text: m.message,
        });
        if (hh.events.length > MAX_EVENTS) hh.events.pop();
        return setNow(Date.now());
      }
      const target = list.find((a) => m.to && [a.codeName, a.displayName, a.sessionId, a.key].includes(m.to));
      const to = target?.displayName ?? (m.to && !/^local_|^[0-9a-f-]{20,}$/i.test(m.to) ? m.to : "une autre session");
      const hh = hist.current;
      hh.events.unshift({
        id: ++hh.seq,
        ts: m.ts,
        sessionId: m.sessionId,
        name: from?.displayName ?? "Session inconnue",
        kind: "msg",
        status: from?.status ?? "unknown",
        to,
        text: m.message,
      });
      if (hh.events.length > MAX_EVENTS) hh.events.pop();
      // In the city, the bubble is only a hint: a short phrase, not the actual message (which stays in the log).
      if (from) scene.current?.say(from.key, GAGS[Math.floor(Math.random() * GAGS.length)], null);
      setNow(Date.now());
    };
    hot.on("agenticlab:hook", onMsg);
    return () => hot.off("agenticlab:hook", onMsg);
  }, [agentsRef, hist, scene, setNow]);
}

/** Short phrases for the city speech bubbles, when an agent writes to another. */
const GAGS = [
  "Psst… t'as une minute ?",
  "Toc toc !",
  "Devine quoi ?",
  "J'ai une idée géniale.",
  "Tu peux relire ça ?",
  "C'est pas moi, c'est le code.",
  "Ça compile ! Enfin… presque.",
  "Café ?",
  "J'ai tout cassé. Mais j'ai réparé.",
  "Regarde ça, c'est beau.",
  "Tu me dois un croissant.",
  "Allô la Terre ?",
  "Promis, c'est le dernier message.",
  "Chut, je me concentre.",
  "Qui a touché à mon fichier ?",
  "On fait équipe ?",
  "Bip bip.",
  "J'arrive, deux secondes.",
  "T'as vu le bug ? Moi non plus.",
  "Mission acceptée !",
  "Bien reçu, chef.",
  "Bla bla bla…",
];
