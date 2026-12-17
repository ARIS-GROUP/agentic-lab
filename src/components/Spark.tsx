import { HIST } from "../core/history";

export function Spark({
  data,
  max,
  color = "var(--blue)",
  w = 96,
  h = 22,
}: {
  data: number[];
  max?: number;
  color?: string;
  w?: number;
  h?: number;
}) {
  if (data.length < 2) return <svg className="spark" width={w} height={h} aria-hidden />;
  const m = Math.max(max ?? 0, ...data, 1);
  const step = w / (HIST - 1);
  const x0 = w - (data.length - 1) * step;
  const pts = data.map((v, i) => `${(x0 + i * step).toFixed(1)},${(h - 1 - (v / m) * (h - 2)).toFixed(1)}`).join(" ");
  return (
    <svg className="spark" width={w} height={h} aria-hidden>
      <polyline points={`${x0},${h} ${pts} ${w},${h}`} fill={color} opacity="0.12" stroke="none" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.25" />
    </svg>
  );
}
