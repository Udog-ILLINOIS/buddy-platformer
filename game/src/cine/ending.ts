// The ending: under the lamp they have been walking towards. Orange finishes the promise in the same
// handwriting, so it was theirs all along; down below a door opens, and the wave is answered by a family.
import { mix, type Fb } from "../gfx.ts";
import { K, sky, ease, type Shot, type Key } from "./film.ts";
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
  const g = y + 25; fb.rect(x, g - 6, 13, 7, c(0x15132c, 0x6a5068)); for (let q = 0; q < 6; q++) fb.rect(x - 2 + q, g - 7 - q, 17 - q * 2, 1, c(0x1c1530, 0x8a4c58)); fb.rect(x + 10, g - 13, 2, 5, c(0x15132c, 0x6a5068)); if (lit > 0) { fb.disc(x + 7, g - 3, 8, 0xffc868, 0.2 * lit); fb.rect(x + 8, g - 4, 3, 3, mix(0x2a2040, 0xffe08a, lit)); }
  for (let j = 0; j < 34; j++) fb.rect(x + 3 - j * 1.5 + Math.sin(j / 6) * 7, g + 1 + j, 2 + j / 9, 1, c(0x3a345c, 0xa8909c));
}
/** The same house, near enough to see a door open. (x, g): its lower left corner. */
function bigInn(fb: Fb, x: number, g: number, c: (a: number, b: number) => number, lit: number) {
  for (let j = 0; j < 46; j++) fb.rect(x + 9 - j * 1.7 + Math.sin(j / 7) * 9, g + j, 5 + j / 5, 1, c(0x3a345c, 0xb89ca0));
  const w = c(0x241f40, 0x7a6078), dk = c(0x17142e, 0x584660); fb.rect(x, g - 17, 38, 18, w); fb.rect(x + 34, g - 17, 4, 18, dk); for (let q = 0; q < 13; q++) fb.rect(x - 4 + q * 1.1, g - 18 - q, 46 - q * 2.2, 1, q % 4 === 3 ? c(0x1c1530, 0x7a4050) : c(0x2a1c3c, 0x9a5460)); fb.rect(x + 28, g - 33, 5, 9, dk); fb.rect(x + 6, g - 12, 8, 13, dk); fb.rect(x + 21, g - 12, 9, 7, dk);
  if (lit > 0) { fb.disc(x + 25, g - 8, 15, 0xffc868, 0.18 * lit); fb.rect(x + 22, g - 11, 7, 5, mix(dk, 0xffe08a, lit)); fb.rect(x + 25, g - 11, 1, 5, dk); }
}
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
const morning: Look3 = { key: [-0.75, 0.42, 0.55], keyC: 0xffdcb0, keyK: 0.9, amb: 0.4, shade: 0x3a3060, lights: [] };

export const ENDING: Shot[] = [
  { name: "under", why: "this is the light from the first picture, seen from beneath: they made it", dur: 5.0, from: "fade", cam: { from: [0.55, 1.35, 5.4], to: [0.55, 1.18, -1], fov: 32 }, look: early(0.1), around: [[0.5, 1, 0], 3.6], sky: (fb, t) => { dawnSky(0.12, 150)(fb, t); valley(fb, 128, 0.1, 0); }, set: top, live: beacon,
    cast: [{ who: 0, at: [-0.42, 0, -1.02], yaw: 3.14, hang: true, wind: breeze, keys: [{ t: 0, ...EDGE }, { t: 2.4, d: 0.5, hy: -0.75 }], blinks: [1.5, 3.4] }, { who: 1, mem: 0.9, at: [0.42, 0, -1.02], yaw: 3.14, hang: true, wind: breeze, keys: [{ t: 0, ...EDGE, hp: -0.12 }, { t: 3.6, d: 0.5, hy: 0.7, hp: 0 }], blinks: [1.1, 4.1] }], snd: [[0, "breeze", 1]] },
  { name: "promise", why: "the photograph again. Orange writes the answer, and the two hands are one hand", dur: 9.4, flat: true, cam: { from: [0, 0, 1], to: [0, 0, 0], fov: 30 }, look: early(0.2), set: () => {}, sky: fb => sky(fb, NIGHTS.map((c, i) => mix(c, DAWN[i], 0.25)), { horizon: 230 }), over: (fb, t) => snapshot(fb, t, { flip: 1.7, warm: 1, write: 3.9 }), snd: [[0, "breeze", 0.6], [1.7, "paper"], ...WRITE.map((q): [number, string, number] => [3.9 + q, "pencil", 1])] },
  { name: "reads", why: "blue knew the words for years, and only now learns that they are being answered", dur: 3.4, cam: { from: [0.35, 0.98, 2.5], to: [-0.44, 0.93, 0.1], fov: 20 }, look: { ...early(0.35), key: [0.5, 0.6, 0.7] }, around: [[-0.4, 0.8, 0], 2], sky: (fb, t) => { dawnSky(0.3, 190)(fb, t); }, set: top,
    cast: [{ who: 0, at: [-0.45, 0, 0], yaw: 0.35, wind: breeze, keys: [{ t: 0, hp: 0.14, ly: -0.9, brow: 0.2, hip: 0.1 }, { t: 0.95, d: 0.3, brow: -0.9, mouth: "o" }, { t: 1.9, d: 0.45, hy: 0.55, ly: 0.1, lx: 0.4, hp: 0, mouth: "smile", brow: -0.8 }, { t: 2.7, d: 0.3, mouth: "grin", open: 0.1, brow: -0.5 }], blinks: [0.6, 1.55] }], snd: [[0, "breeze", 0.5]] },
  { name: "home", why: "far below, the house from the first picture wakes up", dur: 4.6, flat: true, cam: { from: [0, 0, 1], to: [0, 0, 0], fov: 30 }, look: early(0.5), set: () => {}, sky: (fb, t) => { const d = 0.4 + 0.3 * ease(t / 4.5); dawnSky(d, 124)(fb, t); valley(fb, 92, d, K(t, [1.2, 0], [1.45, 1]), 168, 2); },
    over: (fb, t) => { const op = K(t, [2.1, 0], [2.4, 1]); if (op) { fb.rect(174, 120, Math.round(8 * op), 13, 0xffd890); for (let q = 0; q < 9; q++) fb.rect(172 - q * 0.8, 133 + q, 11, 1, 0xffd890, 0.28 * op); }
      for (let i = 0; i < 2; i++) { const a = t - 2.45 - i * 0.5; if (a < 0) continue; const k = Math.min(1, a / 1.0), x = Math.round(176 - k * (17 - i * 11)), y = Math.round(133 + k * 5), st = k < 1 && Math.floor(a * 7) % 2, H = i ? 0x6a9a78 : 0xc8687a, C = i ? 0x3c5650 : 0x7a3a52; fb.rect(x, y - 5, 4, 4, C); fb.rect(x, y - 9, 4, 4, H); fb.set(x + 1, y - 10, H); fb.rect(x + 1, y - 8, 2, 2, 0xf4dcc4); fb.set(x + (st ? 0 : 1), y - 1, 0x2a2038); fb.set(x + (st ? 3 : 2), y - 1, 0x2a2038); } for (let i = 0; i < 5; i++) { const x = 40 + t * 13 + i * 9 - (i % 2) * 4, y = 58 - t * 2 + (i % 3) * 6, f = Math.floor(t * 6 + i) % 2; fb.set(Math.round(x), Math.round(y), 0x2c2448); fb.set(Math.round(x) - 1, Math.round(y) - f, 0x2c2448); fb.set(Math.round(x) + 1, Math.round(y) - f, 0x2c2448); } }, snd: [[0, "breeze", 0.6], [2.1, "door"]] },
  { name: "first", why: "the third time in this framing, seen from the valley with the dawn on their faces: now orange waves first, and blue copies", dur: 6.0, cam: TWO.cam, look: { ...early(0.7), key: [0.2, 0.4, 0.9], keyC: 0xffc89c, keyK: 0.8, lights: [] }, around: [[0, 1, 0], 4.6], sky: (fb, t) => { dawnSky(0.22, 168)(fb, t); hills(fb, 132, 0x3e3464, 7, 2.6); hills(fb, 146, 0x2c264e, 5, 0.8); }, set: r => top(r, false),
    cast: [{ who: 0, at: TWO.blue, yaw: 0.35, wind: breeze, keys: [{ t: 0, hy: 0.2, hp: 0.06, mouth: "smile" }, { t: 1.95, d: 0.3, hy: 0.75, brow: 1, mouth: "o" }, { t: 2.9, d: 0.3, hy: 0, mouth: "grin", brow: 0.4 }, ...wave(2.75, "R", 4)], blinks: [0.7, 2.5, 5.2] },
      { who: 1, mem: 1, at: TWO.orange, yaw: -0.35, wind: breeze, keys: [{ t: 0, hy: -0.1, hp: 0.08 }, { t: 0.95, d: 0.25, brow: 1, mouth: "o", hp: -0.04 }, { t: 1.6, d: 0.3, mouth: "grin", brow: 0.6, hy: 0.1 }, ...wave(1.65, "L", 6)], hops: [], blinks: [0.45, 1.45, 4.4] }], snd: [[0, "breeze", 0.5]] },
  { name: "answer", why: "the first framing again, in daylight: the wave belongs to all four of them", dur: 4.8, cam: { from: [0.6, 1.5, 8.4], to: [0.6, 1.62, 0], fov: 32 }, look: morning, around: [[1, 1, 0], 6], sky: (fb, t) => { dawnSky(0.95, 160)(fb, t); hills(fb, 142, 0x8a86a8, 7, 1, 0xc8a8b0); }, set: r => { r.quad([-9, 0, 5], [9, 0, 5], [9, 0, -4], [-9, 0, -4], { ...stoneRoad, tex: p => mix(stoneRoad.tex!(p, [0, 1, 0]), 0xc8b088, 0.5) }); innFront(r, true); },
    cast: [{ who: 0, grown: true, at: [1.05, 0, 0.8], yaw: -0.45, wind: breeze, keys: [{ t: 0, hp: -0.18 }, { t: 0.7, d: 0.3, mouth: "grin", brow: 0.8 }, ...wave(0.75, "R", 6)], blinks: [0.4, 2.8] }, { who: 1, grown: true, at: [2.05, 0, 0.75], yaw: -0.55, wind: breeze, keys: [{ t: 0, hp: -0.18 }, { t: 1.0, d: 0.35, mouth: "smile" }, ...wave(1.35, "R", 5), { t: 1.6, d: 0.2, mouth: "grin" }], blinks: [1.0, 3.3] }], snd: [[0, "breeze", 0.4]] },
  { name: "morning", why: "found: four people, one wave, and the sun", dur: 6.4, cam: { from: [0, 1.15, 5.8], to: [0, 1.32, -1], fov: 34 }, look: early(0.9), around: [[0, 1, 0], 3.6], sky: (fb, t) => { dawnSky(1, 142, true)(fb, t); valley(fb, 132, 0.95, 1, 186); }, set: top,
    cast: [{ who: 0, at: [-0.58, 0, -0.75], yaw: 3.14, wind: breeze, keys: [{ t: 0 }, ...wave(0.1, "L", 5), { t: 3.7, d: 0.5, R: [0.26, 0.06, 0.10], hy: -0.35, hr: 0.16 }], blinks: [] }, { who: 1, mem: 1, at: [0.58, 0, -0.75], yaw: 3.14, wind: breeze, keys: [{ t: 0 }, ...wave(-0.05, "R", 5), { t: 4.1, d: 0.5, L: [0.26, 0.06, 0.10], hy: 0.35, hr: -0.16 }], blinks: [] }], snd: [[0, "breeze", 0.5]] },
];
