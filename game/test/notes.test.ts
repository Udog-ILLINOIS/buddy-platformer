// The play notes: what is written down, that old saves still load, and that the reader understands what the game writes.
import test from "node:test";
import assert from "node:assert/strict";
import { Game, type Host } from "../src/game.ts";
import { read as load } from "../src/save.ts";
import { fresh } from "./taught.ts";
import { ROOMS } from "../src/levels.ts";
import { HINTS, COACH } from "../src/hints.ts";
import { LEFT, RIGHT, WATCH, GO, World } from "../src/sim.ts";
import { Player } from "./solver.ts";
import { read, reasons, summary, trouble } from "../tools/playnotes.ts";

const host: Host = { save() {}, sfx() {}, volumes() {}, keyName: a => a, rebind() {}, fullscreen() {}, copy: async () => true };
const room = (name: string) => ROOMS.find(r => r.name === name)!;
const md = "| 1-2 Watch me | 99 | 6.3 | 4 |\n| 1-4 Up and over | 94 | 5.7 | 6 |\n| 4-2 Headwind | 85 | 11.2 | 9 |\n| 4-4 Gusts | 100 | 1.5 | 8 |\n";

test("notes: where you fell, how long nothing was new, and which help stood there", () => {
  const g = new Game(fresh(), host); g.enter(room("Up and over"));
  for (let i = 0; i < 400; i++) { g.tick(RIGHT); if (i % 4 === 0) g.draw(); }
  for (let i = 0; i < 1800; i++) { g.tick(0); if (i % 4 === 0) g.draw(); }
  const [p] = read(g.notes(), "a"), r = p.rows[0], n = g.save.notes["1-4"];
  assert.ok(n.falls >= 2); assert.equal(Object.values(r.fell).reduce((a, b) => a + b, 0), r.falls); assert.ok(Object.keys(r.fell).every(k => { const [x, y] = k.split(",").map(Number); return y === 13 && x >= 6 && x <= 10; }), "in the spikes");
  assert.ok(r.stall >= 25 && r.idle >= 20, `${r.stall} ${r.idle}`); assert.ok(r.stopped); assert.ok(r.help >= 10 && r.line.length > 10); assert.equal(r.state, "NOT DONE");
});

test("notes: time until the first way out, and playing it again doesn't change it", () => {
  const g = new Game(fresh(), host), r = room("Watch me"), log = new Player(r).play(r.solution).log;
  const run = () => { g.enter(r); for (const k of log) if (!g.out) g.tick(k); while (g.room === r) g.tick(0); };
  run(); const won = g.save.notes["1-2"].won!; assert.ok(won > 60); run();
  assert.equal(g.save.notes["1-2"].won, won); assert.equal(g.save.notes["1-2"].visits, 1); const [p] = read(g.notes(), "a"); assert.equal(p.rows[0].state, "done"); assert.equal(p.rows[0].t, Math.round(won / 60)); assert.equal(p.rows[0].last.length, 2);
});

test("notes: a photo left behind is written down, one taken is not", () => {
  const g = new Game(fresh(), host); g.save.notes["2-1"] = { t: 60, falls: 0, hints: 0, resets: 0, undos: 0, skips: 0, lessons: 1 }; g.save.cleared["2-1"] = 60;
  assert.match(g.notes(), /photo missed/); g.save.photos.push("Amber"); assert.doesNotMatch(g.notes(), /photo missed/);
});

test("notes: old saves and broken ones still load, and nothing in them is about the person", () => {
  const old = { ...fresh(), notes: { "1-2": { t: 600, falls: 1, hints: 0, resets: 0, undos: 0, skips: 0, lessons: 2 }, "1-3": { t: 60 }, "1-4": null } };
  const s = load(JSON.stringify(old)), g = new Game(s, host); assert.match(g.notes(), /1-2 Watch me: NOT DONE, 10s, falls 1, lessons 2/); assert.match(g.notes(), /1-3 Leg up: NOT DONE, 1s, falls 0/); assert.ok(!s.notes["1-4"]);
  g.enter(room("Watch me")); for (let i = 0; i < 60; i++) g.tick(0); assert.equal(s.notes["1-2"].t, 660);
});

test("notes stay small: an hour in every room is far below what a browser keeps", () => {
  const g = new Game(fresh(), host); g.enter(room("Up and over")); for (let i = 0; i < 12000; i++) g.tick(i % 200 < 150 ? RIGHT : i % 7 ? 4 : LEFT);
  assert.ok(JSON.stringify(g.save.notes["1-4"]).length < 1200);
});

test("the reader: ranks, gives a reason, and says what the machine missed", () => {
  const a = `Twins play notes\nbuilt x, played 9 min, now in 4-4\n1-2 Watch me: done, 20s, falls 0, lessons 1, hints 0, resets 0, rewinds 0\n1-4 Up and over: done, 41s, falls 1, lessons 2, hints 0, resets 0, rewinds 1\n4-2 Headwind: done, 80s, falls 0, lessons 2, hints 0, resets 0, rewinds 0\n4-4 Gusts: NOT DONE, 300s, falls 9, lessons 6, hints 2, resets 3, rewinds 4\n    stopped here, at 9,8\n    fell at: 11,13 x6  12,13 x2  3,13 x1\n    nothing new for 90s, mostly at 9,8\n`;
  const p = read(a.replace(/^ +/gm, "> "), "ben"); assert.equal(p.length, 1); assert.equal(p[0].rows.length, 4); assert.deepEqual(p[0].rows[3].fell, { "11,13": 6, "12,13": 2, "3,13": 1 });
  assert.ok(trouble(p[0].rows[3]) > 3 * trouble(p[0].rows[2])); assert.match(reasons([p[0].rows[3]])[0], /8 of 9 falls are at 11,13/);
  const s = summary([...p, ...read(a + a, "two")], md); assert.match(s, /1\. 4-4 Gusts/); assert.match(s, /MISSED/); assert.match(s, /^3 players/);
  const o = read("Twins play notes\n1-2 Watch me: SKIPPED, 23s, falls 0, lessons 1, hints 2, resets 0, rewinds 0\nnight best 0, pats 1", "old"); assert.equal(o[0].rows[0].hints, 2); assert.doesNotThrow(() => summary(o, md));
});

test("words of the first rooms: a right lesson after a wrong one is called right; a wrong one isn't sent off", () => {
  const w = new World(room("Watch me")), hold = (k: number, n: number) => { for (let i = 0; i < n; i++) w.step(k); }, press = (k: number) => { w.step(0); w.step(k); w.step(0); }, say = () => COACH["Watch me"](w)!;
  hold(RIGHT, 40); hold(0, 10); press(WATCH); hold(RIGHT, 70); press(WATCH); assert.match(say(), /doesn't end on the red button/);
  press(GO); hold(0, 150); assert.match(say(), /missed/);
  hold(LEFT, 110); hold(0, 10); press(WATCH); for (let i = 0; i < 200 && !w.on("a"); i++) w.step(RIGHT); hold(0, 15); press(WATCH); assert.ok(w.on("a")); assert.match(say(), /now they know that walk/);
  hold(RIGHT, 40); hold(0, 20); assert.ok(!w.on("a")); assert.match(say(), /^press \[go\]/);
  assert.ok(HINTS["Watch me"].length);
});

test("what they had not said yet at the door is said in the next room", () => {
  const g = new Game(fresh(), host), r = room("Come in"), log = new Player(r).play(r.solution).log; g.enter(r); g.zoneCard = 0; for (let i = 0; i < 100; i++) g.tick(0);
  for (const k of log) if (!g.out) g.tick(k); while (g.room === r) g.tick(0);
  assert.equal(g.room.id, "1-2"); assert.equal(g.lines.at(-1)?.[1], "come on. i'll show you."); assert.ok(g.talk); assert.ok(g.lines.length < 4);
  g.enter(room("Ferry")); assert.equal(g.talk, null);
});
