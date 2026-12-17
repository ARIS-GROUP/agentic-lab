// Aris: one turn of conversation (POST /chat).
// Most requests are answered or carried out on the spot, by rules; the local model only answers what is left,
// from the real state of the agents provided by the window and from the documentation found on this machine.
import { recordFeedback, recordTurn } from "./journal.mjs";
import fs from "node:fs";
import path from "node:path";
import { CFG_STUDIOS, CONVERSATIONS_DIR, DIRECTOR, KEEP, OLLAMA, today } from "./config.mjs";
import { activeModel, gpuOptions } from "./models.mjs";
import { searchDocs, STUDIO_WORDS } from "./docs.mjs";
import { push } from "./events.mjs";
import { feed } from "./feed.mjs";
import { shortSpoken } from "./llm.mjs";
import {
  claimedMediaCommand,
  claimedPlay,
  DEFAULT_IMAGES,
  parseImageCommand,
  parseImageRequest,
  parseMediaCommand,
  parseYoutubeRequest,
  rankVideos,
  subjectOf,
  searchImages,
  searchVideos,
} from "./media.mjs";
import { arisSettings, memoryForAris, rememberCommand, saveArisSettings, saveVoicePref, voicePref } from "./memory.mjs";
import { namedIn, resolveAgents } from "./names.mjs";
import {
  cityIn,
  composeMessage,
  NO,
  YES,
  parseFeedback,
  parseMoveOrder,
  parseUiCommand,
  parseVoiceRequest,
} from "./phrases.mjs";
import { elevenFetch } from "./speech.mjs";
import { siteOf, systemPrompt } from "./prompt.mjs";
import { addTaskFor, dispatchTasks, saveTasks } from "./tasks.mjs";
import { flat, norm, oneLine, tokens } from "./text.mjs";
import { machineState, searchKey, webSearch } from "./tools.mjs";
import { timeIn, weatherFor } from "./weather.mjs";

// ───────────────────────── Conversation state ─────────────────────────
/** Aris as conductor: a send to several agents waits for the director's "yes" before leaving. */
let pendingSend = null; // { agents: [{ name, pseudo, sessionId, studio, studioId }], text, said, at }
let dryRun = false; // a dry run (tests from the window) leaves no trace and sends nothing
let askedCity = 0; // when Aris last asked "for which city?"
let lastAris = "";
/** The agent the director is talking about right now: it stays the topic until another one is named. */
const topics = { live: null, dry: null };

/** Audio tags understood by the expressive ElevenLabs models. */
const TONE = {
  enjoue: "[excited]",
  amuse: "[laughs]",
  desole: "[sighs]",
  curieux: "[curious]",
  complice: "[mischievously]",
};

/** Says aloud what Aris is doing while he answers ("je cherche sur internet"). Silent in test runs. */
function step({ dry, tr }, fr, en) {
  if (!dry) push.step({ text: tr(fr, en) });
}

function logAris(you, aris) {
  if (dryRun) return;
  lastAris = String(aris);
  try {
    fs.mkdirSync(CONVERSATIONS_DIR, { recursive: true });
    fs.appendFileSync(
      path.join(CONVERSATIONS_DIR, `${today()}.md`),
      `\n**${new Date().toLocaleTimeString("fr-FR")} — Directeur :** ${oneLine(you, 1500)}\n\n**Aris :** ${oneLine(aris, 2000)}\n`,
    );
  } catch {
    /* the journal is optional */
  }
}

// ───────────────────────── One turn ─────────────────────────
/** What every step of a turn needs: the request, and how to answer it. */
function openTurn({ messages, context, agents: rosterIn, model: modelIn, dry, lang: langIn, screen: screenIn }) {
  dryRun = !!dry;
  const roster = Array.isArray(rosterIn) ? rosterIn.filter((x) => x && x.name) : [];
  const last = Array.isArray(messages) ? messages[messages.length - 1] : null;
  const said = last?.role === "user" ? String(last.content) : "";
  const en = langIn === "en",
    tr = (fr, e) => (en ? e : fr);
  const expressive = /_v[34]/.test(voicePref().model || "");
  const voiced = (text, tone) => (expressive && TONE[tone] ? `${TONE[tone]} ${text}` : text);
  const reply = (text, extra = {}, tone = "") => (
    logAris(said, text),
    { text, speech: voiced(text, tone), ms: 0, loadMs: 0, ...extra }
  );
  // What the window shows right now: a loaded player, images on screen. Orders for them only count then.
  const screen = {
    player: !!screenIn?.player,
    images: Math.max(0, Math.min(99, Number(screenIn?.images) || 0)),
  };
  return { messages, context, modelIn, dry, roster, said, en, tr, voiced, reply, screen };
}

/** A send is waiting for confirmation: "yes" lets it go, "no" cancels it, any other sentence drops it. */
function confirmPendingSend({ said, tr, reply }) {
  if (!pendingSend || !said) return null;
  const p = pendingSend;
  pendingSend = null;
  if (Date.now() - p.at < 180_000 && YES.test(said)) {
    const made = p.agents.map((ag) => addTaskFor(ag, p.text, p.said));
    saveTasks();
    dispatchTasks();
    return reply(tr(`C'est envoyé aux ${made.length} agents.`, `Sent to the ${made.length} agents.`), {
      sent: made.map((t) => t.id),
    });
  }
  if (NO.test(said)) return reply(tr("D'accord, je n'envoie rien.", "All right, nothing sent."));
  return null;
}

/** Personal assistant: time, date, weather, machine — answered on the spot, without the model. */
async function personalAssistant(turn) {
  const { said, en, tr, dry, reply } = turn;
  const q = ` ${norm(said).replace(/['’-]/g, " ")} `;
  const now = new Date(),
    loc = en ? "en-GB" : "fr-FR";
  if (/ (quelle heure|il est quelle heure|l heure qu il est|what time|what s the time) /.test(q)) {
    // "Quelle heure est-il à Toronto ?": the time over there, not the PC's.
    const place = cityIn(said);
    if (place)
      try {
        step(turn, `Je regarde l'heure à ${place}.`, `Checking the time in ${place}.`);
        const t = await timeIn(place, en);
        return reply(
          t ? t.text : tr(`Je ne trouve pas la ville ${place}.`, `I can't find the city ${place}.`),
          {},
          t ? "" : "desole",
        );
      } catch {
        return reply(
          tr("Je n'arrive pas à trouver l'heure de cette ville.", "I can't get the time of that city."),
          {},
          "desole",
        );
      }
    return reply(
      tr(
        `Il est ${now.toLocaleTimeString(loc, { hour: "numeric", minute: "2-digit" }).replace(":", " heures ").replace(/ 00$/, "")}.`,
        `It is ${now.toLocaleTimeString(loc, { hour: "numeric", minute: "2-digit" })}.`,
      ),
    );
  }
  if (/ (quel jour|quelle date|on est le combien|what day|what s the date|today s date) /.test(q))
    return reply(
      tr(
        `Nous sommes le ${now.toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.`,
        `Today is ${now.toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}.`,
      ),
    );
  if (
    / (etat de la machine|etat du pc|comment va (la machine|le pc|l ordi)|memoire vive|la ram|carte graphique|how is the (machine|pc|computer)|memory usage|gpu usage) /.test(
      q,
    )
  )
    return reply(machineState(en));
  const wantsWeather =
    / (meteo|quel temps|temps qu il fait|il fait combien|il pleut|va pleuvoir|temperature|degres|fait il froid|fait il chaud|ca caille|weather|is it raining|forecast|how cold|how hot) /.test(
      q,
    );
  const bareCity = Date.now() - askedCity < 60_000 && said.trim().split(/\s+/).length <= 4;
  if (!wantsWeather && !bareCity) return null;
  const city = cityIn(said) || (bareCity ? said.trim().replace(/[?.!]+$/, "") : "") || arisSettings().ville || "";
  if (!city) {
    askedCity = Date.now();
    return reply(tr("Pour quelle ville ?", "For which city?"), {}, "curieux");
  }
  askedCity = 0;
  try {
    step(turn, `Je regarde la météo à ${city}.`, `Checking the weather in ${city}.`);
    const w = await weatherFor(city, en);
    if (!w) return reply(tr(`Je ne trouve pas la ville ${city}.`, `I can't find the city ${city}.`), {}, "desole");
    if (!dry) saveArisSettings({ ville: w.place }); // the last city asked for becomes the default one
    return reply(w.text);
  } catch {
    return reply(tr("Le service météo ne répond pas.", "The weather service is not answering."), {}, "desole");
  }
}

/** "Parle avec la voix de Will": the ElevenLabs voice of that name becomes Aris's voice, at once. */
async function switchVoice({ said, tr, dry, reply }) {
  const wanted = parseVoiceRequest(said);
  if (!wanted) return null;
  let voices;
  try {
    const r = await elevenFetch("/v1/voices");
    voices = (await r.json()).voices || [];
  } catch {
    return reply(
      tr("Je n'arrive pas à joindre les voix ElevenLabs.", "I can't reach the ElevenLabs voices."),
      {},
      "desole",
    );
  }
  const key = norm(wanted);
  const first = (v) => norm(String(v.name || "").split(/[\s-]/)[0]);
  const v = voices.find((x) => first(x) === key) || voices.find((x) => norm(String(x.name || "")).startsWith(key));
  if (!v)
    return reply(tr(`Je n'ai pas de voix qui s'appelle ${wanted}.`, `I have no voice called ${wanted}.`), {}, "desole");
  const name = String(v.name).split(/[\s-]/)[0];
  if (!dry) saveVoicePref({ voice: `elevenlabs:${v.voice_id}`, name });
  return reply(
    tr(`C'est fait, je parle maintenant avec la voix de ${name}.`, `Done, I now speak with ${name}'s voice.`),
    {
      voice: name,
    },
  );
}

/** "Remember that …" / "New rule: …": written down as is. */
function remember({ said, tr, reply }) {
  const saved = said ? rememberCommand(said) : null;
  return saved
    ? reply(
        saved.kind === "rule"
          ? tr(`Règle ajoutée : ${saved.text}`, `Rule added: ${saved.text}`)
          : tr(`C'est retenu : ${saved.text}`, `Noted: ${saved.text}`),
        {
          saved: saved.kind,
        },
      )
    : null;
}

/** Works out which agents the sentence is about, and what they are doing right now. Completes the turn. */
function findFocus(turn) {
  const { messages, roster, said, dry } = turn;
  // Follow-up question ("tell me more"): the previous question is searched too.
  const users = (Array.isArray(messages) ? messages : [])
    .filter((m) => m.role === "user")
    .map((m) => String(m.content));
  const follow =
    users.length > 1 &&
    (tokens(said).length < 3 ||
      /\b(encore|en dire plus|plus de d[ée]tails?|d[ée]veloppe|pr[ée]cise|continue|c['’ ]est[- ]à[- ]dire|et (pour|sur|ensuite))\b/i.test(
        said,
      ));
  const named = namedIn(said, roster);
  // "What is he doing?": with no name in the sentence, "he" is the agent just talked about.
  const tk = dry ? "dry" : "live";
  if (named.size) topics[tk] = { name: [...named.keys()][0], at: Date.now() };
  const topic =
    topics[tk] && Date.now() - topics[tk].at < 20 * 60_000 && roster.some((x) => x.name === topics[tk].name)
      ? topics[tk].name
      : null;
  let focus = named;
  if (!focus.size && topic) focus = new Map([[topic, roster.find((x) => x.name === topic).pseudo]]);
  if (
    !focus.size &&
    /(^|[^a-z])(il|elle|lui|ils|elles|eux|l agent|son|sa|ses|he|she|him|her|they|them|his)([^a-z]|$)/.test(
      norm(said).replace(/['’-]/g, " "),
    )
  )
    for (const m of (Array.isArray(messages) ? messages.slice(0, -1) : []).slice(-8).reverse()) {
      const f = namedIn(m.content, roster);
      if (f.size) {
        focus = f;
        break;
      }
    }
  // What these agents are doing right now, taken from the activity feed (requests received, commands run, replies).
  const ago = (ts) => {
    const sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
    return sec < 90 ? `${sec} s` : sec < 5400 ? `${Math.round(sec / 60)} min` : `${Math.round(sec / 3600)} h`;
  };
  const activity = [...focus.keys()].slice(0, 3).map((name) => {
    const ag = roster.find((x) => x.name === name);
    const items = feed
      .filter(
        (f) =>
          f.sessionId === ag?.sessionId &&
          ["demande", "commande", "fichier", "message", "reponse", "sous-agent", "tache"].includes(f.cat),
      )
      .slice(-8);
    // A reply is poorly summed up by its title ("[OK]"): its beginning is given instead.
    const line = (f) =>
      f.cat === "reponse"
        ? oneLine(f.body || f.title, 260)
        : f.cat === "demande"
          ? oneLine(f.body || f.title, 220)
          : oneLine(f.title, 150);
    return `${ag?.pseudo ?? name} :\n${items.map((f) => `- il y a ${ago(f.ts)}, ${f.cat} : ${line(f)}`).join("\n") || "- rien d'enregistré depuis l'ouverture de l'application"}`;
  });
  const prevUser = users.length > 1 ? flat(users[users.length - 2]) : "";
  Object.assign(turn, { users, follow, named, tk, topic, focus, activity, prevUser });
}

/** "Say that again": Aris repeats his last sentence. */
function repeatLast({ said, tr }) {
  const fewWords = said.trim().split(/\s+/).length <= 7;
  if (
    !fewWords ||
    !/^\W*(repete|redis|tu peux repeter|peux[- ]tu repeter|qu['’ ]?est[- ]ce que tu as dit|tu as dit quoi|repeat|say (that|it) again|what did you say|come again)/.test(
      norm(said).trim(),
    )
  )
    return null;
  const again = lastAris || tr("Je n'ai encore rien dit.", "I haven't said anything yet.");
  return { text: again, speech: again, ms: 0, loadMs: 0 };
}

/** "What did <agent> say?": the agent's latest reply, shown in full and summarized aloud. */
async function lastReplyOf(turn) {
  const { said, tr, roster, named, reply } = turn;
  if (
    !named.size ||
    !/(qu['’ ]?a dit|qu['’ ]?est[- ]ce qu['’ ]?a dit|qu['’ ]?a repondu|a dit quoi|derniere reponse|dernier message|what did .{1,40} say|latest (reply|answer)|last (reply|answer))/.test(
      norm(said),
    )
  )
    return null;
  const ag = roster.find((x) => x.name === [...named.keys()][0]);
  const last = ag && [...feed].reverse().find((f) => f.cat === "reponse" && f.sessionId === ag.sessionId);
  if (!last)
    return reply(
      tr(
        `Je n'ai pas de réponse récente de ${ag?.pseudo ?? "cet agent"}.`,
        `I have no recent reply from ${ag?.pseudo ?? "that agent"}.`,
      ),
      {},
      "desole",
    );
  step(turn, `Je regarde ce qu'a dit ${ag.pseudo}.`, `Checking what ${ag.pseudo} said.`);
  const short = await shortSpoken(said, last.body || last.title);
  const speech = `${ag.pseudo} ${tr("a dit", "said")} : ${short}`;
  logAris(said, speech);
  return { text: String(last.body || last.title), speech, ms: 0, loadMs: 0, from: ag.pseudo };
}

/** Send: done right away, without reading the message back. Only a send to three agents or more asks for a "yes". */
function deliver({ said, tr, dry, tk, prevUser, reply }, found) {
  const c = composeMessage(said, prevUser),
    who = found.map((x) => x.pseudo).join(tr(" et ", " and "));
  if (found.length >= 3) {
    pendingSend = { agents: found, text: c.text, said: c.said, at: Date.now() };
    return reply(
      tr(`J'envoie à ${found.length} agents. Tu confirmes ?`, `Sending to ${found.length} agents. Do you confirm?`),
      { pending: { to: found.map((x) => x.pseudo), text: c.text } },
      "curieux",
    );
  }
  const made = dry ? [] : found.map((ag) => addTaskFor(ag, c.text, c.said));
  if (!dry) {
    saveTasks();
    dispatchTasks();
  }
  if (found.length === 1) topics[tk] = { name: found[0].name, at: Date.now() };
  const spoken = tr(`C'est envoyé à ${who}.`, `Sent to ${who}.`);
  logAris(said, `${spoken} — ${c.text}`);
  // The chat shows what was sent; the voice does not read it back.
  return {
    text: `${spoken}\n\n> ${c.text}`,
    speech: spoken,
    sent: made.map((t) => t.id),
    to: found.map((x) => x.pseudo),
    message: c.text,
    ms: 0,
    loadMs: 0,
  };
}

/** "Mets Rd 1 dans le lab Sentinel": the agent moves to that lab, and walks there on the map. */
function moveAgent({ said, tr, roster, named, focus, reply }) {
  const m = parseMoveOrder(said);
  if (!m) return null;
  const words = ` ${m.lab.replace(/[^a-z0-9]+/g, " ")} `;
  const label = STUDIO_WORDS.find(([w]) => words.includes(` ${w} `))?.[1];
  const lab = CFG_STUDIOS.find((s) => s.label === label);
  if (!lab) return reply(tr("Dans quel lab ?", "Which lab?"), {}, "curieux");
  const names = named.size ? [...named.keys()] : [...focus.keys()];
  const agents = names.map((n) => roster.find((x) => x.name === n)).filter(Boolean);
  if (!agents.length) return reply(tr("Quel agent ?", "Which agent?"), {}, "curieux");
  const who = agents.map((x) => x.pseudo).join(tr(" et ", " and "));
  if (agents.every((x) => x.studioId === lab.id))
    return reply(tr(`${who} est déjà au lab ${lab.label}.`, `${who} is already in the ${lab.label} lab.`));
  return reply(
    tr(`${who} part au lab ${lab.label}.`, `${who} is heading to the ${lab.label} lab.`),
    { move: { agents: agents.map((x) => x.name), studio: lab.id } },
    "enjoue",
  );
}

/** A send order recognized directly in the sentence: no need for the model to decide. */
function directOrder(turn) {
  const { said, tr, roster, named, focus, reply } = turn;
  const sn = ` ${norm(said).replace(/['’]/g, " ")} `;
  const orders =
    /[^a-z](reveill|relanc|dis a |dis aux |dire a |dire aux |demande a |demande aux |demander a |demander aux |envoie a |envoie aux |envoie un message|envoyer a |transmets|transmettre|transmis|transf|previens|prevenir|confie |confier |ecris a |ecrire a |fais faire|fais passer|demande[- ]lui|dis[- ]lui|lui dire|lui dises|lui demander|lui demandes|pose[- ]lui|est[- ]ce qu il peut|peut[- ]il |qu il continue|qu il fasse|qu il me |qu il m |tell |ask |wake |notify |remind |send a message|message to |can he |can she )/.test(
      sn,
    );
  if (!orders || !roster.length) return null;
  const picked = new Map([...named.keys()].map((n) => [n, roster.find((x) => x.name === n)]));
  const st = STUDIO_WORDS.find(([w]) => sn.includes(w))?.[1];
  if (st && /[^a-z](tous|toutes|agents|equipe|studio|all|team|everyone)[^a-z]/.test(sn))
    roster.filter((x) => x.studio === st).forEach((x) => picked.set(x.name, x));
  else if (
    !picked.size &&
    /[^a-z](tous les agents|tout le monde|a tous|chaque agent|all agents|all the agents|everyone|everybody)[^a-z]/.test(
      sn,
    )
  )
    roster.forEach((x) => picked.set(x.name, x));
  // No name in the sentence ("ask him", "can he…"): it is the agent being talked about.
  if (!picked.size)
    for (const n of focus.keys())
      picked.set(
        n,
        roster.find((x) => x.name === n),
      );
  const found = [...picked.values()].filter(Boolean);
  if (!found.length) return reply(tr("À quel agent ?", "Which agent?"), {}, "curieux");
  return deliver(turn, found);
}

/**
 * Web search: asked for explicitly ("search the web for…") or a news question.
 * Returns { web } (null when no search was needed) or { response } when the turn ends here.
 */
async function webLookup(turn) {
  const { said, tr, dry, prevUser, reply } = turn;
  const q = ` ${norm(said).replace(/['’-]/g, " ")} `;
  const explicit =
    / (internet|sur le web|le web|sur le net|google|en ligne|search the web|search online|on the internet|on the web|look up) /.test(
      q,
    ) ||
    (/^ (cherche|recherche)( moi)? /.test(q) &&
      !/ (doc|docs|documentation|projet|agentic|campus|agent|agents|tache|taches) /.test(q) &&
      !STUDIO_WORDS.some(([w]) => q.includes(` ${w} `)));
  const news =
    / (actualite|actualites|actu|dernieres nouvelles|les nouvelles|quoi de neuf sur|news|latest on|headlines) /.test(q);
  if (!explicit && !news) return { web: null };
  if (!searchKey())
    return {
      response: reply(
        tr(
          "La recherche internet n'est pas encore configurée : il manque une clé Tavily ou Brave dans le fichier de réglages de la voix.",
          "Web search is not set up yet: a Tavily or Brave key is missing in the voice settings file.",
        ),
        {},
        "desole",
      ),
    };
  let query = flat(said)
    .replace(/^(ok|alors|aris)[ ,]+/i, "")
    .replace(/\b(cherche|recherche|trouve|regarde)(-| )?(moi)?\b/i, "")
    .replace(
      /\b(sur|dans) (internet|le web|le net|google)\b|\ben ligne\b|\b(search the web|search online|look up|on the (internet|web))\b/gi,
      "",
    )
    .replace(/\s+/g, " ")
    .replace(/^[ ,:]+|[ ,:?.!]+$/g, "");
  if (query.split(" ").length < 2 && prevUser) query = prevUser; // a bare "search the web": the question before
  let web;
  step(turn, news ? "Je regarde les dernières nouvelles." : "Je cherche sur internet.", "Searching the web.");
  try {
    web = dry ? [] : await webSearch(query, news);
  } catch (e) {
    return {
      response: reply(
        tr(`La recherche internet a échoué : ${e.message}.`, `Web search failed: ${e.message}.`),
        {},
        "desole",
      ),
    };
  }
  if (web && !web.length && !dry)
    return {
      response: reply(
        tr("Je n'ai rien trouvé sur internet pour cette demande.", "I found nothing on the web for that."),
        {},
        "desole",
      ),
    };
  return { web };
}

/** Everything else goes to the local model, which answers aloud and may decide to send a message to agents. */
async function askModel(turn, web) {
  const { messages, context, modelIn, roster, said, en, tr, voiced, users, follow, named, tk, topic, focus, activity } =
    turn;
  // Question about what an agent is doing: its live activity is enough, the documents (often older) would mislead.
  const statusOfAgent =
    focus.size > 0 &&
    activity.length > 0 &&
    /(fait|travaille|bosse|statut|status|en est|avance|occupe|ou on en est|on est ou|doing|working|up to)/.test(
      norm(said),
    );
  const hits =
    web || statusOfAgent
      ? []
      : said && context !== "(sans objet)"
        ? searchDocs(follow ? `${users[users.length - 2]} ${said}` : said)
        : [];
  // Aris says what he is checking before he answers, as an assistant at work would.
  if (!web) {
    const who = [...focus.values()][0];
    const q = norm(said);
    if (statusOfAgent && who) step(turn, `Je regarde où en est ${who}.`, `Checking on ${who}.`);
    else if (/(tache|taches|task|tasks|file d attente|queue)/.test(q))
      step(turn, "Je consulte les tâches.", "Checking the task list.");
    else if (/(agent|agents|campus|lab|labo|studio|session)/.test(q))
      step(turn, "Je fais le tour du campus.", "Checking the campus.");
    else if (hits.length) step(turn, "Je regarde dans la documentation.", "Looking through the docs.");
  }
  const system = systemPrompt({ en, roster, context, hits, web, activity, named, focus });
  const t0 = Date.now();
  const r = await fetch(`${OLLAMA}/api/chat`, {
    method: "POST",
    body: JSON.stringify({
      model: typeof modelIn === "string" && modelIn ? modelIn : activeModel(), // another model can be tried without changing the setting
      stream: false,
      think: false,
      keep_alive: KEEP,
      format: {
        type: "object",
        properties: {
          reponse: { type: "string" },
          ton: { type: "string", enum: ["neutre", "enjoue", "amuse", "desole", "curieux", "complice"] },
          action: { type: "string", enum: ["aucune", "envoyer", "chercher", "jouer", "images"] },
          agents: { type: "array", items: { type: "string" } },
          message: { type: "string" },
        },
        required: ["reponse", "ton", "action", "agents", "message"],
      },
      options: { ...gpuOptions(), temperature: 0.2, num_predict: 420, num_ctx: 16384 },
      messages: [
        { role: "system", content: system },
        ...(Array.isArray(messages) ? messages.slice(-20) : []).map((m, i, all) =>
          en && i === all.length - 1 && m.role === "user" ? { ...m, content: `${m.content}\n(Answer in English.)` } : m,
        ),
      ],
    }),
    signal: AbortSignal.timeout(120_000),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error ?? `Ollama a répondu ${r.status}`);
  let out = {};
  try {
    out = JSON.parse(String(d.message?.content ?? "{}"));
  } catch {
    out = { reponse: String(d.message?.content ?? "") };
  }
  // The model asks for a web search when the answer needs fresh or outside data: run it, then answer with it.
  if (out.action === "chercher" && !web && !turn.searched && searchKey() && !turn.dry) {
    turn.searched = true;
    step(turn, "Je vérifie sur internet.", "Checking online.");
    try {
      const found = await webSearch(String(out.message || said).slice(0, 300), false);
      if (found?.length) return askModel(turn, found);
    } catch {
      /* search failed: fall back to the answer the model already gave */
    }
  }
  // The director is never named nor quoted in the third person: Aris speaks to him.
  const dirName = DIRECTOR.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const direct = (t) =>
    en
      ? t
      : t
          .replace(new RegExp(`\\b(?:de|par) ${dirName}\\b`, "g"), (m) =>
            m.startsWith("par") ? "par toi" : "de ta part",
          )
          .replace(new RegExp(`\\s*,?\\s*${dirName}\\b`, "g"), "");
  const clean = (t) =>
    direct(
      String(t ?? "")
        .replace(/[*_#`]/g, "")
        .replace(/\s+[—–]\s+/g, ", ")
        .replace(/[—–]/g, "-")
        .replace(/\s+/g, " ")
        .trim(),
    );
  // Images and YouTube asked through the model: done for real, not only announced.
  const ask = String(out.message ?? "").trim();
  const wantsVideo = /vid[ée]o|clip|film|regarder|watch/i.test(said);
  if (out.action === "jouer" && ask) return play(turn, { query: ask, kind: wantsVideo ? "video" : "music" });
  if (out.action === "images" && ask)
    return showImages(turn, ask, DEFAULT_IMAGES, /photo/i.test(said) ? "photo" : "image");
  let text = clean(out.reponse);
  // Safety net: the model said "Je lance …" or "Je mets en pause" without choosing the action.
  if (
    out.action !== "envoyer" &&
    /musique|chanson|morceau|vid[ée]o|clip|youtube|[ée]couter|playlist|album|son\b|music|song/i.test(said)
  ) {
    const c = turn.screen.player ? claimedMediaCommand(text) : null;
    if (c) return turn.reply(tr(...MEDIA_REPLY[c]), { media: c });
    const p = claimedPlay(text);
    if (p) return play(turn, { query: p.query, kind: wantsVideo ? "video" : p.kind });
  }
  if (out.action === "envoyer") {
    let found = resolveAgents(Array.isArray(out.agents) ? out.agents : [], roster);
    if (!found.length) found = [...focus.keys()].map((n) => roster.find((x) => x.name === n)).filter(Boolean);
    if (found.length) return deliver(turn, found);
    text = tr("À quel agent ?", "Which agent?");
  }
  // With no current topic, the agent Aris just named (a single one) becomes the topic.
  if (!topic && !named.size) {
    const m = namedIn(text, roster);
    if (m.size === 1) topics[tk] = { name: [...m.keys()][0], at: Date.now() };
  }
  if (!text) text = "Je n'ai pas de réponse à cette question.";
  logAris(said, text);
  const tone = out.ton === "curieux" && !/\?\s*$/.test(text) ? "" : String(out.ton ?? ""); // "curieux" only holds for a question
  const sources = web?.length
    ? web.map((w) => ({ studio: "Internet", name: siteOf(w.url), title: w.title, url: w.url }))
    : hits.map((h) => ({ studio: h.studio, name: h.name, title: h.title }));
  return {
    text,
    speech: voiced(text, tone),
    tone,
    pending: null,
    promptTokens: d.prompt_eval_count,
    ms: Date.now() - t0,
    loadMs: Math.round((d.load_duration ?? 0) / 1e6),
    sources,
  };
}

// ───────────────────────── Images and YouTube ─────────────────────────
/** What the director likes to listen to, from his memory ("Je préfère la musique électronique."). */
function musicTaste() {
  const m = /musique\s+([\p{L}' -]{3,40}?)(?:[.,;\n]|$)/iu.exec(memoryForAris() || "");
  return m ? `musique ${m[1].trim()}` : "";
}

/** Finds a video or a music on YouTube and has the window play it. */
async function play(turn, { query, kind }) {
  const { tr, dry, en, reply } = turn;
  const q = query || musicTaste() || (en ? "top hits" : "hits du moment");
  if (dry) return reply(tr(`Je lance « ${q} ».`, `Playing "${q}".`));
  step(turn, "Je cherche sur YouTube.", "Looking on YouTube.");
  let videos;
  try {
    videos = await searchVideos(q, kind);
  } catch (e) {
    return reply(
      tr(`La recherche YouTube a échoué : ${e.message}.`, `The YouTube search failed: ${e.message}.`),
      {},
      "desole",
    );
  }
  if (!videos)
    return reply(
      tr(
        "Pour YouTube, il me faut une clé Tavily ou Brave dans le fichier de réglages de la voix.",
        "YouTube needs a Tavily or Brave key in the voice settings file.",
      ),
      {},
      "desole",
    );
  const ranked = rankVideos(q, videos, kind).slice(0, 5);
  if (!ranked.length)
    return reply(tr(`Je n'ai pas trouvé « ${q} » sur YouTube.`, `I couldn't find "${q}" on YouTube.`), {}, "desole");
  return reply(tr(`Je lance « ${ranked[0].title} ».`, `Playing "${ranked[0].title}".`), {
    play: { kind, videos: ranked },
  });
}

const MEDIA_REPLY = {
  pause: ["C'est en pause.", "Paused."],
  resume: ["Je reprends.", "Resuming."],
  restart: ["Je reprends du début.", "Starting over."],
  louder: ["Je monte le son.", "Turning it up."],
  quieter: ["Je baisse le son.", "Turning it down."],
  mute: ["Je coupe le son.", "Muted."],
  unmute: ["Je remets le son.", "Sound back on."],
};

/** "Mets la musique Get Lucky", "mets en pause", "monte le son". */
async function media(turn) {
  const { said, screen, tr, reply } = turn;
  if (screen.player) {
    const c = parseMediaCommand(said);
    if (c) return reply(tr(...MEDIA_REPLY[c]), { media: c });
  }
  const req = parseYoutubeRequest(said);
  return req ? play(turn, req) : null;
}

/** Searches images and has the window show them, each one numbered. */
async function showImages(turn, subject, count, noun) {
  const { tr, dry, reply } = turn;
  const what = noun === "photo" ? tr("photos", "photos") : tr("images", "images");
  if (dry) return reply(tr(`Voici des ${what} de ${subject}.`, `Here are some ${what} of ${subject}.`));
  step(turn, `Je cherche des ${what}.`, `Looking for ${what}.`);
  let items;
  try {
    items = await searchImages(subject, count + 3); // a few spares: some sites refuse to give their images
  } catch (e) {
    return reply(
      tr(`La recherche d'images a échoué : ${e.message}.`, `The image search failed: ${e.message}.`),
      {},
      "desole",
    );
  }
  if (!items)
    return reply(
      tr(
        "Pour les images, il me faut une clé Tavily dans le fichier de réglages de la voix.",
        "Images need a Tavily key in the voice settings file.",
      ),
      {},
      "desole",
    );
  if (!items.length)
    return reply(tr(`Je n'ai trouvé aucune image de ${subject}.`, `I found no image of ${subject}.`), {}, "desole");
  const n = Math.min(count, items.length);
  return reply(
    n === 1
      ? tr(`Voici une ${noun} de ${subject}.`, `Here is ${noun === "photo" ? "a photo" : "an image"} of ${subject}.`)
      : tr(`Voici des ${what} de ${subject}.`, `Here are some ${what} of ${subject}.`),
    { images: { query: subject, count, items } },
    "enjoue",
  );
}

/** "Montre-moi des photos de Lyon", "et les images ?", "ferme l'image 2", "agrandis la 1". */
async function images(turn) {
  const { said, screen, tr, reply, messages } = turn;
  if (screen.images > 0) {
    const c = parseImageCommand(said);
    if (c) {
      const list = (ns) => ns.join(tr(" et ", " and "));
      const text =
        c.action === "zoom"
          ? tr(`Voilà l'image ${c.which[0]} en grand.`, `Here is image ${c.which[0]}, full size.`)
          : c.which === "all"
            ? c.except?.length
              ? tr(`Je garde seulement ${list(c.except)}.`, `Keeping only ${list(c.except)}.`)
              : tr("C'est fermé.", "Closed.")
            : tr(
                `Je ferme ${c.which.length > 1 ? "les images" : "l'image"} ${list(c.which)}.`,
                `Closing ${list(c.which)}.`,
              );
      return reply(text, { imageCmd: c });
    }
  }
  const req = parseImageRequest(said);
  if (!req) return null;
  // "Et les images ?": the subject is the one just talked about.
  const before = (Array.isArray(messages) ? messages.slice(0, -1) : []).filter((m) => m.role === "user").pop();
  const subject = req.subject || subjectOf(flat(String(before?.content ?? ""))).slice(0, 120);
  if (!subject) return reply(tr("Des images de quoi ?", "Images of what?"), {}, "curieux");
  return showImages(turn, subject, req.count, req.noun);
}

/**
 * Answers one turn. `payload` is the body of POST /chat: { messages, context, agents, model, dry, lang }.
 * Returns the response body: at least { text, speech, ms, loadMs }.
 */
/** "Mauvaise réponse" / "bonne réponse": a verdict on the previous answer, kept for later review. */
function feedback({ said, tr, reply, dry }) {
  const f = parseFeedback(said);
  if (!f) return null;
  if (!dry) recordFeedback(f);
  return reply(tr("C'est noté.", "Noted."));
}

/** "Ouvre le navigateur", "ferme la vidéo": done by the window; Aris only confirms. */
function uiCommand({ said, tr, reply }) {
  const ui = parseUiCommand(said);
  if (!ui) return null;
  return reply(ui.open ? tr("C'est ouvert.", "Opened.") : tr("C'est fermé.", "Closed."), { ui });
}

/** One turn: the first step that applies answers. The step name is kept in the journal. */
async function answer(turn) {
  const early = [
    ["confirm", () => confirmPendingSend(turn)],
    ["feedback", () => feedback(turn)],
    ["images", () => images(turn)],
    ["media", () => media(turn)],
    ["ui", () => uiCommand(turn)],
    ["tools", () => personalAssistant(turn)],
    ["voice", () => switchVoice(turn)],
    ["remember", () => remember(turn)],
  ];
  for (const [step, run] of early) {
    const body = await run();
    if (body) return { step, body };
  }
  findFocus(turn);
  const direct = [
    ["repeat", () => repeatLast(turn)],
    ["last-reply", () => lastReplyOf(turn)],
    ["move", () => moveAgent(turn)],
    ["order", () => directOrder(turn)],
  ];
  for (const [step, run] of direct) {
    const body = await run();
    if (body) return { step, body };
  }
  const { web, response } = await webLookup(turn);
  if (response) return { step: "web", body: response };
  return { step: web ? "web" : "model", body: await askModel(turn, web) };
}

export async function chat(payload) {
  const turn = openTurn(payload);
  const { step, body } = await answer(turn);
  // Test runs leave no trace; real turns get an id the window can attach a verdict to.
  if (turn.dry || !turn.said) return body;
  return { ...body, turnId: recordTurn({ said: turn.said, lang: turn.en ? "en" : "fr", step, body }) };
}
