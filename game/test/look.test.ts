// The look, measured: see DESIGN.md, "The look, by rules".
import { test } from "node:test";
import assert from "node:assert/strict";
import { Scene, LOOKS } from "../src/scene.ts";
import { World } from "../src/sim.ts";
import { ROOMS } from "../src/levels.ts";
import { lab, palette } from "../src/palette.ts";
import { sent } from "../src/gfx.ts";
import { LETTERS } from "../src/letters.ts";

const med = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];
test("every room: one box of colours, no speckle, and what is solid stands out from what is behind it", () => {
  for (const r of ROOMS) {
    const w = new World(r), s = new Scene(); s.enter(w); const f = s.draw(), box = new Set(palette(r.zone, LOOKS[r.zone]).c), cam = Math.round(s.cam), solid: number[] = [], open: number[] = []; let lone = 0, n = 0;
    const L = Array.from(f.p, c => lab(c)[0]);
    for (let y = 1; y < 215; y++) for (let x = 1; x < 383; x++) {
      const i = y * 384 + x, l = L[i]; assert.ok(box.has(f.p[i]), `${r.name}: ${f.p[i].toString(16)} is not in the box`); n++;
      if ([1, -1, 384, -384].every(d => Math.abs(L[i + d] - l) >= 0.012)) lone++;
      const ch = w.grid[(y + 4) >> 4]?.[(x + cam) >> 4]; if (ch === "#" && (w.grid[((y + 4) >> 4) - 1]?.[(x + cam) >> 4] ?? "#") === "#") solid.push(l); else if (ch === ".") open.push(l);
    }
    assert.ok(lone / n < 0.13, `${r.name}: ${(100 * lone / n).toFixed(1)}% speckle`);
    if (solid.length > 2000) assert.ok(Math.abs(med(solid) - med(open)) >= 0.1, `${r.name}: walls ${med(solid).toFixed(2)}, behind them ${med(open).toFixed(2)}`);
  }
});
test("sentences begin with a capital, and every letter exists", () => {
  assert.equal(sent("who are you? i know. [go] stop"), "Who are you? I know. [go] Stop"); assert.equal(sent("...so that i'm here"), "...so that I'm here"); assert.equal(sent("press [jump] and go"), "Press [jump] and go");
  for (const c of "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") { const g = LETTERS[c]; assert.ok(g, c); assert.ok(g.r.every(q => q.length === g.r[0].length), c); assert.ok(g.at + g.r.length <= 7, c); }
});
