// The opening. Blue has come a long way with a photograph; orange doesn't know them. Blue waves the family's
// wave and gets no answer, but when blue tilts their head, orange tilts theirs. That is the whole game.
import { hash, mix, type Fb } from "../gfx.ts";
import { K, sky, type Shot, type Key } from "./film.ts";
import { v, at, mul, turn, move, type V, type Look3, type R3, type Mat } from "./r3.ts";
import { REST, clasp } from "./actor.ts";
import { inn, innDoor, innLight, INN, SEAT, WICK, flame, fire, lantern, tower, hills, rain, splashes } from "./sets.ts";
import { snapshot } from "./photo3.ts";

const NIGHT = [0x0e1026, 0x151836, 0x1e2348, 0x2a2f5a, 0x3b3c6a];
const nightSky = (fb: Fb, t: number, tx: number, foot: number, k: number, lamp = 1, stars = 0) => { sky(fb, NIGHT, { stars, t, horizon: 170 }); tower(fb, tx, foot, k, 0x0b0d20, lamp * (0.8 + 0.2 * Math.sin(t * 2.2)), 0, 0x3a4478); };
/** Arms: at rest, up for the wave (w swings it), both wide. */
const DOWN: V = REST.R, up = (w: number): V => { const a = 0.74 + w * 0.46; return [Math.sin(a) * 0.375, Math.cos(a) * 0.375, 0.07]; };   // the hand swings round the shoulder
export const wave = (t: number, hand: "L" | "R", n = 2, beat = 0.24): Key[] => { const o: Key[] = [{ t: t + 0.02, d: 0.3, [hand]: up(-0.2) }]; for (let i = 0; i < n * 2; i++) o.push({ t: t + beat * (i + 1), d: beat, [hand]: up(i % 2 ? -0.7 : 1) }); o.push({ t: t + beat * (n * 2 + 1) + 0.3, d: 0.4, [hand]: DOWN }); return o; };
export const stoneRoad: Mat = { c: 0x2c3050, group: 80, line: false, dither: 0.12, tex: p => { const path = Math.abs(p[2] - 0.35 - Math.sin(p[0] * 0.5) * 0.15) < 0.62; return path ? (Math.sin(p[0] * 9 + Math.floor(p[2] * 4) * 2) > 0.86 ? 0x3a3a58 : 0x4c4a68) : Math.sin(p[0] * 23) * Math.sin(p[2] * 31) > 0.72 ? 0x33506a : 0x263a56; } };
const outNight: Look3 = { key: [-0.5, 0.8, 0.35], keyC: 0xb8c4ff, keyK: 0.55, amb: 0.26, shade: 0x0c0e24, lights: [{ p: [4.35, 1.6, 0.9], r: 4.2, k: 1.1, c: 0xffc478 }] };
/** The inn from outside: gable, window, door. */
export function innFront(r: R3, open = false, home = false) {   // home: the family's own house, pale with a green roof
  const [w0, w1, r0, r1] = home ? [0xc8b8a0, 0xa89484, 0x4a8078, 0x305c5c] : [0x4a4060, 0x342c48, 0x5e384a, 0x3c2234];
  const wall: Mat = { c: w0, group: 81, dither: 0.08, tex: p => (Math.abs(p[1] / 0.3 - Math.round(p[1] / 0.3)) < 0.06 ? w1 : w0) }, roof: Mat = { c: r0, group: 82, tex: p => (Math.abs(p[1] / 0.17 - Math.round(p[1] / 0.17)) < 0.12 ? r1 : r0) }, beam: Mat = { c: 0x33243a, group: 83 };
  r.box(move([4.3, 1.1, -1.2]), [1.55, 1.1, 1.0], wall);
  for (const s of [1, -1]) r.quad(s > 0 ? [2.45, 2.05, -0.05] : [2.45, 2.05, -2.35], s > 0 ? [6.2, 2.05, -0.05] : [6.2, 2.05, -2.35], [6.2, 3.25, -1.2], [2.45, 3.25, -1.2], roof);
  r.quad([2.75, 2.1, -0.2], [2.75, 2.1, -2.2], [2.75, 3.1, -1.2], [2.75, 3.1, -1.2], wall);
  r.box(move([5.2, 3.1, -1.3]), [0.2, 0.55, 0.2], wall);
  const [D, W] = home ? [3.5, 4.75] : [4.75, 3.5];
  const glow: Mat = { c: 0xffc870, glow: true, group: 84 }; r.box(move([W, 1.25, -0.19]), [0.42, 0.42, 0.02], glow); r.box(move([W, 1.25, -0.17]), [0.025, 0.44, 0.03], beam); r.box(move([W, 1.25, -0.17]), [0.44, 0.025, 0.03], beam); r.box(move([W, 0.78, -0.12]), [0.52, 0.04, 0.09], beam);
  r.box(move([D, 0.78, -0.17]), [0.42, 0.78, 0.04], beam); r.box(move([D, 0.76, -0.14]), [0.34, 0.72, 0.03], open ? { c: 0xffd890, glow: true, group: 85 } : { c: 0x7a4a3c, group: 85 }); if (open) r.box(move([D + 0.34, 0.76, 0.18]), [0.03, 0.72, 0.32], { c: 0x7a4a3c, group: 87 });
  r.limb([D - 0.4, 1.95, -0.2], [D - 0.4, 1.95, 0.25], 0.025, 0.025, beam, 5); r.ball(move([D - 0.4, 1.72, 0.22]), [0.1, 0.13, 0.1], { c: 0xffd888, glow: true, group: 86 }, 9, false);
}

// ---------------------------------------------------------------- the two of them, side by side: this framing comes back in all three films
export const TWO = { cam: { from: [0, 1.12, 5.6] as V, to: [0, 0.98, 0] as V, fov: 27 }, blue: [-0.72, 0, 0.35] as V, orange: [0.72, 0, 0.35] as V };

const D = INN.door;
const room = (r: R3) => { inn(r); r.box(move([D, -0.06, -3.4]), [1.3, 0.06, 1.0], { c: 0x3a3a58, group: 88 }); }, floorLamp = (r: R3, t: number) => lantern(r, [-1.42, 0.31, 0.15], t * 0), hearth = (r: R3, t: number, open = 0) => { innDoor(r, open); flame(r, v.add(WICK, [0, 0.17, 0]), t); fire(r, t); };
const view = (x: number, foot: number, k: number) => (fb: Fb, t: number) => { nightSky(fb, t, x, foot, k); hills(fb, foot - 4, 0x12162e, 3, 2); rain(fb, t, 60, 0.8); };
/** The same window from the other side: timber, sill, and the warm room behind. */
function outside(r: R3) {
  const Z = -2.42, wall: Mat = { c: 0x4a4060, group: 81, dither: 0.08, tex: p => (Math.abs(p[1] / 0.3 - Math.round(p[1] / 0.3)) < 0.05 ? 0x342c48 : 0x4a4060) }, wood: Mat = { c: 0x6a4838, group: 82 }, q = (a: number, b: number, c: number, d: number) => r.quad([b, c, Z], [a, c, Z], [a, d, Z], [b, d, Z], wall);
  q(-4, -0.8, 0, 4); q(0.8, 4, 0, 4); q(-0.8, 0.8, 0, 1.03); q(-0.8, 0.8, 2.47, 4);
  for (const x of [-0.84, 0.84]) r.box(move([x, 1.75, Z - 0.03]), [0.07, 0.8, 0.06], wood); for (const y of [1.0, 2.5]) r.box(move([0, y, Z - 0.05]), [0.98, 0.055, y < 2 ? 0.14 : 0.07], wood); r.box(move([0, 1.75, Z]), [0.022, 0.74, 0.03], wood); r.box(move([0, 2.12, Z]), [0.8, 0.018, 0.03], wood);
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) r.limb([s * (0.83 - i * 0.05), 1.03, Z + 0.16 + i * 0.05], [s * (0.83 - i * 0.05), 2.6, Z + 0.16 + i * 0.05], 0.07, 0.06, { c: 0xa84a48, group: 94 }, 6);
  r.quad([4, 0, 1.2], [-4, 0, 1.2], [-4, 3.4, 1.2], [4, 3.4, 1.2], { c: 0x8a5038, group: 91, line: false, glow: true, tex: p => { const g = 1 - Math.min(1, Math.hypot(p[0] + 0.3, p[1] - 1.6) / 2.4), m = (((p[0] % 0.46) + 0.46) % 0.46) < 0.2; return g + (hash(Math.floor(p[0] * 42), Math.floor(p[1] * 42)) - 0.5) * 0.12 > 0.45 ? (m ? 0xa8643c : 0x985838) : m ? 0x80483a : 0x744038; } });
}
const SIT: Partial<Key> = { hip: 0, fL: [0.1, 0.1, 0.24], fR: [0.1, 0.1, 0.24], L: [0.0, -0.2, 0.26], R: [0.0, -0.2, 0.26] };
const CLOSE = { fov: 20 };

/** The photograph as a thing in the room: the picture on its front, their promise on its back. */
const print = (r: R3, p: V, yaw: number) => { const m = mul(move(p), turn(yaw, -0.2)), q = (x: number, y: number, z: number) => at(m, [x, y, z]), f = (x: number, y: number, w: number, h: number, c: number, z = 0.012) => r.quad(q(x - w, y - h, z), q(x + w, y - h, z), q(x + w, y + h, z), q(x - w, y + h, z), { c, group: 89, part: c & 7, line: false, glow: true }, false); r.box(m, [0.165, 0.125, 0.006], { c: 0xe8dcc8, group: 89, glow: true }); f(0, 0.02, 0.135, 0.07, 0xf0d8a8); for (const [x, c] of [[-0.09, 0xc8687a], [-0.03, 0x4a8cb4], [0.03, 0xe8823c], [0.09, 0x6a9a78]]) f(x, -0.01, 0.02, 0.05, c, 0.016); for (const y of [0.06, 0.02, -0.02, -0.06]) f(y > 0.05 ? 0.04 : 0, y, y > 0.05 ? 0.05 : 0.09, 0.006, 0x9a6a50, -0.012); };
export const INTRO: Shot[] = [
  { name: "road", why: "who and where: one small traveller, one lit house, and a light on a tower far off", dur: 5.2, from: "fade",
    cam: { from: [1.6, 1.5, 8.4], to: [1.6, 1.62, 0], fov: 32 }, look: outNight, around: [[2, 1, 0], 6],
    sky: (fb, t) => { nightSky(fb, t, 40, 146, 0.72); hills(fb, 148, 0x141832, 7, 1, 0x20264a); }, set: r => { r.quad([-9, 0, 5], [9, 0, 5], [9, 0, -4], [-9, 0, -4], stoneRoad); innFront(r); },
    cast: [{ who: 0, at: [-2.4, 0, 0.75], yaw: 1.57, walks: [{ t0: 0, t1: 5.4, from: [-2.4, 0, 0.75], to: [2.75, 0, 0.75], step: 0.34 }], keys: [{ t: 0, lean: 0.12, hp: 0.12, R: [0.08, -0.12, 0.30] }, { t: 2.9, d: 0.5, hp: -0.12, brow: 0.6 }], wind: [-1.6, 0, 0] }],
    live: (r, t, f) => { lantern(r, f.actors[0].hands[1], t); r.look.lights[1] = { p: v.add(f.actors[0].hands[1], [0, -0.1, 0.25]), r: 2.4, k: 1, c: 0xffc478 }; },
    over: (fb, t) => { rain(fb, t, 150); splashes(fb, t, 26, 150, 196); }, snd: [[0, "rain", 1]] },
  { name: "photo", why: "what blue is looking for: the same wave, twice, and a promise on the back", dur: 6.2, flat: true, cam: { from: [0, 0, 1], to: [0, 0, 0], fov: 30 }, look: outNight, set: () => {},
    sky: fb => { sky(fb, [0x10122a, 0x171a38, 0x1f2446], { horizon: 216 }); }, over: (fb, t) => { snapshot(fb, t, { flip: 2.5 }); rain(fb, t, 60, 0.7); }, snd: [[0, "rain", 0.8], [2.5, "paper"]] },
  { name: "door", why: "blue finds the room; the one inside looks up", dur: 4.3, cam: { from: [-0.35, 1.45, 6.2], to: [-0.4, 1.14, -1], fov: 30 },
    look: t => innLight(K(t, [0.4, 0], [0.9, 1])), around: [[0, 1, 0], 4.6], sky: view(204, 124, 0.42), set: room, live: (r, t, f) => { hearth(r, t, K(t, [0.4, 0], [0.95, 1, "out"])); lantern(r, f.actors[0].hands[1], t); },
    cast: [{ who: 0, at: [D, 0, -3.3], yaw: 0, walks: [{ t0: 0.7, t1: 2.3, from: [D, 0, -3.3], to: [D + 0.1, 0, -1.5], step: 0.34 }], keys: [{ t: 0, R: [0.08, -0.14, 0.26] }, { t: 2.75, d: 0.35, hy: 0.7, yaw: 0.6 }, { t: 3.3, d: 0.2, brow: 1, mouth: "o" }] },
      { who: 1, at: v.add(SEAT, [0, 0.07, 0]), yaw: 2.7, keys: [{ t: 0, ...SIT, hp: 0.05 }, { t: 1.75, d: 0.4, hy: 1.0 }, { t: 2.3, d: 0.5, yaw: 4.6, hy: 0.5 }, { t: 3.0, d: 0.4, yaw: 5.2, hy: 0.2, brow: 0.4 }] }],
    snd: [[0, "rain", 0.3], [0.4, "door"]] },
  { name: "found", why: "the hope, close enough to see: this is the face from the photograph", dur: 2.5, cam: { from: [-0.9, 1.18, 1.5], to: [D + 0.13, 1.02, -1.5], ...CLOSE }, look: innLight(1), around: [[-2, 1, -1], 3], sky: view(-90, 124, 0.42), set: room, live: (r, t) => hearth(r, t, 1),
    cast: [{ who: 0, at: [D + 0.1, 0, -1.5], yaw: 0.85, keys: [{ t: 0, brow: 1, mouth: "o" }, { t: 0.9, d: 0.35, mouth: "smile", brow: 0.7, hp: -0.05 }, { t: 1.55, d: 0.3, mouth: "grin", hr: 0.07, e: "back" }], blinks: [0.45] }], snd: [[0, "rain", 0.3]] },
  { name: "wave", why: "the family's wave goes unanswered: this is what is lost, and what the roof will give back", dur: 5.4, cam: TWO.cam, look: innLight(0), around: [[0, 1, 0], 4.6], sky: view(172, 120, 0.66), set: room, live: (r, t) => { hearth(r, t); floorLamp(r, t); },
    cast: [{ who: 0, at: TWO.blue, yaw: 0.35, walks: [{ t0: -0.9, t1: 0.75, from: [-2.3, 0, 0.2], to: TWO.blue, step: 0.34 }], keys: [{ t: 0, mouth: "smile" }, { t: 1.05, d: 0.3, yaw: 0.35, hy: 0.45 }, ...wave(1.45, "R"), { t: 1.5, d: 0.2, mouth: "grin" }, { t: 4.3, d: 0.5, mouth: "smile" }, { t: 5.0, d: 0.4, mouth: "flat", brow: -0.4 }] },
      { who: 1, mem: 0.2, at: TWO.orange, yaw: -0.4, keys: [{ t: 0, hy: -0.4, brow: 0.3 }, { t: 1.7, d: 0.25, ly: 0.7, lx: -0.5, hp: -0.06 }, { t: 3.35, d: 0.3, ly: 0, lx: 0 }, { t: 3.9, d: 0.55, hr: 0.2, brow: 0.5, e: "back" }], blinks: [0.9, 3.4, 4.7] }],
    snd: [[0, "rain", 0.3]] },
  { name: "show", why: "so blue holds out the proof: the photograph changes hands", dur: 4.0, cam: { from: [0.35, 1.25, 4.4], to: [0.2, 0.95, 0.3], fov: 24 }, look: innLight(0), around: [[0, 1, 0], 4.6], sky: view(166, 118, 0.6), set: room,
    live: (r, t, f) => { hearth(r, t); floorLamp(r, t); const mid = (i: number) => v.lerp(f.actors[i].hands[0], f.actors[i].hands[1], 0.5), k = K(t, [2.1, 0], [2.3, 0.5], [2.6, 0.5], [2.8, 1]); print(r, v.add(v.lerp(mid(0), mid(1), k), [0, 0.09 - K(t, [2.02, 0], [2.14, 0.035], [2.4, 0], [2.62, 0], [2.74, -0.03], [3.0, 0]), 0.04]), 0.75 + 1.4 * K(t, [2.9, 0], [3.5, 1])); },
    cast: [{ who: 0, at: TWO.blue, yaw: 0.85, walks: [{ t0: 0, t1: 0.8, from: TWO.blue, to: [-0.32, 0, 0.35] }], keys: [{ t: 0, L: [-0.08, -0.12, 0.24], R: [-0.08, -0.12, 0.24], grip: 1, mouth: "smile", brow: 0.5 }, { t: 1.5, d: 0.5, L: [-0.09, -0.03, 0.40], R: [-0.09, -0.03, 0.40], st: 0.12, lean: 0.10 }, { t: 2.55, d: 1.0, lean: 0.16 }, { t: 3.15, d: 0.4, L: REST.L, R: REST.R, st: 0, lean: 0 }], blinks: [1.0, 3.4] },
      { who: 1, mem: 0.2, at: TWO.orange, yaw: -0.95, keys: [{ t: 0, hr: 0.2, hp: 0, brow: 0.5 }, { t: 1.2, d: 0.35, hp: 0.14, hr: 0, ly: -0.6 }, { t: 2.0, d: 0.45, R: [-0.08, -0.03, 0.40], st: 0.12, lean: 0.08 }, { t: 2.06, d: 0.05, grip: 1 }, { t: 2.3, d: 0.45, L: [-0.08, -0.05, 0.40] }, { t: 3.4, d: 0.5, L: [-0.09, -0.13, 0.28], R: [-0.09, -0.13, 0.28], st: 0, lean: 0, hp: 0.24, ly: -1 }], blinks: [0.7, 2.75] }], snd: [[0, "rain", 0.3], [2.6, "paper", 0.7]] },
  { name: "self", why: "a family of four, and orange's own finger on their own face", dur: 3.6, flat: true, cam: { from: [0, 0, 1], to: [0, 0, 0], fov: 30 }, look: outNight, set: () => {},
    sky: fb => { sky(fb, [0x3a2030, 0x4c2a34, 0x5e3638], { horizon: 216 }); }, over: (fb, t) => snapshot(fb, t, { flip: 99, warm: 1, who: 1, point: 0.7 }), snd: [[0, "rain", 0.25]] },
  { name: "blank", why: "they look up from the picture and shake their head: not even their own face", dur: 3.4, cam: { from: [-0.55, 1.1, 2.9], to: [0.72, 1.0, 0.35], ...CLOSE }, look: { ...innLight(0), amb: 0.37 }, around: [[0.7, 1, 0], 3], sky: view(150, 116, 0.55), set: room, live: (r, t) => hearth(r, t),
    cast: [{ who: 1, mem: 0.2, at: TWO.orange, yaw: -0.42, keys: [{ t: 0, hp: 0.2, ly: -1, brow: -0.3 }, { t: 0.95, d: 0.4, hp: 0, ly: 0, brow: -1, mouth: "sad" }, { t: 1.5, d: 0.25, hy: 0.22 }, { t: 1.85, d: 0.3, hy: -0.22 }, { t: 2.2, d: 0.3, hy: 0.18 }, { t: 2.6, d: 0.35, hy: 0, hp: 0.05 }], blinks: [0.75, 2.9] }], snd: [[0, "rain", 0.3]] },
  { name: "copy", why: "the game in one shot: blue's head sinks and orange's follows; blue hops and orange hops, sooner. So blue holds out a hand, and orange takes it: that is why they can go", dur: 9.8, cam: { from: [1.0, 1.2, 5.2], to: [0.02, 0.98, 0.35], fov: 27 }, look: innLight(0), around: [[0, 1, 0], 4.6], sky: view(198, 120, 0.66), set: room, live: (r, t, f) => { hearth(r, t); floorLamp(r, t); clasp(r, f.actors[0].hands[0], f.actors[1].hands[1], 1); },
    cast: [{ who: 0, at: TWO.blue, yaw: 0.42, walks: [{ t0: 5.85, t1: 6.45, from: TWO.blue, to: [-0.40, 0, 0.35], step: 0.2 }], keys: [{ t: 0, hp: 0.04, brow: -0.6, mouth: "flat" }, { t: 0.7, d: 0.45, ly: -1, brow: -1, mouth: "sad", hp: 0.14 }, { t: 1.5, d: 0.7, hr: -0.34, sq: 0.03 }, { t: 3.1, d: 0.3, lx: 0.9, ly: 0, hy: 0.4, hp: 0, brow: 0.9, mouth: "o" }, { t: 3.8, d: 0.35, hr: 0.05, mouth: "smile" }, { t: 5.85, d: 0.35, yaw: 1.57 }, { t: 6.85, d: 0.38, yaw: 0.42 }, { t: 6.95, d: 0.45, L: [0.20, -0.02, 0.27] }, { t: 8.4, d: 0.2, grip: 1, mouth: "grin", brow: 0.6 }, { t: 8.55, d: 0.18, L: [0.21, -0.10, 0.22] }, { t: 8.8, d: 0.3, L: [0.21, -0.06, 0.22] }], hops: [{ t: 4.55, h: 0.2 }], blinks: [1.1, 2.7, 4.2, 5.7, 7.6, 9.4] },
      { who: 1, mem: 0.2, at: TWO.orange, yaw: -0.42, walks: [{ t0: 7.5, t1: 8.0, from: TWO.orange, to: [0.36, 0, 0.35], step: 0.2 }], keys: [{ t: 0, hy: -0.12, brow: -0.4 }, { t: 2.5, d: 0.6, hr: -0.34, brow: 0.2 }, { t: 4.2, d: 0.3, hr: 0.05, brow: 0.5 }, { t: 7.1, d: 0.3, hy: -0.35, hp: 0.16, ly: -1 }, { t: 7.5, d: 0.3, yaw: -1.57, hy: -0.12 }, { t: 7.9, d: 0.3, hp: 0, ly: 0 }, { t: 8.38, d: 0.36, yaw: -0.42 }, { t: 8.35, d: 0.45, R: [0.20, -0.02, 0.27] }, { t: 8.4, d: 0.2, grip: 1 }, { t: 8.55, d: 0.18, R: [0.21, -0.10, 0.22] }, { t: 8.8, d: 0.3, R: [0.21, -0.06, 0.22] }, { t: 9.0, d: 0.35, mouth: "smile", brow: 0.7, hr: 0.06 }], hops: [{ t: 5.0, h: 0.13 }], blinks: [0.4, 3.6, 6.2, 9.5] }],
    snd: [[0, "rain", 0.25]] },
  { name: "tower", why: "where to: seen from the rain, two faces at one lit window. Blue points; orange looks at blue, then where blue is looking", dur: 4.6, cam: { from: [0.25, 1.5, -6.3], to: [0.02, 1.62, -2.4], fov: 27 }, look: { key: [-0.3, 0.6, -0.8], keyC: 0xaebcf0, keyK: 0.5, amb: 0.36, shade: 0x141230, lights: [{ p: [0, 2.5, -1.0], r: 3, k: 0.9, c: 0xffc880 }, { p: [0, 1.5, -3.2], r: 1.9, k: 0.55, c: 0xffd8a0 }] }, around: [[0, 1.5, -2], 2.6], sky: fb => sky(fb, [0x241a2c], {}), set: outside,
    cast: [{ who: 0, at: [0.31, 0.42, -1.85], yaw: 3.0, keys: [{ t: 0, hp: 0.05 }, { t: 1.3, d: 0.4, R: [0.22, 0.27, 0.22], hp: -0.14, hy: -0.12, brow: 0.7, mouth: "o", e: "back" }, { t: 2.5, d: 0.3, mouth: "smile" }, { t: 3.7, d: 0.4, hy: 0.4, mouth: "grin" }], blinks: [0.7, 3.2] }, { who: 1, mem: 0.2, at: [-0.46, 0.42, -1.85], yaw: 3.25, keys: [{ t: 0, hp: 0.05 }, { t: 1.6, d: 0.35, hy: -0.5, lx: -0.6 }, { t: 2.45, d: 0.45, hy: -0.12, lx: 0, hp: -0.16, brow: 0.8 }, { t: 3.2, d: 0.3, mouth: "smile" }], blinks: [1.1, 2.4, 4.0] }],
    over: (fb, t) => { const g = fb.p.slice(); tower(fb, 128, 112, 0.38, 0x2c2a58, 0.8 + 0.2 * Math.sin(t * 2.2)); for (let y = 0; y < fb.h; y++) for (let x = 0; x < fb.w; x++) { const k = y * fb.w + x; if (fb.p[k] !== g[k]) fb.p[k] = y < 48 ? g[k] : mix(g[k], fb.p[k], 0.62); } rain(fb, t, 90, 0.9); }, snd: [[0, "rain", 0.6]] },   // the tower is there in the glass, where blue points
  { name: "away", why: "the first picture again, but there are two of them now, walking the other way", dur: 5.0, cam: { from: [1.6, 1.5, 8.4], to: [1.6, 1.62, 0], fov: 32 }, look: { ...outNight, lights: [outNight.lights[0]] }, around: [[2, 1, 0], 6],
    sky: (fb, t) => { nightSky(fb, t, 40, 146, 0.72, 1, 24); hills(fb, 148, 0x141832, 7, 1, 0x20264a); }, set: r => { r.quad([-9, 0, 5], [9, 0, 5], [9, 0, -4], [-9, 0, -4], stoneRoad); innFront(r); },
    cast: [{ who: 0, at: [2.5, 0, 0.75], yaw: -1.57, walks: [{ t0: 0, t1: 5.2, from: [2.5, 0, 0.75], to: [-1.2, 0, 0.75], step: 0.34 }], keys: [{ t: 0, L: [0.08, -0.12, 0.30], hp: -0.06 }, { t: 2.6, d: 0.4, hy: 0.8, mouth: "smile" }, { t: 3.7, d: 0.4, hy: 0 }] }, { who: 1, at: [3.6, 0, 0.75], yaw: -1.57, walks: [{ t0: 0.2, t1: 5.4, from: [3.6, 0, 0.75], to: [-0.2, 0, 0.75], step: 0.34 }], keys: [{ t: 0, hp: -0.1 }] }],
    live: (r, t, f) => { lantern(r, f.actors[0].hands[0], t); r.look.lights[1] = { p: v.add(f.actors[0].hands[0], [0, -0.1, 0.25]), r: 2.8, k: 1, c: 0xffc478 }; }, over: (fb, t) => rain(fb, t, 24, 0.6), snd: [[0, "rain", 0.15]] },
];
