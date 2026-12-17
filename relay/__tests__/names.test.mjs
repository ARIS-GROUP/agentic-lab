import { describe, expect, it } from "vitest";
import { derivePseudo, namedIn, resolveAgents } from "../names.mjs";

const studios = [
  { id: "game", label: "Game Studio", prefix: "game-" },
  { id: "platform", label: "Platform", prefix: "platform-" },
];

const roster = [
  { name: "game-phys-anim", pseudo: "Phys Anim", sessionId: "s1", studio: "Game Studio", studioId: "game" },
  { name: "game-water-fx", pseudo: "Water Fx", sessionId: "s2", studio: "Game Studio", studioId: "game" },
  { name: "game-app", pseudo: "App", sessionId: "s3", studio: "Game Studio", studioId: "game" },
  { name: "platform-api", pseudo: "Gateway", sessionId: "s4", studio: "Platform", studioId: "platform" },
];
const names = (agents) => agents.map((a) => a.name);

describe("derivePseudo", () => {
  it("drops the studio prefix and capitalizes the words", () => {
    expect(derivePseudo("game-flowmaster1-back", studios)).toBe("Flowmaster1 Back");
    expect(derivePseudo("platform-api_gateway", studios)).toBe("Api Gateway");
  });

  it("keeps the whole name when no studio prefix matches", () => {
    expect(derivePseudo("game-flowmaster1-back")).toBe("Game Flowmaster1 Back");
    expect(derivePseudo("research-notes", studios)).toBe("Research Notes");
  });

  it("drops a generic agent- prefix", () => {
    expect(derivePseudo("agent-code_review", studios)).toBe("Code Review");
  });

  it("keeps a name that already has spaces, without its leading emoji or its ::suffix", () => {
    expect(derivePseudo("🤖 My Agent::1234", studios)).toBe("My Agent");
  });

  it("falls back to Agent and never exceeds 40 characters", () => {
    expect(derivePseudo("", studios)).toBe("Agent");
    expect(derivePseudo(null, studios)).toBe("Agent");
    expect(derivePseudo("x".repeat(60), studios)).toHaveLength(40);
  });
});

describe("resolveAgents", () => {
  it("finds an agent by its exact pseudo or session name", () => {
    expect(names(resolveAgents(["Water Fx"], roster))).toEqual(["game-water-fx"]);
    expect(names(resolveAgents(["platform-api"], roster))).toEqual(["platform-api"]);
  });

  it("finds an agent whose name was misheard", () => {
    expect(names(resolveAgents(["Fizzanime"], roster))).toEqual(["game-phys-anim"]);
    expect(names(resolveAgents(["Wateur FX"], roster))).toEqual(["game-water-fx"]);
    expect(names(resolveAgents(["Gatway"], roster))).toEqual(["platform-api"]);
  });

  it("returns every agent for 'tous' / 'tout le monde'", () => {
    expect(resolveAgents(["tous"], roster)).toHaveLength(4);
    expect(resolveAgents(["tout le monde"], roster)).toHaveLength(4);
  });

  it("returns the agents of a named studio, and lets the studio win over 'tous'", () => {
    expect(names(resolveAgents(["Game Studio"], roster))).toEqual(["game-phys-anim", "game-water-fx", "game-app"]);
    expect(names(resolveAgents(["tous", "Platform"], roster))).toEqual(["platform-api"]);
  });

  it("returns each agent once and ignores unknown or too short names", () => {
    expect(names(resolveAgents(["Phys Anim", "Fizzanime", "zz", "Xylophone"], roster))).toEqual(["game-phys-anim"]);
    expect(resolveAgents([], roster)).toEqual([]);
    expect(resolveAgents(["Phys Anim"], [])).toEqual([]);
  });
});

describe("namedIn", () => {
  const found = (text) => Object.fromEntries(namedIn(text, roster));

  it("spots a pseudo said as is, in French or in English", () => {
    expect(found("Demande à Water Fx de vérifier le rendu")).toEqual({ "game-water-fx": "Water Fx" });
    expect(found("Tell Gateway to restart")).toEqual({ "platform-api": "Gateway" });
  });

  it("spots a misheard pseudo", () => {
    expect(found("Qu'est-ce qu'a dit Fizzanime ?")).toEqual({ "game-phys-anim": "Phys Anim" });
    expect(found("Il fait quoi Fiz Anim ?")).toEqual({ "game-phys-anim": "Phys Anim" });
  });

  it("spots a short pseudo only when said exactly", () => {
    expect(found("Dis à App de tester")).toEqual({ "game-app": "App" });
    expect(found("Dis-lui d'appeler le client")).toEqual({});
  });

  it("spots several agents, in order of appearance", () => {
    expect([...namedIn("Gateway et Phys Anim doivent se parler", roster).values()]).toEqual(["Gateway", "Phys Anim"]);
  });

  it("accepts a longer word that starts with the first word of a pseudo", () => {
    expect(found("Relance Waterworks")).toEqual({ "game-water-fx": "Water Fx" });
  });

  it("finds nobody in a sentence without a name", () => {
    expect(found("Quelle heure est-il ?")).toEqual({});
    expect(namedIn("Fizzanime", []).size).toBe(0);
  });
});
