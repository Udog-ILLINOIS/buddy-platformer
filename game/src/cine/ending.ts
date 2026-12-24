// The ending: under the lamp they have been walking towards. Orange finishes the promise in the same
// handwriting, so it was theirs all along; down below a door opens, and the wave is answered by a family.
import { mix, bayer, type Fb } from "../gfx.ts";
import { K, sky, ease, type Shot, type Key } from "./film.ts";
import { REST } from "./actor.ts";
import { move, type V, type Look3, type R3, type Mat } from "./r3.ts";
import { TWO, wave, innFront, stoneRoad } from "./intro.ts";
import { hills } from "./sets.ts";
import { snapshot, WRITE } from "./photo3.ts";

const NIGHTS = [0x171431, 0x2a2350, 0x4a3468, 0x85527e, 0xc87a80], DAWN = [0x3a4a86, 0x7a6aa0, 0xc88a9c, 0xf4b08a, 0xffdc9c];
const dawnSky = (day: number, horizon = 150, sun = false) => (fb: Fb, t: number) => { sky(fb, NIGHTS.map((c, i) => mix(c, DAWN[i], day)), { stars: Math.round(60 * (1 - day)), t, horizon }); if (sun) { const y = horizon + 2 - ease(t / 5.5) * 44; fb.disc(192, y, 34, 0xffe8a8, 0.16); fb.disc(192, y, 25, 0xffe8a8, 0.25); fb.disc(192, y, 16, 0xfff6d4); } };
/** The valley: ranges of hills, a road, and the inn as a few pixels. `lit`: its window. */
function valley(fb: Fb, y: number, day: number, lit: number, x = 252, k = 1) {
  const c = (a: number, b: number) => mix(a, b, day); hills(fb, y - 10, c(0x3a2c5a, 0xa87a98), 7, 1.4); hills(fb, y + 4, c(0x2c244c, 0x7a6a90), 6, 4); hills(fb, y + 20, c(0x1f1c3e, 0x4e5a7a), 5, 2.2);
  if (k > 1) { bigInn(fb, x, y + 40, c, lit); return; }
  if (lit < 0) return;
  const g = y + 25; fb.rect(x, g - 6, 13, 7, c(0x2a2640, 0xa89498)); for (let q = 0; q < 6; q++) fb.rect(x - 2 + q, g - 7 - q, 17 - q * 2, 1, c(0x182c3c, 0x467870)); fb.rect(x + 10, g - 13, 2, 5, c(0x15132c, 0x6a5068)); if (lit > 0) { glow(fb, x + 9, g - 3, 11, lit); fb.rect(x + 8, g - 4, 3, 3, mix(0x2a2040, 0xffe08a, lit)); }
  for (let j = 0; j < 34; j++) fb.rect(x + 3 - j * 1.5 + Math.sin(j / 6) * 7, g + 1 + j, 2 + j / 9, 1, c(0x3a345c, 0xa8909c));
}
/** The family's house, near enough to see a door open. (x, g): its lower left corner. */
function bigInn(fb: Fb, x: number, g: number, c: (a: number, b: number) => number, lit: number) {
  for (let j = 0; j < 70; j++) fb.rect(x + 24 - j * 2.2 + Math.sin(j / 7) * 9, g + j, 11 + j / 3, 1, c(0x3a345c, 0xb89ca0));
  const w = c(0x3a3454, 0xa89498), dk = c(0x221d3a, 0x6a5870), rf = c(0x1f3848, 0x467870), r2 = c(0x182c3c, 0x345c60);
  fb.rect(x + 57, g - 66, 9, 18, dk); fb.rect(x, g - 34, 78, 35, w); for (let q = 0; q < 34; q += 6) fb.rect(x, g - 34 + q, 78, 1, mix(w, dk, 0.35)); fb.rect(x + 71, g - 34, 7, 35, mix(w, dk, 0.6));
  for (let q = 0; q < 26; q++) fb.rect(x - 8 + q * 1.1, g - 35 - q, 94 - q * 2.2, 1, q === 0 ? dk : q % 5 === 4 ? r2 : rf);
  const tr = c(0x1a2440, 0x4c6a64); fb.rect(x - 33, g - 14, 4, 15, dk); for (const [a, b, q] of [[-31, -28, 14], [-41, -20, 10], [-21, -19, 10], [-30, -40, 9]]) fb.disc(x + a, g + b, q, tr); fb.disc(x - 35, g - 33, 7, mix(tr, 0xffffff, 0.08));
  fb.rect(x + 12, g - 25, 17, 26, dk); fb.rect(x + 44, g - 25, 20, 15, dk);
  if (lit > 0) { glow(fb, x + 54, g - 17, 30, lit); fb.rect(x + 46, g - 23, 16, 11, mix(dk, 0xffe08a, lit)); fb.rect(x + 53, g - 23, 2, 11, dk); fb.rect(x + 46, g - 18, 16, 1, dk); }
}
/** Light on the air round a window: thins out dot by dot. */
const glow = (fb: Fb, x: number, y: number, r: number, k: number) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const d = 1 - Math.hypot(i, j) / r; if (d > 0 && bayer(x + i, y + j) < d * 0.75) fb.blend(x + i, y + j, 0xffc868, 0.2 * k); } };
/** One of the parents, far away: (x, y) is where they stand. */
const far = (fb: Fb, x: number, y: number, tall: number, hood: number, coat: number, step: number, arm: number) => {
  const h = 9 + tall; fb.rect(x - 3, y - h, 7, h - 3, coat); fb.rect(x - 2, y - 3 - (step === 1 ? 1 : 0), 2, 3, 0x2a2038); fb.rect(x + 1, y - 3 - (step === 2 ? 1 : 0), 2, 3, 0x2a2038);
  fb.rect(x - 3, y - h - 7, 7, 7, hood); fb.rect(x - 2, y - h - 8, 5, 1, hood); fb.rect(x, y - h - 10, 2, 2, hood); fb.rect(x - 2, y - h - 5, 5, 4, 0xf4dcc4); fb.set(x - 1, y - h - 4, 0x2a2038); fb.set(x + 1, y - h - 4, 0x2a2038);
  if (arm) { for (let q = 0; q < 6; q++) fb.rect(x - 4 - q * (arm > 1 ? 0.9 : 0.6), y - h + 1 - q, 2, 2, coat); fb.rect(x - 5 - 5 * (arm > 1 ? 0.9 : 0.6), y - h - 6, 2, 2, 0xf4dcc4); }
};
const flag: Mat = { c: 0x6a5e86, group: 70, line: false, dither: 0.08, tex: p => { const r = Math.floor(p[2] / 0.6), o = r % 2 ? 0.4 : 0, s = (q: number, w: number) => Math.abs(q - Math.round(q)) < w; return s(p[2] / 0.6, 0.03) || s((p[0] + o) / 0.85, 0.02) ? 0x4a4068 : 0x6c608a; } };
const LAMP: V = [2.05, 0, -0.75];
function top(r: R3, lamp = true) {
  r.quad([-6, 0, 5], [6, 0, 5], [6, 0, -1.2], [-6, 0, -1.2], flag); r.box(move([0, -0.35, -1.25]), [6, 0.35, 0.1], { c: 0x554a72, group: 71 });
  if (!lamp) return;
  const iron: Mat = { c: 0x463c5e, group: 74 }, [x, , z] = LAMP; r.box(move([x, 0.12, z]), [0.26, 0.12, 0.26], { c: 0x7a6e94, group: 75 }); r.limb([x, 0.2, z], [x, 1.75, z], 0.055, 0.04, iron, 8); r.lathe(move([x, 1.75, z]), [[0.05, 0], [0.2, 0.05], [0.21, 0.09], [0.17, 0.1]], iron, 12); for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.78; r.limb([x + Math.cos(a) * 0.18, 1.83, z + Math.sin(a) * 0.18], [x + Math.cos(a) * 0.18, 2.28, z + Math.sin(a) * 0.18], 0.016, 0.016, iron, 4); } r.lathe(move([x, 2.28, z]), [[0.21, 0], [0.24, 0.03], [0.12, 0.17], [0.03, 0.24], [0.01, 0.27]], iron, 12);
}
const beacon = (r: R3, t: number) => { const f = 1 + 0.06 * Math.sin(t * 9) + 0.04 * Math.sin(t * 17); r.ball(move([LAMP[0], 2.05, LAMP[2]]), [0.115 * f, 0.17 * f, 0.115 * f], { c: 0xffd878, glow: true, group: 76, line: false }, 10, false); r.ball(move([LAMP[0], 2.02, LAMP[2] + 0.06]), [0.06, 0.1, 0.06], { c: 0xfff8dc, glow: true, group: 76, line: false }, 8, false); };
const early = (day: number): Look3 => ({ key: [-0.15, 0.35, -0.9], keyC: 0xffc8a0, keyK: 0.25 + day * 0.65, amb: 0.34 + day * 0.14, shade: 0x201a40, lights: [{ p: [LAMP[0], 2.0, LAMP[2] + 0.2], r: 5.2, k: 1.15 - day * 0.4, c: 0xffd088 }] });
const EDGE: Partial<Key> = { hip: 0.2, fL: [0.1, -0.22, 0.26], fR: [0.1, -0.22, 0.26], tL: 0.35, tR: 0.35, L: [0.05, -0.26, 0.12], R: [0.05, -0.26, 0.12] };
const breeze: V = [0.7, 0, 0];
const morning: Look3 = { key: [-0.8, 0.45, -0.62], keyC: 0xffd0a0, keyK: 0.95, amb: 0.56, shade: 0x3a3060, lights: [{ p: [3.4, 1.0, 1.0], r: 3.2, k: 0.5, c: 0xffd890 }] };   // the sun comes up behind them

export const ENDING: Shot[] = [
  { name: "under", why: "this is the light from the first picture, seen from beneath: they made it", dur: 5.0, from: "fade", cam: { from: [0.55, 1.35, 5.4], to: [0.55, 1.18, -1], fov: 32 }, look: early(0.1), around: [[0.5, 1, 0], 3.6], sky: (fb, t) => { dawnSky(0.12, 150)(fb, t); valley(fb, 128, 0.1, -1); }, set: top, live: beacon,
    cast: [{ who: 0, at: [-0.42, 0, -1.02], yaw: 3.14, hang: true, wind: breeze, keys: [{ t: 0, ...EDGE }, { t: 2.4, d: 0.5, hy: -0.75 }], blinks: [1.5, 3.4] }, { who: 1, mem: 0.9, at: [0.42, 0, -1.02], yaw: 3.14, hang: true, wind: breeze, keys: [{ t: 0, ...EDGE, hp: -0.12 }, { t: 3.6, d: 0.5, hy: 0.7, hp: 0 }], blinks: [1.1, 4.1] }], snd: [[0, "breeze", 1]] },
  { name: "promise", why: "the photograph again. Orange writes the answer, and the two hands are one hand", dur: 9.4, flat: true, cam: { from: [0, 0, 1], to: [0, 0, 0], fov: 30 }, look: early(0.2), set: () => {}, sky: fb => sky(fb, NIGHTS.map((c, i) => mix(c, DAWN[i], 0.25)), { horizon: 230 }), over: (fb, t) => snapshot(fb, t, { flip: 1.7, warm: 1, write: 3.9 }), snd: [[0, "breeze", 0.6], [1.7, "paper"], ...WRITE.map((q): [number, string, number] => [3.9 + q, "pencil", 1])] },
  { name: "reads", why: "blue knew the words for years, and only now learns that they are being answered", dur: 3.4, cam: { from: [0.35, 0.98, 2.5], to: [-0.44, 0.93, 0.1], fov: 20 }, look: { ...early(0.35), key: [0.5, 0.6, 0.7] }, around: [[-0.4, 0.8, 0], 2], sky: (fb, t) => { dawnSky(0.3, 190)(fb, t); }, set: top,
    cast: [{ who: 0, at: [-0.45, 0, 0], yaw: 0.35, wind: breeze, keys: [{ t: 0, hp: 0.14, ly: -0.9, brow: 0.2, hip: 0.1 }, { t: 0.95, d: 0.3, brow: -0.9, mouth: "o" }, { t: 1.9, d: 0.45, hy: 0.22, ly: 0.1, lx: 0.4, hp: 0, mouth: "smile", brow: -0.8 }, { t: 2.65, d: 0.3, mouth: "grin", brow: -0.6 }], blinks: [0.6, 1.55] }], snd: [[0, "breeze", 0.5]] },
  { name: "home", why: "far below, their own house wakes up and two people come out: the two from the photograph", dur: 5.0, flat: true, cam: { from: [0, 0, 1], to: [0, 0, 0], fov: 30 }, look: early(0.5), set: () => {}, sky: (fb, t) => { const d = 0.4 + 0.3 * ease(t / 4.5); dawnSky(d, 124)(fb, t); valley(fb, 104, d, K(t, [1.0, 0], [1.25, 1]), 160, 2); },
    over: (fb, t) => { const G = 144, op = K(t, [1.8, 0], [2.15, 1]); if (op) { fb.rect(174, G - 23, Math.round(13 * op), 24, 0xffd890); for (let q = 0; q < 16; q++) for (let i = 0; i < 15 + q * 0.6; i++) if (bayer(i, q) > q / 18) fb.blend(172 - q * 1.6 + i, G + 1 + q, 0xffd890, 0.4 * op); }
      const walk = (t0: number, x1: number, y1: number, tall: number, hood: number, coat: number, up: number) => { const a = (t - t0) / 1.0; if (a < 0) return; const k = Math.min(1, a), st = k < 1 ? 1 + Math.floor(a * 7) % 2 : 0; far(fb, Math.round(180 + (x1 - 180) * k), Math.round(G + (y1 - G) * k), tall, hood, coat, st, t > up ? 1 + Math.floor((t - up) * 4) % 2 : 0); };
      walk(2.75, 172, G + 6, 3, 0x6a9a78, 0x3c5650, 9); walk(2.2, 150, G + 10, 0, 0xc8687a, 0x7a3a52, 9);
      for (let i = 0; i < 5; i++) { const x = 40 + t * 13 + i * 9 - (i % 2) * 4, y = 46 - t * 2 + (i % 3) * 6, f = Math.floor(t * 6 + i) % 2; fb.set(Math.round(x), Math.round(y), 0x2c2448); fb.set(Math.round(x) - 1, Math.round(y) - f, 0x2c2448); fb.set(Math.round(x) + 1, Math.round(y) - f, 0x2c2448); } }, snd: [[0, "breeze", 0.6], [1.8, "door"]] },
  { name: "first", why: "the third time in this framing, seen from the valley with the dawn on their faces: now orange waves first, and blue copies", dur: 6.0, cam: TWO.cam, look: { ...early(0.7), key: [0.2, 0.4, 0.9], keyC: 0xffc89c, keyK: 0.8, lights: [] }, around: [[0, 1, 0], 4.6], sky: (fb, t) => { dawnSky(0.22, 168)(fb, t); hills(fb, 132, 0x3e3464, 7, 2.6); hills(fb, 146, 0x2c264e, 5, 0.8); }, set: r => top(r, false),
    cast: [{ who: 0, at: TWO.blue, yaw: 0.35, wind: breeze, keys: [{ t: 0, hy: 0.2, hp: 0.06, mouth: "smile" }, { t: 1.95, d: 0.3, hy: 0.75, brow: 1, mouth: "o" }, { t: 2.9, d: 0.3, hy: 0, mouth: "grin", brow: 0.4 }, ...wave(2.75, "R", 4)], blinks: [0.7, 2.5, 5.2] },
      { who: 1, mem: 1, at: TWO.orange, yaw: -0.35, wind: breeze, keys: [{ t: 0, hy: -0.1, hp: 0.08 }, { t: 0.95, d: 0.25, brow: 1, mouth: "o", hp: -0.04 }, { t: 1.6, d: 0.3, mouth: "grin", brow: 0.6, hy: 0.1 }, ...wave(1.65, "L", 6)], hops: [], blinks: [0.45, 1.45, 4.4] }], snd: [[0, "breeze", 0.5]] },
  { name: "answer", why: "the wave belongs to all four of them: one parent answers at once, the other needs a moment", dur: 4.8, cam: { from: [0.9, 1.35, 6.6], to: [1.25, 1.27, 0], fov: 33 }, look: morning, around: [[1, 1, 0], 6], sky: (fb, t) => { dawnSky(0.78, 160)(fb, t); hills(fb, 142, 0x8a86a8, 7, 1, 0xc8a8b0); }, set: r => { r.quad([-9, 0, 5], [9, 0, 5], [9, 0, -4], [-9, 0, -4], { ...stoneRoad, tex: p => mix(stoneRoad.tex!(p, [0, 1, 0]), 0xc8b088, 0.5) }); innFront(r, true, true); const bark: Mat = { c: 0x6a4a44, group: 77 }, leaf: Mat = { c: 0x5c8468, group: 78, sh: 0x3c5c58, hi: 0x84a878 }; r.limb([-1.9, 0, -1.6], [-1.85, 1.6, -1.6], 0.14, 0.1, bark, 8); for (const [x, y, q] of [[-1.85, 2.1, 0.75], [-2.5, 1.8, 0.5], [-1.25, 1.85, 0.5]]) r.ball(move([x, y, -1.6]), [q, q * 0.85, q], leaf, 14); },
    cast: [{ who: 0, grown: true, at: [0.75, 0, 0.8], yaw: -0.3, wind: breeze, keys: [{ t: 0, hp: -0.1, hy: 0.05, L: [-0.12, 0.08, 0.22], R: [-0.12, 0.08, 0.22], brow: -0.8, mouth: "o" }, { t: 1.9, d: 0.35, mouth: "smile", L: REST.L }, ...wave(2.0, "R", 4), { t: 2.6, d: 0.3, mouth: "grin" }], blinks: [0.5, 2.9] },
      { who: 1, grown: true, at: [1.75, 0, 0.55], yaw: -0.25, wind: breeze, walks: [{ t0: 0, t1: 0.6, from: [2.1, 0, 0.35], to: [1.75, 0, 0.55] }], keys: [{ t: 0, hp: -0.1 }, { t: 0.9, d: 0.35, yaw: -0.25, mouth: "grin", brow: 0.8 }, ...wave(0.85, "L", 7)], blinks: [1.2, 3.3] }], snd: [[0, "breeze", 0.4]] },
  { name: "morning", why: "found: the wave, then the two hands that have been missing each other all film, and the sun", dur: 6.8, cam: { from: [0, 1.15, 5.4], to: [0, 1.3, -1], fov: 32 }, look: { key: [0.0, 0.3, -1], keyC: 0xffd8a0, keyK: 1.15, amb: 0.4, shade: 0x2c2450, lights: [] }, around: [[0, 1, 0], 4], sky: (fb, t) => { dawnSky(1, 142, true)(fb, t); valley(fb, 132, 0.95, 1, 262); }, set: top,
    cast: [{ who: 0, at: [-0.345, 0, -0.75], yaw: 3.14, wind: breeze, keys: [{ t: 0 }, ...wave(0.1, "L", 5), { t: 3.6, d: 0.5, grip: 1, R: [0.205, -0.17, -0.07], hy: -0.3 }, { t: 4.9, d: 0.7, hy: 0, hr: 0.12, hp: -0.06 }], blinks: [] }, { who: 1, mem: 1, at: [0.345, 0, -0.75], yaw: 3.14, wind: breeze, keys: [{ t: 0 }, ...wave(-0.05, "R", 5), { t: 3.85, d: 0.5, grip: 1, L: [0.205, -0.17, -0.07], hy: 0.3 }, { t: 5.0, d: 0.7, hy: 0, hr: -0.12, hp: -0.06 }], blinks: [] }], snd: [[0, "breeze", 0.5]] },
];
