import { t } from "../i18n";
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
          to: t("toi"),
          text: m.message,
        });
        if (hh.events.length > MAX_EVENTS) hh.events.pop();
        return setNow(Date.now());
      }
      const target = list.find((a) => m.to && [a.codeName, a.displayName, a.sessionId, a.key].includes(m.to));
      const to =
        target?.displayName ?? (m.to && !/^local_|^[0-9a-f-]{20,}$/i.test(m.to) ? m.to : t("une autre session"));
      const hh = hist.current;
      hh.events.unshift({
        id: ++hh.seq,
        ts: m.ts,
        sessionId: m.sessionId,
        name: from?.displayName ?? t("Session inconnue"),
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
  t("Psst… t'as une minute ?"),
  t("Toc toc !"),
  t("Devine quoi ?"),
  t("J'ai une idée géniale."),
  t("Tu peux relire ça ?"),
  t("C'est pas moi, c'est le code."),
  t("Ça compile ! Enfin… presque."),
  t("Café ?"),
  t("J'ai tout cassé. Mais j'ai réparé."),
  t("Regarde ça, c'est beau."),
  t("Tu me dois un croissant."),
  t("Allô la Terre ?"),
  t("Promis, c'est le dernier message."),
  t("Chut, je me concentre."),
  t("Qui a touché à mon fichier ?"),
  t("On fait équipe ?"),
  t("Bip bip."),
  t("J'arrive, deux secondes."),
  t("T'as vu le bug ? Moi non plus."),
  t("Mission acceptée !"),
  t("Bien reçu, chef."),
  t("Bla bla bla…"),
];
