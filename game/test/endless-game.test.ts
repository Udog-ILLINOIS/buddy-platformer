import test from "node:test";
import assert from "node:assert/strict";
import { Game, OK, HINT, RESTART, UNDO, type Host } from "../src/game.ts";
import { floor, zoneAt, STRETCH, type Floor } from "../src/endless.ts";
import { KEEPSAKES, NIGHT, TALES, lit, firefly, newNight, up as climbUp, offer, choose, burn, cap, seedOf, today, type Keep } from "../src/night.ts";
import { read } from "../src/save.ts";
import { fresh } from "./taught.ts";
import { wrap } from "../src/scene.ts";
import { textW } from "../src/gfx.ts";
import { LEFT, RIGHT, JUMP, DOWN, World } from "../src/sim.ts";
import { Climber } from "./endless-player.ts";

const host: Host = { save() {}, sfx() {}, volumes() {}, keyName: a => a[0], rebind(_a, d) { d(); }, fullscreen() {}, copy: async () => true };
const tap = (g: Game, k: number) => { g.tick(k); g.tick(0); };
const night = (seed = 5) => { const g = new Game(fresh(), host); g.startNight("", seed); return g; };
/** Play the floor you are on by its own solution, with or without the firefly. */
function up(g: Game, bright = false) { const r = g.room as Floor, log = new Climber(r).play((bright && r.bright) || r.solution).log; for (let i = 0; g.room === r && i < log.length + 200; i++) { g.tick(log[g.w.frame] ?? 0); if (i % 40 === 0) g.draw(); } assert.notEqual(g.room, r, `stuck on ${r.name}`); }
const settle = (g: Game) => { while (g.slide) g.tick(0); };

test("the lamp goes out in the end, nobody is hurt, and the same tower can be tried again", () => {
  const g = night(); for (let i = 0; i < NIGHT.full / NIGHT.rate(0) + 200 && g.screen === "play"; i++) g.tick(0);
  assert.equal(g.screen, "nightover"); g.draw(); const map = g.room.map; g.tick(0); tap(g, OK); assert.equal(g.screen, "play"); assert.deepEqual(g.room.map, map);
});
test("a stretch, a landing, a choice, and on: the twin always comes along", () => {
  const g = night(); for (let i = 0; i < STRETCH; i++) up(g, true);
  const n = g.night!; assert.equal(n.n, STRETCH); assert.ok(n.offer && n.offer[0] !== n.offer[1]); assert.equal(g.save.best, STRETCH);
  settle(g); const l = n.light; for (let i = 0; i < 300; i++) g.tick(0); g.draw(); assert.equal(n.light, l, "the lamp rests on a landing");
  const want = n.offer[1]; for (let i = 0; i < 500 && n.offer; i++) g.tick(RIGHT | (i % 40 < 20 ? JUMP : 0)); assert.equal(n.offer, null);
  assert.ok(n.kept.includes(want) || want === "soup" || want === "dare"); assert.equal(g.room.id, `n-${STRETCH}`); settle(g); g.draw(); up(g);
});
test("one firefly is one firefly, also after a reset or a rewind", () => {
  for (let seed = 1; seed < 30; seed++) { const g = night(seed); up(g); const f = g.room as Floor; if (!f.bright) continue;
    const log = new Climber(f).play(f.bright.split(" * ")[0] + " *").log; settle(g); for (let i = 0; i < log.length + 40; i++) g.tick(log[g.w.frame] ?? 0); assert.equal(g.night!.flies, 1);
    for (let i = 0; i < 300; i++) g.tick(UNDO); for (let i = 0; i < log.length + 40; i++) g.tick(log[g.w.frame] ?? 0); g.draw(); assert.equal(g.night!.flies, 1);
    tap(g, RESTART); for (let i = 0; i < log.length + 40; i++) g.tick(log[g.w.frame] ?? 0); assert.equal(g.night!.flies, 1); return; }
  assert.fail("no firefly anywhere");
});
test("a hint costs light, once per floor", () => { const g = night(); settle(g); g.tick(0); const l = g.night!.light; tap(g, HINT); g.draw(); assert.ok(g.hint && l - g.night!.light >= NIGHT.hint); const m = g.night!.light; tap(g, HINT); tap(g, HINT); assert.ok(m - g.night!.light < 10); });
test("keepsakes: each does what it says", () => {
  const w = new World((night().room)), t = () => newNight(3), run = (k: Keep, mode: World["mode"], keys = 1) => { const n = t(); n.kept = [k]; n.moved = true; w.mode = mode; const l = n.light; burn(n, w, keys); return l - n.light; };
  const usual = run("jar", "wait"); assert.ok(usual > 0); assert.equal(run("clock", "go"), 0); assert.equal(run("clock", "wait"), usual); assert.ok(run("ticket", "watch") < usual); 
  const s = t(); s.kept = ["string"]; burn(s, w, 0); assert.equal(s.light, NIGHT.full); burn(s, w, 1); assert.ok(s.light < NIGHT.full);
  const m = t(); m.kept = ["matches"]; m.light = 0.1; assert.ok(burn(m, w, 1)); assert.deepEqual(m.kept, []); m.light = 0.1; assert.ok(!burn(m, w, 1));
  const o = t(); o.light = 100; o.offer = ["soup", "lamp"]; choose(o, 0); assert.equal(o.light, cap(o)); o.offer = ["soup", "lamp"]; choose(o, 1); assert.equal(cap(o), NIGHT.full * 1.3);
  for (let i = 0; i < 40; i++) { const n = t(); n.n = i * 5; n.kept = (Object.keys(KEEPSAKES) as Keep[]).filter(k => k !== "soup").slice(0, i % 8); const [a, b] = offer(n); assert.ok(a && b && !n.kept.includes(a) && !n.kept.includes(b)); }
});
test("tonight is the same tower for everybody, tomorrow's is another", () => { assert.equal(seedOf("2026-12-24"), seedOf("2026-12-24")); assert.notEqual(seedOf("2026-12-24"), seedOf("2026-12-25")); assert.match(today(new Date(2026, 0, 5)), /^2026-01-05$/); });
test("old saves load, broken night entries fall back", () => { const s = read('{"best":7,"cleared":{"1-1":60}}'); assert.equal(s.best, 7); assert.equal(s.tonight.best, 0); const b = read('{"tonight":5,"tales":"x"}'); assert.equal(b.tales, 0); const g = new Game(b, host); g.screen = "night"; g.draw(); });
test("everything the twins say at night fits on the screen", () => { for (const [, s] of TALES.flat()) assert.ok(textW(s) < 300, s); for (const k of Object.values(KEEPSAKES)) assert.ok(wrap(k.does, 118, night().scene.keys).length <= 4, k.does); });
test("the night menu starts tonight's tower", () => { const g = new Game(fresh(), host); g.save.cleared["3-1"] = 1; g.screen = "night"; g.draw(); g.tick(0); tap(g, DOWN); tap(g, OK); assert.equal(g.night!.date, ""); g.toTitle(); g.screen = "night"; g.sel = 0; g.prev = 0; tap(g, OK); assert.equal(g.night!.date, today()); void LEFT; });
test("solved floors are remembered for the next tower, never for tonight's, and the same tower again is the same", () => {
  const g = night(); assert.deepEqual(g.save.solved, [(g.room as Floor).kind]); const known = ["amber", "lift"]; g.save.solved = [...known];
  g.startNight("", 9); const a = g.room.map.join(); assert.deepEqual(g.night!.known, known);
  const n = g.night!; g.save.solved.push("two"); g.startNight(n.date, n.seed, n.from, n.known); assert.equal(g.room.map.join(), a);
  g.startNight("2026-12-24"); assert.deepEqual(g.night!.known, []);
  assert.deepEqual(read('{"best":7}').solved, []); assert.deepEqual(read('{"solved":[1,"amber",null]}').solved, ["amber"]); assert.deepEqual(read('{"solved":"x"}').solved, []);
});
test("three fireflies between two landings: two gifts, or one and the wind; and the count begins again", () => {
  for (const wind of [false, true]) {
    const t = newNight(7); t.n = 4; firefly(t); firefly(t); assert.equal(lit(t), false); firefly(t); assert.equal(lit(t), true);
    assert.equal(climbUp(t, floor(7, 4), 600), true); const o = t.offer!, x = t.extra!, gift = o.find(k => k !== "dare")!; assert.ok(o.includes("dare") && x && !o.includes(x));
    choose(t, o.indexOf(wind ? "dare" : gift) as 0 | 1); assert.deepEqual([...t.kept].sort(), (wind ? [gift] : [gift, x]).sort()); assert.equal(t.windy, wind ? STRETCH : 0); assert.equal(t.caught, 0); assert.equal(t.extra, null);
  }
  const q = newNight(7); firefly(q, true); assert.equal(lit(q), true);
});
test("another tower begins in another part of the building", () => { const g = night(); for (let i = 0; i < 40; i++) { const n = g.night!; n.n = i % 12; const was = [zoneAt(n.seed, n.from), zoneAt(n.seed, n.n)]; g.startNight(); assert.ok(!was.includes(g.room.zone)); } });
test("[go] with nothing shown yet says so in words", () => { const g = night(); for (let i = 0; i < 40; i++) g.tick(0); g.tick(64); g.tick(0); assert.match(g.toast.s, /not shown/); });
test("your twin alone at the door: they wait, and the game says so", () => {
  const g = night(); for (let i = 0; i < 60; i++) g.tick(0); const w = g.w, r = w.level.map.findIndex(m => m.includes("E")), c = w.level.map[r].indexOf("E"); w.bud.x = c * 16 + 3; w.bud.y = r * 16 + 2; g.toast.t = 0;
  for (let i = 0; i < 20 && !g.toast.t; i++) g.tick(0); assert.match(g.toast.s, /wait at the door/); assert.equal(w.done, false);
});
test("a match is struck where you can see it, and a hint closes once it is read", () => {
  const g = night(); for (let i = 0; i < 40; i++) g.tick(0); const n = g.night!; n.kept = ["matches"]; n.light = 3; for (let i = 0; i < 6; i++) g.tick(0);
  assert.match(g.toast.s, /last match/); assert.ok(g.flare > 0 && n.light > 100 && !n.kept.length); g.draw();
  g.tick(HINT); g.tick(0); assert.ok(g.hint > 0); const light = n.light; for (let i = 0; i < 900 && g.hint; i++) g.tick(0); assert.equal(g.hint, 0); assert.ok(light > n.light);
});
