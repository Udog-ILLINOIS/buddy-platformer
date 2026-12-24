import test from "node:test";
import assert from "node:assert/strict";
import { make, KINDS } from "../src/endless.ts";
import { Climber, lazy } from "./endless-player.ts";
import { soloable } from "./solver.ts";

/** Every kind of floor, in several sizes: its own solution works, the firefly can be fetched, nobody gets out alone, and no idea can be solved without the one rule. */
export function kinds(part: number, of: number) {
  KINDS.forEach((k, i) => { if (i % of !== part) return; test(`${k.join(" ")}: works, also with the firefly, and not without your twin`, () => {
    for (let s = 1; s <= 4; s++) {
      const f = make(i, s * 977), show = (e: string) => `${e}\n${f.solution}\n${f.map.join("\n")}`; assert.ok(f.map.length === 14 && f.map.every(r => r.length === 24), show("size"));
      for (const way of [f.solution, f.bright]) if (way) { let p; try { p = new Climber(f).play(way); } catch (e) { assert.fail(show((e as Error).message)); } assert.ok(p.w.done && !p.w.deaths, show("not out, or fell")); if (way === f.bright) assert.ok(p.w.got, show("no firefly")); }
      if (s === 1 && f.needsBuddy !== false) assert.notEqual(soloable(f, 60000), "yes", show("you can leave without them"));
      if (s === 1 && k.length === 1) assert.notEqual(lazy(f), "yes", show("calling them over is enough, they never have to copy you"));
    }
  }); });
}
