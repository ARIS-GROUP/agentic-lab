import { t } from "../../i18n";
import { useState } from "react";
import type { AgentView } from "../../core/types";
import { STATUS_COLOR, STATUS_LABEL, fmtAgo, fmtBytes } from "../../core/agents";
import { hexCss, jobById } from "../../core/studios";
import type { Group } from "../../core/groups";
import type { History } from "../../core/history";
import { Mix } from "../../components/Mix";
import { Spark } from "../../components/Spark";

export function Lane({
  def,
  all,
  shown,
  agents,
  now,
  hist,
  ctxFill,
  selected,
  onSelect,
  onMove,
}: Group & {
  agents: AgentView[];
  ctxFill: Record<string, number>;
  now: number;
  hist: History;
  selected: string | null;
  onSelect: (k: string) => void;
  onMove: (a: AgentView, studio: string) => void;
}) {
  const [over, setOver] = useState(false);
  const c = hexCss(def.accent);
  return (
    <section
      className={`lane ${over ? "over" : ""}`}
      style={{ "--accent": c } as React.CSSProperties}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const a = agents.find((x) => x.key === e.dataTransfer.getData("text/plain"));
        if (a && a.studio !== def.id) onMove(a, def.id);
      }}
    >
      <header className="lane-h">
        <div>
          <h3>{def.label}</h3>
          <span className="dim">{def.tagline}</span>
        </div>
        <span className="lane-n mono">{all.length}</span>
      </header>
      <Mix list={all} />
      <ul>
        {shown.map((a) => {
          const cpu = hist.cpu.get(a.sessionId) ?? [];
          return (
            <li key={a.key}>
              <button
                className={`card ${selected === a.key ? "sel" : ""} ${a.status}`}
                style={{ "--st": STATUS_COLOR[a.status] } as React.CSSProperties}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", a.key);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onClick={() => onSelect(a.key)}
              >
                <span className="card-top">
                  <span className="card-name">{a.displayName}</span>
                  <span className="card-st">{STATUS_LABEL[a.status]}</span>
                </span>
                <span className="card-sub">
                  <span>
                    {jobById(a.job).label}
                    {a.shared && <> · {t("partagé")}</>}
                    {(ctxFill[a.sessionId] ?? 0) >= 0.8 && (
                      <b className="bad"> · {t("contexte {n} %", { n: Math.round(ctxFill[a.sessionId] * 100) })}</b>
                    )}
                  </span>
                  <span className="mono">{fmtAgo(a.session.statusSince, now)}</span>
                </span>
                <span className="card-met">
                  <Spark data={cpu} max={5} color="var(--st)" w={84} h={18} />
                  <span className="mono">CPU {a.session.proc ? a.session.proc.cpuPct.toFixed(1) : "-"} %</span>
                  <span className="mono">RAM {a.session.proc ? fmtBytes(a.session.proc.workingSet) : "-"}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {!shown.length && (
        <p className="empty">
          {all.length ? t("Aucun agent ne correspond au filtre.") : t("Aucun agent dans ce lab pour l'instant.")}
        </p>
      )}
    </section>
  );
}
