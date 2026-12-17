import { Spark } from "./Spark";

export function Gauge({
  label,
  value,
  pct,
  data,
  title,
}: {
  label: string;
  value: string;
  pct: number;
  data: number[];
  title?: string;
}) {
  const color = pct > 90 ? "var(--red)" : pct > 80 ? "var(--orange)" : "var(--blue)";
  return (
    <div className="gauge" title={title}>
      <div className="gauge-h">
        <span className="cap">{label}</span>
        <span className="mono">{value}</span>
      </div>
      <Spark data={data} max={100} color={color} w={188} h={26} />
    </div>
  );
}
