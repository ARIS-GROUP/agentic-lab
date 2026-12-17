/** An order for the window, given by Aris ("open the browser", "open youtube.com"). */
export interface UiCommand {
  panel: "chat" | "tasks" | "browser" | "video" | "settings";
  open: boolean;
  url?: string;
}

const OPEN_URL = "agenticlab:open-url";

/** Asks the browser or the video panel to load an address. */
export function openUrlIn(panel: "browser" | "video", url: string) {
  window.dispatchEvent(new CustomEvent(OPEN_URL, { detail: { panel, url } }));
}

/** Listens for addresses sent to one panel; returns the function that stops listening. */
export function onOpenUrl(panel: "browser" | "video", load: (url: string) => void) {
  const handler = (e: Event) => {
    const d = (e as CustomEvent<{ panel: string; url: string }>).detail;
    if (d?.panel === panel) load(d.url);
  };
  window.addEventListener(OPEN_URL, handler);
  return () => window.removeEventListener(OPEN_URL, handler);
}
