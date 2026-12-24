// The endless climb: no rooms, no lessons. You bounce by yourself and only steer; your twin does everything you do, half a second late.
// One extra: they throw you up. A throw needs light (five fireflies), and if you fall with light left, they catch you and throw you back.
// No drawing here. Heights go up, x wraps around: out on the left is in on the right.
import { rng } from "./endless.ts";
import { LEFT, RIGHT, JUMP, WATCH, GO } from "./sim.ts";
import type { Line } from "./story.ts";

export const CW = 384, CH = 216, STEP = 16;
export const C = { g: 0.2, hop: 5.1, spring: 8, throw: 8.8, max: 2.6, acc: 0.32, rub: 0.16, late: 26, need: 5, full: 3, zone: 130, back: 150 };
export type Kind = "still" | "move" | "crumb" | "spring";
export interface Ledge { x: number; h: number; w: number; kind: Kind; swing: number; at: number; gone: number; hit: number }   // x: its middle; gone: frames since it broke
export interface Spot { x: number; h: number; face: number; vy: number }
export interface Fly { x: number; h: number; got: boolean }

export const wrapX = (x: number) => ((x % CW) + CW) % CW;
/** The short way round from a to b. */
export const span = (a: number, b: number) => { const d = wrapX(b - a); return d > CW / 2 ? d - CW : d; };

export class Climb {
  seed: number; r: () => number; t = 0;
  x = CW / 2; h = 0; vx = 0; vy = C.hop; face = 1;
  cam = -30; top = 0; light = 1; flies = 0; spark = 0; over = false; thrown = 0; prev = 0;
  ledges: Ledge[] = []; bugs: Fly[] = []; trail: Spot[] = []; ev: { t: string; x: number; h: number }[] = [];
  private lastX = CW / 2; private lastH = 0; private lastKind: Kind = "still";
  constructor(seed: number) { this.seed = seed; this.r = rng(seed); this.ledges.push({ x: CW / 2, h: 0, w: CW, kind: "still", swing: 0, at: 0, gone: 0, hit: 0 }); this.grow(); }
  get steps() { return Math.floor(this.top / STEP); }
  get zone() { return Math.floor(this.steps / C.zone) % 6; }
  /** How hard it is up here, 0 to 1. */
  static hard(h: number) { return Math.min(1, h / 9000); }
  /** The mist comes after you: not at all at first, then slowly, never as fast as a calm climb. */
  static mist(h: number) { return h < 1600 ? 0 : Math.min(0.6, (h - 1600) / 24000 + 0.06); }

  /** There is always one ledge in reach of the last; the others are there to choose from. */
  private grow() {
    while (this.lastH < this.cam + CH + 260) {
      const r = this.r, d = Climb.hard(this.lastH), first = this.lastH < 400;
      const h = this.lastH + 26 + r() * 14 + r() * 12 * d, w = Math.round(54 - 20 * d - r() * 8), q = r();
      const kind: Kind = first ? "still" : q < 0.07 ? "spring" : q < 0.07 + 0.1 + 0.2 * d ? "move" : q < 0.2 + 0.4 * d ? "crumb" : "still";
      const swing = kind === "move" ? 22 + r() * 16 : 0, reach = swing || this.lastKind === "move" ? 55 : 60 + 30 * d;
      let x = this.lastX + (r() * 2 - 1) * reach; const edge = w / 2 + swing + 4; if (x < edge) x = edge + (edge - x) * 0.6; if (x > CW - edge) x = CW - edge - (x - CW + edge) * 0.6;
      this.ledges.push({ x, h, w, kind, swing, at: x, gone: 0, hit: 0 });
      if (r() < 0.6 - 0.25 * d) {   // another way up. it always leads to this ledge too: a side way must never be a dead end
        const m = w / 2 + 4, sx = Math.max(m, Math.min(CW - m, x + (r() < 0.5 ? -1 : 1) * (68 + r() * 24))), sh = h - 14 - r() * 14;
        if (Math.abs(span(sx, this.lastX)) > w + 4 && Math.abs(sx - x) > w / 2 + 10) this.ledges.push({ x: sx, h: sh, w, kind: r() < 0.3 + 0.3 * d && !first ? "crumb" : "still", swing: 0, at: 0, gone: 0, hit: 0 });
      }
      if (r() < 0.42) this.bugs.push({ x: wrapX(x + (r() < 0.5 ? 0 : (r() * 2 - 1) * 70)), h: h + 24 + r() * 22, got: false });
      this.lastX = x; this.lastH = h; this.lastKind = kind;
    }
  }
  /** Where your twin is: where you were. */
  get twin(): Spot { return this.trail[0] ?? { x: wrapX(this.x - 16), h: 0, face: this.face, vy: 0 }; }
  private toss(v: number, how: string) { this.vy = v; this.thrown = 24; this.ev.push({ t: how, x: this.x, h: this.h }); }

  step(keys: number) {
    this.ev = []; if (this.over) return;
    this.t++; if (this.thrown) this.thrown--;
    const press = keys & ~this.prev; this.prev = keys;
    for (const l of this.ledges) { if (l.swing) l.x = l.at + Math.sin(this.t / 48 + l.h) * l.swing; if (l.gone && ++l.gone > C.back) l.gone = 0;   // it grows back: a broken step must never be the end of the way
       if (l.hit) l.hit--; }
    const dir = (keys & RIGHT ? 1 : 0) - (keys & LEFT ? 1 : 0);
    if (dir) { this.face = dir; this.vx += dir * (this.vx * dir < 0 ? C.acc * 2 : C.acc); this.vx = Math.max(-C.max, Math.min(C.max, this.vx)); } else this.vx = Math.abs(this.vx) <= C.rub ? 0 : this.vx - Math.sign(this.vx) * C.rub;
    if (press & (JUMP | WATCH | GO)) { if (this.light) { this.light--; this.toss(C.throw, "throw"); } else this.ev.push({ t: "dark", x: this.x, h: this.h }); }
    this.trail.push({ x: this.x, h: this.h, face: this.face, vy: this.vy }); if (this.trail.length > C.late) this.trail.shift();
    const was = this.h; this.x = wrapX(this.x + this.vx); this.vy = Math.max(-6, this.vy - C.g); this.h += this.vy;
    if (this.vy < 0) {
      let on: Ledge | null = null;
      for (const l of this.ledges) if (!l.gone && was >= l.h - 0.01 && this.h <= l.h && Math.abs(span(l.x, this.x)) <= l.w / 2 + 5 && (!on || l.h > on.h)) on = l;
      if (on) { this.h = on.h; on.hit = 10; if (on.kind === "crumb") on.gone = 1; const s = on.kind === "spring"; this.vy = s ? C.spring : C.hop; this.ev.push({ t: s ? "spring" : on.kind === "crumb" ? "crumble" : "hop", x: this.x, h: this.h }); }
    }
    for (const f of this.bugs) if (!f.got && Math.abs(span(f.x, this.x)) < 14 && Math.abs(f.h - this.h - 7) < 15) {
      f.got = true; this.flies++; this.ev.push({ t: "fly", x: f.x, h: f.h });
      if (this.light < C.full && ++this.spark >= C.need) { this.spark = 0; this.light++; this.ev.push({ t: "ready", x: f.x, h: f.h }); }
    }
    this.top = Math.max(this.top, this.h);
    this.cam = Math.max(this.cam + Climb.mist(this.cam), this.cam + (this.h - 92 - this.cam) * 0.12);
    if (this.h < this.cam - 12) { if (this.light) { this.light--; this.h = this.cam - 8; this.toss(C.throw, "caught"); } else { this.over = true; this.ev.push({ t: "over", x: this.x, h: this.h }); return; } }
    this.ledges = this.ledges.filter(l => l.h > this.cam - 30); this.bugs = this.bugs.filter(f => !f.got && f.h > this.cam - 20); this.grow();
  }
}

// (First-draft words, to be replaced by the author's own.) What they say when a new part of the tower begins, in order; then it begins again.
export const CLIMB_TALK: Line[] = [
  [0, "ready? i jump, you jump."], [1, "i know this stage. i know this jump."], [1, "grandma would tell us to slow down."], [0, "remember the wind up here?"], [1, "which one of us is copying now?"], [0, "look down. that's all ours."],
  [1, "again from the inn? i like it here."], [0, "you're not even out of breath."], [1, "if i fall?"], [0, "then i throw you. and the other way round."], [1, "race you."], [0, "together, remember?"],
];
