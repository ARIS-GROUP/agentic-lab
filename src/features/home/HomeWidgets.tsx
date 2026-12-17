import { t, locale } from "../../i18n";
import type { AgentView, SystemSample } from "../../core/types";
import { STATUS_COLOR, fmtBytes } from "../../core/agents";
import { hexCss } from "../../core/studios";
import { countStatus } from "../../core/status";
import type { Group } from "../../core/groups";
import type { History } from "../../core/history";
import { TASK_LABEL, type Task } from "../tasks/Tasks";
import { useEffect, useState } from "react";
import { useClockPrefs, type ClockPrefs } from "./clockPrefs";
import { useMachinePrefs } from "./machinePrefs";

type CampusTab = "overview" | "studios" | "tasks";
const TAB_KEY = "agenticlab.home.campus-tab.v1";

/** Left column of the home view: one card with tabs (overview, studios, open tasks). */
export function CampusWidgets({
  agents,
  busyCount,
  waitCount,
  groups,
  openTasks,
}: {
  agents: AgentView[];
  busyCount: number;
  waitCount: number;
  groups: Group[];
  openTasks: Task[];
}) {
  const [tab, setTab] = useState<CampusTab>(() => (localStorage.getItem(TAB_KEY) as CampusTab) || "overview");
  const pick = (next: CampusTab) => {
    localStorage.setItem(TAB_KEY, next);
    setTab(next);
  };
  const tabs: { id: CampusTab; label: string; n: number }[] = [
    { id: "overview", label: "Campus", n: agents.length },
    { id: "studios", label: "Labs", n: groups.length },
    { id: "tasks", label: t("Tâches"), n: openTasks.length },
  ];
  return (
    <div className="widgets" data-side="left">
      <section className="widget widget-campus">
        <header className="widget-head">
          <span className="widget-title">Campus</span>
          <span className="widget-live" aria-label={t("En direct")} />
        </header>
        <nav className="widget-tabs" role="tablist" aria-label="Campus">
          {tabs.map((tb) => (
            <button
              key={tb.id}
              role="tab"
              aria-selected={tab === tb.id}
              className={tab === tb.id ? "on" : ""}
              onClick={() => pick(tb.id)}
            >
              {tb.label}
              <span className="mono">{tb.n}</span>
            </button>
          ))}
        </nav>
        <div className="widget-pane" role="tabpanel">
          {tab === "overview" ? (
            <Overview agents={agents} busy={busyCount} waiting={waitCount} />
          ) : tab === "studios" ? (
            <Studios groups={groups} />
          ) : (
            <Tasks tasks={openTasks} />
          )}
        </div>
      </section>
    </div>
  );
}

/** Agents by state: a ring with the total in its middle, then each state. */
function Overview({ agents, busy, waiting }: { agents: AgentView[]; busy: number; waiting: number }) {
  const idle = countStatus(agents, "idle");
  const other = Math.max(0, agents.length - busy - waiting - idle);
  const states = [
    { id: "busy", n: busy, label: busy > 1 ? t("occupés") : t("occupé"), color: STATUS_COLOR.busy },
    { id: "waiting", n: waiting, label: t("en attente"), color: STATUS_COLOR.waiting },
    { id: "idle", n: idle, label: idle > 1 ? t("disponibles") : t("disponible"), color: STATUS_COLOR.idle },
    { id: "unknown", n: other, label: t("inconnu"), color: STATUS_COLOR.unknown },
  ];
  const total = Math.max(1, agents.length);
  const R = 40,
    C = 2 * Math.PI * R;
  let at = 0;
  return (
    <div className="campus-overview">
      <svg className="campus-ring" viewBox="0 0 100 100" aria-hidden>
        <circle cx="50" cy="50" r={R} className="ring-track" />
        {states.map((s) => {
          if (!s.n) return null;
          const len = (s.n / total) * C;
          const gap = agents.length > 1 && s.n < agents.length ? 2 : 0;
          const el = (
            <circle
              key={s.id}
              cx="50"
              cy="50"
              r={R}
              className="ring-seg"
              stroke={s.color}
              strokeDasharray={`${Math.max(0, len - gap)} ${C}`}
              strokeDashoffset={-at}
            />
          );
          at += len;
          return el;
        })}
      </svg>
      <div className="campus-total">
        <b>{agents.length}</b>
        <span>{agents.length > 1 ? t("agents ouverts") : t("agent ouvert")}</span>
      </div>
      <ul className="campus-states">
        {states
          .filter((s) => s.n || s.id !== "unknown")
          .map((s) => (
            <li key={s.id}>
              <i style={{ background: s.color }} />
              <span>{s.label}</span>
              <b className="mono">{s.n}</b>
            </li>
          ))}
      </ul>
    </div>
  );
}

/** Each studio: its agents, split by state in one bar. */
function Studios({ groups }: { groups: Group[] }) {
  if (!groups.length) return <p className="widget-empty">{t("Aucun lab.")}</p>;
  return (
    <ul className="studio-list">
      {groups.map(({ def, all }) => {
        const busy = countStatus(all, "busy"),
          waiting = countStatus(all, "waiting");
        const n = Math.max(1, all.length);
        return (
          <li key={def.id} style={{ "--st": hexCss(def.accent) } as React.CSSProperties}>
            <span className="studio-badge" aria-hidden>
              {def.label.slice(0, 1)}
            </span>
            <span className="studio-body">
              <span className="studio-line">
                <span className="studio-name">{def.label}</span>
                <b className="mono">{all.length}</b>
              </span>
              <span className="studio-bar">
                <i style={{ flexGrow: busy / n, background: STATUS_COLOR.busy }} />
                <i style={{ flexGrow: waiting / n, background: STATUS_COLOR.waiting }} />
                <i style={{ flexGrow: (all.length - busy - waiting) / n, background: "rgb(var(--a-ink) / 0.14)" }} />
              </span>
              <span className="studio-meta">
                {busy > 1
                  ? t("{busy} occupés · {waiting} en attente", { busy, waiting })
                  : t("{busy} occupé · {waiting} en attente", { busy, waiting })}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Open tasks: where each one stands, who it is for, what was asked. */
function Tasks({ tasks }: { tasks: Task[] }) {
  if (!tasks.length) return <p className="widget-empty">{t("Aucune tâche en cours.")}</p>;
  return (
    <ul className="widget-tasks">
      {tasks.slice(-5).map((tk) => (
        <li key={tk.id} title={tk.text} data-status={tk.status}>
          <span className="task-line">
            <span className="task-who mono">{tk.alias}</span>
            <span className="task-st">{TASK_LABEL[tk.status]}</span>
          </span>
          <span className="task-text">{tk.text}</span>
        </li>
      ))}
    </ul>
  );
}

interface MachineDetails {
  cpu: { name: string; threads: number };
  gpu: { name: string; util: number; memUsed: number; memTotal: number; temp: number; power: number } | null;
  disks: { name: string; used: number; total: number }[];
  uptime: number;
}

/** Detailed readings of the machine (graphics card, drives, uptime), asked to the relay every 2 seconds. */
function useMachine() {
  const [m, setM] = useState<MachineDetails | null>(null);
  useEffect(() => {
    let alive = true;
    const tick = () =>
      fetch("/__agenticlab/voice/machine")
        .then((r) => (r.ok ? r.json() : null))
        .then((d: MachineDetails | null) => {
          if (!alive || !d) return;
          setM(d);
        })
        .catch(() => {});
    tick();
    const id = setInterval(tick, 2000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return m;
}

const uptimeText = (sec: number) => {
  const h = Math.floor(sec / 3600),
    min = Math.floor((sec % 3600) / 60);
  return h >= 24
    ? t("{d} j {h} h", { d: Math.floor(h / 24), h: h % 24 })
    : h
      ? `${h} h ${String(min).padStart(2, "0")}`
      : `${min} min`;
};

/** Right column of the home view: clock and machine load. */
export function SystemWidgets({
  now,
  sys,
  hist: _hist,
  memPct,
}: {
  now: number;
  sys: SystemSample | undefined;
  hist: History;
  memPct: number;
}) {
  const prefs = useClockPrefs();
  const m = useMachine();
  const show = useMachinePrefs();
  const cpu = sys?.cpuPct ?? 0;
  const g = m?.gpu;
  return (
    <div className="widgets" data-side="right">
      <ClockWidget now={now} prefs={prefs} />
      <section className="widget widget-machine">
        <header className="widget-head">
          <span className="widget-title">{t("Machine")}</span>
          <span className="widget-live" aria-label={t("En direct")} />
        </header>
        <ul className="eq-rows">
          <EqRow label={t("Processeur")} value={sys ? `${cpu.toFixed(0)} %` : "-"} pct={cpu} />
          <EqRow
            label={t("Mémoire")}
            value={sys ? `${memPct.toFixed(0)} %` : "-"}
            tip={sys ? `${fmtBytes(sys.memUsed)} / ${fmtBytes(sys.memTotal)}` : ""}
            pct={memPct}
          />
          {g && show.gpu && (
            <>
              <EqRow label={t("Carte graphique")} value={`${g.util} %`} tip={g.name} pct={g.util} />
              <EqRow
                label={t("Mémoire vidéo")}
                value={`${g.memTotal ? Math.round((g.memUsed / g.memTotal) * 100) : 0} %`}
                tip={`${fmtBytes(g.memUsed)} / ${fmtBytes(g.memTotal)}`}
                pct={g.memTotal ? (g.memUsed / g.memTotal) * 100 : 0}
              />
              <EqRow label={t("Temp. GPU")} value={`${Math.round(g.temp)} °C`} pct={g.temp} />
              <EqRow label={t("Puissance GPU")} value={`${Math.round(g.power)} W`} pct={g.power / 3} />
            </>
          )}
        </ul>
        {show.disks && !!m?.disks.length && (
          <>
            <div className="eq-group">{t("Disques")}</div>
            <ul className="eq-rows">
              {m.disks.map((d) => {
                const pct = d.total ? (d.used / d.total) * 100 : 0;
                return (
                  <EqRow
                    key={d.name}
                    dots
                    label={d.name}
                    value={`${Math.round(pct)} %`}
                    tip={t("{free} libres sur {total}", { free: fmtBytes(d.total - d.used), total: fmtBytes(d.total) })}
                    pct={pct}
                  />
                );
              })}
            </ul>
          </>
        )}
        <p className="widget-foot">
          <span>{m ? t("Allumé depuis {time}", { time: uptimeText(m.uptime) }) : "AgenticLab"}</span>
          <span className="mono">
            {sys ? `App ${fmtBytes(sys.appPrivateBytes)} · ${sys.appCpuPct.toFixed(1)} %` : "-"}
          </span>
        </p>
      </section>
    </div>
  );
}

const SEGMENTS = 20;
const DOTS = 12;

/**
 * One reading as a line, all lines alike: its name, a level meter that fills in blue as the value goes up
 * (live, eased), and the value. `dots` draws the meter as a row of dots (the drives).
 */
function EqRow({
  label,
  value,
  tip,
  pct,
  dots = false,
}: {
  label: string;
  value: string;
  tip?: string;
  pct: number;
  dots?: boolean;
}) {
  const p = Math.max(0, Math.min(100, pct));
  const segs = dots ? DOTS : SEGMENTS;
  const lit = Math.round((p / 100) * segs);
  const level = p > 90 ? "hot" : p > 75 ? "warm" : "ok";
  return (
    <li
      className="eq-row"
      title={tip ? t("{label} : {value}, {tip}", { label, value, tip }) : t("{label} : {value}", { label, value })}
    >
      <span className="eq-label">{label}</span>
      <span className={`eq ${dots ? "dots" : ""}`} data-level={level} aria-hidden>
        {Array.from({ length: segs }, (_, i) => (
          <i key={i} className={i < lit ? "on" : ""} />
        ))}
      </span>
      <span className="eq-value mono">{value}</span>
    </li>
  );
}

/** The home clock, digital or analog, as chosen in the settings. */
function ClockWidget({ now, prefs }: { now: number; prefs: ClockPrefs }) {
  const d = new Date(now);
  const h24 = d.getHours();
  const hh = prefs.hour12 ? ((h24 + 11) % 12) + 1 : h24;
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  const day = d.toLocaleDateString(locale, { weekday: "long" });
  const date = d.toLocaleDateString(locale, { day: "numeric", month: "long" });
  return (
    <section
      className="widget widget-clock"
      data-style={prefs.style}
      data-font={prefs.font}
      aria-label={t("Il est {h} h {m}", { h: h24, m: mm })}
    >
      {prefs.style === "analog" ? (
        <div className="clock-analog">
          <AnalogFace d={d} seconds={prefs.seconds} />
          {prefs.date && (
            <div className="clock-date">
              <span className="clock-day">{day}</span>
              <span>{date}</span>
              <span className="clock-digits mono">
                {String(hh).padStart(2, "0")}:{mm}
              </span>
            </div>
          )}
        </div>
      ) : (
        <>
          {prefs.date && <div className="clock-day">{day}</div>}
          <div className="clock-time">
            <span>{prefs.hour12 ? hh : String(hh).padStart(2, "0")}</span>
            <span className="clock-colon">:</span>
            <span>{mm}</span>
            {(prefs.seconds || prefs.hour12) && (
              <span className="clock-side">
                {prefs.hour12 && <small>{h24 < 12 ? "AM" : "PM"}</small>}
                {prefs.seconds && <small className="mono">{ss}</small>}
              </span>
            )}
          </div>
          {prefs.date && <div className="clock-date-line">{date}</div>}
        </>
      )}
    </section>
  );
}

/** An Apple-like clock face: twelve marks, slim hands, an accent seconds hand. */
function AnalogFace({ d, seconds }: { d: Date; seconds: boolean }) {
  const s = d.getSeconds(),
    m = d.getMinutes() + s / 60,
    hr = (d.getHours() % 12) + m / 60;
  const hand = (deg: number, len: number, w: number, cls: string) => (
    <line
      className={cls}
      x1="50"
      y1="50"
      x2={50 + len * Math.sin((deg * Math.PI) / 180)}
      y2={50 - len * Math.cos((deg * Math.PI) / 180)}
      strokeWidth={w}
      strokeLinecap="round"
    />
  );
  return (
    <svg className="clock-face" viewBox="0 0 100 100" aria-hidden>
      <circle cx="50" cy="50" r="48" className="face-bg" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i * 30 * Math.PI) / 180,
          r1 = i % 3 === 0 ? 37 : 40;
        return (
          <line
            key={i}
            className="face-mark"
            x1={50 + r1 * Math.sin(a)}
            y1={50 - r1 * Math.cos(a)}
            x2={50 + 44 * Math.sin(a)}
            y2={50 - 44 * Math.cos(a)}
            strokeWidth={i % 3 === 0 ? 2.4 : 1.2}
            strokeLinecap="round"
          />
        );
      })}
      {hand(hr * 30, 24, 3.6, "face-hour")}
      {hand(m * 6, 35, 2.4, "face-min")}
      {seconds && hand(s * 6, 39, 1, "face-sec")}
      <circle cx="50" cy="50" r="2.6" className={seconds ? "face-pin sec" : "face-pin"} />
    </svg>
  );
}
