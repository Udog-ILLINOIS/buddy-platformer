// The look of everything that isn't the room itself. One set of rules, so menus, boxes and films belong together:
//   ink      every edge is INK, one pixel. The dark is a colour (violet to brown), never pure black.
//   boxes    two kinds. A BOARD (dark wood, thin copper line inside) is the game speaking: bar, help, menus.
//            A SHEET (paper, brown pen) belongs to the twins: photos, the album, the house rules, a note about a room.
//            All corners are cut by one pixel. Words of the twins stand in bubbles, cream-blue for blue, cream-orange for orange.
//   text     size 1, or size 2 for the name of a page. Only the word "twins" is bigger: it is a picture.
//   space    M pixels from the edge of the screen, 8 inside a box.
//   motion   everything that moves by itself uses `ease`; one picture turns into the next dot by dot, like the fades in the films.
//   chosen   is never only a colour: it also sticks out, swings or carries a ">".
import { Fb, mix, hash, bayer, text, textC, textW, type Col } from "./gfx.ts";

export const INK = 0x1a1220, PAPER = 0xfff0d8, DIM = 0xa898a4, WARM = 0xffc070, BOARD = 0x2a1c28, TRIM = 0x7a5040, SHEET = 0xeadcba, PEN = 0x5a3430, PEN2 = 0x8a6248, M = 6;
export const ease = (k: number) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };

/** A block with its four corner pixels cut off. */
export function cut(fb: Fb, x: number, y: number, w: number, h: number, c: Col, a = 1) { fb.rect(x + 1, y, w - 2, 1, c, a); fb.rect(x, y + 1, w, h - 2, c, a); fb.rect(x + 1, y + h - 1, w - 2, 1, c, a); }
export function board(fb: Fb, x: number, y: number, w: number, h: number, a = 1, trim: Col = TRIM) {
  x = Math.round(x); y = Math.round(y); cut(fb, x, y, w, h, INK, a); cut(fb, x + 1, y + 1, w - 2, h - 2, BOARD, a);
  if (h > 13) { fb.rect(x + 3, y + 2, w - 6, 1, trim, a * 0.8); fb.rect(x + 3, y + h - 3, w - 6, 1, trim, a * 0.8); fb.rect(x + 2, y + 3, 1, h - 6, trim, a * 0.8); fb.rect(x + w - 3, y + 3, 1, h - 6, trim, a * 0.8); }
}
/** Paper, with a shadow under it and a few fibres in it. */
export function sheet(fb: Fb, x: number, y: number, w: number, h: number, c: Col = SHEET) {
  cut(fb, x + 3, y + 4, w, h, INK, 0.4); cut(fb, x - 1, y - 1, w + 2, h + 2, INK); fb.rect(x, y, w, h, c); fb.rect(x, y, w, 1, mix(c, 0xffffff, 0.5)); fb.rect(x, y + h - 2, w, 2, mix(c, PEN, 0.18));
  for (let i = 0; i < w * h / 90; i++) { const q = hash(i, w), r = hash(i, h, 1); fb.rect(x + 2 + q * (w - 6), y + 2 + r * (h - 5), hash(i, 3) < 0.4 ? 2 : 1, 1, i % 3 ? mix(c, PEN, 0.12) : mix(c, 0xffffff, 0.4)); }
}
export const pin = (fb: Fb, x: number, y: number) => { fb.disc(x + 1, y + 2, 2, INK, 0.35); fb.disc(x, y, 2.3, INK); fb.disc(x, y, 1.5, 0xd0605a); fb.set(x - 1, y - 1, 0xffb0a0); };
/** What a twin says. `tx`: over whose head, `tail`: how far down the point reaches. The same bubble in rooms and films. */
export function bubble(fb: Fb, s: string, who: 0 | 1, x: number, y: number, tx: number, tail = 2) {
  const w = textW(s) + 12, c = who ? 0xffe2bc : 0xd8ecff; tx = Math.max(x + 6, Math.min(x + w - 7, tx));
  cut(fb, x - 1, y - 1, w + 2, 15, INK); fb.rect(tx - 2, y + 13, 5, tail, INK); cut(fb, x, y, w, 13, c); text(fb, s, x + 6, y + 4, INK); fb.rect(tx - 1, y + 12, 3, tail, c); fb.set(tx, y + 12 + tail, c); fb.set(tx, y + 13 + tail, INK);
}
/** The name of a page, with a small lozenge on each side. */
export function heading(fb: Fb, s: string, cx: number, y: number, c: Col = WARM, shadow: Col = INK) {
  textC(fb, s, cx, y, c, 2, shadow); const w = textW(s, 2) / 2 + 9; for (const q of [-1, 1]) { const x = Math.round(cx + q * w); fb.rect(x - 1, y + 4, 3, 1, c); fb.rect(x, y + 3, 1, 3, c); fb.rect(Math.round(x + q * 4 - (q < 0 ? 14 : 0)), y + 4, 15, 1, c, 0.5); }
}
/** A small five-pointed star, 7 x 7. */
export function star(fb: Fb, x: number, y: number, c: Col) { ["...#...", "..###..", "#######", ".#####.", "..###..", ".##.##.", ".#...#."].forEach((r, j) => [...r].forEach((v, i) => { if (v === "#") fb.set(x + i, y + j, c); })); }
/** One picture turns into the next, dot by dot. k: 0 = still the old one. */
export function dissolve(fb: Fb, old: Fb, k: number) { for (let y = 0, i = 0; y < fb.h; y++) for (let x = 0; x < fb.w; x++, i++) if (bayer(x, y) > k) fb.p[i] = old.p[i]; }

/** Old boards, lying flat: the wall the keys hang on, the table under the album. */
let wooden: Fb | null = null;
export function wood(fb: Fb) {
  if (!wooden) { const f = wooden = new Fb(fb.w, fb.h, 0); for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
    const r = Math.floor(y / 27), off = Math.floor(hash(r, 3) * 200), b = Math.floor((x + off) / 150), e = y % 27, g = Math.sin((y + Math.sin((x + off) / 31 + r) * 2.2) * 1.9 + r) + Math.sin(x / 47 + y * 0.7);
    let c = mix(0x5e3a34, hash(r, b) < 0.5 ? 0x4a2c2c : 0x6c4438, 0.45); if (g > 0.9) c = mix(c, 0x33202a, 0.3); if (e === 0) c = mix(c, 0xa87452, 0.35); if (e === 26 || (x + off) % 150 === 0) c = 0x2a1822;
    const d = Math.hypot((x - f.w / 2) / f.w, (y - f.h / 2) / f.h); f.p[y * f.w + x] = mix(c, 0x201420, Math.max(0, Math.min(0.75, Math.floor((d - 0.22) * 9 + bayer(x, y)) / 5))); } }
  fb.copy(wooden);
}
