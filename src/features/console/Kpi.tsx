export function Kpi({
  label,
  value,
  color,
  alert,
}: {
  label: string;
  value: React.ReactNode;
  color?: string;
  alert?: boolean;
}) {
  return (
    <div className={`kpi ${alert ? "alert" : ""}`}>
      <span className="cap">{label}</span>
      <span className="kpi-v mono" style={color ? { color } : undefined}>
        {value}
      </span>
    </div>
  );
}
