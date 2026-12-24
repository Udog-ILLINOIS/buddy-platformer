// The solver's player, with two more words for the night climb: "*" = go and touch the firefly, "?a" = wait until button a is down, "^c,r" = a run and a jump towards column c, as a person does it.
import { Player, search } from "./solver.ts";
import { T, World, LEFT, RIGHT, JUMP, DOWN, WATCH, type Level } from "../src/sim.ts";
export class Climber extends Player {
  play(script: string) {
    for (const s of script.trim().split(/\s+/)) {
      if (this.w.done) break;
      if (s === ".") { this.until(w => w.done || (w.mode !== "go" && w.bud.ground && !w.budDead && w.bud.vx === 0)); if (!this.w.done) this.idle(4); continue; }
      if (s[0] === "?") { this.until(w => w.on(s[1])); continue; }
      if (s[0] === "^") { const k = +s.slice(1).split(",")[0] * T + 8 > this.w.man.x + 5 ? RIGHT : LEFT; this.run(k, 8); this.run(k | JUMP, 16); this.run(k, 14); this.idle(10); this.until(w => w.man.ground); continue; }
      if (s !== "*") { super.play(s); continue; }
      const r = this.w.level.map.findIndex(m => m.includes("f")), c = this.w.level.map[r].indexOf("f");
      const p = search(this.w, w => w.got, c * T + 8, r * T + 14, 60000); if (!p) throw new Error(`${this.w.level.id}: can't reach the firefly (${this.where()})`);
      for (const a of p) this.press(a); this.press(0); this.until(w => w.man.ground);
    }
    return this;
  }
}

/** Can you get out by only calling your twin over ([watch] twice), never letting them copy anything? Then the floor doesn't ask for the one rule.
 *  Calls are tried where they could matter: at a button (or right above one), and beside a wall. "searched" = all of that was tried. */
export function lazy(level: Level, budget = 40000): "yes" | "searched" | "gave up" {
  const start = new World(level); for (let i = 0; i < 20; i++) start.step(0);
  const ACTS = [LEFT, RIGHT, JUMP, LEFT | JUMP, RIGHT | JUMP, DOWN], key = (w: World) => { const m = w.man, b = w.bud; return [Math.round(m.x / 6), Math.round(m.y / 5), Math.round(m.vx / 1.7), Math.round(m.vy / 1.5), m.on === 1 ? 1 : 0, m.ground ? 1 : 0, Math.round(b.x / 16), Math.round(b.y / 16), w.on("a"), w.on("b"), w.on("d")].join(); };
  const solid = (c: number, r: number) => "#u".includes(level.map[r]?.[c] ?? "#");
  const matters = (w: World) => { const c = Math.floor((w.man.x + 5) / T), r = Math.floor((w.man.y + 8) / T); return w.buttons.some(b => b.x === c && b.y >= r) || [-2, -1, 1, 2].some(d => solid(c + d, r) && solid(c + d, r - 2)); };
  let list = [start], count = 0; const seen = new Set([key(start)]);
  while (list.length) {
    const next: World[] = [];
    for (const w0 of list) for (let q = 0; q <= ACTS.length; q++) {
      const w = w0.clone(), falls = w.deaths;
      if (q === ACTS.length) { if (!w.man.ground || !matters(w) || Math.abs(w.bud.x - w.man.x) + Math.abs(w.bud.y - w.man.y) < 8) continue; for (const k of [0, WATCH, 0, WATCH, 0]) w.step(k); for (let i = 0; i < 24; i++) w.step(0); }
      else for (let i = 0; i < 8 && !w.done; i++) w.step(ACTS[q]);
      if (w.done) return "yes"; if (w.deaths > falls) continue;
      const k = key(w); if (seen.has(k)) continue; seen.add(k); next.push(w); if (++count > budget) return "gave up";
    }
    list = next;
  }
  return "searched";
}
