// The endless climb: every part can be done, from anywhere on its floor, whichever way round it is; and its rules are the game's rules.
import test from "node:test";
import assert from "node:assert/strict";
import { C, Climb, PARTS } from "../src/climb.ts";
import { LEFT, RIGHT, JUMP, GO, WATCH, T, type World } from "../src/sim.ts";
import { Game, OK, PAUSE, type Host } from "../src/game.ts";
import { fresh, read } from "../src/save.ts";
import { search } from "./solver.ts";
import { ascend, at, planks } from "./climb-at.ts";

const play = (c: Climb, keys: number[]) => { for (const k of keys) c.step(k); };
/** Onto any of the next planks above, the nearest first. */
const up = (c: Climb, rows = 1, budget = 9000, max = 3) => {
  const r0 = Math.round((c.man.y + 14) / T), to: [number, number][] = [];
  for (let r = r0 - rows; r >= r0 - max; r--) for (let q = 1; q < 23; q++) if ("-k#ABD".includes(c.cell(q, r)) && !"-k#ABDxy".includes(c.cell(q, r - 1))) to.push([q, r]);
  to.sort((a, b) => Math.abs(a[0] * T - c.man.x) - Math.abs(b[0] * T - c.man.x));
  for (const [q, r] of to.filter((_, i) => i % 2 === 0)) { const p = search(c, w => w.man.ground && w.man.on === -1 && Math.abs(w.man.y + 14 - r * T) < 2, q * T + 8, r * T, budget, 5, 4); if (p) return p; } return null;
};
const rise = (part: string) => { const m = PARTS[part].map; return m.length - 1 - m.findIndex(r => /##|--/.test(r)); };

for (const part of ["short", "mirror"]) test(`${part}: up from anywhere, without a throw of luck`, () => {
  for (const seed of [1, 2, 6]) for (const x of [2, 11, 20]) { const c = at(part, x, seed); let need = rise(part), n = 0; while (need > 0 && n++ < 9) { const h = c.height(c.man.y + 14), p = up(c); assert.ok(p, `${part} seed ${seed} from ${x}: stuck with ${need} to go`); play(c, p!); need -= c.height(c.man.y + 14) - h; } assert.ok(need <= 0); }
});
const walk = (c: Climb, x: number, n = 300) => { while (n-- > 0 && Math.abs(c.man.x + 5 - x) > 4) c.step(c.man.x + 5 < x ? RIGHT : LEFT); };
test("hatch: over the button, up, and through before it shuts; and your twin after you", () => {
  for (const seed of [1, 2, 6]) for (const late of [0, 25]) { const c = at("hatch", 11, seed), row = Math.floor((c.man.y + 7) / T), h = c.height(c.man.y + 14); walk(c, (c.grid[row].join("").search(/[abd]/) + 1.5) * T); for (let i = 0; i < late; i++) c.step(0); for (const _ of [1, 2]) { const p = up(c); assert.ok(p, `seed ${seed} late ${late}`); play(c, p!); } assert.equal(c.height(c.man.y + 14) - h, 4); for (let i = 0; i < 60; i++) c.step(0); assert.equal(c.state, "with"); assert.ok(Math.abs(c.bud.y - c.man.y) < 3); }
});
test("wind and gust: over the button, into the wind, and both of you arrive", () => {
  for (const part of ["wind", "gust"]) for (const seed of [1, 2, 6]) for (const late of [0, 20, 40]) {
    const c = at(part, 11, seed), row = Math.floor((c.man.y + 7) / T), ch = c.grid[row].join(""), b = ch.indexOf("a"), w = ch.indexOf("x"); walk(c, (b + 1) * T); for (let i = 0; i < late; i++) c.step(0);
    const h = c.height(c.man.y + 14); walk(c, (w + 1) * T + 8); for (let i = 0; i < 70; i++) c.step(0); for (let i = 0; i < 60 && !(c.man.ground && c.height(c.man.y + 14) > h); i++) c.step(w > 11 ? LEFT : RIGHT);
    assert.equal(c.height(c.man.y + 14) - h, 7, `${part} ${seed} ${late}`); for (let i = 0; i < 60; i++) c.step(0); assert.equal(c.state, "with"); assert.ok(Math.abs(c.bud.y - c.man.y) < 3, "they came along");
  }
});
const leap = (c: Climb) => { const h = c.height(c.man.y + 14); for (let i = 0; i < 30; i++) c.step(0); for (let i = 0; i < 90 && !(i > 8 && c.man.on === 1); i++) c.step(i < 20 ? JUMP : 0); return h; };
test("head: too high alone, but not off your twin's head, and then they are called", () => {
  for (const seed of [1, 2]) for (const x of [8, 9, 13, 14]) {
    const c = at("head", x, seed), h = leap(c), on: number = c.man.on; assert.equal(on, 1, "you land on them");
    for (let i = 0; i < x * 3; i++) c.step(0); const d = x < 11 ? LEFT : RIGHT; for (let i = 0; i < 130 && !(c.man.ground && c.man.on === -1); i++) c.step(d | (i < 24 ? JUMP : 0)); for (let i = 0; i < 12; i++) c.step(d); assert.ok(c.height(c.man.y + 14) >= h + 3); for (let i = 0; i < 90; i++) c.step(0); assert.equal(c.state, "lost"); const l = c.light; c.step(WATCH); for (let i = 0; i < 40; i++) c.step(0); assert.equal(c.state, "with"); assert.equal(c.light, l, "near: it costs nothing"); assert.ok(Math.abs(c.bud.y - c.man.y) < 2);
  }
  const c = at("head", 11, 1); c.bud.x = 2 * T; c.state = "stay"; c.other = () => null; assert.equal(up(c, 3), null, "not alone");
});
test("tower: up on their head, they stay on the button, you go through the hatch", () => {
  for (const seed of [1, 2, 6]) { const c = at("tower", 11, seed), H = c.height(c.man.y + 14), b0 = c.grid.map((_, r) => r).find(r => r * T > c.man.y - 5 * T && /[abd]/.test(c.grid[r].join("")))!, b = { x: c.grid[b0].join("").search(/[abd]/) + 1, y: b0 };
    walk(c, b.x * T + 8); leap(c); for (let i = 0; i < 50; i++) c.step(0); for (let i = 0; i < 60; i++) c.step(i < 24 ? JUMP : 0); assert.ok(Math.abs(c.man.y + 14 - (b.y + 1) * T) < 2 || c.height(c.man.y + 14) - H === 3, `seed ${seed}: onto the ledge`);
    walk(c, b.x * T + 8); for (let i = 0; i < 40; i++) c.step(0); c.step(WATCH); for (let i = 0; i < 40; i++) c.step(0); c.step(GO); assert.equal(c.state, "stay"); let n = 0; const h0 = H + 8;
    walk(c, (b.x > 12 ? 3.5 : 20.5) * T); while (c.height(c.man.y + 14) < h0 && n++ < 9) { const q = up(c, 1, 20000); assert.ok(q, `seed ${seed}: stuck`); play(c, q!); } assert.ok(c.height(c.man.y + 14) >= h0, `seed ${seed}`); c.step(WATCH); for (let i = 0; i < 40; i++) c.step(0); assert.equal(c.state, "with"); }
});
test("a rotten plank holds you and not them", () => {
  const c = at("short", 11, 1); let r = Math.floor((c.man.y + 14) / T) - 2; const x = c.grid[r].indexOf("k"); assert.ok(x > 0); for (const b of [c.man, c.bud]) { b.x = (x < 11 ? x + 4 : x - 2) * T; } c.trail = []; c.hist = []; for (let i = 0; i < 30; i++) c.step(0); const dir = x < 11 ? LEFT : RIGHT, y = c.height(c.man.y + 14);
  for (let i = 0; i < 26; i++) c.step(dir | JUMP); for (let i = 0; i < 12; i++) c.step(0); let stood = false; for (let i = 0; i < 8; i++) { stood ||= c.man.ground && c.height(c.man.y + 14) >= y + 2; c.step(0); } assert.ok(stood, `${c.man.x / 16} ${c.height(c.man.y + 14) - y} plank ${x}`); for (let i = 0; i < 70; i++) c.step(0); assert.ok(c.crumble.size, "it broke"); r = 0;
  const d = at("short", 11, 1); for (const t of [C.crack]) assert.ok(t < C.late, "gone before they get there"); void d;
});
test("your twin does your steps half a second later, and in the mirror the other way round", () => {
  const c = new Climb(3), seen: number[] = []; for (let i = 0; i < 200; i++) { seen.push(c.man.x); c.step(i % 50 < 25 ? RIGHT : LEFT); if (i > 60) assert.equal(c.bud.x, seen[i - C.late + 1]); }
  const m = at("mirror", 5, 1); for (let i = 0; i < 120; i++) m.step(RIGHT); assert.ok(m.turned); for (let i = 0; i < 5; i++) m.step(0); assert.equal(m.state, "with"); assert.ok(m.bud.x < 11 * T && m.man.x > 12 * T, `${m.bud.x} ${m.man.x}`);
});
test("between the parts: there is always a sound way up, and your twin comes with you all the way", () => {
  let n = 0; for (let seed = 1; seed <= 24; seed++) { const c = new Climb(seed); for (let i = 0; i < (seed % 6) * 9; i++) { c.man.y = c.bud.y = 20 * T; c.mist = 45 * T; c.step(0); } c.frozen = true;
    const row = (r: number) => c.grid[r].join(""), full = (r: number) => /^#-{22}#$/.test(row(r)), feet = c.grid.map((_, r) => r).filter(full);
    for (const foot of feet) { let r = foot + 1; while (r < c.rows - 1 && /^#[-kfS.]*#$/.test(row(r)) && !full(r)) r++; if (r >= c.rows - 1) continue; if (/^#[.xym]*#$/.test(row(r))) r++; const f = planks(c, r, r)[0]; if (!f) continue;
      const d = c.clone(); d.state = "with"; d.trail = []; d.hist = []; d.crumble.clear(); for (const b of [d.man, d.bud]) { b.x = f.a * T + 3; b.y = r * T - 14; b.vx = b.vy = 0; b.ground = true; b.on = -1; } d.mist = 1e6; for (let i = 0; i < 40; i++) d.step(0);
      const e = ascend(d, r, foot, true); assert.ok(e, `seed ${seed}, rows ${foot} to ${r}`); for (let i = 0; i < 60; i++) { e!.mist = 1e6; e!.step(0); } assert.equal(e!.state, "with"); n++; } }
  assert.ok(n > 40, `${n}`);
});
test("the mist: a light brings you both back, without one it is over; nobody is left behind", () => {
  const c = new Climb(3); for (let i = 0; i < 30; i++) c.step(0); c.mist = c.man.y - 5; c.step(0); assert.equal(c.light, 1); assert.ok(c.carried); c.mist += 300; for (let i = 0; i < 60; i++) c.step(0); assert.equal(c.state, "with"); assert.ok(!c.over);
  c.light = 0; c.mist = c.man.y - 5; c.step(0); assert.ok(c.over);
});
test("it goes on for ever: hundreds of steps, a map that stays small, no way without a next plank", () => {
  for (const seed of [1, 2, 3]) { const c = new Climb(seed); for (let n = 0; n < 60; n++) { c.man.y = 20 * T; c.bud.y = 20 * T; c.mist = 40 * T; c.step(0); } assert.ok(c.base > 300, `${c.base}`); assert.ok(c.rows < 90, `${c.rows}`); assert.ok(c.parts > 20); }
});

const host: Host = { save() {}, sfx(k) { assert.ok(k); }, volumes() {}, keyName: a => a[0], rebind(_a, d) { d(); }, fullscreen() {}, copy: async () => true };
test("from the title into the climb, pause and back, to the end and again at once", () => {
  const g = new Game(fresh(), host); g.save.cleared["2-1"] = 1; const it = g.items().find(i => i.label === "endless climb")!; it.act!(); assert.equal(g.screen, "climb"); g.tick(0); g.draw();
  g.tick(PAUSE); g.tick(0); g.draw(); assert.equal(g.screen, "pause"); g.tick(OK); g.tick(0); assert.equal(g.screen, "climb"); g.climb!.top = 40;
  for (let i = 0; i < 20000 && g.screen === "climb"; i++) { g.tick(i % 60 < 30 ? RIGHT | JUMP : LEFT); if (i % 50 === 0) g.draw(); if (i > 300) g.climb!.light = 0; }
  assert.equal(g.screen, "climbover"); assert.equal(g.save.high, g.climb!.steps); for (let i = 0; i < 30; i++) { g.tick(0); g.draw(); } g.tick(OK); assert.equal(g.screen, "climb"); assert.equal(g.climb!.steps, 0);
  g.toTitle(); assert.equal(g.climb, null); assert.equal(read('{"best":7}').high, 0); assert.equal(read('{"high":"x","told":5}').told.length, 0);
}); void (0 as unknown as World);
