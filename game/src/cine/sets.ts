// The places in the films. Built once per shot from simple solids; surfaces are painted from their place in the world.
import { mix, hash, bayer, type Col, type Fb } from "../gfx.ts";
import { R3, at, move, mul, turn, v, type V, type Mat, type Look3, type M } from "./r3.ts";

const seam = (q: number, w: number) => Math.abs(q - Math.round(q)) < w;
export const planks = (c: Col, along: "x" | "z", w = 0.34): Mat => ({ c, group: 90, line: false, dither: 0.1, tex: p => { const a = along === "x" ? p[2] : p[0], b = along === "x" ? p[0] : p[2], row = Math.floor(a / w), off = hash(row, 3) * 2; return seam(a / w, 0.035) || seam((b + off) / 1.9, 0.008) ? mix(c, 0x120a14, 0.42) : mix(c, hash(row, Math.floor((b + off) / 1.9)) > 0.5 ? 0xffffff : 0x000000, 0.05); } });
const flat = (c: Col, group: number, o: Partial<Mat> = {}): Mat => ({ c, group, ...o });

// ---------------------------------------------------------------- the inn, inside: the same wallpaper as zone 1
export const INN = { door: -2.35, win: 0 };          // where the door and the window are along the back wall
export const SEAT: V = [1.15, 0, -1.2], WICK: V = [1.85, 0.86, -1.05];
export const innLight = (door = 0, dim = 1): Look3 => ({ key: [0.55, 0.75, 0.8], keyC: 0xffe0b8, keyK: 0.36 * dim, amb: 0.30, shade: 0x1c1430, lights: [{ p: [3.0, 0.7, 0.2], r: 7, k: 1.05, c: 0xffb870 }, { p: [1.85, 1.35, -0.6], r: 3.0, k: 0.55, c: 0xffd890 }, { p: [-2.35, 1.2, -1.9], r: 3.4, k: 0.6 * door, c: 0xa8c0ff }] });
export function inn(r: R3, o: { stool?: boolean } = {}) {
  const wall: Mat = flat(0x6a4046, 91, { line: false, dither: 0.3, tex: p => p[1] < 1.02 ? (p[1] > 0.96 ? 0x9a6a50 : seam(p[0] / 0.62, 0.03) ? 0x3f2630 : 0x5a3a3c) : ((p[0] % 0.46) + 0.46) % 0.46 < 0.2 ? 0x74484a : 0x643c42 });
  const wood = flat(0x9a6844, 92), dark = flat(0x5a3830, 93), H = 3.3, Z = -2.4, D = INN.door, Wn = INN.win;
  r.quad([-6, 0, 4], [6, 0, 4], [6, 0, Z], [-6, 0, Z], planks(0x86583c, "x"));
  const side = (x0: number, x1: number, y0: number, y1: number, m = wall) => r.quad([x0, y0, Z], [x1, y0, Z], [x1, y1, Z], [x0, y1, Z], m);
  side(-6, D - 0.55, 0, H); side(D - 0.55, D + 0.55, 2.05, H); side(D + 0.55, Wn - 0.75, 0, H); side(Wn - 0.75, Wn + 0.75, 0, 1.05); side(Wn - 0.75, Wn + 0.75, 2.45, H); side(Wn + 0.75, 6, 0, H);
  r.quad([3.9, 0, 4], [3.9, 0, Z], [3.9, H, Z], [3.9, H, 4], wall);
  // window: frame, cross, sill
  for (const x of [-0.79, 0, 0.79]) r.box(move([Wn + x, 1.75, Z + 0.03]), [x ? 0.06 : 0.025, 0.74, 0.06], wood);
  for (const y of [1.03, 1.75, 2.47]) r.box(move([Wn, y, Z + (y === 1.03 ? 0.1 : 0.03)]), [y === 1.03 ? 0.95 : 0.8, y === 1.75 ? 0.02 : 0.05, y === 1.03 ? 0.14 : 0.06], wood);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) r.limb([Wn + s * (0.86 + i * 0.1), 0.85, Z + 0.14 + (i % 2) * 0.05], [Wn + s * (0.86 + i * 0.1), 2.6, Z + 0.14 + (i % 2) * 0.05], 0.065, 0.06, flat(0xa84a48, 94), 6);
  r.limb([Wn - 1.35, 2.64, Z + 0.16], [Wn + 1.35, 2.64, Z + 0.16], 0.035, 0.035, wood, 6);
  // door: frame, and the leaf, turned by `door`
  for (const x of [-0.6, 0.6]) r.box(move([D + x, 1.03, Z + 0.04]), [0.06, 1.05, 0.08], wood); r.box(move([D, 2.1, Z + 0.04]), [0.66, 0.06, 0.08], wood);
  // pictures, shelf, fireplace, rug
  for (const [x, y, w, h, c] of [[1.85, 2.0, 0.28, 0.22, 0x5a7a80], [2.35, 1.62, 0.17, 0.2, 0x8a6a50], [1.5, 1.55, 0.13, 0.16, 0x4a6a60]] as const) { r.box(move([x, y, Z + 0.03]), [w, h, 0.025], flat(0xc89858, 96)); r.box(move([x, y, Z + 0.05]), [w - 0.05, h - 0.05, 0.02], flat(c, 96, { part: 2 })); }
  r.box(move([3.62, 0.75, -0.2]), [0.3, 0.75, 0.95], flat(0x6a5058, 97, { tex: p => seam(p[1] / 0.2, 0.06) || seam(p[2] / 0.34 + (Math.floor(p[1] / 0.2) % 2) * 0.5, 0.04) ? 0x44303c : 0x705660 })); r.box(move([3.42, 0.42, -0.2]), [0.14, 0.42, 0.55], flat(0x1a0e14, 97, { part: 2 })); r.box(move([3.55, 1.55, -0.2]), [0.42, 0.06, 1.1], wood);
  for (let i = 0; i < 2; i++) r.limb([3.3, 0.1 + i * 0.09, -0.5 + i * 0.1], [3.3, 0.1 + i * 0.09, 0.1 + i * 0.05], 0.06, 0.06, dark, 6);
  r.lathe(move([0, 0.006, 0.45]), [[0.01, 0.012], [1.75, 0.012], [1.8, 0]], flat(0x8a3c44, 98, { line: false, tex: p => { const q = Math.hypot(p[0], (p[2] - 0.45) / 0.62); return q > 1.62 ? 0xc88a58 : q > 1.45 ? 0x8a3c44 : q > 1.36 ? 0xc88a58 : 0x984850; } }), 28, 1, 0.62);
  if (o.stool !== false) stool(r, SEAT); table(r, [1.95, 0, -1.15]); candle(r, WICK);
}
/** The door leaf, open from 0 (shut) to 1. */
export function innDoor(r: R3, open: number) {
  const D = INN.door, Z = -2.4;
  const hinge = mul(move([D - 0.55, 0, Z + 0.02]), turn(-open * 1.75)); r.box(mul(hinge, move([0.55, 1.02, 0])), [0.54, 1.0, 0.035], flat(0x7a4a38, 95, { dither: 0.2, tex: (p) => seam(p[1] / 0.5, 0.03) ? 0x54302a : 0x7a4a38 })); r.ball(mul(hinge, move([0.98, 1.0, 0.07])), [0.045, 0.045, 0.045], flat(0xe0b060, 95), 8);
}
export function stool(r: R3, p: V) { const w = flat(0x94603e, 99); r.lathe(move([p[0], p[1] + 0.42, p[2]]), [[0.01, 0.0], [0.24, 0.0], [0.25, 0.05], [0.01, 0.06]], w, 14); for (const a of [0.8, 2.4, 3.9, 5.5]) r.limb([p[0] + Math.cos(a) * 0.13, p[1] + 0.42, p[2] + Math.sin(a) * 0.13], [p[0] + Math.cos(a) * 0.2, p[1] + 0.03, p[2] + Math.sin(a) * 0.2], 0.035, 0.03, w, 6); }
export function table(r: R3, p: V) { const w = flat(0xa06a44, 100); r.lathe(move([p[0], 0.8, p[2]]), [[0.01, 0], [0.5, 0], [0.52, 0.03], [0.5, 0.06], [0.01, 0.06]], w, 18); r.limb([p[0], 0.8, p[2]], [p[0], 0.08, p[2]], 0.07, 0.06, w, 8); r.lathe(move([p[0], 0, p[2]]), [[0.26, 0], [0.24, 0.05], [0.06, 0.12]], w, 12); }
export function candle(r: R3, p: V) { r.lathe(move(p), [[0.09, 0], [0.09, 0.02], [0.03, 0.03]], flat(0xc89858, 101), 10); r.limb(v.add(p, [0, 0.03, 0]), v.add(p, [0, 0.17, 0]), 0.032, 0.03, flat(0xfff0d8, 101, { part: 2 }), 7); }
export function flame(r: R3, p: V, t: number, k = 1) { const f = 1 + 0.18 * Math.sin(t * 17) + 0.1 * Math.sin(t * 29 + 1); r.ball(move(v.add(p, [0.004 * Math.sin(t * 13), 0.055 * k * f, 0])), [0.028 * k, 0.062 * k * f, 0.028 * k], { c: 0xffd070, glow: true, group: 102, line: false }, 7, false); r.ball(move(v.add(p, [0, 0.035 * k, 0.012 * k])), [0.015 * k, 0.03 * k, 0.018 * k], { c: 0xfff8e0, glow: true, group: 102, line: false }, 6, false); }
export function fire(r: R3, t: number) { for (let i = 0; i < 5; i++) { const q = (t * 1.5 + i * 0.37) % 1, s = (1 - q) * 0.13 + 0.03; r.ball(move([3.27, 0.22 + q * 0.42, -0.44 + i * 0.12 + 0.03 * Math.sin(t * 9 + i * 2)]), [s * 0.8, s * 1.3, s], { c: q < 0.35 ? 0xffe890 : q < 0.7 ? 0xffa848 : 0xe86038, glow: true, group: 102, line: false }, 7, false); } }
export function lantern(r: R3, p: V, t: number) { const m = flat(0x5a4a58, 103), sw = Math.sin(t * 5.8) * 0.16, q: M = mul(move(p), turn(0, sw, sw * 0.6)); r.limb(p, v.add(p, [0, -0.07, 0]), 0.012, 0.012, m, 5); r.lathe(mul(q, move([0, -0.3, 0])), [[0.085, 0], [0.09, 0.025], [0.07, 0.03]], m, 10); r.lathe(mul(q, move([0, -0.115, 0])), [[0.075, 0], [0.09, 0.012], [0.02, 0.055]], m, 10); r.ball(mul(q, move([0, -0.2, 0])), [0.062, 0.075, 0.062], { c: 0xffd880, glow: true, group: 103, part: 2 }, 9, false); }

/** Blue's bag: on the back while they travel, on the floor once they have arrived. m: the back it hangs on, or a place. */
export function bag(r: R3, m: M) { const c = flat(0x9a6844, 104, { part: 1 }), d = flat(0x6a4234, 104, { part: 2 }), g = flat(0xe0b060, 104, { part: 3 }), b = (x: number, y: number, z: number, s: V, q: Mat) => r.box(mul(m, move([x, y, z])), s, q); b(0, 0, 0, [0.18, 0.14, 0.085], c); b(0, 0.09, 0, [0.19, 0.06, 0.095], d); for (const s of [-1, 1]) { b(0, 0.03, s * 0.1, [0.025, 0.03, 0.006], g); } for (const x of [-0.05, 0.05]) r.limb(at(m, [x, 0.15, 0]), at(m, [x * 0.5, 0.2, 0]), 0.012, 0.012, d, 5); r.limb(at(m, [-0.03, 0.2, 0]), at(m, [0.03, 0.2, 0]), 0.014, 0.014, d, 5); }

// ---------------------------------------------------------------- painted far away
/** The tower, painted: x of its middle, y of its foot, k its size (1 = 160 tall). `lamp` lights the top window. */
export function tower(fb: Fb, x: number, foot: number, k: number, c: Col, lamp: number, win = 0, edge = -1) {
  const H = Math.round(160 * k); for (let y = 0; y < H; y++) { const q = y / H, w = q < 0.13 ? q / 0.13 * 10 : 9 + (q > 0.15 && q < 0.19 ? 2.5 : 0) + q * 4.5, hw = Math.max(0.5, w * k); fb.rect(x - hw, foot - H + y, Math.round(hw * 2), 1, c); if (edge >= 0) fb.rect(x + hw - Math.max(1, Math.round(1.4 * k)), foot - H + y, Math.max(1, Math.round(1.4 * k)), 1, edge); }
  const s = Math.max(1, Math.round(3 * k)), sh = Math.max(1, Math.round(5 * k)); if (lamp > 0) { const ly = foot - H + Math.round(0.175 * H); fb.disc(x + 0.5, ly + sh / 2, s * 4.2 + 2, 0xffd27a, 0.13 * lamp); fb.disc(x + 0.5, ly + sh / 2, s * 1.9, 0xffd27a, 0.24 * lamp); fb.rect(x - Math.floor(s / 2), ly, s, sh, mix(c, 0xffe9a0, lamp)); }
  if (win) for (let i = 1; i < 6; i++) fb.rect(x + (i % 2 ? 3 : -4) * k, foot - H + Math.round((0.2 + i * 0.13) * H), s, sh, i <= win ? 0xf0b868 : mix(c, 0xffffff, 0.1));
}
export function hills(fb: Fb, y: number, c: Col, amp: number, seed: number, rim = -1) { for (let x = 0; x < fb.w; x++) { const h = Math.round(y - Math.sin(x / 61 + seed) * amp - Math.sin(x / 23 + seed * 2.3) * amp * 0.35 - hash(x >> 1, seed) * 1.6); fb.rect(x, h, 1, fb.h - h, c); if (rim >= 0) fb.set(x, h, rim); } }
/** Rain: long loops of short strokes, nearer ones longer and faster. */
export function rain(fb: Fb, t: number, n: number, a = 1, ok?: (x: number, y: number) => boolean) { for (let i = 0; i < n; i++) { const near = i % 3 === 0, sp = near ? 430 : 300, L = near ? 9 : 5, H = fb.h + 30, x0 = hash(i, 1) * (fb.w + 60), y = ((hash(i, 2) * H + t * sp) % H) - 15, lap = Math.floor((hash(i, 2) * H + t * sp) / H), x = ((x0 + hash(i, lap + 5) * 90 - y * 0.18) % (fb.w + 60) + fb.w + 60) % (fb.w + 60) - 20; for (let q = 0; q < L; q++) { const X = Math.round(x - q * -0.18), Y = Math.round(y - q); if (!ok || ok(X, Y)) fb.blend(X, Y, 0xb8c8f0, (near ? 0.42 : 0.24) * a); } } }
export function splashes(fb: Fb, t: number, n: number, y0: number, y1: number) { for (let i = 0; i < n; i++) { const T = 0.42, c = Math.floor(t / T + hash(i, 9)), f = (t / T + hash(i, 9)) % 1, x = Math.floor(hash(i, c) * fb.w), y = Math.floor(y0 + hash(i, c + 50) * (y1 - y0)); if (f < 0.35) fb.blend(x, y, 0xc8d8ff, 0.5); else if (f < 0.7) { fb.blend(x - 1, y - 1, 0xc8d8ff, 0.4); fb.blend(x + 1, y - 1, 0xc8d8ff, 0.4); } } }
export function moon(fb: Fb, x: number, y: number, r: number) { fb.disc(x, y, r + 5, 0xd8d8ff, 0.08); fb.disc(x, y, r, 0xf4f0ff); fb.disc(x - 2, y + 2, r * 0.25, 0xd8d4ec); fb.disc(x + 3, y - 2, r * 0.18, 0xd8d4ec); }
export function pool(fb: Fb, x: number, y: number, rx: number, ry: number, c: Col, a: number) { for (let j = Math.floor(y - ry); j <= y + ry; j++) for (let i = Math.floor(x - rx); i <= x + rx; i++) { const d = ((i - x) / rx) ** 2 + ((j - y) / ry) ** 2; if (d < 1 && (d < 0.5 || bayer(i, j) > (d - 0.5) * 2)) fb.blend(i, j, c, a); } }
