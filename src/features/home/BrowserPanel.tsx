import { useEffect, useState } from "react";
import { onOpenUrl } from "../../lib/ui-events";
import { withScheme } from "../../lib/url";

/** A simple embedded browser. Sites that forbid being framed stay blank: that is their choice, not a bug. */
export function BrowserPanel() {
  const [url, setUrl] = useState(() => localStorage.getItem("agenticlab.browser.url.v1") ?? "");
  const [input, setInput] = useState(url);
  // Aris can load an address here ("ouvre wikipedia.org").
  useEffect(
    () =>
      onOpenUrl("browser", (raw) => {
        const next = withScheme(raw.trim());
        localStorage.setItem("agenticlab.browser.url.v1", next);
        setUrl(next);
        setInput(next);
      }),
    [],
  );
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const next = input.trim() ? withScheme(input.trim()) : "";
    localStorage.setItem("agenticlab.browser.url.v1", next);
    setUrl(next);
    setInput(next);
  };
  return (
    <div className="browser">
      <form className="browser-bar" onSubmit={go}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Adresse (ex. wikipedia.org)"
          aria-label="Adresse"
          spellCheck={false}
        />
        <button className="tool" type="submit">
          Ouvrir
        </button>
      </form>
      {url ? (
        <iframe
          key={url}
          src={url}
          title="Navigateur"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          referrerPolicy="no-referrer"
        />
      ) : (
        <p className="empty">
          Saisis une adresse. Certains sites refusent de s'afficher dans une fenêtre intégrée : la page reste alors
          blanche.
        </p>
      )}
    </div>
  );
}
