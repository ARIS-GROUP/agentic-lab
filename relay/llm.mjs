// Small jobs given to the local language model (Ollama): nothing leaves the machine.
import { KEEP, OLLAMA } from "./config.mjs";
import { activeModel, gpuOptions } from "./models.mjs";
import { push } from "./events.mjs";
import { logHandoff, persistFeed } from "./feed.mjs";
import { oneLine } from "./text.mjs";

/** Loads the chat model ahead of the first sentence. */
export const warmChat = () =>
  fetch(`${OLLAMA}/api/chat`, {
    method: "POST",
    body: JSON.stringify({
      model: activeModel(),
      stream: false,
      think: false,
      keep_alive: KEEP,
      options: { ...gpuOptions(), num_predict: 1, num_ctx: 16384 },
      messages: [{ role: "user", content: "ok" }],
    }),
  }).catch(() => {});

/** True when the model is already loaded: activity summaries do not wake it up on their own. */
export const chatLoaded = async () => {
  try {
    const d = await (await fetch(`${OLLAMA}/api/ps`, { signal: AbortSignal.timeout(1500) })).json();
    return (d.models ?? []).some((m) => m.name === activeModel());
  } catch {
    return false;
  }
};

/** Names of the installed models, or null when Ollama is not running. */
export async function installedModels() {
  try {
    const r = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(1500) });
    return (await r.json()).models.map((m) => m.name);
  } catch {
    return null; // Ollama is stopped
  }
}

/** An agent's reply summarized to be spoken by Aris: two sentences, no symbol. */
export async function shortSpoken(request, answer) {
  try {
    const r = await fetch(`${OLLAMA}/api/chat`, {
      method: "POST",
      body: JSON.stringify({
        model: activeModel(),
        stream: false,
        think: false,
        keep_alive: KEEP,
        options: { ...gpuOptions(), temperature: 0.1, num_predict: 110, num_ctx: 16384 },
        messages: [
          {
            role: "system",
            content:
              "Tu rapportes à voix haute au directeur la réponse d'un agent. Deux phrases courtes, dans la langue de la demande du directeur (français ou anglais), sans symbole, sans markdown, sans chemin de fichier. Ne lis pas les marques [OK], [BLOCKED] ou [DECISION] ni les tableaux : dis ce qu'ils veulent dire. Donne la réponse elle-même, avec les chiffres et les noms exacts, et ce que l'agent attend du directeur s'il y a lieu. Tutoie le directeur. N'ajoute rien.",
          },
          {
            role: "user",
            content: `Demande du directeur : ${request}\n\nRéponse de l'agent :\n${String(answer).slice(0, 5000)}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(40_000),
    });
    const d = await r.json();
    return (
      String(d.message?.content ?? "")
        .replace(/[*_#`|]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 500) || oneLine(answer, 300)
    );
  } catch {
    return oneLine(answer, 300);
  }
}

/** Summarizes an agent's reply (a feed item) in one sentence, shows it in the feed and notes it in the agent's journal. */
export async function summarize(item) {
  try {
    const r = await fetch(`${OLLAMA}/api/chat`, {
      method: "POST",
      body: JSON.stringify({
        model: activeModel(),
        stream: false,
        think: false,
        keep_alive: KEEP,
        options: { ...gpuOptions(), temperature: 0.1, num_predict: 70, num_ctx: 16384 }, // same context size as the chat: the model is not reloaded
        messages: [
          {
            role: "system",
            content:
              "Tu résumes la réponse d'un agent de développement pour son directeur. Une seule phrase en français, 22 mots au plus, sans symbole ni markdown. Dis ce qui a été fait ou décidé, et ce qui attend le directeur s'il y a lieu. Garde les chiffres exacts. Si tu t'adresses au directeur, tutoie-le. N'invente rien.",
          },
          { role: "user", content: item.body.slice(0, 5000) },
        ],
      }),
      signal: AbortSignal.timeout(60_000),
    });
    const d = await r.json();
    const text = oneLine(String(d.message?.content ?? "").replace(/[*_#`]/g, ""), 260);
    if (r.ok && text) {
      item.summary = text;
      push.feed({ type: "update", item });
    }
    logHandoff(item.session, item.summary || item.title);
  } catch {
    /* local model stopped: the raw title stays on screen */
  } finally {
    persistFeed(item);
  }
}
