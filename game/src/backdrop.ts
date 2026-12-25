// What stands behind a room. One rule: one thing to look at in each room, big and simple; everything else on the wall is quiet.
import { Fb, mix, hash, type Col } from "./gfx.ts";
import type { World } from "./sim.ts";
const T = 16, GOLD = 0xb8924c, GOLDSH = 0x6e5236;
/** The evening outside: the same five colours as on the title. */
export const DUSK = [0x2a1f52, 0x6a3a78, 0xc05f86, 0xf08f7c, 0xf8c890];

/** The colours of each centrepiece, for the paint box of its floor. */
export const PIECE: Col[][] = [
  [...DUSK, 0x7a4468, 0x3c2444, 0x2a1820, 0x9a6440, 0x7a4c34, 0x8a4038, 0x5c2a30, 0x6a4430, GOLD],
  [0x5c3a30, 0x7c4a70, 0xa85c74, 0xcc7c6c, 0xdca07c, 0xecc890, 0x5a3458, 0x40264a, 0x5a86a8, 0xb88048],
  [0x3e3c30, 0x8a7a48, 0x6fae90, 0x9accA0, 0x84bc98, 0x1e3a3a],
  [], [GOLD, GOLDSH, 0x7a78c0, 0x6a66ac, 0x585494, 0x9c9ad8, 0x6c9cc8, 0xc08a78], [],
];
/** The biggest empty places of a room, one for every screen of it: [x, y, w, h] in tiles. */
export function places(w: World): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (let c0 = 0; c0 < w.cols; c0 += 24) {
    let best = 0, at: [number, number, number, number] | null = null;
    for (let r = 2; r < w.rows - 3; r++) for (let c = c0; c < c0 + 21; c++) for (let h = 4; h <= 7; h++) {
      let n = 0; while (n < 9 && c + n < c0 + 24) { let ok = true; for (let j = r; j < r + h && ok; j++) if ((w.grid[j]?.[c + n] ?? "#") !== ".") ok = false; if (!ok) break; n++; }
      const s = n >= 4 ? n * h - Math.abs(c + n / 2 - c0 - 12) * 0.3 : 0; if (s > best) { best = s; at = [c, r, n, h]; }
    }
    if (at) out.push(at);
  }
  return out;
}
/** Light that falls into a room: `lit` counts how many beams touch a pixel. */
export type Beam = (x0: number, y0: number, w0: number, x1: number, y1: number, w1: number, n?: number) => void;

export function centrepiece(fb: Fb, w: World, L: { sky: [Col, Col]; far: Col; far2: Col; lamp: Col; wood: Col }, seed: number, beam: Beam) {
  const z = w.level.zone, wall = mix(L.sky[0], L.sky[1], 0.6), sh = mix(wall, 0x140c18, 0.45);
  places(w).forEach(([c, r, n, h], i) => {
    const cx = Math.round((c + n / 2) * T), top = r * T, H = h * T, W = n * T, R = (q: number) => hash(seed + i * 7, q, 77);
    if (z === 0) {   // a tall window with its curtains tied back, and the evening on the floor below
      const ww = Math.min(46, W - 26), hh = Math.min(66, H - 14), x = cx - (ww >> 1), y = top + 6, cur = 0x8a4038, dk = 0x5c2a30;
      fb.rect(x - 3, y - 3, ww + 6, hh + 6, 0x2a1820); fb.rect(x - 2, y - 2, ww + 4, hh + 4, 0x9a6440); fb.rect(x, y, ww, hh, 0x2a1820);
      for (let j = 0; j < hh - 2; j++) fb.rect(x + 1, y + 1 + j, ww - 2, 1, DUSK[Math.min(4, Math.floor(j / (hh - 2) * 5.2))]);
      for (let q = 1; q < ww - 1; q++) { const a = 7 + Math.round(Math.sin((q + seed % 40) / 9) * 3); fb.rect(x + q, y + hh - 1 - a, 1, a, 0x7a4468); const b = 3 + Math.round(Math.sin((q + seed % 60) / 6) * 1.5); fb.rect(x + q, y + hh - 1 - b, 1, b, 0x3c2444); }
      fb.rect(cx - 1, y, 2, hh, 0x7a4c34); fb.rect(x, y + Math.round(hh * 0.4), ww, 2, 0x7a4c34);
      for (const s of [-1, 1]) for (let j = -4; j < hh + 4; j++) { const k = j / hh, wd = Math.round(k < 0.62 ? 15 - k * 14 : 6 + (k - 0.62) * 12), ex = s < 0 ? x - 7 : x + ww + 7 - wd; fb.rect(ex, y + j, wd, 1, cur); fb.rect(s < 0 ? ex + wd - 2 : ex, y + j, 2, 1, dk); fb.rect(ex + (wd >> 1), y + j, 1, 1, dk); if (Math.abs(k - 0.62) < 0.03) fb.rect(ex, y + j, wd, 1, GOLD); }
      fb.rect(x - 10, y - 7, ww + 20, 3, 0x6a4430); fb.rect(x - 10, y - 7, ww + 20, 1, 0xa87048); fb.rect(x - 6, y + hh + 3, ww + 12, 3, 0xa87048); fb.rect(x - 6, y + hh + 6, ww + 12, 1, sh);
      beam(x + 3, y + 8, ww - 6, x + 40, y + hh + 90, ww + 14);
    } else if (z === 1) {   // a painted flat on two ropes: the tower, the sun, and two paper twins
      const ww = Math.min(92, W - 14), hh = Math.min(64, H - 14), x = cx - (ww >> 1), y = top + 8;
      for (const q of [x + 8, x + ww - 9]) for (let j = y; j >= 0 && (w.grid[j >> 4]?.[q >> 4] ?? "#") !== "#"; j--) fb.rect(q, j, 1, 1, 0x9a6a50);
      fb.rect(x + 3, y + 3, ww, hh, sh); fb.rect(x, y, ww, hh, 0x5c3a30); const p = [0x7c4a70, 0xa85c74, 0xcc7c6c, 0xdca07c]; for (let j = 2; j < hh - 2; j++) fb.rect(x + 2, y + j, ww - 4, 1, p[Math.min(3, Math.floor(j / hh * 4.2))]);
      fb.disc(cx + ww * 0.2, y + hh - 18, 11, 0xecc890); for (let q = 2; q < ww - 2; q++) { const a = 9 + Math.round(Math.sin(q / 11) * 3); fb.rect(x + q, y + hh - 2 - a, 1, a, 0x5a3458); }
      const tx = Math.round(cx + ww * 0.2) - 6; for (let j = 0; j < hh - 16; j++) fb.rect(tx + (j < 8 ? 5 - (j >> 1) : 1), y + 8 + j, j < 8 ? 2 + (j >> 1) * 2 : 10, 1, 0x40264a); fb.rect(tx + 5, y + 20, 2, 3, 0xecc890);
      for (const [q, col] of [[-20, 0x5a86a8], [-10, 0xd08048]] as const) { fb.rect(cx + q, y + hh - 19, 5, 5, col); fb.rect(cx + q - 1, y + hh - 15, 7, 6, mix(col, 0x20142c, 0.3)); }
      fb.rect(x, y, ww, 2, 0x8a5a44); beam(cx - 60, 6, 6, cx, y + hh, ww + 10);
    } else if (z === 2) {   // the back of a great clock, with the day behind its glass
      const rad = Math.min(46, (Math.min(W, H) >> 1) - 4), cy = top + (H >> 1);
      fb.disc(cx + 3, cy + 3, rad + 3, sh); fb.disc(cx, cy, rad + 3, 0x3e3c30); fb.disc(cx, cy, rad + 1, 0x8a7a48); fb.disc(cx, cy, rad - 2, 0x3e3c30); fb.disc(cx, cy, rad - 3, 0x6fae90); fb.disc(cx, cy, rad * 0.62, 0x9accA0); fb.disc(cx, cy, rad * 0.56, 0x84bc98);
      for (let q = 0; q < 12; q++) { const a = q * Math.PI / 6, big = q % 3 === 0; for (let d = rad * (big ? 0.68 : 0.76); d < rad - 5; d += 0.5) { const X = Math.round(cx + Math.cos(a) * d), Y = Math.round(cy + Math.sin(a) * d); fb.rect(X, Y, 2, 2, 0x1e3a3a); } }
      for (const [a, l, k] of [[-2.3 + R(1), 0.5, 3], [0.4 + R(2) * 2, 0.72, 2]]) for (let d = -5; d < rad * l; d += 0.5) fb.rect(Math.round(cx + Math.cos(a) * d), Math.round(cy + Math.sin(a) * d), k, k, 0x1a2c30);
      fb.disc(cx + 1, cy + 1, 3, 0x8a7a48); beam(cx - rad * 0.7, cy, rad * 1.4, cx - rad * 0.7 + 34, cy + rad + 80, rad * 1.7);
    } else if (z === 4) {   // one great mirror. it remembers two
      const ww = Math.min(56, W - 14), hh = Math.min(88, H - 10), x = cx - (ww >> 1), y = top + 6, ar = ww >> 1;
      const half = (j: number, k: number) => j < ar ? Math.sqrt(Math.max(0, (ar - k) ** 2 - (ar - j) ** 2)) : j > hh - k ? 0 : ar - k;
      for (let j = 0; j <= hh; j++) { const a = Math.round(half(j, 0)); fb.rect(cx - a + 3, y + j + 3, a * 2, 1, sh); }
      for (let j = 0; j <= hh; j++) { const a = Math.round(half(j, 0)), b = Math.round(half(j, 2)), g = Math.round(half(j, 5)); fb.rect(cx - a, y + j, a * 2, 1, GOLDSH); if (b) fb.rect(cx - b, y + j, b * 2, 1, GOLD); if (g) fb.rect(cx - g, y + j, g * 2, 1, j < hh * 0.45 ? 0x7a78c0 : j < hh * 0.75 ? 0x6a66ac : 0x585494); }
      for (const [o, wd] of [[0.3, 5], [0.42, 2]]) for (let q = 0; q < ww * 0.6; q++) { const X = Math.round(cx - ww * 0.3 + q), Y = Math.round(y + hh * o + ww * 0.3 - q); if (Math.abs(X - cx) < half(Y - y, 7) - wd) fb.rect(X, Y, wd, 1, 0x9c9ad8); }
      for (const [q, col] of [[-11, 0x6c9cc8], [3, 0xc08a78]] as const) { const Y = y + hh - 24; fb.rect(cx + q, Y, 8, 7, col); fb.rect(cx + q - 1, Y + 1, 10, 5, col); fb.rect(cx + q, Y + 8, 8, 10, mix(col, 0x3a3478, 0.4)); fb.rect(cx + q - 2, Y - 1, 4, 2, col); }
      beam(x + 8, y + 10, ww - 16, x - 26, y + hh + 70, ww + 8);
    }
  });
}
