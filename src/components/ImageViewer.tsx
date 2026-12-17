// Image strip and full-window viewer: wheel to zoom around the cursor, drag to pan,
// double-click to toggle 1× / 2×, arrows to switch image, Escape to close.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fileName, imageUrl } from "../lib/images";

/** Thumbnails of the images named by an event. A file that no longer exists hides itself. */
export function ImageStrip({ paths, onOpen }: { paths: string[]; onOpen: (index: number) => void }) {
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const shown = paths.filter((p) => !missing.has(p));
  if (!shown.length) return null;
  return (
    <div className="img-strip">
      {shown.map((p) => (
        <button
          key={p}
          className="img-thumb"
          title={p}
          onClick={() => onOpen(paths.indexOf(p))}
          aria-label={`Agrandir ${fileName(p)}`}
        >
          <img
            src={imageUrl(p)}
            alt={fileName(p)}
            loading="lazy"
            onError={() => setMissing((m) => new Set(m).add(p))}
          />
        </button>
      ))}
    </div>
  );
}

const MIN = 0.2,
  MAX = 12;

/**
 * Full-window viewer. `paths` are local files by default; `src` and `name` let other images use it
 * (the images Aris found on the internet, by id).
 */
export function ImageViewer({
  paths,
  start,
  onClose,
  src = imageUrl,
  name = fileName,
  detail = (p) => p,
}: {
  paths: string[];
  start: number;
  onClose: () => void;
  src?: (path: string) => string;
  name?: (path: string) => string;
  detail?: (path: string) => string;
}) {
  const [index, setIndex] = useState(start);
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const path = paths[index];

  useEffect(() => setView({ s: 1, x: 0, y: 0 }), [index]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") setIndex((i) => (i + 1) % paths.length);
      else if (e.key === "ArrowLeft") setIndex((i) => (i - 1 + paths.length) % paths.length);
      else if (e.key === "0") setView({ s: 1, x: 0, y: 0 });
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [paths.length, onClose]);

  /** Zooms by `factor` keeping the point (cx, cy), relative to the stage centre, still. */
  const zoomAt = (factor: number, cx: number, cy: number) =>
    setView((v) => {
      const s = Math.min(MAX, Math.max(MIN, v.s * factor));
      const k = s / v.s;
      return { s, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k };
    });
  const centre = (e: { clientX: number; clientY: number }) => {
    const r = stage.current!.getBoundingClientRect();
    return [e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2] as const;
  };

  return createPortal(
    <div
      className="img-viewer"
      role="dialog"
      aria-label={name(path)}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <header className="img-viewer-bar">
        <span className="img-viewer-name" title={detail(path)}>
          {name(path)}
          <small>{detail(path)}</small>
        </span>
        <span className="mono dim">{Math.round(view.s * 100)} %</span>
        {paths.length > 1 && (
          <span className="mono dim">
            {index + 1} / {paths.length}
          </span>
        )}
        <button className="tool" onClick={() => setView({ s: 1, x: 0, y: 0 })}>
          Ajuster
        </button>
        <button className="tool" onClick={onClose} aria-label="Fermer">
          Fermer
        </button>
      </header>
      <div
        ref={stage}
        className="img-viewer-stage"
        onWheel={(e) => {
          const [cx, cy] = centre(e);
          zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, cx, cy);
        }}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
        }}
        onPointerUp={() => (drag.current = null)}
        onDoubleClick={(e) => {
          if (view.s > 1.01) setView({ s: 1, x: 0, y: 0 });
          else {
            const [cx, cy] = centre(e);
            zoomAt(2, cx, cy);
          }
        }}
      >
        <img
          src={src(path)}
          alt={name(path)}
          draggable={false}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}
        />
      </div>
      {paths.length > 1 && (
        <>
          <button
            className="img-nav prev"
            aria-label="Image précédente"
            onClick={() => setIndex((i) => (i - 1 + paths.length) % paths.length)}
          >
            ‹
          </button>
          <button
            className="img-nav next"
            aria-label="Image suivante"
            onClick={() => setIndex((i) => (i + 1) % paths.length)}
          >
            ›
          </button>
        </>
      )}
      <footer className="img-viewer-help">
        Molette : zoom · glisser : déplacer · double-clic : 1× / 2× · flèches : image suivante · Échap : fermer
      </footer>
    </div>,
    document.body,
  );
}
