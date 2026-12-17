import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { onOpenUrl } from "../../lib/ui-events";
import { withScheme } from "../../lib/url";

/** A simple embedded browser. Sites that forbid being framed stay blank here; "Fenêtre" opens them in a window. */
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
        <button
          className="tool"
          type="button"
          disabled={!input.trim()}
          title="Ouvrir dans une fenêtre de navigation : tous les sites s'y affichent"
          onClick={() => invoke("open_web", { url: withScheme(input.trim()) }).catch(() => {})}
        >
          Fenêtre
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
          Saisis une adresse. Certains sites (Google, GitHub, les banques…) refusent de s'afficher ici : la page reste
          blanche. Le bouton Fenêtre les ouvre alors dans une vraie fenêtre de navigation.
        </p>
      )}
    </div>
  );
}
