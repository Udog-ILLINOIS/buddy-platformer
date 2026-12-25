// The lamp house: the one building the whole game happens in. An inn round the foot, then dad's theatre, grandma's clock,
// the terrace, the mirrors of the lamp, and the lamp on its post, under the open sky. The six floors of the game are the six floors you see from outside,
// in the same order, wherever it is drawn: on the title, in the films, in the photographs and on the page between floors.
import { Fb, mix, type Col } from "./gfx.ts";

/** From the ground up: half as wide as, how high (in units; the house is 150 of them tall). */
export const FLOORS = [{ w: 38, h: 26 }, { w: 23, h: 22 }, { w: 21, h: 25 }, { w: 17, h: 20 }, { w: 17, h: 19 }, { w: 15, h: 25 }] as const;
const SKIRT = 8;   // the roof of the inn
/** Where floor i stands: its ground, in units above the foot. */
export const base = (i: number): number => { let y = 0; for (let n = 0; n < i; n++) y += FLOORS[n].h + (n === 0 ? SKIRT : 0); return y; };
export const HEIGHT = base(5) + FLOORS[5].h;

export interface Walls {
  c: Col; edge?: Col;                    // the walls, and the light on their left edge
  side?: 1 | -1;                         // which edge the light is on
  lit?: (floor: number) => number;       // 0..1: how much light is on, floor by floor
  glow?: Col; lamp?: number;             // the lamp itself
  open?: (floor: number) => Col | -1;    // cut open: what colour the inside of a floor is
}
export function building(fb: Fb, x: number, foot: number, k: number, o: Walls) {
  const R = Math.round, glow = o.glow ?? 0xffd27a, dark = mix(o.c, 0x05040c, 0.45), pale = mix(o.c, 0xffffff, 0.16), e = o.edge ?? pale, sd = o.side ?? -1;
  const Y = (u: number) => R(foot - u * k), box = (a: number, b: number, w: number, h: number, c: Col, al = 1) => { const x0 = R(x + a * k), x1 = R(x + (a + w) * k), y0 = Y(b + h), y1 = Y(b); if (x1 > x0 && y1 > y0) fb.rect(x0, y0, x1 - x0, y1 - y0, c, al); };   // from the middle and from the ground
  const slope = (b: number, h: number, w0: number, w1: number, c: Col) => { for (let y = Y(b + h); y < Y(b); y++) { const q = (foot - y) / k - b, w = (w0 + (w1 - w0) * q / h) * k; fb.rect(R(x - w), y, R(x + w) - R(x - w), 1, c); fb.set(sd < 0 ? R(x - w) : R(x + w) - 1, y, e); } };
  const lit = (i: number) => o.lit?.(i) ?? 0, win = (i: number, a: number, b: number, w: number, h: number) => { const l = lit(i); if (l > 0 && k > 0.5) box(a - 1.6, b - 1.6, w + 3.2, h + 3.2, glow, 0.16 * l); box(a, b, w, h, mix(dark, glow, l)); };
  FLOORS.forEach((f, i) => {
    if (i === 5) return;   // the top is a deck, drawn below
    const b = base(i), inside = o.open?.(i) ?? -1;
    box(-f.w, b, f.w * 2, f.h, o.c); box(sd < 0 ? -f.w : f.w - 1.1, b, 1.1, f.h, e);
    if (i !== 3) box(-f.w - 1.5, b + f.h - 2, f.w * 2 + 3, 2, pale);   // a ledge between floors
    if (inside >= 0) { box(-f.w + 2, b + 1.5, f.w * 2 - 4, f.h - 4, inside); return; }
    if (i === 0) { win(0, -29, b + 9, 9, 8); win(0, -14, b + 9, 9, 8); win(0, 20, b + 9, 9, 8); box(1, b, 11, 17, dark); win(0, 3, b + 1, 7, 14); }
    if (i === 1) { for (const a of [-17, -7, 3, 13]) win(1, a, b + 5, 5, 11); }                                  // tall windows
    if (i === 2) { const r = 8 * k, cy = Y(b + 12); fb.disc(x, cy, r + Math.max(1, k), dark); fb.disc(x, cy, r, mix(mix(o.c, 0xf4ead8, 0.45), 0xffe9b0, lit(2))); fb.line(R(x), cy, R(x), R(cy - r * 0.7), dark); fb.line(R(x), cy, R(x + r * 0.5), R(cy + r * 0.25), dark); }
    if (i === 4) { for (const a of [-14, -6.5, 1, 8.5]) win(4, a, b + 3, 5.5, 12); }                             // glass all round
  });
  slope(base(1) - SKIRT, SKIRT, FLOORS[0].w + 4, FLOORS[1].w + 1, mix(o.c, 0x7a2f3c, 0.22));
  { const b = base(3); box(-26, b - 1.5, 52, 3, pale); for (let a = -25; a <= 25; a += 5) box(a - 0.5, b, 1, 6, pale); box(-26, b + 5.5, 52, 1.2, pale); if (o.open === undefined || o.open(3) < 0) win(3, -4, b, 8, 13); box(20.4, b, 0.9, 17, pale); box(17.5, b + 14, 7, 1, pale); }   // the terrace, its rail and its weathervane
  const b5 = base(5), l = Math.max(o.lamp ?? 0, 0), cy = Y(b5 + 16.5), room = o.open?.(5) ?? -1, w5 = FLOORS[5].w;
  if (room >= 0) box(-w5, b5, w5 * 2, 13, room, 0.75);
  if (l > 0) { fb.disc(x, cy, 26 * k, glow, 0.10 * l); fb.disc(x, cy, 15 * k, glow, 0.18 * l); }
  box(-w5 - 2, b5 - 2, w5 * 2 + 4, 2.4, pale); for (let a = -w5; a <= w5; a += 5) box(a - 0.5, b5, 1, 5, pale); box(-w5 - 1, b5 + 4.5, w5 * 2 + 2, 1.1, pale);   // the deck and its rail
  box(-1.1, b5, 2.2, 12, o.c); box(-3, b5, 6, 2.5, o.c); box(-4, b5 + 11.5, 8, 1.4, pale); box(-3.2, b5 + 12.9, 6.4, 7, l > 0 ? mix(dark, glow, 0.85 * l) : dark); if (l > 0) box(-1.6, b5 + 13.4, 3.2, 5.6, mix(dark, 0xfff6d8, l)); for (const a of [-4, 3.1]) box(a, b5 + 12.9, 0.9, 7, o.c);
  slope(b5 + 19.9, 5, 5.2, 0.6, mix(o.c, 0x7a2f3c, 0.22));
}
