import test from "node:test";
import assert from "node:assert/strict";
import { floor, makePattern, patternCount } from "../src/endless.ts";
import { Player } from "./solver.ts";
for (let i = 0; i < patternCount; i++) test(`night pattern ${i} ${makePattern(i, 1).name}: 25 variations all solve`, () => {
  const bad: string[] = [], maps = new Set<string>();
  for (let s = 1; s <= 25; s++) { const r = makePattern(i, s * 977); const id = r.map.join(); if (maps.has(id)) continue; maps.add(id); try { const p = new Player(r).play(r.solution); if (!p.w.done) bad.push("not out"); } catch (e) { bad.push(`${(e as Error).message}\n${r.solution}\n${r.map.join("\n")}`); } }
  assert.equal(bad.length, 0, `${bad.length}/${maps.size} fail\n${bad[0]}`);
});
test("a climb is the same for the same seed", () => { for (let n = 0; n < 40; n++) assert.deepEqual(floor(5, n), floor(5, n)); });
