import { t } from "../i18n";
// "Ville" (city) mode: a small town seen from a drone. One building per studio, the director's district to the north,
// and leisure places (park, café) where idle agents go for a walk.
// Depends only on AgentView and the studio table. Everything is drawn in code (no image assets).
import { Application, Container, Graphics, Text } from "pixi.js";
import type { AgentView } from "../core/types";
import { appConfig } from "../core/config";
import { ALL_STUDIOS, FREELANCE, jobById, studioById, type StudioDef } from "../core/studios";

// ── Classic 2:1 isometric projection (diamond grid, as in tactical games).
// ROT and K set the camera angle: 45° / 0.5 = classic isometric; 28° / 0.66 = "drone" view.
const ROT = (45 * Math.PI) / 180;
const COS = Math.cos(ROT),
  SIN = Math.sin(ROT);
const S = 45.25; // pixels per tile
const K = 0.5; // vertical squash of the ground (closer to 1 = more top-down view)
const HZ = 1; // height scale
const iso = (x: number, y: number) => ({ x: (x * COS - y * SIN) * S, y: (x * SIN + y * COS) * S * K });
const depth = (x: number, y: number) => Math.round((x * SIN + y * COS) * 100);
const SLOPE = Math.atan2(SIN * K, COS); // on-screen slant of a wall parallel to the X axis

// ── City layout (in tiles)
const ROAD = 3;
const MARGIN = 2;
const EXT = 58; // extent of the land around the city: the map always fills the screen
const YARD = 2; // yard between the sidewalk and the building
const IW = 10; // inner width of a building
const LW = 9; // width of the leisure column
const WALL_H = 74;
const COLS = 3;
const COL_DX = 3.1;
const FIRST_ROW = 4.2;
const ROW_DY = 2.6;
const LEAD = -1; // desk reserved for the studio coordinator
/** Lots assigned to studios, in order (the director's district takes lot 0,0; column 2 holds the leisure places). */
const STUDIO_LOTS: [number, number][] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [0, 2],
  [1, 2],
  [0, 3],
  [1, 3],
];
type Leisure = "park" | "cafe" | "court" | "hotel";

// ── Agent life
/** Where Aris, the relay between the director and the agents, stands: next to the director. */
const ARIS = { x: 6.9, y: 11.4 };
const ROAM = false; // true: agents idle for 10 minutes leave their desk and go to sleep at the hotel
const LEAVE_AFTER_MS = 10 * 60_000; // after its last piece of work, an agent stays at its desk for 10 more minutes before leaving
const WALK = 2.4; // tiles per second
const RUN = 6.5; // back to the desk when work resumes

const C = {
  sky: 0x111c17, // the land itself: the map has no edge
  plate: 0x171d26,
  road: 0x1b2029,
  walk: 0x2a313c,
  mark: 0x59626f,
  lot: 0x18202a,
  tree: 0x2f8f5f,
  treeHi: 0x45b57c,
  trunk: 0x5a4636,
  lamp: 0xffd98a,
  hq: 0x8f7fd0,
  gold: 0xe8c468,
};
const STATUS_HEX: Record<AgentView["status"], number> = {
  busy: 0x4c90f0,
  idle: 0x32a467,
  waiting: 0xec9a3c,
  unknown: 0x6d7682,
};
const SKIN = [0xf1c7a1, 0xe0ac7e, 0xc68a5c, 0x8d5a3b];
const HAIR = [0x2b1d14, 0x3b2a20, 0x6b4a2f, 0xc9a45c, 0x1b1f2a, 0x7a3b2e];
const FONT = "Segoe UI, sans-serif";

const shade = (c: number, f: number) => {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * f));
  const b = Math.min(255, Math.round((c & 255) * f));
  return (r << 16) | (g << 8) | b;
};
const rnd = (i: number) => {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const hash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
};
type Fill = number | { color: number; alpha: number };
type Pt = { x: number; y: number };

/** Box: origin (x,y) in tiles, size w×d tiles, height h, elevation z. */
function box(g: Graphics, x: number, y: number, w: number, d: number, h: number, color: number, z = 0, alpha = 1) {
  const p = (a: number, b: number, up: number) => {
    const q = iso(a, b);
    return [q.x, q.y - up * HZ];
  };
  const t = z + h;
  g.poly([...p(x + w, y, z), ...p(x + w, y + d, z), ...p(x + w, y + d, t), ...p(x + w, y, t)]).fill({
    color: shade(color, 0.56),
    alpha,
  });
  g.poly([...p(x, y + d, z), ...p(x + w, y + d, z), ...p(x + w, y + d, t), ...p(x, y + d, t)]).fill({
    color: shade(color, 0.8),
    alpha,
  });
  g.poly([...p(x, y, t), ...p(x + w, y, t), ...p(x + w, y + d, t), ...p(x, y + d, t)]).fill({ color, alpha });
}
/** Rectangle on the ground. */
function tile(g: Graphics, x: number, y: number, w: number, d: number, fill: Fill, z = 0) {
  const a = iso(x, y),
    b = iso(x + w, y),
    c = iso(x + w, y + d),
    e = iso(x, y + d),
    u = z * HZ;
  g.poly([a.x, a.y - u, b.x, b.y - u, c.x, c.y - u, e.x, e.y - u]).fill(fill);
}
/** Rectangle painted on a wall parallel to the X axis (plane y = const), between elevations z0 and z1. */
function faceX(g: Graphics, x0: number, x1: number, y: number, z0: number, z1: number, fill: Fill) {
  const a = iso(x0, y),
    b = iso(x1, y);
  g.poly([a.x, a.y - z0 * HZ, b.x, b.y - z0 * HZ, b.x, b.y - z1 * HZ, a.x, a.y - z1 * HZ]).fill(fill);
}
/** Rectangle painted on a wall parallel to the Y axis (plane x = const). */
function faceY(g: Graphics, x: number, y0: number, y1: number, z0: number, z1: number, fill: Fill) {
  const a = iso(x, y0),
    b = iso(x, y1);
  g.poly([a.x, a.y - z0 * HZ, b.x, b.y - z0 * HZ, b.x, b.y - z1 * HZ, a.x, a.y - z1 * HZ]).fill(fill);
}
/** Disc lying on the ground (radius in tiles). */
function disc(g: Graphics, x: number, y: number, r: number, z = 0) {
  const p = iso(x, y);
  return g.ellipse(p.x, p.y - z * HZ, r * S, r * S * K);
}
/** Cylindre (estrade, socle). */
function cyl(g: Graphics, x: number, y: number, r: number, h: number, color: number, z = 0) {
  const p = iso(x, y),
    rx = r * S,
    ry = r * S * K,
    y0 = p.y - z * HZ,
    y1 = y0 - h * HZ;
  g.ellipse(p.x, y0, rx, ry).fill(shade(color, 0.6));
  g.rect(p.x - rx, y1, rx * 2, y0 - y1).fill(shade(color, 0.6));
  g.ellipse(p.x, y1, rx, ry).fill(color);
}

function tree(g: Graphics, x: number, y: number, s = 1) {
  const p = iso(x, y);
  g.ellipse(p.x, p.y, 11 * s, 6 * s).fill({ color: 0x000000, alpha: 0.28 });
  g.rect(p.x - 1.5, p.y - 14 * s, 3, 14 * s).fill(C.trunk);
  g.circle(p.x, p.y - 22 * s, 11 * s).fill(C.tree);
  g.circle(p.x - 4 * s, p.y - 17 * s, 8 * s).fill(shade(C.tree, 0.85));
  g.circle(p.x + 3 * s, p.y - 26 * s, 6 * s).fill(C.treeHi);
}
function lamp(g: Graphics, x: number, y: number) {
  const p = iso(x, y);
  g.ellipse(p.x, p.y, 34, 22).fill({ color: C.lamp, alpha: 0.05 });
  g.ellipse(p.x, p.y, 18, 12).fill({ color: C.lamp, alpha: 0.07 });
  g.rect(p.x - 1, p.y - 34, 2, 34).fill(0x3a424d);
  g.circle(p.x, p.y - 36, 7).fill({ color: C.lamp, alpha: 0.18 });
  g.circle(p.x, p.y - 36, 3).fill(C.lamp);
}
function parasol(g: Graphics, x: number, y: number, color: number) {
  box(g, x - 0.4, y - 0.4, 0.8, 0.8, 2, 0x3d4658, 9);
  box(g, x - 0.06, y - 0.06, 0.12, 0.12, 9, 0x8a93a6);
  const p = iso(x, y);
  g.rect(p.x - 1, p.y - 34, 2, 26).fill(0x8a93a6);
  g.ellipse(p.x, p.y - 34, 24, 13).fill(color);
  g.ellipse(p.x, p.y - 36, 12, 6).fill(shade(color, 1.15));
}

/** Face: eyes (looking down at the keyboard if down) and smile. */
function drawFace(g: Graphics, y: number, down = false) {
  if (down) {
    g.rect(-3.4, y + 0.6, 2.4, 1).fill(0x1b1f2a);
    g.rect(1, y + 0.6, 2.4, 1).fill(0x1b1f2a);
  } else {
    g.circle(-2.3, y, 1.5).fill(0xffffff);
    g.circle(2.3, y, 1.5).fill(0xffffff);
    g.circle(-2.1, y + 0.2, 0.85).fill(0x1b1f2a);
    g.circle(2.5, y + 0.2, 0.85).fill(0x1b1f2a);
    g.moveTo(-1.7, y + 3.2)
      .lineTo(0, y + 4)
      .lineTo(1.7, y + 3.2)
      .stroke({ width: 0.8, color: 0x7a3b2e });
  }
}
/** Seated character, facing the viewer. phase: -1, 0, 1 for typing. */
function drawSeated(g: Graphics, shirt: number, skin: number, hair: number, phase: number, raise = false) {
  g.clear();
  g.ellipse(0, 1, 11, 5.5).fill({ color: 0x000000, alpha: 0.3 });
  g.roundRect(-8.5, -27, 17, 20, 4).fill(0x262c37); // chair back
  g.roundRect(-8.5, -27, 17, 3, 1.5).fill(0x343b48);
  g.rect(-1.2, -3, 2.4, 4).fill(0x1b1f2a);
  g.roundRect(-6, -10, 5.4, 9, 2).fill(0x20242e); // legs
  g.roundRect(0.6, -10, 5.4, 9, 2).fill(0x20242e);
  g.roundRect(-6.5, -25, 13, 17, 5).fill(shirt);
  g.roundRect(-10, -23 + phase, 4.5, 11, 2).fill(shade(shirt, 0.82));
  if (raise) g.roundRect(6, -37, 4.5, 15, 2).fill(shade(shirt, 0.82));
  else g.roundRect(5.5, -23 - phase, 4.5, 11, 2).fill(shade(shirt, 0.82));
  g.circle(0, -31.5, 6.2).fill(skin);
  g.ellipse(0, -35.6, 6.5, 3.6).fill(hair);
  g.rect(-6.4, -36, 2, 5).fill(hair);
  g.rect(4.4, -36, 2, 5).fill(hair);
  g.moveTo(-7.4, -33).arc(0, -33, 7.4, Math.PI, 0).stroke({ width: 1.6, color: 0x1b1f2a }); // headset
  g.roundRect(-8.8, -34, 2.6, 5.5, 1).fill(0x1b1f2a);
  g.roundRect(6.2, -34, 2.6, 5.5, 1).fill(0x1b1f2a);
  drawFace(g, -31.5, phase !== 0);
}
/** Character asleep in a bed: head on the pillow, the rest under the blanket (drawn by the bed). */
function drawSleeping(g: Graphics, skin: number, hair: number, blanket: number) {
  g.clear();
  const a = iso(0, 0),
    b = iso(0, 1); // the bed lies along the Y axis: head to the north
  const dx = b.x - a.x,
    dy = b.y - a.y;
  g.poly([
    -dx * 0.1 - 16,
    -dy * 0.1 - 2,
    -dx * 0.1 + 16,
    -dy * 0.1 + 6,
    dx * 0.75 + 16,
    dy * 0.75 + 6,
    dx * 0.75 - 16,
    dy * 0.75 - 2,
  ]).fill(blanket);
  g.poly([
    -dx * 0.1 - 16,
    -dy * 0.1 - 2,
    -dx * 0.1 + 16,
    -dy * 0.1 + 6,
    -dx * 0.02 + 16,
    -dy * 0.02 + 7,
    -dx * 0.02 - 16,
    -dy * 0.02 - 1,
  ]).fill(shade(blanket, 1.25));
  g.circle(-dx * 0.42, -dy * 0.42 - 3, 6).fill(skin);
  g.ellipse(-dx * 0.42 - 1, -dy * 0.42 - 6, 6.2, 3.6).fill(hair);
}
/** Standing character. step: -1, 0, 1 for walking. */
function drawStanding(g: Graphics, shirt: number, skin: number, hair: number, step: number) {
  g.clear();
  g.ellipse(0, 1, 8, 4.5).fill({ color: 0x000000, alpha: 0.35 });
  g.roundRect(-4.2, -12, 3.6, step === 1 ? 9 : 12, 1.5).fill(0x20242e);
  g.roundRect(0.6, -12, 3.6, step === -1 ? 9 : 12, 1.5).fill(0x20242e);
  g.roundRect(-6.5, -29, 13, 19, 5).fill(shirt);
  g.roundRect(-9.6, -27 + step, 4, 12, 2).fill(shade(shirt, 0.82));
  g.roundRect(5.6, -27 - step, 4, 12, 2).fill(shade(shirt, 0.82));
  g.circle(0, -35, 6).fill(skin);
  g.ellipse(0, -39, 6.3, 3.6).fill(hair);
  g.rect(-6.2, -39, 2, 5).fill(hair);
  g.rect(4.2, -39, 2, 5).fill(hair);
  drawFace(g, -35);
}

/** Workstation: desktop, screen, keyboard, chair. */
function drawWorkstation(g: Graphics, x: number, y: number, desk: number) {
  box(g, x, y, 0.08, 0.8, 11, shade(desk, 0.7));
  box(g, x + 1.52, y, 0.08, 0.8, 11, shade(desk, 0.7));
  box(g, x - 0.05, y - 0.03, 1.7, 0.9, 3, desk, 11);
  box(g, x + 0.7, y + 0.16, 0.2, 0.1, 3, 0x20252d, 14);
  box(g, x + 0.3, y + 0.12, 1.0, 0.07, 15, 0x0c0e12, 17);
  box(g, x + 0.45, y + 0.5, 0.7, 0.22, 1, 0x2a3038, 14);
  box(g, x + 0.58, y + 1.12, 0.46, 0.46, 2, 0x262c37, 7); // empty chair
  box(g, x + 0.78, y + 1.32, 0.06, 0.06, 7, 0x1b1f2a);
  box(g, x + 0.58, y + 1.52, 0.46, 0.07, 12, 0x2f3643, 9);
}
const slotXY = (fx: number, fy: number, idx: number) =>
  idx === LEAD
    ? { x: fx + 4.2, y: fy + 1.5 }
    : { x: fx + 0.7 + (idx % COLS) * COL_DX, y: fy + FIRST_ROW + Math.floor(idx / COLS) * ROW_DY };

/** Interior furnishing specific to each decor, along the back wall. */
function drawInterior(g: Graphics, def: StudioDef, fx: number, fy: number) {
  const a = def.accent;
  // Coordination board behind the coordinator's desk
  faceX(g, fx + 3.4, fx + 6.6, fy + 0.02, 24, 56, 0xdfe5ee);
  [0xf2b84b, a, 0x4cd08a, 0xff6f91].forEach((c, i) =>
    faceX(g, fx + 3.65 + i * 0.72, fx + 4.15 + i * 0.72, fy + 0.03, 32 + (i % 2) * 9, 40 + (i % 2) * 9, c),
  );

  if (def.decor === "arcade") {
    [0x5b3fb0, 0xd0562f, 0x2f8fbf].forEach((c, i) => {
      const x = fx + 0.3 + i * 1.0;
      box(g, x, fy + 0.3, 0.8, 0.8, 20, c);
      box(g, x, fy + 0.3, 0.8, 0.45, 18, shade(c, 0.85), 20);
      faceX(g, x + 0.1, x + 0.7, fy + 0.76, 23, 35, { color: i === 1 ? 0x5fd4ff : a, alpha: 0.95 });
      box(g, x + 0.25, fy + 0.85, 0.12, 0.12, 4, 0xff4d6d, 20);
    });
    box(g, fx + 7.0, fy + 0.5, 2.4, 0.9, 8, 0x7a4ab5); // sofa
    box(g, fx + 7.0, fy + 0.35, 2.4, 0.25, 17, 0x8d5bd0);
    box(g, fx + 7.6, fy + 1.9, 1.2, 0.7, 6, 0x2a2140); // coffee table
    box(g, fx + 7.9, fy + 2.05, 0.25, 0.25, 4, a, 6);
    faceX(g, fx + 7.2, fx + 9.4, fy + 0.03, 34, 56, { color: 0xff5fa2, alpha: 0.22 });
    faceX(g, fx + 7.35, fx + 9.25, fy + 0.04, 39, 51, { color: 0xff5fa2, alpha: 0.75 });
  } else if (def.decor === "bunker") {
    box(g, fx + 0.3, fy + 0.3, 0.9, 0.9, 15, 0x5f6748);
    box(g, fx + 1.3, fy + 0.3, 0.9, 0.9, 15, 0x50573d);
    box(g, fx + 0.75, fy + 0.4, 0.85, 0.75, 13, 0x6b7450, 15);
    box(g, fx + 2.4, fy + 0.3, 0.5, 0.5, 40, 0x1f2529); // network rack
    [10, 18, 26, 34].forEach((z, i) => faceX(g, fx + 2.47, fx + 2.83, fy + 0.81, z, z + 2, i % 2 ? a : 0xff4d6d));
    box(g, fx + 6.9, fy + 0.35, 2.7, 0.8, 16, 0x2b3530); // tactical console
    for (let i = 0; i < 3; i++) {
      box(g, fx + 7.0 + i * 0.86, fy + 0.4, 0.74, 0.1, 14, 0x0f1513, 18);
      faceX(g, fx + 7.05 + i * 0.86, fx + 7.69 + i * 0.86, fy + 0.51, 20, 31, {
        color: [a, 0x5fd4ff, 0xff4d6d][i],
        alpha: 0.75,
      });
    }
    for (let i = 0; i < 7; i++)
      faceX(g, fx + 0.2 + i * 0.44, fx + 0.42 + i * 0.44, fy + 0.02, 3, 8, i % 2 ? 0x12161a : 0xf2b84b);
  } else if (def.decor === "lab") {
    box(g, fx + 0.3, fy + 0.35, 2.8, 0.8, 13, 0xcfd9e4); // lab bench
    [0x5fd4ff, 0x4cd08a, 0xf0a3ff, 0xf2b84b, 0x5fd4ff].forEach((c, i) => {
      box(g, fx + 0.5 + i * 0.5, fy + 0.6, 0.18, 0.18, 5 + (i % 3) * 3, c, 13, 0.9);
    });
    box(g, fx + 7.0, fy + 0.4, 1.0, 1.0, 8, 0x2b3a4d); // prototype stand
    box(g, fx + 7.25, fy + 0.65, 0.5, 0.5, 16, a, 14, 0.85);
    box(g, fx + 7.1, fy + 0.5, 0.8, 0.8, 2, 0xdfe5ee, 8);
    box(g, fx + 8.5, fy + 0.4, 0.5, 0.5, 9, 0x8a6a4f);
    const p = iso(fx + 8.75, fy + 0.65);
    g.circle(p.x, p.y - 20, 9).fill(C.tree);
    g.circle(p.x + 3, p.y - 25, 5).fill(C.treeHi);
    box(g, fx + 9.3, fy + 1.7, 0.5, 1.8, 32, 0xb8c4d0); // sample cabinet
    faceY(g, fx + 9.81, fy + 1.8, fy + 3.4, 6, 28, { color: a, alpha: 0.25 });
  } else {
    box(g, fx + 0.4, fy + 0.5, 2.4, 0.9, 8, 0x3d4658);
    box(g, fx + 0.4, fy + 0.35, 2.4, 0.25, 17, 0x485266);
    box(g, fx + 7.3, fy + 0.4, 1.6, 0.7, 16, 0x5a4636); // counter
    box(g, fx + 7.5, fy + 0.5, 0.4, 0.4, 12, 0x30343f, 16);
    faceX(g, fx + 7.55, fx + 7.85, fy + 0.91, 20, 24, 0xff4d6d);
  }
}

interface Zone {
  def: StudioDef;
  c: number;
  r: number;
  bx: number;
  by: number;
  fx: number;
  fy: number;
  towerH: number;
  root: Container;
  lights: Graphics;
  sub: Text;
  busy: number;
  wait: number;
  total: number;
}
/** Destination of a walk: pts goes from the sidewalk (lot entrance) to the point itself. */
interface Anchor {
  c: number;
  r: number;
  pts: Pt[];
}
interface Spot extends Anchor {
  taken: string | null;
  court: number;
  sleep: boolean;
}
/** Basketball hoop: ground position of the rim, and rim height. */
interface Court {
  hoop: Pt;
  rim: number;
}

/** Car: drives along a road (x or y axis), in its lane, and brakes if something is ahead. */
interface Car {
  g: Graphics;
  axis: "x" | "y";
  lane: number;
  dir: 1 | -1;
  pos: number;
  v: number;
  vmax: number;
  lo: number;
  hi: number;
}
/** Pedestrian: walks around a block on the sidewalk. */
interface Npc {
  g: Graphics;
  x0: number;
  y0: number;
  w: number;
  d: number;
  s: number;
  v: number;
  shirt: number;
  skin: number;
  hair: number;
  step: number;
  wait: number;
}
const CAR_COLORS = [0xd9483b, 0x3f7fd9, 0xe6edf5, 0x2e3440, 0xe0b040, 0x4cd08a, 0x8f7fd0, 0xff9f43];
const NPC_SHIRTS = [0x5b7cfa, 0xd9603b, 0x4f8f8a, 0xb07cf0, 0xc9a27a, 0x7fbf4f, 0xe6edf5, 0xd9483b, 0x3f5fbf];

interface DeskView {
  root: Container;
  screen: Graphics;
  char: Graphics;
  ring: Graphics;
  pill: Container;
  pillBg: Graphics;
  name: Text;
  job: Text;
  bubble: Text;
  agent: AgentView;
  slot: Pt;
  phase: number;
  skin: number;
  hair: number;
  seed: number;
  // Life away from the desk
  mode: "desk" | "out" | "back";
  walker: Graphics;
  pos: Pt;
  path: Pt[] | null;
  seg: number;
  from: Anchor | null;
  spot: Spot | null;
  restUntil: number;
  step: number;
  speech: Container | null;
  speechUntil: number;
}

export class OfficeScene {
  readonly app = new Application();
  private world = new Container();
  private ground = new Graphics();
  private city = new Container();
  private outBack = new Graphics();
  private outFront = new Graphics();
  private street = new Graphics();
  private walkers = new Container();
  private skyline = new Container();
  private fx = new Graphics();
  private labels = new Container();
  private hqTag: Container | null = null;
  private arisTag: Container | null = null;
  private zones = new Map<string, Zone>();
  private desks = new Map<string, DeskView>();
  private spots: Spot[] = [];
  private beds: Pt[] = [];
  private offline: { name: string; pseudo: string }[] = [];
  private offlineLayer = new Container();
  /** Below the buildings: walls naturally hide whatever drives or walks behind them. */
  private traffic = new Container();
  private cars: Car[] = [];
  private npcs: Npc[] = [];
  private courts: Court[] = [];
  /** Slots per studio: they stay stable as long as the agent does not change studio. */
  private slots = new Map<string, Map<string, number>>();
  private B = 14; // side of a lot
  private cols = 3;
  private rows = 2;
  private layoutKey = "";
  private time = 0;
  private selected: string | null = null;
  private dragging = false;
  private dragMoved = false;
  private cam: { x: number; y: number; s: number } | null = null;
  private onSelect: (key: string | null) => void;
  private focused = true;
  private visible = true;
  private ready = false;
  private destroyed = false;

  constructor(onSelect: (key: string | null) => void) {
    this.onSelect = onSelect;
  }

  async init(host: HTMLElement) {
    await this.app.init({
      resizeTo: host,
      background: C.sky,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      powerPreference: "low-power",
      preference: "webgl",
    });
    if (this.destroyed) return this.app.destroy(true, { children: true });
    host.appendChild(this.app.canvas);
    this.app.stage.addChild(this.world);
    this.traffic.sortableChildren = true;
    this.world.addChild(
      this.ground,
      this.outBack,
      this.traffic,
      this.city,
      this.street,
      this.walkers,
      this.skyline,
      this.outFront,
      this.fx,
      this.labels,
    );
    this.walkers.sortableChildren = true;
    this.walkers.addChild(this.offlineLayer);
    this.ready = true;
    this.setAgents([]);
    this.bindCamera(this.app.canvas);
    this.app.ticker.add((t) => this.update(t.deltaMS));
    this.applyFps();
  }

  destroy() {
    this.destroyed = true;
    if (this.ready) this.app.destroy(true, { children: true });
  }

  setFocus(focused: boolean) {
    this.focused = focused;
    this.applyFps();
  }

  setVisible(visible: boolean) {
    this.visible = visible;
    this.applyFps();
  }

  private applyFps() {
    if (!this.ready) return;
    if (!this.visible) return this.app.ticker.stop();
    this.app.ticker.maxFPS = this.focused ? 30 : 10;
    if (!this.app.ticker.started) this.app.ticker.start();
  }

  // ───────────────────────── City plan ─────────────────────────

  private colW(c: number) {
    return c === 2 ? LW : this.B;
  }
  private lotOrigin(c: number, r: number) {
    return { x: c * (this.B + ROAD), y: r * (this.B + ROAD) };
  }
  private get cityW() {
    return 2 * (this.B + ROAD) + LW;
  }
  private get cityH() {
    return this.rows * this.B + (this.rows - 1) * ROAD;
  }
  /** Sidewalk south of a row, sidewalk east of a column: pedestrians walk there. */
  private southWalk(r: number) {
    return r * (this.B + ROAD) + this.B + 0.15;
  }
  private eastWalk(c: number) {
    return c * (this.B + ROAD) + this.colW(c) + 0.15;
  }

  /** Frames a studio (or the whole city if null). */
  focusStudio(id: string | null, instant = false) {
    if (!this.ready) return;
    const target = this.frame(id);
    if (instant) {
      this.cam = null;
      this.world.scale.set(target.s);
      this.world.position.set(target.x, target.y);
    } else this.cam = target;
  }

  /** Framing (scale + position) that fits a studio, or the whole city, in the window. */
  private frame(id: string | null) {
    const z = id ? this.zones.get(id) : null;
    const r = z
      ? { x: z.bx, y: z.by, w: this.B, d: this.B, up: z.towerH + 40 }
      : { x: 0, y: 0, w: this.cityW, d: this.cityH, up: 170 };
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const [a, b] of [
      [r.x, r.y],
      [r.x + r.w, r.y],
      [r.x + r.w, r.y + r.d],
      [r.x, r.y + r.d],
    ]) {
      const p = iso(a, b);
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    minY = Math.min(minY, iso(r.x, r.y).y - r.up * HZ);
    const sw = this.app.screen.width,
      sh = this.app.screen.height;
    const s = Math.min(2.2, Math.max(0.1, Math.min(sw / (maxX - minX), sh / (maxY - minY)) * (z ? 0.95 : 1.08)));
    return { s, x: sw / 2 - ((minX + maxX) / 2) * s, y: sh / 2 - ((minY + maxY) / 2) * s };
  }

  private clampCamera() {
    const s = this.world.scale.x,
      sw = this.app.screen.width,
      sh = this.app.screen.height;
    const xp = (sw / 2 - this.world.x) / s / S,
      yp = (sh / 2 - this.world.y) / s / (S * K);
    const tx = xp * COS + yp * SIN,
      ty = -xp * SIN + yp * COS;
    const cx = Math.min(this.cityW, Math.max(0, tx)),
      cy = Math.min(this.cityH, Math.max(0, ty));
    if (cx === tx && cy === ty) return;
    const p = iso(cx, cy);
    this.world.position.set(sw / 2 - p.x * s, sh / 2 - p.y * s);
  }

  private bindCamera(canvas: HTMLCanvasElement) {
    let lx = 0,
      ly = 0;
    canvas.addEventListener("pointerdown", (e) => {
      this.dragging = true;
      this.dragMoved = false;
      lx = e.clientX;
      ly = e.clientY;
    });
    window.addEventListener("pointerup", () => (this.dragging = false));
    canvas.addEventListener("pointermove", (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - lx,
        dy = e.clientY - ly;
      if (!this.dragMoved && Math.abs(dx) + Math.abs(dy) < 4) return;
      this.dragMoved = true;
      this.cam = null;
      this.world.x += dx;
      this.world.y += dy;
      this.clampCamera();
      lx = e.clientX;
      ly = e.clientY;
    });
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.cam = null;
        const r = canvas.getBoundingClientRect();
        const mx = e.clientX - r.left,
          my = e.clientY - r.top;
        const s0 = this.world.scale.x;
        // Zoom-out is limited to the overview: beyond that nothing is legible.
        const min = Math.min(s0, this.frame(null).s);
        const s = Math.min(3, Math.max(min, s0 * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
        const wx = (mx - this.world.x) / s0,
          wy = (my - this.world.y) / s0;
        this.world.scale.set(s);
        this.world.position.set(mx - wx * s, my - wy * s);
        this.clampCamera();
      },
      { passive: false },
    );
    this.app.stage.eventMode = "static";
    this.app.stage.hitArea = this.app.screen;
    this.app.stage.on("pointertap", (e) => {
      if (!this.dragMoved && e.target === this.app.stage) this.onSelect(null);
    });
  }

  /** Text painted on a wall parallel to the X axis. */
  private wallText(
    text: string,
    x: number,
    y: number,
    z: number,
    size: number,
    color: number,
    weight: "400" | "700" | "800" = "800",
  ) {
    const t = new Text({
      text,
      style: {
        fontFamily: FONT,
        fontSize: size,
        fontWeight: weight,
        fill: color,
        letterSpacing: size > 11 ? 1.5 : 0.6,
      },
      resolution: 2,
    });
    const p = iso(x, y);
    t.position.set(p.x, p.y - z * HZ);
    t.skew.set(0, SLOPE);
    return t;
  }

  private buildCity(defs: StudioDef[]) {
    for (const c of [this.city, this.skyline]) c.removeChildren().forEach((ch) => ch.destroy({ children: true }));
    this.hqTag?.destroy({ children: true });
    this.arisTag?.destroy({ children: true });
    this.zones.clear();
    this.spots = [];
    this.beds = [];
    this.courts = [];
    const B = this.B;
    const lots = defs.map((def, i) => ({
      def,
      c: STUDIO_LOTS[i % STUDIO_LOTS.length][0],
      r: STUDIO_LOTS[i % STUDIO_LOTS.length][1],
    }));
    this.rows = Math.max(3, ...lots.map((l) => l.r + 1)); // one extra row to the south: the hotel, away from the studios
    const W = this.cityW,
      H = this.cityH;

    // Socle, routes, trottoirs
    const g = this.ground.clear();
    this.buildOutskirts(g, W, H);
    tile(g, -MARGIN, -MARGIN, W + 2 * MARGIN, H + 2 * MARGIN, C.plate); // city slab, flush with the land
    // City streets and ring boulevards: all of them extend to the edge of the land
    for (const x of this.roadsX()) {
      tile(g, x, -EXT, ROAD, H + 2 * EXT, C.road);
      tile(g, x, -EXT, 0.3, H + 2 * EXT, C.walk);
      tile(g, x + ROAD - 0.3, -EXT, 0.3, H + 2 * EXT, C.walk);
      for (let y = -EXT + 0.5; y < H + EXT - 0.5; y += 1.6)
        tile(g, x + ROAD / 2 - 0.05, y, 0.1, 0.8, { color: C.mark, alpha: 0.7 });
    }
    for (const y of this.roadsY()) {
      tile(g, -EXT, y, W + 2 * EXT, ROAD, C.road);
      tile(g, -EXT, y, W + 2 * EXT, 0.3, C.walk);
      tile(g, -EXT, y + ROAD - 0.3, W + 2 * EXT, 0.3, C.walk);
      for (let x = -EXT + 0.5; x < W + EXT - 0.5; x += 1.6)
        tile(g, x, y + ROAD / 2 - 0.05, 0.8, 0.1, { color: C.mark, alpha: 0.7 });
    }
    for (const x of this.roadsX()) for (const y of this.roadsY()) tile(g, x, y, ROAD, ROAD, C.road);
    // Intersections: plain roadway, crosswalks and a lit roundabout
    for (let i = 1; i < this.cols; i++)
      for (let j = 1; j < this.rows; j++) {
        const x = i * (B + ROAD) - ROAD,
          y = j * (B + ROAD) - ROAD;
        tile(g, x, y, ROAD, ROAD, C.road);
        for (let n = 0; n < 5; n++) {
          tile(g, x + 0.35 + n * 0.5, y - 0.9, 0.25, 0.6, { color: 0xcfd6df, alpha: 0.35 });
          tile(g, x + 0.35 + n * 0.5, y + ROAD + 0.3, 0.25, 0.6, { color: 0xcfd6df, alpha: 0.35 });
          tile(g, x - 0.9, y + 0.35 + n * 0.5, 0.6, 0.25, { color: 0xcfd6df, alpha: 0.35 });
          tile(g, x + ROAD + 0.3, y + 0.35 + n * 0.5, 0.6, 0.25, { color: 0xcfd6df, alpha: 0.35 });
        }
        disc(g, x + ROAD / 2, y + ROAD / 2, 0.75).fill(C.walk);
        disc(g, x + ROAD / 2, y + ROAD / 2, 0.55).fill(0x10151b);
        disc(g, x + ROAD / 2, y + ROAD / 2, 0.55).stroke({
          width: 1.5,
          color: i === 1 && j === 1 ? C.gold : C.hq,
          alpha: 0.8,
        });
      }

    // Lots: the director's district, the studios, and leisure places on the free lots
    const used = new Set(["0,0", ...lots.map((l) => `${l.c},${l.r}`)]);
    const s = this.street.clear();
    const builders: { d: number; run: () => void }[] = [{ d: -1e9, run: () => this.buildHQ() }];
    // Free lots: the hotel on the first free lot of the southern row, then park, café and court.
    const free: [number, number][] = [];
    for (let c = 0; c < this.cols; c++)
      for (let r = 0; r < this.rows; r++) if (!used.has(`${c},${r}`)) free.push([c, r]);
    const hotelAt = free.find(([c, r]) => c < 2 && r >= 2) ?? free.find(([, r]) => r >= 2) ?? free[free.length - 1];
    const kindAt = (c: number, r: number): Leisure =>
      hotelAt && hotelAt[0] === c && hotelAt[1] === r
        ? "hotel"
        : c === 2
          ? r === 0
            ? "park"
            : r === 1
              ? "cafe"
              : "court"
          : "park";
    for (let c = 0; c < this.cols; c++)
      for (let r = 0; r < this.rows; r++) {
        const o = this.lotOrigin(c, r);
        if (used.has(`${c},${r}`)) {
          tile(g, o.x, o.y, this.colW(c), B, C.lot);
          if (c || r) {
            this.plant(s, o.x + 4.5, o.y + B - 0.7, 0.75);
            this.plant(s, o.x + this.colW(c) - 0.7, o.y + 6, 0.75);
            this.light(s, o.x + Math.min(8.5, this.colW(c) - 1), o.y + B - 0.2);
          }
          this.light(s, o.x + this.colW(c) - 0.2, o.y + B - 3);
        } else {
          const kind = kindAt(c, r);
          builders.push({ d: depth(o.x, o.y), run: () => this.buildLeisure(kind, c, r) });
        }
      }
    for (let i = 0; i < 9; i++) this.plant(s, -MARGIN + 0.8 + i * ((W + 2 * MARGIN - 1.6) / 8), H + MARGIN - 0.7, 0.8);
    for (const l of lots) {
      const o = this.lotOrigin(l.c, l.r);
      builders.push({ d: depth(o.x, o.y), run: () => this.buildStudio(l.def, l.c, l.r) });
    }
    // Back to front.
    builders.sort((a, b) => a.d - b.d).forEach((b) => b.run());
    this.spawnTraffic(W, H);
  }

  /** Left edge of the north-south streets (city streets + ring boulevards). */
  /** True if the point is on a roadway (streets extend to the edge of the land). */
  private onRoad(x: number, y: number, pad = 0.15) {
    return (
      this.roadsX().some((r) => x > r - pad && x < r + ROAD + pad) ||
      this.roadsY().some((r) => y > r - pad && y < r + ROAD + pad)
    );
  }
  /** Tree and street lamp: never placed on a road. */
  private plant(g: Graphics, x: number, y: number, s = 1) {
    if (!this.onRoad(x, y, 0.35)) tree(g, x, y, s);
  }
  private light(g: Graphics, x: number, y: number) {
    if (!this.onRoad(x, y)) lamp(g, x, y);
  }
  private roadsX() {
    const xs = [-MARGIN - ROAD, this.cityW + MARGIN];
    for (let k = 1; k < this.cols; k++) xs.push(k * (this.B + ROAD) - ROAD);
    return xs;
  }
  private roadsY() {
    const ys = [-MARGIN - ROAD, this.cityH + MARGIN];
    for (let k = 1; k < this.rows; k++) ys.push(k * (this.B + ROAD) - ROAD);
    return ys;
  }

  /** Surroundings: the land continues beyond the city (suburbs, fields, woods, lake) to fill the whole screen. */
  private buildOutskirts(g: Graphics, W: number, H: number) {
    const back = this.outBack.clear(),
      front = this.outFront.clear();
    const R0 = MARGIN + ROAD;
    const xs = this.roadsX(),
      ys = this.roadsY();
    const onRoad = (x: number, y: number, pad = 0.7) =>
      xs.some((r) => x > r - pad && x < r + ROAD + pad) || ys.some((r) => y > r - pad && y < r + ROAD + pad);
    const inCity = (x: number, y: number, pad: number) =>
      x > -R0 - pad && x < W + R0 + pad && y > -R0 - pad && y < H + R0 + pad;
    const span = (i: number, len: number) => -EXT + rnd(i) * (len + 2 * EXT);

    // Ground texture: lighter or darker patches of grass
    for (let i = 0; i < 900; i++) {
      const x = span(i * 2.3 + 1, W),
        y = span(i * 3.7 + 5, H);
      tile(g, x, y, 1 + rnd(i) * 3, 0.6 + rnd(i + 9) * 1.6, { color: i % 3 ? 0x15241c : 0x1a2d22, alpha: 0.9 });
    }
    // Lake to the west, pond to the south-east
    const lakes = [
      { x: -19, y: H * 0.55, r: 7.5 },
      { x: -25, y: H * 0.55 + 6, r: 5 },
      { x: W + 17, y: H + 15, r: 5.5 },
    ];
    for (const l of lakes) disc(g, l.x, l.y, l.r + 0.5).fill(0x24352c);
    for (const l of lakes) disc(g, l.x, l.y, l.r).fill(0x153c50);
    for (const l of lakes) disc(g, l.x, l.y, l.r * 0.8).fill({ color: 0x2a7fa3, alpha: 0.4 });
    const inLake = (x: number, y: number) => lakes.some((l) => Math.hypot(x - l.x, y - l.y) < l.r + 1.2);
    // Crop fields
    const fields: { x: number; y: number; w: number; d: number }[] = [];
    for (let i = 0; fields.length < 34 && i < 400; i++) {
      const w = 5 + Math.floor(rnd(i * 5 + 2) * 6),
        d = 4 + Math.floor(rnd(i * 7 + 3) * 5);
      const x = Math.round(span(i * 11 + 4, W)),
        y = Math.round(span(i * 13 + 8, H));
      if (inCity(x + w / 2, y + d / 2, 9) || inLake(x + w / 2, y + d / 2)) continue;
      if (
        [
          [x, y],
          [x + w, y],
          [x, y + d],
          [x + w, y + d],
          [x + w / 2, y + d / 2],
        ].some(([a, b]) => onRoad(a, b, 1.2))
      )
        continue;
      if (fields.some((f) => x < f.x + f.w + 1 && x + w + 1 > f.x && y < f.y + f.d + 1 && y + d + 1 > f.y)) continue;
      fields.push({ x, y, w, d });
      const col = [0x2a3a1f, 0x38381d, 0x21402b, 0x33301c][i % 4];
      tile(g, x, y, w, d, col);
      for (let k = 0.5; k < (i % 2 ? w : d); k += 1) {
        if (i % 2) tile(g, x + k, y + 0.2, 0.18, d - 0.4, { color: shade(col, 1.35), alpha: 0.7 });
        else tile(g, x + 0.2, y + k, w - 0.4, 0.18, { color: shade(col, 1.35), alpha: 0.7 });
      }
    }
    const inField = (x: number, y: number) =>
      fields.some((f) => x > f.x - 0.6 && x < f.x + f.w + 0.6 && y > f.y - 0.6 && y < f.y + f.d + 0.6);

    // Solid objects, sorted back to front
    type Item = { x: number; y: number; house: boolean; i: number };
    const items: Item[] = [];
    const house = (x: number, y: number, i: number) => {
      if (
        rnd(i * 3.1) < 0.28 ||
        onRoad(x + 1, y + 1, 0.4) ||
        inLake(x + 1, y + 1) ||
        inField(x + 1, y + 1) ||
        inCity(x + 1, y + 1, -1.2)
      )
        return;
      items.push({ x, y, house: true, i });
    };
    let n = 0;
    for (const r of xs)
      for (let y = -EXT + 2; y < H + EXT - 3; y += 3.3) {
        house(r - 2.7, y, n++);
        house(r + ROAD + 0.7, y, n++);
      }
    for (const r of ys)
      for (let x = -EXT + 2; x < W + EXT - 3; x += 3.3) {
        house(x, r - 2.7, n++);
        house(x, r + ROAD + 0.7, n++);
      }
    for (let i = 0; i < 2600; i++) {
      const x = span(i * 1.7 + 3, W),
        y = span(i * 2.9 + 11, H);
      if (inCity(x, y, 0.6) || onRoad(x, y) || inLake(x, y) || inField(x, y)) continue;
      if (
        items.some(
          (h) =>
            h.house &&
            x > h.x - 0.8 &&
            x < h.x + 2.8 &&
            y > h.y - 0.8 &&
            y < h.y + 2.8 &&
            Math.abs(h.x - x) + Math.abs(h.y - y) < 6,
        )
      )
        continue;
      items.push({ x, y, house: false, i });
    }
    items.sort((a, b) => a.x + a.y - (b.x + b.y));
    const WALLS = [0x3a3f4a, 0x4a4238, 0x35414a, 0x443a44],
      ROOFS = [0x7a3b2e, 0x2f4a66, 0x5a4636, 0x3d5a45, 0x5b3fb0];
    for (const it of items) {
      // Behind the city or in front of it? Compare against the closest point of the city.
      const cx = Math.min(W + R0, Math.max(-R0, it.x)),
        cy = Math.min(H + R0, Math.max(-R0, it.y));
      const isFront = it.x + it.y > cx + cy;
      const o = isFront ? front : back;
      if (!it.house) {
        const p = iso(it.x, it.y),
          k = 0.7 + rnd(it.i * 7) * 0.7;
        o.ellipse(p.x, p.y, 9 * k, 4.5 * k).fill({ color: 0x000000, alpha: 0.25 });
        o.rect(p.x - 1.2, p.y - 11 * k, 2.4, 11 * k).fill(C.trunk);
        o.circle(p.x, p.y - 18 * k, 10 * k).fill(it.i % 4 ? C.tree : 0x26755a);
        o.circle(p.x + 3 * k, p.y - 22 * k, 5.5 * k).fill(C.treeHi);
        continue;
      }
      // Taller buildings to the north (behind the city), low houses elsewhere so nothing gets hidden
      const tall = !isFront && rnd(it.i * 5.3) > 0.72;
      const h = tall ? 34 + Math.floor(rnd(it.i * 9) * 40) : 13 + Math.floor(rnd(it.i * 4) * 8);
      const wall = WALLS[it.i % WALLS.length],
        roof = ROOFS[(it.i >> 1) % ROOFS.length];
      box(o, it.x, it.y, 2, 2, h, wall);
      if (tall) {
        box(o, it.x, it.y, 2, 2, 2, shade(wall, 1.3), h);
        for (let z = 8; z < h - 6; z += 9)
          for (let c = 0; c < 3; c++) {
            const lit = rnd(it.i * 13 + z + c) > 0.55;
            faceX(o, it.x + 0.2 + c * 0.6, it.x + 0.6 + c * 0.6, it.y + 2.01, z, z + 5, {
              color: lit ? C.lamp : 0xffffff,
              alpha: lit ? 0.7 : 0.06,
            });
            faceY(o, it.x + 2.01, it.y + 0.2 + c * 0.6, it.y + 0.6 + c * 0.6, z, z + 5, {
              color: lit ? C.lamp : 0xffffff,
              alpha: lit ? 0.4 : 0.04,
            });
          }
      } else {
        box(o, it.x - 0.12, it.y - 0.12, 2.24, 2.24, 3, roof, h);
        box(o, it.x + 0.35, it.y + 0.35, 1.3, 1.3, 4, shade(roof, 1.15), h + 3);
        box(o, it.x + 1.4, it.y + 0.4, 0.3, 0.3, 7, 0x2a2f38, h + 3);
        const lit = rnd(it.i * 17) > 0.4;
        faceX(o, it.x + 0.3, it.x + 0.8, it.y + 2.01, 5, 11, { color: C.lamp, alpha: lit ? 0.75 : 0.1 });
        faceX(o, it.x + 1.2, it.x + 1.6, it.y + 2.01, 0, 10, shade(wall, 0.6));
        faceY(o, it.x + 2.01, it.y + 0.7, it.y + 1.3, 5, 11, { color: C.lamp, alpha: lit ? 0.4 : 0.06 });
      }
    }
  }

  /** Traffic: cars on every road (two lanes, one per direction) and pedestrians on the sidewalks. */
  private spawnTraffic(W: number, H: number) {
    for (const c of this.cars) c.g.destroy();
    for (const n of this.npcs) n.g.destroy();
    this.cars = [];
    this.npcs = [];
    // Vehicle models: [length, width, body height, kind]. Compact cars, sedans, vans, pickups and small trucks.
    const MODELS: [number, number, number, "compact" | "sedan" | "van" | "pickup" | "truck"][] = [
      [1.35, 0.72, 6, "compact"],
      [1.8, 0.78, 6, "sedan"],
      [1.95, 0.82, 11, "van"],
      [2.0, 0.8, 7, "pickup"],
      [2.7, 0.9, 14, "truck"],
    ];
    const car = (axis: "x" | "y", lane: number, dir: 1 | -1, len: number, i: number) => {
      const g = new Graphics(),
        col = CAR_COLORS[Math.floor(rnd(i * 7.3 + lane) * CAR_COLORS.length)];
      const pick = rnd(i * 4.1 + 3);
      const [L, Wd, Hb, kind] = MODELS[pick < 0.3 ? 0 : pick < 0.62 ? 1 : pick < 0.78 ? 2 : pick < 0.9 ? 3 : 4];
      /** One part of the vehicle, from a0 to a1 along its length (front = +), w0 to w1 across, h high, from z. */
      const part = (a0: number, a1: number, w0: number, w1: number, h: number, c: number, z: number, alpha = 1) => {
        const f0 = dir > 0 ? a0 : -a1,
          f1 = dir > 0 ? a1 : -a0;
        if (axis === "x") box(g, f0, w0, f1 - f0, w1 - w0, h, c, z, alpha);
        else box(g, w0, f0, w1 - w0, f1 - f0, h, c, z, alpha);
      };
      const h = L / 2,
        w = Wd / 2,
        glass = 0x9fc4dc,
        dark = 0x14181f;
      const p = iso(0, 0);
      g.ellipse(p.x, p.y + 2, 18 + L * 10, 7 + L * 4.5).fill({ color: 0x000000, alpha: 0.24 });
      // Wheels at the four corners
      for (const a of [-h + 0.32, h - 0.38])
        for (const s of [-w - 0.02, w - 0.1]) part(a, a + 0.06 + 0.24, s, s + 0.12, 4, dark, 0);
      if (kind === "truck") {
        // Cabin at the front, cargo box behind, a stripe of the body colour
        part(h - 0.75, h, -w, w, 12, col, 2);
        part(h - 0.7, h - 0.05, -w + 0.06, w - 0.06, 5, glass, 8, 0.85);
        part(-h, h - 0.82, -w - 0.02, w + 0.02, Hb + 4, 0xe6edf5, 2);
        part(-h, h - 0.82, -w - 0.03, w + 0.03, 2, col, 10);
      } else if (kind === "van") {
        part(-h, h, -w, w, Hb, col, 2);
        part(h - 0.42, h - 0.02, -w + 0.05, w - 0.05, 4, glass, 8, 0.85);
        part(-h + 0.2, h - 0.45, -w - 0.01, w + 0.01, 3, glass, 8, 0.45);
      } else if (kind === "pickup") {
        part(-h, h, -w, w, Hb - 2, col, 2);
        part(-0.05, h - 0.35, -w + 0.05, w - 0.05, 6, shade(col, 0.9), Hb);
        part(0.05, h - 0.4, -w + 0.04, w - 0.04, 4, glass, Hb + 1, 0.7);
        part(-h + 0.08, -0.12, -w + 0.08, w - 0.08, 1.5, shade(col, 0.5), Hb - 1);
      } else {
        // Rounded look: a lower body, a narrower upper body, a cabin with its windows, rounded ends
        const cab0 = kind === "compact" ? -h + 0.3 : -h + 0.45,
          cab1 = kind === "compact" ? h - 0.35 : h - 0.55;
        part(-h + 0.08, h - 0.08, -w, w, 4, col, 2);
        part(-h, h, -w + 0.08, w - 0.08, 4, col, 2);
        part(-h + 0.05, h - 0.05, -w + 0.04, w - 0.04, 2, shade(col, 1.12), 6);
        part(cab0, cab1, -w + 0.1, w - 0.1, 5, glass, 8, 0.8);
        part(cab0 + 0.08, cab1 - 0.08, -w + 0.14, w - 0.14, 1.5, shade(col, 0.95), 13);
      }
      // Headlights at the front, red lights at the back
      for (const s of [-w + 0.1, w - 0.22]) {
        part(h - 0.05, h + 0.01, s, s + 0.12, 2.5, C.lamp, 4);
        part(-h - 0.01, -h + 0.05, s, s + 0.12, 2.5, 0xff4d4d, 4);
      }
      this.traffic.addChild(g);
      // Cars drive to the very edge of the land (the map can be scrolled that far) before coming back.
      const lo = -EXT + 2,
        hi = len + EXT - 2,
        vmax = (kind === "truck" ? 2.4 : 3.2) + rnd(i * 3.1) * 2.2;
      this.cars.push({ g, axis, lane, dir, pos: lo + rnd(i * 5.7 + 1) * (hi - lo), v: vmax, vmax, lo, hi });
    };
    let n = 0;
    for (const x of this.roadsX())
      for (const [off, dir] of [
        [0.82, 1],
        [2.18, -1],
      ] as [number, 1 | -1][])
        for (let k = 0; k < 4; k++) car("y", x + off, dir, H, n++);
    for (const y of this.roadsY())
      for (const [off, dir] of [
        [2.18, 1],
        [0.82, -1],
      ] as [number, 1 | -1][])
        for (let k = 0; k < 4; k++) car("x", y + off, dir, W, n++);
    // Pedestrians: each one walks around a block, on the sidewalk
    for (let c = 0; c < this.cols; c++)
      for (let r = 0; r < this.rows; r++) {
        const o = this.lotOrigin(c, r);
        for (let k = 0; k < 2; k++) {
          const i = c * 31 + r * 17 + k * 5,
            g = new Graphics();
          g.scale.set(0.9);
          this.traffic.addChild(g);
          const w = this.colW(c) + 0.3,
            d = this.B + 0.3;
          this.npcs.push({
            g,
            x0: o.x - 0.15,
            y0: o.y - 0.15,
            w,
            d,
            s: rnd(i) * 2 * (w + d),
            v: (0.7 + rnd(i * 3) * 0.9) * (rnd(i * 9) > 0.5 ? 1 : -1),
            shirt: NPC_SHIRTS[Math.floor(rnd(i * 2.3) * NPC_SHIRTS.length)],
            skin: SKIN[i % SKIN.length],
            hair: HAIR[(i * 3) % HAIR.length],
            step: 9,
            wait: 0,
          });
        }
      }
  }

  private updateTraffic(t: number, dt: number) {
    const sec = dt / 1000;
    for (const c of this.cars) {
      const hx = c.axis === "x" ? c.dir : 0,
        hy = c.axis === "y" ? c.dir : 0;
      const px = c.axis === "x" ? c.pos : c.lane,
        py = c.axis === "y" ? c.pos : c.lane;
      let target = c.vmax;
      for (const o of this.cars) {
        if (o === c) continue;
        const ox = (o.axis === "x" ? o.pos : o.lane) - px,
          oy = (o.axis === "y" ? o.pos : o.lane) - py;
        const ahead = ox * hx + oy * hy,
          side = Math.abs(ox * hy - oy * hx);
        if (ahead <= 0) continue;
        if (o.axis === c.axis) {
          if (side < 0.5 && ahead < 3.2) target = Math.min(target, ahead < 2.2 ? 0 : o.v); // same lane: follow, then stop
        } else if (c.axis === "x") {
          // North-south roads have priority: an east-west car stops BEFORE the intersection if a car is approaching it.
          // Once committed, it finishes crossing, so no deadlock is possible.
          const mine = (o.lane - c.pos) * c.dir; // distance left before this car crosses the other's lane
          const theirs = (c.lane - o.pos) * o.dir; // distance left before the other car crosses this one's lane
          if (mine > 0.9 && mine < 3.6 && theirs > -1.2 && theirs < 4.5) target = 0;
        }
      }
      c.v += (target - c.v) * Math.min(1, sec * (target < c.v ? 6 : 1.6));
      c.pos += c.dir * c.v * sec;
      if (c.pos > c.hi) c.pos = c.lo;
      else if (c.pos < c.lo) c.pos = c.hi;
      const x = c.axis === "x" ? c.pos : c.lane,
        y = c.axis === "y" ? c.pos : c.lane,
        p = iso(x, y);
      c.g.position.set(p.x, p.y);
      c.g.zIndex = depth(x, y);
    }
    for (const n of this.npcs) {
      if (n.wait > 0)
        n.wait -= sec; // a short pause now and then
      else {
        n.s += n.v * sec;
        if (Math.random() < sec * 0.03) n.wait = 2 + Math.random() * 5;
      }
      const P = 2 * (n.w + n.d);
      let s = ((n.s % P) + P) % P,
        x: number,
        y: number;
      // Walk the block's perimeter: north edge, east edge, south edge, then west edge.
      if (s < n.w) {
        x = n.x0 + s;
        y = n.y0;
      } else if ((s -= n.w) < n.d) {
        x = n.x0 + n.w;
        y = n.y0 + s;
      } else if ((s -= n.d) < n.w) {
        x = n.x0 + n.w - s;
        y = n.y0 + n.d;
      } else {
        x = n.x0;
        y = n.y0 + n.d - (s - n.w);
      }
      const step = n.wait > 0 ? 0 : Math.floor(t * 4.5 + n.s) % 2 ? 1 : -1;
      if (step !== n.step) {
        n.step = step;
        drawStanding(n.g, n.shirt, n.skin, n.hair, step);
      }
      const front = y > n.y0 + n.d - 0.01 || x > n.x0 + n.w - 0.01,
        layer = front ? this.walkers : this.traffic;
      if (n.g.parent !== layer) layer.addChild(n.g);
      const p = iso(x, y);
      n.g.position.set(p.x, p.y);
      n.g.zIndex = depth(x, y);
    }
  }

  /** Director's district: the tall tower, the forecourt and the director's stage. */
  private buildHQ() {
    const B = this.B,
      G = C.gold;
    const root = new Container();
    const g = new Graphics();
    // Paved forecourt, golden border
    tile(g, 0, 0, B, B, 0x1b2130);
    for (let x = 0; x < B; x += 2)
      for (let y = 0; y < B; y += 2) tile(g, x + 0.06, y + 0.06, 1.88, 1.88, (x + y) % 4 ? 0x212839 : 0x252d40);
    tile(g, 0, B - 0.18, B, 0.18, { color: G, alpha: 0.55 });
    tile(g, B - 0.18, 0, 0.18, B, { color: G, alpha: 0.55 });

    // East wing and its helipad
    box(g, 8.2, 1.2, 4.6, 3.8, 40, 0x2a2745);
    for (let i = 0; i < 5; i++)
      faceX(g, 8.5 + i * 0.86, 9.12 + i * 0.86, 5.01, 12, 30, { color: C.lamp, alpha: i % 2 ? 0.6 : 0.22 });
    for (let i = 0; i < 4; i++)
      faceY(g, 12.81, 1.5 + i * 0.88, 2.1 + i * 0.88, 12, 30, { color: C.lamp, alpha: i % 3 ? 0.45 : 0.16 });
    box(g, 8.2, 1.2, 4.6, 3.8, 3, 0x34305a, 40);
    faceX(g, 8.2, 12.8, 5.01, 40, 43, G);
    faceY(g, 12.81, 1.2, 5.0, 40, 43, { color: G, alpha: 0.7 });
    disc(g, 10.5, 3.1, 1.35, 43).fill(0x1b1a2e);
    disc(g, 10.5, 3.1, 1.35, 43).stroke({ width: 2, color: G, alpha: 0.9 });
    tile(g, 10.05, 2.55, 0.16, 1.1, 0xf1f3f5, 43);
    tile(g, 10.8, 2.55, 0.16, 1.1, 0xf1f3f5, 43);
    tile(g, 10.05, 3.02, 0.9, 0.16, 0xf1f3f5, 43);

    // Tall tower: base, glazed shaft, setback, golden crown, spire
    const T = { x: 1.2, y: 1.2, w: 5.6, d: 5, h: 168 };
    box(g, T.x - 0.5, T.y - 0.5, T.w + 1, T.d + 1, 10, 0x34305a);
    box(g, T.x - 0.5, T.y - 0.5, T.w + 1, T.d + 1, 2, G, 10);
    box(g, T.x, T.y, T.w, T.d, T.h, 0x262345, 12);
    for (let row = 0; row < 12; row++)
      for (let i = 0; i < 7; i++) {
        const z = 24 + row * 12.5;
        const litA = rnd(row * 17 + i) > 0.42,
          litB = rnd(row * 29 + i + 100) > 0.5;
        faceX(g, T.x + 0.28 + i * 0.74, T.x + 0.84 + i * 0.74, T.y + T.d + 0.01, z, z + 8, {
          color: litA ? C.lamp : C.hq,
          alpha: litA ? 0.8 : 0.16,
        });
        if (i < 6)
          faceY(g, T.x + T.w + 0.01, T.y + 0.32 + i * 0.76, T.y + 0.9 + i * 0.76, z, z + 8, {
            color: litB ? C.lamp : C.hq,
            alpha: litB ? 0.5 : 0.1,
          });
      }
    // Golden edges and band
    faceX(g, T.x, T.x + 0.12, T.y + T.d + 0.02, 12, 12 + T.h, { color: G, alpha: 0.9 });
    faceX(g, T.x + T.w - 0.12, T.x + T.w, T.y + T.d + 0.02, 12, 12 + T.h, { color: G, alpha: 0.9 });
    faceY(g, T.x + T.w + 0.02, T.y + T.d - 0.12, T.y + T.d, 12, 12 + T.h, { color: G, alpha: 0.6 });
    faceX(g, T.x + 0.12, T.x + T.w - 0.12, T.y + T.d + 0.02, 12, 22, 0x151329);
    box(g, T.x - 0.12, T.y - 0.12, T.w + 0.24, T.d + 0.24, 4, 0x3d3969, 12 + T.h);
    faceX(g, T.x - 0.12, T.x + T.w + 0.12, T.y + T.d + 0.13, 12 + T.h, 16 + T.h, G);
    faceY(g, T.x + T.w + 0.13, T.y - 0.12, T.y + T.d + 0.12, 12 + T.h, 16 + T.h, { color: G, alpha: 0.7 });
    box(g, T.x + 0.9, T.y + 0.9, T.w - 1.8, T.d - 1.8, 42, 0x2f2b55, 16 + T.h);
    faceX(g, T.x + 1.1, T.x + T.w - 1.1, T.y + T.d - 0.89, 24 + T.h, 50 + T.h, { color: C.lamp, alpha: 0.7 });
    faceY(g, T.x + T.w - 0.89, T.y + 1.1, T.y + T.d - 1.1, 24 + T.h, 50 + T.h, { color: C.lamp, alpha: 0.4 });
    box(g, T.x + 0.75, T.y + 0.75, T.w - 1.5, T.d - 1.5, 4, 0x3d3969, 58 + T.h);
    faceX(g, T.x + 0.75, T.x + T.w - 0.75, T.y + T.d - 0.74, 58 + T.h, 62 + T.h, G);
    box(g, T.x + 1.9, T.y + 1.7, T.w - 3.8, T.d - 3.4, 18, 0x3a3566, 62 + T.h);
    box(g, T.x + 2.7, T.y + 2.4, 0.2, 0.2, 52, 0xdfe5ee, 80 + T.h);
    // Grand entrance: golden canopy, lit doors, steps
    box(g, 2.5, 6.2, 3, 2.0, 3, 0x34305a);
    box(g, 2.7, 6.2, 2.6, 1.3, 3, 0x3d3969, 3);
    faceX(g, 3.1, 4.9, 6.22, 12, 34, { color: C.lamp, alpha: 0.75 });
    faceX(g, 3.97, 4.03, 6.23, 12, 34, 0x262345);
    box(g, 2.8, 6.2, 2.4, 1.1, 3, G, 36);
    box(g, 2.9, 7.15, 0.1, 0.1, 33, G, 3);
    box(g, 5.0, 7.15, 0.1, 0.1, 33, G, 3);

    // Ceremonial walkway (carpet) up to the stage
    tile(g, 3.35, 8.2, 1.3, 1.9, 0x5a2440);
    tile(g, 3.35, 10.1, 4.7, 1.3, 0x5a2440);
    for (const [x, y, w, d] of [
      [3.35, 8.2, 0.08, 3.2],
      [4.57, 8.2, 0.08, 1.9],
      [4.57, 10.1, 3.5, 0.08],
      [3.35, 11.32, 4.7, 0.08],
    ])
      tile(g, x, y, w, d, { color: G, alpha: 0.8 });
    // Banners
    for (const [x, y, c] of [
      [2.9, 8.4, C.hq],
      [5.0, 8.4, G],
      [5.4, 9.7, C.hq],
      [6.9, 9.7, G],
      [5.4, 11.8, G],
      [6.9, 11.8, C.hq],
    ]) {
      box(g, x, y, 0.07, 0.07, 46, 0xb8c2d0);
      faceX(g, x + 0.07, x + 0.6, y + 0.04, 24, 46, c);
      faceX(g, x + 0.07, x + 0.6, y + 0.05, 24, 27, 0x151329);
    }
    // Director's stage
    const D = { x: 10.2, y: 10.7 };
    disc(g, D.x, D.y, 3.1).fill({ color: G, alpha: 0.07 });
    disc(g, D.x, D.y, 3.1).stroke({ width: 1, color: G, alpha: 0.35 });
    cyl(g, D.x, D.y, 2.5, 8, 0x34305a);
    cyl(g, D.x, D.y, 2.1, 8, 0x3d3969, 8);
    disc(g, D.x, D.y, 2.1, 16).stroke({ width: 2.5, color: G, alpha: 0.95 });
    disc(g, D.x, D.y, 1.4, 16).stroke({ width: 1, color: G, alpha: 0.5 });
    disc(g, D.x, D.y, 0.75, 16).fill({ color: G, alpha: 0.16 });
    // Holographic table: the city in miniature
    cyl(g, D.x + 1.25, D.y - 0.75, 0.42, 12, 0x1b1a2e, 16);
    disc(g, D.x + 1.25, D.y - 0.75, 0.42, 28).stroke({ width: 1.5, color: 0x5fd4ff, alpha: 0.9 });
    ALL_STUDIOS.slice(0, 3).forEach((st, i) =>
      box(
        g,
        D.x + 1.02 + (i % 2) * 0.26,
        D.y - 0.98 + Math.floor(i / 2) * 0.26,
        0.18,
        0.18,
        7 + i * 3,
        st.accent,
        29,
        0.85,
      ),
    );
    this.plant(g, 0.9, 12.9, 0.85);
    this.plant(g, 12.9, 6.6, 0.85);
    this.plant(g, 0.9, 8.6, 0.75);
    root.addChild(g);
    root.addChild(this.wallText(t("DIRECTION"), T.x + 1.55, T.y + T.d + 0.03, 24, 16, G));

    // The director: dark suit, golden tie, taller than the agents
    const k = new Graphics();
    const kp = iso(D.x, D.y);
    k.ellipse(0, 1, 9, 5).fill({ color: 0x000000, alpha: 0.4 });
    k.roundRect(-4.4, -13, 3.9, 13, 1.5).fill(0x14121f);
    k.roundRect(0.5, -13, 3.9, 13, 1.5).fill(0x14121f);
    k.roundRect(-7, -31, 14, 20, 5).fill(0x211e38);
    k.poly([-3.2, -31, 3.2, -31, 0, -21]).fill(0xf1f3f5);
    k.poly([-1.1, -30, 1.1, -30, 1.4, -22, 0, -19.5, -1.4, -22]).fill(G);
    k.roundRect(-10.2, -29, 4.2, 14, 2).fill(0x1a1830);
    k.roundRect(6, -29, 4.2, 14, 2).fill(0x1a1830);
    k.rect(-7, -31, 14, 1.5).fill({ color: G, alpha: 0.9 });
    k.circle(0, -37.5, 6.4).fill(0xf1c7a1);
    k.ellipse(0, -41.8, 6.8, 3.8).fill(0x2b1d14);
    k.rect(-6.6, -42, 2, 5).fill(0x2b1d14);
    k.rect(4.6, -42, 2, 5).fill(0x2b1d14);
    drawFace(k, -37.3);
    k.position.set(kp.x, kp.y - 16 * HZ);
    k.scale.set(1.55);
    root.addChild(k);
    this.city.addChild(root);
    // Golden plaque
    const tag = new Container();
    const name = new Text({
      text: `★  ${appConfig.director.toUpperCase()}`,
      style: { fontFamily: FONT, fontSize: 14, fontWeight: "800", fill: 0x1b1a2e, letterSpacing: 1.5 },
      resolution: 2,
    });
    const role = new Text({
      text: t("DIRECTEUR"),
      style: { fontFamily: FONT, fontSize: 9, fontWeight: "700", fill: G, letterSpacing: 2.5 },
      resolution: 2,
    });
    name.anchor.set(0.5);
    role.anchor.set(0.5);
    role.y = 21;
    const w = name.width + 26;
    const bg = new Graphics()
      .roundRect(-w / 2, -12, w, 24, 4)
      .fill(G)
      .roundRect(-w / 2 - 3, -15, w + 6, 30, 6)
      .stroke({ width: 1, color: G, alpha: 0.55 })
      .roundRect(-40, 13, 80, 16, 3)
      .fill({ color: 0x0d1116, alpha: 0.92 });
    tag.addChild(bg, name, role);
    tag.position.set(kp.x, kp.y - 16 * HZ - 96);
    this.labels.addChild(tag);
    this.hqTag = tag;

    // Aris, the relay: a pedestal next to the director; the floating core is drawn every frame.
    const A = ARIS;
    disc(g, A.x, A.y, 1.6).fill({ color: 0x5fd4ff, alpha: 0.06 });
    disc(g, A.x, A.y, 1.6).stroke({ width: 1, color: 0x5fd4ff, alpha: 0.35 });
    cyl(g, A.x, A.y, 0.95, 7, 0x1d2a3a);
    disc(g, A.x, A.y, 0.95, 7).stroke({ width: 1.5, color: 0x5fd4ff, alpha: 0.85 });
    disc(g, A.x, A.y, 0.55, 7).fill({ color: 0x6fe3c4, alpha: 0.18 });
    const ap = iso(A.x, A.y);
    const arisTag = new Container();
    const aName = new Text({
      text: "ARIS",
      style: { fontFamily: FONT, fontSize: 12, fontWeight: "800", fill: 0x0b1620, letterSpacing: 2 },
      resolution: 2,
    });
    const aRole = new Text({
      text: t("RELAIS"),
      style: { fontFamily: FONT, fontSize: 8.5, fontWeight: "700", fill: 0x5fd4ff, letterSpacing: 2.5 },
      resolution: 2,
    });
    aName.anchor.set(0.5);
    aRole.anchor.set(0.5);
    aRole.y = 18;
    const aw = aName.width + 24;
    arisTag.addChild(
      new Graphics()
        .roundRect(-aw / 2, -10, aw, 20, 4)
        .fill(0x5fd4ff)
        .roundRect(-30, 11, 60, 14, 3)
        .fill({ color: 0x0d1116, alpha: 0.92 }),
      aName,
      aRole,
    );
    arisTag.position.set(ap.x, ap.y - 86);
    this.labels.addChild(arisTag);
    this.arisTag = arisTag;
  }

  /** Leisure place: park, café or sports court. Idle agents come here for a walk. */
  private buildLeisure(kind: Leisure, c: number, r: number) {
    const B = this.B,
      o = this.lotOrigin(c, r),
      w = this.colW(c),
      cx = o.x + w / 2;
    const g = this.ground,
      s = this.street;
    const f = new Graphics();
    this.city.addChild(f);
    const south = this.southWalk(r);
    const spot = (x: number, y: number, court = -1) =>
      this.spots.push({
        c,
        r,
        taken: null,
        court,
        sleep: false,
        pts: [
          { x: cx, y: south },
          { x: cx, y: o.y + y },
          { x: o.x + x, y: o.y + y },
        ],
      });
    /** Half court with a full hoop (pole, backboard, rim, net); y0 = baseline. */
    const court = (y0: number, len: number) => {
      const x0 = o.x + 1.2,
        cw = w - 2.4,
        line = { color: 0xdfe5ee, alpha: 0.75 };
      tile(g, x0 - 0.3, y0 - 0.3, cw + 0.6, len + 0.6, 0x1c2b3a);
      tile(g, x0, y0, cw, len, 0x2a5578);
      tile(g, cx - 1.1, y0, 2.2, 2.6, 0xb5552f); // key (painted area)
      for (const [x, y, ww, dd] of [
        [x0, y0, cw, 0.07],
        [x0, y0 + len - 0.07, cw, 0.07],
        [x0, y0, 0.07, len],
        [x0 + cw - 0.07, y0, 0.07, len],
        [cx - 1.1, y0 + 2.53, 2.2, 0.07],
        [cx - 1.1, y0, 0.07, 2.6],
        [cx + 1.03, y0, 0.07, 2.6],
      ])
        tile(g, x, y, ww, dd, line);
      disc(g, cx, y0 + 2.6, 0.9).stroke({ width: 1.5, color: 0xdfe5ee, alpha: 0.75 });
      disc(g, cx, y0 + len, 1.1).stroke({ width: 1.5, color: 0xdfe5ee, alpha: 0.5 });
      const rim = 46,
        hy = y0 + 0.75;
      box(f, cx - 0.09, y0 - 0.25, 0.18, 0.18, 44, 0x8a93a6); // pole
      box(f, cx - 0.06, y0 - 0.2, 0.12, 0.5, 4, 0x8a93a6, 44); // arm
      faceX(f, cx - 0.8, cx + 0.8, y0 + 0.3, 40, 64, 0xeef2f6); // backboard
      faceX(f, cx - 0.8, cx + 0.8, y0 + 0.31, 40, 42, 0x1b1f2a);
      faceX(f, cx - 0.3, cx + 0.3, y0 + 0.31, 46, 56, 0xe2552b);
      faceX(f, cx - 0.22, cx + 0.22, y0 + 0.32, 48, 54, 0xeef2f6);
      const hp = iso(cx, hy);
      for (let i = -2; i <= 2; i++)
        f.moveTo(hp.x + i * 5, hp.y - rim * HZ)
          .lineTo(hp.x + i * 3, hp.y - (rim - 13) * HZ)
          .stroke({ width: 0.8, color: 0xffffff, alpha: 0.7 }); // net
      disc(f, cx, hy, 0.3, rim).stroke({ width: 2.2, color: 0xe2552b });
      const id = this.courts.push({ hoop: { x: cx, y: hy }, rim }) - 1;
      spot(w / 2 - 1.7, y0 - o.y + 2.9, id);
      spot(w / 2 + 1.6, y0 - o.y + 3.3, id);
      spot(w / 2 + 0.1, y0 - o.y + 4.4, id);
    };
    let title = "";
    if (kind === "hotel") {
      // Hotel: an open-top dormitory with two rows of beds. Resting and disconnected agents sleep there.
      title = t("HÔTEL");
      const fx = o.x + YARD,
        fy = o.y + YARD,
        ID = B - 2 * YARD,
        wall = 0x3b3350,
        acc = 0xf0b86a;
      tile(g, o.x, o.y, w, B, C.lot);
      tile(g, fx - 0.3, fy - 0.3, IW + 0.5, ID + 0.5, 0x1d1a2b);
      tile(g, fx, fy, IW, ID, 0x262238);
      for (let x = 0; x < IW; x++)
        for (let y = 0; y < Math.ceil(ID); y++)
          if ((x + y) % 2) tile(g, fx + x, fy + y, 1, Math.min(1, ID - y), 0x2b2740);
      tile(g, fx + 4.3, fy, 1.4, ID, { color: acc, alpha: 0.12 }); // corridor carpet
      box(f, fx - 0.3, fy, 0.3, ID, WALL_H, shade(wall, 0.92));
      box(f, fx - 0.3, fy - 0.3, IW + 0.3, 0.3, WALL_H, wall);
      for (let i = 0; i < 6; i++)
        faceX(f, fx + 0.5 + i * 1.6, fx + 1.5 + i * 1.6, fy + 0.01, 34, 60, {
          color: C.lamp,
          alpha: i % 2 ? 0.22 : 0.4,
        });
      box(f, fx - 0.3, fy, 0.3, ID, 3, acc, WALL_H);
      box(f, fx - 0.3, fy - 0.3, IW + 0.3, 0.3, 3, acc, WALL_H);
      box(f, fx + 2.6, fy - 0.3, 4.8, 0.2, 30, 0x0d1116, WALL_H + 10);
      faceX(f, fx + 2.6, fx + 7.4, fy - 0.09, WALL_H + 10, WALL_H + 12, acc);
      this.city.addChild(this.wallText(t("HÔTEL"), fx + 3.5, fy - 0.09, WALL_H + 36, 20, acc));
      this.beds = [];
      for (const row of [0.6, 5.2])
        for (let i = 0; i < 6; i++) {
          const bx = fx + 0.35 + i * 1.6 + (i > 2 ? 0.4 : 0),
            by = fy + row; // a corridor in the middle
          box(f, bx, by, 1.15, 2.1, 7, 0x4a3f33); // bed base
          box(f, bx, by, 1.15, 0.12, 16, 0x5a4a3a, 7); // headboard
          box(f, bx + 0.05, by + 0.12, 1.05, 1.95, 4, 0xe9e4da, 7); // mattress
          box(f, bx + 0.2, by + 0.22, 0.75, 0.42, 3, 0xffffff, 11); // pillow
          box(f, bx + 1.25, by + 0.1, 0.3, 0.3, 9, 0x3a3145); // bedside table
          box(f, bx + 1.32, by + 0.17, 0.16, 0.16, 5, C.lamp, 9, 0.9);
          const cxb = bx + 0.58,
            aisle = by + 2.55;
          this.beds.push({ x: cxb, y: by + 1.15 });
          this.spots.push({
            c,
            r,
            taken: null,
            court: -1,
            sleep: true,
            pts: [
              { x: fx + 5, y: south },
              { x: fx + 5, y: aisle },
              { x: cxb, y: aisle },
              { x: cxb, y: by + 1.15 },
            ],
          });
        }
      box(f, fx + IW, fy, 0.2, ID, 9, shade(wall, 1.1)); // low front walls, open at the entrance
      box(f, fx, fy + ID, 4, 0.2, 9, shade(wall, 1.1));
      box(f, fx + 6, fy + ID, IW - 5.8, 0.2, 9, shade(wall, 1.1));
      tile(g, fx + 4, fy + ID, 2, YARD, { color: acc, alpha: 0.14 });
      this.plant(s, o.x + 0.9, o.y + B - 0.8, 0.8);
      this.plant(s, o.x + B - 0.9, o.y + B - 0.8, 0.8);
      this.light(s, o.x + 7.6, o.y + B - 0.3);
    } else if (kind === "park") {
      title = t("PARC");
      tile(g, o.x, o.y, w, B, 0x16281f);
      tile(g, o.x + 0.3, o.y + 0.3, w - 0.6, B - 0.6, 0x1b3527);
      for (let i = 0; i < 40; i++)
        tile(g, o.x + 0.5 + rnd(i * 3) * (w - 1.6), o.y + 0.5 + rnd(i * 7 + 2) * (B - 1.4), 0.5, 0.35, {
          color: 0x24452f,
          alpha: 0.8,
        });
      tile(g, cx - 0.55, o.y + 6.6, 1.1, B - 6.6, 0x39443f); // paths
      tile(g, o.x + 0.9, o.y + 8.7, w - 1.8, 1.0, 0x39443f);
      disc(g, cx, o.y + 3.9, 2.55).fill(0x39443f); // pond
      disc(g, cx, o.y + 3.9, 2.3).fill(0x1b4d66);
      disc(g, cx, o.y + 3.9, 1.9).fill({ color: 0x2f8fbf, alpha: 0.55 });
      disc(g, cx - 0.6, o.y + 3.5, 0.7).fill({ color: 0x9fdcff, alpha: 0.25 });
      cyl(f, cx, o.y + 3.9, 0.3, 7, 0x8a93a6); // fountain
      [0xff6f91, 0xf2b84b, 0xb07cf0, 0xff9f43].forEach((col, i) => {
        const bx = o.x + (i % 2 ? w - 1.9 : 0.8),
          by = o.y + (i < 2 ? 10.6 : 12.4);
        tile(g, bx, by, 1.1, 0.8, 0x24452f);
        for (let n = 0; n < 6; n++) {
          const p = iso(bx + 0.15 + rnd(i * 11 + n) * 0.8, by + 0.15 + rnd(i * 5 + n * 3) * 0.5);
          g.circle(p.x, p.y, 2.2).fill(col);
        }
      });
      for (const bx of [o.x + 1.0, o.x + w - 2.7]) {
        box(f, bx, o.y + 7.95, 1.7, 0.45, 5, 0x8a6a4f); // benches
        box(f, bx, o.y + 7.95, 1.7, 0.1, 7, 0x6b4a2f, 5);
      }
      [
        [0.9, 1.0],
        [w - 1.0, 1.2],
        [0.8, 4.2],
        [w - 0.9, 5.0],
        [1.2, 6.6],
        [w - 1.3, 6.9],
        [0.9, 13.2],
        [w - 0.9, 13.3],
        [2.6, 0.9],
        [w - 2.8, 0.8],
      ].forEach(([x, y], i) => this.plant(s, o.x + x, o.y + y, 0.8 + rnd(i) * 0.45));
      this.light(s, cx + 0.9, o.y + 9.9);
      spot(1.8, 9.2);
      spot(w - 1.9, 9.2);
      spot(w / 2 - 0.1, 6.9);
      spot(2.3, 11.6);
      spot(w - 2.4, 11.6);
      spot(w / 2 + 0.2, 12.6);
    } else if (kind === "cafe") {
      title = t("CAFÉ");
      tile(g, o.x, o.y, w, B, 0x1d222c);
      for (let x = 0; x < w; x++)
        for (let y = 0; y < B; y++) if ((x + y) % 2) tile(g, o.x + x + 0.04, o.y + y + 0.04, 0.92, 0.92, 0x232a36);
      // Kiosk: lit counter, striped awning
      box(f, o.x + 1.6, o.y + 1.2, 5.8, 3.2, 42, 0x4a3a33);
      faceX(f, o.x + 2.0, o.x + 7.0, o.y + 4.41, 12, 30, { color: C.lamp, alpha: 0.8 });
      faceX(f, o.x + 2.0, o.x + 7.0, o.y + 4.42, 12, 16, 0x2a211d);
      box(f, o.x + 1.6, o.y + 1.2, 5.8, 3.2, 3, 0xec9a3c, 42);
      for (let i = 0; i < 8; i++)
        box(f, o.x + 1.5 + i * 0.75, o.y + 4.4, 0.75, 1.0, 2, i % 2 ? 0xf1ede4 : 0xec9a3c, 33);
      box(f, o.x + 6.2, o.y + 1.8, 0.5, 0.5, 14, 0x30343f, 45); // chimney
      const shared = this.rows < 3; // no lot for the court: it shares the café's
      [
        [2.0, 6.6, 0xec9a3c],
        [6.9, 6.6, 0xf1ede4],
      ].forEach(([x, y, col]) => parasol(f, o.x + x, o.y + y, col));
      if (!shared)
        [
          [2.0, 10.4, 0xf1ede4],
          [6.9, 10.4, 0xec9a3c],
        ].forEach(([x, y, col]) => parasol(f, o.x + x, o.y + y, col));
      this.light(s, o.x + 0.6, o.y + 7.6);
      for (let i = 0; i < 9; i++) {
        const p = iso(o.x + 0.6 + i * ((w - 1.2) / 8), o.y + 5.6);
        s.circle(p.x, p.y - 36 + Math.sin((i / 8) * Math.PI) * 7, 2).fill({ color: C.lamp, alpha: 0.9 }); // string lights
      }
      spot(3.0, 7.0);
      spot(5.9, 7.0);
      spot(w / 2 - 0.3, 5.7);
      if (shared) court(o.y + 8.3, 5.2);
      else {
        spot(3.0, 10.8);
        spot(5.9, 10.8);
        spot(w / 2 + 0.3, 12.8);
        this.plant(s, o.x + 0.8, o.y + 13.1, 0.8);
        this.plant(s, o.x + w - 0.8, o.y + 13.1, 0.8);
      }
    } else {
      title = t("TERRAIN");
      tile(g, o.x, o.y, w, B, 0x18202a);
      court(o.y + 1.6, B - 3.4);
      this.plant(s, o.x + 0.6, o.y + B - 0.9, 0.8);
      this.plant(s, o.x + w - 0.6, o.y + B - 0.9, 0.8);
    }
    // Low sign at the entrance
    box(f, o.x + 0.3, o.y + B - 0.5, 2.6, 0.14, 16, 0x0d1116, 4);
    box(f, o.x + 0.4, o.y + B - 0.48, 0.1, 0.1, 4, 0x3a424d);
    box(f, o.x + 2.7, o.y + B - 0.48, 0.1, 0.1, 4, 0x3a424d);
    this.city.addChild(this.wallText(title, o.x + 0.5, o.y + B - 0.35, 18, 11, 0xdfe5ee, "700"));
  }

  private buildStudio(def: StudioDef, c: number, r: number) {
    const B = this.B;
    const o = this.lotOrigin(c, r);
    const fx = o.x + YARD,
      fy = o.y + YARD,
      ID = B - 2 * YARD;
    const a = def.accent;
    // No corner tower any more (it hid the lab's name): its activity lights sit on the rooftop sign.
    const towerH = WALL_H + 60;
    const root = new Container();
    root.sortableChildren = true;
    const g = new Graphics();
    g.zIndex = -1e7;
    const lights = new Graphics();
    lights.zIndex = -1e7 + 2;

    // Floor
    tile(g, fx - 0.3, fy - 0.3, IW + 0.5, ID + 0.5, shade(def.floor[0], 0.7));
    tile(g, fx, fy, IW, ID, def.floor[0]);
    for (let x = 0; x < IW; x++)
      for (let y = 0; y < Math.ceil(ID); y++)
        if ((x + y) % 2) tile(g, fx + x, fy + y, 1, Math.min(1, ID - y), def.floor[1]);
    tile(g, fx + 3.2, fy + 1.1, 4, 2.7, { color: a, alpha: 0.1 }); // coordinator's carpet
    tile(g, fx, fy, IW, 0.12, { color: a, alpha: 0.5 }); // glowing baseboards
    tile(g, fx, fy, 0.12, ID, { color: a, alpha: 0.5 });

    // Back walls and windows
    const glass = def.decor === "lab";
    box(g, fx - 0.3, fy, 0.3, ID, WALL_H, shade(def.wall, 0.92));
    box(g, fx - 0.3, fy - 0.3, IW + 0.3, 0.3, WALL_H, def.wall);
    for (let i = 0; i < 3; i++) {
      const x0 = fx + 0.3 + i * 1.02;
      faceX(g, x0, x0 + 0.8, fy + 0.01, 30, 62, { color: glass ? 0x9fdcff : a, alpha: glass ? 0.3 : 0.16 });
      faceX(g, x0 + 6.7, x0 + 7.5, fy + 0.01, 30, 62, { color: glass ? 0x9fdcff : a, alpha: glass ? 0.3 : 0.16 });
    }
    for (let y0 = fy + 0.5; y0 + 1.1 < fy + ID; y0 += 1.55) {
      faceY(g, fx + 0.01, y0, y0 + 1.1, 26, 62, { color: glass ? 0x9fdcff : a, alpha: glass ? 0.32 : 0.2 });
      faceY(g, fx + 0.01, y0 + 0.52, y0 + 0.58, 26, 62, { color: def.wall, alpha: 0.9 });
    }
    box(g, fx - 0.3, fy, 0.3, ID, 3, a, WALL_H); // roof trim
    box(g, fx - 0.3, fy - 0.3, IW + 0.3, 0.3, 3, a, WALL_H);
    drawInterior(g, def, fx, fy);

    // Rooftop sign
    box(g, fx + 1.2, fy - 0.26, 0.12, 0.12, 12, 0x3a424d, WALL_H + 3);
    box(g, fx + 8.6, fy - 0.26, 0.12, 0.12, 12, 0x3a424d, WALL_H + 3);
    box(g, fx + 0.9, fy - 0.3, 8.2, 0.2, 40, 0x0d1116, WALL_H + 12);
    faceX(g, fx + 0.9, fx + 9.1, fy - 0.09, WALL_H + 12, WALL_H + 14, a);
    faceX(g, fx + 0.9, fx + 9.1, fy - 0.09, WALL_H + 50, WALL_H + 52, a);
    const title = this.wallText(def.label.toUpperCase(), fx + 1.25, fy - 0.09, WALL_H + 47, 17, a);
    const sub = this.wallText(def.tagline, fx + 1.27, fy - 0.09, WALL_H + 27, 9.5, 0xb8c2d0, "400");
    title.zIndex = sub.zIndex = -1e7 + 1;
    title.eventMode = "static";
    title.cursor = "pointer";
    title.on("pointertap", () => {
      if (!this.dragMoved) this.focusStudio(def.id);
    });

    // Yard: decor-specific elements, in front of the building
    const f = new Graphics();
    f.zIndex = 1e7;
    box(f, fx + IW, fy, 0.2, ID, 9, shade(def.wall, 1.1)); // low front walls, open at the entrance
    box(f, fx, fy + ID, 4, 0.2, 9, shade(def.wall, 1.1));
    box(f, fx + 6, fy + ID, IW - 5.8, 0.2, 9, shade(def.wall, 1.1));
    box(f, fx + IW, fy, 0.2, ID, 2, a, 9);
    box(f, fx, fy + ID, 4, 0.2, 2, a, 9);
    box(f, fx + 6, fy + ID, IW - 5.8, 0.2, 2, a, 9);
    tile(f, fx + 4, fy + ID, 2, YARD, { color: a, alpha: 0.14 }); // entrance path
    if (def.decor === "arcade") {
      [0xff5fa2, 0x5fd4ff, a, 0x7fbf4f].forEach((col, i) =>
        box(f, fx + 8.2 + (i % 2) * 0.62, fy + ID + 0.75, 0.6, 0.6, 9, col, Math.floor(i / 2) * 9),
      );
    } else if (def.decor === "bunker") {
      for (let i = 0; i < 5; i++) box(f, fx + 0.2 + i * 0.6, fy + ID + 1.0, 0.5, 0.35, 5 + (i % 2) * 3, 0x6b6a4d);
      box(f, fx + 7.6, fy + ID + 0.6, 1.9, 0.95, 11, 0x4c5a45); // vehicle
      box(f, fx + 7.75, fy + ID + 0.7, 0.9, 0.75, 7, 0x5d6d54, 11);
      box(f, fx + 9.5, fy + ID + 0.7, 0.05, 0.75, 4, C.lamp, 5);
    } else if (def.decor === "lab") {
      const p = iso(fx + 8.6, fy + ID + 1.05);
      f.ellipse(p.x, p.y, 30, 18).fill(0x1d3a33);
      f.ellipse(p.x, p.y - 8, 26, 22).fill({ color: 0x9fdcff, alpha: 0.2 });
      f.ellipse(p.x, p.y - 8, 26, 22).stroke({ width: 1, color: 0x9fdcff, alpha: 0.7 });
      f.ellipse(p.x, p.y - 8, 12, 22).stroke({ width: 1, color: 0x9fdcff, alpha: 0.4 });
      f.circle(p.x - 6, p.y - 6, 6).fill(C.tree);
      f.circle(p.x + 7, p.y - 4, 5).fill(C.treeHi);
    } else {
      parasol(f, fx + 7.6, fy + ID + 1.0, 0xec9a3c);
      parasol(f, fx + 9.0, fy + ID + 1.0, 0xdfe5ee);
    }

    // Every desk in the room is furnished; an agent simply comes and sits at one.
    const fit = Math.floor((ID - FIRST_ROW) / ROW_DY + 0.01) * COLS;
    for (let idx = LEAD; idx < fit; idx++) {
      const p = slotXY(fx, fy, idx);
      const w = new Graphics();
      drawWorkstation(w, p.x, p.y, def.desk);
      w.zIndex = depth(p.x, p.y) - 1;
      root.addChild(w);
    }

    root.addChild(g, title, sub, lights, f);
    this.city.addChild(root);
    this.zones.set(def.id, {
      def,
      c,
      r,
      bx: o.x,
      by: o.y,
      fx,
      fy,
      towerH,
      root,
      lights,
      sub,
      busy: -1,
      wait: -1,
      total: -1,
    });
  }

  /** Tower windows: one lit window per busy agent (orange if it is waiting). */
  /** Activity lights on the rooftop sign: one per agent, lit for a busy one, orange for one waiting. */
  private drawLights(z: Zone) {
    const g = z.lights.clear();
    const n = Math.min(14, Math.max(8, z.total));
    for (let i = 0; i < n; i++) {
      const x0 = z.fx + 1.3 + i * 0.55;
      const lit = i < z.busy ? z.def.accent : i < z.busy + z.wait ? STATUS_HEX.waiting : null;
      faceX(
        g,
        x0,
        x0 + 0.32,
        z.fy - 0.08,
        WALL_H + 17,
        WALL_H + 21,
        lit ? { color: lit, alpha: 0.95 } : { color: 0xffffff, alpha: 0.1 },
      );
    }
  }

  // ───────────────────────── Agents ─────────────────────────

  private ctx = new Map<string, number>();
  /** Context window fill of each session (0 to 1): flagged above the agent from 80 %. */
  setContext(ctx: Record<string, number>) {
    this.ctx = new Map(Object.entries(ctx));
    for (const d of this.desks.values()) this.paintPill(d);
  }

  private paintPill(d: DeskView) {
    const a = d.agent;
    const txt = a.displayName.length > 26 ? `${a.displayName.slice(0, 25)}…` : a.displayName;
    if (d.name.text !== txt) d.name.text = txt;
    const full = this.ctx.get(a.sessionId) ?? 0;
    const sub = [
      jobById(a.job).label,
      a.shared && t("partagé"),
      full >= 0.8 && t("contexte {n} %", { n: Math.round(full * 100) }),
    ]
      .filter(Boolean)
      .join("  ·  ");
    if (d.job.text !== sub) d.job.text = sub;
    d.job.style.fill = full >= 0.8 ? 0xe76a6e : studioById(a.studio).accent;
    const w = d.name.width + 30,
      sel = this.selected === a.key;
    d.name.x = 6;
    d.pillBg
      .clear()
      .roundRect(-w / 2, -10, w, 20, 4)
      .fill({ color: 0x0d1116, alpha: 0.92 })
      .roundRect(-w / 2, -10, w, 20, 4)
      .stroke({ width: sel ? 1.5 : 1, color: sel ? 0xffffff : STATUS_HEX[a.status], alpha: sel ? 1 : 0.7 })
      .circle(-w / 2 + 10, 0, 3.5)
      .fill(STATUS_HEX[a.status]);
  }

  private slotIndex(a: AgentView): number {
    let m = this.slots.get(a.studio);
    if (!m) this.slots.set(a.studio, (m = new Map()));
    let idx = m.get(a.key);
    if (idx === undefined) {
      const taken = new Set(m.values());
      idx = a.job === "lead" && !taken.has(LEAD) ? LEAD : 0;
      while (taken.has(idx)) idx++;
      m.set(a.key, idx);
    }
    return idx;
  }

  private dropDesk(key: string, freeSlot: boolean) {
    const d = this.desks.get(key);
    if (!d) return;
    if (freeSlot) this.slots.get(d.agent.studio)?.delete(key);
    if (d.spot) d.spot.taken = null;
    d.root.destroy({ children: true });
    d.pill.destroy({ children: true });
    d.walker.destroy();
    this.desks.delete(key);
  }

  /** Updates the city: rebuilds it only if its plan changes, otherwise applies targeted updates. */
  setAgents(agents: AgentView[]) {
    if (!this.ready) return;
    const byKey = new Map(agents.map((a) => [a.key, a]));
    // An agent sent to another lab walks there, from the door of the lab it leaves.
    const moving = new Map<string, Anchor>();
    for (const [k, d] of [...this.desks]) {
      const a = byKey.get(k);
      if (a && a.studio !== d.agent.studio) {
        const from = this.zones.get(d.agent.studio);
        if (from) moving.set(k, this.doorOf(from));
      }
      if (!a || a.studio !== d.agent.studio || a.job !== d.agent.job) this.dropDesk(k, true);
    }
    let maxRows = 2;
    for (const a of agents) maxRows = Math.max(maxRows, Math.floor(Math.max(this.slotIndex(a), 0) / COLS) + 1);
    const defs = ALL_STUDIOS.filter((s) => s.id !== FREELANCE.id || agents.some((a) => a.studio === s.id));
    const B = Math.ceil(FIRST_ROW + maxRows * ROW_DY + 2 * YARD);
    const key = `${B}|${defs.map((d) => d.id).join(",")}`;
    if (key !== this.layoutKey) {
      const refit = !this.layoutKey || key.split("|")[1] !== this.layoutKey.split("|")[1];
      this.layoutKey = key;
      this.B = B;
      for (const k of [...this.desks.keys()]) this.dropDesk(k, false);
      this.buildCity(defs);
      this.drawOffline();
      if (refit) this.focusStudio(null, true);
    }
    for (const a of agents) {
      const d = this.desks.get(a.key);
      if (d) {
        const changed =
          d.agent.status !== a.status || d.agent.displayName !== a.displayName || d.agent.shared !== a.shared;
        d.agent = a;
        if (changed) this.refreshDesk(d);
      } else {
        const z = this.zones.get(a.studio);
        if (!z) continue;
        const d = this.createDesk(a, z);
        this.desks.set(a.key, d);
        const from = moving.get(a.key);
        if (from) {
          const door = this.doorOf(z);
          d.mode = "back";
          d.char.visible = false;
          d.ring.visible = false;
          d.walker.visible = true;
          this.walkTo(d, from, this.routeBetween(from, door));
        }
      }
    }
    for (const z of this.zones.values()) {
      // Disconnected agents sit at their desk too, but are not counted.
      const mine = agents.filter((a) => a.studio === z.def.id && !a.sessionId.startsWith("offline:"));
      const busy = mine.filter((a) => a.status === "busy").length;
      const wait = mine.filter((a) => a.status === "waiting").length;
      if (busy === z.busy && wait === z.wait && mine.length === z.total) continue;
      z.busy = busy;
      z.wait = wait;
      z.total = mine.length;
      z.sub.text = (
        mine.length
          ? [
              mine.length > 1 ? t("{n} agents", { n: mine.length }) : t("{n} agent", { n: mine.length }),
              busy > 1 ? t("{n} occupés", { n: busy }) : t("{n} occupé", { n: busy }),
              wait > 0 && t("{n} en attente", { n: wait }),
            ]
          : [z.def.tagline, t("aucun agent")]
      )
        .filter(Boolean)
        .join("  ·  ");
      this.drawLights(z);
    }
    this.applyFps();
  }

  /** Speech bubble above an agent: the message it sends to another agent. */
  say(key: string, text: string, to: string | null) {
    const d = this.desks.get(key);
    if (!d) return;
    d.speech?.destroy({ children: true });
    const clip = text.replace(/\s+/g, " ").trim();
    const body = new Text({
      text: `${to ? `→ ${to}\n` : ""}${clip.length > 150 ? `${clip.slice(0, 149)}…` : clip}`,
      style: {
        fontFamily: FONT,
        fontSize: 11,
        fontWeight: "600",
        fill: 0x12161a,
        wordWrap: true,
        wordWrapWidth: 220,
        lineHeight: 14,
      },
      resolution: 2,
    });
    const w = body.width + 18,
      h = body.height + 12;
    const bg = new Graphics()
      .roundRect(-w / 2, -h - 8, w, h, 6)
      .fill(0xf1f3f5)
      .poly([-6, -9, 6, -9, 0, 0])
      .fill(0xf1f3f5)
      .roundRect(-w / 2, -h - 8, w, h, 6)
      .stroke({ width: 1.5, color: studioById(d.agent.studio).accent });
    body.position.set(-w / 2 + 9, -h - 8 + 6);
    const c = new Container();
    c.addChild(bg, body);
    c.y = -28;
    d.pill.addChild(c);
    d.speech = c;
    d.speechUntil = this.time / 1000 + 10;
  }

  /** Disconnected agents (closed session): shown sleeping at the hotel, in the back beds. */
  setOffline(list: { name: string; pseudo: string }[]) {
    this.offline = list;
    this.drawOffline();
  }

  private drawOffline() {
    this.offlineLayer.removeChildren().forEach((c) => c.destroy({ children: true }));
    if (!this.ready || !this.beds.length) return;
    // Disconnected agents take beds from the end; arriving agents take them from the start.
    for (const sp of this.spots) if (sp.taken?.startsWith("offline:")) sp.taken = null;
    const beds = this.spots.filter((s) => s.sleep && !s.taken).reverse();
    this.offline.slice(0, Math.max(0, beds.length - 4)).forEach((o, i) => {
      const bed = beds[i],
        at = bed.pts[bed.pts.length - 1],
        p = iso(at.x, at.y);
      bed.taken = `offline:${o.name}`;
      const h = hash(o.name),
        g = new Graphics();
      drawSleeping(g, SKIN[h % SKIN.length], HAIR[(h >> 3) % HAIR.length], 0x4a5263);
      g.position.set(p.x, p.y - 11 * HZ);
      const label = new Text({
        text: t("{name} · déconnecté", { name: o.pseudo }),
        style: { fontFamily: FONT, fontSize: 9.5, fontWeight: "400", fill: 0x8a93a6 },
        resolution: 2,
      });
      label.anchor.set(0.5, 1);
      label.position.set(p.x, p.y - 30);
      const c = new Container();
      c.addChild(g, label);
      c.zIndex = depth(at.x, at.y);
      this.offlineLayer.addChild(c);
    });
  }

  select(key: string | null) {
    this.selected = key;
    for (const d of this.desks.values()) this.paintPill(d);
  }

  private createDesk(a: AgentView, z: Zone): DeskView {
    const slot = slotXY(z.fx, z.fy, this.slotIndex(a));
    const st = z.def;
    const job = jobById(a.job);
    const { x, y } = slot;
    const root = new Container();
    root.zIndex = depth(x, y);
    root.eventMode = "static";
    root.cursor = "pointer";
    const pick = () => {
      if (!this.dragMoved) this.onSelect(a.key);
    };
    root.on("pointertap", pick);

    const ring = new Graphics();
    const base = new Graphics();
    const px = x + 1.75,
      py = y;
    switch (job.prop) {
      case "rack":
        box(base, px, py, 0.4, 0.4, 30, 0x232830);
        [8, 15, 22].forEach((zz, i) =>
          faceX(
            base,
            px + 0.06,
            px + 0.34,
            py + 0.41,
            zz,
            zz + 2,
            i === 1 && job.id === "security" ? 0xff4d6d : 0x4cd08a,
          ),
        );
        break;
      case "easel":
        box(base, px + 0.05, py + 0.3, 0.06, 0.06, 24, 0x8a6a4f);
        faceX(base, px - 0.2, px + 0.4, py + 0.37, 9, 28, 0xf1ede4);
        faceX(base, px - 0.1, px + 0.15, py + 0.38, 14, 23, 0xb07cf0);
        faceX(base, px + 0.1, px + 0.32, py + 0.38, 11, 18, 0xff9f43);
        break;
      case "books":
        box(base, px, py, 0.35, 0.75, 26, 0x6b4a2f);
        [0xc2502e, 0x3f5fbf, 0xe0b040, 0x4cd08a].forEach((c, i) =>
          faceX(
            base,
            px + 0.03 + (i % 2) * 0.15,
            px + 0.17 + (i % 2) * 0.15,
            py + 0.76,
            4 + Math.floor(i / 2) * 11,
            11 + Math.floor(i / 2) * 11,
            c,
          ),
        );
        break;
      case "flask":
        box(base, px, py + 0.1, 0.42, 0.62, 12, 0xcfd9e4);
        box(base, px + 0.06, py + 0.2, 0.14, 0.14, 9, 0x5fd4ff, 12, 0.9);
        box(base, px + 0.22, py + 0.45, 0.14, 0.14, 6, 0x4cd08a, 12, 0.9);
        break;
      case "board":
        box(base, px - 0.2, py + 0.3, 0.7, 0.06, 26, 0xdfe5ee, 5);
        faceX(base, px - 0.14, px + 0.1, py + 0.37, 20, 27, 0xf2b84b);
        faceX(base, px + 0.16, px + 0.42, py + 0.37, 13, 20, st.accent);
        break;
      case "rig":
        box(base, px, py + 0.15, 0.45, 0.45, 3, 0x30343f);
        box(base, px + 0.14, py + 0.29, 0.17, 0.17, 20, 0xd9a066, 3);
        box(base, px + 0.02, py + 0.33, 0.41, 0.09, 4, 0xd9a066, 17);
        box(base, px + 0.15, py + 0.3, 0.15, 0.15, 7, 0xe8c39a, 23);
        break;
      case "device":
        box(base, px, py + 0.1, 0.42, 0.62, 12, 0x30343f);
        box(base, px + 0.08, py + 0.2, 0.1, 0.3, 9, 0x12161a, 12);
        faceX(base, px + 0.2, px + 0.36, py + 0.73, 3, 9, st.accent);
        break;
    }

    const screen = new Graphics();
    const cp = iso(x + 0.8, y + 1.35);
    const char = new Graphics();
    char.position.set(cp.x, cp.y - 3);
    root.addChild(ring, base, screen, char);
    z.root.addChild(root);

    const walker = new Graphics();
    walker.visible = false;
    walker.eventMode = "static";
    walker.cursor = "pointer";
    walker.on("pointertap", pick);
    this.walkers.addChild(walker);

    const pill = new Container();
    const pillBg = new Graphics();
    const name = new Text({
      text: "",
      style: { fontFamily: FONT, fontSize: 11, fontWeight: "600", fill: 0xf1f3f5 },
      resolution: 2,
    });
    name.anchor.set(0.5);
    const jobText = new Text({
      text: "",
      style: { fontFamily: FONT, fontSize: 9, fontWeight: "400", fill: st.accent },
      resolution: 2,
    });
    jobText.anchor.set(0.5);
    jobText.y = -16;
    const bubble = new Text({
      text: "!",
      style: { fontFamily: FONT, fontSize: 18, fontWeight: "800", fill: STATUS_HEX.waiting },
      resolution: 2,
    });
    bubble.anchor.set(0.5, 1);
    bubble.y = -24;
    pill.addChild(pillBg, name, jobText, bubble);
    pill.position.set(cp.x, cp.y - 58);
    pill.eventMode = "static";
    pill.cursor = "pointer";
    pill.on("pointertap", pick);
    this.labels.addChild(pill);

    const h = hash(a.identity);
    const d: DeskView = {
      root,
      screen,
      char,
      ring,
      pill,
      pillBg,
      name,
      job: jobText,
      bubble,
      agent: a,
      slot,
      phase: 0,
      skin: SKIN[h % SKIN.length],
      hair: HAIR[(h >> 3) % HAIR.length],
      seed: (h % 100) / 100,
      mode: "desk",
      walker,
      pos: { x: 0, y: 0 },
      path: null,
      seg: 0,
      from: null,
      spot: null,
      restUntil: this.time / 1000 + 1 + ((h % 100) / 100) * 6,
      step: 9,
      speech: null,
      speechUntil: 0,
    };
    this.refreshDesk(d);
    return d;
  }

  private refreshDesk(d: DeskView) {
    const a = d.agent;
    this.paintPill(d);
    d.bubble.visible = a.status === "waiting";
    d.char.alpha = a.status === "unknown" ? 0.45 : 1;
    d.phase = 99; // forces the pose to be redrawn on the next frame
    drawSeated(d.char, jobById(a.job).shirt, d.skin, d.hair, 0, a.status === "waiting");
    // Discreet status marker, under the chair
    const g = d.ring.clear();
    disc(g, d.slot.x + 0.8, d.slot.y + 1.35, 0.3).fill({ color: STATUS_HEX[a.status], alpha: 0.2 });
    disc(g, d.slot.x + 0.8, d.slot.y + 1.35, 0.3).stroke({ width: 1, color: STATUS_HEX[a.status], alpha: 0.7 });
  }

  // ───────────────────────── Walks ─────────────────────────

  private doorOf(z: Zone): Anchor {
    const x = z.fx + 5;
    return {
      c: z.c,
      r: z.r,
      pts: [
        { x, y: this.southWalk(z.r) },
        { x, y: z.by + this.B - 0.9 },
      ],
    };
  }

  /** Route between two anchor points, along the sidewalks. */
  private routeBetween(a: Anchor, b: Anchor): Pt[] {
    if (a.c === b.c && a.r === b.r) return [...a.pts.slice(1).reverse(), ...b.pts.slice(1)];
    const out = [...a.pts].reverse();
    if (a.r !== b.r) {
      const xe = this.eastWalk(Math.min(a.c, b.c));
      out.push({ x: xe, y: a.pts[0].y }, { x: xe, y: b.pts[0].y });
    }
    out.push(...b.pts);
    return out;
  }

  private freeSpot(not: Spot | null) {
    const free = this.spots.filter((s) => s.sleep && !s.taken && s !== not); // when resting, go to sleep at the hotel
    return free.length ? free[Math.floor(Math.random() * free.length)] : null;
  }

  private walkTo(d: DeskView, from: Anchor, path: Pt[]) {
    d.from = from;
    d.path = path;
    d.seg = 0;
    d.pos = { ...path[0] };
  }

  /** The agent leaves its desk for a leisure place. */
  private goOut(d: DeskView, z: Zone) {
    const spot = this.freeSpot(null);
    if (!spot) return;
    spot.taken = d.agent.key;
    d.spot = spot;
    d.mode = "out";
    d.char.visible = false;
    d.ring.visible = false;
    d.walker.visible = true;
    const door = this.doorOf(z);
    this.walkTo(d, door, this.routeBetween(door, spot));
  }

  /** Work resumes: the agent runs back to its desk. */
  private callBack(d: DeskView, z: Zone) {
    const door = this.doorOf(z);
    let path: Pt[];
    if (d.path && d.from) {
      const done = d.path.slice(0, d.seg + 1).reverse(); // turn around to the starting point, then head back
      path = [{ ...d.pos }, ...done, ...this.routeBetween(d.from, door).slice(1)];
    } else if (d.spot) path = this.routeBetween(d.spot, door);
    else path = [{ ...d.pos }, ...door.pts.slice().reverse()];
    if (d.spot) d.spot.taken = null;
    d.spot = null;
    d.mode = "back";
    this.walkTo(d, door, path);
  }

  private sitDown(d: DeskView, t: number) {
    d.mode = "desk";
    d.path = null;
    d.walker.visible = false;
    d.char.visible = true;
    d.ring.visible = true;
    d.restUntil = t + 6;
    d.pill.alpha = 1;
    const cp = iso(d.slot.x + 0.8, d.slot.y + 1.35);
    d.pill.position.set(cp.x, cp.y - 58);
  }

  private live(d: DeskView, t: number, dt: number) {
    const z = this.zones.get(d.agent.studio);
    if (!z) return;
    const idleFor = Date.now() - (d.agent.session.statusSince ?? Date.now());
    const wantOut = ROAM && d.agent.status === "idle" && idleFor > LEAVE_AFTER_MS;
    if (d.mode === "desk") {
      if (wantOut && t > d.restUntil) this.goOut(d, z);
      return;
    }
    if (!wantOut && d.mode === "out") this.callBack(d, z);
    if (d.path) {
      let left = ((d.mode === "back" ? RUN : WALK) * dt) / 1000;
      while (d.path && left > 0) {
        const n: Pt | undefined = d.path[d.seg + 1];
        if (!n) {
          d.path = null;
          break;
        }
        const dx = n.x - d.pos.x,
          dy = n.y - d.pos.y,
          len = Math.hypot(dx, dy);
        if (len <= left) {
          d.pos = { ...n };
          d.seg++;
          left -= len;
        } else {
          d.pos.x += (dx / len) * left;
          d.pos.y += (dy / len) * left;
          left = 0;
        }
      }
      if (!d.path) {
        if (d.mode === "back") return this.sitDown(d, t);
        d.restUntil = t + 25 + Math.random() * 50; // pause in place before the next walk
      }
    } else if (d.mode === "out" && t > d.restUntil && d.spot && !d.spot.sleep) {
      const next = this.freeSpot(d.spot);
      if (next) {
        const prev = d.spot;
        prev.taken = null;
        next.taken = d.agent.key;
        d.spot = next;
        this.walkTo(d, prev, this.routeBetween(prev, next));
      } else d.restUntil = t + 20;
    }
    const asleep = !d.path && d.mode === "out" && !!d.spot?.sleep;
    const step = asleep ? 7 : d.path ? (Math.floor(t * (d.mode === "back" ? 9 : 5) + d.seed * 7) % 2 ? 1 : -1) : 0;
    if (step !== d.step) {
      d.step = step;
      if (asleep) drawSleeping(d.walker, d.skin, d.hair, shade(studioById(d.agent.studio).accent, 0.55));
      else drawStanding(d.walker, jobById(d.agent.job).shirt, d.skin, d.hair, step);
    }
    const p = iso(d.pos.x, d.pos.y);
    d.walker.position.set(p.x, asleep ? p.y - 11 * HZ : p.y + (d.path ? 0 : Math.sin(t * 1.3 + d.seed * 6) * 0.5));
    d.walker.zIndex = depth(d.pos.x, d.pos.y);
    d.pill.position.set(p.x, p.y - (asleep ? 44 : 62));
    d.pill.alpha = asleep ? 0.75 : 1;
  }

  /** On each court, the agents present pass the ball around and take turns shooting. */
  private playBall(fx: Graphics, t: number) {
    this.courts.forEach((c, id) => {
      const players = [...this.desks.values()].filter((d) => d.mode === "out" && !d.path && d.spot?.court === id);
      if (!players.length) return;
      // One shot every 9 seconds: the rest of the time, the ball carrier dribbles quietly.
      const T = 9,
        turn = Math.floor(t / T),
        ph = (t % T) / T;
      const shooter = players[turn % players.length],
        next = players[(turn + 1) % players.length];
      let x: number, y: number, z: number;
      if (ph < 0.72) {
        x = shooter.pos.x + 0.35;
        y = shooter.pos.y + 0.1;
        z = Math.abs(Math.sin(t * 2.2)) * 9; // slow, low dribble
      } else if (ph < 0.86) {
        // Arcing shot towards the rim; the shooter jumps
        const k = (ph - 0.72) / 0.14;
        x = shooter.pos.x + (c.hoop.x - shooter.pos.x) * k;
        y = shooter.pos.y + (c.hoop.y - shooter.pos.y) * k;
        z = 30 + (c.rim + 4 - 30) * k + Math.sin(k * Math.PI) * 34;
        if (k < 0.5) shooter.walker.y -= Math.sin((k / 0.5) * Math.PI) * 9;
      } else if (ph < 0.9) {
        // The ball drops through the net
        const k = (ph - 0.86) / 0.04;
        x = c.hoop.x;
        y = c.hoop.y;
        z = (c.rim + 4) * (1 - k);
      } else {
        // Bounces to the next player
        const k = (ph - 0.9) / 0.1;
        x = c.hoop.x + (next.pos.x + 0.35 - c.hoop.x) * k;
        y = c.hoop.y + (next.pos.y + 0.1 - c.hoop.y) * k;
        z = Math.abs(Math.sin(k * Math.PI * 2)) * 14 * (1 - k * 0.5);
      }
      const p = iso(x, y);
      fx.ellipse(p.x, p.y, 4.5, 2.2).fill({ color: 0x000000, alpha: 0.3 });
      fx.circle(p.x, p.y - z * HZ, 4.2).fill(0xe2772b);
      fx.circle(p.x - 1.2, p.y - z * HZ - 1.2, 1.4).fill({ color: 0xffc38a, alpha: 0.8 });
      // The other players follow the ball, hopping
      if (ph > 0.72)
        for (const d of players) if (d !== shooter) d.walker.y -= Math.abs(Math.sin(t * 5 + d.seed * 6)) * 2;
    });
  }

  // ───────────────────────── Animation ─────────────────────────

  /** Path of a data packet, from the director's stage to a studio entrance (along the roads). */
  private route(z: Zone) {
    const B = this.B,
      hub = B + ROAD / 2;
    const cx = z.bx + B / 2,
      cy = z.by + B / 2;
    const pts = [
      { x: 10.2, y: 13.2 },
      { x: 10.2, y: hub },
    ];
    if (z.by === 0) pts.push({ x: cx, y: hub }, { x: cx, y: B - 0.4 });
    else if (z.bx === 0) pts.push({ x: hub, y: hub }, { x: hub, y: cy }, { x: B - 0.4, y: cy });
    else pts.push({ x: z.bx - ROAD / 2, y: hub }, { x: z.bx - ROAD / 2, y: cy }, { x: z.bx + 0.3, y: cy });
    return pts;
  }

  private update(dt: number) {
    this.time += dt;
    const t = this.time / 1000;
    if (this.cam) {
      const k = Math.min(1, dt / 120);
      const s = this.world.scale.x + (this.cam.s - this.world.scale.x) * k;
      this.world.scale.set(s);
      this.world.x += (this.cam.x - this.world.x) * k;
      this.world.y += (this.cam.y - this.world.y) * k;
      if (
        Math.abs(this.cam.x - this.world.x) + Math.abs(this.cam.y - this.world.y) < 1 &&
        Math.abs(this.cam.s - s) < 0.005
      ) {
        this.world.scale.set(this.cam.s);
        this.world.position.set(this.cam.x, this.cam.y);
        this.cam = null;
      }
    }

    const fx = this.fx.clear();
    const pulse = 0.5 + 0.5 * Math.sin(t * 2);
    // Spire of the director's tower
    const top = iso(4.0, 3.7);
    fx.circle(top.x, top.y - 301 * HZ, 12 + pulse * 7).fill({ color: C.gold, alpha: 0.14 });
    fx.circle(top.x, top.y - 301 * HZ, 3.2).fill({ color: 0xffffff, alpha: 0.6 + 0.4 * pulse });
    // Spotlight and halo on the director
    const dp = iso(10.2, 10.7);
    const dy = dp.y - 16 * HZ;
    fx.poly([dp.x - 9, dy - 250, dp.x + 9, dy - 250, dp.x + 62, dy + 8, dp.x - 62, dy + 8]).fill({
      color: C.gold,
      alpha: 0.045 + 0.02 * pulse,
    });
    fx.poly([dp.x - 5, dy - 250, dp.x + 5, dy - 250, dp.x + 30, dy + 4, dp.x - 30, dy + 4]).fill({
      color: C.gold,
      alpha: 0.05,
    });
    fx.ellipse(dp.x, dy, 2.1 * S * (0.86 + 0.14 * pulse), 2.1 * S * K * (0.86 + 0.14 * pulse)).stroke({
      width: 1.5,
      color: C.gold,
      alpha: 0.5 - 0.35 * pulse,
    });
    // Aris: a floating core above its pedestal, with an orbit ring.
    const ap = iso(ARIS.x, ARIS.y),
      ay = ap.y - 40 * HZ - Math.sin(t * 1.6) * 3;
    fx.circle(ap.x, ay, 18 + pulse * 5).fill({ color: 0x5fd4ff, alpha: 0.07 });
    fx.circle(ap.x, ay, 10).stroke({ width: 1.2, color: 0x5fd4ff, alpha: 0.55 });
    fx.circle(ap.x, ay, 6).fill({ color: 0x6fe3c4, alpha: 0.9 });
    fx.ellipse(ap.x, ay, 17, 17 * K).stroke({ width: 1, color: 0x5fd4ff, alpha: 0.35 + 0.3 * pulse });
    fx.poly([ap.x - 3, ay + 6, ap.x + 3, ay + 6, ap.x + 14, ap.y - 7 * HZ, ap.x - 14, ap.y - 7 * HZ]).fill({
      color: 0x5fd4ff,
      alpha: 0.05,
    });
    const hp = iso(11.45, 9.95);
    fx.ellipse(hp.x, hp.y - 34 * HZ, 16 + pulse * 5, (16 + pulse * 5) * K).stroke({
      width: 1,
      color: 0x5fd4ff,
      alpha: 0.6 - 0.4 * pulse,
    });

    for (const z of this.zones.values()) {
      // Lab beacon, on the right post of the rooftop sign: steady, blinking orange if an agent is waiting for an answer
      const tp = iso(z.fx + 8.66, z.fy - 0.2);
      const ty = tp.y - (WALL_H + 58) * HZ;
      const waiting = z.wait > 0;
      const col = waiting ? STATUS_HEX.waiting : z.def.accent;
      const al = waiting ? (Math.sin(t * 6) > 0 ? 1 : 0.15) : 0.55 + 0.25 * Math.sin(t * 1.7 + z.bx);
      fx.circle(tp.x, ty, waiting ? 10 : 6).fill({ color: col, alpha: al * 0.18 });
      fx.circle(tp.x, ty, 2.2).fill({ color: col, alpha: al });
      // Data packets: one stream per busy agent (3 at most), along the roads
      const n = Math.min(3, z.busy);
      if (n > 0) {
        const pts = this.route(z);
        const lens = pts.slice(1).map((p, i) => Math.abs(p.x - pts[i].x) + Math.abs(p.y - pts[i].y));
        const total = lens.reduce((sum, v) => sum + v, 0);
        for (let i = 0; i < n; i++) {
          let d = ((((t * 0.16 + i / n + z.bx * 0.013) % 1) + 1) % 1) * total;
          let seg = 0;
          while (seg < lens.length - 1 && d > lens[seg]) d -= lens[seg++];
          const f = lens[seg] ? d / lens[seg] : 0;
          const p = iso(pts[seg].x + (pts[seg + 1].x - pts[seg].x) * f, pts[seg].y + (pts[seg + 1].y - pts[seg].y) * f);
          fx.circle(p.x, p.y - 4, 7).fill({ color: z.def.accent, alpha: 0.16 });
          fx.circle(p.x, p.y - 4, 2.6).fill({ color: z.def.accent, alpha: 0.95 });
        }
      }
    }

    this.updateTraffic(t, dt);
    for (const d of this.desks.values()) this.live(d, t, dt);
    for (const d of this.desks.values()) {
      if (d.mode !== "out" || d.path || !d.spot?.sleep) continue;
      const p = iso(d.pos.x, d.pos.y),
        k = (t * 0.5 + d.seed) % 1;
      fx.circle(p.x + 10 + k * 8, p.y - 30 - k * 16, 1.2 + k * 1.6).fill({ color: 0xdfe5ee, alpha: 0.6 * (1 - k) });
    }
    this.playBall(fx, t);
    for (const d of this.desks.values()) {
      if (d.speech) {
        const left = d.speechUntil - t;
        if (left <= 0) {
          d.speech.destroy({ children: true });
          d.speech = null;
        } else d.speech.alpha = Math.min(1, left);
      }
      const s = d.agent.status;
      const accent = studioById(d.agent.studio).accent;
      const { x, y } = d.slot;
      // Screen: scrolling lines of code when busy, a glow otherwise, off if the agent is out
      const sc = d.screen.clear();
      const ys = y + 0.2;
      if (d.mode !== "desk") {
        faceX(sc, x + 0.36, x + 1.24, ys, 19, 31, { color: accent, alpha: 0.04 });
        continue;
      }
      if (s === "busy") {
        faceX(sc, x + 0.36, x + 1.24, ys, 19, 31, { color: accent, alpha: 0.2 });
        const off = Math.floor(t * 5 + d.seed * 9);
        for (let i = 0; i < 4; i++) {
          const w = 0.25 + rnd(off + i * 3 + d.seed * 50) * 0.55;
          faceX(sc, x + 0.42, x + 0.42 + w, ys + 0.001, 28 - i * 2.6, 29.4 - i * 2.6, { color: accent, alpha: 0.95 });
        }
      } else if (s === "waiting") {
        faceX(sc, x + 0.36, x + 1.24, ys, 19, 31, { color: STATUS_HEX.waiting, alpha: 0.35 + 0.3 * Math.sin(t * 5) });
      } else {
        faceX(sc, x + 0.36, x + 1.24, ys, 19, 31, { color: accent, alpha: s === "idle" ? 0.14 : 0.05 });
      }
      // Character. Busy: typing. Waiting: hand raised. Idle but still at the desk: fidgeting
      // (typing in bursts, rereading the screen, stretching) while "wrapping up" before leaving.
      const cyc = (t + d.seed * 17) % 17;
      const pose =
        s === "busy"
          ? Math.floor(t * 7 + d.seed * 4) % 2
            ? 1
            : -1
          : s === "waiting"
            ? 3
            : s === "idle"
              ? cyc < 9
                ? Math.floor(t * 4 + d.seed * 4) % 2
                  ? 1
                  : -1
                : cyc < 14
                  ? 0
                  : 2
              : 0;
      if (pose !== d.phase) {
        d.phase = pose;
        drawSeated(d.char, jobById(d.agent.job).shirt, d.skin, d.hair, pose === 1 || pose === -1 ? pose : 0, pose >= 2);
      }
      if (s === "idle" && cyc < 9) {
        // a few lines on screen while it is still typing
        for (let i = 0; i < 2; i++)
          faceX(
            sc,
            x + 0.42,
            x + 0.42 + 0.3 + rnd(Math.floor(t * 2) + i * 3 + d.seed * 50) * 0.4,
            ys + 0.001,
            27 - i * 3,
            28.2 - i * 3,
            { color: accent, alpha: 0.5 },
          );
      }
      const cp = iso(x + 0.8, y + 1.35);
      d.char.y = cp.y - 3 + (s === "busy" ? 0 : Math.sin(t * 1.4 + d.seed * 6) * 0.6);
      if (s === "waiting") d.bubble.alpha = 0.55 + 0.45 * Math.sin(t * 6);
    }
  }
}
