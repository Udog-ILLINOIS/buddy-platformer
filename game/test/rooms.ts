// Every room: is it well formed, does its solution work, can you leave without Buddy, is the memory reachable?
// One test file per zone, so node runs the zones at the same time.
import test from "node:test";
import assert from "node:assert/strict";
import { ROOMS } from "../src/levels.ts";
import { Player, soloable } from "./solver.ts";

export function testZone(zone: number) {
  const only = process.env.ROOM;
  for (const r of ROOMS.filter(r => r.zone === zone && (!only || r.id.startsWith(only)))) {
    test(`${r.id} ${r.name}`, () => {
      r.map.forEach((row, i) => assert.equal(row.length, 24, `row ${i} is ${row.length} wide`));
      assert.equal(r.map.length, 14, "rows");
      const p = new Player(r).play(r.solution);
      if (r.id !== "6-3") assert.ok(p.w.done, `not out: ${p.where()}`);
      if (r.memory) { const q = new Player(r).play(r.memory); assert.ok(q.w.got, `memory: ${q.where()}`); if (!q.w.done) q.exit(); }
      if (r.needsBuddy !== false) assert.ok(!soloable(r), "you can leave without him");
    });
  }
}
