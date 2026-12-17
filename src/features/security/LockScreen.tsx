import { useEffect, useState } from "react";
import { brandName, useBrand } from "../../core/brand";
import { t } from "../../i18n";
import { errText, METHOD_LABEL, unlockCode, unlockHello, type Method, type SecurityState } from "./security";

/**
 * Shown at launch while the app is locked: the main method first, the fallback on demand. Nothing of the
 * campus is loaded before it succeeds (the app gives no agent data while locked).
 */
export function LockScreen({ state, onUnlocked }: { state: SecurityState; onUnlocked: () => void }) {
  const brand = useBrand();
  const [method, setMethod] = useState<Method>(state.primary);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const other: Method = method === state.primary ? state.fallback : state.primary;

  const tryHello = async () => {
    setBusy(true);
    setMsg(null);
    try {
      if (await unlockHello()) onUnlocked();
      else setMsg(t("Vérification refusée ou annulée."));
    } catch (e) {
      setMsg(errText(e));
    }
    setBusy(false);
  };
  const tryCode = async () => {
    if (!/^\d{6}$/.test(code)) return setMsg(t("Le code fait 6 chiffres."));
    setBusy(true);
    setMsg(null);
    try {
      if (await unlockCode(code)) onUnlocked();
      else setMsg(t("Code incorrect."));
    } catch (e) {
      setMsg(errText(e));
    }
    setCode("");
    setBusy(false);
  };

  // Windows Hello is offered at once when it is the method in use.
  useEffect(() => {
    if (method === "hello") void tryHello();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the method changes
  }, [method]);

  return (
    <div className="lock-screen" role="dialog" aria-label={t("Application verrouillée")}>
      <div className="lock-card">
        {brand.logo ? (
          <img className="lock-logo" src={brand.logo} alt={brandName(brand)} />
        ) : (
          <div className="lock-name brand-name">{brandName(brand)}</div>
        )}
        <p className="lock-text">{t("Application verrouillée. Vérifie que c'est bien toi pour continuer.")}</p>
        {method === "hello" ? (
          <button className="lock-main" onClick={() => void tryHello()} disabled={busy}>
            {busy ? t("Vérification…") : t("Déverrouiller avec Windows Hello")}
          </button>
        ) : (
          <form
            className="lock-code"
            onSubmit={(e) => {
              e.preventDefault();
              void tryCode();
            }}
          >
            <input
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder={t("Code à 6 chiffres")}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              aria-label={t("Code à 6 chiffres de ton application d'authentification")}
            />
            <button className="lock-main" type="submit" disabled={busy || code.length !== 6}>
              {t("Déverrouiller")}
            </button>
          </form>
        )}
        {msg && <p className="lock-msg">{msg}</p>}
        {other !== "none" && (
          <button className="lock-other" onClick={() => setMethod(other)} disabled={busy}>
            {t("Utiliser plutôt : {method}", { method: METHOD_LABEL[other] })}
          </button>
        )}
      </div>
    </div>
  );
}
