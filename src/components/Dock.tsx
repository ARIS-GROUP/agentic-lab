import { useState } from "react";

/** Collapsible panel of the right-hand column. Its state (open or collapsed) is remembered across runs. */
export function Dock({
  id,
  title,
  hint,
  grow,
  startClosed,
  children,
}: {
  id: string;
  title: string;
  hint?: string;
  grow?: boolean;
  startClosed?: boolean;
  children: React.ReactNode;
}) {
  const key = `agenticlab.dock.${id}`;
  const [open, setOpen] = useState(() => (localStorage.getItem(key) ?? (startClosed ? "0" : "1")) === "1");
  const toggle = () => {
    localStorage.setItem(key, open ? "0" : "1");
    setOpen(!open);
  };
  return (
    <section className={`dock ${open ? "open" : ""} ${grow && open ? "grow" : ""}`}>
      <button className="dock-h" onClick={toggle} aria-expanded={open}>
        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
          <path d="M3 2l4 3-4 3" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        <span className="cap">{title}</span>
        {hint && <span className="dock-hint">{hint}</span>}
      </button>
      {/* The content stays mounted while the panel is collapsed, so it keeps updating live. */}
      <div className="dock-body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}
