import { useEffect, useState } from "react";
import { DEFAULT_PANELS, DEFAULT_WIDGETS, PANELS_KEY, WIDGETS_KEY, type Tool, type Widget } from "./prefs";

/** Home tools opened from the dock and home widgets: each one remembers whether it is shown. */
export function useHomePanels() {
  const [panels, setPanels] = useState<Record<Tool, boolean>>(() => {
    try {
      return {
        ...DEFAULT_PANELS,
        ...(JSON.parse(localStorage.getItem(PANELS_KEY) ?? "{}") as Partial<Record<Tool, boolean>>),
      };
    } catch {
      return DEFAULT_PANELS;
    }
  });
  const [widgets, setWidgets] = useState<Record<Widget, boolean>>(() => {
    try {
      return {
        ...DEFAULT_WIDGETS,
        ...(JSON.parse(localStorage.getItem(WIDGETS_KEY) ?? "{}") as Partial<Record<Widget, boolean>>),
      };
    } catch {
      return DEFAULT_WIDGETS;
    }
  });
  // The settings window may switch widgets on or off: follow it.
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key !== WIDGETS_KEY) return;
      try {
        setWidgets({ ...DEFAULT_WIDGETS, ...(JSON.parse(e.newValue ?? "{}") as Partial<Record<Widget, boolean>>) });
      } catch {
        /* unreadable: keep the current widgets */
      }
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  const toggleWidget = (id: Widget) =>
    setWidgets((w) => {
      const next = { ...w, [id]: !w[id] };
      localStorage.setItem(WIDGETS_KEY, JSON.stringify(next));
      return next;
    });
  const togglePanel = (id: Tool) =>
    setPanels((p) => {
      const next = { ...p, [id]: !p[id] };
      localStorage.setItem(PANELS_KEY, JSON.stringify(next));
      return next;
    });
  const setPanel = (id: Tool, open: boolean) =>
    setPanels((p) => {
      if (p[id] === open) return p;
      const next = { ...p, [id]: open };
      localStorage.setItem(PANELS_KEY, JSON.stringify(next));
      return next;
    });
  return { panels, togglePanel, setPanel, widgets, toggleWidget };
}
