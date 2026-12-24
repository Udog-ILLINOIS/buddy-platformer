// The night climb's floors. Ideas are pieces made by hand; chance only chooses, measures and chains them.
// Every piece writes down its own solution while it is built, so the tests can prove that each floor works.
import type { Room } from "./levels.ts";

/** A floor: also what it is made of, how long the shortest way takes (seconds), a hint, and the way that fetches the firefly. */
export interface Floor extends Room { kind: string; ideas: string[]; par: number; hint: string; bright?: string; swarm?: boolean }
type Bare = Omit<Floor, "id" | "zone" | "kind">;
type Rand = (a: number, b: number) => number;

export function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const between = (r: () => number): Rand => (a, b) => a + Math.floor(r() * (b - a + 1));

const W = 24, H = 14;
/** A room being built. You walk along `u` = 1..22, which is left to right, or right to left when `back`. */
class Build {
  g: string[][] = Array.from({ length: H }, (_, r) => Array.from({ length: W }, (_, c) => (r === 0 || r === H - 1 || c === 0 || c === W - 1 ? "#" : ".")));
  back = false; u = 2; y = 12; top = 1; base = 13; end = 22;   // y: the row you stand in; top: highest free row; base: the row of lasting floor
  s: string[] = []; ideas: string[] = []; letters = ["a", "b", "d"]; slack = 0; plats: NonNullable<Room["plats"]> = [];
  n: Rand;
  constructor(n: Rand) { this.n = n; }
  col(u: number) { return this.back ? W - 1 - u : u; }
  put(u: number, y: number, ch: string) { if (y > 0 && y < H && u > 0 && u < W - 1) this.g[y][this.col(u)] = ch; }
  box(u0: number, y0: number, u1: number, y1: number, ch: string) { for (let y = y0; y <= y1; y++) for (let u = u0; u <= u1; u++) this.put(u, y, ch); }
  at(u: number, y = this.y) { return `${this.col(u)},${y}`; }
  say(...s: string[]) { this.s.push(...s); }
  /** The floor from column u on is `k` higher (or lower). */
  rise(u: number, k: number) { this.y -= k; if (k > 0) this.box(u, this.y + 1, 22, this.base - 1, "#"); else this.box(u, this.y + k + 1, 22, this.y, "."); }
  hole(u0: number, u1: number, ch = ".") { this.box(u0, this.y + 1, u1, this.base, "."); for (let u = u0; u <= u1; u++) this.put(u, this.y + 1, ch); }
  gate(u: number, letter: string) { this.box(u, this.top, u, this.y - 3, "#"); this.box(u, this.y - 2, u, this.y, letter.toUpperCase()); }
  take(max: number) { const k = Math.min(max, this.n(0, Math.max(0, this.slack))); this.slack -= k; return k; }
}

interface Piece { name: string; w: number; from: number; sig?: number; first?: boolean; ok?: (b: Build) => boolean; hint: string; make: (b: Build) => void }
// Someone has to stay on a button. You could call your twin onto any button you can reach yourself, and nobody would learn anything:
// so every button here is where only they can go, and only by doing what you did. (test/endless-kinds.ts proves it.)
/** Five places for a button. Each returns the first column where something can be opened by it. */
const HOW: Record<string, { name: string; w: number; from: number; first?: boolean; ok?: (b: Build) => boolean; hint: string; make: (b: Build, letter: string) => number }> = {
  under: { name: "Under the floor", w: 8, from: 0, ok: b => b.y <= 9 && b.base === 13, hint: "blue glass holds you, not your twin. start showing on the glass, and walk until you stand above the button.", make: (b, i) => {
    const x = b.u + 1 + b.take(2), k = x + 4 + b.take(3); b.box(x, b.y + 1, x + 2, b.y + 1, "u"); b.box(x - 1, b.y + 2, k + 1, b.y + 3, "."); b.box(k, b.y + 3, k + 1, b.y + 3, i);
    b.say(b.at(x + 1), "w", "t20", b.at(k), "w", "g", "."); return k + 3; } },
  flap: { name: "Cat flap", w: 10, from: 0, first: true, hint: "blue glass stops you, not your twin. show a walk of the same length, then call them to the glass.", make: (b, i) => {
    const w = 5 + b.take(2); b.box(1, b.y - 3, w, b.y - 3, "#"); b.box(w, b.y - 2, w, b.y, "u"); b.box(1, b.y, 2, b.y, i);
    b.say(b.at(w * 2), "w", b.at(w + 1), "w", "w", "t5", "w", "g", "."); return w * 2 + 2; } },
  mirror: { name: "Wrong way round", w: 13, from: 3, first: true, hint: "in front of the mirror, your twin goes the other way. show a walk away from the amber, then call them to the mirror.", make: (b, i) => {
    b.hole(3, 7, "o"); b.box(1, b.y - 3, 7, b.y - 3, "#"); b.box(1, b.y, 2, b.y, i); b.box(8, b.y, 10, b.y, "m"); b.put(12, b.y, "P");   // too short a floor to show the walk the plain way round
    b.say(b.at(8), "w", b.at(14), "w", b.at(8), "w", "t5", "w", "g", "."); return 15; } },
  spring: { name: "Same walk, other floor", w: 14, from: 3, ok: b => b.y - 7 >= b.top, hint: "the same steps on another floor go somewhere else. show a long walk on flat ground, then call them to stand before the spring.", make: (b, i) => {
    const s = b.u + 8 + b.take(2), h = 3 + b.n(0, 1); b.put(s, b.y, "S"); b.box(s + 1, b.y - h, s + 4, b.y - h, "="); b.box(s + 2, b.y - h - 1, s + 4, b.y - h - 1, i); b.box(s + 5, b.y - h - 3, s + 5, b.y - h, "#");
    b.say(b.at(b.u), "w", b.at(s - 1), "w", b.at(s - 3), "w", "t5", "w", "g", "."); return s + 6; } },
  shelf: { name: "Same step", w: 12, from: 1, ok: b => b.y - 4 >= b.top, hint: "you fall through amber, your twin doesn't. show them the hop onto the wooden step, then call them to the amber one.", make: (b, i) => {
    const k = b.u + 3 + b.take(2), d = 5 + b.take(2); b.box(k, b.y - 1, k + 1, b.y - 1, "-"); b.box(k + d - 1, b.y - 1, k + d + 2, b.y - 1, "="); b.box(k + d - 1, b.y - 2, k + d + 1, b.y - 2, i);
    b.say(b.at(k - 2), "w", b.at(k, b.y - 2), "w", b.at(k - 2 + d), "w", "t5", "w", "g", "."); return k + d + 4; } },
};
/** Three things a button can do. Each starts at column e. */
const WHAT: Record<string, { name: string; w: number; from: number; ok?: (b: Build) => boolean; make: (b: Build, letter: string, e: number) => void }> = {
  gate: { name: "", w: 2, from: 0, make: (b, i, e) => { e += b.take(2); b.gate(e, i); b.u = e + 2; } },
  bridge: { name: "drawbridge", w: 6, from: 1, make: (b, i, e) => { const len = 6 + b.take(2); b.hole(e, e + len - 1, ({ a: "1", b: "2", d: "3" } as Record<string, string>)[i]); b.u = e + len; } },
raft: { name: "raft", w: 9, from: 1, make: (b, i, e) => { const len = 8 + b.take(1), dir = b.back ? -1 : 1; b.hole(e, e + len - 1); b.plats.push({ x: b.back ? W - 1 - e - 1 : e, y: b.y + 1, w: 2, dx: dir * (len - 2), dy: 0, period: 240, sig: i }); b.u = e + len; b.s.splice(-2); b.say(b.at(e - 1), "p0", "g", "v0", b.at(b.u)); b.u++; } },   // it only sails while somebody stands on the button: be aboard first
  wind: { name: "wind", w: 3, from: 2, ok: b => b.y - 8 >= b.top && b.letters[0] !== "d", make: (b, i, e) => { const up = b.n(6, Math.min(9, b.y - b.top - 2)); b.box(e, b.y - up, e + 1, b.y, i === "a" ? "x" : "y"); b.rise(e + 2, up); b.u = e + 3; b.say(b.at(b.u), "t12"); } },
};
const P: Record<string, Piece> = {
  step: { name: "Leg up", w: 4, from: 0, ok: b => b.y - 4 >= b.top, hint: "your twin's head is a step. press [watch] twice by the wall, then hop on.", make: b => {
    const h = b.u + 3 + b.take(4); b.say(b.at(h - 2), "w", "t5", "w"); b.rise(h, 3); b.u = h + 1; b.say(b.at(b.u), "t12"); } },
  tall: { name: "Two is taller", w: 5, from: 0, ok: b => b.y - 7 >= b.top, hint: "show your twin one high jump by the wall. stand on their head, press [go], and jump at the top.", make: b => {
    const h = b.u + 4 + b.take(3), p = b.at(h - 2); b.say(p, "w", "J30", "t20", "w", p, "J12", "t30", "g", "t14"); b.rise(h, 5); b.u = h + 1; b.say(b.at(b.u), "t12"); } },
  ferry: { name: "Ferry", w: 15, from: 1, hint: "your twin can cross the amber, and you can stand on your twin. show them a walk as long as the gap.", make: b => {
    const len = b.slack > 1 ? 7 : 6; if (len === 7) b.slack -= 2; const e = b.u + len + 1 + b.take(3); b.hole(e + 1, e + len, "o"); b.say(b.at(e - len - 1), "w", b.at(e), "w", "w", "t5", "w", "J12", "t30", "g", "."); b.u = e + len + 2; } },
  after: { name: "Hold the door", w: 15, from: 1, sig: 1, ok: b => b.y - 5 >= b.top, hint: "the blue ledge only holds you, so hold the door for your twin: then they can hold it for you. show a walk from under the ledge to the far button.", make: b => {
    const i = b.letters.shift()!, d = 6 + b.take(2), k = b.u + d, m = k + d; b.box(k - 1, b.y - 1, k, b.y - 1, "u"); b.box(k - 1, b.y - 2, k, b.y - 2, i); b.gate(k + 3 + b.n(0, d - 6), i); b.box(m - 1, b.y, m + 1, b.y, i);
    b.say(b.at(k - d), "w", b.at(k), "w", b.at(k, b.y - 2), "w", "t5", "w", "t30", "g", "."); b.u = m + 2; } },
  relay: { name: "One, then two", w: 15, from: 2, sig: 2, hint: "two doors, one twin. show them: wait on the first button, then walk on to the second.", make: b => {
    const i = b.letters.shift()!, j = b.letters.shift()!, k = b.u + 3 + b.take(2), l = k + 3 + b.take(1), g = l + 3 + b.take(2), h = g + 4 + b.take(1);
    b.put(k, b.y, i); b.put(l, b.y, j); b.gate(g, i); b.gate(h, j); b.say(b.at(b.u), "w", b.at(k), "t100", b.at(l), "w", "g", b.at(g + 2), "."); b.u = h + 2; } },
};
for (const [h, H] of Object.entries(HOW)) for (const [q, Q] of Object.entries(WHAT)) P[`${h}-${q}`] = {
  name: Q.name ? `${H.name}, ${Q.name}` : H.name, w: H.w + Q.w, from: H.from + Q.from, sig: 1, first: H.first, hint: H.hint, ok: b => (!H.ok || H.ok(b)) && (!Q.ok || Q.ok(b)),
  make: b => { const i = b.letters.shift()!; Q.make(b, i, H.make(b, i)); } };
/** Between two ideas: something for the feet. */
const LINKS: Record<string, { w: number; from: number; ok?: (b: Build) => boolean; make: (b: Build) => void }> = {
  spikes: { w: 5, from: 2, make: b => { const k = b.n(1, 2); b.box(b.u + 2, b.y, b.u + 1 + k, b.y, "^"); b.u += 3 + k; } },
  gap: { w: 6, from: 3, make: b => { const k = b.n(2, 3); b.hole(b.u + 2, b.u + 1 + k); b.u += 2 + k; } },
  cracked: { w: 6, from: 5, make: b => { const k = b.n(3, 4); b.hole(b.u + 1, b.u + k, "c"); b.u += k + 1; } },
  spring: { w: 5, from: 6, ok: b => b.y - 7 >= b.top, make: b => { b.put(b.u + 1, b.y, "S"); b.rise(b.u + 3, 4); b.u += 4; } },
  up: { w: 3, from: 0, ok: b => b.y - 5 >= b.top, make: b => { b.rise(b.u + 2, b.n(1, 2)); b.u += 2; } },
  down: { w: 3, from: 1, ok: b => b.y < b.base - 3, make: b => { b.rise(b.u + 2, -b.n(2, Math.min(4, b.base - 1 - b.y))); b.u += 3; } },
};

/** Ideas that need the whole room. */
class Grid extends Build {
  row(c: number, r: number, s: string) { [...s].forEach((ch, i) => this.put(c + i, r, ch)); return this; }
  fill(c0: number, r0: number, c1: number, r1: number, ch: string) { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.g[r][c] = ch; return this; }
}
interface Whole { name: string; from: number; hint: string; make: (n: Rand) => { b: Build; solution: string } }
const WHOLE: Record<string, Whole> = {
  amber: { name: "Amber", from: 1, hint: "you can't show them on the amber. show the same walk somewhere else, then call them to its edge.", make: n => {
    const d = n(4, 6), edge = n(14, 15), k = edge + d, b = new Grid(n).fill(edge + 1, 13, k + 1, 13, "o").fill(0, 10, 7, 10, "#").fill(7, 11, 7, 12, "A").row(2, 12, "E").row(9, 12, "P").row(k, 12, "a");
    return { b, solution: `${edge - d},12 w ${edge},12 w w t5 w g . x` }; } },
  turns: { name: "My turn, yours", from: 4, hint: "you open their door, they open yours. one walk does it: from the start, onto the first button.", make: n => {
    const a = n(6, 8), B = a + n(2, 3), d = a * 2 - 2, k = n(a + 3, 15), b = new Grid(n).fill(3, 9, 23, 9, "#").row(1, 9, "--").row(1, 11, "--").fill(a, 1, a, 5, "#").fill(a, 6, a, 8, "A").fill(18, 1, 18, 5, "#").fill(18, 6, 18, 8, "D").row(k, 8, "b").row(3, 12, "P").row(a, 12, "a").fill(B, 10, B, 12, "B").row(d, 12, "d").row(21, 8, "E");
    return { b, solution: `2,12 w ${a},12 w 2,12 2,10 4,8 g . ${k},8 g . x` }; } },
  order: { name: "Out of order", from: 5, hint: "the doors above come in another order than the buttons below. show a walk that waits on each button, in the order you need them.", make: n => {
    const at = [8, 12, 16], order = [[1, 0, 2], [1, 2, 0], [2, 0, 1], [0, 2, 1]][n(0, 3)], L = ["a", "b", "d"], b = new Grid(n).fill(3, 9, 23, 9, "#").row(1, 9, "--").row(1, 11, "--").row(3, 12, "P").row(21, 8, "E");
    at.forEach((c, i) => b.row(c, 12, L[i])); order.forEach((q, i) => b.fill(8 + i * 4, 1, 8 + i * 4, 5, "#").fill(8 + i * 4, 6, 8 + i * 4, 8, L[q].toUpperCase()));
    const [x, y, z] = order.map(q => at[q]); return { b, solution: `${x - 1},12 w ${x},12 t90 ${y},12 t60 ${z},12 w 2,12 2,10 4,8 g ?${L[order[0]]} 10,8 ?${L[order[1]]} 14,8 . x` }; } },
  pass: { name: "Pass it on", from: 8, hint: "hold the door for them, then they hold it for you, and then the next one. all in one walk: far enough, a long wait, and on.", make: n => {
    const k = n(8, 9), b = new Grid(n).row(n(3, 5), 12, "P").row(k - 1, 11, "uu").row(k - 1, 10, "aa").fill(k + 3, 1, k + 3, 9, "#").fill(k + 3, 10, k + 3, 12, "A").row(k + 5, 12, "aa").row(k + 9, 12, "bb").fill(k + 12, 1, k + 12, 9, "#").fill(k + 12, 10, k + 12, 12, "B").row(k + 13, 12, "E");
    return { b, solution: `1,12 w 7,12 t150 ${k + 2},12 w ${k},10 w t5 w t30 g t80 ${k + 4},12 . x` }; } },
  lift: { name: "Lift", from: 7, hint: "the amber steps zigzag like the wooden ones. stand on their head and ride up, twice.", make: n => {
    const c = n(12, 14), b = new Grid(n).row(6, 11, "--").row(3, 9, "--").row(3, 12, "P").fill(c + 5, 5, 22, 12, "#").row(21, 4, "E");
    for (const [r, x] of [[11, c + 2], [9, c - 1], [7, c + 2], [5, c - 1]] as const) b.row(x, r, "===");
    return { b, solution: `4,12 w 7,10 4,8 w ${c},12 w t5 w J12 t30 g . g . x` }; } },
};

/** A little dance: hops up wooden steps that only the pattern matters of, and the same pattern in amber somewhere else.
 *  `times`: the amber goes on where the lesson ends. `mirror`: it is the other way round. `ride`: no button up there, you go along on their head. */
function dance(n: Rand, hops: number, o: { times?: number; mirror?: boolean; ride?: boolean } = {}): { b: Build; solution: string } {
  for (let go = 0; go < 4000; go++) {
    const d = Array.from({ length: hops }, () => n(0, 1) ? 1 : -1), times = o.times ?? 1, all = Array.from({ length: times }, () => d).flat(), turn = o.mirror ? -1 : 1, b = new Grid(n);
    const way = (x: number, ds: number[], k: number) => ds.map((_, i) => [x + 3 * k * ds.slice(0, i + 1).reduce((p, q) => p + q, 0), 11 - 2 * i - 1] as const);   // where you stand after each hop
    if (hops > 1 && !o.mirror && !o.ride && d.every(q => q === d[0]) && n(0, 2)) continue;   // straight stairs are the plainest dance
    const low = o.ride ? 1 : 5, x0 = n(low + 1, 21), s = n(low + 1, 20), wood = way(x0, d, 1), amber = way(s, all, turn);
    const k = 2, wide = (w: readonly (readonly [number, number])[], x: number, k: number) => [Math.min(x, ...w.map(q => q[0] - k)), Math.max(x, ...w.map(q => q[0] + k))], [w0, w1] = wide(wood, x0, 1), [a0, a1] = wide(amber, s, k);   // the amber is wider than the wood: small differences add up
    if (w0 < low || w1 > 22 || a0 < low || a1 > 22 || !(w1 < a0 || a1 < w0)) continue;
    wood.forEach(([x, y]) => b.row(x - 1, y + 1, "---")); amber.forEach(([x, y]) => b.row(x - k, y + 1, "=".repeat(2 * k + 1)));
    const [tx, ty] = amber.at(-1)!, solve = `${x0},12 w ${wood.map(q => q.join()).join(" ")} w ${s},12 w t5 w`; if (o.mirror) b.put(s, 12, "m");
    if (o.ride) { const e = a1 + 2; if (a0 < w1 || e > 20 || e - tx > 5) continue; b.fill(e, ty + 1, 22, 12, "#").row(n(e + 1, 22), ty, "E").row(x0, 12, "P"); return { b, solution: `${solve} J12 t30 ${"g . ".repeat(times)}x` }; }
    b.row(tx - 1, ty, "aaa").fill(0, 10, 4, 10, "#").fill(4, 11, 4, 12, "A").row(2, 12, "E").row(x0, 12, "P"); return { b, solution: `${solve} ${"g . ".repeat(times)}x` };
  }
  throw new Error("no dance");
}
WHOLE.fly = { name: "They fly", from: 4, hint: "you hold the wind for them. show a long walk first, call them to the wind, then stand on the button and press [go].", make: n => {
  const v = n(15, 16), h = n(3, 5), k = n(8, 9), b = new Grid(n).fill(0, 10, 4, 10, "#").fill(4, 11, 4, 12, "B").row(2, 12, "E").row(6, 12, "P").row(k, 12, "a").fill(v, 12 - h, v + 1, 12, "x").fill(v + 2, 13 - h, 22, 12, "#").row(v + 2, 13 - h, "ooo").row(v + 2, 12 - h, "bbb").fill(v + 5, 1, 22, 12 - h, "#");
  return { b, solution: `6,12 w ${v - 1},12 w w t5 w ${k},12 g . x` }; } };
WHOLE.stone = { name: "Stepping stone", from: 5, hint: "too far for one jump, but your twin can stand on the amber. show them the jump over the first gap, call them to the next edge, and use their head as a stone.", make: n => {
  const y = n(8, 11), a = n(3, 4), c = a + 4, d = c + n(3, 4), m = d + 3, z = m + 5, b = new Grid(n).fill(1, y + 1, 22, 13, "#");   // the amber gap is a little easier than the one you show: they never start on the very same pixel
  for (const [x0, x1] of [[a + 1, a + 3], [d + 1, z - 1]]) b.fill(x0, y + 1, x1, 13, "."); b.fill(m, y + 1, m + 2, y + 1, "o").row(2, y, "P").row(Math.min(22, z + 1), y, "E");
  return { b, solution: `${a},${y} w ^${c},${y} w ${d},${y} w t5 w g . x` }; } };
WHOLE.carried = { name: "Carried up", from: 6, hint: "they can walk on the amber, and you can stand on them. show a long walk, call them to the amber's edge, hop on, and stay on when the spring throws you.", make: n => {
  const e = n(10, 11), len = n(4, 5), s = e + len, h = 4, b = new Grid(n).row(3, 12, "P").fill(e + 1, 13, s, 13, "o").fill(e + 1, 1, s - 2, 10, "#").row(s, 12, "S").fill(s + 1, 13 - h, 22, 13, "#").row(21, 12 - h, "E");
  return { b, solution: `${e - 8},12 w ${e},12 w w t5 w J12 t30 g . x` }; } };
WHOLE.again = { name: "Again", from: 3, hint: "the amber steps are like the wooden one, only more of them. one lesson, used again and again.", make: n => dance(n, 1, { times: n(2, 3) }) };
WHOLE.two = { name: "Two steps", from: 3, hint: "the amber steps go the same way as the wooden ones. show that way once, then call them to where the amber begins.", make: n => dance(n, 2) };
WHOLE.three = { name: "Three steps", from: 6, hint: "the amber steps go the same way as the wooden ones. show that way once, then call them to where the amber begins.", make: n => dance(n, 3) };
WHOLE.twice = { name: "And again", from: 5, hint: "the amber steps are the wooden ones, twice over. show them once, and press [go] twice.", make: n => dance(n, 2, { times: 2 }) };
WHOLE.turned = { name: "Turned around", from: 6, hint: "the amber steps go the other way round. show the wooden ones, then call them to the mirror.", make: n => dance(n, n(2, 3), { mirror: true }) };
WHOLE.ride = { name: "Going up", from: 7, hint: "the amber steps go the same way as the wooden ones. show that way, call them to the amber, and ride on their head.", make: n => dance(n, 3, { ride: true }) };

function build(names: string[], n: Rand, n0: number): Bare {
  const b = new Build(n), split = names.indexOf("/"), low = (split < 0 ? names : names.slice(0, split)).map(k => P[k]), high = split < 0 ? [] : names.slice(split + 1).map(k => P[k]);
  const part = (list: Piece[], first: boolean) => {
    const links: string[] = []; b.slack = b.end - b.u - list.reduce((a, p) => a + p.w, 0); if (b.slack < 0) throw new Error("too wide");
    list.forEach((_, i) => { const can = Object.keys(LINKS).filter(k => LINKS[k].from <= n0 && LINKS[k].w <= b.slack && (split < 0 || k !== "up" && k !== "down" && k !== "spring")); const k = (i || !first) && can.length && n(0, 3) ? can[n(0, can.length - 1)] : ""; if (k) b.slack -= LINKS[k].w; links.push(k); });
    if (first) { if (!list[0].first) b.u += b.take(4); b.put(list[0].first ? 9 : b.u, b.y, "P"); }
    list.forEach((p, i) => { const l = LINKS[links[i]]; if (l && (!l.ok || l.ok(b))) l.make(b); if ((p.ok && !p.ok(b)) || b.letters.length < (p.sig ?? 0)) throw new Error("no room"); p.make(b); b.ideas.push(p.name); });
  };
  if (split < 0) {
    const ups = names.reduce((a, k) => a + (k === "step" ? 3 : k === "tall" ? 5 : k.endsWith("wind") ? 7 : 0), 0);
    b.y = names[0].startsWith("under") ? 9 : n(Math.min(12, Math.max(8, ups + 4)), 12); b.box(1, b.y + 1, 22, 12, "#"); part(low, true);
  } else {   // two storeys: along the bottom, up the shaft, back along the top
    b.top = 8; b.end = 18; b.box(1, 7, 22, 7, "#"); part(low, true); if (b.y !== 12) throw new Error("low storey");
    b.box(19, 7, 22, 7, "-"); b.box(21, 11, 22, 11, "-"); b.box(19, 9, 20, 9, "-"); b.say(b.at(21, 10), b.at(20, 8), b.at(20, 6)); b.back = true; b.top = 1; b.base = 7; b.y = 6; b.u = 3; b.end = 22; part(high, false);
  }
  const e = Math.max(b.u, n(19, 21)); if (e > 22 || b.y < 3) throw new Error("too wide"); b.put(e, b.y, "E");
  return { name: b.ideas.join(" + "), ideas: b.ideas, map: b.g.map(r => r.join("")), ...(b.plats.length ? { plats: b.plats } : {}), solution: [...b.s, "x"].join(" "), par: 0, hint: [...low, ...high].reduce((a, p) => p.from >= a.from ? p : a).hint };
}

/** The same floor in a mirror: twice the pictures for the same ideas. */
function flip(f: Bare): Bare {
  const turn = (s: string) => s.replace(/(\d+),(\d+)/g, (_, c, r) => `${W - 1 - +c},${r}`);
  return { ...f, map: f.map.map(r => [...r].reverse().join("")), ...(f.plats ? { plats: f.plats.map(p => ({ ...p, x: W - p.x - p.w, dx: -p.dx })) } : {}), solution: turn(f.solution), bright: f.bright && turn(f.bright) };
}

// ---- every kind of floor: one idea, two or three in a row, or two storeys
const COUNT = (k: string[]) => k.filter(x => x !== "/").length, wide = (k: string[]) => k.reduce((a, x) => a + P[x].w, 0);
const fromOf = (k: string[]) => Math.max(...k.filter(x => x !== "/").map(x => (P[x] ?? WHOLE[x]).from)) + (k.includes("/") ? 4 : COUNT(k) - 1);
const tries: string[][] = [...Object.keys(P).filter(k => k !== "step").map(k => [k])], main = Object.keys(P).filter(k => k !== "step" && k !== "tall");
for (const a of main) for (const u of ["step", "tall"]) tries.push([a, u], [u, a], ...["step", "tall"].filter(v => v !== u).flatMap(v => [[u, a, v], [a, u, v]]));
tries.push(["step", "tall"], ["tall", "step"]); for (const a of main) for (const b of main) if (a.split("-")[0] !== b.split("-")[0]) tries.push([a, b]);
for (const a of ["shelf-gate", "flap-gate", "relay"]) for (const b of main) if (a !== b) tries.push([a, "/", b], [a, "/", b, "step"], [a, "/", "step", b]);
const fits = (k: string[]) => { const s = k.indexOf("/"); if (k.some((x, i) => i > 0 && P[x]?.first) || (s < 0 ? wide(k) > 20 : P[k[0]].w > 16 || wide(k.slice(s + 1)) > 19)) return false; return [fromOf(k), 40].every(n0 => { let ok = 0; for (let i = 1; i < 21; i++) try { build(k, between(rng(i * 71)), n0); ok++; } catch { /* measured too wide */ } return ok >= 5; }); };
export const KINDS: string[][] = [...tries.filter(fits), ...Object.keys(WHOLE).map(k => [k])];
export const FROM = KINDS.map(fromOf);
const DANCE = new Set(["again", "lift", "two", "three", "twice", "turned", "ride"]), BIG = new Set(["turns", "order", "pass", "lift", "three", "twice", "turned", "ride", "carried"]), size = (k: string[]) => k.includes("/") || BIG.has(k[0]) ? 3 : k.length, parts = (q: number) => new Set(KINDS[q].flatMap(x => x === "step" || x === "tall" ? [x, "boost"] : DANCE.has(x) ? [x, "dance"] : x.split("-")));

/** The last floor before a landing: one lesson that has to do for two things. */
const LAST = KINDS.map(k => k.includes("relay") || k[0] === "again" || BIG.has(k[0]));
/** Every fifth floor there is a landing. How many ideas each floor of a stretch has: up, a breath, up, the big one last. */
export const STRETCH = 5;
const PLAN = [[1, 1, 1, 2, 2], [2, 1, 3, 2, 3], [2, 3, 1, 3, 3], [3, 2, 3, 3, 3]];
/** What a player would call the idea of a floor: where the button is, or the trick itself. Not the leg up, that has its own price. */
const IDEA = KINDS.map(k => new Set(k.filter(x => x !== "/" && x !== "step" && x !== "tall").map(x => DANCE.has(x) && x !== "lift" ? "dance" : x.split("-")[0]))), AGAIN = 18, PLACE = 12;
const ideasOf = (q: number) => KINDS[q].filter(x => x !== "/").join();
const plans = new Map<string, number[]>();
/** A floor's kind, as it is written into the save. */
export const kindOf = (q: number) => KINDS[q].join("+");
/** How many solved floors a tower keeps in mind: about four climbs, then the first ones may come again. */
export const MEMORY = 48;
/** What a climber knows, floor by floor: a kind solved lately costs most, one with only known ideas less; and knowing the plain ideas brings the bigger ones down the tower. */
function memory(known: string[]) {
  const age = new Map<string, number>(), ideas = new Map<string, number>(), places = new Map<string, number>(), met = new Set<string>();
  known.slice(-MEMORY).forEach((key, i, all) => { const fresh = 1 - (all.length - 1 - i) / MEMORY, k = key.split("+"), id = k.filter(x => x !== "/").join(); age.set(key, fresh); ideas.set(id, fresh); k.forEach(x => { places.set(x.split("-")[0], fresh); if (x !== "/") met.add(x); }); });
  return { lift: Math.min(8, Math.floor(met.size * 0.8)), cost: (q: number) => { const k = KINDS[q].filter(x => x !== "/"); return 60 * (age.get(kindOf(q)) ?? 0) + 14 * (ideas.get(k.join()) ?? 0) + (k.every(x => met.has(x)) ? 6 : 0) + (KINDS[q].some(x => (x === "step" || x === "tall") && met.has(x)) ? 10 : 0) + [...IDEA[q]].reduce((s, x) => s + PLACE * (places.get(x) ?? 0), 0); } };   // the same button in the same place is the same walk, whatever it opens
}
/** Which kind each floor of this climb is: whatever has been used least, and has least in common with the last three. */
function kinds(seed: number, n: number, known: string[] = []): number[] {
  if (plans.size > 200) plans.clear();
  const key = `${seed}:${known.join()}`, know = memory(known), list = plans.get(key) ?? plans.set(key, []).get(key)!, r = rng(seed * 31 + 17); for (let i = 0; i < list.length; i++) r();
  for (let i = list.length; i <= n; i++) {
    // whatever you know already: nothing big before the first landing, a run should not end on its third floor
    // and it begins with one idea by itself, perhaps a new one: a tower that opened with mirror, wind and leg up at once ended there
    const lift = i < 2 ? Math.min(3, know.lift) : know.lift, plan = PLAN[Math.min(PLAN.length - 1, Math.floor((i + know.lift) / STRETCH))][i % STRETCH], want = i ? i < STRETCH ? Math.min(2, plan) : plan : 1, c = rng(Math.floor(r() * 1e9)); let best = 0, low = Infinity;
    KINDS.forEach((k, q) => {
      const last = i % STRETCH === STRETCH - 1; if (FROM[q] > i + lift || (last ? !LAST[q] || (i >= STRETCH && size(k) < 2) : size(k) !== want)) return;
      let cost = c() * 14 + know.cost(q) + (i >= STRETCH && WHOLE[k[0]] ? -5 : 0) + (parts(q).has("boost") ? 9 : 0) + (k.includes("/") ? 3 : 0) + (parts(q).has("dance") ? 5 : 0) + (!last && LAST[q] ? 6 : 0); list.forEach((o, j) => { if (o === q) cost += 20 + Math.max(0, 100 - 5 * (i - j)); if (o !== q && ideasOf(o) === ideasOf(q)) cost += 10; if (i - j < 10) for (const x of IDEA[q]) if (IDEA[o].has(x)) cost += x === "dance" ? 90 : AGAIN; if (i - j <= 3) for (const x of parts(q)) if (x !== "/" && x !== "gate" && parts(o).has(x)) cost += 4 - (i - j); });
      if (cost < low) { low = cost; best = q; }
    });
    list.push(best);
  }
  return list;
}

/** Which part of the building a stretch goes through. Every tower begins somewhere else. */
export const zoneAt = (seed: number, n: number) => (Math.floor(n / STRETCH) + seed) % 6;
/** The nth floor of a climb: always the same for the same seed. */
export function floor(seed: number, n: number, known: string[] = []): Floor {
  const q = kinds(seed, n, known)[n], f = make(q, (seed * 7919 + n * 104729) >>> 0, Math.max(n, FROM[q]));   // brought down early, a kind is still built as large as where it belongs
  return { ...f, id: `n-${n}`, zone: zoneAt(seed, n) };
}

/** Seconds the shortest way takes, measured with the solver (tools/measure/night.ts checks it). Chained ideas share their walking. */
const TIME: Record<string, number> = { "mirror-gate": 6, "mirror-bridge": 6.3, "mirror-wind": 7.2, step: 3.1, tall: 4.6, ferry: 3.9, relay: 7, after: 5, order: 13, pass: 12, two: 6.4, three: 7.7, twice: 8, turned: 7.4, ride: 7.3, "under-gate": 4.1, "under-bridge": 4.2, "under-wind": 5.2, "under-raft": 6, "flap-raft": 7, "shelf-raft": 6.5, "flap-gate": 5, "flap-bridge": 4.8, "flap-wind": 6, "shelf-gate": 4.3, "shelf-bridge": 4.7, "shelf-wind": 5.3, amber: 4.3, again: 4.7, turns: 7.3, lift: 8.8, fly: 5.5, carried: 4.8, stone: 5, "spring-gate": 5.4, "spring-bridge": 6, "spring-wind": 6.5 };
const parOf = (k: string[]) => k.reduce((s, x) => s + (TIME[x] ?? 3.8), 0) - 2 * (k.length - 1);   // "/" costs 3.8 and saves two joins

/** Somewhere to hang a firefly: within reach from your twin's head, or higher up, only from a jump off their jump. */
function firefly(f: Bare, n: Rand, high: boolean): Bare {
  const g = f.map, up = high ? 6 : 4, spots: [number, number][] = [], pr = g.findIndex(m => m.includes("P")), pc = g[pr].indexOf("P");
  const near = (c: number, r: number) => { if (r !== pr || Math.abs(c - pc) > 6) return false; for (let q = Math.min(c, pc); q <= Math.max(c, pc); q++) if (!".P".includes(g[r][q]) || !"#-".includes(g[r + 1][q])) return false; return true; };   // a plain walk from where you start
  for (let c = 2; c < W - 2; c++) for (let r = 6; r < H - 1; r++) {
    if (!"#-".includes(g[r + 1][c]) || !".P".includes(g[r][c]) || g[r + 1][c - 1] !== "#" || g[r + 1][c + 1] !== "#") continue;
    let clear = r - up > 0; for (let q = r - up; clear && q <= r; q++) for (let d = -1; d <= 1; d++) if (!".P".includes(g[q][c + d])) clear = false;
    if (clear && near(c, r)) spots.push([c, r]);
  }
  if (!spots.length) return high ? firefly(f, n, false) : f;
  const [c, r] = spots[n(0, spots.length - 1)], map = g.map((m, i) => i === r - up ? m.slice(0, c) + "f" + m.slice(c + 1) : m);
  return { ...f, map, swarm: high, bright: `${c},${r} w ${high ? `J30 t20 w ${c},${r} J12 t30 g t14` : "t5 w"} * ${f.solution}` };
}

/** The door's frame is wider than its tile: against a wall it looks cut off, so it stands one step out where the floor allows it. */
function doorOut(f: Bare): Bare {
  const r = f.map.findIndex(m => m.includes("E")), m = f.map[r], c = m.indexOf("E"), d = m[c - 1] === "#" ? 1 : m[c + 1] === "#" ? -1 : 0;
  if (!d || m[c + d] !== "." || m[c + 2 * d] !== "." || f.map[r + 1][c + d] !== "#" || f.map[r - 1][c + d] !== ".") return f;
  const q = [...m]; q[c] = "."; q[c + d] = "E"; return { ...f, solution: f.solution.split(" ").map(x => x === `${c},${r}` ? `${c + d},${r}` : x).join(" "), map: f.map.map((x, i) => i === r ? q.join("") : x) };
}

export function make(kind: number, seed: number, n0 = 40): Floor {
  const n = between(rng(seed)), k = KINDS[kind], w = WHOLE[k[0]]; let f: Bare | null = null;
  if (w) { const m = w.make(n); f = { name: w.name, ideas: [w.name], map: m.b.g.map(q => q.join("")), solution: m.solution, par: 0, hint: w.hint }; }
  for (let i = 0; !f && i < 80; i++) try { f = build(k, n, n0); } catch { /* it came out too wide: measure again */ }
  if (!f) throw new Error(`can't build ${k.join(" ")}`);
  if (n(0, 1)) f = flip(f);
  f = doorOut(f);
  if (n0 > 0 && n(0, 9) < 8) f = firefly(f, n, n0 >= STRETCH && n(0, 1) === 1);
  return { id: `k${kind}`, kind: kindOf(kind), zone: 0, ...f, par: parOf(k) };
}
