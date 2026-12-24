// The middle: out of the clocks and into the open air. A kite is caught on the weathervane. For the first time
// orange knows something blue didn't show them, and now it is blue who follows.
import { mix, type Fb } from "../gfx.ts";
import { sky, ease, type Film, type Shot } from "./film.ts";
import { v, move, mul, turn, type V, type Look3, type R3, type Mat } from "./r3.ts";
import { TWO } from "./intro.ts";
import { hills } from "./sets.ts";

const DAY = [0x4a7fa6, 0x6a9ab4, 0x92b6ba, 0xc4cab4, 0xf0d0a8];
const air: Look3 = { key: [0.55, 0.75, 0.6], keyC: 0xfff4dc, keyK: 0.86, amb: 0.36, shade: 0x33304e, lights: [] };
const puff = (fb: Fb, x: number, y: number, k: number, c: number) => { for (const [dx, dy, r] of [[-20, 0, 8], [-9, -5, 11], [4, -7, 13], [17, -2, 10], [27, 1, 6]]) for (let j = Math.floor(-r * k); j <= 2; j++) { const w = Math.sqrt(Math.max(0, (r * k) ** 2 - j * j)); fb.rect(Math.round(x + dx * k - w), Math.round(y + dy * k + j), Math.round(w * 2), 1, j > -1 ? mix(c, 0x7a9ab8, 0.35) : c); } };
/** Rooftops of the town far below, painted. */
const town = (fb: Fb, y: number, dx = 0) => { hills(fb, y - 6, 0x8fb0b4, 6, 3); for (let i = 0; i < 19; i++) { const h = (q: number) => { const s = Math.sin(i * 37.7 + q * 11.3) * 9731.7; return s - Math.floor(s); }, x = i * 23 - 12 + dx, t = 14 + h(1) * 24, c = i % 3 === 0 ? 0x7c9aa8 : i % 3 === 1 ? 0x8aa6ac : 0x9ab0ac; fb.rect(x, y + 34 - t, 21, 90, c); for (let q = 0; q < 10; q++) fb.rect(x + q, y + 34 - t - q, 21 - q * 2, 1, 0xa87868); if (h(2) < 0.6) fb.rect(x + 8, y + 40 - t, 3, 4, 0xffe8b0); } };
const daySky = (y = 120) => (fb: Fb, t: number) => { sky(fb, DAY, { horizon: 190 }); puff(fb, (60 + t * 5) % 460 - 30, 52, 1, 0xf4f4f0); puff(fb, (250 + t * 3.4) % 460 - 30, 74, 0.75, 0xe8ecea); puff(fb, (370 + t * 4.2) % 460 - 30, 40, 0.6, 0xf0f2ee); town(fb, y); };
const stone: Mat = { c: 0x7a6e88, group: 70, line: false, dither: 0.08, tex: p => { const r = Math.floor(p[2] / 0.62), o = r % 2 ? 0.45 : 0; const s = (q: number, w: number) => Math.abs(q - Math.round(q)) < w; return s(p[2] / 0.62, 0.03) || s((p[0] + o) / 0.9, 0.02) ? 0x584e6c : (r * 7 + Math.floor((p[0] + o) / 0.9) * 3) % 5 === 0 ? 0x847894 : 0x786c88; } };
const wall: Mat = { c: 0x6a5e7c, group: 71, tex: (p, n) => n[1] > 0.7 ? 0xa89cb0 : Math.abs(p[1] / 0.22 - Math.round(p[1] / 0.22)) < 0.07 ? 0x4e4464 : 0x6a5e7c };
export const VANE: V = [1.75, 0, -0.95];
function roof(r: R3) {
  r.quad([-7, 0, 5], [7, 0, 5], [7, 0, -1.6], [-7, 0, -1.6], stone);
  for (let x = -6.3; x < 7; x += 1.05) r.box(move([x, 0.24, -1.72]), [0.38, 0.46, 0.16], wall); r.box(move([0, 0.1, -1.72]), [7, 0.24, 0.13], wall);
  // the little house over the stairs
  r.box(move([-3.6, 1.05, -0.9]), [0.95, 1.05, 0.75], wall); r.box(move([-3.6, 2.16, -0.9]), [1.08, 0.08, 0.88], { c: 0xa8604c, group: 72 }); r.box(move([-2.64, 0.82, -0.8]), [0.02, 0.82, 0.42], { c: 0x1c1626, group: 73 }); r.box(move([-2.63, 1.7, -0.8]), [0.04, 0.06, 0.5], { c: 0xa88858, group: 73, part: 2 });
  const iron: Mat = { c: 0x4a4458, group: 74 }, [x, , z] = VANE; r.limb([x, 0, z], [x, 2.25, z], 0.045, 0.03, iron, 7); const gold: Mat = { c: 0xe0b058, group: 74, part: 3 }; r.limb([x - 0.34, 2.02, z + 0.02], [x + 0.36, 1.90, z - 0.02], 0.02, 0.02, iron, 6); r.limb([x + 0.36, 1.90, z], [x + 0.56, 1.866, z], 0.085, 0.004, gold, 6); r.quad([x - 0.52, 2.2, z], [x - 0.52, 1.93, z], [x - 0.26, 1.90, z], [x - 0.34, 2.14, z], gold); r.ball(move([x, 2.3, z]), [0.07, 0.07, 0.07], { c: 0xe0b058, group: 74, part: 2 }, 9); r.box(move([x, 0.08, z]), [0.18, 0.09, 0.18], wall);
}
/** The kite: a diamond with a tail, tugging at its string. */
export function kite(r: R3, p: V, t: number, tilt: number, hold: V | null, k = 1) {
  const sw = Math.sin(t * 5.2) * 0.16 + Math.sin(t * 8.7) * 0.07, m = mul(move(p), turn(0.35 + sw * 0.6, -0.25, tilt + sw)), a = (x: number, y: number): V => v.add(p, v.sub(mul(m, move([x * k, y * k, 0])).o, p));
  const red: Mat = { c: 0xe0605a, group: 60, sh: 0xa83c4c, hi: 0xf48a78 }, gold: Mat = { c: 0xf0b050, group: 60, sh: 0xc87c38, hi: 0xffd488, part: 2 }, n = 0.02 * k; void n;
  r.quad(a(0, 0.36), a(0.26, 0.05), a(0, 0.05), a(0, 0.05), red, false); r.quad(a(0, 0.36), a(-0.26, 0.05), a(0, 0.05), a(0, 0.05), gold, false); r.quad(a(0, -0.42), a(-0.26, 0.05), a(0, 0.05), a(0, 0.05), red, false); r.quad(a(0, -0.42), a(0.26, 0.05), a(0, 0.05), a(0, 0.05), gold, false);
  let q = a(0, -0.42); for (let i = 1; i < 6; i++) { const e = v.add(q, [-0.10 * k + Math.sin(t * 6 - i * 0.9) * 0.05 * k, -0.075 * k + Math.cos(t * 6 - i * 0.9) * 0.03 * k, 0]); r.limb(q, e, 0.010 * k, 0.010 * k, red, 4, false); if (i % 2) r.ball(move(e), [0.05 * k, 0.028 * k, 0.02 * k], gold, 6, false); q = e; }
  if (hold) { const s = a(0, 0.02), N = 9; let c = s; for (let i = 1; i <= N; i++) { const u = i / N, e = v.add(v.lerp(s, hold, u), [0, -Math.sin(u * Math.PI) * 0.12, 0]); r.limb(c, e, 0.008, 0.008, { c: 0xfff4e0, glow: true, group: 61, line: false }, 3, false); c = e; } }
}
const caughtAt: V = [VANE[0] - 0.12, 2.12, VANE[2] + 0.1], GUST: V = [2.0, 0.2, 0];
const gust = (t: number): V => [1.6 + Math.sin(t * 2.1) * 0.7, 0.25 * Math.sin(t * 3.3), 0];
const HOLD: V = [0.24, 0.17, 0.14];
/** Old summers: everything a little warm and faded, like the photographs. */
const faded = (fb: Fb) => { for (let i = 0; i < fb.p.length; i++) { const c = fb.p[i], g = ((c >> 16) * 0.35 + ((c >> 8) & 255) * 0.5 + (c & 255) * 0.15); fb.p[i] = mix(mix(c, (Math.min(255, g * 1.05 + 26) << 16) | (Math.min(255, g * 0.96 + 14) << 8) | Math.min(255, g * 0.72 + 10), 0.3), 0xf8e0b0, 0.12); } const W = fb.w, H = fb.h; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const d = Math.hypot((x - W / 2) / (W / 2), (y - H / 2) / (H / 2)); if (d > 0.98) fb.blend(x, y, 0xf4ead8, Math.min(0.75, Math.floor((d - 0.98) * 14) / 5)); } };
const RELEASE = 3.3, CATCH = 1.14;
/** The kite on its string between the two of them; at `off` orange opens the hand. */
const fly = (r: R3, t: number, off: number, f: Film) => { const p: V = [0.03 + 0.05 * Math.sin(t * 2.3), 1.76 + 0.03 * Math.sin(t * 3.1), -0.25], q = rising(t - off, p); kite(r, t < off ? p : q, t, 0.12, t < off ? f.actors[1].hands[1] : v.add(q, [0.16, -0.75, 0]), 0.85); };
const rising = (t: number, from: V): V => { const a = Math.max(0, t); return v.add(from, [0.10 * a + 0.05 * a * a, 0.5 * a + 0.42 * a * a, -0.3 * a]); };

export const HALFWAY: Shot[] = [
  { name: "out", why: "from the dark of the clocks into wind and light; for once orange is the one in front", dur: 4.4, from: "fade", cam: { from: [-0.6, 1.45, 7.6], to: [-0.6, 1.35, 0], fov: 32 }, look: air, around: [[-0.5, 1, 0], 5.4], sky: daySky(), set: roof, live: (r, t) => kite(r, caughtAt, t, -0.9, null),
    cast: [{ who: 0, at: [-4.05, 0, -0.85], yaw: 1.57, wind: gust, walks: [{ t0: 1.35, t1: 3.3, from: [-4.05, 0, -0.85], to: [-1.7, 0, 0.1], step: 0.34 }], keys: [{ t: 0 }, { t: 3.75, d: 0.35, yaw: 1.0, hy: 0.2, hp: -0.1, mouth: "smile" }] },
      { who: 1, mem: 0.55, at: [-3.2, 0, -0.85], yaw: 1.57, wind: gust, walks: [{ t0: 0.2, t1: 2.9, from: [-3.2, 0, -0.85], to: [-0.35, 0, 0.2], step: 0.34 }], keys: [{ t: 0 }, { t: 2.2, d: 0.4, hp: -0.18, brow: 0.6 }, { t: 3.4, d: 0.4, hp: -0.26, hy: 0.15 }] }], snd: [[0, "gust", 1]] },
  { name: "kite", why: "something left behind up here, still pulling", dur: 2.0, cam: { from: [1.1, 1.5, 2.2], to: [1.6, 2.02, -0.9], fov: 26 }, look: air, around: [[1.7, 2, -1], 2.5], sky: daySky(176), set: roof, live: (r, t) => { kite(r, caughtAt, t, -0.9, [VANE[0] - 0.75, 0.9, VANE[2] + 0.3], 1.15); }, snd: [[0, "gust", 0.7], [0.4, "flap"], [1.4, "flap"]] },
  { name: "sees", why: "blue hasn't shown them this. Something moves by itself", dur: 2.8, cam: { from: [-0.4, 1.0, 2.9], to: [0.7, 1.04, 0.3], fov: 20 }, look: air, around: [[0.7, 1, 0.2], 2], sky: daySky(150), set: roof,
    cast: [{ who: 1, mem: 0.55, at: [0.7, 0, 0.3], yaw: 0.02, wind: gust, keys: [{ t: 0, hp: -0.12, hy: 0.12, ly: 0.5 }, { t: 1.0, d: 0.3, brow: 1, mouth: "o", hp: -0.16 }, { t: 2.0, d: 0.4, mouth: "smile", brow: 0.5, hr: -0.08 }], blinks: [0.55, 1.75] }], snd: [[0, "gust", 0.6]] },
  { name: "unhook", why: "nobody shows them how: orange jumps for the string, and it comes free into their hand", dur: 2.9, cam: { from: [0.75, 1.15, 4.6], to: [1.1, 1.3, -0.6], fov: 32 }, look: air, around: [[1, 1, -0.3], 4], sky: daySky(140), set: roof,
    live: (r, t, f) => { const h = f.actors[1].hands[1], k = ease((t - CATCH) / 0.8), p = v.add(v.lerp(caughtAt, [0.75, 2.12, -0.35], k), [0, 0.12 * Math.sin(k * Math.PI), 0]); kite(r, p, t, -0.9 + 0.9 * k, t < CATCH ? [1.24, 1.32 + 0.02 * Math.sin(t * 6), -0.42] : h, 1 - 0.1 * k); },
    cast: [{ who: 0, at: [0.0, 0, -0.35], yaw: 0.8, wind: gust, keys: [{ t: 0, hy: 0.2, hp: -0.1, brow: 0.3 }, { t: CATCH + 0.25, d: 0.3, brow: 1, mouth: "o" }], blinks: [0.8, 2.3] },
      { who: 1, mem: 0.58, at: [1.52, 0, -0.45], yaw: -0.1, wind: gust, keys: [{ t: 0, hp: -0.25, hy: -0.15, mouth: "flat" }, { t: 0.75, d: 0.4, R: [0.16, 0.34, 0.08] }, { t: CATCH + 0.5, d: 0.35, R: [0.25, 0.22, 0.12], mouth: "smile", brow: 0.6, hy: -0.2, hp: -0.3 }], hops: [{ t: 0.98, h: 0.16 }], blinks: [0.35, 2.4] }], snd: [[0, "gust", 0.6], [CATCH, "flap"]] },
  { name: "then", why: "the memory itself, in the colours of the photographs: orange lets go first and laughs", dur: 3.4, cam: TWO.cam, look: { ...air, keyC: 0xffe8b8 }, around: [[0, 1, 0], 4.6], sky: daySky(104), set: r => { r.quad([-7, 0, 5], [7, 0, 5], [7, 0, -1.6], [-7, 0, -1.6], { c: 0x9ab078, group: 70, line: false, tex: p => Math.sin(p[0] * 19) * Math.sin(p[2] * 23) > 0.66 ? 0xb4c48a : 0x98ae76 }); },
    live: (r, t, f) => fly(r, t, 1.4, f),
    cast: [{ who: 0, at: TWO.blue, yaw: 0.6, wind: GUST, keys: [{ t: 0, hy: 0.2, hp: -0.15, mouth: "smile" }, { t: 1.9, d: 0.3, brow: 1, mouth: "o", hp: -0.25 }], blinks: [1.0] },
      { who: 1, mem: 1, at: TWO.orange, yaw: 0.35, wind: GUST, keys: [{ t: 0, R: HOLD, hp: -0.12, hy: 0.2, mouth: "smile" }, { t: 0.95, d: 0.3, hy: -0.6, hp: 0, mouth: "grin" }, { t: 1.42, d: 0.2, R: [0.26, 0.24, 0.12], e: "back" }, { t: 2.0, d: 0.3, hy: 0, hp: -0.25, L: [0.26, 0.2, 0.1] }], blinks: [0.5] }],
    over: fb => faded(fb), snd: [[2.0, "laugh"]] },
  { name: "lets go", why: "the same moment again, from below because the sky matters, and now for real. Orange goes first; blue is the one who copies", dur: 8.2, cam: { from: [0, 0.5, 5.3], to: [0, 1.3, 0], fov: 31 }, look: air, around: [[0, 1, 0], 4.6], sky: daySky(104), set: roof,
    live: (r, t, f) => fly(r, t, RELEASE, f),
    cast: [{ who: 0, at: TWO.blue, yaw: 0.75, wind: gust, keys: [{ t: 0, hy: 0.2, brow: 0.3 }, { t: 3.75, d: 0.3, brow: 1, mouth: "o", hp: -0.25, ly: 0.5 }, { t: 5.35, d: 0.35, hp: 0, ly: 0, hy: 0.35 }, { t: 6.1, d: 0.3, mouth: "grin", brow: 0.6 }, { t: 6.5, d: 0.25, open: 0.1, L: [0.16, 0.0, 0.2], R: [0.16, 0.0, 0.2] }], hops: [{ t: 6.95, h: 0.16 }], blinks: [1.3, 2.9, 5.1] },
      { who: 1, mem: 0.6, at: TWO.orange, yaw: 0.35, wind: gust, keys: [{ t: 0, R: HOLD, hp: -0.15, hy: 0.2 }, { t: 1.5, d: 0.4, hp: 0.05, ly: -0.4, mouth: "flat" }, { t: 2.5, d: 0.35, hy: -0.85, hp: 0, ly: 0, mouth: "smile" }, { t: RELEASE + 0.08, d: 0.2, R: [0.26, 0.24, 0.12], e: "back" }, { t: 4.0, d: 0.3, hy: 0.3, hp: -0.25, mouth: "o", brow: 1 }, { t: 4.8, d: 0.25, mouth: "grin", open: 0.1, hp: 0, L: [0.16, 0.0, 0.2], R: [0.16, 0.0, 0.2] }], hops: [{ t: 5.1, h: 0.16 }, { t: 5.85, h: 0.1 }], blinks: [0.8, 2.15] }],
    snd: [[0, "gust", 0.6], [4.8, "laugh"], [6.5, "laugh2"]] },
  { name: "gone", why: "it flies where they are going: up", dur: 4.6, cam: { from: [0, 1.25, 5.6], to: [0, 1.7, -1], fov: 36 }, look: air, around: [[0, 1, -0.5], 3.4], sky: daySky(178), set: roof, live: (r, t) => kite(r, [0.35 + 0.16 * t + 0.1 * Math.sin(t * 1.7), 2.15 + 0.34 * t, -1 - t * 0.5], t, -0.2, [0.1 + 0.16 * t, 1.55 + 0.34 * t, -1 - t * 0.5], 0.9),
    cast: [{ who: 0, at: [-0.42, 0, -0.9], yaw: 3.14, wind: gust, keys: [{ t: 0, hp: -0.3 }, { t: 2.6, d: 0.45, hy: -0.7, hp: 0 }], blinks: [] }, { who: 1, mem: 0.6, at: [0.42, 0, -0.9], yaw: 3.14, wind: gust, keys: [{ t: 0, hp: -0.3 }], blinks: [] }], snd: [[0, "gust", 0.8]] },
];
