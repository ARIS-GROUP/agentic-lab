// Studios and jobs. Default studios and the job list are defined here; everything else derives from them.

export type Decor = "arcade" | "bunker" | "lab" | "lounge";
export type Prop = "none" | "rack" | "easel" | "books" | "flask" | "board" | "rig" | "device";

export interface StudioDef {
  id: string;
  label: string;
  tagline: string;
  /** Matches the studio in the session's working directory (then, failing that, in its name). */
  match: RegExp | null;
  /** Code-name prefix: an agent named "game-…" always belongs to that studio, whatever its directory. */
  prefix: string | null;
  accent: number;
  floor: [number, number];
  wall: number;
  desk: number;
  decor: Decor;
}

/** Default studios, used until the local configuration (agenticlab.config.json) is loaded. */
export const STUDIOS: StudioDef[] = [
  {
    id: "game",
    label: "Game Studio",
    tagline: "Game development",
    match: /game/i,
    prefix: "game-",
    accent: 0xff9f43,
    floor: [0x2a2140, 0x2f2548],
    wall: 0x3a2d5c,
    desk: 0x8a5a3c,
    decor: "arcade",
  },
  {
    id: "platform",
    label: "Platform",
    tagline: "Backend & infrastructure",
    match: /platform|backend/i,
    prefix: "platform-",
    accent: 0x6fe38f,
    floor: [0x1c2622, 0x202b26],
    wall: 0x2c3a33,
    desk: 0x48544c,
    decor: "bunker",
  },
  {
    id: "research",
    label: "Research Lab",
    tagline: "Research & development",
    match: /research|lab/i,
    prefix: "research-",
    accent: 0x5fd4ff,
    floor: [0x18222f, 0x1c2836],
    wall: 0x2b3a4d,
    desk: 0x7f93a8,
    decor: "lab",
  },
];

/** Fallback studio for sessions that no rule matches (only shown when occupied). */
export const FREELANCE: StudioDef = {
  id: "other",
  label: "Indépendants",
  tagline: "Sessions hors studio",
  match: null,
  prefix: null,
  accent: 0xa9b4c8,
  floor: [0x1a1f2b, 0x1d2330],
  wall: 0x2b3242,
  desk: 0x8a6a4f,
  decor: "lounge",
};

export const ALL_STUDIOS = [...STUDIOS, FREELANCE];

/** Studio as written in agenticlab.config.json: colours are "#rrggbb" strings, `match` is a regular expression source. */
export interface StudioConfig {
  id: string;
  label: string;
  tagline?: string;
  match?: string | null;
  prefix?: string | null;
  accent?: string;
  floor?: [string, string];
  wall?: string;
  desk?: string;
  decor?: Decor;
}
const hexNum = (v: string | undefined, fallback: number) =>
  v && /^#[0-9a-f]{6}$/i.test(v) ? parseInt(v.slice(1), 16) : fallback;

/** Replaces the studio list in place (both arrays keep their identity, so every importer sees the new list). */
export function applyStudios(list: StudioConfig[]) {
  const defs = list
    .filter((c) => c && c.id && c.label && c.id !== FREELANCE.id)
    .map((c, i): StudioDef => {
      const base = STUDIOS[i % Math.max(1, STUDIOS.length)] ?? FREELANCE;
      let match: RegExp | null = null;
      try {
        match = c.match ? new RegExp(c.match, "i") : null;
      } catch {
        match = null; // invalid expression in the configuration: the studio is matched by prefix only
      }
      return {
        id: c.id,
        label: c.label,
        tagline: c.tagline ?? "",
        match,
        prefix: c.prefix ?? null,
        accent: hexNum(c.accent, base.accent),
        floor: [hexNum(c.floor?.[0], base.floor[0]), hexNum(c.floor?.[1], base.floor[1])],
        wall: hexNum(c.wall, base.wall),
        desk: hexNum(c.desk, base.desk),
        decor: c.decor ?? base.decor,
      };
    });
  if (!defs.length) return;
  STUDIOS.splice(0, STUDIOS.length, ...defs);
  ALL_STUDIOS.splice(0, ALL_STUDIOS.length, ...STUDIOS, FREELANCE);
}
export const studioById = (id: string) => ALL_STUDIOS.find((s) => s.id === id) ?? FREELANCE;

export interface JobDef {
  id: string;
  label: string;
  icon: string;
  shirt: number;
  prop: Prop;
  /** Matches the job in the session name. Array order decides which job wins. */
  match: RegExp | null;
}

export const JOBS: JobDef[] = [
  {
    id: "lead",
    label: "Coordination",
    icon: "🧭",
    shirt: 0xe0b040,
    prop: "board",
    match: /leader|lead\b|chef|direct(eu|o)r|flowmaster$/i,
  },
  {
    id: "platform",
    label: "Plateforme",
    icon: "🛠️",
    shirt: 0x4f8f8a,
    prop: "rack",
    match: /platform|plateforme|infra|devops/i,
  },
  { id: "backend", label: "Backend", icon: "🗄️", shirt: 0x3f5fbf, prop: "rack", match: /back|\bapi\b|serveur|server/i },
  { id: "security", label: "Sécurité", icon: "🛡️", shirt: 0x2e3440, prop: "rack", match: /secu|cyber|ultra/i },
  { id: "physanim", label: "Physique & animation", icon: "🏃", shirt: 0xd9603b, prop: "rig", match: /phys|anim/i },
  {
    id: "redac",
    label: "Rédaction",
    icon: "✍️",
    shirt: 0xc9a27a,
    prop: "books",
    match: /redac|rédac|writer|\bdocs?\b|narrat/i,
  },
  {
    id: "research",
    label: "Recherche",
    icon: "🔬",
    shirt: 0xe6edf5,
    prop: "flask",
    match: /r&d|\brnd\b|research|recherche|veille/i,
  },
  {
    id: "design",
    label: "Design & art",
    icon: "🎨",
    shirt: 0xb07cf0,
    prop: "easel",
    match: /design|artist|\bart\b|visuel|\bui\b|\bux\b/i,
  },
  { id: "qa", label: "Tests & QA", icon: "🧪", shirt: 0x7fbf4f, prop: "device", match: /\btests?\b|\bqa\b/i },
  { id: "app", label: "Application", icon: "📱", shirt: 0x5b7cfa, prop: "device", match: /app|front|client|launcher/i },
  { id: "general", label: "Polyvalent", icon: "💼", shirt: 0x6b7890, prop: "none", match: null },
];

export const jobById = (id: string) => JOBS.find((j) => j.id === id) ?? JOBS[JOBS.length - 1];

export const hexCss = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
