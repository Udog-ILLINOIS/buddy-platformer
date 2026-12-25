// The look, measured: see DESIGN.md, "The look, by rules".
import { test } from "node:test";
import assert from "node:assert/strict";
import { Scene, LOOKS } from "../src/scene.ts";
import { World } from "../src/sim.ts";
import { ALL as ROOMS } from "../src/both/book.ts";
import { lab, palette } from "../src/palette.ts";
import { sent } from "../src/gfx.ts";
import { LETTERS } from "../src/letters.ts";
import { Game } from "../src/both/game.ts";
import { fresh } from "../src/both/save.ts";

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

// ---- the menu, the change from room to room, and the house (2026-12-24, night)
const host = { save() {}, sfx() {}, volumes() {}, keyName: (a: string) => a.toUpperCase().slice(0, 1), rebind() {}, fullscreen() {}, copy: async () => true };
const lum = (c: number) => { const f = (v: number) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; return 0.2126 * f(c >> 16) + 0.7152 * f((c >> 8) & 255) + 0.0722 * f(c & 255); };
const ratio = (a: number, b: number) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
test("every line of every menu stands out from what is behind it (4.5 to 1)", () => {
  for (const screen of ["title", "pause", "settings"] as const) {
    const g = new Game(fresh(), host); g.save.done[ROOMS[0].id] = { t: 9, star: false, falls: 0 }; g.enter(ROOMS[1]); g.screen = screen; for (let i = 0; i < 40; i++) { g.tick(0); g.draw(); }
    const f = g.draw(), n = g.items().length, title = screen === "title", step = title ? 15 : 14, w = 160, x0 = title ? 32 : (384 - w) / 2 + 14, y0 = title ? 78 : Math.round(Math.max(6, (216 - 30 - n * 14) / 2)) + 24;
    for (let i = 0; i < n; i++) { const c = new Map<number, number>(); for (let y = y0 + i * step - 1; y < y0 + i * step + 9; y++) for (let x = x0; x < x0 + 60; x++) c.set(f.get(x, y), (c.get(f.get(x, y)) ?? 0) + 1); const [back, word] = [...c].sort((a, b) => b[1] - a[1]).map(q => q[0]); assert.ok(ratio(back, word) >= 4.5, `${screen}, line ${i + 1}: ${ratio(back, word).toFixed(1)}`); }
  }
});
