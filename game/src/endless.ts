// The night climb: rooms without end, made from patterns with random measurements, against a lamp that
// burns down. Every pattern carries its own solution, so tests can prove each generated floor works.
import type { Room } from "./levels.ts";

export const NIGHT = { full: 60 * 60, refill: (n: number) => Math.max(60 * 9, 60 * (24 - n * 0.5)) };

function rng(seed: number) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

class Grid {
  g: string[][] = Array.from({ length: 14 }, (_, r) => Array.from({ length: 24 }, (_, c) => (r === 0 || r === 13 || c === 0 || c === 23 ? "#" : ".")));
  put(c: number, r: number, s: string) { [...s].forEach((ch, i) => { this.g[r][c + i] = ch; }); return this; }
  box(c0: number, r0: number, c1: number, r1: number, ch: string) { for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.g[r][c] = ch; return this; }
  rows() { return this.g.map(r => r.join("")); }
}
type Made = { g: Grid; solution: string; name: string };
type Pattern = { from: number; make: (n: (a: number, b: number) => number) => Made };

const PATTERNS: Pattern[] = [
  { from: 0, make: n => {   // hold the button for me
    const b = n(7, 12), w = n(15, 18), g = new Grid().box(w, 1, w, 9, "#").box(w, 10, w, 12, "A").put(b, 12, "a").put(3, 12, "P").put(21, 12, "E");
    return { g, name: "Hold it", solution: `5,12 w ${b},12 g . x` }; } },
  { from: 0, make: n => {   // a leg up
    const w = n(10, 17), g = new Grid().box(w, 10, 22, 12, "#").put(3, 12, "P").put(21, 9, "E");
    return { g, name: "Leg up", solution: `${w - 2},12 w t5 w x` }; } },
  { from: 1, make: n => {   // jump off his jump
    const w = n(8, 15), g = new Grid().box(w, 8, 22, 12, "#").put(4, 12, "P").put(21, 7, "E");
    return { g, name: "Two is taller", solution: `${w - 2},12 w J30 t20 w ${w - 2},12 J12 t30 g t14 x` }; } },
  { from: 2, make: n => {   // across the amber
    const d = n(4, 6), edge = n(14, 15), b = edge + d, g = new Grid().box(edge + 1, 13, b + 1, 13, "o").box(1, 10, 6, 10, "#").box(7, 11, 7, 12, "A").box(0, 10, 7, 10, "#").put(2, 12, "E").put(9, 12, "P").put(b, 12, "a");
    return { g, name: "Amber", solution: `${edge - d},12 w ${edge},12 w w t5 w g . x` }; } },
  { from: 3, make: n => {   // ride him over
    const e = n(9, 11), len = n(6, 7)   /* 5 can be jumped alone */, g = new Grid().box(e + 1, 13, e + len, 13, "o").put(2, 12, "P").put(21, 12, "E");
    return { g, name: "Ferry", solution: `${e - len - 1},12 w ${e},12 w w t5 w J12 t30 g . x` }; } },
  { from: 3, make: n => {   // fall through my floor
    const a = n(8, 11), len = n(4, 6), b = n(a + 1, a + len - 1), w = n(17, 19), g = new Grid().box(0, 10, 23, 12, "#").box(a, 10, a + len, 10, "u").box(a - 1, 11, a + len + 1, 12, ".").put(b, 12, "a").box(w, 1, w, 7, "#").box(w, 8, w, 9, "A").put(3, 9, "P").put(21, 9, "E");
    return { g, name: "Thin ice", solution: `${b},9 w t40 w x` }; } },
  { from: 4, make: n => {   // hold the wind for me
    const b = n(7, 10), w = n(13, 16), top = n(4, 7), g = new Grid().box(w, top - 1, w + 1, 12, "x").box(w + 2, top, 22, 12, "#").put(3, 12, "P").put(b, 12, "a").put(21, top - 1, "E");
    return { g, name: "Hold the wind", solution: `4,12 w ${b},12 w g . x` }; } },
  { from: 5, make: n => {   // the same hop, again and again
    const k = n(3, 4), s = n(9, 10), g = new Grid().box(0, 10, 4, 10, "#").box(4, 11, 4, 12, "A").put(2, 12, "E").put(6, 12, "P").put(8, 11, "--");
    for (let i = 1; i <= k; i++) g.put(Math.min(21, s + i * 3 - 1), 13 - i * 2, "==");
    g.put(Math.min(21, s + k * 3), 12 - k * 2, "a");
    return { g, name: "Again", solution: `6,12 w 9,10 w ${s},12 w t5 w ${"g . ".repeat(k)}x` }; } },
  { from: 6, make: n => {   // you hold mine, I hold yours
    const a = n(6, 8), B = a + n(2, 3), d = a * 2 - 2, g = new Grid().box(3, 9, 23, 9, "#").put(1, 9, "--").put(1, 11, "--").box(a, 1, a, 5, "#").box(a, 6, a, 8, "A").box(18, 1, 18, 5, "#").box(18, 6, 18, 8, "D").put(n(a + 3, 15), 8, "b").put(3, 12, "P").put(a, 12, "a").box(B, 10, B, 12, "B").put(d, 12, "d").put(21, 8, "E");
    const b = g.g[8].indexOf("b");
    return { g, name: "My turn, yours", solution: `2,12 w ${a},12 w 2,12 2,10 4,8 g . ${b},8 g . x` }; } },
  { from: 8, make: n => {   // the lift
    const c = n(12, 15), g = new Grid().put(6, 11, "--").put(3, 9, "--").put(3, 12, "P").box(c + 5, 5, 22, 12, "#").put(21, 4, "E");
    for (const [r, x] of [[11, c + 3], [9, c], [7, c + 3], [5, c]] as const) g.put(x, r, "==");
    return { g, name: "Lift", solution: `4,12 w 7,10 4,8 w ${c},12 w t5 w J12 t30 g . g . x` }; } },
  { from: 9, make: n => {   // the other way round
    const m = n(10, 12), g = new Grid().put(m, 12, "m").put(m + 2, 12, "P").put(m - 4, 11, "==").put(m - 7, 9, "==").put(m - 6, 8, "a").put(m + 4, 11, "--").put(m + 7, 9, "--").box(20, 10, 22, 10, "#").box(20, 11, 20, 12, "A").put(22, 12, "E");
    return { g, name: "Looking glass", solution: `${m + 1},12 w ${m + 4},10 ${m + 7},8 w ${m},12 w t5 w g . x` }; } },
];

/** The nth floor of a climb: always the same for the same seed. */
export function floor(seed: number, n: number): Room {
  const r = rng(seed * 7919 + n * 104729), pick = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const open = PATTERNS.map((p, i) => ({ p, i })).filter(x => x.p.from <= n);
  const last = n > 0 ? rngPick(seed, n - 1) : -1;
  let i = rngPick(seed, n); if (i === last) i = open[(open.findIndex(o => o.i === i) + 1) % open.length].i;
  const m = PATTERNS[i].make(pick);
  return { id: `n-${n}`, name: m.name, zone: Math.floor(n / 4) % 6, map: m.g.rows(), solution: m.solution };
}
function rngPick(seed: number, n: number) { const open = PATTERNS.filter(p => p.from <= n), r = rng(seed * 31 + n * 7); r(); return PATTERNS.indexOf(open[Math.floor(r() * open.length)]); }
export const patternCount = PATTERNS.length;
export const makePattern = (i: number, seed: number): Room => { const r = rng(seed), m = PATTERNS[i].make((a, b) => a + Math.floor(r() * (b - a + 1))); return { id: `p${i}`, name: m.name, zone: 0, map: m.g.rows(), solution: m.solution }; };
