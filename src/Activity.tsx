// "Activité" tab: everything the agents are doing, live, on a single page.
// Requests, (summarized) replies, commands, files, messages between agents, tasks.
import { useEffect, useMemo, useState } from "react";
import type { AgentView } from "./types";
import { ALL_STUDIOS, hexCss, studioById } from "./studios";
import { defaultPseudo, pseudoOf, type Pseudos } from "./pseudos";

const API = "/__agenticlab/voice";

type Cat = "demande" | "reponse" | "commande" | "fichier" | "message" | "sous-agent" | "tache" | "session";
interface Item {
  id: string;
  ts: number;
  sessionId: string;
  session: string;
  cwd: string;
  cat: Cat;
  title: string;
  body: string;
  summary?: string;
  to?: string | null;
}

const CATS: { id: Cat; label: string; color: string }[] = [
  { id: "reponse", label: "Réponses", color: "var(--green)" },
  { id: "demande", label: "Demandes", color: "var(--violet)" },
  { id: "tache", label: "Tâches", color: "var(--orange)" },
  { id: "message", label: "Messages", color: "var(--blue)" },
  { id: "commande", label: "Commandes", color: "#5fd4ff" },
  { id: "fichier", label: "Fichiers", color: "#c9a27a" },
  { id: "sous-agent", label: "Sous-agents", color: "#f0a3ff" },
  { id: "session", label: "Sessions", color: "var(--text-3)" },
];
const CAT = Object.fromEntries(CATS.map((c) => [c.id, c])) as Record<Cat, (typeof CATS)[number]>;
const hms = (ms: number) => new Date(ms).toLocaleTimeString("fr-FR", { hour12: false });

/** Studio of an event whose session is no longer open: inferred from its directory. */
function studioOfPath(cwd: string, session: string) {
  const code = session.toLowerCase().replace(/^[^a-z0-9]+/, "");
  return (
    ALL_STUDIOS.find((s) => s.prefix && code.startsWith(s.prefix)) ??
    ALL_STUDIOS.find((s) => s.match?.test(cwd)) ??
    ALL_STUDIOS[ALL_STUDIOS.length - 1]
  );
}

/** Agent text: code blocks kept verbatim, diff blocks coloured line by line (the agents' ASCII tables). */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/```/);
  return (
    <div className="rich">
      {parts.map((p, i) => {
        if (i % 2 === 0) return p.trim() ? <p key={i}>{p.trim()}</p> : null;
        const nl = p.indexOf("\n");
        const lang = nl >= 0 ? p.slice(0, nl).trim() : "";
        const code = (nl >= 0 ? p.slice(nl + 1) : p).replace(/\n$/, "");
        return (
          <pre key={i}>
            {lang === "diff"
              ? code.split("\n").map((l, j) => (
                  <span
                    key={j}
                    className={
                      l[0] === "+"
                        ? "d-add"
                        : l[0] === "-"
                          ? "d-del"
                          : l[0] === "!"
                            ? "d-warn"
                            : l[0] === "#"
                              ? "d-dim"
                              : ""
                    }
                  >
                    {l || " "}
                    {"\n"}
                  </span>
                ))
              : code}
          </pre>
        );
      })}
    </div>
  );
}

export default function Activity({ agents, pseudos }: { agents: AgentView[]; pseudos: Pseudos }) {
  const [items, setItems] = useState<Item[]>([]);
  const [off, setOff] = useState<Set<Cat>>(() => new Set<Cat>(["fichier"]));
  const [studio, setStudio] = useState("");
  const [who, setWho] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [paused, setPaused] = useState<Item[] | null>(null);
  const [digest, setDigest] = useState<{ busy: boolean; text: string | null }>({ busy: false, text: null });

  useEffect(() => {
    fetch(`${API}/feed`)
      .then((r) => r.json())
      .then((d) => setItems(d.feed ?? []))
      .catch(() => {});
    const hot = import.meta.hot;
    if (!hot) return;
    const on = (m: { type: "add" | "update"; item: Item }) =>
      setItems((list) =>
        m.type === "add" ? [...list, m.item].slice(-600) : list.map((x) => (x.id === m.item.id ? m.item : x)),
      );
    hot.on("agenticlab:feed", on);
    return () => hot.off("agenticlab:feed", on);
  }, []);

  const bySession = useMemo(() => new Map(agents.map((a) => [a.sessionId, a])), [agents]);
  /** Who is speaking: the agent's nickname, never the session name or an @-handle. */
  const author = (it: Item) => {
    const a = bySession.get(it.sessionId);
    if (a) return { name: a.displayName, studio: studioById(a.studio) };
    if (it.session === "Aris") return { name: "Aris", studio: studioById("agenticlab") };
    return {
      name: it.session ? pseudoOf(pseudos, it.session) : "Session fermée",
      studio: studioOfPath(it.cwd, it.session),
    };
  };
  /** In a title, the recipient's session name is replaced by its nickname. */
  const clean = (it: Item, text: string) => {
    if (!it.to) return text;
    const target = agents.find((a) => [a.codeName, a.sessionId].includes(it.to!) || a.codeName.includes(it.to!));
    return text.replace(
      it.to,
      target?.displayName ?? (/^local_|^[0-9a-f-]{20,}$/i.test(it.to) ? "une autre session" : defaultPseudo(it.to)),
    );
  };

  const source = paused ?? items;
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return source
      .map((it) => ({ it, by: author(it) }))
      .filter(
        ({ it, by }) =>
          !off.has(it.cat) &&
          (!studio || by.studio.id === studio) &&
          (!who || by.name === who) &&
          (!needle || `${by.name} ${it.title} ${it.summary ?? ""} ${it.body}`.toLowerCase().includes(needle)),
      )
      .reverse()
      .slice(0, 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, off, studio, who, q, bySession, pseudos]);

  const counts = useMemo(() => {
    const c = new Map<Cat, number>();
    for (const it of source) c.set(it.cat, (c.get(it.cat) ?? 0) + 1);
    return c;
  }, [source]);
  const names = useMemo(() => [...new Set(source.map((it) => author(it).name))].sort(), [source, bySession, pseudos]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (c: Cat) =>
    setOff((s) => {
      const n = new Set(s);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });

  /** Overall summary of what is displayed, written by the local model. */
  const summarizeAll = async () => {
    setDigest({ busy: true, text: null });
    const lines = rows
      .filter(({ it }) => it.cat === "reponse" || it.cat === "tache" || it.cat === "demande" || it.cat === "message")
      .slice(0, 40)
      .reverse()
      .map(
        ({ it, by }) =>
          `${hms(it.ts)} · ${by.studio.label} · ${by.name} · ${CAT[it.cat].label} : ${it.summary ?? clean(it, it.title)}`,
      );
    try {
      const r = await fetch(`${API}/chat`, {
        method: "POST",
        body: JSON.stringify({
          context: "(sans objet)",
          messages: [
            {
              role: "user",
              content: `Voici le fil d'activité récent des agents. Fais-en un point de situation pour le directeur : une phrase par studio, puis une phrase sur ce qui attend sa décision. Ne cite que ce qui figure dans le fil.\n\n${lines.join("\n") || "(aucune activité)"}`,
            },
          ],
        }),
      });
      const d = await r.json();
      setDigest({ busy: false, text: r.ok ? d.text : (d.error ?? "Le modèle local ne répond pas.") });
    } catch {
      setDigest({ busy: false, text: "Le modèle local ne répond pas." });
    }
  };

  return (
    <main className="activity">
      <header className="act-bar">
        <div className="act-cats" role="group" aria-label="Catégories">
          {CATS.map((c) => (
            <button
              key={c.id}
              className={`chip ${off.has(c.id) ? "" : "on"}`}
              style={{ "--c": c.color } as React.CSSProperties}
              onClick={() => toggle(c.id)}
              aria-pressed={!off.has(c.id)}
            >
              <span className="sq" style={{ background: off.has(c.id) ? "var(--line-2)" : c.color }} />
              {c.label}
              <span className="mono dim">{counts.get(c.id) ?? 0}</span>
            </button>
          ))}
        </div>
        <div className="act-filters">
          <select value={studio} onChange={(e) => setStudio(e.target.value)} aria-label="Studio">
            <option value="">Tous les studios</option>
            {ALL_STUDIOS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Agent">
            <option value="">Tous les agents</option>
            {names.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <input
            type="search"
            className="search"
            placeholder="Chercher dans l'activité"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Chercher"
          />
          <button
            className={`tool ${paused ? "on" : ""}`}
            onClick={() => setPaused(paused ? null : items)}
            aria-pressed={!!paused}
          >
            {paused
              ? `Reprendre (${items.length - paused.length} nouveau${items.length - paused.length > 1 ? "x" : ""})`
              : "Pause"}
          </button>
          <button className="tool" onClick={() => void summarizeAll()} disabled={digest.busy}>
            {digest.busy ? "Résumé…" : "Résumer"}
          </button>
        </div>
      </header>

      {digest.text && (
        <div className="act-digest">
          <span className="cap">Point de situation</span>
          <p>{digest.text}</p>
          <button className="tool" onClick={() => setDigest({ busy: false, text: null })}>
            Fermer
          </button>
        </div>
      )}

      <div className="act-head" aria-hidden>
        <span>Heure</span>
        <span>Agent</span>
        <span>Type</span>
        <span>Ce qui se passe</span>
      </div>
      <ol className="act-list">
        {rows.map(({ it, by }) => {
          const c = CAT[it.cat] ?? CAT.session;
          const more = !!it.body && it.body.trim() !== it.title.trim();
          return (
            <li
              key={it.id}
              style={{ "--c": c.color, "--accent": hexCss(by.studio.accent) } as React.CSSProperties}
              className={open === it.id ? "open" : ""}
            >
              <button
                className="act-row"
                onClick={() => more && setOpen(open === it.id ? null : it.id)}
                aria-expanded={more ? open === it.id : undefined}
                data-more={more}
              >
                <span className="mono dim">{hms(it.ts)}</span>
                <span className="act-who">
                  <b>{by.name}</b>
                  <small>{by.studio.label}</small>
                </span>
                <span className="act-cat">{c.label.replace(/s$/, "")}</span>
                <span className="act-what">{it.summary ?? clean(it, it.title)}</span>
              </button>
              {open === it.id && more && (
                <div className="act-body">{it.cat === "commande" ? <pre>{it.body}</pre> : <Rich text={it.body} />}</div>
              )}
            </li>
          );
        })}
      </ol>
      {!rows.length && (
        <p className="empty">
          {source.length
            ? "Rien ne correspond aux filtres."
            : "Aucune activité captée pour l'instant. Les demandes, réponses, commandes et messages des agents apparaîtront ici dès leur prochaine action."}
        </p>
      )}
    </main>
  );
}
