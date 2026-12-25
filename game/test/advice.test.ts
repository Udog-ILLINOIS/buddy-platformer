// What the help tells you to do has to work, also for someone who isn't quick. Ferry's advice failed 44 times out of 44 before anybody checked.
import test from "node:test";
import assert from "node:assert/strict";
import { ROOMS } from "../src/levels.ts";
import { GO, JUMP, LEFT, RIGHT, WATCH, World } from "../src/sim.ts";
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

test("Gusts: any walk to the right gets you both over, however late you are", () => {
  for (const walk of [20, 28, 40, 60, 95, 170]) for (const late of [0, 15, 25]) {
    const v = after("Gusts", `6,12 w R${walk} w 3,9 t95`); v.step(0); let red = -1, green = -1;
    for (let t = 0; t < 3000 && !v.done; t++) {
      const m = v.man, ledge = m.y < 160 && m.x < 80, island = m.ground && m.y < 112 && m.x < 160;
      red = v.on("a") ? red < 0 ? t : red : -1; green = v.on("b") ? green < 0 ? t : green : -1;
      const ask = v.mode === "wait" && t % 30 === 0 ? GO : 0;
      v.step(ledge ? red >= 0 && t >= red + late ? RIGHT : red < 0 ? ask : 0 : island ? green >= 0 && t >= green + late ? RIGHT : green < 0 ? ask : 0 : RIGHT);
    }
    assert.ok(v.done, `walk ${walk}, ${late} late: ${v.man.x / 16},${v.man.y / 16}`); assert.equal(v.deaths, 0);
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

/** Somebody who does exactly what the help says, and needs `slow` frames to read each new line. `act`: line -> keys, one per frame. */
function obey(name: string, slow: number, act: (s: string, w: World) => number[] | null, frames = 5000, air: (s: string, w: World) => number = () => 0): World {
  const w = new World(ROOMS.find(r => r.name === name)!); for (let i = 0; i < 20; i++) w.step(0); w.slow = true; let was = "", wait = 0, keys: number[] = [];
  for (let i = 0; i < frames && !w.done; i++) {
    const s = COACH[name](w) ?? ""; if (s !== was) { was = s; if (!keys.length) wait = slow; }
    if (keys.length) { w.step(keys.shift()!); continue; }
    if (!w.man.ground) { w.step(air(s, w)); continue; }
    if (wait-- > 0) { w.step(0); continue; }
    keys = s ? [...act(s, w) ?? []] : []; w.step(keys.shift() ?? 0);
  }
  return w;
}
const hold = (k: number, n: number): number[] => Array(n).fill(k), CALL = [WATCH, 0, 0, WATCH, 0, 0, 0, 0];

test("Come up here: doing what the help says opens the door, also from the bottom of the steps", () => {
  for (const slow of [0, 15, 40, 60]) for (const late of [0, 5, 9]) for (const fall of [0, 80]) { const l: string[] = [], w = obey("Come up here", slow, (s, w) => { note(l, s, w); return (
    w.frame < fall ? [LEFT] : /climb back up/.test(s) ? w.man.x > 4.6 * 16 ? [LEFT] : w.man.x < 2.6 * 16 ? [RIGHT] : [...hold(JUMP, 20), ...hold(0, 30)] : /now jump, and hold right/.test(s) ? [...hold(RIGHT | JUMP, 24), ...hold(RIGHT, 20)] : /right here: press .watch. twice/.test(s) ? [...hold(RIGHT, late), ...hold(0, 5), ...CALL] : /to the left/.test(s) ? [LEFT, 0] : /go through|stand on the red|to the right/.test(s) ? [RIGHT] : null); }); assert.ok(w.done, `${slow} ${late} ${fall}\n${seen(l)}`); }
});

test("Gusts: doing what the help says, up to three quarters of a second late, reaches the door", () => {
  for (const slow of [0, 10, 20, 30, 45]) for (const late of [0, 6, 14]) { const said: string[] = []; assert.ok(obey("Gusts", slow, (s, w) => { note(said, s, w); return (
    /right here: press .watch., walk/.test(s) ? [WATCH, 0] : /now walk right/.test(s) ? [RIGHT] : /you are on it/.test(s) ? [...hold(RIGHT, late), 0, WATCH, 0] : /climb onto the ledge/.test(s) ? [0, ...hold(LEFT | JUMP, 22)] : /press .watch. twice/.test(s) && !/go to the floor/.test(s) ? CALL : /press .go/.test(s) ? [GO, 0] : /now hold right|now to the door/.test(s) ? [RIGHT] : /far left/.test(s) ? [LEFT] : null); }, 4000, (s, w) => w.man.x > 16 * 16 || w.man.y < 150 && w.man.x > 80 && !(w.man.ground && w.man.x < 160) ? RIGHT : 0).done, `${slow} late, ${late} on the button\n${seen(said)}`); }
});

test("Headwind: doing what the help says reaches the door, also when you stop on the button a little late", () => {
  for (const late of [0, 3, 6, 9]) for (const slow of [0, 20, 45]) assert.ok(obey("Headwind", slow, (s, w) =>
    /to the wall on the far left/.test(s) ? hold(LEFT, 150) : /right here: press .watch., walk/.test(s) ? [WATCH, 0] : /now walk right, onto|almost to the wind|step into it, on the right/.test(s) ? [RIGHT] : /you are on the button/.test(s) ? [...hold(RIGHT, late), 0, WATCH, 0, 0]
    : /right here: press .watch. twice/.test(s) ? CALL : /press .go/.test(s) ? [GO, ...hold(0, 30)] : /to the left, until the red door|go left, through it/.test(s) ? [LEFT] : null, 5000, (s, w) => /at the top hold left/.test(s) && w.man.y < 90 ? LEFT : 0).done, `${late} ${slow}`);
});

test("After you: doing what the help says lifts you to the door, wherever on the lift you stand", () => {
  for (const slow of [0, 20, 45, 60]) for (const from of [0, 60, 150, 260]) for (const stand of [208, 216, 224, 236]) { const l: string[] = [], w = obey("After you", slow, (s, w) => { note(l, s, w); if (w.frame < from) return [RIGHT];
    return /up (on|to) the floor|on the floor there/.test(s) ? w.man.y < 170 ? [LEFT] : w.man.x > 14.6 * 16 ? [LEFT] : [...hold(JUMP | LEFT, 24), ...hold(LEFT, 10)] : /right here: press .watch., and/.test(s) ? [WATCH, 0] : /hold right/.test(s) ? [RIGHT] : /far enough/.test(s) ? [0, WATCH, 0] : /right here: press .watch. twice/.test(s) ? CALL
    : /hop onto the|stand on the lift|beside the lift/.test(s) ? w.man.y > 190 && w.man.x > 212 && w.man.x < 230 ? [...hold(0, 6), ...hold(JUMP, 8), ...hold(0, 30)] : [w.man.x < 221 ? RIGHT : LEFT] : /press .go/.test(s) ? Math.abs(w.man.x - stand) > 2 ? [w.man.x < stand ? RIGHT : LEFT, 0, 0] : [GO, 0] : /go left, to the door/.test(s) ? [LEFT] : null; }, 6000); assert.ok(w.done, `${slow} ${from} ${stand}\n${seen(l)}`); }
});

test("After you: over your head any walk gets them there, over an empty gap none does", () => {
  for (const walk of [40, 60, 100, 170, 260]) for (const x of [208, 215, 222, 230, 238]) { const w = after("After you", `10,10 w R${walk} w`); w.man.x = x; w.man.y = 185; w.man.vx = 0; for (let i = 0; i < 8; i++) w.step(0);
    for (let n = 0; n < 5 && !w.on("a"); n++) { w.step(GO); for (let i = 0; i < walk + 30; i++) w.step(0); } assert.ok(w.on("a"), `walk ${walk}, you at ${x}`); for (let i = 0; i < 110; i++) w.step(0); for (let i = 0; i < 120 && !w.done; i++) w.step(LEFT); assert.ok(w.done, `walk ${walk}, you at ${x}: up`); }
  for (let x = 17; x < 196; x += 3) { const w = after("After you", "t3"); w.man.x = x; for (let i = 0; i < 3; i++) w.step(0); w.step(WATCH); for (let i = 0; i < 200; i++) w.step(RIGHT); w.step(0); w.step(WATCH); w.man.x = 40; w.man.y = 162; w.step(0); w.step(GO); for (let i = 0; i < 230; i++) w.step(0); assert.ok(!w.on("a"), `from ${x} without you`); }
});

test("Gusts: a fall costs nothing, and the winds can't be reached from below", () => {
  const w = after("Gusts", "6,12 w R40 w 3,9 g t25 R40 t120"); assert.equal(w.deaths, 0); assert.ok(w.man.y > 190 || w.man.y < 112);
  for (const x of [10, 11, 12, 13, 14]) { const v = after("Gusts", "t5"); v.bud.x = v.man.x = x * 16; v.bud.y = 194; v.man.y = 180; v.sig.b = 90; let top = 999; for (let i = 0; i < 90; i++) { v.sig.b = 90; v.step(i > 5 ? JUMP : 0); top = Math.min(top, v.man.y); } assert.ok(top > 112, `${x}: ${top}`); }
});

const seen = (l: string[]) => [...new Set(l)].slice(-14).join("\n"), note = (l: string[], s: string, w: World) => l.push(`${Math.round(w.man.x)},${Math.round(w.man.y)} bud ${Math.round(w.bud.x)},${Math.round(w.bud.y)} ${w.mode} ${s.slice(0, 70)}`);

test("Mirror stair: doing what the help says takes you to the door", () => {
  for (const slow of [0, 20, 45]) for (const jump of [16, 24]) for (const back of [10, 16]) { const l: string[] = [], w = obey("Mirror stair", slow, (s, w) => { note(l, s, w);
    return /a step before the wooden/.test(s) ? [w.man.x < 3.5 * 16 ? RIGHT : LEFT] : /right here: press .watch., jump/.test(s) ? [WATCH, 0, 0] : /now jump onto the wooden/.test(s) ? [...hold(RIGHT | JUMP, jump), ...hold(RIGHT, 6), ...hold(0, 20)] : /you are on it/.test(s) ? [WATCH, 0] : /before the first amber|a little to the/.test(s) ? [/ right/.test(s) ? RIGHT : LEFT, ...(/little/.test(s) ? [0, 0] : [])]
    : /right here: press .watch. twice/.test(s) ? CALL : /jump straight up/.test(s) ? [...hold(LEFT, back), 0, 0, 0, ...hold(RIGHT | JUMP, back - 2), ...hold(0, 40)] : /press .go/.test(s) ? [GO, ...hold(0, 20)] : /hold right until you land/.test(s) ? hold(RIGHT | JUMP, 60) : /right, through the door/.test(s) ? [RIGHT] : null; }, 6000); assert.ok(w.done, `${slow} ${jump} ${back}\n${seen(l)}`); }
});

test("The copying game: doing what the help says opens every door, also half a second late", () => {
  for (const slow of [0, 15, 30]) { const l: string[] = [], w = obey("The copying game", slow, (s, w) => { note(l, s, w);
    return /^(what they know is not a long walk to the left. )?press .watch., hold left/.test(s) ? [WATCH, 0] : /hold left/.test(s) || /holding left/.test(s) ? [LEFT] : /now press .watch./.test(s) ? [WATCH, 0] : /go to the mirror/.test(s) ? [RIGHT] : /right here: press .watch. twice/.test(s) ? CALL : /press .go/.test(s) ? [GO] : /go left/.test(s) ? [LEFT] : null; });
    assert.ok(w.done, `${slow}\n${seen(l)}`); }
});

test("Hold on tight: doing what the help says takes you over the amber glass", () => {
  for (const slow of [0, 20, 45]) { const l: string[] = [], w = obey("Hold on tight", slow, (s, w) => { note(l, s, w);
    return /press .watch., hold left/.test(s) ? [WATCH, 0] : /now hold left/.test(s) ? [LEFT] : /now press .watch./.test(s) ? [WATCH, 0] : /stand at the mirror/.test(s) ? Math.abs(w.man.x + 5 - 72) > 4 ? [w.man.x + 5 < 72 ? RIGHT : LEFT] : [0, 0, 0, 0, 0, 0, ...CALL] : /go to them/.test(s) ? [w.man.x < w.bud.x ? RIGHT : LEFT] : /jump up onto their head/.test(s) ? [...hold(JUMP, 24), ...hold(0, 30)] : /press .go/.test(s) ? [GO, 0] : /you are over/.test(s) ? [w.man.x > 20 * 16 + 4 ? LEFT : RIGHT] : null; });
    assert.ok(w.done, `${slow}\n${seen(l)}`); }
});

test("Keep up: called back to anywhere on the ground, they still know the whole way", () => {
  for (let x = 17; x < 90; x += 6) { const w = after("Keep up", "t5"); w.bud.x = x; w.step(GO); for (let i = 0; i < 1500 && w.mode === "go"; i++) { w.step(0); assert.equal(w.budDead, 0, `from ${x}`); } assert.ok(w.bud.y < 64, `from ${x}`); }
});

test("There and back: doing what the help says takes you to the door", () => {
  for (const slow of [0, 20, 45]) for (const long of [0, 90, 200]) for (const off of [0, 5]) { const l: string[] = [], w = obey("There and back", slow, (s, w) => { note(l, s, w);
    return /a little to the (left|right)/.test(s) ? [/right/.test(s) ? RIGHT : LEFT, 0] : /go to the mirror|back to the mirror/.test(s) ? [w.man.x > 9 * 16 + 3 ? LEFT : RIGHT, 0] : /right here: press .watch., walk/.test(s) ? [...hold(LEFT, off), 0, 0, WATCH, 0, 0] : /now hold right/.test(s) ? hold(RIGHT, long || 1) : /now press .watch/.test(s) ? [WATCH, 0] : /right here: press .watch. twice/.test(s) ? CALL
    : /onto the wooden step on the left/.test(s) ? w.man.x > 8.2 * 16 ? [LEFT] : [...hold(JUMP, 26), ...hold(0, 20)] : /press .go/.test(s) ? [GO, ...hold(0, 10)] : /go in, and stop/.test(s) ? hold(RIGHT, 40) : /go through!/.test(s) ? [RIGHT] : null; }, 6000); assert.ok(w.done, `${slow} ${long} ${off}\n${seen(l)}`); }
});

test("One more thing: doing what the help says takes you to the door", () => {
  for (const slow of [0, 20, 45]) for (const jump of [18, 26]) { const l: string[] = []; let up = jump; const w = obey("One more thing", slow, (s, w) => { note(l, s, w); if (/longer/.test(s)) up = 26;
    return /to the first mirror|back to the first mirror|closer to the middle/.test(s) ? w.man.x < 74 ? hold(RIGHT | JUMP, 30) : [w.man.x > 8 * 16 + 3 ? LEFT : RIGHT, 0] : /right here: press .watch., (jump|and show)/.test(s) ? [WATCH, 0, 0] : /now jump to the left/.test(s) ? [...hold(LEFT | JUMP, up).map((k, i) => i < 25 ? k : JUMP), ...hold(LEFT, 25 - Math.min(25, up)), ...hold(0, 30), ...hold(LEFT | JUMP, up), ...hold(LEFT, 8), ...hold(0, 20)] : /you are up/.test(s) ? [WATCH, 0]
    : /right here: press .watch. twice/.test(s) ? CALL : /go back to them/.test(s) ? w.man.y > 140 && w.man.x < 74 ? hold(RIGHT | JUMP, 30) : [RIGHT] : /jump straight up/.test(s) ? [...hold(JUMP | (w.man.x < w.bud.x - 3 ? RIGHT : w.man.x > w.bud.x + 3 ? LEFT : 0), 10), ...hold(JUMP, 10), ...hold(0, 40)] : /press .go/.test(s) ? [GO, ...hold(0, 20)] : /your turn|a little to the right|go right/.test(s) ? [RIGHT, 0] : /little to the left/.test(s) ? [LEFT, 0] : null; }, 6000); assert.ok(w.done, `${slow} ${jump}\n${seen(l)}`); }
});

test("There and back: a walk that is only long enough for the first button is not called good", () => {
  const w = after("There and back", "9,12 w 14,12 w 9,12 w t5 w"); w.slow = true; w.step(0); assert.match(COACH["There and back"](w) ?? "", /too short/);
});

test("Up the clock: doing what the help says takes you to the door", () => {
  for (const slow of [0, 20, 45]) for (const jump of [18, 26]) { const l: string[] = [], w = obey("Up the clock", slow, (s, w) => { note(l, s, w);
    return /to the wooden steps on the left/.test(s) ? [LEFT] : /right here: press .watch., climb/.test(s) ? [WATCH, 0, 0] : /climb both/.test(s) ? [...hold(RIGHT, 6), ...hold(RIGHT | JUMP, jump), ...hold(RIGHT, 8), ...hold(0, 25), ...hold(LEFT | JUMP, jump), ...hold(LEFT, 14), ...hold(0, 25), WATCH, 0] : /until you are under/.test(s) ? [RIGHT]
    : /right here: press .watch. twice/.test(s) ? CALL : /jump straight up/.test(s) ? [...hold(JUMP, 14), ...hold(0, 40)] : /press .go/.test(s) ? [GO, ...hold(0, 20)] : /hold right until you land/.test(s) ? hold(RIGHT | JUMP, 60) : /through the door/.test(s) || w.man.x > 300 && w.man.y < 120 ? [RIGHT] : null; }, 6000, (s, w) => 0);
    for (let i = 0; i < 60 && !w.done; i++) w.step(RIGHT); assert.ok(w.done, `${slow} ${jump}\n${seen(l)}`); }
});

test("a walk that is long enough is never called too short", () => {
  for (const n of [78, 85, 95, 130]) { const w = after("Kite", `5,12 w R${n} w`); w.slow = true; w.step(0); assert.match(COACH.Kite(w) ?? "", /they know the walk/, `Kite ${n}`); }
  for (const n of [95, 110]) for (const [room, first] of [["Stage door", "2,12"], ["Break a leg", "2,10 1,8 4,7"]]) { const w = after(room, `${first} w R${n} w`); w.slow = true; w.step(0); assert.doesNotMatch(COACH[room](w) ?? "", /press .watch. and hold right|hold right for two seconds/, `${room} ${n}`); }
});

test("Kite: the words stay the same while you hop about on the planks", () => {
  const w = after("Kite", "5,12 w R30 w 4,10"); w.slow = true; const seen = new Set<string>(); for (let i = 0; i < 160; i++) { w.step(i % 50 < 6 ? JUMP : 0); seen.add(COACH.Kite(w) ?? ""); } assert.equal(seen.size, 1, [...seen].join(" / "));
});

test("Stage door: a long lesson that doesn't end on their button is not called good", () => {
  for (const [lesson, good] of [["w R170 w", true], ["w 1,8 R120 w", false], ["w L60 R40 L60 w", false]] as [string, boolean][]) { const w = after("Stage door", `2,12 ${lesson}`); w.slow = true; w.step(0); assert.equal(/hold right for three seconds/.test(COACH["Stage door"](w) ?? "") || /thin/.test(COACH["Stage door"](w) ?? "") && !good, !good, `${lesson}: ${COACH["Stage door"](w)}`); }
});

test("Right on time: doing what the help says takes you to the door, up to a second after they say now", () => {
  for (const slow of [0, 20, 45, 60]) for (const short of [0, 25]) for (const from of [0, 40]) { const l: string[] = []; let now = -1; const w = obey("Right on time", slow, (s, w) => { note(l, s, w); if (w.frame < from) return [RIGHT];
    if (/wait until (they say|it is up)/.test(s)) { const e = w.preview().at(-1); if (e && w.cell(Math.floor(e.x / 16), Math.floor(e.y / 16)) === "a") now = now < 0 ? w.frame : now; else if (now < 0 || w.frame - now > slow) now = -1; return now >= 0 && w.frame - now >= slow ? (now = -1, [GO, 0]) : [0]; }
    return /far left first|to the wall on the far left/.test(s) ? [LEFT] : /right here: press .watch., walk/.test(s) ? [...hold(LEFT, 20), 0, 0, WATCH, 0] : /one long walk|walk on, up/.test(s) ? w.man.x > 160 - short ? [0, 0, 0, WATCH, 0] : [RIGHT] : /at the glass. press/.test(s) ? [WATCH, 0] : /right here: press .watch. twice/.test(s) ? CALL : /up to the blue glass, and/.test(s) ? [RIGHT] : /press .go/.test(s) ? [GO, 0]
    : /jump straight up, twice/.test(s) ? w.man.x > 40 ? [LEFT] : [...hold(JUMP, 24), ...hold(0, 30)] : /go right, and drop/.test(s) ? w.man.x < 19 * 16 && w.man.y < 80 ? [RIGHT] : [LEFT] : null; }, 9000, (s, w) => w.man.x > 19 * 16 && w.man.x < 22 * 16 ? RIGHT : 0); for (let i = 0; i < 90 && !w.done; i++) w.step(LEFT); assert.ok(w.done, `${slow} ${short} ${from}\n${seen(l)}`); }
});

test("Right on time: at a wrong moment nothing is lost, and going again when the lift is up gets them over", () => {
  for (const walk of [100, 130, 180]) for (let t = 0; t < 300; t += 25) { const w = after("Right on time", `2,8 w R${walk} w 10,8 w t5 w t${t + 1}`); let goes = 0;
    for (let i = 0; i < 2500 && !w.on("a"); i++) { const p = w.plats[0]; w.step(w.mode === "wait" && w.bud.ground && (i === 0 || p.py < 9 * 16 + 14) && i % 20 === 0 ? (goes++, GO) : 0); assert.equal(w.budDead, 0); }
    assert.ok(w.on("a"), `walk ${walk}, first go at ${t}`); assert.ok(goes < 6, `${goes} goes`); assert.equal(w.deaths, 0); }
});

test("waiting as long as you like before the first move doesn't use up the lesson", () => {
  const w = after("Right on time", "2,8"); w.step(WATCH); for (let i = 0; i < 2000; i++) w.step(0); assert.equal(w.mode, "watch"); for (let i = 0; i < 20; i++) w.step(RIGHT); w.step(0); w.step(WATCH); assert.equal(w.tape.length, 20);
});

test("Break a leg: up through the hole the way the help says, from anywhere under it", () => {
  const w = after("Break a leg", "2,10 1,8 4,7 w R150 w 1,8 2,12 12,10 16,9 g ."); w.slow = true;
  for (let x = 224; x < 300; x += 3) for (const jump of [14, 22, 45]) { const v = w.clone(); v.slow = true; v.man.x = x; v.man.y = 145; v.man.vx = v.man.vy = 0; for (let i = 0; i < 5; i++) v.step(0);
    for (let i = 0; i < 60; i++) { const s = COACH["Break a leg"](v) ?? ""; if (/step to the left/.test(s)) v.step(LEFT); else if (/step to the right/.test(s)) v.step(RIGHT); else break; } for (let i = 0; i < 25; i++) v.step(0);
    assert.match(COACH["Break a leg"](v) ?? "", /hold .jump. and right together: up/, `${x}`); for (let i = 0; i < 60; i++) v.step(RIGHT | (i < jump ? JUMP : 0)); assert.ok(v.man.y < 116, `from ${x}, jump held ${jump}`); }
});

test("Break a leg: a lesson that only shows the way down is not called a walk", () => {
  for (const [end, good] of [["R150 w", true], ["L30 R20 L100 w", false]] as [string, boolean][]) { const w = after("Break a leg", `2,10 1,8 4,7 w ${end} 2,12`); w.slow = true; w.step(0); assert.equal(/they know the walk|they are in place/.test(COACH["Break a leg"](w) ?? ""), good, `${end}: ${COACH["Break a leg"](w)}`); }
});

test("Right on time: only a walk that can get them over is called good", () => {
  for (const [script, good] of [["2,8 w R100 w", true], ["5,8 w R95 w", true], ["2,8 w R30 w", false], ["8,8 w L100 w", false]] as [string, boolean][]) { const w = after("Right on time", script); w.slow = true; w.step(0); assert.equal(/they know the walk|they come, and still/.test(COACH["Right on time"](w) ?? ""), good, `${script}: ${COACH["Right on time"](w)}`); }
});

test("Break a leg: the hole stays, and every hole a short walk makes is big enough for you", () => {
  for (const walk of [98, 104, 110, 118, 150]) { const p = new Player(ROOMS.find(r => r.name === "Break a leg")!); for (const t of `2,10 1,8 4,7 w R${walk} w g . t900 1,8 2,12 12,10 x`.split(" ")) p.play(t); assert.ok(p.w.done, `walk ${walk}`); }
});

test("There and back: called anywhere before the mirror, with a walk of any length, both goes end on their buttons, and nobody can fall", () => {
  const r = ROOMS.find(r => r.name === "There and back")!; assert.ok(r.map[13] === "#".repeat(24));
  for (const walk of [80, 95, 130, 170]) for (const x of [136, 144, 152, 160, 166]) { const p = new Player(r), w = p.w; p.play(`9,12 w R${walk} w`); w.man.x = x; w.man.y = 194; p.play("t3 w t3 w 7,10 7,8 g"); p.idle(walk + 60); assert.ok(w.on("a"), `walk ${walk}, called at ${x}: first`); p.play("11,8 t60 g"); p.idle(walk + 60); assert.ok(w.on("b"), `walk ${walk}, called at ${x}: second`); p.run(RIGHT, 160); assert.ok(w.done); }
});
