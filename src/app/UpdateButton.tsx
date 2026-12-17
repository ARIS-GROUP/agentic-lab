import { faCircleArrowUp, faCircleCheck } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useEffect, useRef, useState } from "react";

interface VersionStatus {
  current: string;
  latest: string | null;
  update: boolean;
  repo: string;
}

/** What to run to update a copy installed from the repository. Nothing is run by the app itself. */
const STEPS = "git pull\npnpm install";

/**
 * Title bar button, right of the "always on top" pin: shows whether a newer version is published on
 * GitHub and, when one is, how to update. Updating stays a manual step for the director.
 */
export function UpdateButton() {
  const [st, setSt] = useState<VersionStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const check = () =>
      fetch("/__agenticlab/voice/version")
        .then((r) => (r.ok ? r.json() : null))
        .then((d: VersionStatus | null) => d && setSt(d))
        .catch(() => {});
    check();
    const id = setInterval(check, 3 * 3_600_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!st) return null;
  const label = st.update
    ? `Mise à jour disponible : version ${st.latest}`
    : `AgenticLab est à jour (version ${st.current})`;
  const copy = () =>
    navigator.clipboard
      .writeText(STEPS)
      .then(() => setCopied(true))
      .catch(() => {});
  return (
    <span className="tb-update" ref={box}>
      <button
        className={`tb-icon ${st.update ? "update" : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={label}
        data-tip={label}
      >
        <FontAwesomeIcon icon={st.update ? faCircleArrowUp : faCircleCheck} />
      </button>
      {open && (
        <div className="tb-pop" role="dialog" aria-label="Mise à jour">
          {st.update ? (
            <>
              <b>Version {st.latest} disponible</b>
              <p>
                Tu as la version {st.current}. La mise à jour ne se fait pas toute seule : ferme AgenticLab, puis lance
                ces commandes dans le dossier du projet, et rouvre l'application.
              </p>
              <pre className="mono">{STEPS}</pre>
              <div className="tb-pop-actions">
                <button className="tool" onClick={copy}>
                  {copied ? "Copié" : "Copier les commandes"}
                </button>
                <span className="dim mono">{st.repo.replace(/^https:\/\//, "")}</span>
              </div>
            </>
          ) : (
            <>
              <b>AgenticLab est à jour</b>
              <p>
                Version {st.current}
                {st.latest ? "." : ", la dernière version n'a pas pu être vérifiée (hors ligne ?)."}
              </p>
            </>
          )}
        </div>
      )}
    </span>
  );
}
