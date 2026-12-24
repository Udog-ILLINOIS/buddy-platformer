import { Climb, PARTS } from "../src/climb.ts";
import { T } from "../src/sim.ts";

/** A climb that begins on the floor of this part, at column x. */
export function at(part: string, x: number, seed: number) {
  const c = new Climb(seed, part), top = c.rows - 3 - PARTS[part].map.length;   // its top row, in rows of the map
  c.man.x = x * T + 3; c.man.y = (top + PARTS[part].map.length - 1) * T - 14; c.man.vx = c.man.vy = 0; c.bud.x = c.man.x; c.bud.y = c.man.y; c.mist = c.man.y + 400; for (let i = 0; i < 40; i++) c.step(0); return c;
}

// Somebody who climbs: looks at the planks above, walks to an edge, jumps, steers.
const goTo = (c: Climb, x: number) => { for (let n = 0; n < 200 && Math.abs(c.man.x + 5 - x) > 3; n++) { c.step(c.man.x + 5 < x ? 2 : 1); if (!c.man.ground) return; } };
export type P = { r: number; a: number; b: number; k: boolean; s: number };
export function planks(c: Climb, r0: number, r1: number): P[] { const o: P[] = []; for (let r = r0; r <= r1; r++) for (let x = 1; x < 23; x++) { const ch = c.cell(x, r); if (!"-k#".includes(ch)) continue; let b = x; while (b < 22 && c.cell(b + 1, r) === ch) b++; let s = 0; for (let q = x; q <= b; q++) if (c.cell(q, r - 1) === "S") s = q; o.push({ r, a: x, b, k: ch === "k", s }); x = b; } return o; }
/** walk to a take-off point, jump, steer onto the plank */
export function hop(c: Climb, f: P, t: P): Climb | null { const cx = c.man.x + 5, offs = [f.a * T + 3, f.b * T + 13, (t.a - 1) * T + 6, (t.b + 1) * T + 10, (t.a + t.b + 1) * 8].filter(x => x >= f.a * T && x <= (f.b + 1) * T).sort((a, b) => Math.abs(a - cx) - Math.abs(b - cx));
  for (const o of offs) for (const hold of [24, 15]) { const w = c.clone(); if (f.s) { if (w.man.ground) goTo(w, f.s * T + 8); } else goTo(w, o); if (!w.man.ground && !f.s) continue; for (let i = 0; i < 110; i++) { const tx = Math.max(t.a * T + 8, Math.min(t.b * T + 8, w.man.x + 5)), d = Math.abs(tx - w.man.x - 5) < 3 ? 0 : tx > w.man.x + 5 ? 2 : 1; w.step(d | (i < hold ? 4 : 0)); w.mist = 1e6; if (t.s && w.ev.some(e => e.t === "spring" && e.who === 0 && Math.abs(e.y - t.r * T) < T)) return w; if (i > 5 && w.man.ground && w.man.on !== 1) break; } if (w.man.ground && w.man.on === -1 && Math.abs(w.man.y + 14 - t.r * T) < 2 && w.man.x + 9 >= t.a * T && w.man.x <= (t.b + 1) * T) return w; }
  return null; }
/** From the floor in row `r` up to the row `foot`, plank by plank, never on a rotten one if `sound`. */
export function ascend(c: Climb, r: number, foot: number, sound: boolean): Climb | null {
  const f = planks(c, r, r)[0], seen = new Set([`${f.r},${f.a}`]), q = [{ w: c, f }];
  while (q.length) { const { w, f } = q.shift()!; for (const t of planks(w, Math.max(foot, f.r - 9), f.r).sort((a, b) => a.r - b.r)) { const id = `${t.r},${t.a}`; if (seen.has(id) || sound && t.k) continue; const n = hop(w, f, t); if (!n) continue; if (t.r === foot) return n; seen.add(id); q.push({ w: n, f: t }); } }
  return null;
}
