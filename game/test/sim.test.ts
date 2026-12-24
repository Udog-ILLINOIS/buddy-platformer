import test from "node:test";
import assert from "node:assert/strict";
import { World, T, RIGHT, JUMP, WATCH, GO, LEFT, type Level } from "../src/sim.ts";
import { ROOMS } from "../src/levels.ts";
import { Player } from "./solver.ts";

const wide = (rows: string[]): Level => ({ id: "t", name: "t", zone: 0, map: rows });
const flat = (n = 40) => wide(["#" + ".".repeat(n) + "#", ...Array(8).fill("#" + ".".repeat(n) + "#"), "#..P" + ".".repeat(n - 3) + "#", "#".repeat(n + 2)]);

test("he does exactly what you did, from the same place", () => {
  const w = new World(flat());
  const seq = [WATCH, 0, ...Array(30).fill(RIGHT), ...Array(20).fill(RIGHT | JUMP), ...Array(10).fill(LEFT), ...Array(70).fill(0), WATCH, 0];
  for (const k of seq) w.step(k);
  const you = { x: w.man.x, y: w.man.y };
  for (let i = 0; i < 90; i++) w.step(RIGHT);   // out of his way (he would land on your head)
  w.step(GO);
  for (let i = 0; i < 200; i++) w.step(0);
  assert.equal(w.bud.x, you.x); assert.equal(w.bud.y, you.y);
});

test("the same moves from elsewhere give the same path, shifted", () => {
  const w = new World(flat());
  for (const k of [WATCH, 0, ...Array(25).fill(RIGHT), ...Array(15).fill(RIGHT | JUMP), 0, 0]) w.step(k);
  for (let i = 0; i < 60; i++) w.step(0);
  w.step(WATCH);
  const x0 = w.bud.x;
  const run = () => { const a = w.bud.x; w.step(GO); for (let i = 0; i < 150; i++) w.step(0); return w.bud.x - a; };
  const d1 = run(), d2 = run(), d3 = run();
  assert.ok(d1 > 40, `moved ${d1} from ${x0}`); assert.equal(d1, d2); assert.equal(d2, d3);
});

test("the preview ends where he ends", () => {
  const w = new World(flat());
  for (const k of [WATCH, 0, ...Array(25).fill(RIGHT), ...Array(15).fill(RIGHT | JUMP), 0, WATCH, 0]) w.step(k);
  for (let i = 0; i < 60; i++) w.step(0);
  const p = w.preview().at(-1)!;
  w.step(GO); for (let i = 0; i < 150; i++) w.step(0);
  assert.equal(p.x, w.bud.x + 5); assert.equal(p.y, w.bud.y + 7);
});

test("jump heights: 2 tiles alone, 3 from his head, more when he jumps under you", () => {
  const w = new World(flat());
  const floor = w.man.y; let top = floor;
  for (let i = 0; i < 60; i++) { w.step(JUMP); top = Math.min(top, w.man.y); }
  const h = floor - top;
  assert.ok(h > 2 * T + 4 && h < 3 * T - 4, `jump ${h}px`);
  assert.ok(h + 14 > 3 * T + 4 && h + 14 < 4 * T - 1, `from his head ${h + 14}px`);
});

test("you ride on his head when he walks", () => {
  const p = new Player(flat());
  p.play("4,9 w R40 w 4,9 J14 t30");
  assert.equal(p.w.man.on, 1, p.where());
  const gap = p.w.man.x - p.w.bud.x, x0 = p.w.man.x;
  p.play("g .");
  assert.ok(p.w.man.x > x0 + 40, p.where()); assert.equal(p.w.man.x - p.w.bud.x, gap); assert.equal(p.w.man.on, 1);
});

test("calling him over keeps the moves he knows", () => {
  const p = new Player(flat());
  p.play("w R30 w"); const n = p.w.tape.length;
  p.play("20,9 w t10 w");
  assert.equal(p.w.tape.length, n); assert.ok(Math.abs(p.w.bud.x - p.w.man.x) < 1);
});

test("a copy of the world has everything the world has", () => {
  const w = new World(flat()); w.step(WATCH); for (let i = 0; i < 30; i++) w.step(RIGHT);
  const c = w.clone(); assert.deepEqual(Object.keys(c).sort(), Object.keys(w).sort());
  for (let i = 0; i < 90; i++) { const k = i % 40 < 20 ? RIGHT | JUMP : LEFT; w.step(k); c.step(k); }
  w.ev = c.ev = []; assert.deepEqual(c, w);
});

test("where your twin leads, the way they show really works", () => {
  for (const r of ROOMS.filter(q => q.lead && /[ij]/.test(q.map.join("")))) {
    const w = new World(r); for (let i = 0; i < 20; i++) w.step(0); w.step(GO);
    const hidden = r.map.join("").match(/[ij]/g)!.length;
    for (let i = 0; i < 1500 && w.mode === "go"; i++) { w.step(0); assert.equal(w.budDead, 0, `${r.name}: they fall at ${w.bud.x},${w.bud.y}`); }
    let e = 0; r.map.forEach(m => { if (m.includes("E")) e = m.indexOf("E"); });
    for (let i = 0; i < 60; i++) w.step(0);
    assert.ok(Math.abs(w.bud.x / T - e) < 5, `${r.name}: they stop at ${w.bud.x / T}, the door is at ${e}`); assert.ok(w.seen.size * 2 >= hidden, `${r.name}: they show ${w.seen.size} of ${hidden}`);
  }
});
