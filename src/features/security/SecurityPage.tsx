import { useEffect, useState } from "react";
import {
  errText,
  METHOD_LABEL,
  securityState,
  setSecurity,
  totpBegin,
  totpConfirm,
  totpRemove,
  type Method,
  type SecurityState,
} from "./security";
import { t } from "../../i18n";

/** Small pieces of the settings page layout, passed in so that this page looks like the others. */
interface Kit {
  Group: (p: { title?: string; hint?: string; children?: React.ReactNode }) => React.ReactNode;
  Row: (p: { title: string; subtitle?: string; children?: React.ReactNode }) => React.ReactNode;
  Switch: (p: { on: boolean; onChange: () => void; label: string }) => React.ReactNode;
}

interface KeyState {
  name: string;
  service: string;
  use: string;
  set: boolean;
}

/** Settings > Sécurité: the launch lock (Windows Hello, 6-digit code, fallback) and the API keys. */
export function SecurityPage({ Group, Row, Switch }: Kit) {
  const [st, setSt] = useState<SecurityState | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ qr: string; secret: string } | null>(null);
  const [setupCode, setSetupCode] = useState("");
  const reload = () =>
    securityState()
      .then(setSt)
      .catch((e) => setMsg(errText(e)));
  useEffect(() => {
    void reload();
  }, []);

  if (!st) return <p className="pref-hint">{msg ?? t("Lecture des réglages de sécurité…")}</p>;
  const usable: Method[] = [...(st.helloAvailable ? ["hello" as const] : []), ...(st.totpSet ? ["totp" as const] : [])];
  const needsCode = (lock: boolean, primary: Method) => (lock ? primary === "totp" : st.lock && st.primary === "totp");

  const apply = async (lock: boolean, primary: Method, fallback: Method) => {
    setMsg(null);
    try {
      const ok = await setSecurity(lock, primary, fallback, needsCode(lock, primary) ? code : undefined);
      setMsg(ok ? t("Réglages de sécurité enregistrés.") : t("Vérification refusée : rien n'a changé."));
      setCode("");
      void reload();
    } catch (e) {
      setMsg(errText(e));
    }
  };

  return (
    <>
      <Group
        title={t("Verrouillage au lancement")}
        hint={t(
          "Tout se passe sur ce PC : Windows vérifie ton empreinte, ton visage ou ton code PIN, ou ton application d'authentification donne le code. Aucun serveur, aucun compte.",
        )}
      >
        <Row
          title={t("Demander une vérification au lancement")}
          subtitle={
            usable.length
              ? t("Tant qu'elle n'a pas réussi, l'application reste verrouillée et n'affiche rien des agents")
              : t("Active d'abord Windows Hello dans Windows, ou configure le code à 6 chiffres ci-dessous")
          }
        >
          <Switch
            on={st.lock}
            onChange={() => {
              if (!usable.length) return setMsg(t("Aucune méthode disponible pour l'instant."));
              const primary = usable.includes(st.primary) ? st.primary : usable[0];
              void apply(!st.lock, primary, st.fallback);
            }}
            label={t("Verrouillage au lancement")}
          />
        </Row>
        <Row title={t("Méthode principale")}>
          <MethodChoice
            value={st.primary}
            options={usable}
            onChange={(m) => void apply(st.lock, m, st.fallback === m ? "none" : st.fallback)}
          />
        </Row>
        <Row title={t("Méthode de secours")} subtitle={t("Proposée si la principale ne marche pas")}>
          <MethodChoice
            value={st.fallback}
            options={["none", ...usable.filter((m) => m !== st.primary)]}
            onChange={(m) => void apply(st.lock, st.primary, m)}
          />
        </Row>
        {st.lock && st.fallback === "none" && (
          <Row
            title={t("Pas de méthode de secours")}
            subtitle={t(
              "Si la méthode principale ne marche plus (Windows Hello retiré, téléphone perdu), tu ne pourras plus ouvrir l'application. Ajoute une méthode de secours.",
            )}
          />
        )}
        {(st.primary === "totp" || st.fallback === "totp") && (
          <Row
            title={t("Code pour confirmer un changement")}
            subtitle={t("Quand le code à 6 chiffres est la méthode principale, il confirme tes changements")}
          >
            <input
              className="pref-input pref-code"
              inputMode="numeric"
              maxLength={6}
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              aria-label={t("Code à 6 chiffres")}
            />
          </Row>
        )}
        <Row title="Windows Hello" subtitle={st.helloAvailable ? t("Prêt sur ce PC") : t("Pas configuré dans Windows")}>
          <span className="pref-state" data-ok={st.helloAvailable || undefined}>
            {st.helloAvailable ? t("Disponible") : t("Absent")}
          </span>
        </Row>
      </Group>
      {msg && <p className="pref-hint">{msg}</p>}

      <Group
        title={t("Code à 6 chiffres")}
        hint={t(
          "Avec Google Authenticator, Microsoft Authenticator, Authy ou 2FAS. Le secret est chiffré pour ta session Windows et ne quitte jamais ce PC.",
        )}
      >
        {!setup ? (
          <Row title={st.totpSet ? t("Configuré") : t("Pas encore configuré")}>
            <span className="pref-actions">
              <button
                className="pref-button"
                onClick={() =>
                  // While the lock is on, its method is asked first (the code below, or Windows Hello).
                  totpBegin(st.lock && st.primary === "totp" ? code : undefined)
                    .then((s) => {
                      setSetup(s);
                      setSetupCode("");
                    })
                    .catch((e) => setMsg(errText(e)))
                }
              >
                {st.totpSet ? t("Remplacer") : t("Configurer")}
              </button>
              {st.totpSet && (
                <button
                  className="pref-button"
                  onClick={() =>
                    totpRemove()
                      .then(() => {
                        setMsg(t("Code à 6 chiffres retiré."));
                        void reload();
                      })
                      .catch((e) => setMsg(errText(e)))
                  }
                >
                  {t("Retirer")}
                </button>
              )}
            </span>
          </Row>
        ) : (
          <div className="totp-setup">
            <img
              src={`data:image/png;base64,${setup.qr}`}
              alt={t("QR code à scanner avec ton application d'authentification")}
            />
            <div className="totp-steps">
              <p>{t("1. Scanne ce QR code avec ton application d'authentification.")}</p>
              <p>
                {t("Ou saisis la clé à la main :")} <span className="mono">{setup.secret}</span>
              </p>
              <p>{t("2. Tape le code à 6 chiffres qu'elle affiche :")}</p>
              <span className="pref-actions">
                <input
                  className="pref-input pref-code"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="000000"
                  value={setupCode}
                  onChange={(e) => setSetupCode(e.target.value.replace(/\D/g, ""))}
                  aria-label={t("Premier code à 6 chiffres")}
                />
                <button
                  className="pref-button"
                  disabled={setupCode.length !== 6}
                  onClick={() =>
                    totpConfirm(setupCode)
                      .then((ok) => {
                        if (!ok) return setMsg(t("Code incorrect : vérifie l'heure du téléphone et réessaie."));
                        setSetup(null);
                        setMsg(t("Code à 6 chiffres configuré. Tu peux maintenant le choisir comme méthode."));
                        void reload();
                      })
                      .catch((e) => setMsg(errText(e)))
                  }
                >
                  {t("Valider")}
                </button>
                <button className="pref-button" onClick={() => setSetup(null)}>
                  {t("Annuler")}
                </button>
              </span>
            </div>
          </div>
        )}
      </Group>

      <ApiKeys Group={Group} Row={Row} />
    </>
  );
}

function MethodChoice({
  value,
  options,
  onChange,
}: {
  value: Method;
  options: Method[];
  onChange: (m: Method) => void;
}) {
  if (!options.length) return <span className="dim">{t("Aucune méthode disponible")}</span>;
  return (
    <span className="pref-segment" role="radiogroup">
      {options.map((m) => (
        <button
          key={m}
          role="radio"
          aria-checked={value === m}
          className={value === m ? "on" : ""}
          onClick={() => onChange(m)}
        >
          {METHOD_LABEL[m]}
        </button>
      ))}
    </span>
  );
}

/**
 * API keys of the optional services. A key typed here goes straight to tools/voice.env and is never shown
 * again: the field empties at once, and the app can only replace or remove it.
 */
function ApiKeys({ Group, Row }: Pick<Kit, "Group" | "Row">) {
  const [keys, setKeys] = useState<KeyState[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const load = () =>
    fetch("/__agenticlab/voice/keys")
      .then((r) => r.json())
      .then((d: { keys: KeyState[] }) => setKeys(d.keys))
      .catch(() => setMsg(t("Le relais ne répond pas.")));
  useEffect(() => {
    void load();
  }, []);
  const save = (name: string, value: string) =>
    fetch("/__agenticlab/voice/keys", { method: "POST", body: JSON.stringify({ name, value }) })
      .then((r) => r.json())
      .then((d: { keys?: KeyState[]; error?: string }) => {
        setDraft((x) => ({ ...x, [name]: "" }));
        if (d.error) return setMsg(d.error);
        if (d.keys) setKeys(d.keys);
        setMsg(value ? t("Clé enregistrée.") : t("Clé supprimée."));
      })
      .catch(() => setMsg(t("Le relais ne répond pas.")));
  return (
    <Group
      title={t("Clés d'API")}
      hint={t(
        "Une clé envoyée part directement dans tools/voice.env, sur ce PC. Elle n'est plus jamais affichée ni récupérable depuis l'application : on peut seulement la remplacer ou la supprimer.",
      )}
    >
      {keys.map((k) => (
        <Row key={k.name} title={k.service} subtitle={`${k.use} · ${k.set ? t("clé enregistrée") : t("aucune clé")}`}>
          <span className="pref-actions">
            <input
              className="pref-input"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={k.set ? t("Nouvelle clé pour remplacer") : t("Colle la clé ici")}
              value={draft[k.name] ?? ""}
              onChange={(e) => setDraft((x) => ({ ...x, [k.name]: e.target.value }))}
              aria-label={t("Clé {service}", { service: k.service })}
            />
            <button
              className="pref-button"
              disabled={!(draft[k.name] ?? "").trim()}
              onClick={() => void save(k.name, (draft[k.name] ?? "").trim())}
            >
              {t("Enregistrer")}
            </button>
            {k.set && (
              <button className="pref-button" onClick={() => void save(k.name, "")}>
                {t("Supprimer")}
              </button>
            )}
          </span>
        </Row>
      ))}
      {msg && <p className="pref-hint">{msg}</p>}
    </Group>
  );
}
