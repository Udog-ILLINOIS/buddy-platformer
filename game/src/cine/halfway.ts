// The middle: out of the clocks and into the open air. A kite is caught on the weathervane. For the first time
// orange knows something blue didn't show them, and now it is blue who follows.
import { mix, bayer, type Fb } from "../gfx.ts";
import { REST } from "./actor.ts";
import { sky, ease, type Film, type Shot } from "./film.ts";
import { v, move, mul, turn, type V, type Look3, type R3, type Mat } from "./r3.ts";
import { TWO } from "./intro.ts";
import { hills, tower } from "./sets.ts";

const DAY = [0x4a7fa6, 0x6a9ab4, 0x92b6ba, 0xc4cab4, 0xf0d0a8];
const air: Look3 = { key: [0.55, 0.75, 0.6], keyC: 0xfff4dc, keyK: 0.86, amb: 0.36, shade: 0x33304e, lights: [] };
const puff = (fb: Fb, x: number, y: number, k: number, c: number) => { for (const [dx, dy, r] of [[-20, 0, 8], [-9, -5, 11], [4, -7, 13], [17, -2, 10], [27, 1, 6]]) for (let j = Math.floor(-r * k); j <= 2; j++) { const w = Math.sqrt(Math.max(0, (r * k) ** 2 - j * j)); fb.rect(Math.round(x + dx * k - w), Math.round(y + dy * k + j), Math.round(w * 2), 1, j > -1 ? mix(c, 0x7a9ab8, 0.35) : c); } };
/** Rooftops of the town far below, painted. */
const town = (fb: Fb, y: number, dx = 0) => { hills(fb, y - 6, 0x8fb0b4, 6, 3); for (let i = 0; i < 19; i++) { const h = (q: number) => { const s = Math.sin(i * 37.7 + q * 11.3) * 9731.7; return s - Math.floor(s); }, x = i * 23 - 12 + dx, t = 14 + h(1) * 24, c = i % 3 === 0 ? 0x7c9aa8 : i % 3 === 1 ? 0x8aa6ac : 0x9ab0ac; fb.rect(x, y + 34 - t, 21, 90, c); for (let q = 0; q < 10; q++) fb.rect(x + q, y + 34 - t - q, 21 - q * 2, 1, 0xa87868); if (h(2) < 0.6) fb.rect(x + 8, y + 40 - t, 3, 4, 0x5c7488); } };
const daySky = (y = 120) => (fb: Fb, t: number) => { sky(fb, DAY, { horizon: 190 }); puff(fb, (60 - t * 5 + 460) % 460 - 30, 52, 1, 0xf4f4f0); puff(fb, (250 - t * 3.4) % 460 - 30, 74, 0.75, 0xe8ecea); puff(fb, (370 - t * 4.2) % 460 - 30, 40, 0.6, 0xf0f2ee); town(fb, y); };
const stone: Mat = { c: 0x7a6e88, group: 70, line: false, dither: 0.08, tex: p => { const r = Math.floor(p[2] / 0.62), o = r % 2 ? 0.45 : 0; const s = (q: number, w: number) => Math.abs(q - Math.round(q)) < w; return s(p[2] / 0.62, 0.03) || s((p[0] + o) / 0.9, 0.02) ? 0x584e6c : (r * 7 + Math.floor((p[0] + o) / 0.9) * 3) % 5 === 0 ? 0x847894 : 0x786c88; } };
const wall: Mat = { c: 0x6a5e7c, group: 71, tex: (p, n) => n[1] > 0.7 ? 0xa89cb0 : Math.abs(p[1] / 0.22 - Math.round(p[1] / 0.22)) < 0.07 ? 0x4e4464 : 0x6a5e7c };
export const VANE: V = [1.75, 0, -0.95];
function roof(r: R3, vane = true) {
  r.quad([-7, 0, 5], [7, 0, 5], [7, 0, -1.6], [-7, 0, -1.6], stone);
  for (let x = -6.3; x < 7; x += 1.05) r.box(move([x, 0.24, -1.72]), [0.38, 0.46, 0.16], wall); r.box(move([0, 0.1, -1.72]), [7, 0.24, 0.13], wall);
  // the little house over the stairs
  r.box(move([-3.6, 1.05, -0.9]), [0.95, 1.05, 0.75], wall); r.box(move([-3.6, 2.16, -0.9]), [1.08, 0.08, 0.88], { c: 0xa8604c, group: 72 }); r.box(move([-2.64, 0.82, -0.8]), [0.02, 0.82, 0.42], { c: 0x1c1626, group: 73 }); r.box(move([-2.63, 1.7, -0.8]), [0.04, 0.06, 0.5], { c: 0xa88858, group: 73, part: 2 });
  if (!vane) return;   // close up it was a bare pole that cut the picture in two
  const iron: Mat = { c: 0x4a4458, group: 74 }, [x, , z] = VANE; r.limb([x, 0, z], [x, 2.25, z], 0.045, 0.03, iron, 7);
  const gold: Mat = { c: 0xe0b058, group: 74, part: 3 }; r.limb([x - 0.34, 2.02, z + 0.02], [x + 0.36, 1.90, z - 0.02], 0.02, 0.02, iron, 6); r.limb([x + 0.36, 1.90, z], [x + 0.56, 1.866, z], 0.085, 0.004, gold, 6); r.quad([x - 0.52, 2.2, z], [x - 0.52, 1.93, z], [x - 0.26, 1.90, z], [x - 0.34, 2.14, z], { c: 0x8c9cb0, group: 74, part: 4 }); r.ball(move([x, 2.3, z]), [0.07, 0.07, 0.07], { c: 0xe0b058, group: 74, part: 2 }, 9); r.box(move([x, 0.08, z]), [0.18, 0.09, 0.18], wall);
}
/** The kite: a diamond with a tail, tugging at its string. */
export function kite(r: R3, p: V, t: number, tilt: number, hold: V | null, k = 1, droop = 0, wind = -1) {   // wind: which way the tail streams
  const sw = Math.sin(t * 5.2) * 0.16 + Math.sin(t * 8.7) * 0.07, m = mul(move(p), turn(0.35 + sw * 0.6, -0.25, tilt + sw)), a = (x: number, y: number): V => v.add(p, v.sub(mul(m, move([x * k, y * k, 0])).o, p));
  const red: Mat = { c: 0xe0605a, group: 60, sh: 0xa83c4c, hi: 0xf48a78 }, gold: Mat = { c: 0xf0b050, group: 60, sh: 0xc87c38, hi: 0xffd488, part: 2 }, n = 0.02 * k; void n;
  r.quad(a(0, 0.36), a(0.26, 0.05), a(0, 0.05), a(0, 0.05), red, false); r.quad(a(0, 0.36), a(-0.26, 0.05), a(0, 0.05), a(0, 0.05), gold, false); r.quad(a(0, -0.42), a(-0.26, 0.05), a(0, 0.05), a(0, 0.05), red, false); r.quad(a(0, -0.42), a(0.26, 0.05), a(0, 0.05), a(0, 0.05), gold, false);
  let q = a(0, -0.42); for (let i = 1; i < 6; i++) { const e = v.add(q, [wind * (0.10 - droop * 0.07) * k + Math.sin(t * 6 - i * 0.9) * 0.05 * k, -(0.075 + droop * 0.04) * k + Math.cos(t * 6 - i * 0.9) * 0.03 * k, 0]); r.limb(q, e, 0.010 * k, 0.010 * k, red, 4, false); if (i % 2) r.ball(move(e), [0.05 * k, 0.028 * k, 0.02 * k], gold, 6, false); q = e; }
  if (hold) { const s = a(0, 0.02), N = 9; let c = s; for (let i = 1; i <= N; i++) { const u = i / N, e = v.add(v.lerp(s, hold, u), [0, -Math.sin(u * Math.PI) * 0.12, 0]); r.limb(c, e, 0.011, 0.011, { c: 0xfff4e0, glow: true, group: 61, line: false }, 3, false); c = e; } }
}
const caughtAt: V = [VANE[0] - 0.12, 2.12, VANE[2] + 0.1], GUST: V = [2.0, 0.2, 0];
const gust = (t: number): V => [-1.6 + Math.sin(t * 2.1) * 0.7, 0.25 * Math.sin(t * 3.3), 0];
const HOLD: V = [0.24, 0.17, 0.14];
/** Old summers: everything a little warm and faded, like the photographs. */
const faded = (fb: Fb) => { for (let i = 0; i < fb.p.length; i++) { const c = fb.p[i], g = ((c >> 16) * 0.35 + ((c >> 8) & 255) * 0.5 + (c & 255) * 0.15); fb.p[i] = mix(mix(c, (Math.min(255, g * 1.05 + 26) << 16) | (Math.min(255, g * 0.96 + 14) << 8) | Math.min(255, g * 0.72 + 10), 0.3), 0xf8e0b0, 0.12); } const W = fb.w, H = fb.h; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const d = Math.hypot((x - W / 2) / (W / 2), (y - H / 2) / (H / 2)); if (d > 1.02 && bayer(x, y) < (d - 1.02) * 2.6) fb.blend(x, y, 0xf4ead8, 0.55); } };
const RELEASE = 3.3, CATCH = 1.62;
/** The kite on its string between the two of them; at `off` orange opens the hand. */
const fly = (r: R3, t: number, off: number, f: Film) => { const p: V = [-0.06 + 0.05 * Math.sin(t * 2.3), 1.80 + 0.03 * Math.sin(t * 3.1), -0.25], q = rising(t - off, p); kite(r, t < off ? p : q, t, 0.12, t < off ? f.actors[1].hands[1] : v.add(q, [0.16, -0.75, 0]), 0.85, 1); };
const rising = (t: number, from: V): V => { const a = Math.max(0, t); return v.add(from, [-0.14 * a - 0.05 * a * a, 0.24 * a + 0.09 * a * a, -0.3 * a]); };

export const HALFWAY: Shot[] = [
  { name: "out", why: "from the dark of the clocks into wind and light; for once orange is the one in front", dur: 3.9, from: "fade", cam: { from: [-0.6, 1.45, 7.6], to: [-0.6, 1.35, 0], fov: 32 }, look: air, around: [[-0.5, 1, 0], 5.4], sky: daySky(), set: roof, live: (r, t) => kite(r, caughtAt, t, -0.9, null),
    cast: [{ who: 0, at: [-4.05, 0, -0.85], yaw: 1.57, wind: gust, walks: [{ t0: 1.35, t1: 3.3, from: [-4.05, 0, -0.85], to: [-1.7, 0, -0.5], step: 0.34 }], keys: [{ t: 0 }, { t: 3.75, d: 0.35, yaw: 1.0, hy: 0.2, hp: -0.1, mouth: "smile" }] },
      { who: 1, mem: 0.55, at: [-2.3, 0, -0.6], yaw: 1.57, wind: gust, walks: [{ t0: 0.55, t1: 2.5, from: [-2.3, 0, -0.6], to: [-0.35, 0, 0.2], step: 0.34 }], keys: [{ t: 0 }, { t: 2.2, d: 0.4, hp: -0.18, brow: 0.6 }, { t: 3.4, d: 0.4, hp: -0.26, hy: 0.15 }] }], snd: [[0, "gust", 1]] },
  { name: "sees", why: "blue hasn't shown them this. Something moves by itself", dur: 1.7, cam: { from: [0.35, 0.78, 3.0], to: [0.78, 1.08, 0.3], fov: 20 }, look: air, around: [[0.7, 1, 0.2], 2], sky: daySky(150), set: r => roof(r, false),
    cast: [{ who: 1, mem: 0.55, at: [0.7, 0, 0.3], yaw: 0.02, wind: gust, keys: [{ t: 0, hp: -0.12, hy: 0.2, ly: 0.3, mouth: "flat" }, { t: 0.45, d: 0.4, brow: 1, mouth: "o", hp: -0.34, hy: 0.42, ly: 1, lx: 0.7 }, { t: 1.2, d: 0.3, mouth: "smile", hp: -0.38 }], blinks: [0.3] }], snd: [[0, "gust", 0.6]] },
  { name: "unhook", why: "nobody shows them how: orange crouches, jumps at the pole, pulls, and the kite comes free", dur: 3.4, cam: { from: [0.75, 1.2, 5.0], to: [1.0, 1.35, -0.6], fov: 33 }, look: air, around: [[1, 1, -0.3], 4], sky: daySky(120), set: roof,
    live: (r, t, f) => { const h = f.actors[1].hands[0], k = ease((t - CATCH - 0.1) / 0.7), tug = t > CATCH ? Math.sin(Math.min(1, (t - CATCH) / 0.14) * 3.14) * 0.1 : 0, p = v.add(v.lerp(caughtAt, [1.15, 2.2, -0.5], k), [0, 0.14 * Math.sin(k * Math.PI) - tug, 0]); kite(r, p, t, -0.9 + 0.8 * k, t < CATCH ? [1.30 + 0.02 * Math.sin(t * 5), 1.50, -0.60] : h, 1 - 0.1 * k); },
    cast: [{ who: 0, at: [-0.28, 0, -0.35], yaw: 0.9, wind: gust, keys: [{ t: 0, hy: 0.2, hp: -0.1, brow: 0.3 }, { t: 1.3, d: 0.3, hp: 0.02 }, { t: CATCH, d: 0.25, hp: -0.3, brow: 1, mouth: "o" }, { t: 2.6, d: 0.3, mouth: "smile" }], blinks: [0.8, 2.9] },
      { who: 1, mem: 0.58, at: [0.82, 0, -0.5], yaw: 1.15, wind: gust, keys: [{ t: 0, hp: -0.38, hy: 0.1 }, { t: 1.2, d: 0.4, hp: -0.25, L: [0.02, -0.28, -0.12], R: [0.05, -0.28, -0.12] }, { t: CATCH - 0.1, d: 0.2, e: "out", L: [-0.02, 0.44, 0.58], R: [0.12, -0.2, -0.18], st: 0.95, hp: -0.5, grip: 0 }, { t: CATCH + 0.06, d: 0.05, grip: 1 }, { t: CATCH + 0.4, d: 0.28, L: [0.05, 0.05, 0.42], R: REST.R, st: 0.15, hp: -0.42, mouth: "smile", brow: 0.7 }, { t: 2.9, d: 0.45, yaw: 0.75, L: [0.10, 0.06, 0.40], mouth: "grin" }], hops: [{ t: CATCH - 0.17, h: 0.18 }], blinks: [0.35, 2.4] }], snd: [[0, "gust", 0.6], [CATCH, "flap"]] },
  { name: "then", why: "the memory itself, in the colours of the photographs: smaller, on a hill, running; orange opens their hand on purpose and blue can't believe it", dur: 4.2, cam: { from: [0.2, 0.9, 7.2], to: [0.2, 1.5, 0], fov: 32 }, look: { ...air, keyC: 0xffe8b8 }, around: [[0, 1, 0], 5], sky: fb => { sky(fb, DAY, { horizon: 190 }); puff(fb, 70, 60, 1.1, 0xf4f4f0); puff(fb, 300, 44, 0.8, 0xe8ecea); hills(fb, 158, 0x9ab8a0, 9, 2); tower(fb, 318, 156, 0.6, 0xa89a94, 0); }, set: r => { r.quad([-7, 0, 5], [7, 0, 5], [7, 0, -2.6], [-7, 0, -2.6], { c: 0x9ab078, group: 70, line: false, tex: p => Math.sin(p[0] * 19) * Math.sin(p[2] * 23) > 0.66 ? 0xb4c48a : 0x98ae76 }); },
    live: (r, t, f) => { const h = f.actors[1].hands[1], a = v.add(h, [0.55 + 0.05 * Math.sin(t * 7), 1.0 + 0.05 * Math.sin(t * 5), -0.2]), p = t < 2.35 ? a : v.add(rising(t - 2.35, a), [0.7 * (t - 2.35) + 0.1 * (t - 2.35) ** 2, 0, 0]); kite(r, p, t, -0.35, t < 2.35 ? h : v.add(p, [-0.35 + 0.1 * Math.sin(t * 6), -0.7, 0]), 0.85, 0, 1); },
    cast: [{ who: 0, small: true, at: [-2.5, 0, 0.3], yaw: 1.57, wind: GUST, walks: [{ t0: 0, t1: 2.15, from: [-2.5, 0, 0.3], to: [-0.75, 0, 0.3], step: 0.34 }], keys: [{ t: 0, mouth: "grin", lean: 0.16, L: [0.14, -0.1, 0.16], R: [0.14, -0.1, 0.16] }, { t: 2.35, d: 0.3, lean: 0, L: REST.L, R: REST.R }, { t: 2.9, d: 0.3, brow: 1, mouth: "o", hp: -0.35, yaw: 1.0 }], blinks: [1.0] },
      { who: 1, small: true, mem: 1, at: [-1.5, 0, 0.1], yaw: 1.57, wind: GUST, walks: [{ t0: 0, t1: 1.7, from: [-1.5, 0, 0.1], to: [0.55, 0, 0.1], step: 0.34 }], keys: [{ t: 0, lean: 0.14, R: [0.12, 0.13, 0.33], grip: 1, mouth: "grin" }, { t: 2.05, d: 0.3, yaw: 0.6, lean: 0, hp: -0.2 }, { t: 2.35, d: 0.12, grip: 0, R: [0.24, 0.28, 0.1] }, { t: 2.9, d: 0.35, R: [0.24, 0.27, 0.05], L: [0.24, 0.27, 0.05], hp: -0.35 }], blinks: [0.5, 3.8] }],
    over: fb => faded(fb), snd: [[2.9, "laugh"]] },
  { name: "lets go", why: "the same moment again, from below because the sky matters, and now for real. Orange goes first; blue is the one who copies", dur: 8.2, cam: { from: [0, 0.5, 5.3], to: [0, 1.3, 0], fov: 31 }, look: air, around: [[0, 1, 0], 4.6], sky: daySky(104), set: roof,
    live: (r, t, f) => fly(r, t, RELEASE, f),
    cast: [{ who: 0, at: TWO.blue, yaw: 0.75, wind: gust, keys: [{ t: 0, hy: 0.2, brow: 0.3 }, { t: 3.75, d: 0.3, brow: 1, mouth: "o", hp: -0.45, ly: 1 }, { t: 5.35, d: 0.35, hp: -0.4, ly: 0.8, hy: 0.1 }, { t: 6.1, d: 0.3, mouth: "grin", brow: 0.6 }, { t: 6.5, d: 0.25, hp: -0.3, ly: 0.7, R: [0.25, 0.28, 0.06] }], hops: [{ t: 6.95, h: 0.16 }], blinks: [1.3, 2.9, 5.1] },
      { who: 1, mem: 0.6, at: TWO.orange, yaw: 0.35, wind: gust, keys: [{ t: 0, R: HOLD, grip: 1, hp: -0.15, hy: 0.2 }, { t: 1.5, d: 0.4, hp: 0.05, ly: -0.4, mouth: "flat" }, { t: 2.4, d: 0.4, yaw: 0.05, hy: -0.75, hp: -0.42, ly: 0.9 }, { t: RELEASE - 0.12, d: 0.14, grip: 0, R: [0.24, 0.26, 0.12] }, { t: 3.7, d: 0.6, hy: -0.6, hp: -0.55, brow: 0.9, mouth: "o" }, { t: 4.35, d: 0.4, mouth: "smile" }, { t: 4.9, d: 0.25, mouth: "grin", hp: -0.45, L: [0.25, 0.29, 0.06], R: [0.25, 0.29, 0.06] }, { t: 6.9, d: 0.4, hp: -0.05, ly: 0, hy: -0.6 }, { t: 7.0, d: 0.5, L: REST.L, R: REST.R }], blinks: [0.8, 2.15] }],
    snd: [[0, "gust", 0.6], [4.8, "laugh"], [6.5, "laugh2"]] },
  { name: "gone", why: "it flies where they are going: up", dur: 3.8, cam: { from: [0, 1.25, 5.6], to: [0, 1.7, -1], fov: 36 }, look: air, around: [[0, 1, -0.5], 3.4], sky: daySky(122), set: roof, live: (r, t) => { const p: V = [-0.15 - 0.42 * t + 0.1 * Math.sin(t * 1.7), 3.55 + 0.75 * t, -3.2 - t * 2.1]; kite(r, p, t, 0.2, v.add(p, [0.1, -0.65, 0]), 0.9); },
    cast: [{ who: 0, at: [-0.42, 0, -0.9], yaw: 3.14, wind: gust, keys: [{ t: 0, hp: -0.3 }, { t: 1.6, d: 0.5, hy: -0.7, hp: 0 }], blinks: [] }, { who: 1, mem: 0.6, at: [0.42, 0, -0.9], yaw: 3.14, wind: gust, keys: [{ t: 0, hp: -0.3 }, { t: 2.3, d: 0.6, roll: 0.06, hr: 0.16 }], blinks: [] }], snd: [[0, "gust", 0.8]] },
];
