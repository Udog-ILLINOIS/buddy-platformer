// Breadth first over held keys: the shortest way through a room where the keys move both.
import { World, LEFT, RIGHT, JUMP, type Level, type Body } from "../../src/sim.ts";
export const ACTS = [0, LEFT, RIGHT, JUMP, LEFT | JUMP, RIGHT | JUMP];
const q = (n: number, s: number) => Math.round(n / s);
const bk = (b: Body) => `${q(b.x, 2)},${q(b.y, 3)},${q(b.vx, .9)},${q(b.vy, 1.6)},${b.ground ? 1 : 0}${b.rising ? 1 : 0}${b.prev & JUMP ? 1 : 0}`;
const key = (w: World) => (w.got ? "*" : "") + bk(w.man) + "|" + bk(w.bud) + "|" + (w.on("a") ? 1 : 0) + (w.on("b") ? 1 : 0) + (w.on("d") ? 1 : 0) + "|" + [...w.crumble].map(([i, t]) => i + ":" + (t >> 4)).join() + "|" + w.plats.map(p => q(p.px, 6) + "," + q(p.py, 6)).join() + (w.level.duo === "echo" ? "|" + w.trail.filter((_, i) => i % 9 === 0).join("") : "");
export interface Solved { ok: boolean; keys: number[]; seen: number; steps: number }
/** Steps of a walker's flood from the doors, in tiles: how far each cell is from being home. */
function far(l: Level, goal = "E"): Float64Array {
  const R = l.map.length, C = l.map[0].length, d = new Float64Array(R * C).fill(99), Q: number[] = [];
  l.map.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === goal) { d[y * C + x] = 0; Q.push(y * C + x); } }));
  for (let h = 0; h < Q.length; h++) { const i = Q[h], x = i % C, y = Math.floor(i / C); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= C || Y >= R || l.map[Y][X] === "#") continue; const k = Y * C + X; if (d[k] === 99) { d[k] = d[i] + 1; Q.push(k); } } }
  return d;
}
/** Weighted best first (cost so far + w * how far the worse and the better of the two still are). weight 0 = breadth first: exact, slow. */
export function solve(l: Level, o: { hold?: number; max?: number; depth?: number; weight?: number; star?: boolean } = {}): Solved {
  const hold = o.hold ?? 7, max = o.max ?? 250000, depth = o.depth ?? 260, W = o.weight ?? 1.6;
  interface N { w: World; up: N | null; a: number; d: number; c: number }   // c: what it cost: a step each, and three for every change of keys, so ways look like a person playing
  const D = far(l), DS = o.star ? far(l, "*") : D, C = l.map[0].length, R = l.map.length;
  const at = (b: Body, D: Float64Array) => D[Math.min(R - 1, Math.max(0, Math.floor((b.y + 7) / 16))) * C + Math.min(C - 1, Math.max(0, Math.floor((b.x + 5) / 16)))];
  const h = (w: World) => { if (o.star && !w.got) return Math.round(W * 1.3 * (Math.min(at(w.man, DS), at(w.bud, DS)) + 25)); const a = at(w.man, D), b = at(w.bud, D); return Math.round(W * (Math.max(a, b) + .5 * Math.min(a, b)) * 1.3); };
  const w0 = new World(l), seen = new Set([key(w0)]), B: N[][] = []; const put = (n: N) => { const f = n.c + h(n.w); (B[f] ??= []).push(n); };
  put({ w: w0, up: null, a: 0, d: 0, c: 0 });
  for (let f = 0; f < B.length && seen.size < max; f++) for (let n = B[f]?.pop(); n && seen.size < max; f = Math.max(-1, Math.min(f, lo)), n = B[f]?.pop()) {
    var lo = f; if (n.d >= depth) continue;
    for (const a of ACTS) {
      const w = n.w.clone(); for (let i = 0; i < hold && !w.done && w.failed < 0; i++) w.step(a);
      if (w.failed >= 0 || (o.star && w.done && !w.got)) continue;
      if (w.done) { const ks = [a]; for (let m: N | null = n; m?.up; m = m.up) ks.unshift(m.a); return { ok: true, keys: ks.flatMap(k => Array(hold).fill(k)), seen: seen.size, steps: ks.length }; }
      const k = key(w); if (seen.has(k)) continue; seen.add(k); const m = { w, up: n, a, d: n.d + 1, c: n.c + 1 + (a !== n.a ? 3 : 0) }; lo = Math.min(lo, m.c + h(w)); put(m);
    }
  }
  return { ok: false, keys: [], seen: seen.size, steps: seen.size >= max ? -1 : 0 };   // steps 0: every state was looked at, there is no way
}
/** The way through as a careless player would find it: only looks at one of the two. */
export function naive(l: Level, who: 0 | 1): boolean {
  const g = l.map.map(r => r.replace(who === 0 ? "Q" : "P", "."));   // alone in the room, that one's own shortest way
  const solo: Level = { ...l, map: g.map(r => who === 1 ? r.replace("Q", "P") : r) };
  const s = one(solo); if (!s) return false;
  const w = new World(l); for (const k of s) { w.step(k); if (w.failed >= 0) return false; } for (let i = 0; i < 90 && !w.done; i++) { w.step(0); if (w.failed >= 0) return false; } return w.done;
}
function one(l: Level): number[] | null {
  interface N { w: World; up: N | null; a: number; d: number }
  const D = far(l), C = l.map[0].length, R = l.map.length, h = (w: World) => Math.round(1.5 * D[Math.min(R - 1, Math.max(0, Math.floor((w.man.y + 7) / 16))) * C + Math.min(C - 1, Math.max(0, Math.floor((w.man.x + 5) / 16)))]);
  const w0 = new World(l); w0.bud.ghost = true; w0.bud.x = -900; const park = (w: World) => { w.bud.x = -900; w.bud.y = 0; w.bud.vy = 0; }, seen = new Set<string>([bk(w0.man)]), B: N[][] = [[{ w: w0, up: null, a: 0, d: 0 }]];
  for (let f = 0; f < B.length && seen.size < 40000;) { const n = B[f]?.pop(); if (!n) { f++; continue; } if (n.d > 200) continue;
    for (const a of ACTS) { const w = n.w.clone(); let hit = false; for (let i = 0; i < 7 && w.failed < 0 && !hit; i++) { w.step(a); park(w); hit = (w.home & 1) === 1; }
      if (w.failed >= 0) continue; if (hit) { const ks = [a]; for (let m: N | null = n; m?.up; m = m.up) ks.unshift(m.a); return ks.flatMap(k => Array(7).fill(k)); }
      const k = bk(w.man) + [...w.crumble.keys()].join(); if (seen.has(k)) continue; seen.add(k); const g = n.d + 1 + h(w); (B[g] ??= []).push({ w, up: n, a, d: n.d + 1 }); f = Math.min(f, g); } }
  return null;
}
/** How often the solution still works when every change of key comes up to n frames early or late: 1 = easy on the hands. */
export function forgiving(l: Level, keys: number[], n = 3, tries = 60): number {
  const runs: [number, number][] = []; for (const k of keys) { const r = runs[runs.length - 1]; if (r && r[0] === k) r[1]++; else runs.push([k, 1]); }
  let good = 0, s = 7; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let t = 0; t < tries; t++) { const w = new World(l); for (const [k, c] of runs) { const m = Math.max(1, c + Math.round((rnd() * 2 - 1) * n)); for (let i = 0; i < m && !w.done && w.failed < 0; i++) w.step(k); } for (let i = 0; i < 40 && !w.done && w.failed < 0; i++) w.step(0); if (w.done) good++; }
  return good / tries;
}
