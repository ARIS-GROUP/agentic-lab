import { afterEach, describe, expect, it } from "vitest";
import {
  ALL_STUDIOS,
  FREELANCE,
  STUDIOS,
  applyStudios,
  hexCss,
  jobById,
  studioById,
  type StudioConfig,
} from "./studios";

const defaults: StudioConfig[] = STUDIOS.map((s) => ({
  id: s.id,
  label: s.label,
  tagline: s.tagline,
  match: s.match?.source ?? null,
  prefix: s.prefix,
  accent: hexCss(s.accent),
  decor: s.decor,
}));
afterEach(() => applyStudios(defaults));

describe("applyStudios", () => {
  it("replaces the list in place and keeps the freelance studio last", () => {
    const before = ALL_STUDIOS;
    applyStudios([{ id: "one", label: "One", prefix: "one-", match: "one", accent: "#112233" }]);
    expect(ALL_STUDIOS).toBe(before);
    expect(STUDIOS.map((s) => s.id)).toEqual(["one"]);
    expect(ALL_STUDIOS.map((s) => s.id)).toEqual(["one", FREELANCE.id]);
    expect(STUDIOS[0].accent).toBe(0x112233);
    expect(STUDIOS[0].match?.test("C:/work/ONE-app")).toBe(true);
  });

  it("falls back to built-in colours when a value is missing or malformed", () => {
    const first = STUDIOS[0];
    applyStudios([{ id: "x", label: "X", accent: "orange" }]);
    expect(STUDIOS[0].accent).toBe(first.accent);
    expect(STUDIOS[0].floor).toEqual(first.floor);
    expect(STUDIOS[0].decor).toBe(first.decor);
  });

  it("survives an invalid regular expression", () => {
    applyStudios([{ id: "x", label: "X", match: "(" }]);
    expect(STUDIOS[0].match).toBeNull();
  });

  it("ignores an empty or unusable list", () => {
    const ids = STUDIOS.map((s) => s.id);
    applyStudios([]);
    applyStudios([
      { id: "", label: "" },
      { id: FREELANCE.id, label: "Clash" },
    ]);
    expect(STUDIOS.map((s) => s.id)).toEqual(ids);
  });
});

describe("lookups", () => {
  it("returns the freelance studio for an unknown id", () => {
    expect(studioById("nope")).toBe(FREELANCE);
  });
  it("returns the general job for an unknown id", () => {
    expect(jobById("nope").id).toBe("general");
  });
  it("formats a colour as CSS", () => {
    expect(hexCss(0x0a0b0c)).toBe("#0a0b0c");
  });
});
