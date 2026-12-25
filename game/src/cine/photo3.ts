// The photograph, held close: the twins waving the same wave, and on the back a promise in one of their hands.
import { Fb, mix, bayer, hash, text, textW } from "../gfx.ts";
import { R3, type V } from "./r3.ts";
import { Actor, GROWN, REST } from "./actor.ts";
import { ease } from "./film.ts";
import { building } from "../building.ts";

const PW = 168, PH = 112; let front: Fb | null = null, back: Fb | null = null, front2: Fb | null = null, back2: Fb | null = null;
function makeFront(): Fb {
  const f = new Fb(PW, PH, 0); for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) f.p[y * PW + x] = [0x9fc4cc, 0xc4d4c4, 0xf0dcb0, 0xf8d098][Math.max(0, Math.min(3, Math.floor(y / 78 * 4 + (bayer(x, y) - 0.5) * 0.7)))];
  for (let x = 0; x < PW; x++) { const h = 74 - Math.sin(x / 31) * 5 - Math.sin(x / 11) * 1.5; f.rect(x, h, 1, PH, 0x8aa878); f.rect(x, h + 8 + Math.sin(x / 17) * 2, 1, PH, 0x7a9868); }
  building(f, 84, 78, 0.48, { c: 0xa88878, edge: 0xc8a890, side: 1, lamp: 0.8, glow: 0xffe9a0 });
  const r = new R3(PW, PH); r.aim({ from: [0, 1.05, 4.5], to: [0, 1.0, 0], fov: 27 }); r.begin({ key: [-0.6, 0.8, 0.7], keyC: 0xfff0d0, keyK: 0.9, amb: 0.42, shade: 0x5a3a48, lights: [] }, [0, 0.7, 0], 1.8);
  const up: V = [0.2, 0.30, 0.1]; const both = ([0, 1] as const).map(w => { const a = new Actor(w, w); a.set({ ...REST, p: [w ? 0.36 : -0.36, 0, 0.25], yaw: w ? -0.18 : 0.18, [w ? "L" : "R"]: up, hr: w ? -0.1 : 0.1, mouth: "grin", open: 0.05 }, 0); a.draw(r); return a; }); for (const w of [0, 1] as const) { const a = new Actor(w, 0, GROWN[w]); a.set({ ...REST, p: [w ? 1.02 : -1.02, 0, -0.35], yaw: w ? -0.3 : 0.3, hy: w ? -0.15 : 0.15, hp: 0.12, mouth: "smile" }, 0); a.draw(r); both.push(a); } r.shade(f, 0x3a2430); for (const a of both) a.face(r, f);
  for (let i = 0; i < f.p.length; i++) f.p[i] = mix(f.p[i], 0xd8a878, 0.2); return f;
}
/** The new one, for the frame beside the old: the four of them at the top, under the lamp, arms round each other. */
function makeFront2(): Fb {
  const f = new Fb(PW, PH, 0); for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) f.p[y * PW + x] = [0x4a4684, 0x8a5c94, 0xd08088, 0xf4b080, 0xfcd8a0][Math.max(0, Math.min(4, Math.floor(y / 88 * 5 + (bayer(x, y) - 0.5) * 0.7)))];
  for (let x = 0; x < PW; x++) { const h = 80 - Math.sin(x / 27) * 4 - Math.sin(x / 9); f.rect(x, h, 1, PH, 0x8a6a94); } f.rect(0, 92, PW, PH, 0x7a6a8c); f.rect(0, 92, PW, 1, 0xa89ab4);
  f.disc(84, 13, 22, 0xffe0a0, 0.2); f.disc(84, 13, 13, 0xffe0a0, 0.3); f.rect(83, 22, 3, 70, 0x4a3a60); f.rect(79, 7, 11, 14, 0x4a3a60); f.rect(81, 9, 7, 10, 0xfff0c0); for (let q = 0; q < 6; q++) f.rect(78 + q, 6 - q, 13 - q * 2, 1, 0x4a3a60); f.rect(78, 21, 13, 2, 0x4a3a60);
  const r = new R3(PW, PH); r.aim({ from: [0, 1.05, 4.5], to: [0, 1.0, 0], fov: 27 }); r.begin({ key: [-0.4, 0.8, 0.8], keyC: 0xfff0d0, keyK: 0.9, amb: 0.45, shade: 0x5a3a58, lights: [] }, [0, 0.7, 0], 1.8);
  const all: Actor[] = []; for (const w of [0, 1] as const) { const a = new Actor(w, 1, GROWN[w]); a.set({ ...REST, p: [w ? 0.92 : -0.92, 0, -0.3], yaw: w ? -0.35 : 0.35, hy: w ? -0.1 : 0.1, hp: 0.1, [w ? "R" : "L"]: [0.3, -0.06, 0.24], mouth: "grin", open: 0.05 }, 0); a.draw(r); all.push(a); }
  for (const w of [0, 1] as const) { const a = new Actor(w, 1); a.set({ ...REST, p: [w ? 0.33 : -0.33, 0, 0.25], yaw: w ? -0.12 : 0.12, hr: w ? 0.13 : -0.13, [w ? "L" : "R"]: [0.2, 0.3, 0.1], mouth: "grin", open: w ? 0.05 : 1 }, 0); a.draw(r); all.push(a); }
  r.shade(f, 0x3a2430); for (const a of all) a.face(r, f); for (let i = 0; i < f.p.length; i++) f.p[i] = mix(f.p[i], 0xe8b888, 0.1); return f;
}
function paper(c: number, sh: number): Fb { const f = new Fb(PW, PH, c); for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) if (hash(x >> 1, y >> 1, 4) > 0.95) f.set(x, y, sh); return f; }
function makeBack2(): Fb { const f = paper(0xf4e8cc, 0xe8d8b8); hand(f, "found you.", 18, 26, 0xb0541c); hand(f, "found you", 42, 58, 0x2e4478); hand(f, "too.", 98, 78, 0x2e4478); return f; }
/** Handwriting: the game's letters, leaning and a little uneven, as someone young would write. */
export function hand(fb: Fb, s: string, x: number, y: number, c: number, upto = 99, k = 2) { [...s].slice(0, upto).forEach((ch, i) => { text(fb, ch, x, y + Math.round((hash(i, 3) - 0.5) * 3), c, k); x += textW(ch, k) + k; }); return x; }
function makeBack(): Fb {
  const f = new Fb(PW, PH, 0xead9b8); for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) if (hash(x >> 1, y >> 1, 4) > 0.93) f.set(x, y, 0xdcc8a4); for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) for (let q = 0; q < 12; q++) f.rect(x ? PW - 12 + q : 0, y ? PH - 1 - (q) : q, 12 - q, 1, 0xd0b88e);
  const ink = 0x7a3c20; hand(f, "if we", 20, 14, ink); hand(f, "get lost,", 34, 31, ink); hand(f, "meet me at", 20, 50, ink); hand(f, "the top", 50, 67, ink); return f;
}
const ANSWER = "i'm here", AX = 50, AY = 90;
/** When each letter of the answer is written, from the first touch of the pencil. */
export const WRITE = [...ANSWER].map((c, i) => c === " " ? -1 : i * 0.3).filter(q => q >= 0);
export const photoFront = () => (front ??= makeFront()), photoBack = () => (back ??= makeBack()), newFront = () => (front2 ??= makeFront2()), newBack = () => (back2 ??= makeBack2());
/** The photo in two hands; at `flip` it turns over. */
export function snapshot(fb: Fb, t: number, o: { flip: number; warm?: number; write?: number; who?: 0 | 1; point?: number; by?: 0 | 1; fresh?: boolean; rise?: boolean }) {
  const F = o.fresh ? newFront() : photoFront(), B = o.fresh ? newBack() : photoBack(), k = ease((t - o.flip) / 0.55), ang = k * Math.PI, side = o.flip < 0 ? -1 : Math.cos(ang), S = side > 0 ? F : B, w = Math.max(2, Math.round((PW + 14) * Math.abs(side))), H = PH + 14, cx = 192, cy = Math.round(100 + Math.sin(t * 1.3) * 1.3 + Math.sin(t * 3.1) * 0.9 - Math.sin(k * Math.PI) * 9 + (o.rise ? (1 - ease(t / 0.8)) * 170 : 0)), y0 = cy - H / 2;
  const skew = Math.sin(ang) * 0.09;
  const reach = o.point === undefined ? 0 : ease((t - o.point) / 0.5) * (1 - ease((t - o.point - 1.9) / 0.5)), hold = (behind: boolean) => { for (const s of [-1, 1]) if (!(s > 0 && reach > 0)) holder(fb, cx + s * (w / 2), cy + 30, s, o.warm === undefined, o.who ?? 0, behind, 2.2 * Math.sin(t * 2.6 + s)); }; hold(true);
  for (let i = 0; i < w; i++) { const u = (i + 0.5) / w * (PW + 14) - 7, x = Math.round(cx - w / 2 + i), sh = Math.round((u - PW / 2) * skew); for (let j = -sh; j < H + sh; j++) { const vv = (j + sh) / (H + 2 * sh) * H - 7; let c = 0xf4ead8; if (u >= 0 && u < PW && vv >= 0 && vv < PH) c = S.get(Math.floor(u), Math.floor(vv)); if (Math.abs(side) < 0.55) c = mix(c, 0x2a2440, 0.35); else if (o.warm === undefined) c = mix(c, 0x39406e, 0.28); fb.set(x, y0 + j, c); } fb.set(x, y0 - sh - 1, 0x1a1220); fb.set(x, y0 + H + sh, 0x1a1220); }
  fb.rect(cx - w / 2 - 1, y0, 1, H, 0x1a1220); fb.rect(cx + w / 2, y0, 1, H, 0x1a1220);
  if (o.write !== undefined && t >= o.flip + 0.6) {
    const ox = cx - w / 2 + 7, oy = y0 + 7, a = t - o.write, n = Math.max(0, Math.min(ANSWER.length, Math.floor(a / 0.3 + 0.6)));
    if (a > 0) hand(fb, ANSWER, ox + AX, oy + AY, 0x7a3c20, n);
    const px = AX + textW(ANSWER.slice(0, Math.max(1, n)), 2) + 2, on = ease((a + 0.7) / 0.6) * (1 - ease((a - 3.1) / 0.7)), wob = a > 0 && a < 2.7 ? Math.sin(a * 21) * 3 : 0, X = Math.round(ox + px + (1 - on) * 150), Y = Math.round(oy + AY + 6 + wob + (1 - on) * 70);
    PX = on > 0.01 ? [X, Y] : null;
  }
  hold(false);
  if (reach > 0) mitten(fb, Math.round(cx + 21 - 44 * ease((t - o.point! - 1.0) / 0.4) + (1 - reach) * 120), Math.round(cy + 15 + (1 - reach) * 80 + (reach === 1 ? Math.round(Math.sin(t * 9)) : 0)));
  if (o.write !== undefined && t >= o.flip + 0.6 && PX) pencil(fb, PX[0], PX[1], o.by ?? 1);
}
let PX: [number, number] | null = null;
/** A soft shape from tapered capsules [x, y, radius, x, y, radius], with an ink line round the whole and light from the upper left. */
type Cap = [number, number, number, number, number, number];
function shape(fb: Fb, parts: Cap[], c: number, sh: number, hi: number) {
  const d = (x: number, y: number) => { let m = 1e9; for (const [ax, ay, ar, bx, by, br] of parts) { const ux = bx - ax, uy = by - ay, q = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1))); m = Math.min(m, Math.hypot(x - ax - ux * q, y - ay - uy * q) - ar - (br - ar) * q); } return m; };
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [ax, ay, ar, bx, by, br] of parts) { x0 = Math.min(x0, ax - ar, bx - br); x1 = Math.max(x1, ax + ar, bx + br); y0 = Math.min(y0, ay - ar, by - br); y1 = Math.max(y1, ay + ar, by + br); }
  const R = Math.min(4, Math.max(...parts.map(p => Math.max(p[2], p[5]))) * 0.45);
  for (let y = Math.max(0, Math.floor(y0) - 2); y <= Math.min(fb.h - 1, y1 + 2); y++) for (let x = Math.max(0, Math.floor(x0) - 2); x <= Math.min(fb.w - 1, x1 + 2); x++) { const q = d(x, y); if (q >= 1) continue; fb.set(x, y, q >= 0 ? 0x1a1220 : d(x + R, y + R) > 0 ? sh : d(x - R * 0.7, y - R * 0.7) > 0 ? hi : c); }
}
const skinOf = (cold: boolean, who: number): [number, number, number] => cold ? [0xdcc4c0, 0xa88c98, 0xeedcd8] : who ? [0xf4c890, 0xdc9a5c, 0xffe0b4] : [0xf4dcc4, 0xd2a48e, 0xfff0e0], coatOf = (cold: boolean, who: number): [number, number, number] => who ? [0xc4601f, 0x8e4218, 0xe07a34] : cold ? [0x2a3866, 0x1c2648, 0x3a4c80] : [0x2e4478, 0x1f2e56, 0x40598e];
/** The hand that holds the photograph by its edge at x: `behind`, the palm and sleeve; in front, only the thumb. The two hands are not each other's mirror. */
function holder(fb: Fb, x: number, y: number, s: number, cold: boolean, who: number, behind: boolean, rub = 0) {   // rub: the thumb is never quite still
  const X = (d: number) => x + s * d, o = s > 0 ? 7 : 0, k = skinOf(cold, who), w = coatOf(cold, who), cap = (...p: Cap): Cap => [X(p[0]), y + o + p[1], p[2], X(p[3]), y + o + p[4], p[5]];
  if (behind) { shape(fb, [cap(18, 38, 13, 34, 74, 17), cap(34, 74, 17, 60, 130, 22)], ...w); for (let i = 0; i < 4; i++) shape(fb, [cap(4, -13 + i * 8, 4.6, 9, -9 + i * 8, 5.4)], ...k); shape(fb, [cap(8, 2, 8, 14, 27, 11)], ...k); shape(fb, [cap(9, 34, 4, 26, 28, 4)], ...w); return; }
  shape(fb, [cap(9, 16, 7, 0, 3, 6), cap(0, 3, 6, s > 0 ? -7 : -10, (s > 0 ? -6 : -3) + rub, 5)], ...k); const tx = X(s > 0 ? -7 : -10), ty = y + o + (s > 0 ? -7 : -4) + Math.round(rub); fb.rect(tx - 2, ty - 2, 4, 3, k[2]);
}
/** A hand with a pencil; (x, y) is the point. */
function pencil(fb: Fb, x: number, y: number, who: 0 | 1) {
  const k = skinOf(false, who), w = coatOf(false, who); shape(fb, [[x + 40, y + 24, 12, x + 96, y + 62, 16], [x + 96, y + 62, 16, x + 176, y + 140, 24]], ...w); shape(fb, [[x + 22, y + 3, 9, x + 32, y + 15, 11]], ...k); for (const q of [1, 0]) shape(fb, [[x + 13 + q * 3, y + 5 + q * 7, 4.4, x + 24, y + 9 + q * 7, 5.4]], ...k);
  for (let i = 0; i < 34; i++) { const c = i < 3 ? 0x3a2430 : i < 7 ? 0xf0d0a0 : 0xf0b848; fb.rect(x + i * 0.62 - 1, y - i - 2, 4, 1, c); fb.set(Math.round(x + i * 0.62 - 2), y - i - 2, 0x1a1220); fb.set(Math.round(x + i * 0.62 + 3), y - i - 2, 0x1a1220); }
  shape(fb, [[x + 24, y - 4, 5, x + 18, y - 14, 4.4], [x + 18, y - 14, 4.4, x + 9, y - 11, 3.6]], ...k); shape(fb, [[x + 19, y + 3, 5, x + 8, y - 5, 3.8]], ...k); shape(fb, [[x + 30, y + 26, 4, x + 45, y + 9, 4]], ...w);
}
/** An orange hand with one finger out; (x, y) is its tip. */
function mitten(fb: Fb, x: number, y: number) {
  const k = skinOf(false, 1), w = coatOf(false, 1); shape(fb, [[x + 42, y + 40, 12, x + 92, y + 76, 16], [x + 92, y + 76, 16, x + 170, y + 150, 24]], ...w);
  shape(fb, [[x + 3, y + 4, 3.6, x + 16, y + 15, 4.6], [x + 20, y + 20, 7, x + 32, y + 31, 11]], ...k); for (const q of [2, 1, 0]) shape(fb, [[x + 11 + q * 4, y + 21 + q * 6, 4.2, x + 21 + q * 3, y + 23 + q * 5, 5]], ...k); shape(fb, [[x + 31, y + 20, 5, x + 20, y + 14, 4]], ...k); shape(fb, [[x + 31, y + 43, 4, x + 47, y + 26, 4]], ...w);
}
