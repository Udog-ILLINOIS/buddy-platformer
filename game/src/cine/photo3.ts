// The photograph, held close: the twins waving the same wave, and on the back a promise in one of their hands.
import { Fb, mix, bayer, hash, text, textW } from "../gfx.ts";
import { R3, type V } from "./r3.ts";
import { Actor, GROWN, REST } from "./actor.ts";
import { ease } from "./film.ts";

const PW = 168, PH = 112; let front: Fb | null = null, back: Fb | null = null;
function makeFront(): Fb {
  const f = new Fb(PW, PH, 0); for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) f.p[y * PW + x] = [0x9fc4cc, 0xc4d4c4, 0xf0dcb0, 0xf8d098][Math.min(3, Math.floor(y / 78 * 4 + (bayer(x, y) - 0.5) * 0.7))];
  for (let x = 0; x < PW; x++) { const h = 74 - Math.sin(x / 31) * 5 - Math.sin(x / 11) * 1.5; f.rect(x, h, 1, PH, 0x8aa878); f.rect(x, h + 8 + Math.sin(x / 17) * 2, 1, PH, 0x7a9868); }
  for (let y = 0; y < 52; y++) { const w = y < 7 ? y * 0.8 : 6 + y * 0.03; f.rect(84 - w, 8 + y * 1.2, Math.round(w * 2), 2, 0xa88878); } f.rect(83, 18, 3, 5, 0xffe9a0);
  const r = new R3(PW, PH); r.aim({ from: [0, 1.05, 4.5], to: [0, 1.0, 0], fov: 27 }); r.begin({ key: [-0.6, 0.8, 0.7], keyC: 0xfff0d0, keyK: 0.9, amb: 0.42, shade: 0x5a3a48, lights: [] }, [0, 0.7, 0], 1.8);
  const up: V = [0.2, 0.30, 0.1]; const both = ([0, 1] as const).map(w => { const a = new Actor(w, w); a.set({ ...REST, p: [w ? 0.36 : -0.36, 0, 0.25], yaw: w ? -0.18 : 0.18, [w ? "L" : "R"]: up, hr: w ? -0.1 : 0.1, mouth: "grin", open: 0.05 }, 0); a.draw(r); return a; }); for (const w of [0, 1] as const) { const a = new Actor(w, 0, GROWN[w]); a.set({ ...REST, p: [w ? 1.02 : -1.02, 0, -0.35], yaw: w ? -0.3 : 0.3, hy: w ? -0.15 : 0.15, hp: 0.12, mouth: "smile" }, 0); a.draw(r); both.push(a); } r.shade(f, 0x3a2430); for (const a of both) a.face(r, f);
  for (let i = 0; i < f.p.length; i++) f.p[i] = mix(f.p[i], 0xd8a878, 0.2); return f;
}
/** Handwriting: the game's letters, leaning and a little uneven, as someone young would write. */
export function hand(fb: Fb, s: string, x: number, y: number, c: number, upto = 99, k = 2) { [...s].slice(0, upto).forEach((ch, i) => { text(fb, ch, x, y + Math.round((hash(i, 3) - 0.5) * 3), c, k); x += textW(ch, k) + k; }); return x; }
function makeBack(): Fb {
  const f = new Fb(PW, PH, 0xead9b8); for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) if (hash(x >> 1, y >> 1, 4) > 0.93) f.set(x, y, 0xdcc8a4); for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) for (let q = 0; q < 12; q++) f.rect(x ? PW - 12 + q : 0, y ? PH - 1 - (q) : q, 12 - q, 1, 0xd0b88e);
  const ink = 0x7a3c20; hand(f, "if we", 20, 14, ink); hand(f, "get lost,", 34, 31, ink); hand(f, "meet me at", 20, 50, ink); hand(f, "the top", 50, 67, ink); return f;
}
const ANSWER = "found you", AX = 38, AY = 90;
/** When each letter of the answer is written, from the first touch of the pencil. */
export const WRITE = [...ANSWER].map((c, i) => c === " " ? -1 : i * 0.3).filter(q => q >= 0);
export const photoFront = () => (front ??= makeFront()), photoBack = () => (back ??= makeBack());
/** The photo in two hands; at `flip` it turns over. */
export function snapshot(fb: Fb, t: number, o: { flip: number; warm?: number; write?: number; who?: 0 | 1; point?: number }) {
  const F = photoFront(), B = photoBack(), k = ease((t - o.flip) / 0.55), ang = k * Math.PI, side = Math.cos(ang), S = side > 0 ? F : B, w = Math.max(2, Math.round((PW + 14) * Math.abs(side))), H = PH + 14, cx = 192, cy = Math.round(100 + Math.sin(t * 1.3) * 1.3 + Math.sin(t * 3.1) * 0.9 - Math.sin(k * Math.PI) * 9), y0 = cy - H / 2;
  const skew = Math.sin(ang) * 0.09;
  for (let i = 0; i < w; i++) { const u = (i + 0.5) / w * (PW + 14) - 7, x = Math.round(cx - w / 2 + i), sh = Math.round((u - PW / 2) * skew); for (let j = -sh; j < H + sh; j++) { const vv = (j + sh) / (H + 2 * sh) * H - 7; let c = 0xf4ead8; if (u >= 0 && u < PW && vv >= 0 && vv < PH) c = S.get(Math.floor(u), Math.floor(vv)); if (Math.abs(side) < 0.55) c = mix(c, 0x2a2440, 0.35); else if (o.warm === undefined) c = mix(c, 0x39406e, 0.28); fb.set(x, y0 + j, c); } fb.set(x, y0 - sh - 1, 0x1a1220); fb.set(x, y0 + H + sh, 0x1a1220); }
  fb.rect(cx - w / 2 - 1, y0, 1, H, 0x1a1220); fb.rect(cx + w / 2, y0, 1, H, 0x1a1220);
  if (o.write !== undefined && t >= o.flip + 0.6) {
    const ox = cx - w / 2 + 7, oy = y0 + 7, a = t - o.write, n = Math.max(0, Math.min(ANSWER.length, Math.floor(a / 0.3 + 0.6)));
    if (a > 0) hand(fb, ANSWER, ox + AX, oy + AY, 0x7a3c20, n);
    const px = AX + textW(ANSWER.slice(0, Math.max(1, n)), 2) + 2, on = ease((a + 0.7) / 0.6) * (1 - ease((a - 3.1) / 0.7)), wob = a > 0 && a < 2.7 ? Math.sin(a * 21) * 3 : 0, X = Math.round(ox + px + (1 - on) * 150), Y = Math.round(oy + AY + 6 + wob + (1 - on) * 70);
    PX = on > 0.01 ? [X, Y] : null;
  }
  const reach = o.point === undefined ? 0 : ease((t - o.point) / 0.5) * (1 - ease((t - o.point - 1.9) / 0.5));
  for (const s of [-1, 1]) if (!(s > 0 && reach > 0)) thumb(fb, cx + s * (w / 2), cy + 34, s, o.warm === undefined, o.who ?? 0);
  if (reach > 0) mitten(fb, Math.round(cx + 21 + (1 - reach) * 120), Math.round(cy + 15 + (1 - reach) * 80 + (reach === 1 ? Math.round(Math.sin(t * 9)) : 0)));
  if (o.write !== undefined && t >= o.flip + 0.6 && PX) pencil(fb, PX[0], PX[1]);
}
let PX: [number, number] | null = null;
function thumb(fb: Fb, x: number, y: number, s: number, cold: boolean, who: number) {
  const skin = cold ? 0xdcc4c0 : who ? 0xf4c890 : 0xf4dcc4, sh = cold ? 0xa88c98 : who ? 0xe0a468 : 0xd2a48e, coat = who ? 0xc4601f : cold ? 0x2a3866 : 0x2e4478, X = (d: number) => x + s * d;
  for (let j = -16; j <= 60; j++) { const q = j / 60, a = j < -6 ? Math.sqrt(Math.max(0, 1 - ((j + 6) / 10) ** 2)) * 9 : 9 + Math.max(0, j) * 0.12, c = -6 + Math.max(0, j) * 0.36; if (j < 22) { for (let i = -a; i <= a; i++) fb.set(Math.round(X(c + i)), y + j, i > a * 0.35 ? sh : skin); fb.set(Math.round(X(c - a - 1)), y + j, 0x1a1220); fb.set(Math.round(X(c + a + 1)), y + j, 0x1a1220); } else { const b = a + 7; for (let i = -b; i <= b; i++) fb.set(Math.round(X(c + 2 + i)), y + j, j < 25 ? 0x1a1220 : i > b * 0.3 ? mix(coat, 0x0c0e24, 0.4) : coat); fb.set(Math.round(X(c + 2 - b - 1)), y + j, 0x1a1220); } void q; }
}
/** An orange mitten with a pencil; (x, y) is the point. */
function pencil(fb: Fb, x: number, y: number) {
  for (let i = 0; i < 34; i++) { const c = i < 3 ? 0x3a2430 : i < 7 ? 0xf0d0a0 : 0xf0b848; fb.rect(x + i * 0.62 - 1, y - i - 2, 4, 1, c); fb.set(Math.round(x + i * 0.62 - 2), y - i - 2, 0x1a1220); fb.set(Math.round(x + i * 0.62 + 3), y - i - 2, 0x1a1220); }
  const hx = x + 21, hy = y - 7; fb.disc(hx, hy, 13, 0x1a1220); fb.disc(hx, hy, 12, 0xf4c890); fb.disc(hx + 3, hy + 4, 8, 0xe0a468); fb.disc(hx - 8, hy - 7, 6, 0x1a1220); fb.disc(hx - 8, hy - 7, 5, 0xf4c890);
  for (let i = 0; i < 170; i++) { const c = i < 3 ? 0x1a1220 : 0xc4601f; fb.rect(hx + 5 + i, hy - 6 + i * 0.55, 1, 24 + i * 0.1, c); fb.rect(hx + 5 + i, hy - 7 + i * 0.55, 1, 1, 0x1a1220); if (i > 3) fb.rect(hx + 5 + i, hy + 10 + i * 0.62, 1, 8, 0x8e4218); fb.rect(hx + 5 + i, hy + 18 + i * 0.65, 1, 1, 0x1a1220); }
}
/** An orange mitten with one finger out; (x, y) is its tip. */
function mitten(fb: Fb, x: number, y: number) {
  for (const [q, c] of [[1, 0x1a1220], [0, 0xf4c890]] as const) { for (let i = 0; i < 16; i++) fb.disc(x + 3 + i * 0.75, y + 4 + i * 0.8, 3.4 + q, c); fb.disc(x + 23, y + 23, 12 + q, c); }
  fb.disc(x + 26, y + 27, 8, 0xe0a468);
  for (let i = 0; i < 170; i++) { const X = x + 28 + i, Y = y + 17 + i * 0.6; fb.rect(X, Y, 1, 26 + i * 0.1, i < 3 ? 0x1a1220 : 0xc4601f); fb.rect(X, Y - 1, 1, 1, 0x1a1220); if (i > 3) fb.rect(X, Y + 17 + i * 0.06, 1, 9 + i * 0.04, 0x8e4218); }
}
