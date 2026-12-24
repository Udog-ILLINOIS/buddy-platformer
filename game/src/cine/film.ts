// The projector: shots with a camera, a set, players who move from pose to pose, words and sounds.
// Bodies move on fours (15 poses a second, like the drawn figures in the rooms); faces, rain and light on twos.
import { Fb, mix, bayer, text, textC, textW, type Col } from "../gfx.ts";
import { R3, v, type V, type Cam, type Look3 } from "./r3.ts";
import { notesFor } from "./score.ts";
import { Actor, GROWN, REST, type Pose3, type Mouth } from "./actor.ts";

export const FW = 384, FH = 216, BAR = 18, INK = 0x1a1220;
export type Ease = "io" | "out" | "in" | "back" | "lin";
export const ease = (k: number, e: Ease = "io"): number => { k = Math.max(0, Math.min(1, k)); return e === "lin" ? k : e === "out" ? 1 - (1 - k) ** 3 : e === "in" ? k * k * k : e === "back" ? 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2 : k * k * (3 - 2 * k); };
/** A number over time: [[time, value], [time, value, ease into it]...] */
export const K = (t: number, ...ks: [number, number, Ease?][]): number => { if (t <= ks[0][0]) return ks[0][1]; for (let i = 1; i < ks.length; i++) if (t < ks[i][0]) return ks[i - 1][1] + (ks[i][1] - ks[i - 1][1]) * ease((t - ks[i - 1][0]) / (ks[i][0] - ks[i - 1][0]), ks[i][2]); return ks[ks.length - 1][1]; };

/** Be in this pose at time t, having moved into it for d seconds. */
export interface Key extends Partial<Omit<Pose3, "mouth">> { t: number; d?: number; e?: Ease; mouth?: Mouth }
export interface Walk { t0: number; t1: number; from: V; to: V; step?: number }
export interface Hop { t: number; h: number; dx?: number }          // t: the moment the feet leave the ground
export interface Part { who: 0 | 1; mem?: number; grown?: boolean; small?: boolean; at: V; yaw: number; keys: Key[]; walks?: Walk[]; hops?: Hop[]; blinks?: number[]; wind?: V | ((t: number) => V); breath?: number; still?: boolean; hang?: boolean }   // hang: feet over an edge
export interface Say { t: number; d: number; who: 0 | 1; s: string; x?: number; y?: number }
export interface Shot { /** Seen from the other side: left and right change places. */ reverse?: boolean;
  name: string; why: string; dur: number; cam: Cam | ((t: number) => Cam); look: Look3 | ((t: number) => Look3); around?: [V, number];
  sky: (fb: Fb, t: number) => void; set: (r: R3) => void; live?: (r: R3, t: number, f: Film) => void; cast?: Part[]; over?: (fb: Fb, t: number, r: R3, f: Film) => void;
  say?: Say[]; snd?: [number, string, number?][]; from?: "cut" | "fade"; flat?: boolean;
}
const G = 11;                                             // gravity, in body units
const LEAD: Partial<Record<keyof Pose3, number>> = { lx: 0.13, ly: 0.13, brow: 0.08, hy: 0.05, hp: 0.05, hr: 0.03, twist: 0, lean: 0, roll: 0, L: -0.04, R: -0.09 };   // eyes first, then the head, the hands last

/** From one place to another round the shoulder: hands move in arcs, not along a ruler. */
const arc = (a: V, b: V, e: number): V => { const q = v.lerp(a, b, e), l = v.len(q), L = v.len(a) + (v.len(b) - v.len(a)) * e; return l < 0.05 ? q : v.mul(q, 1 + (L / l - 1) * 0.8); };
export function poseAt(p: Part, t: number): Pose3 {
  const first = p.walks?.[0], fd = first && v.sub(first.to, first.from), yaw0 = fd && first.t0 < 1.5 ? Math.atan2(fd[0], fd[2]) : p.yaw;   // whoever is about to walk already faces the way they go; later walks need a turn first
  const o: Pose3 = { ...REST, p: p.at, yaw: yaw0 }, num = o as unknown as Record<string, unknown>;
  for (const c of Object.keys(REST) as (keyof Pose3)[]) {
    const tt = t + (LEAD[c] ?? 0); let cur: unknown = num[c];
    for (const k of p.keys) { const to = k[c]; if (to === undefined) continue; const d = k.d ?? 0.35; if (tt >= k.t) cur = to; else if (tt > k.t - d) { const e = ease((tt - k.t + d) / d, k.e); cur = c === "mouth" ? (e > 0.5 ? to : cur) : Array.isArray(to) ? arc(cur as V, to as V, e) : (cur as number) + ((to as number) - (cur as number)) * e; } }
    num[c] = cur;
  }
  if (!p.still) { const b = Math.sin((t * 0.3 + p.who * 0.37) * 6.283); o.sq += b * 0.03 * (p.breath ?? 1); o.hp += b * 0.012; const w = Math.sin(t * 1.15 + p.who * 2.4), u = Math.sin(t * 0.83 + 1 + p.who * 1.7); o.roll += 0.022 * w; o.twist += 0.03 * u; o.hy += 0.03 * Math.sin(t * 0.7 + p.who * 3); o.hr += 0.02 * u; o.L = v.add(o.L, [0.012 * b, 0.02 * b, 0.008 * u]); o.R = v.add(o.R, [0.012 * b, 0.02 * b, 0.008 * u]); }   // nobody ever stands quite still
  // turning on the spot takes two small steps: left foot, then right
  { let y0 = yaw0; for (const k of p.keys) { if (k.yaw === undefined) continue; const d = k.d ?? 0.35, q = (t - k.t + d) / d, dy = k.yaw - y0; if (q > 0 && q < 1 && Math.abs(dy) > 0.12) for (const [c, a] of [["fL", q * 2], ["fR", q * 2 - 1]] as const) { const e = ease(a), s = c === "fL" ? 1 : -1, r = y0 + dy * e - o.yaw, f = o[c], x = f[0] * s, z = f[2]; o[c] = [(x * Math.cos(r) + z * Math.sin(r)) * s, f[1] + (a > 0 && a < 1 ? Math.sin(a * Math.PI) * 0.05 : 0), z * Math.cos(r) - x * Math.sin(r)]; } y0 = k.yaw; } }
  for (const w of p.walks ?? []) {
    const D = v.len(v.sub(w.to, w.from)); if (t < w.t0 || D < 0.01) continue; const u = v.norm(v.sub(w.to, w.from)), yaw = Math.atan2(u[0], u[2]);
    if (t >= w.t1) { o.p = v.add(w.to, [0, o.p[1] - p.at[1], 0]); continue; }
    const n = Math.max(1, Math.round(D / (w.step ?? 0.34))), l = D / n, k = (t - w.t0) / (w.t1 - w.t0), q = (k + 0.06 * Math.sin(k * 6.283) * -1) * (n + 1), i = Math.min(n, Math.floor(q)), f = q - i, along = l * (q < 1 ? q * q / 2 : q > n ? n - (n + 1 - q) ** 2 / 2 : q - 0.5);   // the body stays midway between the feet
    const planted = (foot: number, step: number) => { let a = 0; for (let j = 0; j < step; j++) if (j % 2 === foot) a = Math.min(D, (j + 1) * l); return a; };
    const g = f * f * (3 - 2 * f), pos = [0, 1].map(foot => i % 2 === foot ? planted(foot, i) + (Math.min(D, (i + 1) * l) - planted(foot, i)) * g : planted(foot, i)), up = Math.sin(f * Math.PI);
    o.p = [w.from[0] + u[0] * along, w.from[1] + u[1] * along, w.from[2] + u[2] * along]; if (w !== first) o.yaw = yaw; const side = [0.11, 0.11], off = yaw - o.yaw;
    o.fL = [side[0], i % 2 === 0 ? up * 0.075 : 0, pos[0] - along]; o.fR = [side[1], i % 2 === 1 ? up * 0.075 : 0, pos[1] - along]; o.tL = i % 2 === 0 ? 0.35 * Math.sin(f * 3.6 + 0.3) : 0; o.tR = i % 2 === 1 ? 0.35 * Math.sin(f * 3.6 + 0.3) : 0;
    for (const [c, tc] of [["fL", "tL"], ["fR", "tR"]] as const) { const back = -o[c][2] - 0.14; if (back > 0 && o[c][1] < 0.02) { o[c] = [o[c][0], o[c][1] + back * 0.42, o[c][2] + back * 0.12]; o[tc] = Math.max(o[tc], back * 2.6); } }   // the heel comes up before the foot does
    if (Math.abs(off) > 0.02) for (const [c, sd] of [["fL", 1], ["fR", -1]] as const) { const z = o[c][2]; o[c] = [o[c][0] + Math.sin(off) * z * sd, o[c][1], Math.cos(off) * z]; }   // stepping sideways: the feet go where the body goes, the face stays where it looks
    const amp = Math.min(1, q * 1.2, (n + 1 - q) * 1.2); o.hip += (0.05 - up * 0.045) * amp; const s = (i % 2 ? 1 : -1) * Math.cos(f * Math.PI) * amp; o.L = v.add(o.L, [0, 0.02, s * 0.12]); o.R = v.add(o.R, [0, 0.02, -s * 0.12]); o.twist += s * 0.09; o.lean += 0.05 * amp; o.roll += (i % 2 ? -1 : 1) * up * 0.03;
  }
  for (const h of p.hops ?? []) {
    const air = 2 * Math.sqrt(2 * h.h / G), a = t - h.t, dn = a - air; if (a < -0.24 || dn > 0.44) continue;
    if (a < 0) { const k = K(a, [-0.24, 0], [-0.07, 1], [0, 0.1, "in"]); o.hip += 0.13 * k; o.lean += 0.14 * k; o.L = v.add(o.L, [0.05 * k, 0.02, -0.16 * k]); o.R = v.add(o.R, [0.05 * k, 0.02, -0.14 * k]); }
    else if (dn < 0) { const y = Math.sqrt(2 * G * h.h) * a - G * a * a / 2; o.p = v.add(o.p, [0, y, 0]); const m = Math.sin(a / air * Math.PI); o.sq -= 0.1 * m; o.fL = v.add(o.fL, [0, 0.05 * m, 0.05 * m]); o.fR = v.add(o.fR, [0, 0.09 * m, -0.04 * m]); o.tL += 0.4 * m; o.tR += 0.6 * m; o.L = v.add(o.L, [0.18 * m, 0.22 * m, 0]); o.R = v.add(o.R, [0.20 * m, 0.18 * m, 0]); }
    else { const k = K(dn, [0, 0], [0.05, 1, "out"], [0.12, 1], [0.44, 0]); o.hip += 0.14 * k; o.sq += 0.12 * k; o.lean += 0.10 * k; o.L = v.add(o.L, [0.06 * k, 0.05 * k, 0]); o.R = v.add(o.R, [0.06 * k, 0.05 * k, 0]); }
  }
  // blinks: shut fast, open slower; 7 frames of 30
  const own = p.blinks ?? [0, 1, 2, 3, 4].map(i => 1.1 + p.who * 0.9 + i * 3.1 + ((i * 7 + p.who * 3) % 5) * 0.23);
  for (const b of own) { const a = t - b; if (a > 0 && a < 0.24) o.open = Math.min(o.open, a < 0.07 ? 1 - a / 0.07 : a < 0.12 ? 0.05 : (a - 0.12) / 0.12); }
  return o;
}

/** Every footfall and landing of a player in this shot: when, and where. */
export function falls(p: Part, dur: number): { t: number; foot: 0 | 1 | 2 }[] {
  const o: { t: number; foot: 0 | 1 | 2 }[] = [];
  for (const w of p.walks ?? []) { const D = v.len(v.sub(w.to, w.from)), n = Math.max(1, Math.round(D / (w.step ?? 0.34))); let last = 0; for (let t = w.t0; t <= w.t1 + 1e-6; t += 1 / 120) { const k = (t - w.t0) / (w.t1 - w.t0), q = Math.floor((k - 0.06 * Math.sin(k * 6.283)) * (n + 1) + 1e-6); if (q > last) { o.push({ t, foot: (last % 2) as 0 | 1 }); last = q; } } }
  for (const h of p.hops ?? []) o.push({ t: h.t + 2 * Math.sqrt(2 * h.h / G), foot: 2 });
  return o.filter(f => f.t > 0 && f.t < dur);
}
export class Film {
  shots: Shot[]; r = new R3(FW, FH); fb = new Fb(FW, FH, 0); i = -1; t = 0; frame = 0; actors: Actor[] = []; done = false;   // t: ticks of 1/60 s inside the shot
  /** k is a sound, or "@voice 69" for a note of the score. */
  onSound: (k: string, vol?: number) => void = () => {}; name: string; ends: number[] = [];
  private locked = false; private drawn = -1; private cues: [number, string, number][] = [];
  constructor(shots: Shot[], name = "") { this.shots = shots; this.name = name; let a = 0; for (const s of shots) this.ends.push(a += Math.round(s.dur * 60)); this.go(0); }
  get length() { return this.ends[this.ends.length - 1]; }
  get shot() { return this.shots[this.i]; }
  go(i: number) {
    this.i = i; this.t = 0; const s = this.shot;
    this.cues = [...(s.snd ?? []).map(([a, k, q]): [number, string, number] => [a, k, q ?? 1]), ...(s.cast ?? []).flatMap(c => falls(c, s.dur).map((f): [number, string, number] => [f.t, f.foot === 2 ? "land" : "step", c.who ? 0.7 : 1])), ...notesFor(this.name, s.name).map((n): [number, string, number] => [n.t, `@${n.voice} ${n.m}`, n.vol])]; this.actors = (s.cast ?? []).map(c => new Actor(c.who, c.mem ?? 0, c.grown ? GROWN[c.who] : undefined)); (s.cast ?? []).forEach((c, i) => { if (c.small) { this.actors[i].tk = 0.72; this.actors[i].lk = 0.74; } }); this.pose(0, 0);
    this.locked = typeof s.cam !== "function"; this.drawn = -1; if (this.locked) this.ground(0);
  }
  private wind(c: Part, t: number): V { return !c.wind ? [0, 0, 0] : typeof c.wind === "function" ? c.wind(t) : c.wind; }
  private pose(t: number, dt: number) { (this.shot.cast ?? []).forEach((c, i) => { const a = this.actors[i], p = a.spring(poseAt(c, t + 0.05), dt); a.wind = this.wind(c, t); if (dt === 0 || this.t % 4 === 0) { const q = poseAt(c, t); this.held[i] = { ...p, p: q.p, yaw: q.yaw, hip: q.hip, sq: q.sq, fL: q.fL, fR: q.fR, tL: q.tL, tR: q.tR }; } a.set(this.held[i], dt); }); }
  private held: Pose3[] = [];   // what is on screen until the next fourth tick
  private ground(t: number) { const s = this.shot; if (s.flat) return; this.r.aim(typeof s.cam === "function" ? s.cam(t) : s.cam); const [c, z] = s.around ?? [[0, 1, 0] as V, 5]; this.r.begin(typeof s.look === "function" ? s.look(t) : s.look, c, z); s.set(this.r); if (this.locked) this.r.keep(); }
  /** One sixtieth of a second. */
  tick() {
    if (this.done) return; this.frame++; this.t++; const s = this.shot, t = this.t / 60;
    for (const [at, k, vol] of this.cues) if (Math.round(at * 60) === this.t - 1) this.onSound(k, vol);
    if (this.t >= Math.round(s.dur * 60)) { if (this.i + 1 >= this.shots.length) { this.done = true; return; } this.go(this.i + 1); return; }
    this.pose(t, 1 / 60);
  }
  draw(): Fb {
    const s = this.shot, half = Math.floor(this.t / 2), t = half * 2 / 60, fb = this.fb; if (half === this.drawn) return fb; this.drawn = half; s.sky(fb, t);
    if (!s.flat) {
      if (this.locked) { this.r.again(); if (typeof s.look === "function") this.r.look = s.look(Math.round(t * 10) / 10); } else this.ground(t);   // lamps may change over a kept room (ten steps a second: nobody sees more), the sun may not
      s.live?.(this.r, t, this); for (const a of this.actors) a.draw(this.r); this.r.shade(fb, INK);
      (s.cast ?? []).forEach((c, i) => { const now = poseAt(c, t), a = this.actors[i], keep = a.pose; a.pose = { ...keep, open: now.open, lx: now.lx, ly: now.ly, brow: now.brow, mouth: now.mouth }; a.face(this.r, fb); a.pose = keep; });
    }
    s.over?.(fb, t, this.r, this);
    fb.rect(0, 0, FW, BAR, 0x0a0810); fb.rect(0, FH - BAR, FW, BAR, 0x0a0810);
    for (const q of s.say ?? []) if (t >= q.t && t < q.t + q.d) this.bubble(q);
    if (s.from === "fade" && t < 0.7) this.veil(1 - t / 0.7); if (this.i === this.shots.length - 1 && t > s.dur - 0.9) this.veil((t - s.dur + 0.9) / 0.85);
    return fb;
  }
  veil(k: number) { const p = this.fb.p; for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) if (bayer(x, y) < k * 1.05) p[y * FW + x] = 0x0a0810; }
  private bubble(q: Say) {
    const a = this.actors[(this.shot.cast ?? []).findIndex(c => c.who === q.who)], h = a ? this.r.project(v.add(a.head.o, [0, 0.62, 0])) : [FW / 2, 60, 1], fb = this.fb;
    const w = textW(q.s) + 12, x = Math.max(8, Math.min(FW - 8 - w, Math.round(q.x ?? h[0] - w / 2))), y = Math.max(BAR + 5, Math.round(q.y ?? h[1] - 16)), c = q.who ? 0xffe2bc : 0xd8ecff, tx = Math.max(x + 6, Math.min(x + w - 7, Math.round(h[0])));
    fb.rect(x - 1, y - 1, w + 2, 15, INK); fb.rect(x, y, w, 13, c); text(fb, q.s, x + 6, y + 4, INK); fb.rect(tx - 2, y + 13, 5, 2, INK); fb.rect(tx - 1, y + 12, 3, 2, c); fb.set(tx, y + 14, c); fb.set(tx, y + 15, INK);
  }
}
/** Painted sky: a few flat bands with a dithered edge, stars, a moon. */
export function sky(fb: Fb, bands: Col[], o: { stars?: number; t?: number; horizon?: number } = {}) {
  const H = o.horizon ?? FH, n = bands.length; for (let y = 0; y < fb.h; y++) for (let x = 0; x < fb.w; x++) fb.p[y * fb.w + x] = bands[Math.max(0, Math.min(n - 1, Math.floor(y / H * n + (bayer(x, y) - 0.5) * 0.6)))];
  for (let i = 0; i < (o.stars ?? 0); i++) { const h = (a: number) => { const q = Math.sin(i * 12.9898 + a * 78.233) * 43758.5453; return q - Math.floor(q); }, tw = Math.floor((o.t ?? 0) * 1.4 + h(4) * 9) % 7 === 0; fb.blend(Math.floor(h(1) * fb.w), Math.floor(h(2) * H * 0.75), 0xffffff, (0.3 + h(3) * 0.6) * (tw ? 0.45 : 1)); }
}
export { mix, textC };
