// The look, measured: see DESIGN.md, "The look, by rules".
import { test } from "node:test";
import assert from "node:assert/strict";
import { Scene, LOOKS, wrap } from "../src/scene.ts";
import { World } from "../src/sim.ts";
import { ROOMS } from "../src/levels.ts";
import { lab, palette } from "../src/palette.ts";
import { sent, textW } from "../src/gfx.ts";
import { LETTERS } from "../src/letters.ts";
import { Game } from "../src/game.ts";
import { fresh } from "../src/save.ts";
import { LESSONS } from "../src/lessons.ts";
import { FLOORS, base } from "../src/building.ts";
import { ZONES } from "../src/levels.ts";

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
  for (const screen of ["title", "pause", "settings", "controls"] as const) {
    const g = new Game(fresh(), host); g.save.cleared = { "1-1": 9 }; g.save.at = "1-2"; if (screen === "pause") g.enter(ROOMS[1]); g.screen = screen; for (let i = 0; i < 40; i++) { g.tick(0); g.draw(); }
    const f = g.draw(), n = g.items().length, w = screen === "title" ? 156 : 176, x0 = screen === "title" ? 38 : (384 - w) / 2, y0 = screen === "title" ? 88 : Math.round((216 - 34 - n * 12) / 2) + 26;
    for (let i = 0; i < n; i++) { const c = new Map<number, number>(); for (let y = y0 + i * 12 - 1; y < y0 + i * 12 + 7; y++) for (let x = x0 + 14; x < x0 + 90; x++) c.set(f.get(x, y), (c.get(f.get(x, y)) ?? 0) + 1); const [back, word] = [...c].sort((a, b) => b[1] - a[1]).map(q => q[0]); assert.ok(ratio(back, word) >= 4.5, `${screen}, line ${i + 1}: ${ratio(back, word).toFixed(1)}`); }
  }
});
test("from room to room: dark, then the next one. Never two rooms at once, the line of keys never moves, and you wait a fifth of a second", () => {
  const g = new Game(fresh(), host); g.save.taught = LESSONS.map(l => l.id); g.enter(ROOMS[3]); for (let i = 0; i < 60; i++) { g.tick(0); g.draw(); }
  const was = g.draw().p.slice(); g.enter(ROOMS[4], true); let wait = 0, prev = 1, up = 0; const mean = (p: Int32Array | Uint32Array) => { let n = 0; for (let i = 12 * 384; i < p.length; i++) n += lum(p[i]); return n; }, full = mean(was as Int32Array);
  while (g.slide) { const x = g.w.frame; g.tick(0); if (g.w.frame === x) wait++; const f = g.draw(); for (let i = 0; i < 90; i++) assert.equal(f.p[4 * 384 + i], was[4 * 384 + i], "the line of keys changed"); const m = mean(f.p as Int32Array) / full; if (m > prev + 0.002 && !up) up = 1; else if (up) assert.ok(m >= prev - 0.02, "dark twice"); prev = m; }
  assert.ok(wait <= 12, `${wait} frames`); assert.ok(up);
});
test("the house: six floors, in the order of the game, and every page between them fits", () => {
  assert.equal(FLOORS.length, ZONES.length); for (let i = 1; i < 6; i++) assert.ok(base(i) > base(i - 1));
  for (const z of ZONES) { assert.ok(textW(z.name) * 3 <= 200 || z.name.includes(" "), z.name); const n = z.tell.reduce((a, s) => a + wrap(s, 186, new Game(fresh(), host).scene.keys).length, 0); assert.ok(n <= 8, `${z.name}: ${n} lines`); }
});
