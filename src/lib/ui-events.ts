/** An order for the window, given by Aris ("open the browser", "open youtube.com"). */
export interface UiCommand {
  panel: "chat" | "tasks" | "browser" | "video" | "settings" | "images";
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

// ───────────────────────── Images and player, driven by Aris ─────────────────────────
/** An image found on the internet by Aris, served by the relay under an opaque id. */
export interface FoundImage {
  id: string;
  caption: string;
}
export interface ImageSet {
  query: string;
  /** How many to show; the spares replace the images a site refuses to give. */
  count: number;
  items: FoundImage[];
}
export interface ImageCommand {
  action: "close" | "zoom";
  which: "all" | number[];
  except?: number[];
}
export type MediaCommand = "pause" | "resume" | "restart" | "louder" | "quieter" | "mute" | "unmute";
export interface PlayOrder {
  kind: "music" | "video";
  /** Best first: the next one is tried when a video refuses to be embedded. */
  videos: { id: string; title: string }[];
}

export const foundImageUrl = (id: string) => `/__agenticlab/voice/found-image?id=${encodeURIComponent(id)}`;

/** What the window shows, sent with every turn: orders for the player or the images only count then. */
const screen = { player: false, images: 0 };
export const screenState = () => ({ ...screen });
export const setScreen = (s: Partial<typeof screen>) => void Object.assign(screen, s);

function emit<T>(name: string, detail: T) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}
function listen<T>(name: string, fn: (detail: T) => void) {
  const handler = (e: Event) => fn((e as CustomEvent<T>).detail);
  window.addEventListener(name, handler);
  return () => window.removeEventListener(name, handler);
}

// The last images and the last play order are kept: a panel that mounts later (view switch) picks them up.
let lastImages: ImageSet | null = null;
let pendingPlay: PlayOrder | null = null;

export function showImages(set: ImageSet | null) {
  lastImages = set;
  emit("agenticlab:images", set);
}
export const currentImages = () => lastImages;
export const onImages = (fn: (set: ImageSet | null) => void) => listen("agenticlab:images", fn);
export const sendImageCommand = (c: ImageCommand) => emit("agenticlab:image-command", c);
export const onImageCommand = (fn: (c: ImageCommand) => void) => listen("agenticlab:image-command", fn);

export function playVideos(order: PlayOrder) {
  pendingPlay = order;
  emit("agenticlab:play", order);
}
/** The play order not yet taken by a player, once. */
export function takePendingPlay() {
  const p = pendingPlay;
  pendingPlay = null;
  return p;
}
export const onPlay = (fn: (order: PlayOrder) => void) => listen("agenticlab:play", fn);
export const sendMediaCommand = (c: MediaCommand) => emit("agenticlab:media", c);
export const onMediaCommand = (fn: (c: MediaCommand) => void) => listen("agenticlab:media", fn);
/** Lowers the music while the director speaks to Aris and while Aris answers. */
export const duckMedia = (on: boolean) => emit("agenticlab:duck", on);
export const onDuck = (fn: (on: boolean) => void) => listen("agenticlab:duck", fn);
