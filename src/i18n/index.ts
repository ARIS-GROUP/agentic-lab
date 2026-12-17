// Languages of the app. The French text is the source: every visible text is written in French in the code,
// wrapped in t(), and translated in src/i18n/locales/<lang>/*.json ({ "French text": "translation" }).
// Contributors add or fix a language there (see .github/CONTRIBUTING.md). English is the default.

export type Lang = "en" | "fr" | "es";
export const LANGS: { id: Lang; label: string }[] = [
  { id: "en", label: "English" },
  { id: "fr", label: "Français" },
  { id: "es", label: "Español" },
];
export const LANG_KEY = "agenticlab.lang.v1";

type Dict = Record<string, string>;
const files = import.meta.glob<Dict>("./locales/*/*.json", { eager: true, import: "default" });
const dicts: Record<string, Dict> = {};
for (const [path, dict] of Object.entries(files)) {
  const lang = /\.\/locales\/([^/]+)\//.exec(path)?.[1];
  if (lang) dicts[lang] = { ...dicts[lang], ...dict };
}

const saved = (() => {
  try {
    return localStorage.getItem(LANG_KEY);
  } catch {
    return null;
  }
})();
/** The language in use: the one chosen in the settings, English by default. */
export const lang: Lang = saved === "fr" || saved === "es" || saved === "en" ? saved : "en";

/**
 * The text in the language in use. `fr` is the French text; `{name}` placeholders take `vars`.
 * A text not translated yet stays in French.
 */
export function t(fr: string, vars?: Record<string, string | number>): string {
  const text = lang === "fr" ? fr : (dicts[lang]?.[fr] ?? fr);
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}

/** Locale for dates and numbers. */
export const locale = lang === "fr" ? "fr-FR" : lang === "es" ? "es-ES" : "en-GB";

/** Changes the language: the app reloads in the new one (every window of the app follows). */
export function setLang(next: Lang) {
  localStorage.setItem(LANG_KEY, next);
  location.reload();
}

// Another window of the app changed the language: follow it. (No window in unit tests.)
if (typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (e.key === LANG_KEY && e.newValue !== lang) location.reload();
  });
