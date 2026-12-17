import { t } from "../i18n";
import { useEffect, useMemo, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";

/** Title bar window buttons: minimize, maximize or restore, close (hides the app to the system tray). */
export function WindowControls() {
  const win = useMemo(() => getCurrentWindow(), []);
  const [max, setMax] = useState(false);
  useEffect(() => {
    const sync = () =>
      void win
        .isMaximized()
        .then(setMax)
        .catch(() => {});
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, [win]);
  const ico = {
    width: 14,
    height: 14,
    viewBox: "0 0 14 14",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.2,
  } as const;
  return (
    <div className="winctl">
      <button aria-label={t("Réduire")} data-tip={t("Réduire")} onClick={() => void win.minimize()}>
        <svg {...ico}>
          <path d="M3 7.5h8" />
        </svg>
      </button>
      <button
        aria-label={max ? t("Restaurer") : t("Agrandir")}
        data-tip={max ? t("Restaurer") : t("Agrandir")}
        onClick={() => void win.toggleMaximize()}
      >
        <svg {...ico}>
          {max ? <path d="M4.5 4.5V3h6.5v6.5H9.5M3 4.5h6.5V11H3z" /> : <rect x="3" y="3" width="8" height="8" />}
        </svg>
      </button>
      <button
        className="close"
        aria-label={t("Fermer")}
        data-tip={t("Fermer (l'application reste dans la zone de notification)")}
        onClick={() => void win.close()}
      >
        <svg {...ico}>
          <path d="M3.5 3.5l7 7M10.5 3.5l-7 7" />
        </svg>
      </button>
    </div>
  );
}
