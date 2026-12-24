// The endless climb: the same hands, the same twin, but no rooms and no lessons. You run and jump; your twin does it all
// half a second later, from where they stand. What you leave behind you is what they get: a rotten plank breaks under you, and
// they can't follow. [go]: stay there (on a button, or as a step). [watch]: come. The mist below keeps you both moving.
// It is the game's own World with a map that grows at the top and is forgotten at the bottom. No drawing here.
import { rng } from "./endless.ts";
import { World, T, PH, LEFT, RIGHT, JUMP, DOWN, USE, WATCH, GO, type Body } from "./sim.ts";
import type { Line } from "./story.ts";

export const COLS = 24;
export const C = { late: 26, need: 5, full: 3, zone: 90, reach: 8 * T, fly: 26, crack: 25, back: 200, linger: 130 };
export type State = "with" | "stay" | "lost" | "coming";
type Hist = { x: number; y: number; firm?: boolean };
const turned = (k: number) => (k & ~(LEFT | RIGHT)) | (k & LEFT ? RIGHT : 0) | (k & RIGHT ? LEFT : 0);

// Parts of the tower, top row first. Each begins on a floor from wall to wall, so it doesn't matter where you come from.
// k: a rotten plank, breaks behind whoever steps on it.   f: a firefly.   The letters of the buttons are dealt out as they are used.
export const PARTS: Record<string, { from: number; map: string[] }> = {
  // stay there for me, or run for it: a button, and a hatch it opens
  hatch: { from: 0, map: [
    "##########AAAA##########",
    "#......................#",
    "#..........--..........#",
    "#.aaa...............f..#",
    "#----------------------#"] },
  // their steps are my wind
  wind: { from: 0, map: [
    "#.........xxx..........#",
    "##########xxx###########",
    "#.........xxx..........#",
    "#.........xxx..........#",
    "#.........xxx....f.....#",
    "#.........xxx..........#",
    "#.........xxx..........#",
    "#.aaa.....xxx..........#",
    "#----------------------#"] },
  // too high for one jump: their head is my step
  head: { from: 0, map: [
    "########........########",
    "#......................#",
    "#.f..................f.#",
    "#----------------------#"] },
  // the short way breaks, the long way holds
  short: { from: 0, map: [
    "#########.........######",
    "#......................#",
    "#..........kkk...---...#",
    "#...................f..#",
    "#.....kkk...........---#",
    "#......................#",
    "#.kkk..........---.....#",
    "#......................#",
    "#----------------------#"] },
  // the other way round: each of you climbs one side
  mirror: { from: 60, map: [
    "#..........m...........#",
    "#----------------------#",
    "#......................#",
    "#......---...---.......#",
    "#..f...............f...#",
    "#...---.........---....#",
    "#......................#",
    "#......---...---.......#",
    "#..........m...........#",
    "#----------------------#"] },
  // both: a high button only somebody on a head can reach, and somebody has to stay on it
  tower: { from: 90, map: [
    "##AAAA##################",
    "#......................#",
    "#..--..................#",
    "#......................#",
    "#...--.........aaa.....#",
    "#.............-----..f.#",
    "#..--..................#",
    "#......................#",
    "#----------------------#"] },
  // up the wind while they are still on the button, and off it on the right side
  gust: { from: 120, map: [
    "#....xxx.......yyy.....#",
    "#####xxx#######yyy######",
    "#....xxx...f...yyy.....#",
    "#....xxx.......yyy.....#",
    "#....xxx.......yyy.....#",
    "#....xxx.......yyy.....#",
    "#....xxx.......yyy.....#",
    "#.aa.xxx..bbb..yyy..aa.#",
    "#----------------------#"] },
};

export class Climb extends World {
  seed: number; r: () => number;
  state: State = "with"; coming = 0; from: Hist = { x: 0, y: 0 }; off = 0; turned = false; axis = 0; private inMirror = false;
  light = 2; spark = 0; flies = 0; over = false; carried = 0; private carryFrom: Hist = { x: 0, y: 0 }; private carryTo: Hist = { x: 0, y: 0 };
  base = 0; top = 0; mist: number; hist: Hist[] = []; press = 0; frozen = false; lastPart = ""; parts = 0; private col = 11; private deck = 0; ground0: number;
  why = "";   // why it ended, or what just cost a light
  constructor(seed: number, only?: string) {
    const rows: string[] = Array.from({ length: 14 }, (_, i) => i < 12 ? "#......................#" : "########################"); rows[11] = "#.........P............#";
    super({ id: "climb", name: "climb", zone: 0, map: rows, linger: C.linger });
    this.seed = seed; this.r = rng(seed); this.mode = "wait"; this.bud.x = this.man.x; this.bud.y = this.man.y; this.grid.splice(0, 11); this.rows -= 11; for (const b of [this.man, this.bud]) { b.y -= 11 * T; b.safeY -= 11 * T; }   // only the floor: the tower is built on it
    this.mist = 5 * T; this.ground0 = 1;
    if (only) { this.put(only); this.level.map = []; } this.grow();
  }
  override clone(): Climb {
    const w = super.clone() as Climb; Object.setPrototypeOf(w, Climb.prototype);
    for (const k of ["seed", "r", "state", "coming", "off", "turned", "axis", "inMirror", "light", "spark", "flies", "over", "carried", "base", "top", "mist", "press", "lastPart", "parts", "col", "deck", "ground0", "why"] as const) (w as unknown as Record<string, unknown>)[k] = (this as unknown as Record<string, unknown>)[k];
    w.from = { ...this.from }; w.carryFrom = { ...this.carryFrom }; w.carryTo = { ...this.carryTo }; w.hist = this.hist.slice(); w.frozen = true; return w;   // a copy never builds: copies are for looking ahead
  }
  /** Steps climbed: one is a tile. */
  get steps() { return this.top; }
  get zone() { return Math.floor(this.steps / C.zone) % 6; }
  height(y: number) { return this.ground0 + this.base - Math.round(y / T); }

  // ---------------------------------------------------------------- building
  private add(rows: string[]) {   // on top of everything: all that is there moves down
    const n = rows.length, d = n * T, c = this.cols; this.grid.unshift(...rows.map(r => [...r])); this.rows += n; this.base += n;
    for (const b of [this.man, this.bud]) { b.y += d; b.safeY += d; } for (const h of [...this.hist, this.from, this.carryFrom, this.carryTo]) h.y += d; this.mist += d;
    this.crumble = new Map([...this.crumble].map(([i, t]) => [i + n * c, t])); this.buttons = []; this.shifted += d;
    this.grid.forEach((row, r) => row.forEach((ch, x) => { if (ch === "a" || ch === "b" || ch === "d") this.buttons.push({ x, y: r, c: ch }); }));
  }
  shifted = 0;   // how far everything moved down since somebody looked: the camera has to know
  /** A stretch of planks from where you are to anywhere, quick to run up. Springs, rotten short cuts, and amber below them to catch your twin. */
  private run(n: number) {
    const r = this.r, hard = Math.min(1, this.base / 500), rows: string[][] = []; let sprung = -2; const row = () => { const l = [..."#......................#"]; rows.unshift(l); return l; };
    const f = this.grid.find(l => /##|--/.test(l.join("")))!.join(""), open = /[^#-]+/.exec(f.slice(1, 23)), hole = open ? 1 + open.index + (open[0].length >> 1) - 2 : this.col;
    if (!/^#[.xym]*#$/.test(this.grid[0].join(""))) row();   // some parts end with an open row of their own
    for (let i = 0; i < n; i++) {
      const w = i && r() < hard * 0.6 ? 3 : 4, dir = this.col < 5 ? 1 : this.col > 17 ? -1 : r() < 0.5 ? -1 : 1; this.col = Math.max(1, Math.min(22 - w + 1, this.col + dir * (w + Math.floor(r() * 2.3) - 1)));
      if (!i) this.col = Math.max(1, Math.min(19, hole));   // over the middle of the way through: from either side of it
      const l = row(), rot = i > 0 && this.base > 20 && r() < 0.16 + 0.2 * hard, up = row();
      for (let q = 0; q < w; q++) l[this.col + q] = "-";
      if (rot) { const at = this.col + w / 2 < 12 ? this.col + w + 2 : this.col - 5; for (let q = 0; q < 3; q++) l[at + q] = "k"; up[at + 1] = "f"; continue; }   // a rotten one beside it, with a light on it: yours to take, but they can't follow you there
      else if (r() < 0.12 && i < n - 1 && i > sprung + 1) { sprung = i; up[this.col + 1] = "S"; row(); row(); row(); }
      const fx = Math.max(1, Math.min(22, this.col + Math.floor(r() * (w + 3)) - 1)); if (r() < 0.4 && up[fx] === ".") up[fx] = "f";
    }
    this.add(rows.map(l => l.join("")));
  }
  private put(name: string) {
    let m = PARTS[name].map; if (this.r() < 0.5 && name !== "mirror") m = m.map(l => [...l].reverse().join(""));
    const set = this.deck++ % 3, L = ["ab", "bd", "da"][set], up = L.toUpperCase();   // neighbours never share a colour
    const wind = m.some(l => /[xy]/.test(l)), deal = wind ? (ch: string) => ch : (ch: string) => ch === "a" ? L[0] : ch === "A" ? up[0] : ch;
    this.add(m.map(l => [...l].map(deal).join(""))); this.signs.push({ at: this.base - m.length + 1 + this.ground0 - 0, name }); if (this.signs.length > 6) this.signs.shift(); this.parts++; this.lastPart = name; this.col = 10;
  }
  private grow() {
    while (!this.frozen && this.man.y < 34 * T) {
      this.run(this.parts ? 3 + Math.floor(this.r() * 4) : 4);
      const can = Object.keys(PARTS).filter(k => PARTS[k].from <= this.base && k !== this.lastPart), first = ["short", "hatch", "head", "wind"];   // one new thing at a time, then all of them
      this.put(first[this.parts] ?? can[Math.floor(this.r() * can.length)]);
    }
    while (!this.frozen && (this.rows - 1) * T > this.mist + 6 * T) { this.grid.pop(); this.rows--; }
  }

  // ---------------------------------------------------------------- the rules that differ
  override thinTile(c: number, r: number, who: number): boolean { return this.cell(c, r) === "k" ? (this.crumble.get(r * this.cols + c) ?? 0) >= 0 : super.thinTile(c, r, who); }
  override cell(c: number, r: number): string { return r < 0 ? "." : super.cell(c, r); }
  /** You can stand on them; they never knock you off firm ground when they come up behind you. */
  override other(b: Body): Body | null { if (this.state === "coming" || this.carried || this.budDead) return null; return b.id === 0 ? (b.ground && b.on === -1 ? null : this.bud) : this.man.on === 1 ? this.man : null; }
  private signs: { at: number; name: string }[] = [];   // where each part begins, counted from the ground
  /** The first part whose top half has come into view above you. */
  nextPart(top: number, feet: number): string { const s = this.signs.find(q => { const floor = this.base + this.ground0 - q.at; return floor <= feet + 1 && floor - 2 >= top; }); return s?.name ?? ""; }
  /** What a body stands on: 0 wood, 1 stone or a gate. */
  on1(b: Body) { const ch = this.cell(Math.floor((b.x + 5) / T), Math.floor((b.y + b.h + 2) / T)); return ch === "#" || "ABD".includes(ch) ? 1 : 0; }
  /** Near enough to come by themselves: further away it takes a light. */
  get near() { return Math.hypot(this.bud.x - this.man.x, this.bud.y - this.man.y) <= C.reach; }
  private call(free = this.near) {
    if (this.state === "coming") return; if (!free) { if (!this.light) { this.emit("no", this.bud.x, this.bud.y, 1); return; } this.light--; }
    if (this.man.on === 1) { this.man.on = -2; this.man.ground = false; } this.state = "coming"; this.coming = C.fly; this.from = { x: this.bud.x, y: this.bud.y }; this.emit("here", this.bud.x + 5, this.bud.y, 1);
  }
  private join() { const b = this.bud, m = this.man; b.x = m.x; b.y = m.y; b.vx = m.vx; b.vy = m.vy; b.face = m.face; b.ground = m.ground; b.on = m.on === 1 ? -2 : m.on; b.prev = 0; b.rising = false; this.trail = []; this.hist = []; this.off = 0; this.turned = false; this.inMirror = false; this.state = "with"; }
  /** The lowest firm place above the mist: where you are put down after a fall. */
  private perch(): Hist {
    for (let r = Math.floor(this.mist / T) - 4; r > 1; r--) for (let c = 1; c < this.cols - 1; c++) if ((this.cell(c, r) === "-" || this.cell(c, r) === "#") && ".f".includes(this.cell(c, r - 1)) && ".f".includes(this.cell(c, r - 2))) return { x: c * T + 3, y: r * T - PH.h };
    return { x: this.man.safeX, y: this.man.safeY };
  }

  override step(input: number) {
    this.ev = []; if (this.over) return; this.frame++; const man = this.man, bud = this.bud, press = input & ~this.press; this.press = input;
    this.grow();
    if (this.top > 8) this.mist -= Math.min(0.34, 0.1 + this.top / 2500); this.mist = Math.min(this.mist, man.y + 15 * T);
    // you
    if (this.carried) {
      this.carried--; const k = 1 - this.carried / 40, e = k * k * (3 - 2 * k); man.x = this.carryFrom.x + (this.carryTo.x - this.carryFrom.x) * e; man.y = this.carryFrom.y + (this.carryTo.y - this.carryFrom.y) * e - Math.sin(k * Math.PI) * 20;
      if (!this.carried) { man.x = this.carryTo.x; man.y = this.carryTo.y; man.vx = man.vy = 0; man.ground = true; man.on = -1; man.prev = input; this.join(); this.emit("back", man.x + 5, man.y + 7, 0); }
      this.world(); return;
    }
    if (press & WATCH) this.call();
    if (press & GO) { if (this.state === "with") { this.state = "stay"; this.emit("stop", bud.x + 5, bud.y, 1); } else this.call(); }
    const moves = input & (LEFT | RIGHT | JUMP | DOWN | USE);
    // your twin
    if (this.state === "coming") {
      const k = 1 - --this.coming / C.fly, e = k * k * (3 - 2 * k); bud.x = this.from.x + (man.x - this.from.x) * e; bud.y = this.from.y + (man.y - this.from.y) * e - Math.sin(k * Math.PI) * 14; bud.ground = false; bud.on = -2; bud.vy = -1;
      if (this.coming <= 0) this.join();
    } else {
      let k = 0;
      if (this.state === "with") {
        this.trail.push(moves); this.hist.push({ x: man.x, y: man.y, firm: man.ground && man.on !== 1 }); const go = this.trail.length > C.late; k = go ? this.trail.shift()! : 0; const h = go ? this.hist.shift()! : null; if (this.turned) k = turned(k);
        this.control(bud, k); this.physics(bud);
        const m = this.cell(Math.floor((bud.x + 5) / T), Math.floor((bud.y + 7) / T)) === "m", mid = Math.floor((bud.x + 5) / T) * T + T / 2 - 5;
        if (h && this.hist.length) {   // are they still where your steps should have taken them?
          const w = this.hist[0], ex = this.turned ? 2 * this.axis - w.x : w.x; const apart = Math.abs(ex - bud.x) > 9 || Math.abs(w.y - bud.y) > 9; if (!apart) this.off = 0; else if (w.firm && bud.ground) this.off++;   // only firm ground counts: on their head you are higher than they can be
          if (this.off > 12) { this.state = "lost"; this.off = 0; this.emit("shrug", bud.x + 5, bud.y, 1); }
        }
        if (m && !this.inMirror && Math.abs(bud.x - mid) <= 2) { this.inMirror = true; this.turned = !this.turned; this.axis = mid; bud.x = mid; bud.vx = -bud.vx; this.emit("mirror", bud.x + 5, bud.y + 7, 1); } else if (!m) this.inMirror = false;
      } else { this.control(bud, 0); this.physics(bud); }
    }
    this.control(man, moves); this.physics(man);
    // planks that break behind whoever stepped on them
    for (const b of [man, bud]) if (b.ground && b.on === -1) for (const x of [b.x + 1, b.x + b.w - 1]) { const c = Math.floor(x / T), r = Math.floor((b.y + b.h) / T); if (this.cell(c, r) !== "k") continue; let q = c; while (this.cell(q - 1, r) === "k") q--; for (; this.cell(q, r) === "k"; q++) if (!this.crumble.has(r * this.cols + q)) { this.crumble.set(r * this.cols + q, C.crack); if (q === c) this.emit("crack", q * T + 8, r * T); } }
    this.world();
    if (!this.frozen) for (const b of [man, bud]) { const r = Math.floor((b.y + 7) / T); for (const c of new Set([Math.floor(b.x / T), Math.floor((b.x + 9) / T)])) for (const q of [r, r - 1]) if (this.cell(c, q) === "f" && Math.abs(q * T + 8 - b.y - 5) < 15) { this.grid[q][c] = "."; this.flies++; this.emit("fly", c * T + 8, q * T + 8, b.id); if (this.light < C.full && ++this.spark >= C.need) { this.spark = 0; this.light++; this.emit("ready", c * T + 8, q * T + 8, b.id); } } }
    if (man.ground && man.on !== 1) this.top = Math.max(this.top, this.height(man.y + man.h) );
    // the mist: one light brings back whoever it reached. nobody is left behind
    if (this.state !== "coming" && this.state !== "with" && bud.y > this.mist) { if (!this.light) return this.end("your twin was still down there"); this.why = "the mist reached your twin"; this.call(false); }
    if (man.y > this.mist) {
      if (!this.light) return this.end("no light left to come back up"); this.light--; this.why = "you fell"; this.emit("caught", man.x + 5, man.y + 7, 0); this.carried = 40; this.carryFrom = { x: man.x, y: man.y }; this.carryTo = this.perch(); if (this.state === "coming") this.join(); this.state = "with";
    }
  }
  private end(why: string) { this.why = why; this.over = true; this.emit("over", this.man.x, this.man.y); }
  /** Planks and buttons. */
  private world() {
    for (const [i, t] of this.crumble) {
      const c = i % this.cols, r = Math.floor(i / this.cols);
      if (t > 1) this.crumble.set(i, t - 1); else if (t === 1) { this.crumble.set(i, -C.back); this.emit("crumble", c * T + 8, r * T + 4); }
      else if (t < -1) this.crumble.set(i, t + 1); else this.crumble.delete(i);
    }
    for (const c of ["a", "b", "d"]) {
      const was = this.on(c); if (this.sig[c]) this.sig[c]--;
      for (const bt of this.buttons) if (bt.c === c && this.pressed(bt)) { this.sig[c] = C.linger; break; }
      if (!this.sig[c] && was && this.inDoor(c)) this.sig[c] = 1;
      if (this.on(c) !== was) this.emit(this.on(c) ? "press" : "release", 0, 0, undefined, c);
    }
  }
  private inDoor(c: string) { const g = c.toUpperCase(); return [this.man, this.bud].some(b => [b.x, b.x + b.w - 1].some(x => [b.y, b.y + b.h - 1].some(y => this.cell(Math.floor(x / T), Math.floor(y / T)) === g))); }
}

/** Said the first time a part comes near: what it asks, in one line. */
export const TELL: Record<string, string> = {
  short: "rotten planks break behind you: your twin can't follow. [watch] calls them",
  hatch: "the button opens the hatch for a moment. or let them stand on it: [go]",
  head: "too high. jump, and jump again off your twin's head. then [watch]",
  wind: "the button blows the wind. be quick: they step on it right after you",
  mirror: "in the mirror they go the other way round", tower: "someone has to stay on that button: [go]. then [watch]", gust: "each button blows its own wind",
};
// (First-draft words, to be replaced by the author's own.) What they say when a new part of the building begins, in order; then it begins again.
export const CLIMB_TALK: Line[] = [
  [0, "ready? i jump, you jump."], [1, "i know this stage. i know this jump."], [1, "grandma would tell us to slow down."], [0, "remember the wind up here?"], [1, "which one of us is copying now?"], [0, "look down. that's all ours."],
  [1, "again from the inn? i like it here."], [0, "you're not even out of breath."], [1, "if i fall?"], [0, "then i come and get you. and the other way round."], [1, "race you."], [0, "together, remember?"],
];
