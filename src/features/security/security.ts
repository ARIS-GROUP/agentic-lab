import { invoke } from "@tauri-apps/api/core";
import { t } from "../../i18n";

/** Launch lock methods (see src-tauri/src/security.rs). */
export type Method = "hello" | "totp" | "none";

export interface SecurityState {
  helloAvailable: boolean;
  totpSet: boolean;
  lock: boolean;
  primary: Method;
  fallback: Method;
  locked: boolean;
  waitSecs: number;
}

export const METHOD_LABEL: Record<Method, string> = {
  hello: "Windows Hello",
  get totp() {
    return t("Code à 6 chiffres");
  },
  get none() {
    return t("Aucune");
  },
};

export const securityState = () => invoke<SecurityState>("security_state");
export const unlockHello = () => invoke<boolean>("unlock_hello");
export const unlockCode = (code: string) => invoke<boolean>("unlock_code", { code });
export const setSecurity = (lock: boolean, primary: Method, fallback: Method, code?: string) =>
  invoke<boolean>("set_security", { lock, primary, fallback, code: code ?? null });
export const totpBegin = (code?: string) =>
  invoke<{ qr: string; secret: string }>("totp_begin", { code: code ?? null });
export const totpConfirm = (code: string) => invoke<boolean>("totp_confirm", { code });
export const totpRemove = () => invoke<void>("totp_remove");

/** A message from the app (Rust, in French: translated here) or a plain error. */
export const errText = (e: unknown) => {
  const raw = typeof e === "string" ? e : e instanceof Error ? e.message : String(e);
  const wait = /^Trop d'essais : attends (\d+) s$/.exec(raw);
  return wait ? t("Trop d'essais : attends {n} s", { n: wait[1] }) : t(raw);
};
