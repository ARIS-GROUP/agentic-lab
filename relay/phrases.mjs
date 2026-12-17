// Recognition of what the director says, without any model. Pure: no I/O, no configuration.
import { flat, norm } from "./text.mjs";

/** The director confirms a pending send. */
export const YES =
  /^\s*(yes|yeah|yep|sure|go ahead|send it|confirm|do it|oui|ouais|ok|okay|d['’ ]?accord|vas[- ]?y|envoie|envoi|confirme|je confirme|c['’ ]?est bon|go|exact|exactement|parfait|fais[- ]le|allez)\b/i;
/** The director cancels a pending send. */
export const NO = /^\s*(no|nope|cancel|don['’]?t|never mind|non|annule|laisse|stop|pas maintenant|oublie)\b/i;

/**
 * "Aris, retiens que …" / "Aris, nouvelle règle : …": the sentence is recorded as is, without going through the model.
 * Returns { kind: "rule" | "memory", text }, or null when the sentence is not such a command.
 */
const NEW_RULE =
  /^(?:(?:ajoute|cr[ée]e|mets)\s+(?:une\s+)?(?:nouvelle\s+)?r[èe]gle|nouvelle\s+r[èe]gle|r[èe]gle|(?:add|create|make)\s+(?:a\s+)?(?:new\s+)?rule|new\s+rule)\s*(?:qui\s+dit\s+|that\s+says\s+|que\s+|qu['’]\s*|that\s+)?[,:]?\s*(.{4,})$/i;
const STANDING_ORDER =
  /^(?:rappelle[- ]toi|n['’]oublie pas|d[ée]sormais|[àa] partir de maintenant)\s*,?\s*(?:que\s+|qu['’]\s*)?((?:je veux|tu dois|tu ne dois|il faut|ne )[\s\S]{4,})$/i;
/** "Tu dois me tutoyer", "quand tu me réponds, parle plus calmement": a lasting instruction about how Aris speaks. */
const STYLE_ORDER =
  /^((?:tu dois|tu ne dois|quand tu me r[ée]ponds|quand tu me parles|je veux que tu (?:me |m['’])?(?:parles|r[ée]pondes|tutoies|vouvoies)|parle[- ]moi)\b[\s\S]{6,})$/i;
/** Words that make a sentence an order for agents, never a rule for Aris. */
const AGENT_ORDER =
  /\b(dis|dire|demande[rs]?|pr[ée]vien[st]?|pr[ée]venir|envoie[rs]?|envoyer|transmet\w*|r[ée]veill\w*|relance[rs]?)\b/i;
const REMEMBER =
  /^(?:retiens|souviens[- ]toi|rappelle[- ]toi|n['’]oublie pas|m[ée]morise|note)\s*(?:bien\s+)?(?:que\s+|qu['’]\s*|[,:]\s*)?([\s\S]{4,})$/i;

export function parseRememberCommand(said) {
  const t = String(said)
    .trim()
    .replace(/^(aris|harris|harry)\s*[,:!]?\s*/i, "");
  // A rule ("nouvelle règle : …") or a standing order ("désormais, tu dois …") is kept as a rule;
  // anything else introduced by "retiens que …" is kept as a memory.
  const style = AGENT_ORDER.test(t) ? null : STYLE_ORDER.exec(t);
  const rule = NEW_RULE.exec(t) ?? STANDING_ORDER.exec(t) ?? style;
  const found = rule ?? REMEMBER.exec(t);
  if (!found) return null;
  return { kind: rule ? "rule" : "memory", text: found[1].trim().replace(/\s+/g, " ") };
}

/** True for what Whisper "hears" in silence or noise: subtitle credits, "[music]", punctuation only. */
export const isGhostPhrase = (heard) =>
  /sous[- ]?titr|amara\.org|merci d['’]avoir regard|abonnez[- ]vous|thanks? for watching|closed caption|subtitles? by|please subscribe|^\W*$|^\s*[[(](musique|music|silence|applaudissements|rires|bruit)[\])]\s*$/i.test(
    heard,
  );

/**
 * What leaves for the agent: the director's sentence as is. A sentence that refers to the previous one
 * ("demande-lui", "transmets-lui ça") takes the previous one along.
 * Returns { text, said }: the task text, and the sentence quoted to the agent.
 */
export function composeMessage(said, prevUser) {
  const n = ` ${norm(said).replace(/['’]/g, " ")} `;
  if (/[^a-z](reveill|relanc|wake )/.test(n) && said.trim().split(/\s+/).length <= 7)
    return {
      text: "Le directeur te demande de reprendre : fais le point sur ton travail en cours, puis continue.",
      said: "",
    };
  const bare =
    /^\W*((ok|oui|ouais|alors|bah|ben|eh bien|vas y)\W+)*(demande|dis|transmets|envoie|pose)[- ]?(le[- ]|la[- ])?lui\W*((la question|ca|directement)\W*)?$/.test(
      n.trim(),
    );
  if (bare && prevUser) return { text: prevUser, said: prevUser };
  const back =
    said.trim().split(/\s+/).length < 18 &&
    /[^a-z](le transf|transmets[- ]le|transmets lui ca|envoie[- ]le|ce message|tout ca|la meme chose|ce que je viens de dire)/.test(
      n,
    );
  if (back && prevUser)
    return {
      text: `${prevUser}\n\nPrécision du directeur : ${flat(said)}`,
      said: `${prevUser} — Précision : ${flat(said)}`,
    };
  return { text: flat(said), said: flat(said) };
}

const BAD_ANSWER =
  /^(?:mauvaise r[ée]ponse|c['’ ]est faux|c['’ ]est pas [çc]a|ce n['’ ]est pas [çc]a|tu te trompes|tu t['’ ]es tromp[ée]|wrong answer|bad answer|that['’ ]s wrong|that is wrong)\b[\s,.:;!-]*(.*)$/i;
const GOOD_ANSWER = /^(?:bonne r[ée]ponse|tr[èe]s bonne r[ée]ponse|good answer|great answer)\b[\s,.:;!-]*(.*)$/i;

/**
 * "Mauvaise réponse : il fallait citer la tâche 9": a verdict on the previous answer, with an optional note.
 * Returns { verdict: "good" | "bad", note }, or null for any other sentence.
 */
export function parseFeedback(said) {
  const t = String(said)
    .trim()
    .replace(/^(aris|harris|harry)\s*[,:!]?\s*/i, "");
  const bad = BAD_ANSWER.exec(t);
  const found = bad ?? GOOD_ANSWER.exec(t);
  if (!found) return null;
  return { verdict: bad ? "bad" : "good", note: found[1].trim() };
}

const PANELS = [
  ["chat", /\b(chat|conversation|discussion)\b/],
  ["tasks", /\b(t[aâ]ches?|tasks?)\b/],
  ["browser", /\b(navigateur|browser|internet dans l'?app)\b/],
  ["video", /\b(vid[ée]o|lecteur|youtube)\b/],
  ["settings", /\b(r[ée]glages?|param[èe]tres?|settings)\b/],
];
const SITE = /\b((?:https?:\/\/)?(?:[a-z0-9-]+\.)+(?:com|fr|org|net|io|dev|tv|be|ch|ca|app|co)(?:\/\S*)?)/i;

/**
 * "Ouvre le navigateur", "ferme la vidéo", "ouvre youtube.com": an order for the window.
 * Returns { panel, open, url? } or null.
 */
export function parseUiCommand(said) {
  const t = String(said)
    .trim()
    .replace(/^(aris|harris|harry)\s*[,:!]?\s*/i, "")
    .toLowerCase();
  const verb =
    /^(?:(?:tu peux|peux[- ]tu|est[- ]ce que tu peux)\s+)?(ouvre|ouvrir|affiche|afficher|montre|montrer|lance|lancer|ferme|fermer|cache|cacher|open|show|close|hide)\b/.exec(
      t,
    );
  if (!verb) return null;
  const open = !/^(ferme|fermer|cache|cacher|close|hide)$/.test(verb[1]);
  const site = SITE.exec(t);
  if (open && site && !/\.(png|jpe?g|md|txt)$/i.test(site[1])) {
    const url = /youtube\.com|youtu\.be/.test(site[1]) ? site[1] : site[1];
    return { panel: /youtube|youtu\.be/.test(url) ? "video" : "browser", open: true, url };
  }
  const found = PANELS.find(([, rx]) => rx.test(t));
  return found ? { panel: found[0], open } : null;
}

/**
 * "Mets Rd 1 dans le lab Sentinel", "que Rd 1 aille au labo Sentinel Project": an agent moves to another lab.
 * Returns { lab } (the words naming the lab) or null. A message for a lab ("dis au lab …") is not a move.
 */
export function parseMoveOrder(said) {
  const n = ` ${norm(said).replace(/['’-]/g, " ")} `;
  if (/ (message|dis|dire|demande|demander|previens|transmets|ecris) /.test(n)) return null;
  const m =
    / (deplace|deplacer|mets|mettre|met|place|placer|transfere|transferer|envoie|envoyer|fais aller|fait aller|amene|emmene|bouge|aille|aller|va|ira|rejoint|rejoindre|rejoigne|passe|move|send|put)(?: .*?)? (dans|au|aux|a|vers|chez|en|to|into) (le |la |l |les |the )?(lab|labo|laboratoire|studio|locaux) (de |du |d |des )?(.+)$/.exec(
      n,
    );
  return m ? { lab: m[6].trim() } : null;
}

/**
 * The city named at the end of a question ("quelle heure est-il à New York ?", "what time is it in Tokyo"),
 * or "" when none is named.
 */
export function cityIn(said) {
  const m =
    /(?:(?:^|\s)(?:à|a|au|aux|en|de|sur|pour|in|at|for)\s+)([A-ZÀ-Ý][\p{L}'’-]+(?:[ -][A-ZÀ-Ý][\p{L}'’-]+){0,3})\s*[?.!]*\s*$/u.exec(
      String(said ?? "").trim(),
    );
  return m?.[1] ?? "";
}

/** "Parle avec la voix de Will", "prends la voix de Sarah", "use Brian's voice": the voice name, or null. */
export function parseVoiceRequest(said) {
  const s = String(said ?? "").trim();
  const m =
    /\b(?:voix|voice)\s+(?:de\s+|d['’]\s*|of\s+)?([\p{L}][\p{L}'’-]{1,24})/iu.exec(s) ||
    /\b(?:use|take|switch to)\s+([\p{L}][\p{L}'’-]{1,24})['’]s\s+voice\b/iu.exec(s);
  if (!m) return null;
  const name = m[1];
  // "la voix de ton choix", "voice of yours": not a name.
  if (/^(la|le|les|ton|ta|tes|ma|mon|sa|son|une|un|the|a|your|my|his|her|yours)$/i.test(name)) return null;
  return name;
}
