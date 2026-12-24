// The title: the tower itself, cut open like a doll's house. The floors you have reached are lit, and the twins are on yours.
import { Fb, mix, hash, bayer, text, textW, type Col } from "./gfx.ts";
import { hero, HX, HY, type Pose } from "./hero.ts";
import { LOOKS, VW, VH, rich, type HudKeys } from "./scene.ts";
import { sky } from "./cine/film.ts";
import { hills } from "./cine/sets.ts";
import { INK, PAPER, WARM, ease } from "./ui.ts";

const NIGHTS = [0x171431, 0x2a2350, 0x4a3468, 0x85527e, 0xc87a80], DAWN = [0x3a4a86, 0x7a6aa0, 0xc88a9c, 0xf4b08a, 0xffdc9c];
/** The valley of the last film. day: 0 is the first stars, 1 the sun coming up. */
export function valley(fb: Fb, day: number, y: number) {
  const c = (a: Col, b: Col) => mix(a, b, day); sky(fb, NIGHTS.map((n, i) => mix(n, DAWN[i], day)), { stars: Math.round(80 * (1 - day)), horizon: y });
  if (day) { fb.disc(192, y - 22, 34, 0xffe8a8, 0.16); fb.disc(192, y - 22, 25, 0xffe8a8, 0.25); fb.disc(192, y - 22, 16, 0xfff6d4); }
  hills(fb, y - 14, c(0x3a2c5a, 0xa87a98), 7, 1.4); hills(fb, y, c(0x2c244c, 0x7a6a90), 6, 4); hills(fb, y + 16, c(0x1f1c3e, 0x4e4a6a), 5, 2.2);
}
/** "twins", with its twin half a step behind. */
export function logo(fb: Fb, x: number, y: number, k: number) {
  const o = Math.ceil(k / 2); for (const [d, c] of [[o, 0xe07a34], [0, 0xfff0d0]] as const) { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i || j) text(fb, "twins", x + d + i, y + d + j, INK, k); text(fb, "twins", x + d, y + d, c, k); }
}

const CX = 292, FOOT = 190, FH = 22, half = (i: number) => 41 - i * 2, level = (i: number) => FOOT - 1 - i * FH;   // floor i: how wide, and where you stand
export interface Progress { top: number; at: number; done: boolean }        // top: the highest floor seen (-1 = not begun), at: the floor you are on
let still: Fb | null = null, was = "";
function paint(p: Progress): Fb {
  const fb = new Fb(VW, VH, 0); valley(fb, p.done ? 0.8 : 0, 172); hills(fb, FOOT + 1, 0x191430, 1.5, 5, 0x3a2f58); const O = 0x6a5890, S = 0x342b54, SH = 0x261f42;
  for (let j = 0; j < 27; j++) { const w = j / 26 * 37; fb.rect(CX - w - 1, 27 + j, w * 2 + 2, 1, INK); if (j) { fb.rect(CX - w, 27 + j, w * 2, 1, j % 7 === 6 ? 0x4c2838 : 0x7a4048); fb.rect(CX + w * 0.35, 27 + j, w * 0.65, 1, j % 7 === 6 ? 0x5e3040 : 0x9a5450); } }   // the roof
  fb.rect(CX, 14, 1, 14, INK);
  for (let i = 5; i >= 0; i--) {
    const h = half(i), y = level(i) - FH + 1, x = CX - h, w = h * 2, on = i <= p.top, L = LOOKS[i], open = i === 3 || i === 5;
    if (!open || !on) fb.rect(x - 1, y, w + 2, FH, INK); if (!open || !on) fb.rect(x, y, w, FH, S);
    const a = x + 4, b = w - 8, t = y + 1, H = FH - 4;   // the room itself
    if (!on) { for (let q = 0; q < w; q += 9) for (let j = 2; j < FH; j += 5) fb.rect(x + q + ((j / 5) % 2 | 0) * 4, y + j, 1, 4, SH); for (let j = 1; j < FH; j += 5) fb.rect(x, y + j, w, 1, SH); for (const q of [-16, 0, 16]) { fb.rect(CX + q - 3, y + 5, 6, 10, INK); fb.rect(CX + q - 2, y + 6, 4, 8, 0x14122a); } }
    else if (!open) for (let j = 0; j < H; j++) for (let q = 0; q < b; q++) fb.set(a + q, t + j, mix(mix(L.sky[0], L.lamp, 0.12), mix(L.sky[1], L.lamp, 0.3), Math.max(0, Math.min(1, Math.floor(j / H * 4 + bayer(q, j)) / 4))));
    if (on && i === 0) { for (let q = 0; q < b; q += 8) fb.rect(a + q, t, 3, H - 7, 0xa86c50, 0.35); fb.rect(a, t + H - 7, b, 7, 0x6a3f38); fb.rect(a, t + H - 7, b, 1, 0xb87a4a); for (const q of [10, b - 20]) { fb.rect(a + q - 1, t + 2, 12, 10, INK); fb.rect(a + q, t + 3, 10, 8, 0x1e2348); fb.rect(a + q + 5, t + 3, 1, 8, 0xb87a4a); fb.rect(a + q - 2, t + 2, 3, 10, 0xa84a48); fb.rect(a + q + 9, t + 2, 3, 10, 0xa84a48); } }
    if (on && i === 1) { for (let q = 0; q < b; q++) { const e = Math.min(q, b - 1 - q); if (e < 13) fb.rect(a + q, t, 1, H, Math.sin(q * 1.3) > 0 ? 0xa03c48 : 0x74283a); fb.rect(a + q, t, 1, 3 + Math.abs(Math.sin(q / 5)) * 2, 0xa03c48); } fb.rect(a, t, b, 1, 0xd8a050); }
    if (on && i === 4) for (let q = 0; q < 5; q++) { const mx = CX + (q - 2) * 12; for (let j = -6; j <= 6; j++) { const hw = 4 * Math.sqrt(1 - (j / 7) ** 2); fb.rect(mx - hw - 1, t + 8 + j, hw * 2 + 2, 1, 0x9a86e0); fb.rect(mx - hw, t + 8 + j, hw * 2, 1, (j + 9) % 9 < 3 ? 0x8a90d8 : 0x54509a); } }
    if (on && open) { fb.rect(x + 1, y, w - 2, FH, i === 3 ? 0xc4cab4 : 0x5c4c80, i === 3 && !p.done ? 0.12 : 0.18); for (const q of [0, 0.5, 1]) { const cx = Math.round(x + 1 + q * (w - 6)); if (q === 0.5) continue; fb.rect(cx - 1, y, 6, FH, INK); fb.rect(cx, y, 4, FH, S); fb.rect(cx + 3, y, 1, FH, O); } if (i === 3) for (let q = 5; q < w - 6; q += 8) { fb.rect(x + q, level(i) - 4, 5, 4, SH); fb.rect(x + q, level(i) - 4, 5, 1, O); } }
    fb.rect(x - 3, level(i), w + 6, 3, INK); fb.rect(x - 2, level(i), w + 4, 2, on ? L.lip : S); fb.rect(x - 2, level(i), w + 4, 1, on ? L.lipHi : O); if (!open || !on) fb.rect(x + w - 1, y, 1, FH - 1, O);
    if (on && !open) for (let j = -2; j < H + 4; j++) for (let q = 0; q < 14; q++) if (bayer(q, j) < 0.32 * (1 - q / 14)) { fb.blend(x - 2 - q, t + j, L.lamp, 0.2); fb.blend(x + w + 1 + q, t + j, L.lamp, 0.2); }
  }
  fb.rect(CX - 44, 53, 88, 3, INK); fb.rect(CX - 43, 53, 86, 2, 0x5e3040);
  if (p.top < 0) { fb.rect(CX - 8, FOOT - 17, 16, 17, INK); fb.rect(CX - 6, FOOT - 15, 12, 15, 0xb87a4a); fb.rect(CX - 5, FOOT - 14, 10, 14, 0xffd890); for (let q = 0; q < 60; q++) for (let j = 0; j < 7; j++) if (bayer(q, j) < 0.5 * (1 - Math.abs(q - 30) / 30)) fb.blend(CX - 30 + q, FOOT + 1 + j, WARM, 0.3); }   // the door is open
  for (let x = 0; x < VW; x++) for (let q = 0; q < 2 + hash(x, 4) * 3; q++) fb.set(x, FOOT + 1 - q + (Math.abs(x - CX) < 46 ? 3 : 0), 0x191430);
  return fb;
}
const cog = (fb: Fb, cx: number, cy: number, r: number, c: Col, rot: number) => { for (let y = -r - 2; y <= r + 2; y++) for (let x = -r - 2; x <= r + 2; x++) { const d = Math.hypot(x, y), tooth = Math.cos((Math.atan2(y, x) + rot) * 8) > 0.1; if (d < r + (tooth ? 1.2 : -0.4) && (d > r * 0.55 || d < 1.3)) fb.blend(cx + x, cy + y, d > r * 0.55 ? c : INK, 0.85); } };
/** What blue does while nobody plays. Orange does the same, half a second later: that is the whole game. */
const act = (T: number) => { const t = ((T % 760) + 760) % 760, go = (a: number, b: number) => ease((t - a) / (b - a)), x = go(150, 260) - go(500, 610), walk = t > 150 && t < 260 || t > 500 && t < 610, hop = t > 660 && t < 684 ? Math.sin((t - 660) / 24 * Math.PI) * 5 : 0;
  return { x: x * 20, y: hop, flip: t >= 500 && t < 640, move: hop ? "up" as const : walk ? "walk" as const : "stand" as const, step: Math.floor(t / 6) % 6, arm: t > 330 && t < 400 ? "wave" as const : "none" as const }; };
export function drawTower(fb: Fb, p: Progress, t: number, twins = true) {
  const key = `${p.top} ${p.at} ${p.done}`; if (!still || was !== key) { still = paint(p); was = key; } fb.copy(still);
  for (let i = 0; i < 12; i++) if (!p.done && (t + i * 53) % 210 < 26) fb.blend(Math.floor(hash(i, 5) * 240), Math.floor(hash(i, 6) * 80), 0xffffff, 0.7);
  for (let i = 0; i < 8; i++) { const w = Math.round(Math.sin(t / 13 - i * 0.7) * 1.3); fb.rect(CX + 1 + i, 15 + w + (i >> 2), 1, 6 - (i >> 1), i % 4 < 2 ? 0xe0605a : 0xf0b050); }   // the flag has the colours of the kite
  if (p.top >= 2) { const y = level(2) - 10; cog(fb, CX - 22, y + 1, 6, 0x5cae94, t / 90); cog(fb, CX - 9, y - 2, 5, 0x8fdcb0, -t / 75 + 0.3); cog(fb, CX + 20, y, 7, 0x5cae94, t / 110); }
  if (p.top >= 5) { const y = level(5) - 15, f = Math.sin(t / 7) * 0.5; fb.rect(CX + 18, y - 5, 1, 5, INK); fb.disc(CX + 18, y + 3, 9 + f, 0xffd27a, 0.22); fb.rect(CX + 16, y, 5, 7, INK); fb.rect(CX + 17, y + 1, 3, 5, 0xffe9a0); }
  if (p.top >= 3) { const x = 196 + Math.sin(t / 130) * 16, y = 40 + Math.sin(t / 71) * 6; for (let q = -4; q <= 4; q++) fb.rect(x - (4 - Math.abs(q)) * 0.8, y + q, (4 - Math.abs(q)) * 1.6 + 1, 1, q < 0 ? 0xe0605a : 0xf0b050); for (let q = 0; q < 9; q++) fb.set(Math.round(x + Math.sin(t / 18 - q * 0.8) * 1.6), Math.round(y + 5 + q), 0xf4ead8); }   // it was let go, and it is still up there
  if (!twins) return;
  const y = p.top < 0 ? FOOT + 1 : level(p.done ? 5 : p.at), x0 = p.top < 0 ? CX - 88 : CX - 28;
  for (const who of [1, 0] as const) {
    const a = act(t - who * 34), sit = p.done, pose: Pose = { who, move: sit ? "sit" : a.move, step: a.step, arm: sit ? "none" : a.arm, wig: Math.floor(t / 9) % 2, blink: (t + who * 77) % 210 < 6, look: 0, breath: Math.floor((t + who * 30) / 36) % 2, glad: a.arm === "wave" || sit, mem: who ? Math.max(0, p.done ? 1 : p.at / 5) : 0 };
    const x = sit ? CX - 20 + who * 15 : x0 + a.x + who * 15; fb.blit(hero(pose), Math.round(x) - HX, Math.round(y - 14 - (sit ? 0 : a.y)) - HY, { flip: sit ? who === 1 : a.flip });
  }
}
/** The menu is a signpost beside the road. The chosen board sticks out and points at the tower. */
export function signpost(fb: Fb, items: { label: string; value: string; off?: boolean }[], sel: number, t: number, moved: number) {
  const y0 = 82, st = 16, w = Math.max(...items.map(m => textW(m.label) + (m.value ? textW(m.value) + 12 : 0))) + 24, x0 = 24, px = x0 + 40; fb.rect(px - 1, y0 - 6, 8, FOOT + 2 - y0 + 6, INK); fb.rect(px, y0 - 5, 6, FOOT + 1 - y0 + 5, 0x5a3a34); fb.rect(px + 4, y0 - 5, 2, FOOT + 1 - y0 + 5, 0x7a5040);
  items.forEach((m, i) => {
    const on = i === sel, x = x0 + (on ? Math.round(7 * ease(moved / 8)) : 0), y = y0 + i * st, c = on ? 0xf0c488 : m.off ? 0x3e2a34 : 0x6a4238, ink = on ? INK : m.off ? 0x9a8490 : PAPER;
    for (let j = -1; j < 14; j++) { const tip = Math.max(0, 7 - Math.abs(j - 6)); fb.rect(x - 1, y + j, w + tip + 2, 1, INK); if (j >= 0 && j < 13) fb.rect(x, y + j, w + tip, 1, j === 0 ? mix(c, 0xffffff, 0.3) : j === 12 ? mix(c, INK, 0.35) : (j === 4 || j === 9) && !on ? mix(c, INK, 0.1) : c); }
    if (on) text(fb, ">", x + 5 + Math.round(Math.sin(t / 9) * 0.8), y + 4, INK); text(fb, m.label, x + 13, y + 4, ink); if (m.value) text(fb, m.value, x + w - 4 - textW(m.value), y + 4, on ? 0x7a3a30 : m.off ? 0x9a8490 : 0xffb880);
  });
}
/** The tower as a small sign: which floor is this? */
export function towerIcon(fb: Fb, x: number, y: number, at: number, t: number) {
  for (let j = 0; j < 11; j++) fb.rect(x + 12 - j - 1, y + j, j * 2 + 3, 1, INK); for (let j = 1; j < 10; j++) fb.rect(x + 12 - j, y + j + 0, j * 2 + 1, 1, 0x7a4048);
  for (let i = 0; i < 6; i++) { const w = 16 + i, yy = y + 11 + i * 9, z = 5 - i, L = LOOKS[z]; fb.rect(x + 12 - w / 2 - 1, yy, w + 2, 9, INK); fb.rect(x + 12 - w / 2, yy, w, 8, z === at ? L.lipHi : z < at ? mix(L.lip, INK, 0.45) : 0x342b54); if (z === at) { fb.disc(x + 12, yy + 4, 12, L.lipHi, 0.12); fb.rect(x + 12 + w / 2 + 3 + Math.round(Math.sin(t / 12)), yy + 3, 4, 2, PAPER); fb.rect(x + 12 + w / 2 + 2 + Math.round(Math.sin(t / 12)), yy + 2, 1, 4, PAPER); } }
}
export const helpLine = (fb: Fb, s: string, y: number, keys: HudKeys, w: (s: string, k: HudKeys) => number) => rich(fb, s, Math.round((VW - w(s, keys)) / 2), y, keys, 0xb8a8b8);
