// Images and YouTube for Aris: what the director asks for, the search, and the remote images served to the window.
// The sentence parsers are pure; the searches send only the query to the search provider.
import crypto from "node:crypto";
import dns from "node:dns/promises";
import { isIP } from "node:net";
import { searchKey } from "./tools.mjs";

// ───────────────────────── Shared ─────────────────────────
/** Polite start and end of a sentence, ignored ("Aris, tu peux …", "…, s'il te plaît"). */
const LEAD =
  /^(?:(?:ok|bon|alors|et|aris|harris|harry|vas-y|allez|hey)[,\s]+)*(?:(?:est-ce que |est ce que )?(?:tu peux|tu pourrais|tu veux bien) |peux-tu |pourrais-tu )?/i;
const END = /(?:[,\s]+s['’]il te pla[iî]t|[,\s]+stp|[,\s]+merci)?[\s.!?]*$/i;
/** A web address or a site name: "ouvre youtube.com" is an order for the browser, not a search. */
const SITE = /\b(?:https?:\/\/|www\.)|\b[a-z0-9-]+\.(?:com|fr|org|net|io|dev|tv|be|ch|ca|app|co)\b/i;

const NUMBER_WORDS = {
  un: 1,
  une: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
};
const toNumber = (w) => NUMBER_WORDS[String(w).toLowerCase()] ?? Number(w);
const NUMBER = "\\d+|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix";

const clean = (said) =>
  String(said ?? "")
    .trim()
    .replace(END, "")
    .replace(/\s*[,;]\s*|\.\s+/g, " ")
    .replace(LEAD, "")
    .trim();

// ───────────────────────── YouTube ─────────────────────────
/** Play verb; `strong` is enough on its own ("joue Get Lucky"). */
const VERB =
  /^(?:(?<strong>(?:me |nous )?(?:joue|jouer|fais[- ]moi [ée]couter|fais jouer)|je veux (?:[ée]couter|voir|regarder)|j['’]aimerais (?:[ée]couter|voir|regarder)|play)|(?:me |nous )?(?:mets|mettre|lance|lancer|passe|passer|ouvre|ouvrir|trouve|trouver|cherche|chercher|[ée]coute|[ée]couter|regarde|regarder|put on))(?:-moi| moi)?\s+/i;
const MEDIA =
  /^(?:(?:la |le |l['’]|une |un |des |du |de la |de l['’]|cette |ce |some |a |the )?(?<noun>vid[ée]os?|clips?|musiques?|chansons?|sons?|morceaux?|titres?|albums?|playlists?|concerts?|music|song|video))(?:\s+(?:de |du |des |d['’]|intitul[ée]e? |qui s['’]appelle |by |of ))?\s*/i;
const MUSIC_NOUN = /^(musique|chanson|son|morceau|titre|album|playlist|music|song)/i;
/** "De ton choix", "ce que tu veux": Aris picks, with the director's taste when he gave one. */
const FREE_CHOICE =
  /^(?:(?:de |à )?(?:ton|votre|mon) choix|ce que tu veux|celle que tu veux|n['’]importe laquelle|n['’]importe quoi|au hasard|surprends[- ]moi|quelque chose|something|anything)$/i;

function cleanQuery(query) {
  const q = query.trim();
  if (FREE_CHOICE.test(q)) return "";
  return q
    .replace(
      /\s+(?:celle|celui|n['’]importe (?:laquelle|lequel|quoi)|au hasard|peu importe|comme tu veux|de ton choix|que tu veux|que tu pr[ée]f[èe]res)(?![\p{L}]).*$/iu,
      "",
    )
    .replace(/["«»“”]/g, "")
    .replace(/^(?:sur|about|à propos de)\s+/i, "")
    .trim();
}

/**
 * "Mets la musique Get Lucky", "lance la vidéo du dernier Squeezie sur YouTube", "joue Bohemian Rhapsody".
 * Returns { query, kind: "music" | "video" } ("" query: Aris picks), or null for any other sentence.
 */
export function parseYoutubeRequest(said) {
  let text = clean(said);
  if (SITE.test(text)) return null;
  const onYoutube = /(?<![\p{L}])you ?tube(?![\p{L}])/iu.test(text);
  text = text
    .replace(/\s+(?:sur|depuis|via|de|avec|on)\s+you ?tube(?![\p{L}])/giu, "")
    .replace(/\s*(?<![\p{L}])you ?tube(?![\p{L}])/giu, "")
    .trim();
  const verb = VERB.exec(text);
  if (!verb) return null;
  const rest = text.slice(verb[0].length);
  const media = MEDIA.exec(rest);
  const noun = media?.groups?.noun;
  // Without a media word or "on YouTube", only unambiguous verbs count ("lance une recherche" is not a play).
  if (!noun && !onYoutube && !verb.groups?.strong) return null;
  const raw = media ? rest.slice(media[0].length) : rest;
  const query = cleanQuery(raw);
  // "Mets la vidéo en pause", "passe la musique du bloc 1": an order for the player, not a title.
  if (/^(?:en |à |a )|(?<![\p{L}])(?:blocs?|pause|son|volume)(?![\p{L}])/iu.test(raw)) return null;
  if (query.length < 2 && !FREE_CHOICE.test(raw.trim())) return null;
  const kind = (noun && MUSIC_NOUN.test(noun)) || /[ée]cout|joue|fais jouer|play/i.test(verb[0]) ? "music" : "video";
  return { query, kind };
}

/**
 * A play the model announced without doing it ("Je lance la musique Get Lucky des Daft Punk."): what to play.
 * Returns { query, kind } or null.
 */
export function claimedPlay(reply) {
  const first = String(reply ?? "")
    .trim()
    .split("\n")[0];
  const m =
    /(?:^|[.!?]\s+)je (?:te )?(?:lance|mets|joue|passe)\s+(?:(?:la |une |le |un )?(?<noun>musique|chanson|morceau|titre|vid[ée]o|clip)\s+)?(?<query>[^.!?\n]{2,100}?)(?:\s+(?:pour toi|tout de suite|maintenant))?\s*[.!]?\s*$/imu.exec(
      first,
    );
  const query = m?.groups?.query?.trim();
  if (
    !query ||
    /^en\s|(?<![\p{L}])(?:blocs?|pause|son|volume|recherche|page|mode|lecture|message|t[aâ]che|agents?)(?![\p{L}])/iu.test(
      query,
    )
  )
    return null;
  return { query: cleanQuery(query), kind: /vid[ée]o|clip/i.test(m.groups.noun ?? "") ? "video" : "music" };
}

/** Orders for the player: only short sentences, and only when a video or a music is loaded. */
const COMMANDS = [
  [
    /^(?:mets|mettre)(?: la (?:vid[ée]o|musique|lecture|chanson))? en pause$|^pause(?: (?:la )?(?:vid[ée]o|musique|lecture|chanson))?$|^(?:pause|stop) (?:the )?(?:music|video)$/i,
    "pause",
  ],
  // "Continue" and "relance" alone mean something else to Aris (a follow-up, waking an agent): they need a noun.
  [
    /^(?:reprends|remets)(?: la (?:vid[ée]o|musique|lecture|chanson))?$|^(?:relance|continue) la (?:vid[ée]o|musique|lecture|chanson)$|^(?:resume|play)(?: the (?:music|video))?$/i,
    "resume",
  ],
  [
    /^(?:recommence|reprends du d[ée]but|relance du d[ée]but|remets au d[ée]but)(?: la (?:vid[ée]o|musique|chanson))?$/i,
    "restart",
  ],
  [
    /^(?:monte|augmente|mets plus fort)(?: (?:un peu|encore))?(?: le (?:son|volume))?(?: (?:un peu|encore))?$|^plus fort$|^(?:volume up|louder)$/i,
    "louder",
  ],
  [
    /^(?:baisse|diminue|mets moins fort)(?: (?:un peu|encore))?(?: le (?:son|volume))?(?: (?:un peu|encore))?$|^moins fort$|^(?:volume down|quieter)$/i,
    "quieter",
  ],
  [/^(?:coupe|enl[èe]ve) le son$|^(?:mets en )?(?:sourdine|muet)$|^mute$/i, "mute"],
  [/^(?:remets|r[ée]tablis|r[ée]active) le son$|^unmute$/i, "unmute"],
];

/** "Mets en pause", "reprends", "monte le son", "coupe le son": the player command, or null. */
export function parseMediaCommand(said) {
  const text = clean(said);
  if (text.length > 40) return null;
  return COMMANDS.find(([re]) => re.test(text))?.[1] ?? null;
}

/** A player action the model announced ("Je mets en pause.", "Je baisse le son."): the command, or null. */
export function claimedMediaCommand(reply) {
  const first = (
    String(reply ?? "")
      .trim()
      .split(/(?<=[.!?])\s+/)[0] ?? ""
  ).toLowerCase();
  if (!/^(?:je |j['’])/.test(first)) return null;
  const s = first.replace(/^(?:je |j['’])/, "");
  if (/^(?:mets|met)\b[^.!?]*\ben pause\b/.test(s)) return "pause";
  if (/^(?:reprends|relance)\s+(?:la )?(?:lecture|vid[ée]o|musique)/.test(s)) return "resume";
  if (/^(?:monte|augmente)\s+le\s+(?:son|volume)/.test(s)) return "louder";
  if (/^(?:baisse|diminue)\s+le\s+(?:son|volume)/.test(s)) return "quieter";
  if (/^coupe\s+le\s+son/.test(s)) return "mute";
  if (/^remets\s+le\s+son/.test(s)) return "unmute";
  return null;
}

/** Video id of a YouTube address (watch, youtu.be, shorts, embed, live), or null. */
export function youtubeId(url) {
  const m =
    /^https:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})(?![\w-])/i.exec(
      String(url ?? ""),
    );
  return m ? m[1] : null;
}

const words = (text) =>
  String(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !["des", "les", "une", "the", "and"].includes(w));
const MUSIC_TITLE = /official|officiel|audio|clip|music video|lyrics?|paroles|visualizer|\(feat|ft\./i;
const NOT_MUSIC =
  /facts?|interview|reaction|r[ée]action|review|critique|documentaire|documentary|explained|expliqu[ée]|tutorial|tuto|podcast|analyse|making of|behind the scenes|live stream|top \d+/i;

/**
 * Videos ranked best first: the title that takes up most words of the request; for a music, a real track
 * before a video about the artist. The window tries the next one when a video refuses to be embedded.
 */
export function rankVideos(query, videos, kind = "video") {
  const wanted = words(query);
  const score = (v) => {
    const title = new Set(words(v.title));
    let s = wanted.filter((w) => title.has(w)).length * 2;
    if (kind === "music") {
      if (MUSIC_TITLE.test(v.title)) s += 2;
      if (NOT_MUSIC.test(v.title)) s -= 4;
    }
    return s;
  };
  return videos
    .map((v, i) => ({ v, s: score(v), i }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.v);
}

/** YouTube videos for a query: [{ id, title }] (no duplicates), or null without a search key. */
export async function searchVideos(query, kind) {
  const k = searchKey();
  if (!k) return null;
  const q = kind === "music" ? `${query} official audio` : query;
  let results;
  if (k.provider === "tavily") {
    const r = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${k.key}` },
      body: JSON.stringify({ query: q, max_results: 8, search_depth: "basic", include_domains: ["youtube.com"] }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) throw new Error(`Tavily a répondu ${r.status}`);
    results = (await r.json()).results ?? [];
  } else {
    const u = new URL("https://api.search.brave.com/res/v1/web/search");
    u.search = new URLSearchParams({ q: `${q} site:youtube.com`, count: "8" }).toString();
    const r = await fetch(u, {
      headers: { Accept: "application/json", "X-Subscription-Token": k.key },
      signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) throw new Error(`Brave a répondu ${r.status}`);
    results = (await r.json()).web?.results ?? [];
  }
  const seen = new Set();
  const out = [];
  for (const x of results) {
    const id = youtubeId(String(x.url ?? ""));
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      title: String(x.title ?? "")
        .replace(/\s*[-–]\s*YouTube\s*$/i, "")
        .trim(),
    });
  }
  return out;
}

// ───────────────────────── Images ─────────────────────────
export const DEFAULT_IMAGES = 4;
export const MAX_IMAGES = 8;
const WANT =
  /^(?:(?:non|si|bon|mais)[,\s]+)*(?:je veux|je voudrais|j['’]aimerais|j['’]ai envie de|il me faut)(?: voir| avoir)?\s+/i;
const IMAGE_REQUEST = new RegExp(
  `^(?:(?:me |nous )?(?:montre|montrez|montrer|affiche|affichez|afficher|trouve|trouver|cherche|chercher|sors|sortir|donne|donner|envoie|mets|mettre|show(?: me)?|find(?: me)?)(?:-moi| moi)?\\s+)?(?:les |des |quelques |(${NUMBER}) )?(?:images?|photos?|illustrations?|pictures?)(?:\\s+(?:(?:de|du|des|d['’]|sur|à propos de|concernant|of|about)\\s+)?(.+))?$`,
  "i",
);

/**
 * "Montre-moi des images de la tour Eiffel", "6 photos de Nice", "et les images ?".
 * Returns { subject?, count, noun: "photo" | "image" } (no subject: the one just talked about), or null.
 */
export function parseImageRequest(said) {
  let text = clean(said);
  if (SITE.test(text)) return null;
  const wants = WANT.test(text);
  text = text
    .replace(WANT, "")
    .replace(/[,\s]+(?:pas|et non|mais pas|plutôt que)\s+(?:de |des |d['’]|du |les? |la |l['’]).*$/i, "")
    .replace(
      /[,\s]*(?:(?:tout )?en (?:bas|haut)|au (?:centre|milieu)|(?:à|a) (?:gauche|droite))(?:\s+(?:de l['’]|de|du)\s*(?:écran|ecran))?/gi,
      "",
    );
  const m = IMAGE_REQUEST.exec(text);
  if (!m) return null;
  // Without a verb ("des photos de Nice ?"): only a short request, never a remark ("les images de ce film étaient superbes").
  const verbless = !wants && !/^(?:me |nous )?(?:montr|affich|trouv|cherch|sor|donn|envoie|met|show|find)/i.test(text);
  if (
    verbless &&
    m[2] &&
    (m[2].split(/\s+/).length > 6 ||
      /(?<![\p{L}])(est|était|sont|étaient|ont|avait|avaient|sera|fait|font|was|were|is|are)(?![\p{L}])/iu.test(m[2]))
  )
    return null;
  const count = Math.min(MAX_IMAGES, Math.max(1, m[1] ? toNumber(m[1]) || DEFAULT_IMAGES : DEFAULT_IMAGES));
  const subject = m[2]?.trim();
  return { ...(subject && { subject }), count, noun: /photos?/i.test(m[0]) ? "photo" : "image" };
}

/**
 * The subject of a sentence, for "et les images ?" right after it: "Parle-moi de Lyon" → "Lyon".
 * Without a known opening, the sentence itself.
 */
export function subjectOf(sentence) {
  return clean(sentence)
    .replace(
      /^(?:parle[- ]moi|dis[- ]moi tout|raconte[- ]moi|explique[- ]moi|pr[ée]sente[- ]moi|c['’]est quoi|qu['’]est[- ]ce que c['’]est|que sais[- ]tu|tu connais|tell me about|what is|what's)\s+(?:(?:de |du |des |d['’]|sur |à propos de |about )\s*)?/i,
      "",
    )
    .replace(/\s*\?+$/, "")
    .trim();
}

/**
 * "Ferme les images", "ferme l'image 2", "agrandis la 1", "ferme tout sauf la 3": an order for the images panel,
 * only taken when images are shown. Returns { action: "close" | "zoom", which: "all" | number[], except? } or null.
 */
export function parseImageCommand(said) {
  const text = clean(said).toLowerCase();
  if (text.length > 70 || /(?<![\p{L}])(?:ne |n['’])/iu.test(text)) return null;
  const verb =
    /^(ferm|masqu|cach|enl[eè]v|retir|supprim|effac|vir|close|hide)\p{L}*|^(agrandi|a grandi|zoom|mets en grand|affiche en grand|ouvre|open|show)\p{L}*/iu.exec(
      text,
    );
  if (!verb) return null;
  const action = verb[1] ? "close" : "zoom";
  const rest = text.slice(verb[0].length).replace(/^[-\s]*(?:moi|les|la|le|l['’])?\s*/, "");
  const except = [];
  const body = rest.replace(new RegExp(`\\s*(?:sauf|à part|except)\\s+(.*)$`, "i"), (_m, list) => {
    for (const w of list.match(new RegExp(`(?<![\\p{L}\\d])(?:${NUMBER})(?![\\p{L}\\d])`, "giu")) ?? [])
      except.push(toNumber(w));
    return "";
  });
  const nums = [...body.matchAll(new RegExp(`(?<![\\p{L}\\d])(${NUMBER})(?![\\p{L}\\d])`, "giu"))]
    .map((x) => toNumber(x[1]))
    .filter((n) => Number.isInteger(n) && n > 0 && n <= MAX_IMAGES);
  const aboutImages = /(?<![\p{L}])(?:images?|photos?|blocs?|pictures?|tout|toutes|tous)(?![\p{L}])/iu.test(body);
  if (!nums.length && !aboutImages) return null;
  // Words other than the images, their numbers and small fillers: not an order for the panel.
  const leftover = body
    .replace(new RegExp(`(?<![\\p{L}\\d])(${NUMBER})(?![\\p{L}\\d])`, "giu"), " ")
    .replace(
      /(?<![\p{L}])(?:les|la|le|l['’]?|des|tout|toutes?|tous|images?|photos?|blocs?|pictures?|num[ée]ros?|n°|et|puis|aussi|sur|en grand|maintenant|the|all|and)(?![\p{L}])/giu,
      " ",
    )
    .trim();
  if (leftover) return null;
  if (action === "zoom" && nums.length !== 1) return null;
  return { action, which: nums.length ? [...new Set(nums)] : "all", ...(except.length && { except }) };
}

/** Remote images found by the relay, served to the window by an opaque id: nothing else can be fetched. */
const found = new Map(); // id → url
const FOUND_MAX = 200;

/** Images for a query: [{ id, caption }], or null without a Tavily key (Brave has no image search here). */
export async function searchImages(query, count) {
  const k = searchKey();
  if (!k || k.provider !== "tavily") return null;
  const r = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${k.key}` },
    body: JSON.stringify({
      query,
      max_results: 3,
      search_depth: "basic",
      include_images: true,
      include_image_descriptions: true,
      include_answer: false,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) throw new Error(`Tavily a répondu ${r.status}`);
  const out = [];
  for (const img of (await r.json()).images ?? []) {
    const url = typeof img === "string" ? img : img?.url;
    if (!url || !/^https:\/\//i.test(url) || /\.svg(?:$|\?)/i.test(url) || out.some((x) => x.url === url)) continue;
    const caption = typeof img === "string" ? "" : String(img.description ?? "").slice(0, 200);
    out.push({ url, caption });
    if (out.length >= count) break;
  }
  return out.map(({ url, caption }) => {
    const id = crypto.randomBytes(9).toString("base64url");
    found.set(id, url);
    if (found.size > FOUND_MAX) found.delete(found.keys().next().value);
    return { id, caption };
  });
}

/** Private, local or link-local address: never contacted for an address that came from the internet. */
export function isPrivateHost(host) {
  const name = String(host)
    .replace(/^\[|\]$/g, "")
    .toLowerCase();
  if (name === "localhost" || name.endsWith(".localhost") || name.endsWith(".local") || name.endsWith(".internal"))
    return true;
  const v = isIP(name);
  if (v === 4) {
    const [a, b] = name.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  if (v === 6) return name === "::1" || name === "::" || /^(fc|fd|fe8|fe9|fea|feb|::ffff:)/.test(name);
  return false;
}

/** HTTPS, no credentials, public host: by its name and by every address it resolves to. */
async function checkUrl(raw) {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || isPrivateHost(url.hostname))
    throw new Error("adresse refusée");
  if (!isIP(url.hostname.replace(/^\[|\]$/g, ""))) {
    const addrs = await dns.lookup(url.hostname, { all: true });
    if (!addrs.length || addrs.some((a) => isPrivateHost(a.address))) throw new Error("adresse refusée");
  }
  return url;
}

const IMAGE_TYPE = /^image\/(jpeg|png|webp|gif|avif)$/;
const MAX_BYTES = 5 * 1024 * 1024;
const cache = new Map(); // id → { type, data }

/**
 * A found image, downloaded for the window: { type, data } or null. Public HTTPS only, every redirect checked,
 * type and size checked (SVG refused: it is a document, not an image).
 */
export async function remoteImage(id) {
  const hit = cache.get(id);
  if (hit) return hit;
  const raw = found.get(String(id ?? ""));
  if (!raw) return null;
  try {
    let url = await checkUrl(raw);
    let res = null;
    for (let hop = 0; hop <= 3; hop++) {
      res = await fetch(url, {
        redirect: "manual",
        headers: { Accept: "image/avif,image/webp,image/png,image/jpeg,image/gif", "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(10_000),
      });
      const loc = res.headers.get("location");
      if (res.status < 300 || res.status >= 400 || !loc) break;
      url = await checkUrl(new URL(loc, url).toString());
      res = null;
    }
    if (!res?.ok || !res.body) return null;
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!IMAGE_TYPE.test(type) || Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return null;
    const chunks = [];
    let size = 0;
    for await (const c of res.body) {
      size += c.byteLength;
      if (size > MAX_BYTES) return null;
      chunks.push(c);
    }
    const out = { type, data: Buffer.concat(chunks) };
    cache.set(id, out);
    if (cache.size > 24) cache.delete(cache.keys().next().value);
    return out;
  } catch {
    return null;
  }
}

/** "une photo", "deux images", "6 photos". */
export function countWords(n, noun, en = false) {
  if (en) return `${n} ${noun === "photo" ? "photo" : "image"}${n > 1 ? "s" : ""}`;
  const small = ["", "une", "deux", "trois", "quatre", "cinq", "six", "sept", "huit"];
  return `${small[n] ?? n} ${noun}${n > 1 ? "s" : ""}`;
}
