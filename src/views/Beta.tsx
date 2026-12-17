import type { ReactNode } from "react";
import type { View } from "./navigation";

/** Beta pages (console, activity, voice): the page switch and the agent filter above the current page. */
export function BetaView({
  view,
  switchView,
  query,
  setQuery,
  children,
}: {
  view: View;
  switchView: (v: View) => void;
  query: string;
  setQuery: (q: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="beta">
      <div className="beta-bar">
        <span className="beta-tag">Bêta · debug</span>
        <div className="seg" role="tablist" aria-label="Pages de test">
          <button
            role="tab"
            aria-selected={view === "console"}
            className={view === "console" ? "on" : ""}
            onClick={() => switchView("console")}
          >
            Console
          </button>
          <button
            role="tab"
            aria-selected={view === "activity"}
            className={view === "activity" ? "on" : ""}
            onClick={() => switchView("activity")}
          >
            Activité
          </button>
          <button
            role="tab"
            aria-selected={view === "voice"}
            className={view === "voice" ? "on" : ""}
            onClick={() => switchView("voice")}
          >
            Voix
          </button>
        </div>
        <input
          className="search"
          type="search"
          placeholder="Filtrer : agent, studio, métier, projet"
          aria-label="Filtrer les agents"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {children}
    </div>
  );
}
