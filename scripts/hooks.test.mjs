import { describe, expect, it } from "vitest";
import { addHooks, hasHooks, hookCommand, removeHooks, wantedHooks } from "./hooks.mjs";

describe("Claude Code hook installation", () => {
  const other = { type: "command", command: "prettier --write ." };

  it("adds one entry per event and keeps unrelated settings", () => {
    const next = addHooks({ model: "opus", hooks: { Stop: [{ hooks: [other] }] } }, 1440);
    expect(next.model).toBe("opus");
    expect(Object.keys(next.hooks).sort()).toEqual(Object.keys(wantedHooks(1440)).sort());
    expect(next.hooks.Stop).toHaveLength(2);
    expect(next.hooks.Stop[0].hooks[0]).toEqual(other);
    expect(hasHooks(next)).toBe(true);
  });

  it("is idempotent", () => {
    const once = addHooks({}, 1440);
    expect(addHooks(once, 1440)).toEqual(once);
  });

  it("follows the configured port", () => {
    const next = addHooks(addHooks({}, 1440), 1500);
    expect(next.hooks.Stop).toHaveLength(1);
    expect(next.hooks.Stop[0].hooks[0].command).toContain("localhost:1500");
  });

  it("removes only its own entries", () => {
    const start = { theme: "dark", hooks: { Stop: [{ hooks: [other] }] } };
    expect(removeHooks(addHooks(start, 1440))).toEqual(start);
    expect(removeHooks(addHooks({}, 1440))).toEqual({});
  });

  it("does not mutate its input", () => {
    const start = { hooks: { Stop: [{ hooks: [other] }] } };
    const copy = structuredClone(start);
    addHooks(start, 1440);
    removeHooks(start);
    expect(start).toEqual(copy);
  });

  it("keeps the SessionStart reply and discards the others", () => {
    expect(hookCommand(1440)).toContain(">/dev/null 2>&1");
    expect(wantedHooks(1440).SessionStart.hooks[0].command).not.toContain(">/dev/null 2>&1");
    expect(wantedHooks(1440).SessionStart.hooks[0].async).toBeUndefined();
  });
});
