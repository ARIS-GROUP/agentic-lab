// Mirror of the Rust types (src-tauri/src/model.rs).
export interface ProcStats {
  workingSet: number;
  privateBytes: number;
  cpuPct: number;
}

export interface SessionInfo {
  sessionId: string;
  pid: number;
  name: string | null;
  nameSource: string | null;
  agent: string | null;
  cwd: string | null;
  kind: string | null;
  entrypoint: string | null;
  status: string | null;
  statusSince: number | null;
  startedAt: number | null;
  version: string | null;
  identityVerified: boolean;
  proc: ProcStats | null;
}

export interface SystemSample {
  memTotal: number;
  memAvailable: number;
  memUsed: number;
  cpuPct: number;
  cpuCount: number;
  appPrivateBytes: number;
  appCpuPct: number;
  appProcessCount: number;
}

export interface Snapshot {
  ts: number;
  sessions: SessionInfo[];
  system: SystemSample;
  unattributed: { pid: number; name: string; workingSet: number }[];
  health: {
    registry: "ok" | "missing" | "error";
    registryDetail: string | null;
    registryDir: string;
    staleEntries: number;
  };
}

/** An agent as seen by the scene and the UI. Independent of the data source. */
export interface AgentView {
  key: string;
  sessionId: string;
  /** Displayed nickname (free text, spaces allowed): chosen by the agent or the director, otherwise derived from the session name. */
  displayName: string;
  /** Nickname stored in Agentic Mem ("" = default nickname). */
  surname: string;
  /** Code name: the Claude Code session name. */
  codeName: string;
  /** The agent can be used by studios other than its own. */
  shared: boolean;
  /** Reliable name (chosen by the user, or an --agent agent) as opposed to a generic derived name. */
  identityCertain: boolean;
  /** Key for manual assignments (studio / job): survives session restarts. */
  identity: string;
  /** Effective studio (manual choice, otherwise detection) and detected studio. */
  studio: string;
  studioAuto: string;
  /** Effective job (manual choice, otherwise detection) and detected job. */
  job: string;
  jobAuto: string;
  project: string;
  status: "busy" | "idle" | "waiting" | "unknown";
  rawStatus: string | null;
  session: SessionInfo;
}
