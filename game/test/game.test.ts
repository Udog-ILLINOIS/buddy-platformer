import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { Game, OK, PAUSE, BACK, HINT, UNDO, type Host } from "../src/game.ts";
import { ROOMS } from "../src/levels.ts";
import { read, type Save } from "../src/save.ts";
import { fresh } from "./taught.ts";
import { TALK, ALONG } from "../src/story.ts";
import { PHOTOS } from "../src/photos.ts";
import { HINTS, COACH, HOW } from "../src/hints.ts";
import { wrap } from "../src/scene.ts";
import { DOWN, GO, LEFT, RIGHT, USE, WATCH, World } from "../src/sim.ts";
import { Player } from "./solver.ts";

const cuts: string[] = [];
let stored: Save | null = null;
const host: Host = { save: s => { stored = structuredClone(s); }, sfx() {}, volumes() {}, keyName: a => a[0], rebind(_a, d) { d(); }, fullscreen() {}, copy: async () => true };
const tap = (g: Game, k: number) => { g.tick(k); g.tick(0); };
/** If a film is running: note which, see that a tap does not end it, and hold a key to skip it. */
const skipFilm = (g: Game) => { if (!g.film) return; cuts.push(g.film.name); for (let i = 0; i < 5; i++) tap(g, OK); assert.ok(g.film, "a tap must not skip"); g.draw(); for (let i = 0; i < 60 && g.film; i++) g.tick(OK); assert.equal(g.film, null, "holding skips"); g.tick(0); };

test("start to ending, through the real menus", () => {
  const g = new Game(fresh(), host); g.draw();
  tap(g, OK); skipFilm(g);
  assert.equal(g.screen, "play"); assert.deepEqual(cuts, ["intro"]);
  for (const r of ROOMS.slice(0, -1)) {
    assert.equal(g.room.id, r.id);
    const log = new Player(r).play(r.solution).log;
    for (let guard = 0; g.room === r && guard < log.length + 1800 && !g.film; guard++) g.tick(log[g.w.frame] ?? 0);
    skipFilm(g); assert.notEqual(g.room.id, r.id, `stuck in ${r.id}`); g.draw();
  }
  assert.ok(g.room.roof);
  for (let i = 0; i < 320; i++) g.tick(0);
  g.draw(); tap(g, USE);
  for (let i = 0; i < 640; i++) { if (g.film) skipFilm(g); g.tick(0); if (i % 60 === 0) g.draw(); }
  assert.equal(g.screen, "end"); assert.ok(stored!.finished); assert.deepEqual(cuts, ["intro", "halfway", "night", "ending"]);
  assert.equal(Object.keys(stored!.cleared).length, ROOMS.length);
  tap(g, OK); assert.equal(g.screen, "title");
});

test("pause, skip a room, settings and back", () => {
  const g = new Game(fresh(), host); tap(g, OK); skipFilm(g); for (let i = 0; i < 60; i++) g.tick(0);
  tap(g, PAUSE); assert.equal(g.screen, "pause"); g.draw();
  tap(g, DOWN); tap(g, DOWN); tap(g, OK); assert.equal(g.room.id, "1-2"); assert.equal(stored!.cleared["1-1"], undefined);
  for (let i = 0; i < 60; i++) g.tick(0);
  tap(g, PAUSE); tap(g, DOWN); tap(g, DOWN); tap(g, DOWN); tap(g, OK); assert.equal(g.screen, "settings"); g.draw();
  for (let i = 0; i < 6; i++) tap(g, DOWN); tap(g, OK); assert.equal(g.screen, "controls"); g.draw();
  tap(g, BACK); tap(g, BACK); assert.equal(g.screen, "pause"); tap(g, BACK); assert.equal(g.screen, "play");
});

test("holding a key through a change of screen does nothing twice", () => {
  const g = new Game(fresh(), host); tap(g, OK); skipFilm(g); for (let i = 0; i < 60; i++) g.tick(0);
  for (let i = 0; i < 5; i++) g.tick(g.screen === "play" ? PAUSE : BACK);   // the same Esc key, held
  assert.equal(g.screen, "pause"); g.tick(0); tap(g, BACK); assert.equal(g.screen, "play");
});

test("restarting keeps the moves he knows", () => {
  const g = new Game(fresh(), host); tap(g, OK); g.enter(ROOMS[1]); for (let i = 0; i < 20; i++) g.tick(0);
  tap(g, WATCH); for (let i = 0; i < 20; i++) g.tick(2); g.tick(0); tap(g, WATCH);
  const n = g.w.tape.length; assert.ok(n > 10); g.restart(); assert.equal(g.w.tape.length, n);
});

test("rewinding gives back exactly the world that was, lesson and all", () => {
  const g = new Game(fresh(), host); tap(g, OK); g.enter(ROOMS[1]); for (let i = 0; i < 40; i++) g.tick(0);
  tap(g, WATCH); for (let i = 0; i < 30; i++) g.tick(2); g.tick(0); tap(g, WATCH);
  const f = g.w.frame, x = g.w.man.x, n = g.w.tape.length, l = g.lessons; assert.equal(l, 1);
  for (let i = 0; i < 80; i++) g.tick(1);
  tap(g, WATCH); for (let i = 0; i < 10; i++) g.tick(2); tap(g, WATCH); assert.equal(g.lessons, 2);
  while (g.w.frame > f) g.tick(UNDO);
  g.draw(); assert.equal(g.lessons, 1); assert.equal(g.w.tape.length, n); assert.ok(Math.abs(g.w.man.x - x) < 2);
  for (let i = 0; i < 400; i++) g.tick(UNDO); g.draw(); assert.ok(g.w.frame < 4); g.tick(0); assert.equal(g.screen, "play");
  assert.equal(g.save.notes["1-2"].undos, 2 - 1); assert.match(g.notes(), /1-2 Watch me: NOT DONE/);
});

test("nobody is left behind, nobody dies: a fall only carries you back", () => {
  const g = new Game(fresh(), host), r = ROOMS.find(q => q.name === "Up and over")!; g.enter(r);
  for (let i = 0; i < 200 && !g.w.dead; i++) g.tick(2); assert.ok(g.w.dead); g.draw(); const t = g.w.tape;
  for (let i = 0; i < 60; i++) g.tick(0); assert.equal(g.w.dead, 0); assert.equal(g.w.tape, t); assert.ok(g.w.man.ground);
  const names = new Set(ROOMS.map(q => q.name)); for (const k of Object.keys(TALK)) assert.ok(names.has(k), k);
  const log = new Player(ROOMS[1]).play(ROOMS[1].solution).log; g.enter(ROOMS[1]); for (const k of log) if (!g.out) g.tick(k);
  assert.ok(g.out > 44, "far apart: your twin comes over first"); while (g.out > 1) { g.tick(0); g.draw(); } assert.equal(g.room.id, "1-2"); g.tick(0); assert.equal(g.room.id, "1-3");
});

test("one set of rules: in every room your twin waits until you show or tell them something, and [watch] and [go] work", () => {
  for (const r of ROOMS.filter(q => !q.roof)) {
    const w = new World(r); for (let i = 0; i < 20; i++) w.step(0); assert.equal(w.mode, "wait", r.name); const x = w.bud.x;
    for (let i = 0; i < 8; i++) w.step(RIGHT); for (let i = 0; i < 40; i++) w.step(0); assert.equal(w.bud.x, x, `${r.name}: they move by themselves`);
    w.step(WATCH); assert.equal(w.mode, "watch", r.name); for (let i = 0; i < 6; i++) w.step(LEFT); w.step(0); w.step(WATCH); assert.equal(w.mode, "wait", r.name); assert.equal(w.tape.length, 6, r.name);
    w.step(0); w.step(GO); assert.equal(w.mode, "go", r.name);
  }
});

test("photos: every memory room has one, and every photo has a room", () => {
  assert.deepEqual(PHOTOS.map(p => p.room), ROOMS.filter(r => r.map.some(m => m.includes("*"))).map(r => r.name));
  const g = new Game(fresh(), host); g.save.photos = ROOMS.map(r => r.name); g.save.cleared["1-1"] = 1; g.screen = "photos"; g.draw(); g.screen = "rooms"; g.draw(); g.screen = "title"; g.draw();
});

test("every room but the roof has hints, all of them fit and use real keys", () => {
  const names = new Set(ROOMS.map(r => r.name)), g = new Game(fresh(), host);
  for (const n of [...Object.keys(HINTS), ...Object.keys(COACH)]) assert.ok(names.has(n), `no room called ${n}`);
  const words = [...HOW, ...Object.values(HINTS).flat()];
  for (const m of readFileSync(new URL("../src/hints.ts", import.meta.url), "utf8").matchAll(/"[^"]*"/g)) for (const k of m[0].matchAll(/\[([a-z]+)\]/g)) assert.ok(k[1] in g.scene.keys, k[0]);
  for (const s of words) { for (const m of s.matchAll(/\[(\w+)\]/g)) assert.ok(m[1] in g.scene.keys, m[0]); assert.ok(wrap(s, 270, g.scene.keys).length <= 4, s); }
  for (const r of ROOMS) {
    if (r.roof) continue;
    const n = HINTS[r.name]?.length; assert.ok(n, r.name);
    g.enter(r); g.zoneCard = 0; for (let i = 1; i <= n; i++) { tap(g, HINT); if (!g.hint) { g.draw(); tap(g, HINT); } assert.equal(g.hint, i); g.draw(); }
    tap(g, HINT); assert.equal(g.hint, 0);
  }
});

test("a broken save doesn't stop the game", () => { for (const s of [null, "", "{", "[]", '{"cleared":5,"memories":3}', '{"settings":{"binds":{}}}']) { const g = new Game(read(s), host); g.draw(); tap(g, OK); } });

test("a long lesson replaced by a few steps: it says so, and rewind brings it back", () => {
  const g = new Game(fresh(), host), hold = (k: number, n: number) => { for (let i = 0; i < n; i++) g.tick(k); };
  g.enter(ROOMS.find(r => r.name === "Wait for me")!); g.zoneCard = 0; hold(0, 300);
  tap(g, WATCH); hold(RIGHT, 80); tap(g, WATCH); const long = g.w.tape.length;
  assert.ok(long >= 50); assert.equal(g.scrap, 0);
  hold(0, 20); tap(g, WATCH); hold(LEFT, 15); tap(g, WATCH);
  assert.ok(g.w.tape.length <= 45); assert.ok(g.scrap > 0); g.draw();
  for (let i = 0; i < 60 && g.w.tape.length !== long; i++) g.tick(UNDO); g.tick(0); assert.equal(g.w.tape.length, long); assert.equal(g.scrap, 0);
});

test("a second [go] halfway: it says that you stopped them", () => {
  const g = new Game(fresh(), host), hold = (k: number, n: number) => { for (let i = 0; i < n; i++) g.tick(k); };
  g.enter(ROOMS.find(r => r.name === "Wait for me")!); g.zoneCard = 0; hold(0, 300);
  tap(g, WATCH); hold(RIGHT, 80); tap(g, WATCH); hold(0, 10);
  tap(g, GO); hold(0, 20); assert.equal(g.halt, 0); tap(g, GO); assert.ok(g.halt > 0); g.draw();
  tap(g, GO); assert.equal(g.halt, 0); hold(0, 200); assert.equal(g.w.mode, "wait"); assert.equal(g.halt, 0);
});

test("the endless climb is out of the menu", () => { const g = new Game(fresh(), host); for (const r of ROOMS) g.save.cleared[r.id] = 60; assert.ok(!g.items().some(i => /endless|climb$/.test(i.label))); });
test("a save from before rooms were replaced goes on at the same floor", () => {
  for (const [at, rooms, want] of [["1-6", 2, "1-1"], ["2-7", 2, "2-1"], ["3-6", 2, "3-1"], ["6-4", 2, "6-1"], ["5-1", 1, "4-1"]] as const) {
    const g = new Game(read(JSON.stringify({ rooms, at, cleared: { "1-1": 60, "3-1": 50 }, few: { "1-2": 1 }, memories: ["3-6", "2-1"] })), host), i = ROOMS.findIndex(r => r.id === g.save.at);
    assert.equal(g.save.at, want); for (let k = 0; k <= i; k++) assert.ok(g.unlocked(k), `${at}: room ${k}`); assert.deepEqual(g.save.photos, [], "numbers from before mean other rooms now");
    g.screen = "title"; g.items()[0].act!(); assert.equal(g.room.id, want); g.screen = "rooms"; g.draw();
  }
  const s = read('{"rooms":2,"at":"1-1","cleared":{"1-1":60},"finished":true}'); assert.ok(s.finished); assert.equal(Object.keys(s.cleared).length, ROOMS.length); assert.equal(read('{"rooms":2,"at":"1-2","cleared":{"1-1":60,"5-2":9}}').cleared["4-1"], 0); assert.deepEqual(read("{}").cleared, {}); assert.deepEqual(read(JSON.stringify(s)), s);
});

test("an open hint makes room for the help that knows where you are, and comes back when asked", () => {
  const g = new Game(fresh(), host), r = ROOMS.find(q => q.name === "Headwind")!; g.enter(r); for (let i = 0; i < 400; i++) g.tick(0);
  tap(g, HINT); assert.equal(g.hint, 1); tap(g, HINT); assert.equal(g.hint, 0, "help for this very spot"); assert.ok(COACH.Headwind(g.w)); tap(g, HINT); assert.equal(g.hint, 2); for (let i = 0; i < 2000; i++) g.tick(0); assert.equal(g.hint, 2, "reading takes as long as it takes");
  for (let i = 0; i < 1000 && g.hint; i++) g.tick(i % 60 < 30 ? 1 : 2); assert.equal(g.hint, 0); g.draw(); tap(g, HINT); assert.equal(g.hint, 2); tap(g, HINT); assert.equal(g.hint, 0, "and back to this spot"); tap(g, HINT); assert.equal(g.hint, 3); tap(g, HINT); assert.equal(g.hint, 0); tap(g, HINT); assert.equal(g.hint, 3);
});

test("on the roof only the wave is left, and it says so", () => {
  const g = new Game(fresh(), host); g.enter(ROOMS.at(-1)!); for (let i = 0; i < 300; i++) g.tick(0);
  tap(g, WATCH); for (let i = 0; i < 60; i++) g.tick(2); tap(g, GO); assert.equal(g.w.mode, "wait"); assert.equal(g.w.tape.length, 0); for (let i = 0; i < 200; i++) g.tick(0); g.draw(); tap(g, USE); assert.ok(g.waved > 0);
});

test("a key tapped while the next room slides in is not lost", () => {
  const g = new Game(fresh(), host); g.enter(ROOMS[0]); g.tick(0); g.enter(ROOMS[1], true); for (let i = 0; i < 5; i++) g.tick(0); tap(g, WATCH); for (let i = 0; i < 40; i++) g.tick(0); assert.equal(g.w.mode, "watch");
  g.enter(ROOMS[2], true); for (let i = 0; i < 5; i++) g.tick(0); tap(g, HINT); for (let i = 0; i < 40; i++) g.tick(0); assert.equal(g.hint, 1); for (let i = 0; i < 40; i++) g.tick(0); assert.equal(g.hint, 1);
});

test("everything the live help can say fits its box", () => {
  const src = readFileSync(new URL("../src/hints.ts", import.meta.url), "utf8"), keys = new Game(fresh(), host).scene.keys;
  for (const pre of ["what they know doesn't take them up and across. go to the first mirror. there press [watch], jump to the left onto the block, then onto the wooden ledge, press [watch].", "what they know doesn't get them up here. go to the floor on the far left, a step before the block. there press [watch], jump onto the block, then onto the wooden ledge, and press [watch].", ...[...src.matchAll(/"([^"\n]{30,})"/g)].map(m => m[1])]) assert.ok(wrap(pre, 270, keys).length <= 5, pre);
});

test("help that is asked for is really on the screen, however long you have been in the room", () => {
  const g = new Game(fresh(), host), quiet: string[] = [];
  for (const r of ROOMS) {
    if (!COACH[r.name] || r.roof) continue; g.enter(r); for (let i = 0; i < 60 * 25; i++) g.tick(0);
    tap(g, HINT); g.draw(); tap(g, HINT); if (g.hint) { quiet.push(r.name); continue; }   // no live help here at the start: the next hint opened
    g.draw(); assert.ok(g.said, `${r.name}: the box is empty`); assert.equal(g.said, COACH[r.name](g.w), r.name);
  }
  assert.deepEqual(quiet, []);
});

test("long floors: the picture follows, a lamp needs both of you, and starting over goes back to it", () => {
  for (const r of ROOMS.filter(q => q.wide)) {
    const g = new Game(fresh(), host), log = new Player(r).play(r.solution).log; g.enter(r); let lit = 0, at = 0;
    for (const k of log) { if (g.out) break; g.tick(k); if (g.w.lit !== lit) { lit = g.w.lit; at = g.w.man.x; } const x = g.w.man.x - g.scene.cam; assert.ok(g.out || x > -2 && x < 384, `${r.name}: you are out of the picture at ${Math.round(g.w.man.x / 16)}`); }
    assert.ok(g.out, r.name); assert.ok(lit, `${r.name}: no lamp was lit`);
    g.enter(r); for (const k of log) { g.tick(k); if (g.w.lit) break; } at = g.w.man.x; const n = g.w.tape.length; for (let i = 0; i < 90; i++) g.tick(LEFT); g.restart(); assert.ok(g.w.lit); assert.ok(Math.abs(g.w.man.x - at) < 1, r.name); assert.equal(g.w.tape.length, n); g.draw();
  }
  const w = new World(ROOMS.find(r => r.name === "Closing time")!); w.man.x = w.lamps[0].x * 16; for (let i = 0; i < 30; i++) w.step(0); assert.equal(w.lit, 0, "alone it stays dark");
});
test("a save from before the long floors keeps everything, under the new numbers", () => {
  const s = read(JSON.stringify({ rooms: 3, at: "3-4", cleared: { "1-1": 60, "2-6": 50, "3-3": 70 }, few: { "2-6": 1 }, photos: ["Amber"], finished: false })), id = (n: string) => ROOMS.find(r => r.name === n)!.id;
  assert.equal(s.at, id("Up the clock")); assert.equal(s.cleared[id("Dress rehearsal")], 50); assert.equal(s.cleared[id("The cookie jar")], 70); assert.equal(s.few[id("Dress rehearsal")], 1); assert.deepEqual(s.photos, ["Amber"]);
});
test("what they say on the way is really said", () => {
  for (const [name, spots] of Object.entries(ALONG)) { const r = ROOMS.find(q => q.name === name)!; assert.ok(r.wide, name); const g = new Game(fresh(), host), log = new Player(r).play(r.solution).log, heard = new Set<unknown>(); g.enter(r); for (const k of log) { if (g.out) break; g.tick(k); heard.add(g.lines); } for (const [c, l] of spots) assert.ok(heard.has(l), `${name}, column ${c}`); }
});
