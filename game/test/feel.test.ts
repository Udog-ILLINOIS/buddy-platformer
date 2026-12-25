import { test } from "node:test";
import assert from "node:assert/strict";
import { SFX } from "../src/audio.ts";
import { hero, HW, HX, HY, type Pose } from "../src/hero.ts";
import { ALL as ROOMS } from "../src/both/book.ts";
import { WAYS } from "../src/both/ways.ts";
import { Scene, type Heard } from "../src/scene.ts";
import { World, parseMoves, type Level } from "../src/sim.ts";

const flat = (put: [number, number, string][], zone = 0): Level => { const g = Array.from({ length: 14 }, (_, r) => [...(r > 11 ? "#".repeat(24) : ".".repeat(24))]); for (const [c, r, s] of put) [...s].forEach((ch, i) => { g[r][c + i] = ch; }); return { id: "feel", name: "feel", zone, map: g.map(r => r.join("")) }; };
const run = (l: Level, keys: string) => { const w = new World(l), s = new Scene(), out: Heard[] = []; s.enter(w); for (const k of parseMoves(keys)) { w.step(k); s.tick(); out.push(...s.sounds); } return { w, s, out }; };

test("every sound a room makes exists, and looking never changes the world", () => {
  for (const r of ROOMS) {
    const log = parseMoves(WAYS[r.id].way), w = new World(r), bare = new World(r), s = new Scene(); s.enter(w);
    log.forEach((k, i) => { w.step(k); bare.step(k); s.tick(); if (i % 40 === 0) s.draw(); for (const h of s.sounds) { assert.ok(SFX[h.k], `${r.id}: ${h.k}`); assert.ok(h.vol > 0 && h.vol < 2.6 && h.rate > 0.6 && h.rate < 1.4 && h.x >= -16 && h.x <= w.cols * 16 + 16, `${r.id}: ${JSON.stringify(h)}`); } });
    assert.deepEqual([w.man.x, w.man.y, w.bud.x, w.bud.y, w.done], [bare.man.x, bare.man.y, bare.bud.x, bare.bud.y, bare.done], r.id);
  }
});
test("a step is heard for every foot, in the voice of the floor", () => {
  for (const [zone, k] of [[0, "wood"], [2, "iron"], [3, "grass"], [4, "glass"]] as const) { const n = run(flat([[2, 11, "P"], [20, 11, "Q"]], zone), "R120").out.filter(h => h.k === k).length; assert.ok(n >= 9 && n <= 12, `${k} ${n}`); }
});
test("a long fall lands harder than a hop, and only that shakes the picture", () => {
  const hop = run(flat([[4, 11, "P"], [16, 11, "Q"]]), ".5 J2 .30"), jump = run(flat([[4, 11, "P"], [16, 11, "Q"]]), ".5 J30 .16"), fall = run(flat([[2, 2, "P"], [16, 11, "Q"], [1, 3, "##"]]), "R30 .40"), vol = (r: { out: Heard[] }) => r.out.find(h => h.k === "land")!.vol;
  assert.ok(vol(hop) < vol(jump) && vol(jump) < vol(fall)); assert.ok(!jump.out.some(h => h.k === "thud")); assert.ok(fall.out.some(h => h.k === "thud"));
});
test("a button is heard where it is", () => { const p = run(flat([[4, 11, "P"], [16, 11, "Q"], [7, 11, "a"]]), "R40").out.find(h => h.k === "press")!; assert.equal(p.x, 7 * 16 + 8); });
test("when a room is done the world stands still: nothing is heard twice", () => { const { w, s } = run(flat([[4, 11, "P"], [16, 11, "Q"], [6, 11, "E"]]), "R20"); assert.ok(w.done); s.tick(); s.tick(); assert.equal(s.sounds.length, 0); });
test("squashing never touches the eyes, and the feet stay on the ground", () => {
  const base: Pose = { who: 0, move: "stand", step: 0, arm: "none", wig: 0, blink: false, look: 0, breath: 0, glad: false, flow: 0, rise: 0, flap: 0 }, dark = 0x2c1a28;
  for (let sq = -4; sq <= 3; sq++) { const f = hero({ ...base, sq }); let eyes = 0; for (let y = 1; y < HY + 12; y++) for (let x = HX + 3; x < HX + 10; x++) if (f.get(x, y) === dark && f.get(x + 1, y) === 0xf4dcc4 && f.get(x - 1, y) !== dark) eyes++; assert.ok(eyes >= 4, `${sq}: ${eyes}`); assert.ok([...Array(HW).keys()].some(x => f.get(x, HY + 13) >= 0 && f.get(x, HY + 13) !== dark), `${sq}`); }
});
test("a room, furniture and all, is painted quickly", () => {
  for (const r of ROOMS) { const w = new World(r), s = new Scene(), t = performance.now(); s.enter(w); assert.ok(performance.now() - t < 700, `${r.name}: ${performance.now() - t} ms`); }
});
