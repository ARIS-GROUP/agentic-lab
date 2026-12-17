// Claude Code hook events: they feed the activity feed, the pseudos, the context gauges and the task list.
import path from "node:path";
import { isRelayCwd, pseudoOf, registry, setPseudo } from "./agents.mjs";
import { CFG_STUDIOS, CONFIG, DIRECTOR, MEM } from "./config.mjs";
import { refreshContext, setTranscript } from "./context.mjs";
import { addFeed, handoffFile, logHandoff } from "./feed.mjs";
import { chatLoaded, summarize } from "./llm.mjs";
import { handleHook } from "./tasks.mjs";
import { firstLine, oneLine } from "./text.mjs";

/** Context given to a session when it starts: its pseudo, its team, the shared memory. */
function sessionStartContext(name, cwd) {
  const known = CFG_STUDIOS.some((st) => {
    try {
      return st.match && new RegExp(st.match, "i").test(cwd);
    } catch {
      return false;
    }
  });
  if (!name && !known && !/agentic[-_ ]?lab/i.test(cwd)) return {};
  const team = [...registry().values()]
    .filter((s) => s.name && s.name !== name && !isRelayCwd(s.cwd))
    .map((s) => `- ${pseudoOf(s.name)} : session « ${s.name} » (${path.basename(s.cwd)})`)
    .slice(0, 20);
  const text = [
    `Tu fais partie du campus AgenticLab du directeur ${DIRECTOR} (plusieurs agents, répartis par studio).`,
    name
      ? `Ton pseudo est « ${pseudoOf(name)} ». Désigne-toi par ce pseudo, sans arobase ni nom de session.`
      : "Ton pseudo te sera rappelé avec ta première tâche.",
    "Pour changer de pseudo à tout moment, écris seul sur une ligne : PSEUDO : ton nouveau pseudo (les espaces sont permis). Il sera retenu pour les prochaines sessions.",
    team.length
      ? `Autres agents (pseudo : session à utiliser pour lui écrire avec SendMessage) :\n${team.join("\n")}`
      : "",
    `Mémoire commune des agents : ${MEM.replace(/\//g, "\\")} (README.md, fiches dans agents\\, documents et référents dans docs\\, tâches dans taches\\taches.md, acquis dans appris\\).`,
    name
      ? `Ton journal de reprise (ce que tu as fait, où tu t'es arrêté, tes compactions) : ${handoffFile(name).replace(/\//g, "\\")}. Lis-le si tu reprends un travail. Ceux des autres agents sont dans le même dossier : lis celui de l'agent qui a traité la tâche avant toi.`
      : "",
    String(CONFIG.agentReplyStyle || ""), // house style for replies to the director, set in the local configuration
  ]
    .filter(Boolean)
    .join("\n");
  return { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: text } };
}

/**
 * Single entry point of the Claude Code hooks. Returns the message to forward to the window (tooltips)
 * and the response to give back to the hook (empty, except when a session starts).
 */
export function ingestHook(ev) {
  const sid = String(ev.session_id ?? ""),
    cwd = String(ev.cwd ?? "");
  const relay = isRelayCwd(cwd);
  const who = registry().get(sid) ?? { name: "", cwd };
  const base = { ts: Date.now(), sessionId: sid, session: who.name, cwd: who.cwd || cwd };
  const input = ev.tool_input ?? {};
  let msg = null;
  switch (ev.hook_event_name) {
    case "SessionStart":
      return { msg, response: relay ? {} : sessionStartContext(who.name, cwd) };
    case "PostCompact": {
      if (relay || !who.name) break;
      const sum = String(ev.compact_summary ?? ev.summary ?? ev.compaction_summary ?? "");
      logHandoff(who.name, `Contexte compacté (${ev.trigger ?? "automatique"}). Résumé conservé :`, sum.slice(0, 6000));
      addFeed({
        ...base,
        cat: "session",
        title: `Contexte compacté${sum ? " : résumé gardé dans son journal de reprise" : ""}`,
        body: sum.slice(0, 6000),
        keys: Object.keys(ev),
      });
      refreshContext([sid]);
      break;
    }
    case "UserPromptSubmit":
      if (!relay && oneLine(ev.prompt, 5))
        addFeed({ ...base, cat: "demande", title: firstLine(ev.prompt), body: String(ev.prompt).slice(0, 6000) });
      break;
    case "Stop": {
      const text = String(ev.last_assistant_message ?? "");
      msg = { kind: "stop", ...base, tool: "", to: null, message: text.slice(0, 6000) };
      if (!relay && sid) {
        if (ev.transcript_path) setTranscript(sid, String(ev.transcript_path));
        refreshContext([sid]);
      }
      if (!relay && text.trim()) {
        const p = /^[ \t]*PSEUDO[ \t]*:[ \t]*(.{2,40})$/im.exec(text);
        if (p && who.name) {
          setPseudo(who.name, p[1]);
          addFeed({ ...base, cat: "session", title: `Nouveau pseudo : ${pseudoOf(who.name)}`, body: "" });
        }
        const item = addFeed(
          { ...base, cat: "reponse", title: firstLine(text), body: text.slice(0, 8000) },
          text.length <= 280,
        );
        if (text.length > 280) void chatLoaded().then((on) => on && summarize(item));
        else logHandoff(who.name, firstLine(text));
      }
      handleHook(msg);
      break;
    }
    case "PreToolUse": {
      const tool = String(ev.tool_name ?? "");
      if (/SendMessage|send_message/.test(tool)) {
        const to = input.to ?? input.session_id ?? null,
          text = String(input.message ?? input.content ?? "");
        msg = { kind: "msg", ...base, tool, to, message: text.slice(0, 600) };
        addFeed({
          ...base,
          session: relay ? "Aris" : base.session,
          cat: "message",
          title: `à ${to ?? "une autre session"} : ${firstLine(text)}`,
          body: text.slice(0, 6000),
          to,
        });
      } else if (relay) break;
      else if (tool === "Bash" || tool === "PowerShell")
        addFeed({
          ...base,
          cat: "commande",
          title: oneLine(input.description || input.command, 170),
          body: String(input.command ?? "").slice(0, 4000),
        });
      else if (/^(Edit|Write|NotebookEdit)$/.test(tool))
        addFeed({
          ...base,
          cat: "fichier",
          title: `${tool === "Write" ? "Écrit" : "Modifie"} ${String(input.file_path ?? input.notebook_path ?? "")}`,
          body: "",
        });
      else if (tool === "Agent" || tool === "Task")
        addFeed({
          ...base,
          cat: "sous-agent",
          title: oneLine(input.description || input.prompt, 170),
          body: String(input.prompt ?? "").slice(0, 4000),
        });
      break;
    }
  }
  return { msg, response: {} };
}
