// The story: acted out, with one short line at a time under it. Orange fell and knows nobody, so they do whatever blue does. Every floor gives them one of the family back.
// At the top orange goes first, and blue copies them. Each part is a few seconds, and two presses skip it.
import { World, type Level } from "../sim.ts"; import { Scene, VW, VH } from "../scene.ts"; import { Fb, mix, hash, text, textW, type Col } from "../gfx.ts"; import { INK, PAPER, ease } from "../ui.ts"; import { figure, drawTower } from "../tower.ts"; import { hat } from "./hats.ts"; import type { Pose } from "../hero.ts";
export type Part = "fall" | "f1" | "f2" | "f3" | "f4" | "f5" | "end";
export const LENGTH: Record<Part, number> = { fall: 1010, f1: 460, f2: 460, f3: 460, f4: 460, f5: 460, end: 1100 };
export type Who = "blue" | "mum" | "dad" | "dog" | "me"; const FAMILY: Who[] = ["blue", "mum", "dad", "dog", "me"];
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
/** A small thought: who, and what about them. */
function bub(fb: Fb, x: number, y: number, k: number, list: (Who | "?")[]) { if (k <= 0) return; const w = Math.round((list.length * 13 + 7) * k), h = Math.round(17 * k), X = Math.round(x - w / 2); fb.rect(X - 1, y - h, w + 2, h, INK); fb.rect(X, y - h - 1, w, h + 2, INK); fb.rect(X, y - h, w, h, PAPER); fb.disc(x, y + 4, 1, INK); fb.set(x, y + 4, PAPER); if (k >= 1) list.forEach((q, i) => { if (q === "?") text(fb, "?", X + 7 + i * 13, y - h + 5, INK, 1); else head(fb, q, X + 5 + i * 13, y - h + 4); }); }
const rise = (t: number, a: number, b: number) => Math.min(1, (t - a) / 8, (b - t) / 6);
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
  const W = 100, H = 46, s = new Fb(W, H, 0x8ab0c8); s.rect(0, H - 13, W, 13, 0x7a9a70); s.disc(84, 10, 5, 0xffe9b0);
  const put = (i: number, f: (q: Fb) => void) => { const q = new Fb(W, H); f(q); const n = known(i); for (let a = 0; a < q.p.length; a++) if (q.p[a] >= 0) { const c = q.p[a], g = Math.round(((c >> 16) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) * 0.35 + 118); s.p[a] = mix((g << 16) | (g << 8) | g, c, n); } };
  put(2, q => grown(q, "dad", 16, 40, 0)); put(1, q => grown(q, "mum", 63, 40, 0, { flip: true })); put(0, q => figure(q, 20, 0, 27, 41, { glad: true })); put(4, q => figure(q, 20, 1, 43, 41, { glad: true, mem: 1 }, true)); put(3, q => dog(q, 86, 43, 0, { flip: true }));
  const w = W * k, h = H * k, x = Math.round(cx - w / 2); y = Math.round(y); fb.rect(x - 4, y - 4, w + 8, h + 8, INK); fb.rect(x - 3, y - 3, w + 6, h + 6, 0xc8a060); fb.rect(x - 1, y - 1, w + 2, h + 2, 0x6a4a30);
  for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) fb.set(x + a, y + b, s.p[Math.floor(b / k) * W + Math.floor(a / k)]);
}
/** Closer: the part of the picture round (x, y) at twice the size. A cut, not a glide: pixels stay whole. */
function near(fb: Fb, x: number, y: number, z = 2) {
  const c = new Fb(VW, VH); c.copy(fb); const w = VW / z, h = VH / z, x0 = Math.round(Math.max(0, Math.min(VW - w, x - w / 2))), y0 = Math.round(Math.max(0, Math.min(VH - h, y - h / 2))); for (let b = 0; b < VH; b++) for (let a = 0; a < VW; a++) fb.p[b * VW + a] = c.p[(y0 + Math.floor(b / z)) * VW + x0 + Math.floor(a / z)];
}
export interface Cue { at: number; k: string; who?: number }
const BACK: Cue[] = [{ at: 74, k: "reveal" }, { at: 322, k: "memory" }, { at: 344, k: "jump", who: 1 }, { at: 360, k: "jump", who: 0 }];
export const CUES: Record<Part, Cue[]> = {
  fall: [{ at: 162, k: "jump", who: 0 }, { at: 170, k: "jump", who: 1 }, { at: 218, k: "jump", who: 0 }, { at: 226, k: "jump", who: 1 }, { at: 246, k: "jump", who: 0 }, { at: 254, k: "jump", who: 1 }, { at: 292, k: "crumble" }, { at: 362, k: "thud" }, { at: 512, k: "shrug", who: 1 }, { at: 662, k: "jump", who: 0 }, { at: 662, k: "jump", who: 1 }, { at: 694, k: "jump", who: 0 }, { at: 694, k: "jump", who: 1 }, { at: 750, k: "jump", who: 0 }, { at: 750, k: "jump", who: 1 }, { at: 782, k: "jump", who: 0 }, { at: 782, k: "jump", who: 1 }, { at: 844, k: "memory" }],
  f1: BACK, f2: BACK, f3: BACK, f4: BACK, f5: BACK,
  end: [{ at: 300, k: "jump", who: 1 }, { at: 360, k: "jump", who: 0 }, { at: 478, k: "memory" }, { at: 486, k: "jump", who: 1 }, { at: 546, k: "jump", who: 0 }, { at: 655, k: "jump", who: 1 }, { at: 690, k: "jump", who: 0 }, { at: 790, k: "shut" }, { at: 800, k: "memory" }],
};
/** From frame, where to look (-1: the whole picture), and how fast to follow sideways. Close for faces, wide for who is where. */
const CAM: Record<Part, [number, number, number, number?][]> = {
  fall: [[0, -1, 0], [12, 270, 150], [96, -1, 0], [194, 290, 120], [238, 290, 70], [310, -1, 0], [372, 262, 150], [920, -1, 0]], f1: [], f2: [], f3: [], f4: [], f5: [],
  end: [[0, -1, 0], [60, 60, 150], [124, 110, 140], [226, -1, 0], [292, 156, 140], [392, 230, 140], [790, -1, 0]] };
/** What they say: from, to, who, the line. One line at a time, long enough to read, always about what is on the screen. */
export const LINES: Record<Part, [number, number, Who, string][]> = {
  fall: [[14, 104, "blue", "Mum and Dad are on the roof!"], [110, 200, "me", "Race you to the top!"], [296, 366, "blue", "Orange!"], [440, 506, "blue", "Are you all right?"], [512, 578, "me", "Who are you?"], [584, 658, "blue", "I'm Blue. I'm your twin!"], [664, 822, "blue", "They forgot me. But they copy everything I do!"], [832, 990, "blue", "Come on. Let's find our family."]],
  f1: [[12, 74, "me", "I know this place."], [84, 292, "me", "We climbed on each other to get the biscuits."], [304, 416, "me", "You're Blue. You're my twin!"]],
  f2: [[12, 74, "me", "I was on this stage."], [84, 292, "me", "Somebody clapped louder than anyone."], [304, 416, "me", "Mum! I remember Mum!"]],
  f3: [[12, 74, "me", "I know this clock."], [84, 292, "me", "Somebody lifted me up to set it."], [304, 416, "me", "Dad! I remember Dad!"]],
  f4: [[12, 74, "me", "I hear barking."], [84, 292, "me", "Somebody always stole my hat."], [304, 416, "me", "Our dog! I remember our dog!"]],
  f5: [[12, 74, "me", "Who is that?"], [84, 292, "me", "They copy everything I do."], [304, 416, "me", "It's me. I'm Orange!"]],
  end: [[20, 118, "mum", "There you are!"], [128, 222, "me", "I remember all of you."], [224, 292, "dad", "What took you so long?"], [300, 392, "blue", "Now I do what you do!"], [410, 476, "me", "My hat!"], [524, 610, "mum", "We missed you."], [650, 712, "dad", "Up you go!"], [718, 788, "blue", "Everybody smile!"]] };
function say(fb: Fb, p: Part, t: number) {
  const l = LINES[p].find(q => t >= q[0] && t < q[1]); if (l) line(fb, l[2], l[3], 187);
}
/** One line, with the face of whoever says it. */
export function line(fb: Fb, who: Who, s: string, y: number, mid = VW / 2) {
  const w = textW(s) + 24, x = Math.round(mid - w / 2); fb.rect(x - 1, y, w + 2, 15, INK); fb.rect(x, y - 1, w, 17, INK); head(fb, who, x + 4, y + 3); text(fb, s, x + 19, y + 4, mix(C[who][0], 0xffffff, 0.45), 1);
}
export function draw(fb: Fb, p: Part, t: number, hats: number[]) {
  if (p === "fall") fall(fb, t, hats); else if (p === "end") end(fb, t, hats); else floor(fb, +p[1] - 1, t, hats);
  const cam = CAM[p].filter(c => t >= c[0]).pop(); if (cam && cam[1] >= 0) { const f = cam[3]; near(fb, f ? cam[1] + (t - cam[0]) * f : cam[1], cam[2]); }
  say(fb, p, t);
  const n = LENGTH[p], k = Math.min(1, t / 14, (n - t) / 14); if (k < 1) fb.rect(0, 0, VW, VH, 0x0a0810, 1 - Math.max(0, Math.round(k * 5) / 5));
}
/** They race up the wall of the house; orange falls, wakes, knows nobody, and does what blue does. */
function fall(fb: Fb, t: number, hats: number[]) {
  const out = t; t -= 110;   // first they come out of the house: the three rooms before this were inside it
  drawTower(fb, 0, true, false); grown(fb, "mum", 299, 61, t, { up: t < 180 && Math.floor(t / 12) % 2 === 0, flip: true }); grown(fb, "dad", 327, 61, t, { up: t < 180 && Math.floor(t / 15) % 2 === 0, flip: true }); const G = 181, L: [number, number, number][] = [[20, 214, 0], [52, 252, 0], [80, 276, 26], [108, 292, 52], [136, 284, 78], [164, 298, 100]], broke = t > 184;
  L.slice(2).forEach(([, x, y], i) => { const w = i === 3 && broke ? 14 : 30, X = i === 3 && broke ? x + 2 : x - 14; fb.rect(X, G - y, w, 3, INK); fb.rect(X + 1, G - y, w - 2, 1, 0xe0a868); });
  const run = (off: number) => (q: number): [number, number] => { q -= off; for (let i = L.length - 1; i > 0; i--) { const [a, x, y] = L[i - 1], [b, X, Y] = L[i]; if (q >= a && q < b) { const k = (q - a) / (b - a); return [x + (X - x) * k - off * 1.5, y + (Y - y) * k + (Y || y ? Math.sin(k * Math.PI) * 8 : 0)]; } } return q >= 164 ? [298 - off * 1.5, 100] : [go(q, -20, 20, 150, 214) - off * 1.5, 0]; };
  if (t < 0) { twin(fb, 0, out, q => [go(q, 4, 88, 317, 182), 0], G, 1, hats, {}, out > 88 ? 1 : 0); if (out > 12) twin(fb, 1, out, q => [q < 88 ? go(q, 12, 88, 317, 200) : go(q, 88, 106, 200, 157), 0], G, 1, hats, {}, out > 106 ? 1 : 0); return; }
  if (t < 300) {
    twin(fb, 0, t, run(0), G, 0, hats, t > 190 ? { glad: false } : {}, t > 190 ? -1 : 0);
    const d = t - 184; if (d < 0) twin(fb, 1, t, run(8), G, 1, hats); else { const y = Math.max(0, 100 - Math.max(0, d - 14) ** 2 * 0.035), on = y > 0; figure(fb, t, 1, Math.round(286 - Math.min(d, 68) * 0.5), Math.round(G - y), { move: on ? "down" : "sit", blink: !on, mem: 0 }, on ? Math.floor(t / 6) % 2 === 0 : true); }
    if (broke && t < 230) for (let i = 0; i < 8; i++) { const e = t - 184; fb.rect(286 + i * 2 - 4 + Math.round(e * (hash(i, 2) - 0.5) * 0.7), Math.round(G - 100 + e * e * 0.04 + e * hash(i, 1) * 0.4), 3, 2, 0xe0a868); }
    if (t >= 252 && t < 268) for (let i = 0; i < 6; i++) fb.rect(252 + (i < 3 ? -1 : 1) * (4 + (t - 252) * (0.4 + (i % 3) * 0.2)), G - 2 - (i % 3), 2, 2, 0xe8c8b0, 1 - (t - 252) / 16);
    return;
  }
  const hops = (q: number) => hop(q, 552) + hop(q, 584) + hop(q, 640) + hop(q, 672);
  const b = (q: number): [number, number] => [q < 332 ? go(q, 300, 328, 306, 280) : q < 470 ? 280 : q < 492 ? go(q, 470, 492, 280, 298) : q < 512 ? 298 : q < 534 ? go(q, 512, 534, 298, 280) : q < 810 ? 280 : go(q, 810, 870, 280, 317), hops(q)];
  const o = (q: number): [number, number] => [q < 810 ? 252 + b(q)[0] - 280 + (q < 470 ? 280 - b(q)[0] : 0) : go(q, 810, 880, 252, 312), hops(q)];
  if (t < 872) twin(fb, 0, t, b, G, 0, hats, t > 344 && t < 392 ? { arm: "wave" } : {}, t > 332 && t < 470 || t > 540 && t < 810 ? -1 : 0); if (t < 882) twin(fb, 1, t, o, G, 0, hats, t < 404 ? { move: "sit", blink: t < 330 } : {}, t < 470 || t > 540 && t < 810 ? 1 : 0);
  bub(fb, 256, 156, rise(t, 400, 462), ["blue", "?"]); bub(fb, 280, 156, rise(t, 726, 806), ["mum", "dad", "dog"]);
}
/** A place reminds orange of somebody: the same room, long ago. Each one is a different thing they used to do. */
function floor(fb: Fb, n: number, t: number, hats: number[]) {
  fb.copy(room(n)); const F = FOOT, S = 74, E = 300, X = VW / 2;
  if (t >= S && t < E) { memory(fb, n, t - S, F); const c = new Fb(VW, VH); c.copy(fb); near(c, X, 136); for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) { const p = c.p[y * VW + x], g = ((p >> 16) * 0.3 + ((p >> 8) & 255) * 0.59 + (p & 255) * 0.11) / 255, d = Math.max(Math.abs(x - 192) - 178, Math.abs(y - 108) - 94), w = d > 0 ? Math.min(1, d / 10) : 0; fb.p[y * VW + x] = mix(mix(p, mix(0x4a2c20, 0xffeec8, Math.min(1, g * 1.25)), 0.42), 0xfff0d0, Math.round(w * 4) / 4); } const f = Math.min(t - S, E - t); if (f < 8) fb.rect(0, 0, VW, VH, 0xfff0d0, 1 - f / 8); return; }
  const k = Math.max(0, Math.min(1, (t - E - 20) / 18)), known = (i: number) => i < n ? 1 : i === n ? k : 0, mem = (n + k) / 5, late = Math.max(0, 14 - n * 3);
  const o = (q: number): [number, number] => [q < E ? go(q, 6, 66, 90, 192) : go(q, E + 92, E + 150, 192, 330), hop(q, E + 44) + (n > 2 ? hop(q, E + 68, 18, 9) : 0)], b = (q: number): [number, number] => [q < E ? go(q, 6, 66, 62, 164) : go(q, E + 92 + late, E + 150 + late, 164, 300), hop(q, E + 44 + 16)];
  twin(fb, 0, t, b, F, 0, hats, {}, t < E + 92 ? 1 : 0); twin(fb, 1, t, o, F, mem, hats, { glad: k > 0 }, t < E + 92 ? 1 : 0); if (t >= E) { thought(fb, 198, F - 34, Math.min(1, (t - E) / 8, (E + 92 - t) / 8), known, n); if (t < E + 92) near(fb, 192, 136); }
}
const kid = (fb: Fb, who: 0 | 1, t: number, at: (t: number) => [number, number], F: number, o: Partial<Pose> = {}, face = 0) => twin(fb, who, t, at, F, 1, [0, 0], { glad: true, ...o }, face);
/** What they remember. t from 0 to 226. */
function memory(fb: Fb, n: number, t: number, F: number) {
  if (n === 0) {   // the inn: the biscuit tin is too high for one of them
    fb.rect(206, F - 46, 40, 3, INK); fb.rect(207, F - 46, 38, 1, 0xe0a868); const got = t > 150; if (!got) { fb.rect(218, F - 56, 12, 10, INK); fb.rect(219, F - 55, 10, 8, 0xd86050); fb.rect(219, F - 55, 10, 2, 0xffd890); }
    const o = (q: number): [number, number] => q < 60 ? [q < 34 ? go(q, 0, 34, 170, 196) : 196, hop(q, 38, 18, 14)] : q < 84 ? [go(q, 60, 84, 196, 218), 14 * Math.min(1, (q - 60) / 24) + hop(q, 60, 24, 14)] : q < 176 ? [218, 14 + hop(q, 128, 26, 18)] : [go(q, 176, 192, 218, 238), Math.max(0, 14 - (q - 176) * 0.9)];
    kid(fb, 0, t, q => [go(q, 0, 40, 200, 218), 0], F, {}, 1); kid(fb, 1, t, o, F, {}, 1); if (got) { const [x, h] = o(t), y = F - h - 25; fb.rect(x - 1, y, 12, 10, INK); fb.rect(x, y + 1, 10, 8, 0xd86050); fb.rect(x, y + 1, 10, 2, 0xffd890); }
  } else if (n === 1) {   // the theatre: orange on the stage, mum the only one there, and she claps
    fb.rect(150, F - 12, 54, 12, INK); fb.rect(151, F - 12, 52, 2, 0xe0a868); fb.rect(151, F - 9, 52, 9, 0x8a4a40); const clap = t > 110; kid(fb, 1, t, q => [go(q, 0, 50, 154, 178), 12 + hop(q, 60, 24, 14) + hop(q, 88, 24, 18)], F, t > 120 && t < 160 ? { move: "crouch" } : {}, 1);
    grown(fb, "mum", 236, F, t, { up: clap && Math.floor(t / 7) % 2 === 0, hop: clap ? Math.abs(Math.sin(t / 9)) * 3 : 0, flip: true }); if (clap) for (let i = 0; i < 5; i++) { const q = (t - 110 + i * 19) % 90; heart(fb, 226 - q * 0.35 + i * 3, F - 26 - q * 0.45); }
  } else if (n === 2) {   // the clock: dad lifts them up to it
    const up = (q: number) => 21 * ease((q - 70) / 40); const cx = 226, cy = F - 40; fb.rect(cx - 9, cy, 18, 40, INK); fb.rect(cx - 8, cy, 16, 39, 0x6a4430); fb.rect(cx - 4, cy + 16, 8, 18, 0x2c1a28); fb.rect(cx - 1 + Math.round(Math.sin(t / 14) * 2), cy + 17, 2, 12, 0xf4c860); fb.disc(cx, cy, 14, INK); fb.disc(cx, cy, 12, 0xf4e8c8); const a = t > 124 ? (t - 124) / 12 : 0; fb.line(cx, cy, Math.round(cx + Math.sin(a) * 9), Math.round(cy - Math.cos(a) * 9), INK); fb.line(cx, cy, Math.round(cx + Math.sin(a / 6 + 2) * 5), Math.round(cy - Math.cos(a / 6 + 2) * 5), INK);
    grown(fb, "dad", go(t, 0, 50, 250, 200), F, t, { up: t > 66, flip: t < 54 }); kid(fb, 1, t, q => [q < 70 ? go(q, 20, 56, 160, 182) : 182 + 13 * ease((q - 70) / 14), up(q) + (q > 124 ? Math.abs(Math.sin((q - 124) / 10)) * 3 : 0)], F, {}, 1);
  } else if (n === 3) {   // the terrace: the dog has the hat
    const x = (q: number) => 192 + Math.sin(q / 19) * 66, dir = Math.cos(t / 19) > 0; kid(fb, 0, t, q => [x(q - 27), 0], F); kid(fb, 1, t, q => [x(q - 15), Math.abs(Math.sin(q / 14)) * 4], F, {}, 0);
    dog(fb, x(t), F, t, { run: true, flip: !dir, hop: Math.abs(Math.sin(t / 5)) * 2 }); redHat(fb, x(t) + (dir ? 11 : -16), F - 9);
  } else {   // the mirrors: that is me
    fb.rect(206, F - 40, 32, 40, 0xc8a060); fb.rect(208, F - 38, 28, 38, 0x9fb0e0); fb.rect(208, F - 38, 28, 3, 0xd8e4ff); const k = Math.min(1, Math.max(0, (t - 70) / 40)), at = (q: number): [number, number] => [go(q, 0, 50, 150, 184), hop(q, 124) + hop(q, 156) + hop(q, 188)], [x, h] = at(t), r = new Fb(VW, VH);
    figure(r, t, 1, Math.round(406 - x), Math.round(F - h), { glad: t > 110, mem: 1, move: h > 0 ? "up" : t < 50 ? "walk" : "stand", step: Math.floor(t / 4) % 8 }, true); for (let y = F - 38; y < F; y++) for (let c = 208; c < 236; c++) { const v = r.p[y * VW + c]; if (v >= 0) fb.p[y * VW + c] = mix(0x8088a8, v, 0.15 + 0.75 * k); }
    kid(fb, 1, t, at, F, { glad: t > 110, mem: 0.4 + 0.6 * k }, 1);
  }
}
function heart(fb: Fb, x: number, y: number) { x = Math.round(x); y = Math.round(y); fb.rect(x - 2, y - 1, 2, 2, 0xff8a90); fb.rect(x + 1, y - 1, 2, 2, 0xff8a90); fb.rect(x - 2, y, 5, 2, 0xff8a90); fb.rect(x - 1, y + 2, 3, 1, 0xff8a90); fb.set(x, y + 3, 0xff8a90); }
function redHat(fb: Fb, x: number, y: number) { x = Math.round(x); y = Math.round(y); fb.rect(x - 1, y - 1, 8, 6, INK); fb.rect(x, y, 6, 3, 0xe05050); fb.rect(x, y + 3, 6, 1, 0xfff0d0); }
/** The roof. They wait to take the picture. Orange goes first now, and blue does what orange does; then each memory comes true: the dog's hat, mum's hearts, dad's arms. */
function end(fb: Fb, t: number, hats: number[]) {
  fb.copy(room(5)); const F = FOOT, all = t > 716, h = (d: number) => all && t < 790 ? Math.abs(Math.sin((t - 716 + d) / 11)) * 7 : 0;
  for (const d of [-4, 0, 4]) fb.line(158, F - 14, 158 + d, F, INK); fb.rect(152, F - 22, 12, 9, INK); fb.rect(153, F - 21, 10, 7, 0x6a5a70); fb.rect(163, F - 20, 3, 5, 0x9ab8d8);   // the camera on its legs
  const lift = 22 * ease((t - 652) / 30), dadX = go(t, 606, 644, 322, 238), clap = t > 520 && t < 610;
  grown(fb, "mum", 286, F, t, { hop: h(9) + (clap ? Math.abs(Math.sin(t / 9)) * 3 : 0), up: t > 200 && t < 420 || clap && Math.floor(t / 7) % 2 === 0 || all, flip: true });
  const gave = t > 478, dogX = t < 330 ? 262 : t < 500 ? go(t, 330, 380, 262, 244) : go(t, 500, 530, 244, 262); dog(fb, dogX, F, t, { hop: h(5), run: t > 330 && t < 380 || t > 500 && t < 530, flip: true }); if (t > 326 && !gave) redHat(fb, dogX - 15, F - 9);
  const o = (q: number): [number, number] => [q < 120 ? go(q, 10, 80, 40, 112) : q < 290 ? go(q, 220, 284, 112, 176) : q < 644 ? go(q, 400, 440, 176, 218) : go(q, 652, 668, 218, 238), hop(q, 300) + hop(q, 486, 20, 9) + (q > 652 ? 22 * ease((q - 652) / 30) + (q > 716 && q < 790 ? Math.abs(Math.sin((q - 716 + 3) / 11)) * 7 : 0) : 0)];
  const b = (q: number): [number, number] => { const [x, y] = o(Math.min(q - 60, 600)); return [q < 120 ? go(q, 10, 80, 12, 84) : x - 28 + go(q, 510, 524, 0, 6), q > 690 && q < 790 ? Math.abs(Math.sin((q - 690) / 10)) * 11 : q > 560 ? 0 : y]; };
  grown(fb, "dad", dadX, F, t, { up: t > 200 && t < 420 || t > 640, flip: true, hop: h(3) }); void lift;
  twin(fb, 0, t, b, F, 0, hats, { glad: t > 480 }, t > 120 && t < 280 || t > 520 ? 1 : 0); twin(fb, 1, t, o, F, 1, gave ? [hats[0], 0] : hats, { glad: t > 300 }, t > 290 && t < 400 ? -1 : t >= 440 ? 1 : 0); if (gave) { const [x, y] = o(t); redHat(fb, x - 3, F - y - 18); }
  if (clap) for (let i = 0; i < 5; i++) { const q = (t - 520 + i * 19) % 90; heart(fb, 278 - q * 0.6 + i * 2, F - 26 - Math.sin(q / 90 * Math.PI) * 14); }
  if (t > 130 && t < 220) thought(fb, 118, F - 34, Math.min(1, (t - 130) / 10, (220 - t) / 8), () => 1);
  if (t > 790) { const k = ease((t - 790) / 30); if (t < 800) fb.rect(0, 0, VW, VH, 0xffffff, 1 - (t - 790) / 10); else { fb.rect(0, 0, VW, VH, INK, 0.55 * k); picture(fb, VW / 2, Math.round(39 + (1 - k) * 40), () => 1, 3); if (t > 890) text(fb, "The end", VW / 2 - textW("The end") / 2, 194, 0xfff0d0); } }
}
