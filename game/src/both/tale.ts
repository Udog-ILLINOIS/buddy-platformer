// The story, without a word. Orange fell and knows nobody, so they do whatever blue does. Every floor gives them one of the family back.
// At the top orange goes first, and blue copies them. Each part is a few seconds, and any key ends it.
import { World, type Level } from "../sim.ts"; import { Scene, VW, VH } from "../scene.ts"; import { Fb, mix, hash, text, type Col } from "../gfx.ts"; import { INK, PAPER, ease } from "../ui.ts"; import { figure, drawTower } from "../tower.ts"; import { hat } from "./hats.ts"; import type { Pose } from "../hero.ts";
export type Part = "fall" | "f1" | "f2" | "f3" | "f4" | "f5" | "end";
export const LENGTH: Record<Part, number> = { fall: 640, f1: 330, f2: 330, f3: 330, f4: 330, f5: 360, end: 900 };
type Who = "blue" | "mum" | "dad" | "dog" | "me"; const FAMILY: Who[] = ["blue", "mum", "dad", "dog", "me"];
const C: Record<Who, [Col, Col]> = { blue: [0x5aa2c8, 0xf4dcc4], mum: [0xb06ac0, 0xf4dcc4], dad: [0x5a9a60, 0xe8c8a8], dog: [0x9a6a40, 0xe8d0a8], me: [0xf28a3c, 0xf4dcc4] };
/** A head, 10 x 9, as in a thought. known 0: only a grey shape. */
export function head(fb: Fb, w: Who, x: number, y: number, known = 1) {
  const [h, s] = C[w], a = mix(0xb8b0c0, h, known), b = mix(0xb8b0c0, s, known), e = mix(0xb8b0c0, INK, known);
  if (w === "dog") { fb.rect(x + 1, y + 2, 8, 6, a); fb.rect(x, y + 1, 2, 5, mix(a, INK, 0.3)); fb.rect(x + 8, y + 1, 2, 5, mix(a, INK, 0.3)); fb.rect(x + 3, y + 5, 4, 3, b); fb.set(x + 3, y + 3, e); fb.set(x + 6, y + 3, e); fb.rect(x + 4, y + 5, 2, 1, e); return; }
  fb.rect(x + 1, y, 8, 9, a); fb.rect(x, y + 1, 10, 7, a); fb.rect(x + 2, y + 3, 7, 4, b); fb.rect(x + 4, y + 4, 1, 2, e); fb.rect(x + 7, y + 4, 1, 2, e); if (w === "dad") fb.rect(x + 3, y + 6, 6, 2, mix(b, 0x6a4a30, known * 0.9)); if (w === "mum") fb.rect(x + 2, y + 3, 7, 1, mix(b, 0x7a4a30, known));
}
/** Mum and dad: a head taller than the twins. */
export function grown(fb: Fb, w: "mum" | "dad", x: number, foot: number, t: number, o: { hop?: number; up?: boolean; flip?: boolean } = {}) {
  const [h] = C[w], coat = mix(h, INK, 0.45), y = foot - (o.hop ?? 0), br = Math.floor((t + (w === "mum" ? 20 : 0)) / 34) % 2, s = new Fb(20, 28), r = (a: number, b: number, c: number, d: number, k: Col) => s.rect(a + 4, b, c, d, k);
  r(2, 22, 3, 3, INK); r(7, 22, 3, 3, INK); r(1, 12 + br, 10, w === "mum" ? 11 : 10, coat); r(2, 12 + br, 1, 9, mix(coat, 0xffffff, 0.2)); r(1, 11 + br, 10, 1, w === "mum" ? 0xffe0a0 : 0xd06050);
  if (o.up) { r(-1, 5, 2, 8, coat); r(11, 5, 2, 8, coat); r(-1, 4, 2, 2, C[w][1]); r(11, 4, 2, 2, C[w][1]); } else { r(0, 13, 1, 6, mix(coat, INK, 0.3)); r(10, 13, 1, 6, mix(coat, INK, 0.3)); }
  const f = new Fb(12, 11); head(f, w, 1, 1); s.blit(f, 5, 1 + br); fb.blit(s.outlined(INK), Math.round(x) - 10, Math.round(y) - 25, { flip: o.flip });
}
export function dog(fb: Fb, x: number, foot: number, t: number, o: { hop?: number; run?: boolean; flip?: boolean } = {}) {
  const s = new Fb(22, 14), c = C.dog[0], d = mix(c, INK, 0.35), leg = o.run ? Math.floor(t / 4) % 2 : 0; s.rect(4, 6, 10, 5, c); s.rect(4, 10, 2, 3 - leg, d); s.rect(7 + leg, 10, 2, 3, d); s.rect(12, 10, 2, 3 - leg, d); s.rect(2, 4 + (Math.floor(t / 5) % 2), 2, 3, d); s.rect(12, 2, 7, 6, c); s.rect(17, 5, 3, 3, C.dog[1]); s.rect(12, 2, 2, 4, d); s.set(16, 4, INK); s.set(19, 5, INK);
  fb.blit(s.outlined(INK), Math.round(x) - 11, Math.round(foot - (o.hop ?? 0)) - 13, { flip: o.flip });
}
/** The thought over orange's head: the whole family, as far as they know it. */
function thought(fb: Fb, x: number, y: number, k: number, known: (i: number) => number, pop = -1) {
  if (k <= 0) return; const w = Math.round(76 * k), h = Math.round(18 * k), X = Math.round(Math.max(6, Math.min(VW - 6 - w, x - w / 2))); fb.rect(X - 1, y - h, w + 2, h, INK); fb.rect(X, y - h - 1, w, h + 2, INK); fb.rect(X, y - h, w, h, PAPER); fb.disc(x, y + 5, 2, INK); fb.disc(x, y + 5, 1, PAPER); fb.disc(x - 2, y + 10, 1, PAPER);
  if (k >= 1) FAMILY.forEach((q, i) => { const n = known(i), up = i === pop ? Math.round(Math.sin(Math.min(1, n) * Math.PI) * 6) : 0; head(fb, q, X + 5 + i * 14, y - h + 5 - up, n); if (n <= 0 && q !== "dog") text(fb, "?", X + 8 + i * 14, y - h + 6, INK); });
}
const hop = (t: number, at: number, len = 22, high = 12) => t < at || t > at + len ? 0 : Math.sin((t - at) / len * Math.PI) * high;
const go = (t: number, a: number, b: number, x0: number, x1: number) => x0 + (x1 - x0) * Math.max(0, Math.min(1, (t - a) / (b - a)));
/** A twin who is where `at` says: walking when that moves, in the air when they hop. */
function twin(fb: Fb, who: 0 | 1, t: number, at: (t: number) => [number, number], foot: number, mem: number, hats: number[], o: Partial<Pose> = {}, face = 0) {
  const [x, h] = at(t), [px, ph] = at(t - 1), d = x - px, flip = face ? face < 0 : d < 0, move: Pose["move"] = o.move ?? (h > 0 ? (h > ph ? "up" : "down") : Math.abs(d) > 0.2 ? "walk" : "stand");
  figure(fb, t, who, Math.round(x), Math.round(foot - h), { step: Math.floor(t / 4) % 8, mem, ...o, move }, flip); if (hats[who]) hat(fb, hats[who], Math.round(x), Math.round(foot - h) - 15, flip);
}
/** An empty room of each floor, to stand in. */
const rooms = new Map<number, Scene>();
function room(z: number): Fb { let s = rooms.get(z); if (!s) { const m = Array.from({ length: 14 }, (_, r) => r === 0 || r > 10 ? "#".repeat(24) : "#" + ".".repeat(22) + "#"); m[10] = "#P....................Q#"; const l: Level = { id: "tale", name: "", zone: z, duo: "same", map: m }; s = new Scene(); const w = new World(l); s.enter(w); w.man.x = w.bud.x = -400; rooms.set(z, s); } s.tick(); return s.draw(); }
const FOOT = 11 * 16 - 4;
/** The family photo: the people themselves. Those orange knows are in colour, the others grey. k: how many times as big. */
export function picture(fb: Fb, cx: number, y: number, known: (i: number) => number, k = 1) {
  const W = 86, H = 46, s = new Fb(W, H, 0x8ab0c8); s.rect(0, H - 13, W, 13, 0x7a9a70); s.disc(70, 10, 5, 0xffe9b0);
  const put = (i: number, f: (q: Fb) => void) => { const q = new Fb(W, H); f(q); const n = known(i); for (let a = 0; a < q.p.length; a++) if (q.p[a] >= 0) { const c = q.p[a], g = Math.round(((c >> 16) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) * 0.35 + 118); s.p[a] = mix((g << 16) | (g << 8) | g, c, n); } };
  put(2, q => grown(q, "dad", 16, 40, 0)); put(1, q => grown(q, "mum", 66, 40, 0, { flip: true })); put(0, q => figure(q, 20, 0, 27, 41, { glad: true })); put(4, q => figure(q, 20, 1, 43, 41, { glad: true, mem: 1 }, true)); put(3, q => dog(q, 74, 43, 0, { flip: true }));
  const w = W * k, h = H * k, x = Math.round(cx - w / 2); y = Math.round(y); fb.rect(x - 4, y - 4, w + 8, h + 8, INK); fb.rect(x - 3, y - 3, w + 6, h + 6, 0xc8a060); fb.rect(x - 1, y - 1, w + 2, h + 2, 0x6a4a30);
  for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) fb.set(x + a, y + b, s.p[Math.floor(b / k) * W + Math.floor(a / k)]);
}
/** Closer: the part of the picture round (x, y) at twice the size. A cut, not a glide: pixels stay whole. */
function near(fb: Fb, x: number, y: number, z = 2) {
  const c = new Fb(VW, VH); c.copy(fb); const w = VW / z, h = VH / z, x0 = Math.round(Math.max(0, Math.min(VW - w, x - w / 2))), y0 = Math.round(Math.max(0, Math.min(VH - h, y - h / 2))); for (let b = 0; b < VH; b++) for (let a = 0; a < VW; a++) fb.p[b * VW + a] = c.p[(y0 + Math.floor(b / z)) * VW + x0 + Math.floor(a / z)];
}
export interface Cue { at: number; k: string; who?: number }
export const CUES: Record<Part, Cue[]> = {
  fall: [{ at: 96, k: "jump", who: 0 }, { at: 100, k: "jump", who: 1 }, { at: 186, k: "crack" }, { at: 246, k: "thud" }, { at: 330, k: "shrug", who: 1 }, { at: 430, k: "jump", who: 0 }, { at: 430, k: "jump", who: 1 }, { at: 510, k: "jump", who: 0 }, { at: 510, k: "jump", who: 1 }],
  f1: [{ at: 176, k: "memory" }, { at: 236, k: "jump", who: 1 }], f2: [{ at: 176, k: "memory" }, { at: 236, k: "jump", who: 1 }], f3: [{ at: 176, k: "memory" }, { at: 236, k: "jump", who: 1 }], f4: [{ at: 176, k: "memory" }, { at: 236, k: "jump", who: 1 }], f5: [{ at: 176, k: "memory" }, { at: 236, k: "jump", who: 1 }, { at: 262, k: "jump", who: 1 }],
  end: [{ at: 300, k: "jump", who: 1 }, { at: 360, k: "jump", who: 0 }, { at: 470, k: "memory" }, { at: 560, k: "jump", who: 1 }, { at: 566, k: "jump", who: 0 }, { at: 690, k: "memory" }],
};
/** From frame, where to look (-1: the whole picture), and how fast to follow sideways. Close for faces, wide for who is where. */
const beat: [number, number, number, number?][] = [[0, -1, 0], [96, 200, 140], [168, 192, 84], [228, 200, 140], [282, -1, 0]];
const CAM: Record<Part, [number, number, number, number?][]> = {
  fall: [[0, -1, 0], [84, 290, 120], [128, 290, 70], [204, -1, 0], [246, 252, 150], [278, 250, 140], [400, 214, 140], [556, -1, 0]],
  f1: beat, f2: beat, f3: beat, f4: beat, f5: beat, end: [[0, -1, 0], [124, 110, 140], [226, -1, 0], [292, 150, 140], [392, -1, 0], [470, 240, 140], [690, -1, 0]] };
export function draw(fb: Fb, p: Part, t: number, hats: number[]) {
  if (p === "fall") fall(fb, t, hats); else if (p === "end") end(fb, t, hats); else floor(fb, +p[1] - 1, t, hats);
  const cam = CAM[p].filter(c => t >= c[0]).pop(); if (cam && cam[1] >= 0) { const f = cam[3]; near(fb, f ? cam[1] + (t - cam[0]) * f : cam[1], cam[2]); }
  const n = LENGTH[p], k = Math.min(1, t / 14, (n - t) / 14); if (k < 1) fb.rect(0, 0, VW, VH, 0x0a0810, 1 - Math.max(0, Math.round(k * 5) / 5));
}
/** Two children race up the wall of the house; orange falls, wakes, and copies. */
function fall(fb: Fb, t: number, hats: number[]) {
  drawTower(fb, 0, true, false); const G = 181;
  if (t < 270) {   // up the ledges of the house, side by side; the last board breaks under orange
    const L: [number, number, number][] = [[20, 214, 0], [52, 252, 0], [80, 276, 26], [108, 292, 52], [136, 284, 78], [164, 296, 100]], at = (off: number) => (q: number): [number, number] => { q -= off; for (let i = L.length - 1; i > 0; i--) { const [a, x, y] = L[i - 1], [b, X, Y] = L[i]; if (q >= a && q < b) { const k = (q - a) / (b - a); return [x + (X - x) * k - off * 1.5, y + (Y - y) * k + (Y || y ? Math.sin(k * Math.PI) * 8 : 0)]; } } return q >= 164 ? [296 - off * 1.5, 100] : [go(q, -20, 20, 150, 214) - off * 1.5, 0]; };
    for (const [, x, y] of L.slice(2)) fb.rect(x - 14, G - y, 30, 3, INK), fb.rect(x - 13, G - y, 28, 1, 0xc89060);
    const o = at(8); const fell = Math.max(0, t - 188); twin(fb, 0, t, at(0), G, 0, hats, t > 200 ? { look: -1 } : {}, t > 190 ? -1 : 0);
    if (fell && fell < 60) { const y = 100 - fell * fell * 0.03 * 1; figure(fb, t, 1, Math.round(284 - fell * 0.6), Math.round(G - Math.max(0, y)), { move: "down", mem: 1 }, Math.floor(t / 5) % 2 === 0); } else if (!fell) twin(fb, 1, t, o, G, 1, hats);
    if (t > 184 && t < 210) for (let i = 0; i < 6; i++) fb.rect(278 + i * 4, G - 98 + (t - 184) * (1 + hash(i, 1)), 3, 2, 0xc89060);
    if (fell >= 57) figure(fb, t, 1, 250, G, { move: "sit", mem: 0, blink: true }, true);
    if (t > 246 && t < 250) fb.rect(0, 0, VW, VH, 0xffffff, 0.35);
    return;
  }
  // orange wakes: a head full of nobody. Then: whatever blue does
  const b = (q: number): [number, number] => [q < 330 ? go(q, 276, 312, 300, 214) : q < 400 ? 214 : q < 420 ? go(q, 400, 420, 214, 196) : q < 480 ? 196 : q < 500 ? go(q, 480, 500, 196, 214) : q < 560 ? 214 : go(q, 560, 630, 214, 310), hop(q, 430) + hop(q, 510)];
  const o = (q: number): [number, number] => [b(q)[0] + (q < 400 ? 250 - b(q)[0] : 36), hop(q, 430) + hop(q, 510)]; const up = t > 372;
  twin(fb, 0, t, b, G, 0, hats, t < 372 && t > 312 ? { arm: Math.floor(t / 40) % 2 ? "wave" : "none" } : {}, t < 400 && t > 312 ? 1 : 0); twin(fb, 1, t, o, G, 0, hats, up ? {} : { move: "sit", blink: t < 300 }, t < 400 ? -1 : 0);
  if (t > 316 && t < 400) thought(fb, 256, 150, Math.min(1, (t - 316) / 10, (400 - t) / 8), () => 0);
}
/** One of the family comes back. The part they play in it alone gets longer from floor to floor. */
function floor(fb: Fb, n: number, t: number, hats: number[]) {
  fb.copy(room(n)); const k = Math.max(0, Math.min(1, (t - 176) / 24)), known = (i: number) => i < n ? 1 : i === n ? k : 0, mem = (n + k) / 5; picture(fb, VW / 2, 60, known);
  const lead = n * 5, b = (q: number): [number, number] => [q < 90 ? go(q, 10, 74, 60, 150) : go(q, 276 + lead, 330 + lead, 150, 240), hop(q, 252 + lead)], o = (q: number): [number, number] => [q < 90 ? go(q, 10, 74, 100, 190) : go(q, 276, 330, 190, 290 + n * 6), hop(q, 236) + (n === 4 ? hop(q, 262) : 0)];
  twin(fb, 0, t, b, FOOT, 0, hats, {}, t > 90 && t < 276 ? 1 : 0); twin(fb, 1, t, o, FOOT, mem, hats, { glad: k > 0 }, t > 90 && t < 150 ? 1 : 0);
  if (t > 100) thought(fb, o(t)[0] + 6, FOOT - 34, Math.min(1, (t - 100) / 10, Math.max(0, (300 - t) / 8)), known, n);
}
/** The roof. The family is there; orange goes first, and blue does what orange does. */
function end(fb: Fb, t: number, hats: number[]) {
  fb.copy(room(5)); const all = t > 556, h = (d: number) => all && t < 690 ? Math.abs(Math.sin((t - 556 + d) / 11)) * 7 : 0, F = FOOT;
  grown(fb, "dad", go(t, 420, 470, 316, 300), F, t, { hop: h(3), up: t > 200, flip: true }); grown(fb, "mum", go(t, 420, 470, 290, 276), F, t, { hop: h(9), up: t > 200, flip: true }); dog(fb, t < 330 ? 262 : go(t, 330, 380, 262, 236), F, t, { hop: h(5), run: t > 330 && t < 380, flip: true });
  const o = (q: number): [number, number] => [q < 120 ? go(q, 10, 80, 40, 112) : q < 290 ? go(q, 220, 284, 112, 170) : go(q, 400, 450, 170, 214), hop(q, 300) + (q > 556 && q < 690 ? Math.abs(Math.sin((q - 556) / 11)) * 9 : 0)], b = (q: number): [number, number] => { const [x, y] = o(q - 60); return [q < 120 ? go(q, 10, 80, 12, 84) : x - 28, q > 556 ? o(q + 6)[1] : y]; };
  twin(fb, 0, t, b, F, 0, hats, { glad: t > 480 }, t > 120 && t < 280 || t > 520 ? 1 : 0); twin(fb, 1, t, o, F, 1, hats, { glad: t > 300 }, t > 290 && t < 400 ? -1 : t >= 450 ? 1 : 0);
  if (t > 130 && t < 220) thought(fb, 118, F - 34, Math.min(1, (t - 130) / 10, (220 - t) / 8), () => 1);
  if (t > 690) { const k = ease((t - 690) / 30); if (t < 700) fb.rect(0, 0, VW, VH, 0xffffff, 1 - (t - 690) / 10); else { fb.rect(0, 0, VW, VH, INK, 0.55 * k); picture(fb, VW / 2, Math.round(39 + (1 - k) * 40), () => 1, 3); } }
}
