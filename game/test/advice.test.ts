// What the help tells you to do has to work, also for someone who isn't quick. Ferry's advice failed 44 times out of 44 before anybody checked.
import test from "node:test";
import assert from "node:assert/strict";
import { ROOMS } from "../src/levels.ts";
import { GO, JUMP, RIGHT, type World } from "../src/sim.ts";
import { COACH } from "../src/hints.ts";
import { Player } from "./solver.ts";

const after = (name: string, script: string): World => { const p = new Player(ROOMS.find(r => r.name === name)!); for (const t of script.split(" ")) p.play(t); return p.w; };
const go = (w: World, wait: number) => { const v = w.clone(); v.step(0); v.step(GO); for (let i = 0; i < wait; i++) v.step(0); return v; };

test("Ferry: at the blue block, jump and hold right, wherever you called them and however long you wait", () => {
  for (const at of [8, 8.5, 9, 9.5, 9.8]) for (const lesson of [60, 75, 90]) for (const wait of [170, 220, 400]) for (const hold of [8, 24]) {
    const w = after("Ferry", "t5"); w.tape = Array(lesson).fill(RIGHT); w.bud.x = w.man.x = at * 16; w.man.y = w.bud.y - 13; w.man.vy = 0;
    for (let i = 0; i < 8; i++) w.step(0);
    const v = go(w, wait), falls = v.deaths;
    for (let i = 0; i < 200 && !v.done && v.deaths === falls; i++) v.step(RIGHT | (i < hold ? JUMP : 0));
    assert.ok(v.done, `called at ${at}, lesson ${lesson}, ${wait} frames after go, jump held ${hold}`);
  }
});

test("Gusts: when they step on the red button, hold right and don't let go", () => {
  const w = after("Gusts", "4,7 w L20 t30 R230 w 4,7 w t5 w"), start = go(w, 0);
  let red = 0; while (!start.on("a") && red < 400) { start.step(0); red++; }
  for (const late of [0, 8, 16, 24]) {
    const v = go(w, red + late), falls = v.deaths;
    for (let i = 0; i < 500 && !v.done && v.deaths === falls; i++) v.step(RIGHT);
    assert.ok(v.done, `${late} frames after they stepped on it`);
  }
});

test("The top shelf: it says now when a jump with right held reaches the shelf", () => {
  const w = after("The top shelf", "6,12 w J24 t20 w 7,12 w t5 w J12 t30"); w.before = 9999; const v = go(w, 0); let said = 0;
  for (let i = 0; i < 40; i++) {
    if (COACH["The top shelf"](v)?.startsWith("now: jump")) {
      said++; const u = v.clone(); for (let k = 0; k < 160; k++) u.step(RIGHT | (k < 20 ? JUMP : 0));
      if (said <= 20) assert.ok(u.done || u.man.y < 116, `said now, ${said} frames in`);
    }
    v.step(0);
  }
  assert.ok(said >= 20, `only for ${said} frames`);
});

test("Stage door: shut in together on the right, you can let yourselves out and still finish", () => {
  const r = ROOMS.find(r => r.name === "Stage door")!, p = new Player(r);
  for (const t of `2,10 8,8 w t5 w 2,12 14,12 w t5 w 10,12 w t5 w ${r.solution}`.split(" ")) p.play(t);
  assert.ok(p.w.done);
});

test("Wait for me: the lesson may start anywhere, and the help knows it", () => {
  for (const from of ["4,12", "2,12", "7,12"]) {
    const w = after("Wait for me", `${from} w R${from === "2,12" ? 78 : from === "7,12" ? 28 : 60} t150 R65 t180 L150 w`); w.before = 9999;
    assert.match(COACH["Wait for me"](w)!, /they know the way: red, green, yellow/, `shown from ${from}`);
  }
  const p = new Player(ROOMS.find(r => r.name === "Wait for me")!);
  for (const t of "4,12 w R60 t150 R65 t180 L150 w 4,12 w t5 w 2,10 3,8 g".split(" ")) p.play(t);
  for (let i = 0; i < 700 && !p.w.done; i++) p.w.step(RIGHT);
  assert.ok(p.w.done, "shown from the start, then only holding right");
});

test("The cookie jar: it says where to stand, whatever way the climb was shown", () => {
  const climbs: Record<string, [number, number][]> = {
    "one jump, then the next": [[6, 28], [0, 20], [6, 28], [0, 40]], "up against the block": [[6, 28], [0, 20], [6, 28], [0, 40]], "a run-up": [[2, 38], [6, 20], [0, 20], [6, 20], [0, 40]], "short jumps": [[6, 20], [2, 20], [0, 10], [6, 20], [2, 10], [0, 40]],
  };
  for (const [name, keys] of Object.entries(climbs)) {
    const w = after("The cookie jar", name === "up against the block" ? "3,12 w" : "2,12 w"); w.before = 9999;
    for (const [k, n] of keys) for (let i = 0; i < n; i++) w.step(k);
    w.step(32); w.step(0);
    const help = () => COACH["The cookie jar"](w) ?? "", walk = (stop: () => boolean, k: number) => { for (let i = 0; i < 300 && !stop(); i++) w.step(k); for (let i = 0; i < 12; i++) w.step(0); };
    if (name === "a run-up") { assert.match(help(), /doesn't fit|up to the block/, name); continue; }
    assert.match(help(), /they know the climb|right here/, name);
    w.man.y = 190; w.man.x = 9.5 * 16; w.step(0);
    walk(() => /^right here/.test(help()), RIGHT);
    for (let i = 0; i < 2; i++) { w.step(32); for (let k = 0; k < 60; k++) w.step(0); }
    walk(() => !/to the right/.test(help()), RIGHT);
    assert.match(help(), /stay there, and press/, `${name}: ${help()}`);
    w.step(GO); for (let i = 0; i < 200 && w.mode === "go"; i++) w.step(0);
    assert.ok(w.on("a"), `${name}: on the button`);
  }
});

test("Break a leg: whoever presses go up at the glass still has time to walk round", () => {
  const r = ROOMS.find(r => r.name === "Break a leg")!;
  for (const wait of [0, 120, 240, 360]) {
    const p = new Player(r); for (const t of `2,10 1,8 4,7 w R120 w g t${wait} 2,12 12,10 16,9 x`.split(" ")) p.play(t);
    assert.ok(p.w.done, `waited ${wait} frames upstairs`);
  }
});

test("The cookie jar: with them on your head under the ledge, a jump straight up is enough", () => {
  for (const x of [15.8, 16.5, 17, 18.2]) for (const hold of [14, 28]) {
    const w = after("The cookie jar", "t5"); w.before = 9999; w.man.x = w.bud.x = x * 16; w.man.y = 193.9; w.bud.y = w.man.y - 13;
    for (let i = 0; i < 10; i++) w.step(0);
    assert.match(COACH["The cookie jar"](w)!, /jump straight up/, `at ${x}`);
    for (let i = 0; i < 90; i++) w.step(i < hold ? JUMP : 0);
    assert.ok(w.on("a"), `at ${x}, held ${hold}`);
  }
});

test("Wait for me: through red, then holding right is enough, also two seconds late", () => {
  for (const wait of [0, 60, 120]) {
    const p = new Player(ROOMS.find(r => r.name === "Wait for me")!);
    for (const t of "10,12 w 17,12 t130 2,12 w 4,12 2,10 3,8 8,8 g".split(" ")) p.play(t);
    for (let i = 0; i < 700 && !p.w.done; i++) p.w.step(i < wait ? 0 : RIGHT);
    assert.ok(p.w.done, `started ${wait} frames late`);
  }
});

test("Kite: the planks on the left are climbed by jumping straight up", () => {
  for (const x of [2.1, 2.6, 3.1]) {
    const w = after("Kite", "t5"); w.man.x = x * 16; for (let i = 0; i < 5; i++) w.step(0);
    for (let n = 0; n < 3; n++) { for (let i = 0; i < 24; i++) w.step(JUMP); for (let i = 0; i < 40; i++) w.step(0); }
    assert.ok(w.man.y < 7 * 16, `from ${x}, got to ${(w.man.y / 16).toFixed(1)}`);
  }
});
