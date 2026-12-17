import { useState } from "react";
import { brandName, useBrand } from "../../core/brand";
import { lang, LANGS, setLang, t } from "../../i18n";
import { SecurityPage } from "./SecurityPage";

/** Set once the first launch questions were answered: they are never asked again. */
export const FIRST_RUN_KEY = "agenticlab.firstrun.v1";
export const firstRunDone = () => localStorage.getItem(FIRST_RUN_KEY) === "1";

/**
 * First launch: the language, then whether to protect the app with a verification at launch. "Not now"
 * goes straight to the app; either way the question is not asked again (Settings > Sécurité changes it later).
 */
export function FirstRun({ onDone }: { onDone: () => void }) {
  const brand = useBrand();
  const [step, setStep] = useState<"lang" | "ask" | "setup">("lang");
  const done = () => {
    localStorage.setItem(FIRST_RUN_KEY, "1");
    onDone();
  };
  return (
    <div className="lock-screen first-run" role="dialog" aria-label={t("Bienvenue")}>
      <div className={`lock-card ${step === "setup" ? "wide" : ""}`}>
        {brand.logo ? (
          <img className="lock-logo" src={brand.logo} alt={brandName(brand)} />
        ) : (
          <div className="lock-name brand-name">{brandName(brand)}</div>
        )}
        {step === "lang" && (
          <>
            <p className="lock-text">{t("Choisis la langue de l'application.")}</p>
            <div className="first-langs">
              {LANGS.map((l) => (
                <button
                  key={l.id}
                  className={`lock-choice ${l.id === lang ? "on" : ""}`}
                  onClick={() => (l.id === lang ? setStep("ask") : setLang(l.id))}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <button className="lock-main" onClick={() => setStep("ask")}>
              {t("Continuer")}
            </button>
          </>
        )}
        {step === "ask" && (
          <>
            <p className="lock-text">
              {t(
                "Veux-tu protéger l'application au lancement ? Windows Hello (empreinte, visage, code PIN) ou un code à 6 chiffres, sur ce PC uniquement.",
              )}
            </p>
            <button className="lock-main" onClick={() => setStep("setup")}>
              {t("Oui, configurer la protection")}
            </button>
            <button className="lock-other" onClick={done}>
              {t("Non, plus tard")}
            </button>
            <p className="first-note">{t("Tu pourras changer d'avis dans Réglages, Sécurité.")}</p>
          </>
        )}
        {step === "setup" && (
          <>
            <div className="first-setup">
              <SecurityPage Group={Group} Row={Row} Switch={Switch} />
            </div>
            <button className="lock-main" onClick={done}>
              {t("Terminer")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// The same layout pieces as the settings, for the security setup shown here.
function Group({ title, hint, children }: { title?: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="pref-group">
      {title && <h3>{title}</h3>}
      {hint && <p className="pref-hint">{hint}</p>}
      <div className="pref-list">{children}</div>
    </div>
  );
}
function Row({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="pref-row">
      <span className="pref-text">
        {title}
        {subtitle && <small>{subtitle}</small>}
      </span>
      {children}
    </div>
  );
}
function Switch({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <input type="checkbox" role="switch" className="pref-switch" checked={on} onChange={onChange} aria-label={label} />
  );
}
