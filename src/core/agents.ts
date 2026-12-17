import { t } from "../i18n";
import type { AgentView, SessionInfo } from "./types";
import { FREELANCE, JOBS, STUDIOS, jobById, studioById } from "./studios";
import { pseudoOf, type Pseudos } from "./pseudos";
import { appConfig } from "./config";

const basename = (p: string | null) => (p ? (p.split(/[\\/]/).filter(Boolean).pop() ?? p) : "-");

/** Manual assignments, keyed by agent identity. Missing entry = automatic detection. */
export type Identity = { studio?: string; job?: string; name?: string; shared?: string };
export type Overrides = Record<string, Identity>;

const STORE_KEY = "agenticlab.assignments.v1";

export function loadOverrides(): Overrides {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

export function saveOverrides(o: Overrides) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(o));
  } catch {
    /* storage unavailable: the choices still apply for the current session */
  }
}

/** Detected studio: code-name prefix first, then working directory, then session name. */
function detectStudio(s: SessionInfo): string {
  // The code-name prefix wins (leading emoji or decoration ignored): "game-app" belongs to the "game-" studio.
  const code = (s.agent ?? s.name ?? "").toLowerCase().replace(/^[^a-z0-9]+/, "");
  for (const d of STUDIOS) if (d.prefix && code.startsWith(d.prefix)) return d.id;
  for (const d of STUDIOS) if (d.match && s.cwd && d.match.test(s.cwd)) return d.id;
  for (const d of STUDIOS) if (d.match && s.name && d.match.test(s.name)) return d.id;
  return FREELANCE.id;
}

function detectJob(name: string): string {
  return (JOBS.find((j) => j.match?.test(name)) ?? jobById("general")).id;
}

/** Builds the agent views. Stable key = logical identity (agent / user-chosen name), otherwise the session. */
export function toAgentViews(sessions: SessionInfo[], overrides: Overrides = {}, pseudos: Pseudos = {}): AgentView[] {
  const used = new Map<string, number>();
  return sessions
    .filter((s) => !/agenticlab-relay/i.test(s.cwd ?? ""))
    .map((s) => {
      const userName = s.nameSource === "user" ? s.name : null;
      const certain = !!(s.agent || userName);
      const displayName = s.agent ?? userName ?? s.name ?? `Session ${s.sessionId.slice(0, 8)}`;
      let key = s.agent ?? userName ?? `session:${s.sessionId}`;
      const n = (used.get(key) ?? 0) + 1;
      used.set(key, n);
      if (n > 1) key = `${key}#${n}`;
      const st = s.status === "busy" || s.status === "idle" || s.status === "waiting" ? s.status : "unknown";
      const identity = s.agent ?? s.name ?? `session:${s.sessionId}`;
      const ov = overrides[identity] ?? {};
      // A studio set in the configuration file counts as detected; a choice made in the window still wins.
      const placed = appConfig.placements[identity.toLowerCase()];
      const studioAuto = placed ? studioById(placed).id : detectStudio(s);
      const jobAuto = detectJob(displayName);
      return {
        key,
        sessionId: s.sessionId,
        displayName: pseudoOf(pseudos, displayName),
        surname: pseudos[displayName] ?? "",
        codeName: displayName,
        shared: !!ov.shared,
        identityCertain: certain,
        identity,
        studio: ov.studio ? studioById(ov.studio).id : studioAuto,
        studioAuto,
        job: ov.job ? jobById(ov.job).id : jobAuto,
        jobAuto,
        project: basename(s.cwd),
        status: st,
        rawStatus: s.status,
        session: s,
      };
    });
}

export const STATUS_LABEL: Record<AgentView["status"], string> = {
  busy: t("Occupé"),
  idle: t("Disponible"),
  waiting: t("En attente"),
  unknown: t("Inconnu"),
};

export const STATUS_COLOR: Record<AgentView["status"], string> = {
  busy: "#4c90f0",
  idle: "#32a467",
  waiting: "#ec9a3c",
  unknown: "#6d7682",
};

export const fmtBytes = (b: number) =>
  b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} Go` : `${Math.round(b / 1024 ** 2)} Mo`;

export function fmtAgo(ms: number | null, now: number) {
  if (!ms) return "-";
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  return `${Math.floor(s / 86400)} j`;
}
