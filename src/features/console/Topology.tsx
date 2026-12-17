import { t } from "../../i18n";
import { useEffect, useRef, useState } from "react";
import { appConfig } from "../../core/config";
import { STATUS_COLOR, STATUS_LABEL } from "../../core/agents";
import { hexCss, jobById } from "../../core/studios";
import type { Group } from "../../core/groups";

/** Link graph: director → studios → sessions. */
export function Topology({
  groups,
  selected,
  onSelect,
}: {
  groups: Group[];
  selected: string | null;
  onSelect: (k: string | null) => void;
}) {
  // Drawn at the panel's actual size (no scaling): text keeps its size on large screens.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(920);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(620, Math.floor(el.clientWidth))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const ROW = 26,
    GAP = 14,
    PAD = 12;
  const link = Math.min(120, Math.max(40, W * 0.06));
  const X_ROOT = 12,
    W_ROOT = 150,
    X_ST = X_ROOT + W_ROOT + link,
    W_ST = 196,
    X_AG = X_ST + W_ST + link;
  const R = Math.min(W - 12, X_AG + 560); // right edge of the agent rows
  let y = PAD;
  const blocks = groups.map((g) => {
    const rows = Math.max(1, g.shown.length);
    const top = y;
    y += rows * ROW + GAP;
    return { ...g, top, mid: top + (rows * ROW) / 2 };
  });
  const H = Math.max(y - GAP + PAD, 80);
  const rootY = H / 2;
  const curve = (x1: number, y1: number, x2: number, y2: number) => {
    const mx = (x1 + x2) / 2;
    return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
  };
  const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  return (
    <div className="topo" ref={box}>
      <svg width={W} height={H} role="img" aria-label={t("Graphe des labs et de leurs agents")}>
        {blocks.map((b) => (
          <path key={b.def.id} className="wire" d={curve(X_ROOT + W_ROOT, rootY, X_ST, b.mid)} />
        ))}
        <g>
          <rect className="node" x={X_ROOT} y={rootY - 20} width={W_ROOT} height={40} />
          <rect x={X_ROOT} y={rootY - 20} width={3} height={40} fill="var(--violet)" />
          <text className="t-cap" x={X_ROOT + 14} y={rootY - 4}>
            {t("DIRECTION")}
          </text>
          <text className="t-name" x={X_ROOT + 14} y={rootY + 12}>
            {appConfig.director}
          </text>
        </g>
        {blocks.map((b) => {
          const c = hexCss(b.def.accent);
          const busy = b.all.filter((a) => a.status === "busy").length;
          return (
            <g key={b.def.id}>
              {b.shown.map((a, i) => {
                const ay = b.top + i * ROW + ROW / 2;
                return (
                  <path
                    key={a.key}
                    className={`wire ${a.status === "busy" ? "live" : ""}`}
                    style={{ stroke: c }}
                    d={curve(X_ST + W_ST, b.mid, X_AG, ay)}
                  />
                );
              })}
              <rect className="node" x={X_ST} y={b.mid - 20} width={W_ST} height={40} />
              <rect x={X_ST} y={b.mid - 20} width={3} height={40} fill={c} />
              <text className="t-name" x={X_ST + 14} y={b.mid - 3}>
                {b.def.label}
              </text>
              <text className="t-sub" x={X_ST + 14} y={b.mid + 12}>
                {b.all.length
                  ? t("{agents} · {busy}", {
                      agents:
                        b.all.length > 1 ? t("{n} agents", { n: b.all.length }) : t("{n} agent", { n: b.all.length }),
                      busy: busy > 1 ? t("{n} occupés", { n: busy }) : t("{n} occupé", { n: busy }),
                    })
                  : t("aucun agent")}
              </text>
              {!b.shown.length && (
                <text className="t-sub" x={X_AG} y={b.mid + 4}>
                  {t("aucune session à afficher")}
                </text>
              )}
              {b.shown.map((a, i) => {
                const ay = b.top + i * ROW + ROW / 2;
                return (
                  <g
                    key={a.key}
                    className={`leaf ${selected === a.key ? "sel" : ""}`}
                    tabIndex={0}
                    role="button"
                    aria-label={`${a.displayName}, ${STATUS_LABEL[a.status]}`}
                    onClick={() => onSelect(a.key)}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(a.key)}
                  >
                    <rect className="leaf-bg" x={X_AG - 8} y={ay - ROW / 2 + 2} width={R - X_AG + 8} height={ROW - 4} />
                    <rect
                      className={a.status === "waiting" ? "blink" : ""}
                      x={X_AG}
                      y={ay - 4}
                      width={8}
                      height={8}
                      fill={STATUS_COLOR[a.status]}
                    />
                    <text className="t-name" x={X_AG + 18} y={ay + 4}>
                      {cut(a.displayName, W < 900 ? 22 : 38)}
                    </text>
                    <text className="t-sub" x={R - 96} y={ay + 4} textAnchor="end">
                      {jobById(a.job).label}
                    </text>
                    <text
                      className="t-sub"
                      x={R - 10}
                      y={ay + 4}
                      textAnchor="end"
                      style={{ fill: STATUS_COLOR[a.status] }}
                    >
                      {STATUS_LABEL[a.status]}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
