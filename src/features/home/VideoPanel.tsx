import { t } from "../../i18n";
import {
  onDuck,
  onMediaCommand,
  onOpenUrl,
  onPlay,
  setScreen,
  takePendingPlay,
  type PlayOrder,
} from "../../lib/ui-events";
import { useEffect, useRef, useState } from "react";
import { withScheme } from "../../lib/url";

const URL_KEY = "agenticlab.video.url.v1";
const VOLUME_KEY = "agenticlab.video.volume.v1";
/** YouTube player errors that mean "this video cannot be played here": the next result is tried. */
const UNPLAYABLE = new Set([2, 5, 100, 101, 150]);

/** YouTube link → privacy-friendly embed address with its control API; any other address is played as a media file. */
function videoSource(raw: string): { kind: "embed" | "file"; src: string } | null {
  const u = raw.trim();
  if (!u) return null;
  const yt = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(u);
  if (yt)
    return {
      kind: "embed",
      src: `https://www.youtube-nocookie.com/embed/${yt[1]}?enablejsapi=1&autoplay=1&playsinline=1&origin=${encodeURIComponent(location.origin)}`,
    };
  return { kind: "file", src: withScheme(u) };
}

const watchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;

/**
 * Video and music player. Aris drives it by voice: he loads what he found ("mets la musique Get Lucky"),
 * pauses, resumes and sets the sound; the music is lowered while the director talks to him.
 */
export function VideoPanel({ open }: { open: boolean }) {
  const [url, setUrl] = useState(() => localStorage.getItem(URL_KEY) ?? "");
  const [input, setInput] = useState(url);
  const [title, setTitle] = useState("");
  const queue = useRef<PlayOrder["videos"]>([]);
  const frame = useRef<HTMLIFrameElement>(null);
  const volume = useRef(Number(localStorage.getItem(VOLUME_KEY)) || 70);
  const ducked = useRef(false);
  const src = videoSource(url);

  const load = (raw: string) => {
    localStorage.setItem(URL_KEY, raw.trim());
    setUrl(raw.trim());
    setInput(raw.trim());
  };
  /** One call on the embedded YouTube player (its iframe API, through postMessage). */
  const call = (func: string, args: unknown[] = []) =>
    frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
  const applyVolume = () => call("setVolume", [ducked.current ? Math.round(volume.current * 0.25) : volume.current]);

  const playOrder = (order: PlayOrder) => {
    queue.current = order.videos.slice(1);
    const first = order.videos[0];
    if (!first) return;
    setTitle(first.title);
    load(watchUrl(first.id));
  };

  useEffect(() => {
    const pending = takePendingPlay();
    if (pending) playOrder(pending);
    const stops = [
      onOpenUrl("video", (raw) => {
        queue.current = [];
        setTitle("");
        load(raw);
      }),
      onPlay((order) => {
        takePendingPlay();
        playOrder(order);
      }),
      onMediaCommand((c) => {
        if (c === "pause") call("pauseVideo");
        else if (c === "resume") call("playVideo");
        else if (c === "restart") {
          call("seekTo", [0, true]);
          call("playVideo");
        } else if (c === "mute") call("mute");
        else if (c === "unmute") call("unMute");
        else {
          volume.current = Math.max(5, Math.min(100, volume.current + (c === "louder" ? 15 : -15)));
          localStorage.setItem(VOLUME_KEY, String(volume.current));
          call("unMute");
          applyVolume();
        }
      }),
      onDuck((on) => {
        if (ducked.current === on) return;
        ducked.current = on;
        applyVolume();
      }),
    ];
    // Player events: an unplayable video (embedding refused) gives way to the next result.
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      let d: { event?: string; info?: unknown };
      try {
        d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      if (d?.event === "onError" && UNPLAYABLE.has(Number(d.info))) {
        const next = queue.current.shift();
        if (next) {
          setTitle(next.title);
          load(watchUrl(next.id));
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      stops.forEach((s) => s());
      window.removeEventListener("message", onMessage);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A closed panel stops the sound; Aris only drives a loaded YouTube player.
  useEffect(() => {
    if (!open) call("pauseVideo");
  }, [open]);
  useEffect(() => {
    setScreen({ player: src?.kind === "embed" });
    return () => setScreen({ player: false });
  }, [src?.kind]);

  const go = (e: React.FormEvent) => {
    e.preventDefault();
    queue.current = [];
    setTitle("");
    load(input);
  };
  return (
    <div className="browser">
      <form className="browser-bar" onSubmit={go}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t("Lien YouTube ou adresse d'une vidéo")}
          aria-label={t("Adresse de la vidéo")}
          spellCheck={false}
        />
        <button className="tool" type="submit">
          {t("Lire")}
        </button>
      </form>
      {title && (
        <p className="video-title" title={title}>
          {title}
        </p>
      )}
      {!src ? (
        <p className="empty">{t("Colle un lien YouTube, ou demande une musique à Aris.")}</p>
      ) : src.kind === "embed" ? (
        <iframe
          ref={frame}
          key={src.src}
          src={src.src}
          title={t("Vidéo")}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          onLoad={() => {
            // Asks the player to send its events (errors), then applies the volume.
            frame.current?.contentWindow?.postMessage(
              JSON.stringify({ event: "listening", id: "agenticlab", channel: "widget" }),
              "*",
            );
            setTimeout(applyVolume, 600);
          }}
        />
      ) : (
        <video key={src.src} src={src.src} controls />
      )}
    </div>
  );
}
