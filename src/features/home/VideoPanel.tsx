import { onOpenUrl } from "../../lib/ui-events";
import { useEffect, useState } from "react";
import { withScheme } from "../../lib/url";

/** YouTube link → privacy-friendly embed address; any other address is played as a media file. */
function videoSource(raw: string): { kind: "embed" | "file"; src: string } | null {
  const u = raw.trim();
  if (!u) return null;
  const yt = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(u);
  if (yt) return { kind: "embed", src: `https://www.youtube-nocookie.com/embed/${yt[1]}` };
  return { kind: "file", src: withScheme(u) };
}

export function VideoPanel() {
  const [url, setUrl] = useState(() => localStorage.getItem("agenticlab.video.url.v1") ?? "");
  const [input, setInput] = useState(url);
  const src = videoSource(url);
  useEffect(
    () =>
      onOpenUrl("video", (raw) => {
        localStorage.setItem("agenticlab.video.url.v1", raw.trim());
        setUrl(raw.trim());
        setInput(raw.trim());
      }),
    [],
  );
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem("agenticlab.video.url.v1", input.trim());
    setUrl(input.trim());
  };
  return (
    <div className="browser">
      <form className="browser-bar" onSubmit={go}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Lien YouTube ou adresse d'une vidéo"
          aria-label="Adresse de la vidéo"
          spellCheck={false}
        />
        <button className="tool" type="submit">
          Lire
        </button>
      </form>
      {!src ? (
        <p className="empty">Colle un lien YouTube ou l'adresse d'un fichier vidéo.</p>
      ) : src.kind === "embed" ? (
        <iframe
          key={src.src}
          src={src.src}
          title="Vidéo"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <video key={src.src} src={src.src} controls />
      )}
    </div>
  );
}
