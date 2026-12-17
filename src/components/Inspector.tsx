import type { AgentView } from "../core/types";
import { STATUS_COLOR, STATUS_LABEL, fmtAgo, fmtBytes, type Identity } from "../core/agents";
import { ALL_STUDIOS, JOBS, hexCss, jobById, studioById } from "../core/studios";
import { savePseudo } from "../core/pseudos";
import { t } from "../i18n";
import { Spark } from "./Spark";

export function Inspector({
  a,
  now,
  fill,
  cpu,
  onBack,
  onAssign,
}: {
  a: AgentView;
  now: number;
  fill: number | null;
  cpu: number[];
  onBack: () => void;
  onAssign: (identity: string, field: keyof Identity, value: string) => void;
}) {
  const s = a.session;
  const st = studioById(a.studio);
  const rows: [string, React.ReactNode][] = [
    [
      t("Contexte"),
      fill === null ? (
        "-"
      ) : (
        <span style={{ color: fill >= 0.8 ? "var(--red)" : undefined }}>
          {fill >= 0.8
            ? t("{pct} % rempli, il vaut mieux le compacter avant une nouvelle tâche", { pct: Math.round(fill * 100) })
            : t("{pct} % rempli", { pct: Math.round(fill * 100) })}
        </span>
      ),
    ],
    [t("Dossier"), s.cwd ?? "-"],
    [t("Session"), <code>{s.sessionId}</code>],
    [
      t("Nom"),
      `${s.name ?? "-"} (${s.nameSource === "user" ? t("choisi") : s.nameSource === "derived" ? t("généré") : t("origine inconnue")})`,
    ],
    [t("Agent (--agent)"), s.agent ?? "-"],
    [t("Démarrée il y a"), fmtAgo(s.startedAt, now)],
    ["PID", `${s.pid} · ${s.identityVerified ? t("identité vérifiée") : t("non vérifiée")}`],
    [
      t("Mémoire"),
      s.proc
        ? t("{ws} WS · {priv} privée", { ws: fmtBytes(s.proc.workingSet), priv: fmtBytes(s.proc.privateBytes) })
        : "-",
    ],
    [t("Type"), `${s.kind ?? "-"} / ${s.entrypoint ?? "-"} · v${s.version ?? "?"}`],
  ];
  return (
    <div
      className="insp"
      style={{ "--accent": hexCss(st.accent), "--st": STATUS_COLOR[a.status] } as React.CSSProperties}
    >
      <button className="tool" onClick={onBack}>
        {t("← Journal")}
      </button>
      <p className="cap insp-studio">{st.label}</p>
      <h2>{a.displayName}</h2>
      <p className="insp-st">
        <span className="sq" style={{ background: "var(--st)" }} />
        {STATUS_LABEL[a.status]} <span className="dim">{t("depuis {ago}", { ago: fmtAgo(s.statusSince, now) })}</span>
      </p>

      <div className="insp-cpu">
        <div className="gauge-h">
          <span className="cap">{t("CPU du processus")}</span>
          <span className="mono">{s.proc ? `${s.proc.cpuPct.toFixed(1)} %` : "-"}</span>
        </div>
        <Spark data={cpu} max={5} color="var(--st)" w={308} h={40} />
      </div>

      <h3 className="cap">{t("Identité")}</h3>
      <label className="field">
        <span>{t("Pseudo")}</span>
        <input
          type="text"
          value={a.surname}
          placeholder={t("{name} (par défaut)", { name: a.displayName })}
          maxLength={40}
          onChange={(e) => void savePseudo(a.codeName, e.target.value)}
        />
      </label>
      <div className="field">
        <span>{t("Session")}</span>
        <code>{a.codeName}</code>
      </div>
      <label className="field">
        <span>{t("Métier")}</span>
        <select value={a.job === a.jobAuto ? "" : a.job} onChange={(e) => onAssign(a.identity, "job", e.target.value)}>
          <option value="">{t("Auto : {label}", { label: jobById(a.jobAuto).label })}</option>
          {JOBS.filter((j) => j.id !== a.jobAuto).map((j) => (
            <option key={j.id} value={j.id}>
              {j.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{t("Lab")}</span>
        <select
          value={a.studio === a.studioAuto ? "" : a.studio}
          onChange={(e) => onAssign(a.identity, "studio", e.target.value)}
        >
          <option value="">{t("Auto : {label}", { label: studioById(a.studioAuto).label })}</option>
          {ALL_STUDIOS.filter((d) => d.id !== a.studioAuto).map((d) => (
            <option key={d.id} value={d.id}>
              {d.label}
            </option>
          ))}
        </select>
      </label>
      <label className="field check">
        <span>{t("Autres labs")}</span>
        <span>
          <input
            type="checkbox"
            checked={a.shared}
            onChange={(e) => onAssign(a.identity, "shared", e.target.checked ? "1" : "")}
          />
          {a.shared ? t("Peut être utilisé par d'autres labs") : t("Réservé à {lab}", { lab: st.label })}
        </span>
      </label>

      <h3 className="cap">{t("Session")}</h3>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k} className="row">
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>

      <div className="channel">
        <h2 className="cap">{t("Canal agent")}</h2>
        <p>
          {t(
            "Non connecté. L'activité détaillée (outils, erreurs) et l'envoi de messages demandent les hooks et l'orchestrateur, pas encore installés.",
          )}
        </p>
      </div>
      <p className="foot">
        {t("CPU et mémoire : processus claude.exe principal uniquement, sans ses processus enfants.")}
      </p>
    </div>
  );
}
