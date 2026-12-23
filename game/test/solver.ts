// Plays the game without a screen. `Player` finds the key presses that take you to a tile by searching
// the real simulation, so a room's solution can be written as a few plain steps and checked for real.
import { World, T, LEFT, RIGHT, JUMP, DOWN, USE, WATCH, GO, type Level } from "../src/sim.ts";

const ACTS = [0, LEFT, RIGHT, JUMP, LEFT | JUMP, RIGHT | JUMP, DOWN], THROWS = [...ACTS, USE];
const q = (v: number, s: number) => Math.round(v / s);

function key(w: World, coarse: number, throws: boolean): string {
  const m = w.man, b = w.bud;
  return [q(m.x, coarse), q(m.y, 3), q(m.vx, 0.6), q(m.vy, 0.9), m.coyote ? 1 : 0, m.prev & JUMP, m.key,
    w.on("a") ? 1 : 0, w.on("b") ? 1 : 0, w.on("d") ? 1 : 0, w.locks.size, w.got ? 1 : 0, ...(throws ? w.keys.flatMap(k => [q(k.x, 10), q(k.y, 10), k.held]) : []),
    w.mode === "follow" ? 0 : q(b.x, 8), w.mode === "follow" ? 0 : q(b.y, 8), w.mode === "go" ? q(w.frame, 8) : w.plats.length ? q(w.plats[0].t % w.plats[0].period, 8) : 0, w.crumble.size ].join();
}

/** Search for inputs that make `goal` true. Returns null if nothing within the budget does. */
export function search(w0: World, goal: (w: World) => boolean, tx?: number, ty?: number, budget = 60000, coarse = 3, hold = 4, throws = false, info?: { full: boolean }): number[] | null {
  if (goal(w0)) return [];
  type N = { w: World; path: N | null; a: number; g: number };
  const heur = (w: World) => tx === undefined ? 0 : (Math.abs(w.man.x + 5 - tx) / 1.75 + Math.abs(w.man.y + 14 - ty!) / 2) / hold * (w0.plats.length ? 2 : 1);   // with moving platforms: greedy, any way there will do
  const buckets: N[][] = [];
  let cur = 0;
  const push = (n: N) => { const f = Math.max(cur, Math.floor(n.g + heur(n.w))); (buckets[f] ??= []).push(n); };
  const seen = new Set<string>([key(w0, coarse, throws)]);
  push({ w: w0, path: null, a: 0, g: 0 });
  let count = 0;
  for (let f = 0; f < buckets.length; f++) {
    cur = f;
    const bk = buckets[f];
    while (bk?.length) {
      const n = bk.pop()!;
      for (const a of throws ? THROWS : ACTS) {
        const w = n.w.clone();
        const deaths = w.deaths;
        let hit = -1;
        for (let i = 0; i < hold; i++) { w.step(a); if (goal(w)) { hit = i + 1; break; } }
        if (w.deaths > deaths) continue;
        const nn: N = { w, path: n, a, g: n.g + 1 };
        if (hit > 0) {
          const out: number[] = Array(hit).fill(a);
          for (let p: N | null = n; p && p.path; p = p.path) out.unshift(...Array(hold).fill(p.a));
          return out;
        }
        const k = key(w, coarse, throws);
        if (seen.has(k)) continue;
        seen.add(k); push(nn);
        if (++count > budget) { if (info) info.full = false; return null; }
      }
    }
  }
  return null;
}

export class Player {
  w: World; log: number[] = [];
  constructor(level: Level, tape: number[] = []) { this.w = new World(level, tape); this.idle(20); }
  press(k: number) { this.log.push(k); this.w.step(k); }
  idle(n: number) { for (let i = 0; i < n; i++) this.press(0); }
  tap(k: number) { this.press(0); this.press(k); this.press(0); }
  run(k: number, n: number) { for (let i = 0; i < n; i++) this.press(k); }
  where() { const m = this.w.man, b = this.w.bud; return `you ${((m.x + 5) / T).toFixed(1)},${((m.y + 13) / T).toFixed(1)} buddy ${((b.x + 5) / T).toFixed(1)},${((b.y + 13) / T).toFixed(1)} ${this.w.mode}`; }
  /** Stand still on tile (c, r): the cell your body is in. */
  to(c: number, r: number, budget = 60000) {
    const tx = c * T + 8, ty = r * T + T;
    const p = search(this.w, w => w.man.ground && Math.abs(w.man.x + 5 - tx) <= 4 && Math.abs(w.man.y + 14 - ty) < 2 && Math.abs(w.man.vx) < 0.1, tx, ty, budget);
    if (!p) throw new Error(`${this.w.level.id}: can't get to ${c},${r} (${this.where()})`);
    for (const a of p) this.press(a);
    this.idle(3);
  }
  until(f: (w: World) => boolean, max = 900) {
    for (let i = 0; i < max; i++) { if (f(this.w)) return; this.press(0); }
    throw new Error(`${this.w.level.id}: waited too long (${this.where()})`);
  }
  exit(budget = 120000) {
    let e = [0, 0];
    this.w.level.map.forEach((row, r) => { const c = row.indexOf("E"); if (c >= 0) e = [c, r]; });
    const p = search(this.w, w => w.done, e[0] * T + 8, e[1] * T + T, budget);
    if (!p) throw new Error(`${this.w.level.id}: can't get out (${this.where()})`);
    for (const a of p) this.press(a);
  }
  /** "5,12" walk there | w start or end a lesson | g go | . wait for him to finish | u use | t<n> wait n frames
   *  l/r face | j jump in place | x leave | R<n>/L<n>/J.. hold keys n frames, e.g. RJ20 */
  play(script: string) {
    for (const s of script.trim().split(/\s+/)) {
      let m;
      if ((m = s.match(/^(\d+),(\d+)$/))) this.to(+m[1], +m[2]);
      else if (s === "w") this.tap(this.w.mode === "watch" ? GO : WATCH);
      else if (s === "g") { if (this.w.mode === "watch") this.tap(GO); this.tap(GO); }
      else if (s === ".") { this.until(w => w.mode !== "go" && w.bud.ground && !w.budDead && w.bud.vx === 0); this.idle(4); }
      else if (s === "u") this.tap(USE);
      else if (s === "x") this.exit();
      else if ((m = s.match(/^p(\d)$/))) {   // onto moving platform n
        const i = +m[1], pl = this.w.plats[i], q = search(this.w, w => w.man.on === 100 + i && Math.abs(w.man.vx) < 0.3, pl.px + pl.w * 8, pl.py);
        if (!q) throw new Error(`${this.w.level.id}: can't board ${i} (${this.where()})`);
        for (const a of q) this.press(a);
      }
      else if ((m = s.match(/^([dv])(\d)$/))) {   // d0: wait for the platform to come home, v0: to be at its far end
        const i = +m[2], far = m[1] === "v";
        this.until(w => { const p = w.plats[i], k = (1 - Math.cos(p.t / p.period * Math.PI * 2)) / 2; return far ? k > 0.98 : k < 0.02; });
      }
      else if ((m = s.match(/^ride(\d+)$/))) {   // still (or again) on his head, past column n
        const q = search(this.w, w => w.man.on === 1 && w.man.x > +m![1] * T, +m[1] * T, this.w.man.y);
        if (!q) throw new Error(`${this.w.level.id}: fell off (${this.where()})`);
        for (const a of q) this.press(a);
      }
      else if ((m = s.match(/^t(\d+)$/))) this.idle(+m[1]);
      else if ((m = s.match(/^([LRJDU]+)(\d+)$/))) {
        const map: Record<string, number> = { L: LEFT, R: RIGHT, J: JUMP, D: DOWN, U: USE };
        this.run([...m[1]].reduce((a, c) => a | map[c], 0), +m[2]); this.press(0);
      } else throw new Error("step? " + s);
    }
    return this;
  }
}

/** Can the exit be reached without ever calling on Buddy? (He waits where the room puts him.)
 *  "searched" = every reachable situation was tried; "gave up" = the budget ran out first. */
export function soloable(level: Level, budget = 150000): "yes" | "searched" | "gave up" {
  const w = new World(level), info = { full: true };
  for (let i = 0; i < 20; i++) w.step(0);
  if (search(w, x => x.done, undefined, undefined, budget, 5, 6, w.keys.length > 0, info)) return "yes";
  return info.full ? "searched" : "gave up";
}
