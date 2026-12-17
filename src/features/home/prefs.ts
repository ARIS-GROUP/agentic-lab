import { t } from "../../i18n";
import type { IconDefinition } from "@fortawesome/fontawesome-svg-core";
import { faCirclePlay, faComments, faGear, faGlobe, faListCheck } from "@fortawesome/free-solid-svg-icons";

/** Tools of the home dock. Icons are 24×24 stroke paths. */
export type Tool = "chat" | "tasks" | "browser" | "video" | "settings";
/** Home widgets, shown or hidden from the settings panel. */
export type Widget = "campus" | "system";
export const MIC_KEY = "agenticlab.mic.muted.v1";
export const PANELS_KEY = "agenticlab.home.panels.v1";
export const DEFAULT_PANELS: Record<Tool, boolean> = {
  chat: true,
  tasks: false,
  browser: false,
  video: false,
  settings: false,
};
export const WIDGETS_KEY = "agenticlab.home.widgets.v1";
export const DEFAULT_WIDGETS: Record<Widget, boolean> = { campus: true, system: true };
/** Each tool has its own colour pair, like app icons in a macOS dock. */
export const TOOLS: { id: Tool; label: string; icon: IconDefinition; from: string; to: string }[] = [
  { id: "chat", label: t("Conversation"), icon: faComments, from: "#5ac8fa", to: "#2f7fe6" },
  { id: "tasks", label: t("Tâches"), icon: faListCheck, from: "#6fe3a4", to: "#1f9d6b" },
  { id: "browser", label: t("Navigateur"), icon: faGlobe, from: "#8f9dff", to: "#5b54d6" },
  { id: "video", label: t("Vidéo"), icon: faCirclePlay, from: "#ff7a8a", to: "#d63a5a" },
  { id: "settings", label: t("Réglages"), icon: faGear, from: "#b8c4d6", to: "#6f7f96" },
];
