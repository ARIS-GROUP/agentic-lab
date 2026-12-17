import { t } from "../../i18n";
import { useEffect, useRef, useState } from "react";

type Box = { x: number; y: number };
type Size = { w: number; h: number };

const load = <T,>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
};

const MIN_W = 300,
  MIN_H = 200;
/** Margin to the app edges; panels may go behind the tool dock, down to the status bar. */
const EDGE = 8,
  DOCK = 0;

/**
 * A floating panel of the home view: dragged by its header, resized from its edges and corner,
 * position and size remembered. Double-click on the header fills the workspace, and back.
 */
export function FloatPanel({
  id,
  title,
  open,
  onClose,
  className = "",
  actions,
  minW = MIN_W,
  minH = MIN_H,
  children,
}: {
  id: string;
  title: string;
  open: boolean;
  onClose: () => void;
  className?: string;
  /** Extra buttons in the header, left of the size and close buttons. */
  actions?: React.ReactNode;
  /** Smallest size by hand (pixels); the window may still shrink it when it is smaller. */
  minW?: number;
  minH?: number;
  /** Kept for older callers: every panel can be resized now. */
  resizable?: boolean;
  children: React.ReactNode;
}) {
  const key = `agenticlab.panel.${id}.v1`;
  const sizeKey = `agenticlab.panel.${id}.size.v1`;
  const [pos, setPos] = useState<Box | null>(() => load<Box>(key));
  const [size, setSize] = useState<Size | null>(() => load<Size>(sizeKey));
  const [full, setFull] = useState(false);
  const box = useRef<HTMLElement>(null);

  // A panel always stays inside the window: when it opens, and whenever the window gets smaller,
  // it moves back in and, if it still does not fit, shrinks (a smaller screen, a remembered place).
  useEffect(() => {
    const el = box.current,
      parent = el?.offsetParent as HTMLElement | null;
    if (!el || !parent || !open || full) return;
    const fit = () => {
      // The bottom strip belongs to the tool dock: panels never cover it.
      const W = parent.clientWidth,
        H = parent.clientHeight - DOCK,
        m = EDGE;
      const w = Math.min(el.offsetWidth, W - 2 * m),
        h = Math.min(el.offsetHeight, H - 2 * m);
      const x = Math.max(m, Math.min(el.offsetLeft, W - w - m)),
        y = Math.max(m, Math.min(el.offsetTop, H - h - m));
      if (w < el.offsetWidth || h < el.offsetHeight) setSize({ w: Math.max(MIN_W, w), h: Math.max(MIN_H, h) });
      if (x !== el.offsetLeft || y !== el.offsetTop) setPos({ x, y });
    };
    const frame = requestAnimationFrame(fit); // once laid out (the home view may have just been scaled)
    const ro = new ResizeObserver(fit);
    ro.observe(parent);
    window.addEventListener("resize", fit);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [open, full]);

  /** Follows the pointer until it is released; `step` gets the distance moved. */
  const follow = (e: React.PointerEvent, step: (dx: number, dy: number) => void, done: () => void) => {
    e.preventDefault();
    const x0 = e.clientX,
      y0 = e.clientY;
    // The home view is scaled to the window (CSS zoom): pointer moves are on screen, sizes are not.
    const el = box.current;
    const z = el && el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth || 1 : 1;
    const move = (m: PointerEvent) => step((m.clientX - x0) / z, (m.clientY - y0) / z);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      done();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const drag = (e: React.PointerEvent) => {
    const el = box.current,
      parent = el?.offsetParent as HTMLElement | null;
    if (!el || !parent || full || (e.target as HTMLElement).closest("button")) return;
    const x0 = el.offsetLeft,
      y0 = el.offsetTop;
    follow(
      e,
      // Like a window on a desktop: the whole panel stays inside the app, on every side and in every corner,
      // and above the tool dock.
      (dx, dy) =>
        setPos({
          x: Math.max(EDGE, Math.min(parent.clientWidth - el.offsetWidth - EDGE, x0 + dx)),
          y: Math.max(EDGE, Math.min(parent.clientHeight - DOCK - el.offsetHeight - EDGE, y0 + dy)),
        }),
      () => setPos((p) => (p && localStorage.setItem(key, JSON.stringify(p)), p)),
    );
  };

  /** Resizing from an edge or the corner: `ex`, `ey` say which sides move (1 = right / bottom). */
  const resize = (ex: 0 | 1, ey: 0 | 1) => (e: React.PointerEvent) => {
    const el = box.current,
      parent = el?.offsetParent as HTMLElement | null;
    if (!el || !parent || full) return;
    e.stopPropagation();
    const w0 = el.offsetWidth,
      h0 = el.offsetHeight,
      left = el.offsetLeft,
      top = el.offsetTop;
    // The panel is pinned to its current place, so that it grows from there.
    setPos({ x: left, y: top });
    follow(
      e,
      (dx, dy) =>
        setSize({
          w: ex ? Math.max(minW, Math.min(parent.clientWidth - left - EDGE, w0 + dx)) : w0,
          h: ey ? Math.max(minH, Math.min(parent.clientHeight - DOCK - top - EDGE, h0 + dy)) : h0,
        }),
      () => {
        setSize((s) => (s && localStorage.setItem(sizeKey, JSON.stringify(s)), s));
        setPos((p) => (p && localStorage.setItem(key, JSON.stringify(p)), p));
      },
    );
  };

  const style: React.CSSProperties = full
    ? {}
    : {
        ...(pos && { left: pos.x, top: pos.y, right: "auto", bottom: "auto" }),
        ...(size && { width: size.w, height: size.h }),
      };
  // Kept mounted while closed, so that its content (the chat, a video) is not lost.
  return (
    <section
      ref={box}
      className={`float-panel ${className}`}
      data-full={full || undefined}
      hidden={!open}
      style={style}
      aria-label={title}
    >
      <header className="float-panel-h" onPointerDown={drag} onDoubleClick={() => setFull((f) => !f)}>
        <span className="float-panel-title">{title}</span>
        <span className="float-panel-actions">
          {actions}
          <button
            className="float-panel-x"
            onClick={() => setFull((f) => !f)}
            aria-label={full ? t("Réduire") : t("Agrandir")}
            title={full ? t("Réduire") : t("Agrandir")}
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              aria-hidden
            >
              {full ? <path d="M4.5 1.5v3h-3M7.5 10.5v-3h3" /> : <path d="M1.5 4.5v-3h3M10.5 7.5v3h-3" />}
            </svg>
          </button>
          <button
            className="float-panel-x close"
            onClick={onClose}
            aria-label={t("Fermer {title}", { title })}
            title={t("Fermer")}
          >
            <svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="1.5" aria-hidden>
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
            </svg>
          </button>
        </span>
      </header>
      <div className="float-panel-body">{children}</div>
      {!full && (
        <>
          <span className="float-grip edge-r" onPointerDown={resize(1, 0)} aria-hidden />
          <span className="float-grip edge-b" onPointerDown={resize(0, 1)} aria-hidden />
          <span className="float-grip corner" onPointerDown={resize(1, 1)} title={t("Redimensionner")} aria-hidden />
        </>
      )}
    </section>
  );
}
