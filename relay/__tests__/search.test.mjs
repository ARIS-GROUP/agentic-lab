import { describe, expect, it } from "vitest";
import { addDocument, emptyIndex, finishIndex, newIndex, searchIndex, studioWords } from "../search.mjs";

const studios = [
  { id: "game", label: "Game Studio" },
  { id: "platform", label: "Platform" },
  { id: "op", label: "Orbit Project" },
];
const words = studioWords(studios);

/** An in-memory index: no file is read. */
function build(docs) {
  const index = newIndex();
  for (const d of docs) addDocument(index, { file: `/${d.studio}/${d.name}.md`, rel: `${d.name}.md`, ...d });
  return finishIndex(index);
}

const index = build([
  {
    studio: "Game Studio",
    name: "WATER",
    text: "# Eau\n\n## Avancement\n\nLa refonte de l'eau est terminée à 80 %. Les shaders de vagues restent à écrire avant la livraison.\n\n## Technique\n\nLe rendu de l'océan repose sur une grille projetée et un calcul de houle fait sur la carte graphique.\n",
  },
  {
    studio: "Game Studio",
    name: "CHARACTERS",
    text: "# Personnages\n\nTrois personnages sont livrés, deux sont en cours de modélisation. Le pipeline d'animation est stable.\n",
  },
  {
    studio: "Game Studio",
    name: "ROADMAP",
    text: "# Feuille de route\n\nAvancement général : la refonte de l'eau et les personnages sont suivis ici, semaine après semaine.\n",
  },
  {
    studio: "Platform",
    name: "API",
    text: "# API\n\n## Avancement\n\nLe serveur d'authentification est en production. La limitation de débit reste à faire.\n\n## Sécurité\n\nLes jetons expirent au bout d'une heure et sont renouvelés par le serveur.\n",
  },
]);

describe("studioWords", () => {
  it("names a studio by its id or by the first word of its label, and skips words of two letters or less", () => {
    expect(words).toEqual([
      ["game", "Game Studio"],
      ["platform", "Platform"],
      ["orbit", "Orbit Project"],
      ["agentic", "Agentic Lab"],
    ]);
  });
});

describe("addDocument", () => {
  it("splits a document by heading and keeps the heading trail as title", () => {
    const titles = index.chunks.filter((c) => c.name === "WATER").map((c) => c.title);
    expect(titles).toEqual(["Eau › Avancement", "Eau › Technique"]);
    expect(index.files).toBe(4);
  });

  it("skips excerpts shorter than 40 characters and cuts long sections into overlapping parts", () => {
    const idx = newIndex();
    addDocument(idx, {
      studio: "S",
      file: "/a.md",
      rel: "a.md",
      name: "a",
      text: `# Court\n\ntrop court\n\n# Long\n\n${"mot ".repeat(700)}`,
    });
    expect(idx.chunks.map((c) => c.title)).toEqual(["Long", "Long", "Long"]);
    expect(idx.chunks[0].text).toHaveLength(1500);
  });
});

describe("searchIndex", () => {
  const search = (q, k) => searchIndex(index, words, q, k);

  it("finds the best excerpt for a French question", () => {
    const hits = search("Qui s'occupe des personnages ?");
    expect(hits[0]).toMatchObject({ studio: "Game Studio", name: "CHARACTERS", title: "Personnages" });
    expect(hits[0].score).toBeGreaterThan(0);
  });

  it("matches a plural in the question with a singular in the text, and the other way round", () => {
    expect(search("le personnage")[0].name).toBe("CHARACTERS");
    expect(search("jeton")[0]).toMatchObject({ name: "API", title: "API › Sécurité" });
    expect(search("shader")[0].name).toBe("WATER");
  });

  it("answers an English question from French documents through synonyms", () => {
    expect(search("water rework").map((h) => h.name)).toContain("WATER");
    expect(search("security of the server")[0]).toMatchObject({ name: "API" });
  });

  it("only searches the documents of a studio named in the question", () => {
    const platform = search("authentification platform");
    expect(platform.length).toBeGreaterThan(0);
    expect(new Set(platform.map((h) => h.studio))).toEqual(new Set(["Platform"]));
    const game = search("serveur ou personnages du studio game");
    expect(game.length).toBeGreaterThan(0);
    expect(new Set(game.map((h) => h.studio))).toEqual(new Set(["Game Studio"]));
  });

  it("puts the roadmap first for a progress question", () => {
    const text = "# Refonte\n\nLa refonte du moteur de rendu avance bien, elle sera finie en mars.\n";
    const idx = build([
      { studio: "S", name: "NOTES", text },
      { studio: "S", name: "ROADMAP", text },
    ]);
    expect(searchIndex(idx, words, "refonte du moteur").map((h) => h.name)).toEqual(["NOTES", "ROADMAP"]);
    expect(searchIndex(idx, words, "avancement de la refonte du moteur").map((h) => h.name)).toEqual([
      "ROADMAP",
      "NOTES",
    ]);
    expect(searchIndex(idx, words, "what is the status of the refonte").map((h) => h.name)).toEqual([
      "ROADMAP",
      "NOTES",
    ]);
  });

  it("returns at most k excerpts, and at most two from the same document", () => {
    const idx = build([
      {
        studio: "S",
        name: "big",
        text: [1, 2, 3, 4]
          .map((n) => `# Partie ${n}\n\nLe moteur de rendu utilise un tampon de profondeur inversé, partie ${n}.\n`)
          .join("\n"),
      },
    ]);
    expect(searchIndex(idx, words, "tampon de profondeur")).toHaveLength(2);
    expect(search("avancement", 1)).toHaveLength(1);
  });

  it("returns nothing for an empty question, stop words only, an unknown word or an empty index", () => {
    expect(search("")).toEqual([]);
    expect(search("le la les")).toEqual([]);
    expect(search("xylophone")).toEqual([]);
    expect(searchIndex(emptyIndex(), words, "personnages")).toEqual([]);
  });
});
