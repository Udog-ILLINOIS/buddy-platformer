// Every room: is it well formed, does its solution work, can you leave without Buddy, is the memory reachable?
// One test file per zone, so node runs the zones at the same time.
import test from "node:test";
import assert from "node:assert/strict";
import { ROOMS } from "../src/levels.ts";
import { Player, soloable } from "./solver.ts";

export function testZone(zone: number, what: "solutions" | "solo") {
  const only = process.env.ROOM;
  for (const r of ROOMS.filter(r => r.zone === zone && (!only || r.id.startsWith(only)))) {
    if (what === "solo") {
      if (r.needsBuddy !== false) test(`${r.id} ${r.name}: needs Buddy`, t => { const s = soloable(r); assert.notEqual(s, "yes", "you can leave without him"); if (s === "gave up") t.diagnostic(`${r.id}: solo check ran out of budget`); });
      continue;
    }
    test(`${r.id} ${r.name}`, () => {
      r.map.forEach((row, i) => assert.equal(row.length, r.wide ? 48 : 24, `row ${i} is ${row.length} wide`));
      assert.equal(r.map.length, 14, "rows");
      const p = new Player(r).play(r.solution);
      if (!r.roof) assert.ok(p.w.done, `not out: ${p.where()}`);
      if (r.memory) { const q = new Player(r).play(r.memory); assert.ok(q.w.got, `memory: ${q.where()}`); q.idle(60); if (!q.w.done) q.play(r.solution); assert.ok(q.w.done, "stuck after the memory"); }
    });
  }
}
