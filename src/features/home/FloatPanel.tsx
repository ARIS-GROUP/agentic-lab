import { useRef, useState } from "react";

/** A floating panel of the home view: dragged by its header, position remembered, optionally resizable. */
export function FloatPanel({
  id,
  title,
  open,
  onClose,
  className = "",
  resizable = false,
  children,
}: {
  id: string;
  title: string;
  open: boolean;
  onClose: () => void;
  className?: string;
  resizable?: boolean;
  children: React.ReactNode;
}) {
  const key = `agenticlab.panel.${id}.v1`;
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null");
    } catch {
      return null;
    }
  });
  const box = useRef<HTMLElement>(null);
  const drag = (e: React.PointerEvent) => {
    const el = box.current,
      parent = el?.offsetParent as HTMLElement | null;
    if (!el || !parent || (e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const start = { x: e.clientX - el.offsetLeft, y: e.clientY - el.offsetTop };
    const move = (m: PointerEvent) => {
      // Keep the header reachable: the panel cannot leave the workspace.
      const x = Math.max(0, Math.min(parent.clientWidth - 80, m.clientX - start.x));
      const y = Math.max(0, Math.min(parent.clientHeight - 40, m.clientY - start.y));
      setPos({ x, y });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setPos((p) => (p && localStorage.setItem(key, JSON.stringify(p)), p));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  // Kept mounted while closed, so that its content (the chat, a video) is not lost.
  return (
    <section
      ref={box}
      className={`float-panel ${className}`}
      data-resizable={resizable || undefined}
      hidden={!open}
      style={pos ? { left: pos.x, top: pos.y, right: "auto", bottom: "auto" } : undefined}
    >
      <header className="float-panel-h" onPointerDown={drag}>
        <span className="cap">{title}</span>
        <button className="float-panel-x" onClick={onClose} aria-label={`Fermer ${title}`} title="Fermer">
          <svg width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" strokeWidth="1.5" aria-hidden>
            <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
          </svg>
        </button>
      </header>
      <div className="float-panel-body">{children}</div>
    </section>
  );
}
