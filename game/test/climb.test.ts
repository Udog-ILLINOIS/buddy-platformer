// The endless climb, played by bots: a good one, and one with slow, shaky hands.
import test from "node:test";
import assert from "node:assert/strict";
import { C, Climb, CH, span, type Ledge } from "../src/climb.ts";
import { LEFT, RIGHT, GO } from "../src/sim.ts";
import { Game, OK, PAUSE, type Host } from "../src/game.ts";
import { fresh, read } from "../src/save.ts";

/** Steers for the best ledge it can still reach. `slow`: frames between looking and moving. `save`: only throws when about to fall. */
export function bot(seed: number, slow = 0, frames = 60 * 60 * 5, throws = true) {
  const c = new Climb(seed), q: number[] = Array(slow).fill(0); let light = c.light, falls = 0;
  for (let i = 0; i < frames && !c.over; i++) {
    let best: Ledge | null = null, score = -1e9;
    for (const l of c.ledges) {
      if (l.gone || l.h > c.h + (c.vy > 0 ? c.vy * c.vy / (2 * C.g) : 0) - 2 || l.h < c.cam) continue;
      const t = c.vy / C.g + Math.sqrt(Math.max(0, 2 * (c.h + (c.vy > 0 ? c.vy * c.vy / (2 * C.g) : 0) - l.h) / C.g)), d = Math.abs(span(c.x, l.x));
      const s = l.h - (d > t * 2.3 + l.w / 2 - 6 ? 1000 : 0) - d * 0.05; if (s > score) { score = s; best = l; }
    }
    const d = best ? span(c.x + c.vx * 4, best.x) : 0; q.push(Math.abs(d) < 6 ? 0 : d > 0 ? RIGHT : LEFT);
    const need = throws && c.light > 0 && c.vy < -3.5 && c.h < c.cam + 24; c.step(q.shift()! | (need && i % 2 ? GO : 0)); if (c.light < light) falls++; light = c.light;
  }
  return { c, falls };
}
const seeds = Array.from({ length: 24 }, (_, i) => i * 7919 + 3), mid = (l: number[]) => l.sort((a, b) => a - b)[l.length >> 1];

test("every next ledge is in reach: a careful climber goes on for minutes", () => {
  const s = seeds.map(q => bot(q).c.steps); assert.ok(mid(s) > 400, `middle ${mid(s)}: ${s}`); assert.ok(s[0] > 60, `lowest ${s[0]}`);
});
test("skill counts, and slow hands still get somewhere", () => {
  const good = mid(seeds.map(q => bot(q).c.steps)), slow = mid(seeds.map(q => bot(q, 12).c.steps)); assert.ok(slow > 60, `slow ${slow}`); assert.ok(good > slow * 1.3, `${good} and ${slow}`);
});
test("your twin does what you did, half a second later", () => {
  const c = new Climb(4), seen: number[] = []; for (let i = 0; i < 200; i++) { seen.push(c.x); c.step(i % 60 < 30 ? RIGHT : LEFT); if (i > C.late) assert.equal(c.twin.x, seen[i - C.late + 1]); }
});
test("a throw costs one light, and a fall with light left is caught", () => {
  const c = new Climb(4); c.step(0); c.step(GO); assert.equal(c.light, 0); assert.ok(c.vy > C.hop); c.step(0); c.step(GO); assert.ok(c.ev.some(e => e.t === "dark"));
  const d = new Climb(4); d.ledges = []; for (let i = 0; i < 300 && d.light; i++) d.step(0); assert.ok(!d.over && d.vy > 0); d.ledges = []; for (let i = 0; i < 900 && !d.over; i++) { d.step(0); d.ledges = []; } assert.ok(d.over);
});
test("five fireflies make one light, never more than three", () => {
  const c = new Climb(9); for (let n = 0; n < 40; n++) { c.bugs.push({ x: c.x, h: c.h + 7, got: false }); c.step(0); } assert.equal(c.light, C.full); assert.ok(c.flies >= 40);
});
test("the same seed is the same climb", () => { assert.equal(bot(77, 0, 3000).c.top, bot(77, 0, 3000).c.top); void CH; });

const host: Host = { save() {}, sfx(k) { assert.ok(k); }, volumes() {}, keyName: a => a[0], rebind(_a, d) { d(); }, fullscreen() {}, copy: async () => true };
test("from the title into the climb, pause and back, to the end and again at once", () => {
  const g = new Game(fresh(), host); g.save.cleared["2-1"] = 1; const it = g.items().find(i => i.label === "endless climb")!; it.act!(); assert.equal(g.screen, "climb"); g.tick(0); g.draw();
  g.tick(PAUSE); g.tick(0); g.draw(); assert.equal(g.screen, "pause"); g.tick(OK); g.tick(0); assert.equal(g.screen, "climb");
  for (let i = 0; i < 20000 && g.screen === "climb"; i++) { g.tick(g.climb!.t > 120 ? RIGHT : 0); if (i % 50 === 0) g.draw(); if (g.climb!.cam > -30 && i > 300) g.climb!.ledges = []; }
  assert.equal(g.screen, "climbover"); assert.equal(g.save.high, g.climb!.steps); for (let i = 0; i < 30; i++) { g.tick(0); g.draw(); } g.tick(OK); assert.equal(g.screen, "climb"); assert.equal(g.climb!.steps, 0);
  g.toTitle(); assert.equal(g.climb, null); assert.equal(read('{"best":7}').high, 0); assert.equal(read('{"high":"x"}').high, 0);
});
