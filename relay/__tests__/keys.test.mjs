import { describe, expect, it } from "vitest";
import { KEYS } from "../keys.mjs";

describe("known API keys", () => {
  it("lists only the optional services, by their voice.env names", () => {
    expect(KEYS.map((k) => k.name)).toEqual(["ELEVENLABS_API_KEY", "TAVILY_API_KEY", "BRAVE_API_KEY"]);
  });
});
