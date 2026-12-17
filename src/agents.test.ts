import { describe, expect, it } from "vitest";
import { fmtAgo, fmtBytes, toAgentViews } from "./agents";
import type { SessionInfo } from "./types";

const session = (over: Partial<SessionInfo>): SessionInfo =>
  ({
    sessionId: "00000000-aaaa",
    pid: 1,
    cwd: "C:/work/misc",
    name: null,
    nameSource: null,
    agent: null,
    status: "idle",
    ...over,
  }) as SessionInfo;

describe("toAgentViews", () => {
  it("assigns a studio by code-name prefix, then folder, then name", () => {
    const [byPrefix, byFolder, byName, none] = toAgentViews([
      session({ sessionId: "1", agent: "platform-api", cwd: "C:/work/my-game" }),
      session({ sessionId: "2", name: "helper", cwd: "C:/work/my-game" }),
      session({ sessionId: "3", name: "research notes", cwd: "C:/tmp" }),
      session({ sessionId: "4", name: "scratch", cwd: "C:/tmp" }),
    ]);
    expect(byPrefix.studio).toBe("platform");
    expect(byFolder.studio).toBe("game");
    expect(byName.studio).toBe("research");
    expect(none.studio).toBe("other");
  });

  it("lets a manual assignment win and keeps the detected value", () => {
    const [a] = toAgentViews([session({ agent: "game-app" })], { "game-app": { studio: "research", job: "qa" } });
    expect(a.studio).toBe("research");
    expect(a.studioAuto).toBe("game");
    expect(a.job).toBe("qa");
  });

  it("gives duplicate identities distinct keys", () => {
    const views = toAgentViews([
      session({ sessionId: "1", agent: "game-app" }),
      session({ sessionId: "2", agent: "game-app" }),
    ]);
    expect(views.map((v) => v.key)).toEqual(["game-app", "game-app#2"]);
  });

  it("hides the relay's own helper sessions", () => {
    expect(toAgentViews([session({ cwd: "C:/Temp/agenticlab-relay" })])).toHaveLength(0);
  });

  it("maps unknown statuses to 'unknown' and keeps the raw value", () => {
    const [a] = toAgentViews([session({ status: "compacting" as SessionInfo["status"] })]);
    expect(a.status).toBe("unknown");
    expect(a.rawStatus).toBe("compacting");
  });

  it("uses a stored pseudo as display name", () => {
    const [a] = toAgentViews([session({ agent: "game-app" })], {}, { "game-app": "Appy" });
    expect(a.displayName).toBe("Appy");
    expect(a.codeName).toBe("game-app");
  });
});

describe("formatting", () => {
  it("formats byte counts", () => {
    expect(fmtBytes(512 * 1024 * 1024)).toMatch(/512/);
  });
  it("formats elapsed time and handles a missing timestamp", () => {
    expect(typeof fmtAgo(null, Date.now())).toBe("string");
    expect(typeof fmtAgo(Date.now() - 65_000, Date.now())).toBe("string");
  });
});
