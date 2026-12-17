import { describe, expect, it } from "vitest";
import { firstLine, flat, lev, norm, oneLine, sound, tokens } from "../text.mjs";

describe("norm", () => {
  it("lower-cases and strips diacritics", () => {
    expect(norm("Où en est l'État des TÂCHES ?")).toBe("ou en est l'etat des taches ?");
  });
});

describe("tokens", () => {
  it("drops stop words and one-letter words", () => {
    expect(tokens("Où en est l'état des tâches ?")).toEqual(["etat", "tache"]);
    expect(tokens("the state of the server")).toEqual(["state", "server"]);
  });

  it("stems a plural s or x only on words longer than four letters", () => {
    expect(tokens("Les personnages du studio")).toEqual(["personnage", "studio"]);
    expect(tokens("shaders chevaux")).toEqual(["shader", "chevau"]);
    expect(tokens("eaux bus")).toEqual(["eaux", "bus"]);
  });

  it("splits on anything that is not a letter or a digit", () => {
    expect(tokens("ACTIVE_TASKS.md — build-v2")).toEqual(["active", "task", "md", "build", "v2"]);
  });
});

describe("sound", () => {
  it("gives the same key to a name and to the way Whisper mishears it", () => {
    expect(sound("Fizzanime")).toBe("fisanim");
    expect(sound("Phys Anim")).toBe("fisanim");
    expect(sound("Fizzanime")).toBe(sound("Phys Anim"));
  });

  it("ignores accents, case, spaces, doubled letters and a final e", () => {
    expect(sound("Éllie")).toBe(sound("eli"));
    expect(sound("Water FX")).toBe("waterfx");
    expect(sound("  ")).toBe("");
  });
});

describe("lev", () => {
  it("counts insertions, deletions and substitutions", () => {
    expect(lev("kitten", "sitting")).toBe(3);
    expect(lev("", "abc")).toBe(3);
    expect(lev("abc", "")).toBe(3);
    expect(lev("same", "same")).toBe(0);
  });
});

describe("oneLine / flat / firstLine", () => {
  it("collapses whitespace and cuts", () => {
    expect(oneLine("  a\n b\t c  ", 4)).toBe("a b ");
    expect(oneLine(null, 10)).toBe("");
    expect(flat("  a\n\n b  ")).toBe("a b");
  });

  it("takes the first meaningful line without its Markdown markup", () => {
    expect(firstLine("\n## Corrige l'animation\nde marche")).toBe("Corrige l'animation");
    expect(firstLine("> - [OK] Build passé\nsuite")).toBe("[OK] Build passé");
    expect(firstLine("ok\n")).toBe("");
  });
});
