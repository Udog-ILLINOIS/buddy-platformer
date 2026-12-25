// Before the last floor: what the climb was for. Orange lights the lamp and looks down an empty road, night after night;
// a stair gives way, and far off blue sees the light go out. The ending answers every shot here with the same picture.
import { type Fb, hash } from "../gfx.ts";
import { K, sky, type Shot } from "./film.ts";
import { v, move, mul, turn, type V, type Look3, type Mat } from "./r3.ts";
import { top, beacon, pole, lampLook, overlook, valley, dawnSky, breeze, LAMP } from "./ending.ts";
import { stoneRoad, onBack } from "./intro.ts";
import { hills, lantern, planks, tower, bag } from "./sets.ts";

const LIT = 1.6, UP = { cam: { from: [0.75, 1.35, 5.4] as V, to: [0.75, 1.18, -1] as V, fov: 32 }, around: [[0.8, 1, 0], 3.6] as [V, number] };
const alone = (day: number) => (fb: Fb, t: number) => { dawnSky(day, 150)(fb, t); valley(fb, 128, day, 0, 170); };
/** Snow: slow, and never in step. */
const snow = (fb: Fb, t: number, n: number) => { for (let i = 0; i < n; i++) { const near = i % 4 === 0, x = (hash(i, 1) * 420 + Math.sin(t * 0.9 + i) * 7 - t * (near ? 26 : 15) + 4200) % 420 - 18, y = (hash(i, 2) * 216 + t * (near ? 46 : 28)) % 216; fb.rect(Math.round(x), Math.round(y), near ? 2 : 1, near ? 2 : 1, 0xe8ecff, near ? 0.9 : 0.6); } };
const white: Mat = { c: 0xc8cce8, group: 77, line: false, dither: 0.2 };
const cellar: Look3 = { key: [-0.4, 0.8, 0.6], keyC: 0x8c98d8, keyK: 0.22, amb: 0.2, shade: 0x0c0a1c, lights: [] };
const RISE = 0.2, RUN = 0.36, CRACK = 1.75, step = (i: number): V => [i * RUN, i * RISE, 0];
const bricks: Mat = { c: 0x4a4468, group: 71, line: false, dither: 0.15, tex: p => { const j = Math.floor(p[1] / 0.26), o = j % 2 ? 0.3 : 0, s = (q: number, w: number) => Math.abs(q - Math.round(q)) < w; return s(p[1] / 0.26, 0.05) || s((p[0] + o) / 0.6, 0.025) ? 0x2c2844 : hash(j, Math.floor((p[0] + o) / 0.6)) > 0.6 ? 0x524c72 : 0x484266; } };
const wood = planks(0x8a5e42, "x", 0.5);
const field: Look3 = { key: [0.5, 0.8, 0.35], keyC: 0xb8c4ff, keyK: 0.6, amb: 0.3, shade: 0x0c0e24, lights: [] };
const FAR = [0x0e1026, 0x151836, 0x1e2348, 0x2a2f5a, 0x3b3c6a], OUT = 1.5;

export const NIGHT: Shot[] = [
  { name: "lamp", why: "who lit the lamp, and that they did it alone", dur: 4.4, from: "fade", ...UP, look: t => lampLook(0, K(t, [LIT, 0], [LIT + 0.5, 1])), sky: alone(0), set: r => top(r),
    live: (r, t, f) => { if (t > LIT) beacon(r, t, 1, K(t, [LIT, 0.35], [LIT + 0.4, 1, "back"])); pole(r, f.actors[0].hands[0], K(t, [0.3, 0], [1.2, 1], [2.3, 1], [3.1, 0]), t < 2.4, t); },
    cast: [{ who: 1, mem: 1, at: [1.18, 0, -0.45], yaw: 1.35, wind: breeze, keys: [{ t: 0, grip: 1, L: [0.02, -0.02, 0.36], hp: -0.1 }, { t: 1.2, d: 0.8, L: [0.02, 0.12, 0.38], hp: -0.35 }, { t: LIT + 0.5, d: 0.3, mouth: "smile" }, { t: 3.1, d: 0.7, L: [0.02, -0.02, 0.36], hp: -0.1 }, { t: 3.7, d: 0.5, yaw: 2.2, hy: 0.2, hp: 0 }], blinks: [0.8, 3.0] }], snd: [[0, "breeze", 0.8], [LIT, "match", 0.8]] },
  { name: "road", why: "who it was for: the road is empty, they wave at it all the same, and there is room beside them", dur: 4.8, cam: { from: [-0.76, 11.95, 34], to: [1.9, 0.6, -0.4], fov: 27 },
    look: { key: [0.1, 1, 0.3], keyC: 0xb8b8ff, keyK: 0.34, amb: 0.42, shade: 0x141230, lights: [{ p: [4.75, 1.2, 0.7], r: 2.6, k: 0.9, c: 0xffd890 }] }, around: [[1, 1, 0], 6], sky: (fb, t) => { dawnSky(0, 110)(fb, t); hills(fb, 74, 0x33295a, 7, 1); hills(fb, 88, 0x272048, 5, 3.1); }, set: overlook,
    cast: [{ who: 1, mem: 1, at: [0.27, 8.95, 29.85], yaw: 3.2, wind: breeze, keys: [{ t: 0, hp: 0.1 }, { t: 1.35, d: 0.35, R: [0.3, 0.30, 0.06], hp: 0 }, { t: 1.65, d: 0.24, R: [0.36, 0.22, 0.06] }, { t: 1.95, d: 0.24, R: [0.27, 0.31, 0.06] }, { t: 2.25, d: 0.24, R: [0.36, 0.22, 0.06] }, { t: 3.3, d: 0.6, R: [0.07, -0.33, 0.05], hp: 0.2 }, { t: 4.1, d: 0.5, hy: 0.55, hr: 0.08 }], blinks: [] }], snd: [[0, "breeze", 0.6]] },
  { name: "again", why: "the first picture in the snow: not one night but every night", dur: 3.2, ...UP, look: t => ({ ...lampLook(0, K(t, [1.1, 0], [1.5, 1])), amb: 0.42 }), sky: alone(0), set: r => { top(r); r.box(move([0, 0.02, -1.25]), [6, 0.03, 0.12], white); r.quad([-6, 0.012, -0.75], [6, 0.012, -0.75], [6, 0.012, -1.2], [-6, 0.012, -1.2], white); r.ball(move([LAMP[0], 0.25, LAMP[2]]), [0.27, 0.06, 0.27], white, 10); r.ball(move([LAMP[0], 2.42, LAMP[2]]), [0.17, 0.08, 0.17], white, 10); },
    live: (r, t, f) => { if (t > 1.1) beacon(r, t, 1, K(t, [1.1, 0.35], [1.5, 1, "back"])); pole(r, f.actors[0].hands[0], K(t, [0, 0.4], [0.7, 1], [2.0, 1], [2.8, 0]), t < 2.1, t); }, over: (fb, t) => snow(fb, t + 9, 110),
    cast: [{ who: 1, mem: 1, at: [1.18, 0, -0.45], yaw: 1.35, wind: [1.3, 0, 0], keys: [{ t: 0, grip: 1, L: [0.02, 0.06, 0.37], R: [-0.02, -0.12, 0.2], hp: -0.2, lean: 0.06, sq: 0.05 }, { t: 0.7, d: 0.6, L: [0.02, 0.12, 0.38], hp: -0.35 }, { t: 2.8, d: 0.7, L: [0.02, -0.02, 0.36], hp: 0.1 }], blinks: [0.4, 2.2] }], snd: [[0, "breeze", 1], [1.1, "match", 0.7]] },
  { name: "stair", why: "one stair, old wood, and the picture ends before anybody falls", dur: 2.2, cam: { from: [0.32, 0.5, 3.1], to: [0.34, 0.27, 0], fov: 21 }, look: cellar, around: [[0.3, 0.4, 0], 2], sky: fb => sky(fb, [0x0c0a1c]),
    set: r => { r.quad([-4, -3, -0.55], [4, -3, -0.55], [4, 4, -0.55], [-4, 4, -0.55], bricks); for (let i = -4; i < 6; i++) { if (i === 1) continue; const p = step(i); r.box(move([p[0], p[1] - 0.035, 0]), [RUN / 2 + 0.03, 0.035, 0.5], wood); } r.limb([-2, -2 * RISE / RUN - 0.13, -0.42], [3, 3 * RISE / RUN - 0.13, -0.42], 0.05, 0.05, { c: 0x5a3c30, group: 92 }, 6); },
    live: (r, t, f) => { const h = f.actors[0].hands[0], a = Math.max(0, t - CRACK), p = step(1), g = 2.6 * a * a, w = RUN / 4 + 0.015; lantern(r, h, t * (1 + a)); r.look.lights[0] = { p: v.add(h, [0.05, -0.12, 0.3]), r: 2.6, k: 1.25 * (t > CRACK + 0.2 ? 0.7 + 0.3 * Math.sin(t * 60) : 1), c: 0xffc478 };
      for (const s of [-1, 1]) r.box(mul(move([p[0] + s * w, p[1] - 0.035 - g, 0]), turn(0, 0, -s * Math.min(1.1, a * 2.6))), [w, 0.035, 0.5], wood); if (a > 0) for (let i = 0; i < 7; i++) r.box(move([p[0] + (hash(i, 1) - 0.5) * (0.2 + a), p[1] + hash(i, 2) * 1.1 * a - 4 * a * a, 0.3 * hash(i, 3)]), [0.02, 0.012, 0.012], wood, false); },
    cast: [{ who: 1, mem: 1, still: true, at: [0, 0, 0.1], yaw: 1.57, keys: [{ t: 0, grip: 1, L: [0.08, -0.1, 0.24] }, { t: 0.95, d: 0.45, p: [0.07, 0, 0.1], fL: [0.11, 0, -0.07], fR: [0.11, RISE + 0.09, 0.2] }, { t: 1.25, d: 0.25, p: [0.13, 0, 0.1], fL: [0.11, 0, -0.13], fR: [0.11, RISE, RUN - 0.13], lean: 0.08 }, { t: CRACK + 0.35, d: 0.35, e: "in", fR: [0.11, 0.07, RUN - 0.15], lean: 0.18 }], blinks: [] }], snd: [[1.25, "wood", 0.8], [CRACK - 0.12, "crack", 1], [CRACK + 0.15, "crumble", 0.8]] },
  { name: "dark", why: "somebody was looking after all: the light on the stairs goes out, and blue starts for home", dur: 6.6, cam: { from: [0.4, 1.35, 7.2], to: [0.4, 1.5, 0], fov: 32 }, look: field, around: [[0, 1, 0], 5],
    sky: (fb, t) => { sky(fb, FAR, { stars: 46, t, horizon: 170 }); tower(fb, 292, 150, 0.7, 0x0b0d20, 0, 0, 0x3a4478); const k = t < OUT - 0.5 ? 1 : t < OUT ? (Math.floor(t * 12) % 2 ? 1 : 0.4) : 0, y = 150 - 112 + Math.round(0.46 * 112); if (k) { fb.disc(292, y + 2, 13, 0xffd27a, 0.14 * k); fb.disc(292, y + 2, 7, 0xffd27a, 0.28 * k); fb.rect(290, y - 1, 4, 6, 0xffe9a0, k); } hills(fb, 150, 0x141832, 8, 1.7, 0x20264a); },
    set: r => r.quad([-9, 0, 5], [9, 0, 5], [9, 0, -4], [-9, 0, -4], stoneRoad), live: (r, t, f) => { bag(r, onBack(f)); lantern(r, f.actors[0].hands[1], t); r.look.lights[0] = { p: v.add(f.actors[0].hands[1], [0, -0.1, 0.25]), r: 2.4, k: 1, c: 0xffc478 }; },
    cast: [{ who: 0, at: [-1.2, 0, 0.4], yaw: 0.75, wind: [-0.8, 0, 0], walks: [{ t0: 4.0, t1: 6.9, from: [-1.2, 0, 0.4], to: [1.35, 0, 0.4], step: 0.42 }], keys: [{ t: 0, hp: -0.12, hy: 0.2, lx: 0.8, R: [0.06, -0.2, 0.2], grip: 1, mouth: "smile" }, { t: OUT + 0.55, d: 0.3, mouth: "o", brow: 1 }, { t: 2.9, d: 0.5, mouth: "flat", brow: -0.8 }, { t: 3.7, d: 0.4, yaw: 1.57, hy: 0, hp: 0 }, { t: 4.4, d: 0.4, lean: 0.14, brow: -0.4 }], blinks: [0.7, 2.75, 5.0] }], snd: [[0, "breeze", 0.5], [OUT, "lampout", 0.8]] },
];
