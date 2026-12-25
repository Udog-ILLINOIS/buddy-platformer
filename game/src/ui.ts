// The look of everything that isn't the room itself: plain dark boxes with a thin line inside, small words, one warm colour.
import { Fb, bayer, sent, text, textC, textW, type Col } from "./gfx.ts";

export const INK = 0x1a1220, PAPER = 0xfff0d8, DIM = 0x9a8898, WARM = 0xffc070, BOARD = 0x1a1220, TRIM = 0x6f4a46, M = 6;
export const ease = (k: number) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };

/** A plain block. */
export function cut(fb: Fb, x: number, y: number, w: number, h: number, c: Col, a = 1) { fb.rect(x, y, w, h, c, a); }
/** The box the game speaks from: ink, with a thin line inside. */
export function board(fb: Fb, x: number, y: number, w: number, h: number, a = 1, trim: Col = TRIM) {
  x = Math.round(x); y = Math.round(y); fb.rect(x, y, w, h, INK, a * 0.93); if (h > 13) fb.frame(x + 1, y + 1, w - 2, h - 2, trim);
}
/** The box of a menu. */
export function panel(fb: Fb, x: number, y: number, w: number, h: number) { fb.rect(x, y, w, h, INK); fb.rect(x + 1, y + 1, w - 2, h - 2, 0x33222f); fb.frame(x + 3, y + 3, w - 6, h - 6, TRIM); }
/** What a twin says. `tx`: over whose head, `tail`: how far down the point reaches. The same bubble in rooms and films. */
export function bubble(fb: Fb, s: string, who: 0 | 1, x: number, y: number, tx: number, tail = 2) {
  s = sent(s);
  const w = textW(s) + 12, c = who ? 0xffe2bc : 0xd8ecff; tx = Math.max(x + 6, Math.min(x + w - 7, tx)); tail = Math.min(tail, 5);
  cut(fb, x - 1, y - 1, w + 2, 15, INK); fb.rect(tx - 2, y + 13, 5, tail, INK); cut(fb, x, y, w, 13, c); text(fb, s, x + 6, y + 4, INK); fb.rect(tx - 1, y + 12, 3, tail, c); fb.set(tx, y + 12 + tail, c); fb.set(tx, y + 13 + tail, INK);
}
/** The name of a page. */
export const heading = (fb: Fb, s: string, cx: number, y: number, c: Col = WARM) => textC(fb, s, cx, y, c, 2);
/** A small five-pointed star, 7 x 7. */
export function star(fb: Fb, x: number, y: number, c: Col) { ["...#...", "..###..", "#######", ".#####.", "..###..", ".##.##.", ".#...#."].forEach((r, j) => [...r].forEach((v, i) => { if (v === "#") fb.set(x + i, y + j, c); })); }
/** One picture turns into the next, dot by dot. k: 0 = still the old one. */
export function dissolve(fb: Fb, old: Fb, k: number) { for (let y = 0, i = 0; y < fb.h; y++) for (let x = 0; x < fb.w; x++, i++) if (bayer(x, y) > k) fb.p[i] = old.p[i]; }
