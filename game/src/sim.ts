// The whole game world, with no drawing, sound or browser in it.
//
// The one rule: Buddy does what you did, from where he stands. He replays your *keys* through the same
// physics. Every constant here is a multiple of 1/64, so positions are exact and the same keys from a
// different spot give exactly the same path, shifted.

export const T = 16;
export const LEFT = 1, RIGHT = 2, JUMP = 4, DOWN = 8, USE = 16, WATCH = 32, GO = 64;
export const CARRY = 34;   // frames it takes to be carried back
const MOVES = LEFT | RIGHT | JUMP | DOWN | USE;

export const PH = {
  run: 1.75, accel: 0.25, airAccel: 0.1875, friction: 0.3125, airFriction: 0.125,
  jump: 4.25, up: 0.21875, down: 0.28125, hang: 0.125, maxFall: 4.5,
  spring: 6.5, coyote: 6, buffer: 7, w: 10, h: 14,
  tapeMax: 720, gateHold: 12, crumble: 32, trail: 150, regrow: 90, rotten: 270,
  belt: 0.75, iceAccel: 0.0625, ice: 0.03125, scale: 0.5,
  wind: 0.53125, windMax: 2.5, hover: 4, mirror: 24, lip: 3, head: 4,
};

export interface Plat { x: number; y: number; w: number; dx: number; dy: number; period: number; sig?: string; pan?: number }   // pan: hangs on one rope with platform number `pan`: the heavier one sinks by dy
export interface Sign { x: number; y: number; text: string }
export interface Level {
  id: string; name: string; zone: number; map: string[];
  plats?: Plat[]; signs?: Sign[];
  duo?: "same" | "turned" | "echo";   // your keys move both of you: at once, at once but mirrored, or your twin a beat late
  delay?: number;     // with echo: how many frames late
  follow?: boolean;   // only the landings of the old night climb: Buddy trails after you, copying a beat late. No room of the tower does this: they all have one set of rules
  roof?: boolean;     // the last room: its lamp waits for the end of the story
  gap?: number;   // frames until broken boards grow back, where the way round is long
  linger?: number;   // frames a button goes on working after the foot has left it
  glass?: boolean;    // with follow: at the same moment and turned around, like a reflection
  lead?: string;      // the last zone: moves he still remembers, so he knows them before you show any. e.g. "R40 RJ20 .10"
}

export type Mode = "wait" | "watch" | "go" | "follow" | "duo";
export interface Ev { t: string; x: number; y: number; who?: number; s?: string }

export interface Body {
  id: number; x: number; y: number; vx: number; vy: number; w: number; h: number;
  face: number; ground: boolean; on: number;      // on: what it stands on: -1 tile, 0/1 body, 100+ platform, -2 air
  coyote: number; buffer: number; rising: boolean; prev: number;
  drop: number; wave: number; safeX: number; safeY: number; ghost: boolean; air: boolean;   // air: in the wind
}
interface PlatState extends Plat { px: number; py: number; ox: number; oy: number; t: number; off: number }

/** "R40 RJ20 .10": hold these keys for this many frames (L R J D U, "." = nothing). */
export function parseMoves(s: string): number[] {
  const K: Record<string, number> = { L: LEFT, R: RIGHT, J: JUMP, D: DOWN, U: USE, ".": 0 };
  return s.trim().split(/\s+/).flatMap(w => {
    const m = w.match(/^([LRJDU.]+)(\d+)$/)!;
    return Array(+m[2]).fill([...m[1]].reduce((a, c) => a | K[c], 0));
  });
}

const turned = (k: number) => (k & ~(LEFT | RIGHT)) | (k & LEFT ? RIGHT : 0) | (k & RIGHT ? LEFT : 0);

const mkBody = (id: number, x: number, y: number): Body => ({
  id, x, y, vx: 0, vy: 0, w: PH.w, h: PH.h, face: 1, ground: true, on: -1, coyote: 0, buffer: 0,
  rising: false, prev: 0, drop: 0, wave: 0, safeX: x, safeY: y, ghost: false, air: false,
});

const CH: Record<string, string> = { a: "a", b: "b", d: "d", A: "a", B: "b", D: "d", "1": "a", "2": "b", "3": "d" };

export class World {
  level: Level;
  rows: number; cols: number;
  grid: string[][];
  man: Body; bud: Body;
  mode: Mode = "wait";
  tape: number[] = [];        // the moves Buddy knows
  rec: number[] = [];         // the moves you are showing him now
  pos = 0;                    // where he is in the tape
  flip = false;               // he started in front of a mirror: left is right
  loops = 0;
  own = false;                // the moves he knows are ones he remembered, not ones you showed him
  firm = 0;                   // how much of what you are showing ended on firm ground
  homeX = 0; homeY = 0;       // where the room put him
  startX = 0; startY = 0;     // where his performance began (he re-forms there if he bursts)
  plats: PlatState[] = [];
  sig: Record<string, number> = { a: 0, b: 0, d: 0 };  // frames of signal left (>0 = on)
  crumble = new Map<number, number>();  // >0 shaking, <0 gone
  seen = new Set<number>();             // secret floor somebody has stood on
  got = false;                // the memory in this room
  done = false;
  frame = 0;
  stirred = false;            // duo: a key was pressed. Until then, or for 1.5 s, the rotten boards hold and the belts stand still, so you can look first
  slow = false;   // 15 seconds in and nothing shown yet: the help has started, and goes on until the door
  before = 0;   // time spent in this room before it was restarted: who restarts still wants the help
  trail: number[] = [];       // follow mode: your recent keys
  failed = -1;                // duo: who fell. The room starts again for both: nobody is left behind
  home = 0;                   // duo: who stands at a door (1 you, 2 your twin)
  dead = 0; budDead = 0; stray = 0;   // stray: how long your follower has been far from you
  deaths = 0;
  ev: Ev[] = [];
  buttons: { x: number; y: number; c: string }[] = [];
  lamps: { x: number; y: number }[] = []; lit = 0;   // the lamps of the long floors: lit (a bit each) once both of you have stood there, and you start again from there

  constructor(level: Level, tape: number[] = []) {
    this.level = level;
    this.rows = level.map.length; this.cols = level.map[0].length;
    this.grid = level.map.map(r => [...r]);
    this.man = mkBody(0, 0, 0); this.bud = mkBody(1, 0, 0);
    let bx = -1, by = -1;
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const ch = this.grid[r][c];
      if (ch === "P") { this.place(this.man, c, r); this.grid[r][c] = "."; }
      else if (ch === "Q") { bx = c; by = r; this.grid[r][c] = "."; }
      else if (ch === "a" || ch === "b" || ch === "d") this.buttons.push({ x: c, y: r, c: ch });
      else if (ch === "l") this.lamps.push({ x: c, y: r });
    }
    if (bx >= 0) this.place(this.bud, bx, by);
    else { this.bud.x = this.man.x - 14; this.bud.y = this.man.y; if (this.hits(this.bud, this.bud.x, this.bud.y)) this.bud.x = this.man.x + (level.follow ? 14 : 0); }
    this.homeX = this.startX = this.bud.x; this.homeY = this.startY = this.bud.y;
    this.bud.safeX = this.bud.x; this.bud.safeY = this.bud.y;
    for (const p of level.plats ?? []) this.plats.push({ ...p, px: p.x * T, py: p.y * T, ox: 0, oy: 0, t: 0, off: 0 });
    this.tape = tape.slice();
    if (level.lead) { this.tape = parseMoves(level.lead); this.own = true; }
    if (level.follow) this.mode = "follow";
    if (level.duo) this.mode = "duo";
  }

  protected place(b: Body, c: number, r: number) { b.x = c * T + 3; b.y = r * T + T - b.h; b.safeX = b.x; b.safeY = b.y; }

  /** Written out field by field: ten times faster than Object.assign, and the tests clone millions. */
  clone(): World {
    const w: World = Object.create(World.prototype);
    w.level = this.level; w.rows = this.rows; w.cols = this.cols; w.grid = this.grid;
    w.man = { ...this.man }; w.bud = { ...this.bud };
    w.mode = this.mode; w.tape = this.tape; w.rec = this.rec.length ? this.rec.slice() : [];
    w.before = this.before; w.slow = this.slow; w.pos = this.pos; w.flip = this.flip; w.loops = this.loops; w.own = this.own; w.firm = this.firm; w.homeX = this.homeX; w.homeY = this.homeY; w.startX = this.startX; w.startY = this.startY;
    w.plats = this.plats.length ? this.plats.map(p => ({ ...p })) : this.plats;
    w.sig = { a: this.sig.a, b: this.sig.b, d: this.sig.d };
    w.crumble = new Map(this.crumble); w.seen = new Set(this.seen); w.stirred = this.stirred;
    w.got = this.got; w.done = this.done; w.frame = this.frame; w.trail = this.trail.length ? this.trail.slice() : [];
    w.dead = this.dead; w.budDead = this.budDead; w.stray = this.stray; w.deaths = this.deaths;
    w.failed = this.failed; w.home = this.home; w.ev = []; w.buttons = this.buttons; w.lamps = this.lamps; w.lit = this.lit;
    return w;
  }

  on(c: string) { return this.sig[c] > 0; }
  protected emit(t: string, x: number, y: number, who?: number, s?: string) { this.ev.push({ t, x, y, who, s }); }

  // ---------------------------------------------------------------- what is solid
  cell(c: number, r: number): string {
    if (c < 0 || c >= this.cols) return "#";
    if (r < 0) return ".";
    if (r >= this.rows) return ".";
    return this.grid[r][c];
  }
  solidTile(c: number, r: number, who: number): boolean {   // who: 0 man, 1 buddy, 2 key
    const ch = this.cell(c, r);
    switch (ch) {
      case "#": case "_": case ">": case "<": return true;   // _ ice, > < belts
      case "A": case "B": case "D": return !this.on(CH[ch]);
      case "1": case "2": case "3": return this.on(CH[ch]);
      case "c": return (this.crumble.get(r * this.cols + c) ?? 0) >= 0;   // rotten boards: they hold until someone walks on them
      case "o": return who === 1;     // amber glass: only Buddy can touch it
      case "u": return who === 0;     // blue glass: only you can
      default: return false;
    }
  }
  thinTile(c: number, r: number, who: number): boolean {
    const ch = this.cell(c, r);
    if (ch === "-" || ch === "i") return true;   // i: you can't see it until someone has stood on it
    if (ch === "=") return who === 1;   // thin amber
    if (ch === "j") return who === 1 || (this.crumble.get(r * this.cols + c) ?? 0) > 0;   // j: it holds you for a moment after they stood on it
    return false;
  }
  hits(b: { w: number; h: number; id?: number }, x: number, y: number, who = b.id ?? 2): boolean {
    const c0 = Math.floor(x / T), c1 = Math.floor((x + b.w - 1 / 64) / T);
    const r0 = Math.floor(y / T), r1 = Math.floor((y + b.h - 1 / 64) / T);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (this.solidTile(c, r, who)) return true;
    return false;
  }
  other(b: Body): Body | null {
    const o = b.id === 0 ? this.bud : this.man;
    return o.ghost || b.ghost || this.mode === "follow" || this.budDead > 0 || this.dead > 0 ? null : o;
  }

  // ---------------------------------------------------------------- moving
  /** Move sideways, stopping at walls. Whoever stands on this body comes along. Returns the distance moved. */
  private moveX(b: Body, dx: number): number {
    if (!dx) return 0;
    const x0 = b.x;
    let nx = b.x + dx;
    if (this.level.duo && b.ground && (b.on === 0 || b.on === 1) && b.on !== b.id && this.hits(b, nx, b.y)) for (let q = 1; q <= 2; q++) if (!this.hits(b, nx, b.y - q) && !this.hits(b, b.x, b.y - q)) { b.y -= q; break; }   // from a head in a hole one deep you simply walk off: it is two pixels lower than the floor
    if (!b.ground && b.vy >= 0 && dx && this.hits(b, nx, b.y) && !this.hits(b, nx, b.y - PH.lip)) while (this.hits(b, nx, b.y)) b.y -= 1 / 64;   // the same for a solid corner
    if (this.hits(b, nx, b.y)) {
      nx = dx > 0 ? Math.floor((nx + b.w - 1 / 64) / T) * T - b.w : (Math.floor(nx / T) + 1) * T;
      if ((dx > 0 && nx < x0) || (dx < 0 && nx > x0) || this.hits(b, nx, b.y)) nx = x0;
      b.vx = 0;
    }
    b.x = nx;
    const moved = nx - x0, o = this.other(b);
    if (o && o.on === b.id && moved) { const v = o.vx; this.moveX(o, moved); o.vx = v; }
    return moved;
  }
  /** Move up: a rider is lifted too, and a rider's head on a ceiling stops the lifter. */
  private moveUp(b: Body, dy: number): boolean {
    let ny = b.y + dy;
    const o = this.other(b);
    const rider = o && o.on === b.id ? o : null;
    if (this.hits(b, b.x, ny)) {
      for (const n of [1, 2, 3, 4, 5]) for (const s of [1, -1])   // clipped a corner: slide around it
        if (!this.hits(b, b.x + s * n, ny) && !this.hits(b, b.x + s * n, b.y)) { b.x += s * n; b.y = ny; return true; }
      b.y = (Math.floor(ny / T) + 1) * T; b.vy = 0;
      if (rider) { rider.y = b.y - rider.h; }
      return false;
    }
    if (rider && this.hits(rider, rider.x, ny - rider.h)) { b.vy = 0; return false; }
    b.y = ny;
    if (rider) { rider.y = ny - rider.h; rider.vy = 0; }
    return true;
  }
  /** Where falling from feet y0 to y1 would be stopped: [feet, what] or null. */
  private floorUnder(b: Body, y0: number, y1: number): [number, number] | null {
    let best: [number, number] | null = null;
    const c0 = Math.floor(b.x / T), c1 = Math.floor((b.x + b.w - 1 / 64) / T);
    for (let r = Math.floor(y0 / T); r <= Math.floor(y1 / T); r++) {
      const top = r * T;
      if (top < y0 || top > y1) continue;
      for (let c = c0; c <= c1; c++)
        if (this.solidTile(c, r, b.id) || (this.thinTile(c, r, b.id) && !b.drop)) { best = [top, -1]; break; }
      if (best) break;
    }
    const cand = (top: number, id: number) => { if (top >= y0 && top <= y1 && (!best || top < best[0])) best = [top, id]; };
    this.plats.forEach((p, i) => { if (!b.drop && b.x + b.w > p.px && b.x < p.px + p.w * T) cand(p.py, 100 + i); });
    const o = this.other(b);
    if (o && !b.drop && b.x + b.w > o.x - PH.head && b.x < o.x + o.w + PH.head && o.on !== b.id) cand(o.y, o.id);   // a head is a little wider than it looks
    return best;
  }

  protected control(b: Body, inp: number) {
    const press = inp & ~b.prev;
    const dir = (inp & RIGHT ? 1 : 0) - (inp & LEFT ? 1 : 0);
    const ice = b.ground && this.under(b) === "_", grip = ice ? PH.ice : b.ground ? PH.friction : PH.airFriction;
    if (dir) {
      b.face = dir;
      const a = ice ? PH.iceAccel : b.ground ? PH.accel : PH.airAccel;
      if (b.vx * dir < 0) b.vx += dir * (a + grip);
      else b.vx += dir * a;
      if (Math.abs(b.vx) > PH.run) b.vx = Math.sign(b.vx) * PH.run;
    } else {
      const f = grip;
      b.vx = Math.abs(b.vx) <= f ? 0 : b.vx - Math.sign(b.vx) * f;
    }
    if (press & JUMP) b.buffer = PH.buffer; else if (b.buffer) b.buffer--;
    b.coyote = b.ground || b.air ? PH.coyote : Math.max(0, b.coyote - 1);   // you can also jump off the wind
    if (b.drop) b.drop--;
    if ((press & DOWN) && b.ground && this.standsOnThin(b)) { b.drop = 8; b.ground = false; b.on = -2; b.coyote = 0; }
    if (b.buffer && b.coyote) {
      b.vy = -PH.jump; b.buffer = 0; b.coyote = 0; b.ground = false; b.on = -2; b.rising = true;
      this.emit("jump", b.x + b.w / 2, b.y + b.h, b.id);
    }
    if (b.rising && b.vy < 0 && !(inp & JUMP)) { b.vy = Math.ceil(b.vy * 32) / 64; b.rising = false; }
    if (b.vy >= 0) b.rising = false;
    if (press & USE) { b.wave = 40; this.emit("wave", b.x + b.w / 2, b.y, b.id); }
    if (b.wave) b.wave--;
    b.prev = inp;
    // gravity: a little hang at the top of a held jump
    const g = b.vy < -0.5 ? PH.up : b.vy < 0.5 && (inp & JUMP) ? PH.hang : PH.down;
    b.vy = Math.min(PH.maxFall, b.vy + g);
    const air = this.windy(b);
    if (air) {   // it carries you to the top of its column and holds you there: no bobbing, so any moment is a good one to step off
      const c = Math.floor((b.x + b.w / 2) / T), mid = b.y + b.h / 2; let r = Math.floor(mid / T); while (this.blows(this.cell(c, r - 1))) r--;
      const lift = Math.min(PH.windMax, Math.floor(Math.max(0, mid - r * T - PH.hover) * 8) / 64);
      if (b.vy > -lift) b.vy = Math.max(-lift, b.vy - PH.wind);
    }
    if (air && !b.air) this.emit("wind", b.x + b.w / 2, b.y + b.h, b.id);
    b.air = air;
  }
  /** The tile this body stands on, under its middle ("" on a platform, a head or in the air). */
  under(b: Body): string { return b.on === -1 ? this.cell(Math.floor((b.x + b.w / 2) / T), Math.floor((b.y + b.h + 1) / T)) : ""; }
  /** Is the middle of this body in a wind that is blowing? */
  windy(b: Body): boolean { return this.blows(this.cell(Math.floor((b.x + b.w / 2) / T), Math.floor((b.y + b.h / 2) / T))); }
  blows(ch: string): boolean { return ch === "w" || (ch === "x" && this.on("a")) || (ch === "y" && this.on("b")); }
  standsOnThin(b: Body): boolean {
    if (b.on >= 0) return true;
    const r = Math.floor((b.y + b.h) / T);
    const c0 = Math.floor(b.x / T), c1 = Math.floor((b.x + b.w - 1 / 64) / T);
    let thin = false;
    for (let c = c0; c <= c1; c++) { if (this.solidTile(c, r, b.id)) return false; if (this.thinTile(c, r, b.id)) thin = true; }
    return thin;
  }

  protected physics(b: Body) {
    this.moveX(b, b.vx);
    const was = b.ground, vy0 = b.vy;
    if (b.vy < 0) { this.moveUp(b, b.vy); b.ground = false; b.on = -2; }
    else {
      const feet = b.y + b.h;
      let hit = this.floorUnder(b, feet - PH.lip, feet + b.vy);   // toes just under the edge still make it
      if (hit && hit[0] < feet && this.hits(b, b.x, hit[0] - b.h)) hit = this.floorUnder(b, feet, feet + b.vy);
      if (hit) {
        b.y = hit[0] - b.h; b.vy = 0; b.ground = true; b.on = hit[1];
        if (!was) this.emit("land", b.x + b.w / 2, b.y + b.h, b.id, vy0 > 3 ? "hard" : "soft");
      } else { b.y += b.vy; b.ground = false; b.on = -2; }
      const o = this.other(b);   // whoever rides comes down with him
      if (o && o.on === b.id && !this.hits(o, o.x, b.y - o.h) && Math.abs(o.y - (b.y - o.h)) < 8) o.y = b.y - o.h;
    }
    // springs sit in the lower half of their tile
    const cx = Math.floor((b.x + b.w / 2) / T), ry = Math.floor((b.y + b.h - 1) / T);
    if (b.vy >= 0 && this.cell(cx, ry) === "S" && b.y + b.h > ry * T + 8) {
      b.vy = -PH.spring; b.ground = false; b.on = -2; b.rising = false; b.coyote = 0;
      this.emit("spring", cx * T + 8, ry * T + 8, b.id);
    }
    if (b.ground && b.on === -1) {
      const r = Math.floor((b.y + b.h) / T);
      let firm = false;
      for (const x of [b.x + 1, b.x + b.w - 1]) {
        const c = Math.floor(x / T), i = r * this.cols + c, ch = this.cell(c, r);
        if (ch === "c" && !this.crumble.has(i) && (this.stirred || !this.level.duo)) { this.crumble.set(i, PH.crumble); this.emit("crack", c * T + 8, r * T); }
        if (ch === "j" && b.id === 1) { let q = c; while (this.cell(q - 1, r) === ch) q--; for (; this.cell(q, r) === ch; q++) this.crumble.set(r * this.cols + q, PH.trail); }
        if ((ch === "i" || ch === "j") && !this.seen.has(i)) {   // a foot on it shows all of it: you should know where to jump from
          let q = c; while (this.cell(q - 1, r) === ch) q--;
          for (; this.cell(q, r) === ch; q++) { this.seen.add(r * this.cols + q); this.emit("reveal", q * T + 8, r * T); }
        }
        if (ch === "#" || ch === "-" || ch === "_") firm = true;
      }
      if (firm && this.solidish(b)) { b.safeX = b.x; b.safeY = b.y; }
    }
  }
  /** Both feet on lasting ground and no spikes beside: a good place to come back to. */
  private solidish(b: Body): boolean {
    const r = Math.floor((b.y + b.h) / T);
    for (const x of [b.x, b.x + b.w - 1]) { const ch = this.cell(Math.floor(x / T), r); if (ch !== "#" && ch !== "-" && ch !== "_") return false; }
    const r2 = r - 1, c = Math.floor((b.x + b.w / 2) / T);
    return this.cell(c, r2) !== "^" && this.cell(c - 1, r2) !== "^" && this.cell(c + 1, r2) !== "^";
  }

  // ---------------------------------------------------------------- showing and copying
  private buddyKeys(manInput: number) {
    const press = manInput & ~this.man.prev;
    if (this.mode === "follow" || this.mode === "duo") return;
    if (press & WATCH) {
      if (this.mode === "watch") this.endWatch();
      else if (!this.dead) {
        const b = this.bud, m = this.man;
        this.emit("poof", b.x + 5, b.y + 8, 1);
        b.x = m.x; b.y = m.y; b.vx = b.vy = 0; b.face = m.face; b.ground = m.ground; b.on = m.on === 1 ? -2 : m.on; b.prev = 0;
        if (m.on === 1) { m.on = -2; }
        b.ghost = true; b.rising = false; b.buffer = 0; b.drop = 0;
        b.coyote = m.ground ? PH.coyote : 0;
        this.budDead = 0;
        this.mode = "watch"; this.rec = []; this.firm = 0;
        this.emit("watch", b.x + 5, b.y);
      }
    } else if (press & GO) {
      if (this.mode === "watch") { this.endWatch(); this.start(); }
      else if (this.mode === "go") { this.mode = "wait"; this.emit("stop", this.bud.x + 5, this.bud.y); }
      else if (!this.budDead) this.start();
    }
  }
  private endWatch() {
    this.mode = "wait"; this.bud.ghost = false;
    // no dead air: he starts when you started and stops when you stopped
    let a = 0, z = this.rec.length;
    while (a < z && !this.rec[a]) a++;
    while (z > a && !this.rec[z - 1]) z--;
    if (z > a) { this.tape = this.rec.slice(a, z); this.own = false; this.emit("learned", this.bud.x + 5, this.bud.y); }
    else this.emit("here", this.bud.x + 5, this.bud.y);
    this.rec = [];
  }
  private start() {
    if (!this.tape.length) { this.emit("shrug", this.bud.x + 5, this.bud.y); return; }
    this.mode = "go"; this.pos = 0; this.loops++;
    this.startX = this.bud.x; this.startY = this.bud.y;
    this.bud.prev = 0;
    this.flip = this.atMirror(this.bud);
    this.emit(this.flip ? "mirror" : "go", this.bud.x + 5, this.bud.y);
  }
  /** In front of a mirror he does your moves the other way round. */
  atMirror(b: Body): boolean {
    const x = b.x + b.w / 2, r = Math.floor((b.y + b.h / 2) / T), c = Math.floor(x / T);
    for (const q of [c - 1, c, c + 1]) if (this.cell(q, r) === "m" && Math.abs(x - q * T - T / 2) <= PH.mirror) return true;   // as wide as the frame looks, and a little more
    return false;
  }
  /** Nobody dies here: whoever falls is caught by the other and carried back. */
  private caught(b: Body) {
    if (this.mode === "duo") { if (this.failed < 0) { this.failed = b.id; this.deaths++; this.emit("caught", b.x + b.w / 2, b.y + b.h / 2, b.id); } return; }
    this.emit("caught", b.x + b.w / 2, b.y + b.h / 2, b.id);
    if (b.id === 0) {
      this.deaths++; this.dead = CARRY;
      if (this.mode === "watch") { this.rec.length = Math.min(this.rec.length, this.firm); this.endWatch(); }   // they learn it up to where you last stood
    } else { this.budDead = CARRY; if (this.mode === "go") this.mode = "wait"; }
  }

  // ---------------------------------------------------------------- one frame
  step(input: number, second = -1) {   // second: with two players, the keys of the other one
    this.ev = [];
    if (this.done || this.failed >= 0) return;
    if (input || second > 0 || this.frame >= 90) this.stirred = true;
    this.frame++; if (this.frame + this.before > 900 && !this.tape.length) this.slow = true;
    const man = this.man, bud = this.bud;

    const load = (i: number) => [man, bud].reduce((n, b) => n + (!b.ghost && b.ground && b.on === 100 + i ? 1 + (this.other(b)?.on === b.id ? 1 : 0) : 0), 0);
    const loads = this.plats.map((p, i) => p.pan === undefined ? 0 : load(i));
    this.plats.forEach((p, i) => { if (p.pan === undefined) return;   // the scales: whoever is heavier goes down, and the other pan up
      const want = Math.sign(loads[i] - loads[p.pan]) * p.dy * T; p.off += Math.sign(want - p.off) * Math.min(PH.scale, Math.abs(want - p.off));
      const ny = p.y * T + p.off; p.ox = 0; p.oy = ny - p.py; p.py = ny; });
    for (const p of this.plats) {
      if (p.pan !== undefined) continue;
      if (!p.sig) p.t++; else p.t = Math.max(0, Math.min(p.period / 2, p.t + (this.on(p.sig) ? 1 : -1)));   // a lift with a button goes there while it is held, and comes home when it isn't
      // smooth back and forth, snapped to 1/64 so replays stay exact
      const k = (1 - Math.cos((p.t / p.period) * Math.PI * 2)) / 2;
      const nx = Math.round((p.x + p.dx * k) * T * 64) / 64, ny = Math.round((p.y + p.dy * k) * T * 64) / 64;
      p.ox = nx - p.px; p.oy = ny - p.py; p.px = nx; p.py = ny;
    }
    for (const b of [bud, man]) if (b.on >= 100 && b.ground) {
      const p = this.plats[b.on - 100];
      const v = b.vx; this.moveX(b, p.ox); b.vx = v;
      const ny = p.py - b.h;
      if (!this.hits(b, b.x, ny)) b.y = ny;
    }

    for (const b of [bud, man]) if ((this.stirred || !this.level.duo) && b.ground && b.on === -1 && !(b.id ? this.budDead : this.dead)) {   // the belts carry whoever stands on them
      let ch = this.under(b); if (this.level.duo && !ch.trim().replace(".", "")) { const r = Math.floor((b.y + b.h + 1) / T); ch = [b.x, b.x + b.w - 1].map(x => this.cell(Math.floor(x / T), r)).find(q => q === ">" || q === "<") ?? ch; }   // one foot is enough
      if (ch === ">" || ch === "<") { const v = b.vx; this.moveX(b, ch === ">" ? PH.belt : -PH.belt); b.vx = v; }
    }

    if (this.dead) {
      if (--this.dead === 0) {
        man.x = man.safeX; man.y = man.safeY; man.vx = man.vy = 0; man.ground = true; man.on = -1; man.buffer = 0;
        this.emit("back", man.x + 5, man.y + 7, 0);
      }
      man.prev = input;
    }
    if (this.budDead && this.level.glass) { this.startX = bud.safeX; this.startY = bud.safeY; }
    else if (this.budDead && this.mode === "follow") { this.startX = man.x; this.startY = man.y; }   // carried to where you are now
    if (this.budDead && --this.budDead === 0) {
      bud.x = this.startX; bud.y = this.startY; bud.vx = bud.vy = 0; bud.ground = false; bud.on = -2;
      this.trail = []; this.emit("back", bud.x + 5, bud.y + 7, 1);
    }

    if (!this.dead) this.buddyKeys(input);
    const moves = this.dead ? 0 : input & MOVES;

    // Buddy
    let first = false;
    if (this.mode === "duo") {
      const d = this.level.duo!; let k = moves;
      if (d === "echo") { this.trail.push(moves); k = this.trail.length > (this.level.delay ?? 45) ? this.trail.shift()! : 0; }
      if (second >= 0) k = second & MOVES;
      if (man.y < bud.y - 8) { this.control(man, input & MOVES); this.physics(man); first = true; }   // whoever is higher moves first: then a jump from a head is the same for both
      this.control(bud, d === "turned" ? turned(k) : k); this.physics(bud);
    } else if (this.mode === "watch") {
      if (man.ground) this.firm = this.rec.length;
      if (!moves && !this.rec.length) { /* standing before the first move is cut off anyway: waiting for a platform must not use up the lesson */ } else if (this.rec.length < PH.tapeMax) this.rec.push(moves); else this.endWatch();
      if (bud.on >= 100 || !bud.ground) { bud.vy = Math.min(PH.maxFall, bud.vy + PH.down); this.physics(bud); }
    } else if (this.mode === "follow" && !this.budDead) {
      // your twin can't always keep up by copying; if they are left somewhere else, they are carried to you
      this.stray = !this.level.glass && man.ground && !this.dead && (Math.abs(bud.y - man.y) > 20 || Math.abs(bud.x - man.x) > 72) ? this.stray + 1 : 0;
      if (this.stray > 75) { this.stray = 0; this.caught(bud); }
      if (!this.level.glass) this.trail.push(moves);
      this.control(bud, this.level.glass ? turned(moves) : this.trail.length > 26 ? this.trail.shift()! : 0);
      this.physics(bud);
    } else if (!this.budDead) {
      let k = 0;
      if (this.mode === "go") {
        k = this.tape[this.pos++];
        if (this.flip) k = turned(k);
        if (this.pos >= this.tape.length) { this.mode = "wait"; this.emit("finish", bud.x + 5, bud.y); }
      }
      this.control(bud, k); this.physics(bud);
    }
    // You
    if (!this.dead && !first) { this.control(man, input & (MOVES | WATCH | GO)); this.physics(man); }

    // crumbling floors
    for (const [i, t] of this.crumble) {
      if (t > 1) this.crumble.set(i, t - 1);
      else if (t === 1) { if (this.cell(i % this.cols, Math.floor(i / this.cols)) === "c") this.crumble.set(i, -(this.level.gap ?? PH.rotten)); else this.crumble.delete(i); this.emit("crumble", (i % this.cols) * T + 8, Math.floor(i / this.cols) * T + 4); }
      else if (t < -1) this.crumble.set(i, t + 1);
      else if (![this.man, this.bud].some(b => b.x + b.w > (i % this.cols) * T && b.x < (i % this.cols + 1) * T && b.y + b.h > Math.floor(i / this.cols) * T && b.y < Math.floor(i / this.cols + 1) * T)) this.crumble.delete(i);   // never into somebody
    }

    // buttons
    for (const c of ["a", "b", "d"]) {
      const was = this.on(c);
      if (this.sig[c]) this.sig[c]--;
      for (const bt of this.buttons) if (bt.c === c && this.pressed(bt)) { this.sig[c] = this.level.linger ?? PH.gateHold; break; }
      if (!this.sig[c] && was && this.someoneIn(c)) this.sig[c] = 1;   // never close on someone
      if (this.on(c) !== was) this.emit(this.on(c) ? "press" : "release", 0, 0, undefined, c);
    }

    if (!this.level.roof) this.lamps.forEach((l, i) => { if (this.lit & 1 << i || this.dead || this.budDead || bud.ghost || !man.ground || !bud.ground) return;
      if ([man, bud].every(b => Math.abs(b.x + 5 - l.x * T - 8) < 30 && Math.abs(b.y - l.y * T) < 14)) { this.lit |= 1 << i; this.emit("lamp", l.x * T + 8, l.y * T); } });
    this.home = 0;
    for (const b of [man, bud]) {
      if (b.ghost || (b.id === 0 ? this.dead : this.budDead)) continue;
      if (b.y > this.rows * T + 4 || this.onSpikes(b)) {
        if (b.id === 1 && this.mode === "follow") this.stray = 0;
        this.caught(b);
        continue;
      }
      const c0 = Math.floor(b.x / T), c1 = Math.floor((b.x + b.w - 1) / T), r0 = Math.floor(b.y / T), r1 = Math.floor((b.y + b.h - 1) / T);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const ch = this.cell(c, r);
        if (ch === "*" && !this.got && (b.id === 0 || !this.level.lead)) { this.got = true; this.emit("memory", c * T + 8, r * T + 8, b.id); }
        if (ch === "f" && !this.got) { this.got = true; this.emit("light", c * T + 8, r * T + 8, b.id); }   // a firefly, on the night climb
        if (ch === "E" && this.mode === "duo") { if (b.ground) this.home |= b.id + 1; }
        else if (ch === "E" && b.id === 0 && b.ground) { this.done = true; this.emit("exit", c * T + 8, r * T + 8); }
      }
    }
    if (this.home === 3) { this.done = true; this.emit("exit", man.x + 5, man.y + 7); }
  }
  pressed(bt: { x: number; y: number }): boolean {
    const x = bt.x * T, y = bt.y * T + T - 4;   // a foot anywhere on the tile will do; a head from below, through thin glass, will not
    for (const b of [this.man, this.bud]) {
      if (b.ghost || (b.id === 0 ? this.dead : this.budDead) || (b.id === 1 && this.mode === "follow" && !this.level.glass)) continue;
      if (b.x + b.w > x && b.x < x + T && b.y + b.h > y && b.y + b.h <= y + 4.5) return true;
    }
    return false;
  }
  private someoneIn(c: string): boolean {
    for (const b of [this.man, this.bud]) {
      if (b.ghost) continue;
      const c0 = Math.floor(b.x / T), c1 = Math.floor((b.x + b.w - 1 / 64) / T), r0 = Math.floor(b.y / T), r1 = Math.floor((b.y + b.h - 1 / 64) / T);
      for (let r = r0; r <= r1; r++) for (let q = c0; q <= c1; q++) { const ch = this.cell(q, r); if ("ABD".includes(ch) && CH[ch] === c) return true; }
    }
    return false;
  }
  protected onSpikes(b: Body): boolean {
    const r = Math.floor((b.y + b.h - 1) / T);
    for (let c = Math.floor((b.x + 2) / T); c <= Math.floor((b.x + b.w - 3) / T); c++)
      if (this.cell(c, r) === "^" && b.y + b.h > r * T + 7) return true;
    return false;
  }

  /** Where Buddy would go if you said "go" now: a point every few frames, from a copy of the world. */
  preview(): { x: number; y: number }[] {
    if (!this.tape.length || this.mode !== "wait" || this.budDead) return [];
    const w = this.clone(), out: { x: number; y: number }[] = [];
    w.man.prev = 0;
    w.step(GO);
    for (let i = 0; i < this.tape.length + 300; i++) {
      w.step(0);
      if (w.budDead) { out.push({ x: w.bud.x + 5, y: w.bud.y + 7 }); break; }
      if (i % 5 === 0) out.push({ x: w.bud.x + 5, y: w.bud.y + 7 });
      if (w.mode === "wait" && w.bud.ground && w.bud.vx === 0 && !"<>".includes(w.under(w.bud) || ".") || i > this.tape.length + 50 && !w.bud.ground) break;
    }
    out.push({ x: w.bud.x + 5, y: w.bud.y + 7 });
    return out;
  }
}
