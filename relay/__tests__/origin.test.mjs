import { describe, expect, it } from "vitest";
import { isForeignOrigin } from "../origin.mjs";

describe("isForeignOrigin", () => {
  it("lets local tools through (no Origin header)", () => {
    expect(isForeignOrigin({}, 1440)).toBe(false);
    expect(isForeignOrigin(undefined, 1440)).toBe(false);
  });
  it("accepts the window's own origins", () => {
    expect(isForeignOrigin({ origin: "http://localhost:1440" }, 1440)).toBe(false);
    expect(isForeignOrigin({ origin: "http://127.0.0.1:1440/" }, 1440)).toBe(false);
    expect(isForeignOrigin({ origin: "tauri://localhost" }, 1440)).toBe(false);
  });
  it("refuses another site, another port and opaque origins", () => {
    expect(isForeignOrigin({ origin: "https://example.com" }, 1440)).toBe(true);
    expect(isForeignOrigin({ origin: "http://localhost:3000" }, 1440)).toBe(true);
    expect(isForeignOrigin({ origin: "null" }, 1440)).toBe(true);
  });
  it("refuses a cross-site fetch that carries no Origin", () => {
    expect(isForeignOrigin({ "sec-fetch-site": "cross-site" }, 1440)).toBe(true);
    expect(isForeignOrigin({ "sec-fetch-site": "same-origin" }, 1440)).toBe(false);
  });
});
