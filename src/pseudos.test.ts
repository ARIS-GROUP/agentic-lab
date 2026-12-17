import { describe, expect, it } from "vitest";
import { defaultPseudo, pseudoOf } from "./pseudos";

describe("defaultPseudo", () => {
  it("drops the studio prefix and capitalises the words", () => {
    expect(defaultPseudo("game-flowmaster1-back")).toBe("Flowmaster1 Back");
    expect(defaultPseudo("agent-phys-anim")).toBe("Phys Anim");
  });
  it("keeps a name that already contains spaces", () => {
    expect(defaultPseudo("New IP research")).toBe("New IP research");
  });
  it("ignores leading decoration and anything after '::'", () => {
    expect(defaultPseudo("🙂 research-lead :: Director")).toBe("Lead");
    expect(defaultPseudo("✨research-lead")).toBe("Lead");
  });
  it("never returns an empty name", () => {
    expect(defaultPseudo("")).toBe("Agent");
    expect(defaultPseudo("---")).toBe("Agent");
  });
  it("caps the length", () => {
    expect(defaultPseudo("a".repeat(80)).length).toBeLessThanOrEqual(40);
  });
});

describe("pseudoOf", () => {
  it("prefers a stored pseudo", () => {
    expect(pseudoOf({ "game-app": "Appy" }, "game-app")).toBe("Appy");
    expect(pseudoOf({}, "game-app")).toBe("App");
  });
});
