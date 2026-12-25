// Hats: what stars are for. Each is a few pixels, drawn over the hood; the twins wear what you chose for them.
import type { Fb, Col } from "../gfx.ts";
const C: Record<string, Col> = { k: 0x1a1220, r: 0xe05050, R: 0x9c2f3c, w: 0xfff4e0, y: 0xffd24a, Y: 0xc8922a, g: 0x5ab868, G: 0x2f7a4a, b: 0x5a90e0, p: 0xf49ac0, n: 0x8a5a34, N: 0x5a3820, v: 0x9a6ae0, s: 0xc8c8d8 };
/** cost: how many stars open it. Drawn with its lowest line on the brow. */
export const HATS: { name: string; cost: number; art: string[] }[] = [
  { name: "None", cost: 0, art: [] },
  { name: "Party", cost: 6, art: ["....w....", "....r....", "...ryr...", "...yry...", "..ryryr.."] },
  { name: "Cap", cost: 14, art: ["..rrrr...", ".rrrrrr..", ".rrrrrRRR"] },
  { name: "Flower", cost: 24, art: ["...p.p...", "..pyyp...", "...pp....", "...G....."] },
  { name: "Top hat", cost: 36, art: ["..kkkkk..", "..kkkkk..", "..kkkkk..", "..rrrrr..", "kkkkkkkkk"] },
  { name: "Crab", cost: 48, art: ["r.r...r.r", "rr.k.k.rr", "..rrrrr..", ".r.rrr.r."] },
  { name: "Chef", cost: 60, art: [".wwwwwww.", "wwwwwwwww", ".wwwwwww.", "..sssss.."] },
  { name: "Plant", cost: 74, art: ["..g...g..", "...g.g...", "....G....", "..nnnnn..", "...NNN..."] },
  { name: "Pirate", cost: 88, art: ["...kkk...", "..kkwkk..", ".kkwwwkk.", "kkkkkkkkk"] },
  { name: "Halo", cost: 104, art: [".yyyyyyy.", "y.......y", ".yyyyyyy.", ".........", "........."] },
  { name: "Wizard", cost: 122, art: ["......v..", "....vv...", "...vvyv..", "..vyvvv..", "vvvvvvvvv"] },
  { name: "Duck", cost: 142, art: ["...yyy...", "...ykyYY.", "yy.yyy...", "yyyyyyy..", ".yyyyyy.."] },
  { name: "Lamp", cost: 164, art: ["....w....", "...wyw...", "..wyyyw..", "...sss...", "...sss..."] },
  { name: "Crown", cost: 190, art: ["y...y...y", "yy.yyy.yy", "yyyyyyyyy", "yryybyyry"] },
];
/** x, y: the top left of the 10 x 14 body. */
export function hat(fb: Fb, n: number, x: number, y: number, flip: boolean) {
  const a = HATS[n]?.art; if (!a?.length) return; const top = y + 1 - a.length;
  const on = (c: number, r: number) => { const ch = a[r]?.[flip ? 8 - c : c]; return ch && ch !== "." ? ch : ""; };
  for (let r = -1; r <= a.length; r++) for (let c = -1; c <= 9; c++) { const ch = on(c, r), X = x + c + (flip ? 1 : 0), Y = top + r;
    if (ch) fb.set(X, Y, C[ch]); else if (r < a.length && (on(c - 1, r) || on(c + 1, r) || on(c, r - 1) || on(c, r + 1))) fb.set(X, Y, C.k); }
}
