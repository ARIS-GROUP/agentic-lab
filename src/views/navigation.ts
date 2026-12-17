/** Views of the application; the beta pages share one tab of the title bar. */
export type View = "home" | "city" | "console" | "activity" | "voice";
export const BETA: View[] = ["console", "activity", "voice"];
export const BETA_KEY = "agenticlab.beta.last.v1";
export const VIEW_KEY = "agenticlab.view.v2"; // v2: the home view is the default view
