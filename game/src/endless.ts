// The night climb's floors. Ideas are pieces made by hand; chance only chooses, measures and chains them.
// Every piece writes down its own solution while it is built, so the tests can prove that each floor works.
import type { Room } from "./levels.ts";

/** A floor: also what it is made of, how long the shortest way takes (seconds), a hint, and the way that fetches the firefly. */
export interface Floor extends Room { ideas: string[]; par: number; hint: string; bright?: string }
type Bare = Omit<Floor, "id" | "zone">;
type Rand = (a: number, b: number) => number;

export function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const between = (r: () => number): Rand => (a, b) => a + Math.floor(r() * (b - a + 1));

const W = 24, H = 14;
/** A room being built. You walk along `u` = 1..22, which is left to right, or right to left when `back`. */
class Build {
  g: string[][] = Array.from({ length: H }, (_, r) => Array.from({ length: W }, (_, c) => (r === 0 || r === H - 1 || c === 0 || c === W - 1 ? "#" : ".")));
  back = false; u = 2; y = 12; top = 1; base = 13; end = 22;   // y: the row you stand in; top: highest free row; base: the row of lasting floor
  s: string[] = []; ideas: string[] = []; letters = ["a", "b", "d"]; slack = 0;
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

interface Piece { name: string; w: number; from: number; sig?: number; ok?: (b: Build) => boolean; hint: string; make: (b: Build) => void }
const P: Record<string, Piece> = {
  hold: { name: "Hold it", w: 8, from: 0, sig: 1, hint: "show your twin the walk onto the button. then press [go] and go through.", make: b => {
    const a = b.letters.shift()!, k = b.u + 3 + b.take(4), g = k + 3 + b.take(3);
    if (k - b.u >= 5 && b.n(0, 1)) b.put(b.u + 3, b.y, "^");
    b.put(k, b.y, a); b.gate(g, a); b.say(b.at(b.u), "w", b.at(k), "w", b.at(k + 1), "g", "."); b.u = g + 2; } },
  step: { name: "Leg up", w: 4, from: 0, ok: b => b.y - 4 >= b.top, hint: "your twin's head is a step. press [watch] twice by the wall, then hop on.", make: b => {
    const h = b.u + 3 + b.take(4); b.say(b.at(h - 2), "w", "t5", "w"); b.rise(h, 3); b.u = h + 1; b.say(b.at(b.u), "t12"); } },
  tall: { name: "Two is taller", w: 5, from: 1, ok: b => b.y - 7 >= b.top, hint: "show your twin one high jump by the wall. stand on their head, press [go], and jump at the top.", make: b => {
    const h = b.u + 4 + b.take(3), p = b.at(h - 2); b.say(p, "w", "J30", "t20", "w", p, "J12", "t30", "g", "t14"); b.rise(h, 5); b.u = h + 1; b.say(b.at(b.u), "t12"); } },
  bridge: { name: "Drawbridge", w: 13, from: 1, sig: 1, hint: "the bridge is solid only while someone stands on the button. your twin can hold it.", make: b => {
    const i = b.letters.shift()!, k = b.u + 3 + b.take(3), p = k + 2 + b.take(1), len = 6 + b.take(2); b.put(k, b.y, i);
    b.hole(p, p + len - 1, ({ a: "1", b: "2", d: "3" } as Record<string, string>)[i]); b.say(b.at(b.u), "w", b.at(k), "w", b.at(k + 1), "g", "."); b.u = p + len; } },
  wind: { name: "Hold the wind", w: 9, from: 2, sig: 1, ok: b => b.y - 8 >= b.top && b.letters[0] !== "d", hint: "the wind blows only while someone stands on the button. show your twin the walk onto it.", make: b => {
    const i = b.letters.shift()!, k = b.u + 3 + b.take(3), x = k + 2 + b.take(2), up = b.n(6, Math.min(9, b.y - b.top - 2)); b.put(k, b.y, i);
    b.box(x, b.y - up, x + 1, b.y, i === "a" ? "x" : "y"); b.say(b.at(b.u), "w", b.at(k), "w", b.at(k + 1), "g", "."); b.rise(x + 2, up); b.u = x + 3; b.say(b.at(b.u), "t12"); } },
  ice: { name: "Thin ice", w: 10, from: 1, sig: 1, ok: b => b.y <= 9 && b.base === 13, hint: "blue glass holds you, not your twin. press [watch] twice right above the button.", make: b => {
    const i = b.letters.shift()!, x = b.u + 2 + b.take(2), len = 4 + b.take(2), k = b.n(x + 1, x + len - 2), g = x + len + 2 + b.take(2);
    b.box(x, b.y + 1, x + len - 1, b.y + 1, "u"); b.box(x - 1, b.y + 2, x + len, b.y + 3, "."); b.put(k, b.y + 3, i); b.gate(g, i); b.say(b.at(k), "w", "t40", "w"); b.u = g + 2; } },
  ferry: { name: "Ferry", w: 15, from: 2, hint: "your twin can cross the amber, and you can stand on your twin. show them a walk as long as the gap.", make: b => {
    const len = b.slack > 1 ? 7 : 6; if (len === 7) b.slack -= 2; const e = b.u + len + 1 + b.take(3); b.hole(e + 1, e + len, "o"); b.say(b.at(e - len - 1), "w", b.at(e), "w", "w", "t5", "w", "J12", "t30", "g", "."); b.u = e + len + 2; } },
  relay: { name: "One, then two", w: 15, from: 4, sig: 2, hint: "two doors, one twin. show them: wait on the first button, then walk on to the second.", make: b => {
    const i = b.letters.shift()!, j = b.letters.shift()!, k = b.u + 3 + b.take(2), l = k + 3 + b.take(1), g = l + 3 + b.take(2), h = g + 4 + b.take(1);
    b.put(k, b.y, i); b.put(l, b.y, j); b.gate(g, i); b.gate(h, j); b.say(b.at(b.u), "w", b.at(k), "t100", b.at(l), "w", "g", b.at(g + 2), "."); b.u = h + 2; } },
};
P.shelf = { name: "Same step", w: 16, from: 3, sig: 1, ok: b => b.y - 4 >= b.top, hint: "you fall through amber, your twin doesn't. show them the hop onto the wooden step, then call them to the amber one.", make: b => {
  const i = b.letters.shift()!, k = b.u + 3 + b.take(2), d = 5 + b.take(2), g = k + d + 5 + b.take(1); b.box(k, b.y - 1, k + 1, b.y - 1, "-"); b.box(k + d - 1, b.y - 1, k + d + 2, b.y - 1, "="); b.box(k + d - 1, b.y - 2, k + d + 1, b.y - 2, i);
  b.gate(g, i); b.say(b.at(k - 2), "w", b.at(k, b.y - 2), "w", b.at(k - 2 + d), "w", "t5", "w", "g", "."); b.u = g + 2; } };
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
  flap: { name: "Cat flap", from: 2, hint: "blue glass stops you, not your twin. show the walk where you can, then call them to the glass.", make: n => {
    const d = n(3, 5), w = n(14, 21 - d), t = n(8, 9), b = new Grid(n).fill(w, t + 1, w, 12, "u").fill(w, t, 22, t, "#").row(w - 1 + d, 12, "aa").fill(1, 9, 5, 9, "#").fill(5, 10, 5, 12, "A").row(2, 12, "E").row(7, 12, "P");
    return { b, solution: `${w - 1 - d},12 w ${w - 1},12 w w t5 w g . x` }; } },
  again: { name: "Again", from: 3, hint: "the amber steps are like the wooden one, only higher. one lesson, used again and again.", make: n => {
    const s = 11, k = n(2, 3), b = new Grid(n).fill(0, 10, 4, 10, "#").fill(4, 11, 4, 12, "A").row(2, 12, "E").row(6, 12, "P").row(8, 11, "--");
    for (let i = 1; i <= k; i++) b.row(s + i * 3 - 1, 13 - i * 2, "====");   // wide: small differences between hops add up
    b.row(s + k * 3 - 1, 12 - k * 2, "aaa"); return { b, solution: `6,12 w 9,10 w ${s},12 w t5 w ${"g . ".repeat(k)}x` }; } },
  turns: { name: "My turn, yours", from: 6, hint: "you open their door, they open yours. one walk does it: from the start, onto the first button.", make: n => {
    const a = n(6, 8), B = a + n(2, 3), d = a * 2 - 2, k = n(a + 3, 15), b = new Grid(n).fill(3, 9, 23, 9, "#").row(1, 9, "--").row(1, 11, "--").fill(a, 1, a, 5, "#").fill(a, 6, a, 8, "A").fill(18, 1, 18, 5, "#").fill(18, 6, 18, 8, "D").row(k, 8, "b").row(3, 12, "P").row(a, 12, "a").fill(B, 10, B, 12, "B").row(d, 12, "d").row(21, 8, "E");
    return { b, solution: `2,12 w ${a},12 w 2,12 2,10 4,8 g . ${k},8 g . x` }; } },
  lift: { name: "Lift", from: 7, hint: "the amber steps zigzag like the wooden ones. stand on their head and ride up, twice.", make: n => {
    const c = n(12, 14), b = new Grid(n).row(6, 11, "--").row(3, 9, "--").row(3, 12, "P").fill(c + 5, 5, 22, 12, "#").row(21, 4, "E");
    for (const [r, x] of [[11, c + 2], [9, c - 1], [7, c + 2], [5, c - 1]] as const) b.row(x, r, "===");
    return { b, solution: `4,12 w 7,10 4,8 w ${c},12 w t5 w J12 t30 g . g . x` }; } },
  glass: { name: "Looking glass", from: 8, hint: "in front of the mirror your twin does it the other way round. climb the wooden steps, then call them to the mirror.", make: n => {
    const m = n(10, 12), b = new Grid(n).row(m, 12, "m").row(m + 2, 12, "P").row(m - 4, 11, "==").row(m - 7, 9, "==").row(m - 6, 8, "a").row(m + 4, 11, "--").row(m + 7, 9, "--").fill(20, 10, 22, 10, "#").fill(20, 11, 20, 12, "A").row(22, 12, "E");
    return { b, solution: `${m + 1},12 w ${m + 4},10 ${m + 7},8 w ${m},12 w t5 w g . x` }; } },
};

function build(names: string[], n: Rand, n0: number): Bare {
  const b = new Build(n), split = names.indexOf("/"), low = (split < 0 ? names : names.slice(0, split)).map(k => P[k]), high = split < 0 ? [] : names.slice(split + 1).map(k => P[k]);
  const part = (list: Piece[], first: boolean) => {
    const links: string[] = []; b.slack = b.end - b.u - list.reduce((a, p) => a + p.w, 0); if (b.slack < 0) throw new Error("too wide");
    list.forEach((_, i) => { const can = Object.keys(LINKS).filter(k => LINKS[k].from <= n0 && LINKS[k].w <= b.slack && (split < 0 || k !== "up" && k !== "down" && k !== "spring")); const k = (i || !first) && can.length && n(0, 3) ? can[n(0, can.length - 1)] : ""; if (k) b.slack -= LINKS[k].w; links.push(k); });
    if (first) { b.u += b.take(4); b.put(b.u, b.y, "P"); }
    list.forEach((p, i) => { const l = LINKS[links[i]]; if (l && (!l.ok || l.ok(b))) l.make(b); if ((p.ok && !p.ok(b)) || b.letters.length < (p.sig ?? 0)) throw new Error("no room"); p.make(b); b.ideas.push(p.name); });
  };
  if (split < 0) {
    const ups = names.reduce((a, k) => a + (k === "step" ? 3 : k === "tall" ? 5 : k === "wind" ? 7 : 0), 0);
    b.y = names[0] === "ice" ? 9 : n(Math.min(12, Math.max(8, ups + 4)), 12); b.box(1, b.y + 1, 22, 12, "#"); part(low, true);
  } else {   // two storeys: along the bottom, up the shaft, back along the top
    b.top = 8; b.end = 18; b.box(1, 7, 22, 7, "#"); part(low, true); if (b.y !== 12) throw new Error("low storey");
    b.box(19, 7, 22, 7, "-"); b.box(21, 11, 22, 11, "-"); b.box(19, 9, 20, 9, "-"); b.say(b.at(21, 10), b.at(20, 8), b.at(20, 6)); b.back = true; b.top = 1; b.base = 7; b.y = 6; b.u = 3; b.end = 22; part(high, false);
  }
  const e = Math.max(b.u, n(19, 21)); if (e > 22) throw new Error("too wide"); b.put(e, b.y, "E");
  return { name: b.ideas.join(" + "), ideas: b.ideas, map: b.g.map(r => r.join("")), solution: [...b.s, "x"].join(" "), par: 0, hint: [...low, ...high].at(-1)!.hint };
}

/** The same floor in a mirror: twice the pictures for the same ideas. */
function flip(f: Bare): Bare {
  const turn = (s: string) => s.replace(/(\d+),(\d+)/g, (_, c, r) => `${W - 1 - +c},${r}`);
  return { ...f, map: f.map.map(r => [...r].reverse().join("")), solution: turn(f.solution), bright: f.bright && turn(f.bright) };
}

// ---- every kind of floor: one idea, two in a row, or two storeys
export const KINDS: string[][] = [...Object.keys(P).map(k => [k]), ...Object.keys(WHOLE).map(k => [k])];
for (const a in P) for (const b in P) if (P[a].w + P[b].w <= 20 && a !== b && !(a === "tall" && b === "wind") && !(a === "wind" && b !== "hold" && b !== "step") && !(b === "ice" && a !== "step")) KINDS.push([a, b]);
const sigs = (k: string[]) => k.reduce((s, x) => s + (P[x]?.sig ?? 0), 0);
for (const a of ["hold", "bridge", "relay"]) for (const b of [["hold"], ["step"], ["bridge"], ["ferry"], ["relay"], ["shelf"], ["hold", "step"], ["step", "hold"]]) if (sigs([a, ...b]) <= 3 && !(b.length === 1 && b[0] === a)) KINDS.push([a, "/", ...b]);
const fromOf = (k: string[]) => Math.max(...k.filter(x => x !== "/").map(x => (P[x] ?? WHOLE[x]).from)) + (k.includes("/") ? 4 : k.length > 1 ? 1 : 0);
export const FROM = KINDS.map(fromOf);
const size = (k: string[]) => k.includes("/") ? 3 : k.length;

/** Every fifth floor there is a landing. How many ideas each floor of a stretch has: up, a breath, up, the big one last. */
export const STRETCH = 5;
const EASY = ["hold", "step", "bridge", "wind"];   // seen through at once: alone only on the first floor
const PLAN = [[1, 1, 2, 1, 2], [2, 1, 2, 1, 3], [2, 3, 1, 2, 3], [2, 3, 1, 3, 3]];
const ideasOf = (q: number) => KINDS[q].filter(x => x !== "/").join();
const plans = new Map<number, number[]>();
/** Which kind each floor of this climb is: whatever has been used least, and has least in common with the last three. */
function kinds(seed: number, n: number): number[] {
  if (plans.size > 200) plans.clear();
  const list = plans.get(seed) ?? plans.set(seed, []).get(seed)!, r = rng(seed * 31 + 17); for (let i = 0; i < list.length; i++) r();
  for (let i = list.length; i <= n; i++) {
    const want = PLAN[Math.min(PLAN.length - 1, Math.floor(i / STRETCH))][i % STRETCH], c = rng(Math.floor(r() * 1e9)); let best = 0, low = Infinity;
    KINDS.forEach((k, q) => {
      if (size(k) !== want || FROM[q] > i) return;
      let cost = c() * 2 + (i && want === 1 && EASY.includes(k[0]) ? 30 : 0) + (!i && !EASY.includes(k[0]) ? 30 : 0); list.forEach((o, j) => { if (o === q) cost += 20; if (o !== q && ideasOf(o) === ideasOf(q)) cost += 10; if (i - j <= 3) for (const x of k) if (x !== "/" && KINDS[o].includes(x)) cost += 4 - (i - j); });
      if (cost < low) { low = cost; best = q; }
    });
    list.push(best);
  }
  return list;
}

/** The nth floor of a climb: always the same for the same seed. */
export function floor(seed: number, n: number): Floor {
  const f = make(kinds(seed, n)[n], (seed * 7919 + n * 104729) >>> 0, n);
  return { ...f, id: `n-${n}`, zone: Math.floor(n / STRETCH) % 6 };
}

/** Seconds the shortest way takes, measured with the solver (tools/measure/night.ts checks it). Chained ideas share their walking. */
const TIME: Record<string, number> = { hold: 3.8, step: 3.1, tall: 4.6, bridge: 3.6, wind: 4.7, ice: 3.3, ferry: 3.9, shelf: 5.6, relay: 7, amber: 4.3, flap: 4.5, again: 4.3, turns: 7.3, lift: 8.8, glass: 6.6 };
const parOf = (k: string[]) => k.reduce((s, x) => s + (TIME[x] ?? 3.8), 0) - 2 * (k.length - 1);   // "/" costs 3.8 and saves two joins

/** Somewhere to hang a firefly: within reach from your twin's head, or higher up, only from a jump off their jump. */
function firefly(f: Bare, n: Rand, high: boolean): Bare {
  const g = f.map, up = high ? 6 : 4, spots: [number, number][] = [];
  for (let c = 2; c < W - 2; c++) for (let r = 6; r < H - 1; r++) {
    if (!"#-".includes(g[r + 1][c]) || !".P".includes(g[r][c]) || g[r + 1][c - 1] !== "#" || g[r + 1][c + 1] !== "#") continue;
    let clear = r - up > 0; for (let q = r - up; clear && q <= r; q++) for (let d = -1; d <= 1; d++) if (!".P".includes(g[q][c + d])) clear = false;
    if (clear && Math.abs(c - g.find(m => m.includes("P"))!.indexOf("P")) <= 6 && r === g.findIndex(m => m.includes("P"))) spots.push([c, r]);
  }
  if (!spots.length) return high ? firefly(f, n, false) : f;
  const [c, r] = spots[n(0, spots.length - 1)], map = g.map((m, i) => i === r - up ? m.slice(0, c) + "f" + m.slice(c + 1) : m);
  return { ...f, map, bright: `${c},${r} w ${high ? `J30 t20 w ${c},${r} J12 t30 g t14` : "t5 w"} * ${f.solution}` };
}

export function make(kind: number, seed: number, n0 = 40): Floor {
  const n = between(rng(seed)), k = KINDS[kind], w = WHOLE[k[0]]; let f: Bare | null = null;
  if (w) { const m = w.make(n); f = { name: w.name, ideas: [w.name], map: m.b.g.map(q => q.join("")), solution: m.solution, par: 0, hint: w.hint }; }
  for (let i = 0; !f && i < 80; i++) try { f = build(k, n, n0); } catch { /* it came out too wide: measure again */ }
  if (!f) throw new Error(`can't build ${k.join(" ")}`);
  if (n(0, 1)) f = flip(f);
  if (n0 > 0 && n(0, 9) < 6) f = firefly(f, n, n0 >= STRETCH && n(0, 1) === 1);
  return { id: `k${kind}`, zone: 0, ...f, par: parOf(k) };
}
