// Furniture: what the twins' family left standing about. It is part of the wall, never in the way: always dimmer than anything you can touch,
// and only where nothing that matters is near. Placed by the room's own number, so a room looks the same every time.
import { Fb, mix, hash, type Col } from "./gfx.ts";
import type { World } from "./sim.ts";

const T = 16;
type Pen = { r: (x: number, y: number, w: number, h: number, c: Col) => void; d: (x: number, y: number, r: number, c: Col) => void; l: (x0: number, y0: number, x1: number, y1: number, c: Col) => void };
/** w, h: how much room it needs. up: it hangs on the wall that many pixels above the floor. Drawn from its top left corner. */
interface Prop { w: number; h: number; up?: number; n?: number; draw: (p: Pen, k: number) => void }
const K = 0x1a1220, WOOD = 0xa87048, PALE = 0xe8d8c0, GOLD = 0xe0b050;

const PROPS: Prop[][] = [
  [ // the inn
    { w: 40, h: 22, draw: (p, k) => { p.r(0, 2, 3, 20, WOOD); p.r(37, 8, 3, 14, WOOD); p.r(3, 14, 34, 4, WOOD); p.r(3, 9, 34, 6, k < 0.5 ? 0xb05048 : 0x4a7a90); p.r(3, 9, 34, 1, PALE); p.r(4, 6, 9, 5, PALE); p.r(18, 10, 2, 5, 0xe8c890); p.r(28, 10, 2, 5, 0xe8c890); } },   // one bed, one blanket
    { w: 16, h: 38, draw: p => { p.r(7, 2, 2, 34, WOOD); p.r(3, 36, 10, 2, WOOD); p.r(2, 5, 12, 1, WOOD); p.r(2, 3, 1, 3, WOOD); p.r(13, 3, 1, 3, WOOD); p.r(1, 6, 6, 15, 0x4a6a90); p.r(1, 6, 1, 15, 0x6a8ab0); p.r(10, 6, 5, 9, 0xc87840); p.r(9, 0, 5, 3, 0xc87840); } },   // two coats, and one hat
    { w: 18, h: 26, draw: p => { p.r(1, 13, 16, 2, WOOD); p.r(3, 15, 2, 11, WOOD); p.r(13, 15, 2, 11, WOOD); p.r(7, 7, 4, 6, 0x6a90a0); p.r(8, 3, 1, 5, 0x6a9a60); p.r(10, 2, 1, 6, 0x6a9a60); p.d(8, 2, 2, 0xe07060); p.d(11, 1, 1, 0xf0c060); } },
    { w: 20, h: 18, draw: p => { p.r(2, 9, 17, 9, 0x8a5a40); p.r(2, 9, 17, 1, 0xb07850); p.r(6, 9, 1, 9, 0x5a3a30); p.r(14, 9, 1, 9, 0x5a3a30); p.r(4, 2, 13, 7, 0x5a7a70); p.r(4, 2, 13, 1, 0x7a9a90); p.r(9, 0, 4, 2, 0x3a4a48); } },   // cases of guests who forgot them
    { w: 26, h: 16, up: 30, n: 1, draw: p => { p.r(0, 0, 26, 16, WOOD); p.r(1, 1, 24, 14, 0x5a3a34); for (let i = 0; i < 8; i++) { const x = 3 + (i % 4) * 6, y = 3 + (i >> 2) * 6; p.r(x, y, 1, 1, GOLD); if (i !== 5) { p.r(x, y + 1, 1, 3, GOLD); p.r(x + 1, y + 3, 1, 1, GOLD); } } } },   // the keys. one is out
    { w: 14, h: 20, draw: p => { p.r(2, 0, 2, 20, WOOD); p.r(10, 10, 2, 10, WOOD); p.r(2, 10, 10, 2, WOOD); p.r(4, 2, 1, 7, WOOD); p.r(2, 2, 3, 1, WOOD); } },
  ],
  [ // the theatre
    { w: 28, h: 30, draw: p => { p.r(0, 14, 16, 16, WOOD); p.l(1, 15, 14, 28, 0x6a4030); p.r(0, 14, 16, 2, 0xc89060); p.r(0, 28, 16, 2, 0xc89060); p.r(16, 18, 12, 12, 0x905c40); p.r(16, 18, 12, 1, 0xc89060); p.r(4, 4, 11, 10, 0x905c40); p.r(4, 4, 11, 1, 0xc89060); } },
    { w: 14, h: 34, draw: p => { p.r(6, 20, 2, 12, WOOD); p.r(2, 32, 10, 2, WOOD); p.r(3, 8, 8, 13, 0xb04858); p.r(3, 8, 8, 1, 0xe08080); p.r(6, 9, 2, 11, GOLD); p.d(7, 4, 3, PALE); p.r(1, 0, 12, 2, 0x503048); p.r(4, -3, 6, 3, 0x503048); } },
    { w: 20, h: 34, draw: p => { p.r(8, 12, 2, 20, 0x707080); p.l(9, 26, 3, 33, 0x707080); p.l(9, 26, 15, 33, 0x707080); p.r(3, 3, 12, 9, 0x707080); p.r(15, 2, 3, 11, 0x9090a0); p.r(18, 3, 1, 9, 0xffe0a0); p.r(5, 1, 7, 2, 0x505060); } },   // dad still lights two of these
    { w: 14, h: 52, n: 1, draw: p => { p.r(1, 0, 2, 52, WOOD); p.r(11, 0, 2, 52, WOOD); for (let y = 4; y < 50; y += 7) p.r(3, y, 8, 2, WOOD); } },
    { w: 28, h: 14, up: 34, n: 1, draw: p => { for (const [x, c, s] of [[6, 0x70a0c8, 1], [21, 0xe09050, -1]] as const) { p.d(x, 6, 6, c); p.r(x - 3, 4, 2, 2, K); p.r(x + 2, 4, 2, 2, K); for (let i = -3; i <= 3; i++) p.r(x + i, 9 - s * (Math.abs(i) > 2 ? 1 : 0), 1, 1, K); } } },   // laughing and crying, blue and orange
    { w: 18, h: 20, draw: p => { p.r(2, 0, 14, 12, 0xc8a878); p.r(3, 1, 12, 10, 0xe8d8b0); p.r(5, 3, 8, 1, 0x806050); p.r(5, 5, 6, 1, 0x806050); p.r(5, 7, 7, 1, 0x806050); p.l(8, 12, 3, 19, WOOD); p.l(9, 12, 14, 19, WOOD); } },
  ],
  [ // the clocks
    { w: 18, h: 50, n: 2, draw: (p, k) => { p.r(1, 2, 16, 16, 0x7a5a40); p.r(4, 0, 10, 2, 0x9a7450); p.d(9, 10, 6, 0xe8e0c0); p.l(9, 10, 9, 6, K); p.l(9, 10, k < 0.5 ? 12 : 6, 11, K); p.r(3, 18, 12, 26, 0x6a4c38); p.r(5, 20, 8, 22, 0x2a2a2c); p.r(9, 20, 1, 13, GOLD); p.d(k < 0.5 ? 8 : 10, 34, 2, GOLD); p.r(1, 44, 16, 6, 0x7a5a40); } },
    { w: 26, h: 20, draw: p => { p.r(1, 9, 24, 2, WOOD); p.r(12, 11, 2, 7, WOOD); p.r(7, 18, 12, 2, WOOD); p.r(6, 4, 7, 5, 0xd8e0d8); p.r(13, 5, 2, 2, 0xd8e0d8); p.r(8, 2, 3, 2, 0xa8b8b0); p.r(18, 6, 4, 3, 0xd8e0d8); } },   // tea
    { w: 18, h: 13, draw: p => { p.r(1, 9, 16, 4, 0x8a5048); p.r(2, 5, 14, 4, 0x4a7a78); p.r(0, 2, 15, 3, 0xb08850); p.r(3, 10, 1, 2, GOLD); p.r(13, 6, 1, 2, GOLD); } },
    { w: 16, h: 24, up: 26, n: 2, draw: (p, k) => { p.l(8, 0, 1, 6, WOOD); p.l(8, 0, 15, 6, WOOD); p.r(2, 6, 12, 10, 0x8a6444); p.d(8, 11, 4, 0xe8e0c0); p.r(8, 9, 1, 3, K); p.r(5, 16, 1, k < 0.5 ? 6 : 3, GOLD); p.r(10, 16, 1, k < 0.5 ? 3 : 7, GOLD); } },
    { w: 32, h: 20, draw: p => { p.r(0, 8, 32, 3, WOOD); p.r(2, 11, 3, 9, WOOD); p.r(27, 11, 3, 9, WOOD); p.d(9, 4, 4, 0xa89050); p.d(9, 4, 1, K); p.d(17, 6, 2, 0xc8a860); p.r(22, 2, 2, 6, 0x90a0a0); p.r(21, 1, 4, 2, 0x90a0a0); } },
  ],
  [ // the roof
    { w: 20, h: 32, n: 2, draw: p => { p.r(2, 6, 16, 26, 0xa06058); for (let y = 10; y < 32; y += 6) { p.r(2, y, 16, 1, 0x80484a); p.r(y % 12 < 6 ? 7 : 12, y - 5, 1, 5, 0x80484a); } p.r(0, 3, 20, 4, 0xb87468); p.r(5, 0, 4, 3, 0x70404a); p.r(12, 0, 4, 3, 0x70404a); } },
    { w: 22, h: 42, n: 1, draw: p => { p.r(10, 8, 2, 34, 0x5a5468); p.r(2, 14, 18, 1, 0x5a5468); p.l(2, 14, 5, 11, 0x5a5468); p.l(2, 14, 5, 17, 0x5a5468); p.r(8, 3, 7, 4, 0x5a5468); p.r(14, 1, 3, 4, 0x5a5468); p.r(6, 0, 2, 5, 0x5a5468); p.r(17, 2, 1, 1, GOLD); } },
    { w: 14, h: 20, draw: p => { p.r(2, 11, 10, 9, 0xc07850); p.r(1, 10, 12, 2, 0xd89068); p.r(6, 4, 1, 6, 0x4a8a50); p.d(4, 5, 3, 0x5aa058); p.d(9, 4, 3, 0x5aa058); p.d(7, 1, 2, 0xf07870); } },
    { w: 62, h: 34, n: 1, draw: p => { p.r(1, 0, 2, 34, 0x7a5a50); p.r(59, 0, 2, 34, 0x7a5a50); p.l(2, 2, 31, 6, 0x5a5468); p.l(31, 6, 60, 2, 0x5a5468); p.r(9, 4, 9, 12, 0x78a8d8); p.r(22, 6, 6, 9, PALE); p.r(33, 6, 9, 12, 0xf0a860); p.r(47, 4, 6, 7, PALE); } },   // blue, orange
  ],
  [ // the hall of mirrors
    { w: 18, h: 38, n: 2, draw: p => { p.r(8, 10, 2, 26, GOLD); p.r(4, 36, 10, 2, GOLD); p.r(2, 10, 14, 2, GOLD); for (const x of [2, 8, 14]) { p.r(x, 5, 2, 5, PALE); p.r(x, 2, 2, 3, 0xffd880); } } },
    { w: 24, h: 42, n: 1, draw: p => { p.r(1, 2, 22, 40, GOLD); p.r(3, 4, 18, 36, 0x8090c8); p.r(1, 1, 22, 20, 0xb8a8c8); for (let i = 0; i < 11; i++) p.r(1 + i * 2, 21, 2, 3 + ((i * 7) % 5) * 3, i % 2 ? 0xa898b8 : 0xb8a8c8); } },   // somebody hung a cloth over this one
    { w: 16, h: 14, draw: p => { p.r(1, 2, 14, 4, 0x9a5a80); p.r(1, 2, 14, 1, 0xc080a0); p.r(3, 6, 2, 8, GOLD); p.r(11, 6, 2, 8, GOLD); } },
    { w: 24, h: 8, draw: p => { p.l(0, 7, 8, 1, 0xa8b8f0); p.l(8, 1, 11, 7, 0xa8b8f0); p.l(1, 7, 10, 7, 0x8090c8); p.l(14, 7, 18, 3, 0xa8b8f0); p.l(18, 3, 22, 7, 0xa8b8f0); } },
    { w: 18, h: 24, up: 32, n: 2, draw: p => { p.r(0, 0, 18, 24, GOLD); p.r(2, 2, 14, 20, 0x6a78b8); p.l(4, 12, 11, 5, 0xc8d4ff); p.l(5, 14, 13, 6, 0xc8d4ff); } },
  ],
  [ // the top
    { w: 28, h: 30, n: 1, draw: p => { p.l(14, 14, 6, 29, WOOD); p.l(14, 14, 22, 29, WOOD); p.r(13, 14, 2, 15, WOOD); for (let i = 0; i < 20; i++) p.r(4 + i, 15 - Math.floor(i * 0.6), 2, 4, i > 15 ? GOLD : 0x8a90b0); } },
    { w: 16, h: 36, n: 2, draw: p => { p.r(3, 5, 10, 28, 0xb8a0b8); p.r(5, 5, 1, 28, 0x9080a0); p.r(9, 5, 1, 28, 0x9080a0); p.r(1, 33, 14, 3, 0xc8b0c8); p.r(3, 3, 6, 2, 0xb8a0b8); p.r(10, 4, 2, 1, 0xb8a0b8); } },
    { w: 20, h: 44, n: 1, draw: p => { p.r(2, 0, 2, 44, 0x8a7a90); for (let i = 0; i < 14; i++) { p.r(4 + i, 2 + (i > 9 ? 1 : 0), 1, 5, 0x78a8d8); p.r(4 + i, 7 + (i > 9 ? 1 : 0), 1, 5, 0xf0a060); } } },
    { w: 20, h: 16, draw: p => { p.r(0, 4, 9, 12, 0x8a6a50); p.r(0, 4, 9, 1, 0xb08a68); p.r(11, 7, 8, 9, 0xa06850); p.r(13, 5, 3, 2, 0xa06850); p.l(16, 6, 19, 3, 0xa06850); p.r(12, 10, 6, 2, GOLD); } },   // oil for the lamp
    { w: 30, h: 12, draw: p => { p.r(0, 4, 30, 3, 0xb8a0b8); p.r(3, 7, 4, 5, 0x9080a0); p.r(23, 7, 4, 5, 0x9080a0); } },
  ],
];

/** Stand the furniture about: on floors wide and high enough, with nothing to touch close by. */
export function furnish(fb: Fb, w: World, back: [Col, Col], seed: number) {
  const zone = w.level.zone, set = PROPS[zone]; if (!set || w.rows !== 14) return;
  const used: number[] = set.map(() => 0), fade = zone === 3 ? 0.4 : 0.46;
  let next = 0, tries = 0;
  for (let c = 1; c < w.cols - 1; c++) for (let r = 3; r < w.rows; r++) {
    if (w.grid[r][c] !== "#" || w.grid[r - 1][c] === "#") continue;
    if (hash(c, r, seed) > 0.62 || c < next) continue;
    const n = Math.floor(hash(c, r + 40, seed) * set.length);
    for (let i = 0; i < set.length; i++) {
      const q = (n + i) % set.length, p = set[q]; if (used[q] >= (p.n ?? 1) + (w.cols > 24 ? 1 : 0)) continue;
      const cw = Math.ceil(p.w / T), top = r - Math.ceil((p.h + (p.up ?? 0) + 3) / T); if (top < 1 || c + cw >= w.cols) continue;
      let free = true;
      for (let x = c - 1; x <= c + cw && free; x++) for (let y = top; y < r; y++) { const ch = w.grid[y]?.[x] ?? "#", side = x < c || x === c + cw; if (ch !== "." && !(side && ch === "#")) { free = false; break; } }
      for (let x = c; x < c + cw && free; x++) if (w.grid[r][x] !== "#") free = false;
      if (w.plats.some(q => { const a = Math.min(q.x, q.x + q.dx), b = Math.max(q.x, q.x + q.dx) + q.w; return a < c + cw && b > c; })) free = false;   // nothing under a lift
      if (!free) continue;
      const x0 = c * T + Math.floor((cw * T - p.w) / 2), y0 = r * T - p.h - (p.up ?? 0), dim = (y: number) => mix(back[0], back[1], Math.max(0, Math.min(1, y / 224)));
      const pen: Pen = { r: (x, y, ww, h, col) => { for (let j = 0; j < h; j++) fb.rect(x0 + x, y0 + y + j, ww, 1, mix(col, dim(y0 + y + j), fade)); }, d: (x, y, rad, col) => { for (let j = -rad; j <= rad; j++) for (let k = -rad; k <= rad; k++) if (j * j + k * k <= rad * rad + 1) fb.set(x0 + x + k, y0 + y + j, mix(col, dim(y0 + y + j), fade)); },
        l: (xa, ya, xb, yb, col) => { const m = Math.max(Math.abs(xb - xa), Math.abs(yb - ya), 1); for (let k = 0; k <= m; k++) { const Y = y0 + Math.round(ya + (yb - ya) * k / m); fb.set(x0 + Math.round(xa + (xb - xa) * k / m), Y, mix(col, dim(Y), fade)); } } };
      p.draw(pen, hash(c, r, seed + 3)); used[q]++; next = c + cw + 2; if (++tries > w.cols / 5) return; break;
    }
  }
}
