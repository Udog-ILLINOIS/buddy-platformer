import test from "node:test";
import assert from "node:assert/strict";
import { Game, OK, PAUSE, BACK, type Host } from "../src/game.ts";
import { ROOMS } from "../src/levels.ts";
import { LESSONS, Stage, CW, CH } from "../src/lessons.ts";
import { fresh, read } from "../src/save.ts";
import { RIGHT, WATCH, JUMP } from "../src/sim.ts";
import { wrap } from "../src/scene.ts";
import { textW } from "../src/gfx.ts";
import { Player } from "./solver.ts";

const host: Host = { save() {}, sfx() {}, volumes() {}, keyName: a => ({ left: "A", right: "D", jump: "SPACE" })[a] ?? a[0], rebind() {}, fullscreen() {}, copy: async () => true };
const wait = (g: Game, n: number, k = 0) => { for (let i = 0; i < n; i++) g.tick(k); };

test("every lesson shows what it says, and can be shown again and again", () => {
  const keys = new Game(fresh(), host).scene.keys;
  for (const l of LESSONS) {
    assert.ok(l.room === "" || ROOMS.some(r => r.name === l.room), l.room); assert.equal(l.map.length, CH); for (const m of l.map) assert.equal(m.length, CW, `${l.id} ${m}`);
    for (const [s] of l.steps) { assert.ok(wrap(s, CW * 16 - 4, keys).length <= 3, s); for (const m of s.matchAll(/\[(\w+)\]/g)) assert.ok(m[1] in keys, s); }
    assert.ok(textW(l.title, 2) + 58 <= CW * 16 + 14, `${l.title}: too wide for the board`);
    const s = new Stage(l, 0); for (let round = 0; round < 2; round++) { let n = 0; while (!s.over) { s.tick(); assert.ok(++n < 1500, l.id); } assert.ok(l.good(s.w), `${l.id}, round ${round + 1}`); while (s.over) s.tick(); }
  }
});
test("whatever is new in a room has had its lesson by then", () => {
  const seen = new Set<string>(), need: [RegExp, string][] = [[/[o=]/, "amber"], [/u/, "blue"], [/c/, "rotten"], [/[wxy]/, "wind"], [/m/, "mirror"], [/\*/, "photo"], [/j/, "step"], [/[123]/, "lead"], [/\^/, "rewind"], [/-/, "thin"], [/[hg]/, "robe"], [/[<>]/, "belt"], [/_/, "ice"], [/l/, "lamp"]];
  for (const r of ROOMS) { for (const l of LESSONS) if (l.room === r.name) seen.add(l.id); for (const [re, id] of need) if (r.map.some(m => re.test(m))) assert.ok(seen.has(id), `${r.id} ${r.name}: ${id}`); }
});
test("a lesson opens the room once, holds the world still, and is not closed by the key that brought you", () => {
  const g = new Game(fresh(), host); g.enter(ROOMS[1]); wait(g, 10, JUMP); assert.equal(g.class.length, 1); const x = g.w.man.x;
  wait(g, 60, RIGHT); assert.equal(g.w.man.x, x); g.draw(); g.tick(0); g.tick(JUMP); assert.equal(g.class.length, 0); assert.ok(g.w.man.ground); wait(g, 3, JUMP); assert.ok(g.w.man.ground, "that press was for the lesson");
  g.tick(0); g.tick(WATCH); g.tick(0); assert.equal(g.w.mode, "watch"); g.draw(); g.enter(ROOMS[1]); assert.equal(g.class.length, 0);
  g.enter(ROOMS.find(r => r.name === "Come up here")!); assert.equal(g.class.length, 2); wait(g, 50); g.tick(PAUSE); assert.equal(g.class.length, 0); assert.equal(g.screen, "play");
});
test("how to play: the rules and every lesson, and back", () => {
  const g = new Game(fresh(), host); g.enter(ROOMS[2]); wait(g, 50); g.tick(OK); g.tick(0); g.tick(PAUSE); g.tick(0); g.items().find(i => i.label === "how to play")!.act!(); assert.equal(g.book?.l.room, "Leg up");
  for (let i = 0; i <= LESSONS.length; i++) { g.tick(RIGHT); g.tick(0); g.draw(); } assert.equal(g.book?.l.room, "Leg up"); g.tick(0); g.tick(BACK); assert.equal(g.screen, "pause");
});
test("a photo counts only once it has been touched", () => {
  const old = read(JSON.stringify({ rooms: 3, cleared: { "2-1": 5 }, memories: ["1-5", "2-1", "2-6", "3-4", "4-4", "5-2", "6-3"] })); assert.deepEqual(old.photos, [], "lists by number are not believed");
  assert.deepEqual(read('{"rooms":3,"photos":["Amber","Amber","Come in","x"]}').photos, ["Amber"]);
  const r = ROOMS.find(q => q.name === "Come up here")!;
  for (const [how, n] of [[r.solution, 0], [`${r.memory} 11,9 w t5 w x`, 1]] as const) {
    const g = new Game({ ...fresh(), taught: LESSONS.map(l => l.id) }, host); g.enter(r); let log: number[]; try { log = new Player(r).play(how).log; } catch { continue; }
    for (const k of log) if (g.room === r) g.tick(k); for (let i = 0; i < 700 && g.room === r; i++) g.tick(0);
    assert.notEqual(g.room, r); assert.equal(g.save.photos.length, n);
    assert.equal(g.items.call(Object.assign(g, { screen: "title" })).find(i => i.label === "photos")!.value!(), `${n} of 7`);
  }
});
