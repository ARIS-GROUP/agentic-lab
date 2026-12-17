import { describe, expect, it } from "vitest";
import { isNewer } from "../version.mjs";

describe("isNewer", () => {
  it.each([
    ["0.3.0", "0.2.0", true],
    ["0.10.0", "0.9.3", true],
    ["1.0.0", "0.99.99", true],
    ["0.2.0", "0.2.0", false],
    ["0.2.0", "0.3.0", false],
    ["0.2.1", "0.2", true],
    ["0.3.0-beta", "0.2.0", true],
  ])("%s newer than %s: %s", (a, b, want) => expect(isNewer(a, b)).toBe(want));
});
