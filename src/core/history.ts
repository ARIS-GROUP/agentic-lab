import type { Snapshot } from "./types";
import { asStatus, type Status } from "./status";

export const HIST = 60; // samples kept for the charts (≈ 2 min)
export const MAX_EVENTS = 120;

/** Event actually observed since the app was opened (no made-up activity). */
export interface Ev {
  id: number;
  ts: number;
  sessionId: string;
  name: string;
  kind: "open" | "close" | "status" | "msg";
  status: Status;
  /** For a message between agents: recipient and text. */
  to?: string | null;
  text?: string;
}

export interface History {
  ts: number;
  primed: boolean;
  sysCpu: number[];
  sysMem: number[];
  cpu: Map<string, number[]>;
  last: Map<string, { name: string; status: Status }>;
  events: Ev[];
  seq: number;
}

const push = (a: number[], v: number) => {
  a.push(v);
  if (a.length > HIST) a.shift();
};

/** Merges a snapshot into the local history (charts + transition log). */
export function ingest(h: History, s: Snapshot) {
  if (s.ts <= h.ts) return;
  h.ts = s.ts;
  push(h.sysCpu, s.system.cpuPct);
  push(h.sysMem, s.system.memTotal ? (s.system.memUsed / s.system.memTotal) * 100 : 0);
  const seen = new Map<string, { name: string; status: Status }>();
  const ev = (sessionId: string, name: string, kind: Ev["kind"], status: Status) => {
    h.events.unshift({ id: ++h.seq, ts: s.ts, sessionId, name, kind, status });
    if (h.events.length > MAX_EVENTS) h.events.pop();
  };
  for (const x of s.sessions) {
    const name = x.agent ?? x.name ?? `Session ${x.sessionId.slice(0, 8)}`;
    const status = asStatus(x.status);
    seen.set(x.sessionId, { name, status });
    let c = h.cpu.get(x.sessionId);
    if (!c) h.cpu.set(x.sessionId, (c = []));
    push(c, x.proc?.cpuPct ?? 0);
    const prev = h.last.get(x.sessionId);
    if (!h.primed) continue;
    if (!prev) ev(x.sessionId, name, "open", status);
    else if (prev.status !== status) ev(x.sessionId, name, "status", status);
  }
  for (const [id, p] of h.last) {
    if (!seen.has(id)) {
      ev(id, p.name, "close", "unknown");
      h.cpu.delete(id);
    }
  }
  h.last = seen;
  h.primed = true;
}
