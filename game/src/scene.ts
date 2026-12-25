// Draws a World. Reads the simulation, never changes it.
import { Fb, mix, hash, bayer, sent, text, textC, textW, type Col } from "./gfx.ts";
import { hero, HX, HY, type Pose } from "./hero.ts";
import { furnish } from "./decor.ts";
import { centrepiece, type Beam } from "./backdrop.ts";
import { palette, snap } from "./palette.ts";
import { bubble as speak, cut } from "./ui.ts";
import { CARRY, World, T, LEFT, RIGHT, JUMP, USE, PH, type Body, type Ev, type Level } from "./sim.ts";

export const VW = 384, VH = 216, OY = 4;     // rooms are 224 tall: 4 px of floor and ceiling are off screen
const INK = 0x1a1220;

interface Look {
  sky: [Col, Col]; mid?: Col; wall: Col; wallHi: Col; wallSh: Col; lip: Col; lipHi: Col; wood: Col; far: Col; far2: Col;
  dark: number; tint: Col; lamp: Col; mote: Col; kind: "dust" | "ember" | "leaf" | "spark" | "star";
}
export const LOOKS: Look[] = [
  { sky: [0x6a4238, 0x80503a], wall: 0x24161f, wallHi: 0x35212a, wallSh: 0x190f18, lip: 0xb87a4a, lipHi: 0xe3a866, wood: 0xc08850, far: 0x966040, far2: 0xa86e48, dark: 0.3, tint: 0xffe2c0, lamp: 0xffc070, mote: 0xffd9a0, kind: "dust" },
  { sky: [0x6e2638, 0x84323c], wall: 0x210f1e, wallHi: 0x331a2c, wallSh: 0x170a16, lip: 0xc05a58, lipHi: 0xf08a72, wood: 0xc98a58, far: 0x9c3c44, far2: 0xb04c48, dark: 0.3, tint: 0xffd8d0, lamp: 0xffb080, mote: 0xffc0a0, kind: "dust" },
  { sky: [0x22504e, 0x2e6258], wall: 0x0e1e26, wallHi: 0x183038, wallSh: 0x09151c, lip: 0x4fa08a, lipHi: 0x8fdcb0, wood: 0xa88c5e, far: 0x34705f, far2: 0x40806a, dark: 0.28, tint: 0xd0ffe8, lamp: 0xa0ffd0, mote: 0xffd080, kind: "ember" },
  { sky: [0x4f8fc0, 0xf4cfa4], mid: 0xb4dce0, wall: 0x40364f, wallHi: 0x544864, wallSh: 0x31293f, lip: 0x7bbf6a, lipHi: 0xc4ea88, wood: 0xb07848, far: 0x7fa8bc, far2: 0xa8bfc0, dark: 0, tint: 0xffffff, lamp: 0xfff0c0, mote: 0xffffff, kind: "leaf" },
  { sky: [0x3e3672, 0x4c4284], wall: 0x18132f, wallHi: 0x272046, wallSh: 0x100c22, lip: 0x9a86e0, lipHi: 0xd8ccff, wood: 0xb4835c, far: 0x564a92, far2: 0x685aa6, dark: 0.28, tint: 0xe0d8ff, lamp: 0xc8b8ff, mote: 0xd8ccff, kind: "spark" },
  { sky: [0x0d1030, 0xd87a70], wall: 0x1c1834, wallHi: 0x2c264a, wallSh: 0x121026, lip: 0xc8a0b8, lipHi: 0xffe0d0, wood: 0xa27258, far: 0x3a2c56, far2: 0x563a62, dark: 0.12, tint: 0xffe8e8, lamp: 0xffd0a0, mote: 0xffffff, kind: "star" },
];
/** The inn has three wallpapers, four rooms each: twelve brown rooms in a row looked like one. */
const PAPERS: Partial<Look>[] = [{ sky: [0x744a3c, 0x8c5a40] }, { sky: [0x54583e, 0x6a6c48], far: 0x7a7448, far2: 0x8c8450 }, { sky: [0x3c4c5e, 0x4c5e70], far: 0x5a6c78, far2: 0x6c7e86 }].map(p => p as Partial<Look>);
export const lookOf = (l: Level): Look => { const n = l.duo && l.zone === 0 ? Math.floor(((+l.id.slice(3) || 1) - 1) / 4) : -1; return n >= 0 && PAPERS[n] ? { ...LOOKS[0], ...PAPERS[n] } : LOOKS[l.zone]; };
export const AMBER = 0xffa040, BLUE = 0x6ab8ff;
export const SIG: Record<string, Col> = { a: 0xf0605a, b: 0x58d0a0, d: 0xf0c84a };
const GATE: Record<string, string> = { A: "a", B: "b", D: "d", "1": "a", "2": "b", "3": "d" };

interface Part { x: number; y: number; vx: number; vy: number; g: number; life: number; max: number; c: Col; r: number }
export interface HudKeys { move: string; jump: string; watch: string; go: string; use: string; hint: string; restart: string; undo: string; down: string }

interface Ring { x: number; y: number; from: number; to: number; t: number; max: number; c: Col }
/** A sound something made: which, who, where, how loud, how high. */
export interface Heard { k: string; who?: number; x: number; vol: number; rate: number }
/** What the pictures remember of a body from one frame to the next. */
interface Trail { x: number; y: number; vx: number; vy: number; ground: boolean; top: number; walk: number; foot: number; flow: number; flowV: number; rise: number; riseV: number; low: number; turn: number; brake: number; face: number; carried: boolean }
const trail = (b: Body): Trail => ({ x: b.x, y: b.y, vx: 0, vy: 0, ground: b.ground, top: b.y, walk: 0, foot: 0, flow: 0, flowV: 0, rise: 0, riseV: 0, low: 0, turn: 0, brake: 0, face: b.face, carried: false });
const FLOOR = ["wood", "wood", "iron", "grass", "glass", "grass"];   // what the ground of each part of the tower sounds like
const HOLD = 6;   // frames at the place where they were caught, before they are carried back

export class Scene {
  back = new Fb(VW, VH + 8); fb = new Fb(VW, VH, 0);
  /** Long floors are wider than the picture: everything is drawn where it stands, and `view` is the part you see. */
  W = VW; cam = 0; view = new Fb(VW, VH, 0); private far: Fb | null = null;
  world!: World; look = LOOKS[0]; t = 0;
  parts: Part[] = [];
  squash = [{ v: 0, k: 0 }, { v: 0, k: 0 }]; mem: Trail[] = [];
  /** What this frame sounds like. Made with the picture, so the two can't disagree. */
  sounds: Heard[] = []; private rings: Ring[] = []; private slam: Record<string, number> = { a: 0, b: 0, d: 0 }; private sprung = new Map<number, number>(); private prize = { t: 0, who: 0 }; private seen: World | null = null; private seenAt = -1;
  /** With both moving at once: how long ago one of them fell. */
  lost = 0; shake = 0; ghosts: { p: Pose; x: number; y: number; f: boolean; t: number }[] = [];
  path: { x: number; y: number }[] = []; pathT = 0; shown: { x: number; y: number }[] = [];
  gate: Record<string, number> = { a: 0, b: 0, d: 0 };
  /** What blue calls out while you teach. Only said aloud (`chatty`) on the first floor and in the lessons: later you both know. */
  quip = { t: 0, s: "" }; chatty = false; edge: [number, number] = [4, VW - 4];
  bubble = { t: 0, s: "" }; glad = 0; flash = 0; calm = false; still = 0; out = 0;   // still: how long you have stood still; out: 0..1, leaving the room
  keys: HudKeys = { move: "A D", jump: "SPACE", watch: "J", go: "K", use: "L", hint: "H", restart: "R", undo: "U", down: "S" };

  enter(w: World) {
    this.world = w; this.look = lookOf(w.level); this.parts = []; this.ghosts = []; this.path = []; this.shown = [];
    this.pathT = 0; this.gate = { a: 0, b: 0, d: 0 }; this.bubble.t = this.quip.t = 0; this.glad = 0; this.still = 0; this.out = 0;
    this.fresh();
    const W = Math.max(VW, w.cols * T); if (W !== this.W) { this.W = W; this.back = new Fb(W, VH + 8); this.fb = new Fb(W, VH, 0); this.lm = new Float32Array((W / 4) * (VH / 4 + 1)); this.cast = new Uint8Array(W * VH); }
    this.far = null; if (W > VW) { this.far = new Fb(Math.round(VW + (W - VW) * 0.45), VH + 8); this.back.p.fill(-1); }   // what is far away moves less
    this.cast.fill(0); const solid = (x: number, y: number) => w.cell(x >> 4, y >> 4) === "#";
    paintRoom(this.back, w, this.look, this.far, (x0, y0, w0, x1, y1, w1) => {   // a beam falls until it meets something solid
      const stop = new Uint8Array(W); for (let y = Math.round(y0); y < Math.min(y1, VH + OY); y++) { const k = (y - y0) / (y1 - y0), a = Math.round(x0 + (x1 - x0) * k), b = Math.round(a + w0 + (w1 - w0) * k); for (let x = Math.max(0, a); x < Math.min(W, b); x++) { if (solid(x, y)) stop[x] = 1; if (!stop[x] && y >= OY) this.cast[(y - OY) * W + x] = 1; } }
    }); this.cam = this.aim();
    if (w.level.duo && w.level.zone !== 3 && w.level.zone !== 5) for (let c = 1; c < w.cols - 1; c++) if (w.cell(c, 13) === ".") {   // a hole that kills goes black, a hole with a floor stays lit
      let l = c, r = c, top = 13; while (w.cell(l, 13) === ".") l--; while (w.cell(r, 13) === ".") r++; while (top > 0 && ".-".indexOf(w.cell(l, top - 1)) < 0 && ".-".indexOf(w.cell(r, top - 1)) < 0) top--; const y0 = Math.max(top * T, 13 * T - 34), y1 = VH + OY;   // from the edge of the floor down
      for (let y = y0; y < y1; y++) for (let x = c * T; x < c * T + T; x++) if ((y - y0 + 3) / Math.max(10, (y1 - y0) * 0.6) * 3.7 > [0.6, 2.6, 3.6, 1.6][(y & 1) * 2 + (x & 1)]) this.back.set(x, y, mix(this.look.wallSh, 0x08040c, 0.35)); }
  }
  /** Where the picture wants to be: on you, and while your twin is off doing something, far enough over to see them too if both fit. */
  private aim(): number { const m = this.world.man, b = this.world.bud, d = b.x - m.x, both = this.world.mode === "go" ? Math.max(-120, Math.min(120, d / 2)) * (Math.abs(d) < VW - 60 ? 1 : 0.6) : 0; return Math.max(0, Math.min(this.W - VW, m.x + 5 + m.face * (this.world.mode === "go" ? 0 : 24) + both - VW / 2)); }

  private fresh() { const w = this.world; this.mem = [trail(w.man), trail(w.bud)]; for (const s of this.squash) s.v = s.k = 0; this.rings = []; this.sounds = []; this.sprung.clear(); this.prize.t = 0; this.slam = { a: 0, b: 0, d: 0 }; }
  /** Time ran backwards: show this earlier world as it was. */
  rewound(w: World) { this.world = w; this.parts = []; this.ghosts = []; this.path = []; this.pathT = 0; this.lost = 0; this.bubble.t = this.quip.t = 0; this.fresh(); this.cam += Math.max(-9, Math.min(9, this.aim() - this.cam)); for (const c of ["a", "b", "d"]) this.gate[c] = w.on(c) ? 1 : 0; }

  // ---------------------------------------------------------------- things that happen
  burst(x: number, y: number, n: number, c: Col, speed = 1, g = 0.05, life = 24, r = 1) {
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, v = speed * (0.3 + Math.random() * 0.7); this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g, life, max: life * (0.6 + Math.random() * 0.4), c, r }); }
    for (const p of this.parts) p.life = Math.min(p.life, p.max);
  }
  /** Dust from the ground. `dir`: the way they are going, so it stays behind; 0 = to both sides. */
  puff(x: number, y: number, n: number, dir = 0, k = 1) {
    for (let i = 0; i < n; i++) { const s = dir ? -dir : i % 2 ? 1 : -1; this.parts.push({ x: x + s * 3, y: y - 1, vx: s * (0.3 + Math.random() * 0.7) * k, vy: -Math.random() * (dir ? 0.6 : 0.35) * k, g: -0.004, life: 12 + Math.floor(6 * k), max: 12 + Math.floor(6 * k), c: mix(this.look.lipHi, 0xffffff, 0.3), r: 2 }); }
  }
  private ring(x: number, y: number, from: number, to: number, max: number, c: Col) { this.rings.push({ x, y, from, to, t: 0, max, c }); }
  private hear(k: string, x: number, who?: number, vol = 1, rate = 1) { this.sounds.push({ k, who, x, vol, rate }); }
  /** What they walk on, as a sound: wood, iron, grass, glass, or "head" for the hood of the other. */
  private under(b: Body): string {
    if (b.on >= 100) return "wood"; if (b.on >= 0) return "head";
    const w = this.world, r = Math.floor((b.y + b.h + 1) / T); let ch = ".";
    for (const x of [b.x + b.w / 2, b.x + 1, b.x + b.w - 1]) { ch = w.cell(Math.floor(x / T), r); if (ch !== "." && (w.solidTile(Math.floor(x / T), r, b.id) || w.thinTile(Math.floor(x / T), r, b.id))) break; }
    return "o=ui_".includes(ch) ? "glass" : "><".includes(ch) ? "iron" : "-cj".includes(ch) ? "wood" : GATE[ch] ? "iron" : FLOOR[w.level.zone];
  }
  /** Where a body is seen: being carried back they are somewhere between the fall and the safe place. */
  private place(b: Body, i: number): { x: number; y: number; k: number } {
    const w = this.world, left = i ? w.budDead : w.dead; if (this.out || !left) return { x: b.x, y: b.y, k: 1 };
    const k0 = Math.max(0, CARRY - left - HOLD) / (CARRY - HOLD), k = k0 * k0 * (3 - 2 * k0), x1 = i ? w.startX : b.safeX, y1 = i ? w.startY : b.safeY, y0 = Math.min(b.y, w.rows * T - 12);
    return { x: b.x + (x1 - b.x) * k, y: y0 + (y1 - y0) * k - Math.sin(k * Math.PI) * 26, k: k0 };
  }
  event(e: Ev) {
    const w = this.world, sq = (i: number, v: number) => { this.squash[i].v = v; };
    const say = (s: string) => { this.bubble = { t: 50, s }; };
    const b = e.who ? w.bud : w.man, m = this.mem[e.who ?? 0], dir = Math.abs(b.vx) > 0.6 ? Math.sign(b.vx) : 0;
    let vol = 1, rate = 1, x = e.x;
    switch (e.t) {
      case "jump": sq(e.who!, 0.13); if (m.ground) this.puff(e.x, e.y, 3, dir, 0.8); break;
      case "land": {   // as heavy as the way down was long: a hop is 0.2, a full jump 0.8, more than that shakes the floor
        const far = Math.max(0, b.y - m.top), hit = Math.max(0.15, Math.min(1.4, far / 56)), on = this.under(b); m.low = hit > 1.1 ? 12 : hit > 0.5 ? 6 : 0;
        sq(e.who!, -0.06 - hit * 0.1); vol = 0.3 + hit * 0.7; rate = 1.2 - hit * 0.25;
        if (b.on === 0 || b.on === 1) { sq(b.on, -0.09 - hit * 0.07); this.mem[b.on].low = 5; this.burst(e.x, e.y, 3, b.on ? AMBER : BLUE, 0.6, 0.02, 12); this.hear("head", x, e.who, 0.5 + hit * 0.5); vol = 0; }   // onto the hood: they give way under you
        else { this.puff(e.x, e.y, Math.round(2 + hit * 5), hit > 0.9 ? 0 : dir, 0.6 + hit * 0.5); this.hear(on, x, e.who, 0.7 + hit, rate); if (hit > 1.1) { this.shake = Math.max(this.shake, e.who ? 3 : 6); this.hear("thud", x, e.who, hit - 0.4); } }
        break;
      }
      case "spring": sq(e.who!, 0.2); this.sprung.set(Math.floor(e.y / T) * w.cols + Math.floor(e.x / T), 14); this.burst(e.x, e.y, 8, this.look.lipHi, 1.4); break;
      case "caught": this.shake = Math.max(this.shake, e.who ? 4 : 8); this.ring(e.x, e.y, 3, 15, HOLD + 2, e.who ? BLUE : AMBER); this.burst(e.x, e.y, 10, e.who ? BLUE : AMBER, 1.4, 0, 22); break;
      case "back": sq(e.who!, -0.12); this.puff(e.x, e.y + 7, 4); this.burst(e.x, e.y, 6, e.who ? BLUE : AMBER, 1, 0, 18); break;
      case "poof": {   // they come to you as a streak of light, or you wouldn't see from where
        this.burst(e.x, e.y, 6, AMBER, 1.1, -0.02, 16, 2); const to = w.bud, dx = to.x + 5 - e.x, dy = to.y + 7 - e.y, n = Math.min(26, Math.floor(Math.hypot(dx, dy) / 8));
        for (let i = 1; i <= n; i++) { const k = i / n, l = 5 + Math.round(k * 13); this.parts.push({ x: e.x + dx * k, y: e.y + dy * k - Math.sin(k * 3.14) * 8, vx: 0, vy: -0.05, g: 0, life: l, max: l, c: mix(AMBER, 0xffffff, k * 0.4), r: 2 }); }
        vol = Math.min(1, n / 10); break;
      }
      case "watch": this.quip = { t: 70, s: "watch me!" }; sq(1, 0.12); this.ring(e.x, e.y + 7, 24, 9, 12, AMBER); say("!"); break;   // a ring that closes on you: eyes here
      case "learned": this.quip.t = 0; this.glad = 40; sq(1, 0.09); say("OK"); break;
      case "here": this.quip = { t: 60, s: "come here!" }; this.glad = 24; break;
      case "shrug": case "no": say("?"); break;
      case "go": this.quip = { t: 50, s: "your turn!" }; this.bubble.t = 0; sq(1, -0.12); this.ring(e.x, e.y + 7, 6, 22, 14, AMBER); this.puff(e.x, w.bud.y + 14, 4); break;   // and one that opens: off they go
      case "stop": sq(1, -0.12); this.mem[1].brake = 6; this.ring(e.x, e.y + 7, 14, 8, 8, 0xfff0d8); break;
      case "mirror": this.bubble.t = 0; this.burst(e.x, e.y + 7, 18, 0xe8e0ff, 1.8, 0, 26); this.ring(e.x, e.y + 7, 6, 22, 14, 0xe8e0ff); break;
      case "finish": this.glad = 20; break;
      case "pat": this.glad = 110; sq(1, -0.14); for (let i = 0; i < 3; i++) this.parts.push({ x: e.x - 5 + i * 5, y: e.y - 4 - (i % 2) * 3, vx: (i - 1) * 0.12, vy: -0.45 - i * 0.05, g: 0, life: 52, max: 52, c: 0xff8a90, r: 9 }); break;
      case "wind": this.puff(e.x, e.y, 4); break;
      case "crack": for (let i = 0; i < 4; i++) this.parts.push({ x: e.x - 6 + i * 4, y: e.y + 16, vx: 0, vy: 0.1 + Math.random() * 0.3, g: 0.05, life: 16, max: 16, c: this.look.wood, r: 1 }); break;
      case "crumble": for (let i = 0; i < 12; i++) { const l = 26 + Math.floor(Math.random() * 14); this.parts.push({ x: e.x - 7 + (i % 4) * 4.5, y: e.y - 3 + Math.floor(i / 4) * 5, vx: (Math.random() - 0.5) * 0.7, vy: Math.random() * 0.5 - (i < 4 ? 0.4 : 0), g: 0.14, life: l, max: l, c: mix(this.look.wood, INK, Math.floor(i / 4) * 0.18), r: i % 3 ? 2 : 3 }); } break;   // the planks fall where they lay
      case "memory": this.burst(e.x, e.y, 24, 0xfff4c0, 2, 0, 44); this.ring(e.x, e.y, 4, 34, 22, 0xfff4c0); this.flash = 8; this.prize = { t: 60, who: e.who ?? 0 }; if (e.who) this.glad = 60; break;
      case "press": case "release": {   // the world says only which colour; look for the button, so it is heard where it is
        const bs = w.buttons.filter(q => q.c === e.s), at = bs.find(q => w.pressed(q)) ?? bs.reduce((a, q) => { const d = (z: { x: number; y: number }) => Math.min(...[w.man, w.bud].map(o => Math.hypot(o.x - z.x * T, o.y - z.y * T))); return !a || d(q) < d(a) ? q : a; }, bs[0]);
        if (!at) break; x = at.x * T + 8; const y = at.y * T + 13;
        if (e.t === "press") for (let i = 0; i < 6; i++) this.parts.push({ x: x - 7 + i * 3, y, vx: (i - 2.5) * 0.25, vy: -0.9 - Math.random() * 0.5, g: 0.09, life: 18, max: 18, c: mix(SIG[at.c], 0xffffff, 0.35), r: 2 });
        break;
      }
      case "lamp": this.burst(e.x, e.y - 14, 26, 0xffe8a0, 1.8, -0.01, 40); this.ring(e.x, e.y - 14, 4, 40, 26, 0xffe8a0); this.glad = 60; break;
      case "reveal": this.burst(e.x, e.y, 5, 0xfff0d0, 0.8, -0.01, 24); break;
      case "exit": this.burst(e.x, e.y, 16, 0xfff4d0, 1.6, 0, 30); break;
    }
    if (vol) this.hear(e.t, x, e.who, vol, rate);
  }

  /** Everything a body does that the world doesn't announce: steps, turning, stopping, bumping into things, and what trails behind. */
  private follow(b: Body, i: number) {
    const w = this.world, m = this.mem[i], at = this.place(b, i), carried = at.k < 1 || (i ? w.budDead : w.dead) > 0, x = b.x + 5, feet = b.y + b.h;
    let dx = at.x - m.x, dy = at.y - m.y; if (Math.abs(dx) > 12 || Math.abs(dy) > 12 || carried !== m.carried) { dx = dy = 0; m.flowV *= 0.5; }   // called over: not a movement
    const quiet = i ? 0.45 : 1;
    if (!carried) {
      const run = Math.abs(b.vx);
      if (b.ground && run > 0.2) {
        if (Math.abs(m.vx) < 0.1 && m.ground) { m.walk = 3 * 5; m.foot = 0; }   // the first step comes quickly
        if (m.ground && Math.abs(m.vx) < 0.4 && run >= 0.4) this.puff(x, feet, 2, Math.sign(b.vx), 0.8);
        m.walk += Math.abs(b.vx); const foot = Math.floor(m.walk / 20);
        if (foot !== m.foot) { m.foot = foot; if (run > 0.9) this.hear(this.under(b), x, i, (foot % 2 ? 0.42 : 0.5) * quiet, foot % 2 ? 1.08 : 0.96); }
      }
      if (b.ground && m.ground && b.face !== m.face && m.vx * b.face < -0.7) { m.turn = 5; this.puff(x, feet, 3, -b.face, 1); this.hear("skid", x, i, 0.8 * quiet); }
      if (m.turn) m.turn--;
      m.brake = b.ground && m.brake > 0 ? m.brake - 1 : 0; if (b.ground && m.ground && !m.turn && run < Math.abs(m.vx) - 0.2 && run > 0.05) m.brake = 3;
      // into a wall, or against a ceiling
      const push = this.pushing(b); if (push && Math.abs(m.vx) > 1.2) { this.squash[i].v = 0.07; this.parts.push(...[2, 6, 10].map(q => ({ x: x + b.face * 5, y: b.y + q, vx: -b.face * 0.4, vy: (q - 6) * 0.05, g: 0.03, life: 10, max: 10, c: mix(this.look.lipHi, 0xffffff, 0.3), r: 1 }))); this.hear("bump", x, i, 0.6 * quiet, 1.2); }
      if (!b.ground && m.vy < -1 && b.vy >= 0 && b.vy < 0.5) { this.squash[i].v = -0.1; this.parts.push(...[-4, 0, 4].map(q => ({ x: x + q, y: b.y - 1, vx: q * 0.06, vy: 0.2, g: 0.06, life: 18, max: 18, c: this.look.lipHi, r: 1 }))); this.hear("bump", x, i, quiet); }
      if (m.low) m.low--;
      m.top = b.ground || b.air || b.vy < 0 ? b.y : Math.min(m.top, b.y);
    } else { m.top = b.safeY; m.low = m.turn = m.brake = 0; }
    // scarf and hood: on a soft spring, so they swing on after a stop. The wind blows them up
    m.flowV = (m.flowV + (Math.max(-3, Math.min(3, dx * 1.72)) - m.flow) * 0.09) * 0.8; m.flow += m.flowV;
    m.riseV = (m.riseV + ((b.air ? 2.6 : Math.max(-1, Math.min(3, dy * 0.7))) - m.rise) * 0.14) * 0.72; m.rise += m.riseV;
    m.x = at.x; m.y = at.y; m.vx = b.vx; m.vy = b.vy; m.ground = b.ground; m.face = b.face; m.carried = carried;
  }
  /** Walking on the spot against something. */
  private pushing(b: Body): boolean { return b.ground && Math.abs(b.vx) < 0.3 && (b.prev & (b.face > 0 ? RIGHT : LEFT)) !== 0 && this.world.hits(b, b.x + b.face, b.y); }

  tick() {
    const w = this.world; this.t++; this.sounds = []; { const d = this.aim() - this.cam; this.cam += Math.abs(d) < 0.5 ? 0 : Math.sign(d) * Math.min(4.5, Math.abs(d) * 0.07); }
    const news = w !== this.seen || w.frame !== this.seenAt || !w.frame; this.seen = w; this.seenAt = w.frame;   // the world stands still behind a photo or a door: what happened there happened once
    if (news) { for (const e of w.ev) this.event(e); if (!this.out) { this.follow(w.man, 0); this.follow(w.bud, 1); } }
    for (const s of this.squash) { s.k += s.v; s.v = s.v * 0.62 - s.k * 0.28; }
    this.still = Math.abs(w.man.vx) < 0.1 && w.man.ground && w.mode !== "watch" && w.mode !== "go" && !w.man.wave ? this.still + 1 : 0;
    if (this.shake) this.shake--; if (this.flash) this.flash--; if (this.bubble.t) this.bubble.t--; if (this.quip.t) this.quip.t--; if (this.glad) this.glad--; if (this.prize.t) this.prize.t--;
    this.parts = this.parts.filter(p => { p.x += p.vx; p.y += p.vy; p.vy += p.g; p.vx *= 0.96; return --p.life > 0; });
    this.rings = this.rings.filter(r => ++r.t < r.max); for (const [k, v] of this.sprung) if (v > 1) this.sprung.set(k, v - 1); else this.sprung.delete(k);
    for (const c of ["a", "b", "d"]) {   // open quickly and settle; fall shut like something heavy, faster and faster
      if (w.on(c)) { this.gate[c] += (1 - this.gate[c]) * 0.3; this.slam[c] = 0; }
      else if (this.gate[c] > 0) { this.slam[c] += 0.035; this.gate[c] -= this.slam[c]; if (this.gate[c] <= 0) { this.gate[c] = 0; if (this.gateLands(c)) this.shake = Math.max(this.shake, 4); } }
    }
    if (w.mode === "go" && this.t % 5 === 0) this.ghosts.push({ p: this.pose(w.bud, 1), x: w.bud.x, y: w.bud.y, f: w.bud.face < 0, t: 24 });
    this.ghosts = this.ghosts.filter(g => --g.t > 0);
    // the path he would take now, worked out again only when something could have changed it
    if (w.mode === "wait" && !w.budDead && w.bud.ground) { if (this.pathT-- <= 0) { this.path = w.preview(); this.pathT = w.plats.length ? 6 : 12;
      if (w.plats.some(p => !p.sig)) {   // where platforms swing, they can tell when a go would end on a button. it has to hold a moment longer than they say it: nobody presses at once
        const hits = (v: World, path: { x: number; y: number }[]) => { const e = path[path.length - 1], c = e && v.cell(Math.floor(e.x / T), Math.floor(e.y / T)); return !!c && "abd".includes(c) && !v.on(c); };
        const later = w.clone(); if (hits(w, this.path)) for (let i = 0; i < 16; i++) later.step(0);
        if (hits(w, this.path) && hits(later, later.preview())) this.bubble = { t: 8, s: "now!" }; else if (this.bubble.s === "now!") this.bubble.t = 0;
      } } }
    else { this.path = []; this.pathT = 4; }
    // motes in the air
    if (this.t % 9 === 0) {
      const k = this.look.kind, up = k === "ember" || k === "dust" ? -1 : 1;
      this.parts.push({ x: this.cam + Math.random() * VW, y: k === "leaf" ? -4 : Math.random() * VH, vx: k === "leaf" ? -0.5 : (Math.random() - 0.5) * 0.2, vy: 0.12 * up * (k === "leaf" ? 3 : 1), g: 0, life: k === "leaf" ? 400 : 150, max: k === "leaf" ? 400 : 150, c: k === "leaf" && Math.random() < 0.5 ? 0xf4b8c0 : this.look.mote, r: 0 });
    }
  }

  /** Dust under every gate of this colour that has just come down. */
  private gateLands(s: string): boolean {
    const w = this.world; let any = false;
    for (let r = 0; r < w.rows; r++) for (let c = 0; c < w.cols; c++) { const ch = w.grid[r][c]; if (GATE[ch] === s && ch > "9" && w.cell(c, r + 1) !== ch && w.cell(c - 1, r) !== ch && w.cell(c + 1, r) !== ch) { any = true; this.puff(c * T + 8, r * T + T, 4); this.hear("shut", c * T + 8, undefined, 0.8); } }
    return any;
  }

  pose(b: Body, i: number): Pose {
    const w = this.world, t = this.t, m = this.mem[i];
    const watching = i === 1 && w.mode === "watch";
    let look = 0;
    if (watching || (i === 1 && w.mode === "wait")) { const d = (w.man.x - b.x) * b.face; look = d < -8 ? -1 : 0; }
    return {
      who: i as 0 | 1,
      ...this.trailing(i, b.face), sq: Math.max(-4, Math.min(3, Math.round(this.squash[i].k * 22))),
      move: watching || (b.ground && !b.wave && Math.abs(b.vx) < 0.1 && this.still > (i ? 420 : 660)) ? "sit" : !b.ground ? (b.vy < -1.2 ? "up" : b.vy < 1.2 ? "top" : "down") : m.turn ? "turn" : m.brake ? "brake" : Math.abs(b.vx) > 0.2 ? "walk" : m.low ? "crouch" : this.pushing(b) ? "push" : "stand",
      step: Math.floor(m.walk / 5) % 8,
      arm: b.wave ? "wave" : "none",
      wig: Math.floor(t / 7) % 2, blink: (t + i * 70) % 190 < 6 && !watching, look, breath: Math.floor((t + i * 20) / 34) % 2,
      glad: i === 1 ? this.glad > 0 : b.wave > 0, mem: i === 1 ? w.level.zone / 5 : 0,
    };
  }
  private squashOf(i: number) { return Math.max(0, -Math.max(-4, Math.min(3, Math.round(this.squash[i].k * 22)))); }
  /** Scarf and hood, rounded to whole steps so that every picture of them can be kept. */
  private trailing(i: number, face: number) {
    const m = this.mem[i], flow = Math.max(-2, Math.min(3, Math.round(m.flow * face))), rise = Math.max(-1, Math.min(3, Math.round(m.rise)));
    return { flow, rise, flap: Math.abs(flow) + Math.abs(rise) > 1 ? Math.floor(this.t / 4) % 4 : 0 };
  }
  /** Where to stand to be in the doorway nearest to x. */
  private doorX(x: number, y = -1): number { let best = x, d = 99; this.world.grid.forEach((row, r) => { if (y < 0 || Math.floor((y + 7) / T) === r) row.forEach((ch, c) => { if (ch === "E" && Math.abs(c * T + 3 - x) < d) { d = Math.abs(c * T + 3 - x); best = c * T + 3; } }); }); return best; }
  person(b: Body, i: number) {
    const w = this.world, fb = this.fb;
    if (!this.out && (i === 0 ? w.dead : w.budDead)) {   // caught: a moment where it happened, then carried home in the other twin's light
      const at = this.place(b, i), c = i ? BLUE : AMBER, cx = Math.round(at.x) + 5, cy = Math.round(at.y) + 6 - OY, R = 14 * Math.min(1, (CARRY - (i ? w.budDead : w.dead)) / HOLD);
      fb.disc(cx, cy, R, c, 0.22); fb.disc(cx, cy, R * 0.8, c, 0.16); for (let q = 0; q < 28; q++) fb.blend(Math.round(cx + Math.cos(q / 28 * 6.283) * R), Math.round(cy + Math.sin(q / 28 * 6.283) * R), mix(c, 0xffffff, 0.4), 0.8);
      fb.blit(hero({ ...this.pose(b, i), sq: 0, move: "top", blink: at.k > 0, arm: "none" }), Math.round(at.x) - HX, Math.round(at.y) - HY - OY, { flip: b.face < 0 }); return;
    }
    if (w.mode === "duo" && w.failed >= 0 && this.lost > 1) return;   // gone in a puff: both of them, together
    if (this.out && w.mode === "duo") {   // each into the door they stand at
      const o = this.out, inn = Math.min(1, Math.max(0, o - 0.45) * 2.2), hop = o < 0.45 ? Math.abs(Math.sin(o / 0.45 * Math.PI * 2)) * 5 : 0, dx = this.doorX(b.x, b.y) - b.x;
      fb.blit(hero({ ...this.pose(b, i), move: hop > 1 ? "top" : inn ? "walk" : "stand", step: Math.floor(this.t / 4) % 8, sq: 0, glad: true }), Math.round(b.x + dx * Math.min(1, o / 0.4)) - HX, Math.round(b.y - hop) - HY - OY, { flip: b.face < 0, a: 1 - inn }); return;
    }
    if (this.out) {   // leaving together: orange comes to the door, then both go in, side by side
      const o = this.out, far = Math.hypot(w.man.x - w.bud.x, w.man.y - w.bud.y) >= 28, come = far ? Math.min(1, o / 0.6) : Math.min(1, o / 0.35), k = come * come * (3 - 2 * come), fade = Math.max(0, 1 - Math.max(0, o - 0.8) * 5);
      const side = w.bud.x < w.man.x ? -9 : 9, inn = Math.min(1, Math.max(0, o - 0.68) * 5), door = this.doorX(w.man.x), px = (i ? w.bud.x + (w.man.x + side - w.bud.x) * k : w.man.x) * (1 - inn) + (door + (i ? side * 0.4 : 0)) * inn, py = i ? w.bud.y + (w.man.y - w.bud.y) * k - (far ? Math.sin(k * Math.PI) * 30 : 0) : w.man.y;
      if (i && far && come < 1) { fb.disc(Math.round(px) + 5, Math.round(py) + 6 - OY, 13, AMBER, 0.2); this.parts.push({ x: px + 5, y: py + 8, vx: 0, vy: 0.1, g: 0, life: 16, max: 16, c: AMBER, r: 2 }); }
      const move = i && come < 1 ? (far ? "up" as const : "walk" as const) : o > 0.68 ? "walk" as const : "stand" as const;
      fb.blit(hero({ ...this.pose(b, i), move, step: Math.floor(this.t / 4) % 8, sq: 0, arm: "none", glad: true, flow: move === "stand" ? 0 : 2, rise: move === "up" ? 1 : 0, flap: Math.floor(this.t / 4) % 4 }), Math.round(px) - HX, Math.round(py) - HY - OY - (o > 0.68 ? Math.round((o - 0.68) * 14) : 0), { flip: inn && Math.abs(door - w.man.x) > 2 ? door < w.man.x : i ? w.man.x < w.bud.x : w.bud.x < w.man.x && o < 0.68, a: fade }); return;
    }
    if (i === this.prize.who && this.prize.t) {   // the photo, held up for a moment
      const k = 60 - this.prize.t, up = Math.min(1, k / 8), X = Math.round(b.x) + 5, Y = Math.round(b.y) - 4 - Math.round((1 - (1 - up) ** 2) * 13) - OY - (i ? 8 : 0), a = Math.min(1, this.prize.t / 10);
      fb.rect(X - 7, Y - 6, 14, 12, INK, a); fb.rect(X - 6, Y - 5, 12, 10, 0xfff4d8, a); fb.rect(X - 5, Y - 4, 10, 7, 0x8ab0c8, a); fb.rect(X - 3, Y - 1, 2, 4, BLUE, a); fb.rect(X + 1, Y - 1, 2, 4, AMBER, a);
    }
    const m = w.man, near = i && Math.abs(m.y - b.y) < 8 ? Math.max(0, 1 - Math.abs(m.x - b.x) / 9) : 0;   // standing exactly behind you: lean out so you can see them
    const x = Math.round(b.x - near * 6 * m.face) - HX, under = b.on === 1 - i && b.ground ? 1 - i : -1, give = under < 0 ? 0 : this.squashOf(under) + (this.mem[under].low && Math.abs((under ? w.bud : m).vx) < 0.2 ? 2 : 0), y = Math.round(b.y) - HY - OY + give;   // standing on the other: they give way, and you go down with them
    // where you will land
    if (!b.ground) {
      for (let r = Math.floor((b.y + b.h) / T); r < w.rows; r++) {
        const c = Math.floor((b.x + 5) / T);
        if (w.solidTile(c, r, i) || w.thinTile(c, r, i)) { const y = r * T - OY; for (let q = -4; q <= 4; q++) if ((q + 40) % 2 === 0) fb.blend(Math.round(b.x) + 5 + q, y, 0xffffff, 0.45); break; }
      }
    }
    fb.blit(hero(this.pose(b, i)), x, y, { flip: b.face < 0 });
  }

  // ---------------------------------------------------------------- one picture
  draw(): Fb {
    const w = this.world, fb = this.fb, L = this.look, t = this.t;
    const W = this.W, cam = Math.round(this.cam), far = this.far;
    if (!far) for (let y = 0; y < VH; y++) fb.p.set(this.back.p.subarray((y + OY) * W, (y + OY + 1) * W), y * W);
    else { const slow = Math.round(cam * (far.w - VW) / (W - VW)) - cam; for (let y = 0; y < VH; y++) for (let x = cam; x < cam + VW; x++) { const c = this.back.p[(y + OY) * W + x]; fb.p[y * W + x] = c >= 0 ? c : c === -2 ? mix(far.p[(y + OY) * far.w + x + slow], INK, w.level.zone === 3 ? 0.12 : 0.28) : far.p[(y + OY) * far.w + x + slow]; } }
    drawAir(fb, w, t);

    // live tiles
    for (let r = 0; r < w.rows; r++) for (let c = 0; c < w.cols; c++) {
      const ch = w.grid[r][c], x = c * T, y = r * T - OY, i = r * w.cols + c;
      if (ch === "." || ch === "#" || ch === "-" || x < cam - 112 || x > cam + VW + 96) continue;
      if (GATE[ch]) {
        const s = GATE[ch], col = SIG[s], bridge = ch <= "9", open = this.gate[s], vis = bridge ? open : 1 - open;
        if (bridge) {
          fb.frame(x, y, T, T, mix(L.sky[1], col, 0.35)); fb.rect(x, y, T, T, INK, 0.35 * (1 - open));
          for (let q = 1; q < T; q += 5) fb.rect(x + q, y, 3, 2, col, 1 - open);   // a dashed floor in its button's colour, with its dots
          if (w.cell(c - 1, r) !== ch) pips(fb, x + 8, y + 6, s);
          if (vis > 0.05) { const h = Math.round(T * vis); fb.rect(x, y, T, h, mix(col, INK, 0.35)); fb.rect(x, y, T, 2, mix(col, 0xffffff, 0.3)); }
        } else if (w.cell(c - 1, r) === ch) continue;   // drawn with its first tile, below
        else if (w.cell(c + 1, r) === ch) {   // a door lying down is a hatch: two leaves that slide apart
          let n = 1; while (w.cell(c + n, r) === ch) n++;
          const W = n * T, leaf = Math.round(W / 2 * vis);
          for (const q of [x, x + W - leaf]) if (leaf > 1) { fb.rect(q, y, leaf, 8, INK); fb.rect(q, y, leaf, 6, mix(col, INK, 0.12)); fb.rect(q, y, leaf, 2, mix(col, 0xffffff, 0.35)); for (let k = 6; k < leaf - 2; k += 8) fb.rect(q + k, y + 3, 2, 2, INK); }
          if (vis > 0.95) fb.rect(x + W / 2 - 1, y, 2, 8, INK); if (vis > 0.5) pips(fb, x + W / 2, y + 10, s);
        } else {
          const above = w.cell(c, r - 1) === ch;
          fb.rect(x + 2, y, 1, T, mix(L.sky[0], col, 0.25)); fb.rect(x + 13, y, 1, T, mix(L.sky[0], col, 0.25));
          if (vis > 0.06) {
            let n = 0; while (w.cell(c, r - n - 1) === ch) n++;
            let m = n; while (w.cell(c, r - n + m + 1) === ch) m++;
            const full = (m + 1) * T, y0 = y - n * T, bot = y0 + full * vis;     // the whole gate slides up
            const h = Math.max(0, Math.min(T, Math.round(bot - y)));
            if (h) { fb.rect(x + 3, y, 10, h, mix(col, INK, 0.45)); fb.rect(x + 4, y, 2, h, mix(col, INK, 0.1)); fb.rect(x + 10, y, 2, h, mix(col, INK, 0.25)); if (h > 8) fb.rect(x + 3, y + 7, 10, 2, mix(col, 0xffffff, 0.2)); if (h < T || m === n) fb.rect(x + 3, y + h - 2, 10, 2, mix(col, 0xffffff, 0.35)); }
          }
          if (!above) { fb.rect(x + 1, y, 14, 4, mix(col, INK, 0.3)); pips(fb, x + 8, y + 1, s); }
        }
      } else if (ch === "a" || ch === "b" || ch === "d") {
        const on = w.pressed({ x: c, y: r }), col = SIG[ch], h = on ? 2 : 5;
        if (w.cell(c - 1, r) === ch) continue; let n = 1, down = on; while (w.cell(c + n, r) === ch) { down ||= w.pressed({ x: c + n, y: r }); n++; }   // buttons side by side are one wide button
        const ww = n * T - 6, hh = down ? 2 : h; fb.rect(x + 1, y + T - 2, ww + 4, 2, INK); fb.rect(x + 3, y + T - hh, ww, hh - 1, down ? mix(col, 0xffffff, 0.35) : col); fb.rect(x + 3, y + T - hh, ww, 1, mix(col, 0xffffff, 0.5)); if (!down) pips(fb, x + 3 + ww / 2, y + T - 4, ch);
      } else if (ch === "o" || ch === "=" || ch === "u") {
        const col = ch === "u" ? BLUE : AMBER, h = ch === "=" ? 5 : T;
        const near = ch === "u" ? w.man : w.bud, d = Math.hypot(near.x + 5 - x - 8, near.y + 7 - (y + OY) - 8), g = Math.max(0, 1 - d / 60);
        const sh = 0.24 + 0.05 * Math.sin(t / 30 + c + r) + g * 0.25;
        if (w.mode === "duo") {   // here the colour is the rule: strong enough on any wall, and a pattern of its own for who can't tell the colours apart
          fb.rect(x, y, T, h, INK, 0.35); fb.rect(x, y, T, h, col, 0.42 + g * 0.2); const lit = mix(col, 0xffffff, 0.45), up = w.cell(c, r - 1) !== ch, dn = w.cell(c, r + 1) !== ch, le = w.cell(c - 1, r) !== ch, ri = w.cell(c + 1, r) !== ch;
          for (let q = 0; q < h; q++) for (let p = 0; p < T; p++) if (ch === "u" ? (p % 8 === 3 || p % 8 === 4) && (q % 8 === 3 || q % 8 === 4) : (p + q) % 8 < 2) fb.blend(x + p, y + q, lit, 0.5);   // blue: dots; amber: stripes
          if (up) fb.rect(x, y, T, 2, lit); if (dn) fb.rect(x, y + h - 1, T, 1, col); if (le) fb.rect(x, y, 1, h, lit, 0.9); if (ri) fb.rect(x + T - 1, y, 1, h, lit, 0.9); continue;
        }
        fb.rect(x, y, T, h, col, sh);
        if (w.cell(c, r - 1) !== ch) { fb.rect(x, y, T, 1, mix(col, 0xffffff, 0.35), 0.85); fb.rect(x, y + 1, T, 1, col, 0.4); }
        if (ch !== "=" && w.cell(c - 1, r) !== ch) fb.rect(x, y, 1, T, col, 0.6);
        if (ch !== "=" && w.cell(c + 1, r) !== ch) fb.rect(x + 15, y, 1, T, col, 0.6);
        if (ch === "=") {   // a thin pane, not a plank: bright rim, clear middle, light falling through it
          fb.rect(x, y, T, 5, 0xff9020, 0.55); fb.rect(x, y, T, 1, 0xffe08a); fb.rect(x, y + 4, T, 1, 0xff8a1c); if (w.cell(c - 1, r) !== ch) fb.rect(x, y, 1, 5, mix(AMBER, 0xffffff, 0.4)); if (w.cell(c + 1, r) !== ch) fb.rect(x + 15, y, 1, 5, mix(AMBER, 0xffffff, 0.4));
          for (let q = 0; q < 14; q++) fb.rect(x, y + 5 + q, T, 1, 0xff9020, 0.34 * (1 - q / 14)); const s = Math.floor(t / 3 + c * 16) % 96; if (s < 16) fb.rect(x + s, y + 1, 1, 3, 0xffffff, 0.8);
        }
        if ((c + r) % 3 === 0) for (let q = 0; q < (ch === "=" ? 3 : 6); q++) fb.blend(x + 9 - q, y + 2 + q, 0xffffff, 0.35);
      } else if (ch === "c") {
        const k = w.crumble.get(i) ?? 0, dark = mix(L.wood, INK, 0.45);
        if (k < 0) { for (let q = 1; q < T; q += 5) { fb.rect(x + q, y, 2, 1, dark); fb.rect(x + q, y + 15, 2, 1, dark); } if (k > -20 && t % 4 < 2) fb.frame(x, y, T, T, L.wood); continue; }
        const j = k > 20 ? (t % 6 < 2 ? 1 : 0) : k > 0 ? Math.round(Math.sin(t * 1.7 + c)) + (k < 8 ? 1 : 0) : 0; fb.rect(x, y + j, T, T, INK);   // it trembles, then shakes, then sags
        for (let q = 0; q < 3; q++) { fb.rect(x, y + j + q * 5, T, 4, mix(L.wood, INK, 0.12 + q * 0.14)); fb.rect(x, y + j + q * 5, T, 1, mix(L.wood, 0xffffff, 0.25 - q * 0.1)); }
        for (const [a, b] of [[4, 1], [5, 2], [5, 3], [6, 6], [5, 7], [4, 8], [11, 6], [12, 7], [12, 11], [11, 12], [7, 12]]) fb.set(x + (c % 2 ? a : 15 - a), y + b + j, INK);   // cracked through
        if (k > 0) { fb.rect(x + 7, y + j, 2, T, INK); }
      } else if (ch === "j" && w.seen.has(i)) {
        const k = w.crumble.get(i) ?? 0; if (k <= 0) { for (let q = 0; q < 14; q += 3) fb.set(x + 1 + q, y, mix(L.wood, INK, 0.3)); continue; }   // gone: dots where they stood
        const j = k < 50 ? Math.round(Math.sin(t * 1.7 + c) * 1) : 0; if (k < 24 && t % 4 < 2) continue;
        fb.rect(x + 1, y + j, 14, 5, mix(L.wood, INK, 0.2)); fb.rect(x + 1, y + j, 14, 1, mix(L.wood, 0xffffff, 0.3)); fb.set(x + 5, y + 2 + j, INK); fb.set(x + 6, y + 3 + j, INK); fb.set(x + 11, y + 2 + j, INK);
      } else if (ch === "w" || ch === "x" || ch === "y") {
        const on = w.blows(ch), low = w.cell(c, r + 1) !== ch, col = ch === "w" ? 0xe8f4ff : mix(SIG[ch === "x" ? "a" : "b"], 0xffffff, 0.45);
        if (on) {   // rising streaks in one long loop per column
          fb.rect(x, y, T, T, col, 0.2); if (w.cell(c - 1, r) !== ch) fb.rect(x, y, 1, T, col, 0.45); if (w.cell(c + 1, r) !== ch) fb.rect(x + 15, y, 1, T, col, 0.45);
          for (let q = 0; q < 4; q++) { const v = 1.4 + ((c * 7 + q * 5) % 4) * 0.4, sx = x + 2 + q * 4; for (let py = 0; py < T; py++) { const k = ((r * T + py + t * v + hash(c, q) * 48) % 48 + 48) % 48; if (k < 14) fb.blend(sx, y + py, 0xffffff, 0.95 - k * 0.06); } }
        }
        else { fb.rect(x, y, T, T, col, 0.07); if (w.cell(c - 1, r) !== ch) fb.rect(x, y, 1, T, col, 0.5); if (w.cell(c + 1, r) !== ch) fb.rect(x + 15, y, 1, T, col, 0.5); }   // where it would blow, in the colour of its button
        if (low && w.cell(c, r + 1) === "#") { fb.rect(x + 1, y + 13, 14, 3, INK); for (let q = 0; q < 4; q++) fb.rect(x + 2 + q * 3 + (q > 1 ? 1 : 0), y + 14, 2, 1, on ? col : mix(col, INK, 0.2)); if (ch !== "w") pips(fb, x + 8, y + 10, ch === "x" ? "a" : "b"); }
      } else if (ch === "S") {
        const s = this.sprung.get(i) ?? 0, top = 8 - (s ? Math.round(Math.sin((14 - s) * 0.9) * s * 0.45 + 1) : 0);   // it shoots up and shivers
        fb.rect(x + 2, y + 13, 12, 3, mix(L.wood, INK, 0.5)); for (let q = top + 2; q < 13; q++) fb.rect(x + 4, y + q, 8, 1, q % 2 ? 0x807890 : 0xd0c8e0); fb.rect(x + 2, y + top, 12, 2, 0xf07068);
      } else if (ch === "^") {
        for (let q = 0; q < 4; q++) for (let h = 0; h < 8; h++) { const ww = Math.ceil(h / 4) ; fb.rect(x + q * 4 + 2 - ww, y + 8 + h, ww * 2, 1, h < 3 ? 0xffffff : mix(0xc8c4d8, INK, h / 14)); }
      } else if (ch === "i") {
        if (w.seen.has(i)) { for (let q = 0; q < 10; q++) fb.rect(x, y + 2 + q, T, 1, 0xfff0d0, 0.3 * (1 - q / 10)); fb.rect(x, y, T, 2, 0xfff0d0, 0.9); }
      } else if (ch === "m") {
        const cx = x + 7.5, lit = w.mode !== "go" && !w.budDead && Math.abs(w.bud.x + 5 - x - 8) < 40 && Math.abs(w.bud.y - r * T) < 24 && w.atMirror(w.bud);   // lit: from here they go the other way round
        for (let q = 0; q < 3; q++) fb.rect(x + 8 - 24, y + 15 - q, 48, 1, 0xc8c0ff, (lit ? 0.75 : 0.45) - q * 0.12); for (const q of [-24, 23]) fb.rect(x + 8 + q, y + 11, 1, 5, 0xe8e4ff, lit ? 0.9 : 0.6);   // the light on the floor is as wide as the place that works
        if (lit) for (let q = 5; q > 0; q--) fb.disc(x + 8, y - 2, 12 + q * 3, 0xc8c0ff, 0.06 + 0.02 * Math.sin(t / 14));
        for (let q = -20; q < 16; q++) { const hw = Math.round(8 * Math.sqrt(Math.max(0, 1 - ((q + 2) / 18) ** 2))); if (hw < 1) continue; fb.rect(Math.round(cx - hw), y + q, hw * 2, 1, lit ? 0xfff0b0 : 0xd8b860); if (hw > 2) fb.rect(Math.round(cx - hw + 2), y + q, hw * 2 - 4, 1, mix(0x8f9ee0, 0xd8e4ff, Math.max(0, Math.sin((q + t / 6) / 7)) * 0.6)); }
        const im = Math.abs(w.bud.x + 5 - cx) < 40 && Math.abs(w.bud.y - r * T) < 24 && !w.budDead;
        if (im && Math.abs(w.bud.x + 5 - cx) < 9) fb.blit(hero(this.pose(w.bud, 1)), Math.round(w.bud.x) - HX, y - HY + 1, { flip: w.bud.face > 0, a: 0.35 });
      } else if (ch === ">" || ch === "<") {   // a belt: plates that travel, and arrows on them
        const d = ch === ">" ? 1 : -1, go = Math.floor(t * 0.75) * d; fb.rect(x, y, T, T, mix(L.wall, INK, 0.35)); fb.rect(x, y, T, 7, INK); fb.rect(x, y + 1, T, 5, 0x5a5468); fb.rect(x, y, T, 1, 0xa8a0b8);
        for (let q = 0; q < T; q++) { const k = (((x + q - go) % 16) + 16) % 16; if (k === 0) fb.rect(x + q, y + 1, 1, 5, 0x343044); const m = d > 0 ? k : 15 - k; for (let h = 0; h < 5; h++) if (m === 9 - Math.abs(h - 2) || m === 8 - Math.abs(h - 2)) fb.set(x + q, y + 1 + h, 0xf0c050); }
        const a = t * 0.1 * d; fb.disc(x + 8, y + 11, 4, 0x787088); fb.disc(x + 8, y + 11, 2, 0x343044); fb.line(x + 8, y + 11, Math.round(x + 8 + Math.cos(a) * 4), Math.round(y + 11 + Math.sin(a) * 4), 0xd0c8e0);
      } else if (ch === "_") {   // ice: pale, with a shine that moves as you do
        fb.rect(x, y, T, T, mix(L.wall, 0x9fd8f0, 0.45)); for (let q = 0; q < 6; q++) fb.rect(x, y + q, T, 1, mix(0xf4fcff, 0x8fd0ec, q / 6)); fb.rect(x, y + 6, T, 1, 0x5a98c0);
        for (let q = 0; q < T; q++) { const h = hash(x + q, r, 11); if (h < 0.35) fb.rect(x + q, y + 7, 1, h < 0.1 ? 5 : h < 0.2 ? 3 : 1, 0xd8f4ff); } const s = Math.floor(x * 0.7 - cam * 0.5 + 900) % 23; if (s < 14) { fb.set(x + s, y + 1, 0xffffff); fb.set(x + s - 1, y + 2, 0xffffff); fb.set(x + s - 2, y + 3, 0xffffff); }
      } else if (ch === "l") drawLamp(fb, x, y, t, !!(w.lit & 1 << w.lamps.findIndex(q => q.x === c && q.y === r)));
      else if (ch === "E") drawExit(fb, x, y, t, L);
      else if (ch === "*" && !w.got) {
        const by = y + 5 + Math.round(Math.sin(t / 18) * 2);
        fb.rect(x + 4, by - 1, 8, 9, 0xfff4d8); fb.rect(x + 5, by + 1, 6, 4, 0x8ab0c8); fb.rect(x + 5, by + 3, 3, 2, 0xe0a060); fb.frame(x + 3, by - 2, 10, 11, 0xc8a878);
      }
    }
    w.plats.forEach((p, n) => { if (p.pan === undefined || p.pan < n) return;   // the scales: one rope over two wheels
      const o = w.plats[p.pan], top = Math.max(1, Math.min(p.y, o.y) - Math.max(p.dy, 1) - 4) * T - OY, xs = [p, o].map(q => Math.round((q.x + q.w / 2) * T)), c = 0xe0c890;
      fb.rect(Math.min(...xs), top - 5, Math.abs(xs[1] - xs[0]), 1, c); [p, o].forEach((q, i) => { const x = xs[i], y = Math.round(q.py) - OY, a = q.off / 5 * (i ? 1 : -1); fb.disc(x, top, 6, INK); fb.disc(x, top, 5, 0xb08850); fb.disc(x, top, 2, INK); fb.line(x, top, Math.round(x + Math.cos(a) * 5), Math.round(top + Math.sin(a) * 5), 0xf4e0b0);
        fb.rect(x, top + 6, 1, Math.max(0, y - top - 18), c); const h = q.w * 8 - 2; for (const s of [-1, 1]) fb.line(x, y - 12, x + s * h, y, c); }); });
    for (const p of w.plats) {   // the rail it runs on: a lift looks like a lift before it moves
      if (p.pan !== undefined) continue; const x = (p.x + p.w / 2) * T, y = p.y * T + 3 - OY, n = Math.hypot(p.dx, p.dy) * 4; for (let q = 0; q <= n; q++) fb.rect(Math.round(x + p.dx * T * q / n) - 1, Math.round(y + p.dy * T * q / n), 2, 2, p.sig ? mix(SIG[p.sig], 0xffffff, 0.35) : 0x807890, q % 2 ? (p.sig ? 0.4 : 0.25) : (p.sig ? 0.95 : 0.7));
    }
    for (const p of w.plats) { const x = Math.round(p.px), y = Math.round(p.py) - OY, ww = p.w * T; fb.rect(x, y, ww, 6, INK); fb.rect(x + 1, y + 1, ww - 2, 3, L.wood); fb.rect(x + 1, y, ww - 2, 1, mix(L.wood, 0xffffff, 0.45)); fb.disc(x + ww / 2, y + 7, 2, 0x807890); if (p.sig) fb.rect(x + 2, y + 2, ww - 4, 2, SIG[p.sig]); }

    for (const g of this.ghosts) fb.blit(hero(g.p), Math.round(g.x) - HX, Math.round(g.y) - HY - OY, { flip: g.f, a: g.t / 80, tint: AMBER });

    this.person(w.bud, 1); this.person(w.man, 0);

    for (const p of this.parts) {
      const k = p.life / p.max, x = Math.round(p.x), y = Math.round(p.y) - (p.r ? OY : 0);
      if (p.r === 0) fb.blend(x, y, p.c, 0.5 * Math.min(1, k * 4, (1 - k) * 8));
      else if (p.r === 9) { const a = Math.min(1, k * 2.5); fb.rect(x - 2, y - 1, 2, 2, p.c, a); fb.rect(x + 1, y - 1, 2, 2, p.c, a); fb.rect(x - 2, y, 5, 2, p.c, a); fb.rect(x - 1, y + 2, 3, 1, p.c, a); fb.rect(x, y + 3, 1, 1, p.c, a); }
      else if (p.r === 3) fb.rect(x, y, 4, 2, p.c, Math.min(1, k * 2)); else fb.rect(x, y, p.r > 1 && k > 0.4 ? 2 : 1, p.r > 1 && k > 0.4 ? 2 : 1, p.c, Math.min(1, k * 2));
    }
    this.light(); this.plan();
    for (const r of this.rings) { const k = r.t / r.max, d = r.from + (r.to - r.from) * (1 - (1 - k) ** 2), n = Math.round(d * 3); for (let q = 0; q < n; q++) fb.blend(Math.round(r.x + Math.cos(q / n * 6.283) * d), Math.round(r.y + Math.sin(q / n * 6.283) * d) - OY, r.c, r.to < r.from ? 0.35 + k * 0.5 : 0.85 * (1 - k)); }
    if (!w.got) w.grid.forEach((row, r) => row.forEach((ch, c) => { if (ch !== "*") return;   // a photo shines through the dark: you should always know where it is
      const x = c * T + 8, y = r * T + 8 - OY, b = Math.round(Math.sin(t / 18) * 2); for (let q = 0; q < 12; q++) { const a = q * 0.5236 + t / 90, d = 13 + Math.sin(t / 22 + q * 2) * 2; fb.blend(Math.round(x + Math.cos(a) * d), Math.round(y + b + Math.sin(a) * d), 0xfff0a0, 0.75); }
      fb.disc(x, y + b, 11, 0xfff0a0, 0.13); fb.rect(x - 7, y - 6 + b, 14, 12, INK); fb.rect(x - 6, y - 5 + b, 12, 10, 0xfff4d8); fb.rect(x - 5, y - 4 + b, 10, 7, 0x8ab0c8); fb.rect(x - 5, y + b, 10, 3, 0x7a9a70); fb.rect(x - 3, y - 1 + b, 2, 4, BLUE); fb.rect(x + 1, y - 1 + b, 2, 4, AMBER); }));
    for (const s of w.level.signs ?? []) this.sign(s.x * T, s.y * T - OY, s.text);
    this.overhead();
    if (this.chatty && this.quip.t && !this.out && !w.dead) { const s = sent(this.quip.s), ww = textW(s) + 12, x = Math.round(w.man.x) + 5, y = Math.max(18, Math.round(w.man.y) - 34); speak(fb, s, 0, Math.max(cam + this.edge[0], Math.min(cam + this.edge[1] - ww, x - (ww >> 1))), y, x); }
    if (this.W > VW && !w.budDead && !this.out) { const bx = w.bud.x + 5 - cam; if (bx < -4 || bx > VW + 4) { const l = bx < 0, x = cam + (l ? 5 : VW - 6), y = Math.max(30, Math.min(VH - 14, Math.round(w.bud.y) + 3)); for (let q = 0; q < 6; q++) fb.rect(l ? x + q : x - q, y - q, 1, q * 2 + 1, q === 5 ? INK : AMBER); fb.rect(l ? x + 7 : x - 14, y - 3, 8, 7, INK); fb.rect(l ? x + 8 : x - 13, y - 2, 6, 5, AMBER); fb.rect(l ? x + 9 : x - 12, y, 4, 2, 0xf4dcc4); } }   // out of sight: this way
    snap(fb, palette(w.level.zone, L), cam, VW);
    if (this.flash) fb.rect(cam, 0, VW, VH, 0xfff4d0, this.flash / 40);
    if (W === VW) { this.view.copy(fb); return this.view; }
    for (let y = 0; y < VH; y++) this.view.p.set(fb.p.subarray(y * W + cam, y * W + cam + VW), y * VW);
    return this.view;
  }

  /** What they are about to do: a dotted line, and the twin half there where it ends. Drawn after the light, or dark rooms swallow it. */
  private plan() {
    const fb = this.fb, w = this.world, t = this.t;
    if (this.path.length > 1) {
      const n = this.path.length;
      this.path.forEach((p, i) => { const on = (i * 1 - t / 5) % 6; const hot = ((on % 6) + 6) % 6 < 1.2; if (i && [w.bud, w.man].every(b => Math.hypot(p.x - b.x - 5, p.y - b.y - 7) > 9)) fb.rect(Math.round(p.x) - 1, Math.round(p.y) - (hot ? 1 : 0) - OY, 2, hot ? 3 : 2, hot ? 0xffe0a0 : w.atMirror(w.bud) ? 0xc8c0ff : AMBER, hot ? 1 : 0.75); });
      const e = this.path[n - 1], turned = w.atMirror(w.bud);
      if (Math.hypot(e.x - w.bud.x - 5, e.y - w.bud.y - 7) > 6) {
        const h = hero({ who: 1, move: "stand", step: 0, arm: "none", wig: 0, blink: false, look: 0, breath: 0, glad: false });
        const at = [Math.round(e.x) - 5 - HX, Math.round(e.y) - 7 - HY - OY] as const, edge = turned ? 0xd8d0ff : 0xffe0a0, line = h.outlined(edge); for (let q = 0; q < line.p.length; q++) if (h.p[q] >= 0) line.p[q] = -1;
        fb.blit(line, ...at, { a: 0.8 + 0.2 * Math.sin(t / 12), flip: turned }); fb.blit(h, ...at, { a: 0.35, flip: turned });   // an outline with their own colours faint inside: one flat colour looked like nobody, a solid one like a third twin
      }
    }
  }

  private lm = new Float32Array((VW / 4) * (VH / 4 + 1)); private cast = new Uint8Array(VW * VH);
  private light() {
    const L = this.look, w = this.world, W = this.W, cam = Math.round(this.cam), lw = W / 4, lh = VH / 4, lm = this.lm; if (L.dark <= 0) return;
    lm.fill(1 - L.dark);
    const add = (x: number, y: number, r: number, k: number) => {
      x /= 4; y = (y - OY) / 4; r /= 4;
      for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(lh - 1, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(lw - 1, x + r); i++) {
        const d = Math.hypot(i - x, j - y) / r; if (d < 1) lm[j * lw + i] += k * (1 - d) ** 1.5;
      }
    };
    const P = this.place(w.man, 0), Q = this.place(w.bud, 1); for (const q of [P, Q]) { add(q.x + 5, q.y + 6, 60, 0.2); add(q.x + 5, q.y + 6, 24, 0.5); }   // carried home, their light goes with them
    for (let r = 0; r < w.rows; r++) for (let c = 0; c < w.cols; c++) {
      const ch = w.grid[r][c];
      if (ch === "E") add(c * T + 8, r * T + 4, 90, 0.65 + 0.04 * Math.sin(this.t / 11)); else if (ch === "a" || ch === "b" || ch === "d") add(c * T + 8, r * T + 12, 34, 0.4);
      else if (ch === "*" && !w.got) add(c * T + 8, r * T + 8, 44, 0.5); else if (ch === "m") add(c * T + 8, r * T, 48, 0.4); else if (ch === "S") add(c * T + 8, r * T + 8, 30, 0.3); else if (ch === "l") { const on = w.lit & 1 << w.lamps.findIndex(q => q.x === c && q.y === r); add(c * T + 8, r * T - 8, on ? 110 : 26, on ? 0.7 + 0.04 * Math.sin(this.t / 9) : 0.25); } else if ("ABD".includes(ch)) add(c * T + 8, r * T + 8, 26, 0.12);
    }
    const tr = (L.tint >> 16) / 255, tg = ((L.tint >> 8) & 255) / 255, tb = (L.tint & 255) / 255, p = this.fb.p;
    for (let y = 0; y < VH; y++) for (let x = cam; x < cam + VW; x++) {
// a few flat steps of light, dithered only where two of them meet
      const fx = Math.max(0, x / 4 - 0.5), fy = Math.max(0, y / 4 - 0.5), ix = fx | 0, iy = fy | 0, ax = fx - ix, ay = fy - iy, a = iy * lw + ix, r1 = ix + 1 < lw ? 1 : 0, d1 = iy + 1 < lh ? lw : 0;
      const v = (lm[a] * (1 - ax) + lm[a + r1] * ax) * (1 - ay) + (lm[a + d1] * (1 - ax) + lm[a + d1 + r1] * ax) * ay + this.cast[y * W + x] * 0.17, q = Math.min(1.16, Math.floor(v * 7 + 0.5 + (bayer(x, y) - 0.5) * 0.24) / 7);
      const c = p[y * W + x], over = Math.max(0, q - 1), n = 1 - Math.max(0, Math.min(1, (q - 0.7) / 0.4)) * 0.45, hr = 1 - (1 - tr) * n, hg = 1 - (1 - tg) * n, hb = 1 - (1 - tb) * n;   // the colour of the place fades towards the light, without a step
     
      p[y * W + x] = (Math.min(255, (c >> 16) * q * hr + over * 90) << 16) | (Math.min(255, ((c >> 8) & 255) * q * hg + over * 70) << 8) | Math.min(255, (c & 255) * q * hb + over * 40);
    }
  }

  /** Over his head: what he's doing. While he watches, a filling eye; while he performs, how far along he is. */
  private overhead() {
    const w = this.world, fb = this.fb, b = w.bud, x = Math.round(b.x) + 5, Y = Math.round(b.y) - 16 - OY, y = Y;
    if (w.budDead || this.out) return;
    if (w.mode === "watch") {
      const k = w.rec.length / PH.tapeMax;
  fb.rect(x - 6, y - 1, 12, 6, INK); fb.rect(x - 5, y, 10, 4, 0xffffff); fb.set(x - 5, y, INK); fb.set(x + 4, y, INK); fb.set(x - 5, y + 3, INK); fb.set(x + 4, y + 3, INK);
      const lx = Math.max(-2, Math.min(2, Math.round((w.man.x - b.x) / 30))); fb.rect(x - 1 + lx, y, 3, 4, AMBER); fb.rect(x + lx, y + 1, 1, 2, INK);
      this.strip(w.rec, w.rec.length, k > 0.75);
    } else {
      if (this.bubble.t) { const s = this.bubble.s, ww = textW(s) + 6; cut(fb, Math.round(x - ww / 2), y - 6, ww, 9, INK); fb.rect(Math.round(x - ww / 2) + 1, y - 5, ww - 2, 7, 0xffe2bc); textC(fb, s, x, y - 4, INK); }
      const up = [w.man, w.bud].some(b => b.y < 40 && b.x - this.cam < 170);   // somebody flies up there: they matter more than the strip
      if (w.tape.length && w.mode !== "follow" && !up) this.strip(w.tape, w.mode === "go" ? w.pos : -1, false);
    }
    if (w.flip && w.mode === "go") { fb.rect(x - 5, y + 1, 10, 1, 0xe8e0ff); fb.set(x - 4, y, 0xe8e0ff); fb.set(x - 4, y + 2, 0xe8e0ff); fb.set(x + 3, y, 0xe8e0ff); fb.set(x + 3, y + 2, 0xe8e0ff); }
  }
  /** The moves he knows, as a little strip of film along the top. */
  private strip(tape: number[], at: number, hurry: boolean) {
    const fb = this.fb, k = 150 / PH.tapeMax, live = this.world.mode === "watch", W = Math.max(live ? 40 : 16, Math.min(150, Math.ceil(tape.length * k) + (live ? 12 : 0))), x0 = Math.round(this.cam) + (live ? 17 : 9), y0 = 18;
    cut(fb, x0 - 4, y0 - 2, W + 8, 13, INK, 0.9); fb.frame(x0 - 3, y0 - 1, W + 6, 11, 0x6f4a46); fb.rect(x0, y0 + 8, W, 1, 0x4a3a48);
    const row = (bit: number, y: number, h: number, c: Col) => { let s = -1; for (let i = 0; i <= tape.length; i++) { const on = i < tape.length && (tape[i] & bit) !== 0; if (on && s < 0) s = i; if (!on && s >= 0) { fb.rect(x0 + Math.floor(s * k), y0 + y, Math.max(1, Math.round((i - s) * k)), h, c, live || at < 0 || i <= at ? 1 : 0.55); s = -1; } } };
    // standing still is a move too, once you have begun: a dotted line, or it looks as if nothing was learned
    const first = tape.findIndex(m => m); if (first >= 0) for (let px = Math.ceil(first * k); px < Math.floor(tape.length * k); px += 3) { const i = Math.min(tape.length - 1, Math.round(px / k)); if (i > first && !tape[i]) fb.rect(x0 + px, y0 + 6, 2, 1, 0xd8c8b8, live || at < 0 || i <= at ? 1 : 0.55); }
    row(RIGHT, 5, 3, 0xffa85a); row(LEFT, 5, 3, 0x7ac0f0); row(JUMP, 1, 3, 0xfff0c0); row(USE, 0, 9, 0xf4e060);
    if (live) { fb.rect(x0 + Math.round(tape.length * k), y0, 1, 9, hurry && this.t % 20 < 10 ? 0xff6060 : 0xffffff); fb.disc(x0 - 7, y0 + 4, 2, this.t % 40 < 26 ? 0xff5050 : 0x702028); }
    else if (at >= 0) fb.rect(x0 + Math.round(at * k), y0, 1, 9, 0xffffff);
  }
  private sign(x: number, y: number, s: string) {
    const wd = richW(s, this.keys);
    rich(this.fb, s, Math.max(20, Math.min(this.W - 20 - wd, x - wd / 2)), y + Math.round(Math.sin(this.t / 26)), this.keys);
  }
}

// Text with key caps in it: "press [watch] now".
const keyOf = (p: string, keys: HudKeys) => p[0] === "[" ? keys[p.slice(1, -1) as keyof HudKeys] : undefined;
const split = (s: string) => s.split(/(\[\w+\])/).filter(Boolean);
export const richW = (s: string, keys: HudKeys) => split(s).reduce((a, p) => { const k = keyOf(p, keys); return a + (k !== undefined ? textW(k) + 8 : textW(p) + 1); }, 0);
export function rich(fb: Fb, s: string, x: number, y: number, keys: HudKeys, c: Col = 0xfff0d8, shadow: Col = INK) {
  for (const p of split(s)) {
    const k = keyOf(p, keys);
    if (k === undefined) { x = text(fb, p, x, y, c, 1, shadow); continue; }
    const kw = textW(k) + 6; cut(fb, x, y - 2, kw, 11, INK); fb.rect(x + 1, y - 1, kw - 2, 7, 0xfff0d8); fb.rect(x + 1, y + 6, kw - 2, 2, 0xc8a888); text(fb, k, x + 3, y, INK); x += kw + 2;
  }
}
export function wrap(s: string, width: number, keys: HudKeys): string[] {
  s = sent(s);
  const out: string[] = []; let line = "";
  for (const word of s.split(" ")) { const next = line ? `${line} ${word}` : word; if (line && richW(next, keys) > width) { out.push(line); line = word; } else line = next; }
  return [...out, line];
}

/** One, two or three dots, so buttons and gates pair up without relying on colour. */
export function pips(fb: Fb, cx: number, y: number, s: string) { const n = s === "a" ? 1 : s === "b" ? 2 : 3; for (let i = 0; i < n; i++) fb.rect(cx - n * 1.5 + i * 3 + 0.5, y, 2, 2, INK); }

/** A lamp on a post: out until you have both stood there. */
function drawLamp(fb: Fb, x: number, y: number, t: number, on: boolean) {
  const cx = x + 8; fb.rect(cx - 1, y - 8, 3, 24, INK); fb.rect(cx, y - 8, 1, 23, 0x8a7060); fb.rect(cx - 3, y + 14, 7, 2, INK);
  if (on) { fb.disc(cx, y - 14, 13 + Math.sin(t / 10), 0xffd070, 0.16); fb.disc(cx, y - 14, 8, 0xffe090, 0.22); }
  fb.rect(cx - 4, y - 19, 9, 11, INK); fb.rect(cx - 3, y - 18, 7, 9, on ? 0xffd060 : 0x3a3448); fb.rect(cx - 5, y - 20, 11, 2, INK); fb.rect(cx - 1, y - 23, 3, 3, INK);
  if (on) { const h = 4 + Math.round(Math.sin(t / 5)); fb.rect(cx - 1, y - 10 - h, 3, h, 0xfff8d8); fb.set(cx, y - 11 - h, 0xffffff); } else fb.rect(cx, y - 12, 1, 2, 0x6a6078);
}
function drawExit(fb: Fb, x: number, y: number, t: number, L: Look) {
  // a lit doorway with steps going up
  fb.rect(x - 2, y - 10, 20, 26, INK); fb.rect(x - 1, y - 9, 18, 25, mix(L.wood, INK, 0.25)); fb.rect(x + 1, y - 7, 14, 23, 0xffe8b0);
  for (let q = 0; q < 23; q++) fb.rect(x + 1, y - 7 + q, 14, 1, mix(0xffb860, 0xfff6d8, q / 22));
  for (let s = 0; s < 4; s++) fb.rect(x + 1 + s * 3, y + 13 - s * 4, 14 - s * 3, 3 + s * 0, mix(0xd8904a, 0xffe0a0, s / 5));
  const b = Math.round(Math.sin(t / 14)); fb.rect(x + 7, y - 19 + b, 2, 5, 0xfff0c0); fb.rect(x + 6, y - 18 + b, 4, 1, 0xfff0c0); fb.rect(x + 5, y - 17 + b, 6, 1, 0xfff0c0);
}

// ---------------------------------------------------------------- the still part of a room, painted once
export function paintBack(fb: Fb, zone: number, L: Look, seed: number) {
  const inside = zone !== 3 && zone !== 5, flat = mix(L.sky[0], L.sky[1], 0.6);   // a wall indoors has one colour, and the light does the rest; a sky has bands, dithered only where they meet, as on the title
  for (let y = 0; y < fb.h; y++) for (let x = 0; x < fb.w; x++) {
    const k = Math.max(0, Math.min(1, Math.floor((y / fb.h) * 6.4 + (bayer(x, y) - 0.5) * 0.34) / 6)); fb.p[y * fb.w + x] = inside ? flat : L.mid === undefined ? mix(L.sky[0], L.sky[1], k) : k < 0.6 ? mix(L.sky[0], L.mid, k / 0.6) : mix(L.mid, L.sky[1], (k - 0.6) / 0.4);
  }
  const R = (n: number) => hash(seed, n, zone), W = fb.w, H = fb.h, S = (n: number) => Math.round(n * W / VW), lo = mix(flat, L.far, zone === 0 ? 0.32 : 0.45), dk = mix(flat, INK, 0.22);
  if (zone === 0) {   // the inn: broad striped paper over a wooden panelling
    for (let x = 0; x < W; x += 24) fb.rect(x, 0, 10, H, lo);
    fb.rect(0, H - 60, W, 60, dk); fb.rect(0, H - 62, W, 2, L.far2); fb.rect(0, H - 60, W, 1, INK, 0.3); for (let x = 6; x < W; x += 36) { fb.frame(x, H - 53, 28, 30, mix(dk, INK, 0.3)); fb.rect(x + 1, H - 24, 26, 1, lo); }
  } else if (zone === 1) {   // backstage: the great curtain in deep folds, its hem of gold above
    for (let x = 0; x < W; x++) { const f = Math.sin(x / 7.5 + R(1) * 6) + Math.sin(x / 19) * 0.5; if (f > 0.75) fb.rect(x, 0, 1, H, lo); else if (f < -0.8) fb.rect(x, 0, 1, H, dk); }
    for (let x = 0; x < W; x++) { const h = 12 + Math.round(Math.abs(Math.sin(x / 24)) * 9); fb.rect(x, 0, 1, h, L.far); fb.rect(x, h, 1, 2, 0xb88048); }
  } else if (zone === 2) {   // clockwork: a few great wheels, half in the dark
    for (let i = 0; i < S(3); i++) gear(fb, 50 + i * 134 + R(i) * 30, (i % 2 ? 40 : 170) + R(i + 5) * 20, 34 + R(i + 8) * 22, lo, 1, R(i + 3));
    for (let i = 0; i < S(3); i++) { const x = 70 + i * 128 + Math.floor(R(i + 20) * 20); fb.rect(x, 0, 5, H, dk); fb.rect(x, 0, 1, H, lo); }
  } else if (zone === 3) {   // the open air: hills far off and pale, then the town, nearer and warmer
    fb.disc(300, 60, 25, 0xdfe8d8); fb.disc(300, 60, 20, 0xfff0c8);
    for (let i = 0; i < S(4); i++) cloud(fb, 40 + i * 104 + R(i) * 40, 38 + R(i + 30) * 70, 0.9 + R(i + 40) * 0.7, mix(0xffffff, L.sky[0], 0.18), seed + i);
    for (let x = 0; x < W; x++) { const h = 62 + Math.round(Math.sin(x / 41 + R(2) * 6) * 9 + Math.sin(x / 17) * 3); fb.rect(x, H - h, 1, h, 0xb4cfcc); }
    for (const [p, wall, roof] of [[0, 0x9dbcc4, 0xa89aa8], [1, 0x7a9fb4, 0xb0706a]] as const) for (let x = -10 + p * 9, i = p * 50; x < W; i++) {
      const wd = 18 + Math.floor(R(i) * 14), h = (p ? 18 : 34) + Math.floor(R(i + 60) * 22), y = H - h; fb.rect(x, y, wd, h, wall); if (p) fb.rect(x, y, 3, h, mix(wall, 0xffffff, 0.18));
      const n = wd >> 1; for (let q = 0; q < n * 0.7; q++) fb.rect(x + Math.round(q / 0.7), y - q, wd - 2 * Math.round(q / 0.7), 1, roof); if (p && R(i + 7) < 0.5) fb.rect(x + wd - 7, y - n, 4, n - 2, mix(roof, INK, 0.2)); if (p && R(i + 90) < 0.7) { fb.rect(x + 6, y + 7, 4, 5, 0xffe8a8); } x += wd + (p ? Math.floor(R(i + 20) * 26) : -2);
    }
  } else if (zone === 4) {   // the hall of mirrors: tall blind frames in a row, for the one that is awake
    for (let i = 0; i < S(6); i++) { const x = 14 + i * 64, top = 26 + (i % 2) * 14, h = 118; for (let j = 0; j < h; j++) { const a = Math.round(j < 16 ? Math.sqrt(256 - (16 - j) ** 2) : 16), b = Math.max(0, j < 16 ? Math.round(Math.sqrt(Math.max(0, 196 - (16 - j) ** 2))) : 14); fb.rect(x + 16 - a, top + j, a * 2, 1, mix(flat, L.far, 0.7)); if (j < h - 2) fb.rect(x + 16 - b, top + j, b * 2, 1, lo); } }
    fb.rect(0, H - 40, W, 40, dk); fb.rect(0, H - 41, W, 1, L.far);
  } else {   // above the clouds: stars, and morning coming
    for (let i = 0; i < S(46); i++) { const x = Math.floor(R(i) * W), y = Math.floor(R(i + 100) * H * 0.5); fb.set(x, y, R(i + 200) < 0.4 ? 0xffe8e0 : 0x9a86b0); if (R(i + 200) < 0.08) { fb.set(x - 1, y, 0x9a86b0); fb.set(x + 1, y, 0x9a86b0); fb.set(x, y - 1, 0x9a86b0); fb.set(x, y + 1, 0x9a86b0); } }
    fb.disc(W * 0.62, H - 44, 34, 0xeca080); fb.disc(W * 0.62, H - 44, 26, 0xffd8a8);
    for (const [q, base, c] of [[0, 46, 0xb0607a], [1, 34, 0x8a4c74], [2, 22, 0x64386a]] as const) for (let x = 0; x < W; x++) { let h = 0; for (let i = Math.floor(x / 34) - 1; i <= x / 34 + 1; i++) { const X = i * 34 + 17 + R(i + q * 40 + 300) * 14, rr = 15 + R(i + q * 40 + 340) * 9, d = rr * rr - (x - X) ** 2; if (d > 0) h = Math.max(h, Math.sqrt(d)); } h = Math.round(base + h * 0.7 - 6); fb.rect(x, H - h, 1, h, c); fb.rect(x, H - h, 1, 1, mix(c, 0xffc8a8, 0.35)); }
  }
}
function gear(fb: Fb, cx: number, cy: number, r: number, c: Col, a: number, rot: number) {
  const n = Math.round(r / 3);
  for (let y = Math.floor(cy - r - 4); y <= cy + r + 4; y++) for (let x = Math.floor(cx - r - 4); x <= cx + r + 4; x++) {
    const d = Math.hypot(x - cx, y - cy), an = Math.atan2(y - cy, x - cx) + rot, edge = r + (Math.cos(an * n) > 0 ? 3 : 0);
    if (d < edge && (d > r * 0.72 || d < r * 0.22 || Math.abs(Math.sin(an * 2)) < 0.16)) fb.blend(x, y, c, a);
  }
}
function cloud(fb: Fb, x: number, y: number, k: number, c: Col, seed: number, clip?: (x: number, y: number) => boolean) {
  const bumps = [0, 1, 2, 3, 4].map(q => [x + (q - 2) * 9 * k, y - (2 - Math.abs(q - 2)) * 3 * k - hash(seed, q) * 3, (5 + hash(seed, q + 9) * 4) * k]);
  for (let j = Math.floor(y - 18 * k); j <= y + 3; j++) for (let i = Math.floor(x - 32 * k); i <= x + 32 * k; i++) {
    if (clip && clip(i, j)) continue;
    if (bumps.some(b => (i - b[0]) ** 2 + (j - b[1]) ** 2 < b[2] * b[2])) fb.set(i, j, j > y - 1 ? mix(c, 0x7090b0, 0.28) : c);
  }
}
function drawAir(fb: Fb, w: World, t: number) {
  const zone = w.level.zone, wall = (x: number, y: number) => w.cell(x >> 4, (y + OY) >> 4) === "#";
  if (zone === 2) { /* the wheels behind the glass stand still: what moves is what matters */ }
  else if (zone === 3) for (let i = 0; i < 2; i++) cloud(fb, ((t * (0.1 + i * 0.06) + i * 190) % (fb.w + 80)) - 40, 46 + i * 34, 0.8, 0xffffff, i, wall);
  else if (zone === 5) for (let i = 0; i < Math.round(14 * fb.w / VW); i++) { const x = Math.floor(hash(i, 5) * fb.w), y = Math.floor(hash(i, 6) * 120); if ((t + i * 37) % 160 < 30 && !wall(x, y)) fb.blend(x, y, 0xffffff, 0.8); }
}
function paintRoom(fb: Fb, w: World, L: Look, far: Fb | null, beam: Beam) {
  const lv = w.level; let seed = 0; for (const c of lv.id) seed = seed * 31 + c.charCodeAt(0);
  paintBack(far ?? fb, lv.zone, L, seed);
  const wall = (c: number, r: number) => c < 0 || c >= w.cols || r < 0 ? true : r >= w.rows ? "#_<>".includes(w.cell(c, w.rows - 1)) : "#_<>".includes(w.grid[r][c]);
  centrepiece(fb, w, L, seed, beam);
  // everything solid throws a shadow on the back wall. The sky has no back wall
  if (lv.zone !== 3 && lv.zone !== 5) for (let r = 0; r < w.rows; r++) for (let c = 0; c < w.cols; c++) if ("#-".includes(w.grid[r][c]))
    for (let y = r * T + 6; y < r * T + 6 + (w.grid[r][c] === "-" ? 5 : T); y++) for (let x = c * T + 5; x < Math.min(fb.w, c * T + 5 + T); x++) { const q = fb.get(x, y); if (y < fb.h) fb.set(x, y, q < 0 ? -2 : mix(q, INK, 0.28)); }
  furnish(fb, w, L.mid === undefined ? L.sky : [L.mid, L.sky[1]], seed);
  for (let r = 0; r < w.rows; r++) for (let c = 0; c < w.cols; c++) {
    const x = c * T, y = r * T;
    if (w.grid[r][c] === "#") {
      fb.rect(x, y, T, T, L.wall);
      // bricks show only at the rim of a wall: inside it is one quiet dark shape
      let near = 9; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (!wall(c + i, r + j)) near = Math.min(near, Math.max(Math.abs(i), Math.abs(j)));
      if (near > 1) fb.rect(x, y, T, T, lv.zone === 3 ? mix(L.wall, L.wallSh, 0.6) : L.wallSh);
      else for (let j = 0; j < 2; j++) { const off = (r * 2 + j) % 2 ? 8 : 0; fb.rect(x, y + j * 8 + 7, T, 1, L.wallSh); fb.rect(x + off, y + j * 8, 1, 7, L.wallSh); if (hash(c, r * 2 + j, seed) < 0.16) fb.rect(x + off + 1, y + j * 8, 7, 7, mix(L.wall, L.wallHi, 0.6)); }
      const up = wall(c, r - 1), dn = wall(c, r + 1), lf = wall(c - 1, r), rt = wall(c + 1, r);
      if (!lf) { fb.rect(x, y, 1, T, INK); fb.rect(x + 1, y, 1, T, L.wallHi); }
      if (!rt) { fb.rect(x + 15, y, 1, T, INK); fb.rect(x + 14, y, 1, T, L.wallSh); }
      if (!dn) { fb.rect(x, y + 15, T, 1, INK); fb.rect(x, y + 13, T, 2, L.wallSh); }
      if (!up) {
        fb.rect(x, y, T, 4, L.lip); fb.rect(x, y, T, 1, L.lipHi); fb.rect(x, y + 4, T, 1, INK);
        const z = lv.zone, dk = mix(L.lip, INK, 0.45);   // what this floor is made of
        if (z === 0) {   // floorboards on a beam
          fb.rect(x, y + 3, T, 1, mix(L.lip, INK, 0.22)); fb.rect(x, y + 5, T, 2, mix(L.wood, INK, 0.62)); fb.rect(x, y + 7, T, 1, INK); const cut = Math.floor(hash(c, r, 5) * 12) + 2; fb.rect(x + cut, y, 1, 4, dk); fb.set(x + cut - 2, y + 2, dk); fb.set(x + cut + 2, y + 2, dk); if (hash(c, r, 6) < 0.6) fb.rect(x + (cut + 6) % 11, y + 2, 4, 1, mix(L.lip, INK, 0.16));
        } else if (z === 1) {   // red carpet with a gold fringe
          fb.rect(x, y + 3, T, 1, 0xd8a050); for (let q = 0; q < T; q++) if ((x + q) % 3 !== 2) fb.rect(x + q, y + 4, 1, (x + q) % 3 ? 2 : 3, 0xb07c40); for (let q = 3; q < T; q += 8) { fb.set(x + q, y + 1, L.lipHi); fb.set(x + q + 1, y + 2, L.lipHi); fb.set(x + q - 1, y + 2, L.lipHi); }
        } else if (z === 2) {   // iron plates with rivets
          fb.rect(x, y + 3, T, 1, dk); fb.rect(x, y + 5, T, 2, mix(L.lip, INK, 0.7)); fb.rect(x, y + 7, T, 1, INK); fb.rect(x, y, 1, 4, dk); for (const q of [3, 12]) { fb.rect(x + q, y + 1, 2, 2, L.lipHi); fb.set(x + q + 1, y + 2, dk); }
        } else if (z === 4) {   // polished tiles
          for (let q = 0; q < T; q += 8) if ((x + q) % 16) fb.rect(x + q, y + 1, 8, 3, mix(L.lip, INK, 0.38)); fb.rect(x, y + 5, T, 1, mix(L.lip, INK, 0.6)); fb.rect(x, y + 6, T, 1, INK); if (hash(c, r, 6) < 0.4) { fb.set(x + 4, y + 1, 0xffffff); fb.set(x + 3, y + 2, 0xffffff); }
        } else for (let q = 0; q < T; q++) { const h = hash(x + q, r, 7); if (h < 0.3) fb.rect(x + q, y + 4, 1, h < 0.12 ? 3 : 2, L.lip); if (lv.zone === 3 && h > 0.72) fb.rect(x + q, y - (h > 0.86 ? 2 : 1), 1, 2, L.lipHi); }
      }
    } else if (w.grid[r][c] === "-") {
      fb.rect(x, y, T, 6, INK); fb.rect(x, y, T, 1, mix(L.wood, 0xffffff, 0.4)); fb.rect(x, y + 1, T, 3, L.wood); fb.rect(x, y + 4, T, 1, mix(L.wood, INK, 0.4)); fb.rect(x + 7, y + 1, 1, 3, mix(L.wood, INK, 0.45));
      if (w.cell(c - 1, r) !== "-") { fb.rect(x, y, 1, 6, INK); fb.rect(x + 3, y + 2, 1, 1, INK); } if (w.cell(c + 1, r) !== "-") { fb.rect(x + 15, y, 1, 6, INK); fb.rect(x + 12, y + 2, 1, 1, INK); }
    }
  }
}
