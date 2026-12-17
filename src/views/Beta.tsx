import { t } from "../i18n";
import type { ReactNode } from "react";

/** Console page: the agent filter above the console. */
export function BetaView({
  query,
  setQuery,
  children,
}: {
  query: string;
  setQuery: (q: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="beta">
      <div className="beta-bar">
        <input
          className="search"
          type="search"
          placeholder={t("Filtrer : agent, lab, métier, projet")}
          aria-label={t("Filtrer les agents")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {children}
    </div>
  );
}
