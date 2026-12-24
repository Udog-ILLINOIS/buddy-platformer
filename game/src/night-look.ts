// How the night looks: moonlight, fireflies, the lamp, the doors of a landing, and the end of a climb.
import { Fb, mix, bayer, hash, text, textC, textW, type Col } from "./gfx.ts";
import { hero, HX, HY, type Pose } from "./hero.ts";
import { LOOKS, OY, VW, VH, paintBack, wrap, rich, type HudKeys } from "./scene.ts";
import { STRETCH, type Floor } from "./endless.ts";
import { KEEPSAKES, NIGHT, cap, type Keep, type Night } from "./night.ts";
import type { World } from "./sim.ts";

const INK = 0x1a1220, PAPER = 0xfff0d8, DIM = 0x9a8898, GOLD = 0xffc860;
const PAL: Record<string, Col> = { k: INK, w: 0xfff4e0, y: 0xffc860, o: 0xe08840, r: 0xe05a58, b: 0x7ab0d8, g: 0x9adcae, n: 0x8a5a40, s: 0xa89cb0 };
const ICON: Record<Keep, string[]> = {
  clock: ["..yyyyy..", ".ywwwwwy.", "ywwwkwwwy", "ywwwkwwwy", "ywwwkkkwy", "ywwwwwwwy", "ywwwwwwwy", ".ywwwwwy.", "..yyyyy.."],
  ticket: [".........", "rrrrrrrrr", "rwwrwwwwr", ".wwrwkkw.", ".wwrwwww.", "rwwrwkkwr", "rrrrrrrrr", ".........", "........."],
  string: ["....r....", "...rrr...", "..rrwrr..", ".rrrwrrr.", "..rrwrr..", "...rrr...", "....r....", "...w.....", "....w...."],
  jar: ["..nnnnn..", "..nnnnn..", ".b.....b.", "b...y...b", "b..yyy..b", "b...y...b", "b.......b", "b..y....b", ".bbbbbbb."],
  lamp: ["...nnn...", "..n...n..", "..nnnnn..", ".nyyyyyn.", ".nywwwyn.", ".nywwwyn.", ".nyyyyyn.", "..nnnnn..", ".nnnnnnn."],
  shoes: [".........", "rr.......", "rrr......", "rrrr.....", "rrrrrr...", "rrrrrrrr.", "wwwwwwwww", "k..kkkkkk", "........."],
  matches: ["...o.....", "..oyo....", "..oyo....", "...r.....", "...w.....", "bbbwbbbbb", "bwwwwwwwb", "bwwwwwwwb", "bbbbbbbbb"],
  dare: [".........", ".wwww..w.", ".....w..w", "wwwwww..w", ".......w.", "wwwwwww..", ".........", ".wwww....", "....w...."],
  soup: ["..s...s..", "...s...s.", "..s...s..", ".........", "ooooooooo", "bbbbbbbbb", ".bbbbbbb.", "..bbbbb..", "..sssss.."],
};
export function icon(fb: Fb, k: Keep, x: number, y: number, z = 1) { ICON[k].forEach((r, j) => [...r].forEach((ch, i) => { if (ch !== ".") fb.rect(x + i * z, y + j * z, z, z, PAL[ch]); })); }

/** The same places by moonlight. Only the open-air floors need it: the others are dark enough. */
export function moonlight(fb: Fb, w: World) {
  if (w.level.zone !== 3) return;
  const lit: [number, number, number][] = [[w.man.x + 5, w.man.y + 6, 62], [w.bud.x + 5, w.bud.y + 6, 50]]; w.level.map.forEach((m, r) => [...m].forEach((ch, c) => { if (ch === "E") lit.push([c * 16 + 8, r * 16 + 4, 58]); }));
  for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
    let k = 0; for (const [a, b, d] of lit) k = Math.max(k, 1 - Math.hypot(x - a, y + OY - b) / d);
    k = Math.min(1, Math.floor((k * 1.5 + (bayer(x, y) - 0.5) * 0.16) * 6) / 6); if (k < 0) k = 0;
    const i = y * VW + x, c = fb.p[i], R = c >> 16, G = (c >> 8) & 255, B = c & 255;
    fb.p[i] = ((R * (0.4 + 0.54 * k)) << 16) | ((G * (0.48 + 0.4 * k)) << 8) | Math.min(255, (B * (0.68 + 0.16 * k) + 12 * (1 - k)) | 0);
  }
}
export function drawFirefly(fb: Fb, w: World, t: number) {
  w.level.map.forEach((m, r) => { const c = m.indexOf("f"); if (c < 0) return;
    const x = Math.round(c * 16 + 8 + Math.sin(t / 23) * 3), y = Math.round(r * 16 + 8 - OY + Math.sin(t / 15) * 2), k = 0.75 + 0.25 * Math.sin(t / 9);
    fb.disc(x, y, 11, GOLD, 0.1 * k); fb.disc(x, y, 7, GOLD, 0.18 * k); fb.disc(x, y, 3, 0xfff0a0, 0.5 * k); fb.rect(x - 1, y - 1, 3, 3, 0xfffbe0); const up = t % 6 < 3; fb.set(x - 2, y - (up ? 3 : 2), 0xdfe8f0); fb.set(x + 2, y - (up ? 3 : 2), 0xdfe8f0); });
}
/** By lamplight the thin amber steps pass for wood: a bright edge, because only your twin can stand there. */
export function amberEdges(fb: Fb, w: World, t: number) { w.level.map.forEach((m, r) => [...m].forEach((ch, c) => { if (ch === "=") { const y = r * 16 - OY; fb.rect(c * 16, y, 16, 1, 0xffd890, 0.75); fb.rect(c * 16, y + 1, 16, 4, 0xffa040, 0.3 + 0.08 * Math.sin(t / 20 + c)); } })); }
/** The lamp, what you carry, and how high you are. */
export function drawHud(fb: Fb, n: Night, w: World, t: number, landing: boolean, speed: number) {
  const k = n.light / NIGHT.full, x0 = w.man.x + 5, y0 = w.man.y - OY + 7;
  const dark = landing ? 0 : Math.max(0, 0.5 - k) * 1.2;   // the room closes in as the lamp burns down
  if (dark) for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) { const d = Math.hypot(x - x0, y - y0) / 190; if (d + (bayer(x, y) - 0.5) * 0.2 > 1.1 - dark) fb.blend(x, y, 0x05040c, 0.55); }
  const rests = speed < 1, full = Math.round(58 * cap(n) / NIGHT.full), low = k < 0.25 && t % 30 < 15 && !rests;
  fb.rect(3, 2, full + 15, 11, INK, 0.85); fb.rect(5, 4, 5, 6, low ? 0xff7050 : 0xffe6a0); fb.rect(6, 3, 3, 1, 0x8a5a40); fb.rect(5, 10, 5, 1, 0x8a5a40);
  fb.rect(13, 5, full, 4, 0x3a2c3c); fb.rect(13, 5, Math.max(1, Math.round(58 * k)), 4, rests ? 0xfff4d0 : low ? 0xff7050 : GOLD);
  n.kept.forEach((q, i) => { fb.rect(full + 21 + i * 12, 2, 11, 11, INK, 0.7); icon(fb, q, full + 22 + i * 12, 3); });
  if (n.windy > 0) for (let i = 0; i < 9; i++) { const y = 20 + Math.floor(hash(i, 5) * 170), x = VW + 40 - ((t * (3 + (i % 3)) + i * 97) % (VW + 90)); for (let q = 0; q < 26; q++) fb.blend(Math.round(x + q), Math.round(y + Math.sin((x + q) / 40) * 3), 0xe8f4ff, 0.05 + 0.2 * (1 - q / 26)); }
  const s = `floor ${n.n + 1}`; if (!landing) { fb.rect(VW - textW(s) - 9, 2, textW(s) + 6, 9, INK, 0.7); text(fb, s, VW - textW(s) - 6, 4, PAPER); }
}
export function drawLanding(fb: Fb, n: Night, w: World, t: number, keys: HudKeys) {
  const s = n.n % NIGHT.morning === 0 ? "morning. you climbed all night." : `${n.n} floors up. ${NIGHT.morning - n.n % NIGHT.morning} more to the morning.`;
  textC(fb, s, VW / 2, 22, n.n % NIGHT.morning ? PAPER : 0xffe0a0, 1, INK); textC(fb, n.windy < 0 ? "you braved the wind: either door, and both things are yours." : "the lamp rests here. take one thing through its door.", VW / 2, 34, n.windy < 0 ? GOLD : DIM, 1, INK);
  n.offer?.forEach((k, i) => {
    const cx = i ? VW - 76 : 76, near = i ? w.man.x > 280 : w.man.x < 104, o = KEEPSAKES[k], ls = wrap(o.does, 118, keys), h = 40 + ls.length * 10;
    fb.rect(cx - 66, 48, 132, h, INK, 0.86); fb.frame(cx - 65, 49, 130, h - 2, near || n.windy < 0 ? GOLD : 0x6f4a46);
    icon(fb, k, cx - 9, 53 + Math.round(Math.sin(t / 20 + i * 2)), 2); textC(fb, o.name, cx, 76, near ? GOLD : PAPER); ls.forEach((l, j) => textC(fb, l, cx, 87 + j * 10, 0xc8b8c0));
  });
}
const figure = (fb: Fb, who: 0 | 1, x: number, y: number, t: number, o: Partial<Pose> = {}, flip = false) => fb.blit(hero({ who, move: "sit", step: 0, arm: "none", wig: 0, blink: (t + who * 60) % 170 < (who ? 90 : 12), look: 0, breath: Math.floor((t + who * 30) / 40) % 2, glad: false, ...o }), x - HX, y - 14 - HY, { flip });
/** The lamp is out: they sit on the stairs and wait for the morning. Left: what this climb was. Right: the tower. */
export function drawOver(fb: Fb, n: Night, f: Floor, best: number, was: number, t: number, keys: HudKeys, items: { label: string; value: string }[], sel: number) {
  paintBack(fb, 5, LOOKS[5], 11); fb.rect(0, 0, VW, VH, 0x0c0a20, 0.55); for (let i = 0; i < 24; i++) if ((t + i * 41) % 190 < 40) fb.blend(Math.floor(hash(i, 3) * VW), Math.floor(hash(i, 4) * 90), 0xffffff, 0.8);
  fb.rect(0, 198, VW, 18, 0x171431); fb.rect(0, 198, VW, 1, 0x6a5a90); figure(fb, 0, 232, 198, t); figure(fb, 1, 250, 198, t, {}, true); fb.rect(212, 190, 5, 7, 0x4a3a50); fb.rect(213, 189, 3, 1, 0x8a5a40); fb.rect(212, 197, 5, 1, 0x8a5a40);
  text(fb, `${n.n} floor${n.n === 1 ? "" : "s"}`, 20, 14, PAPER, 3, INK);
  text(fb, n.n > was && n.n > 0 ? "higher than ever before" : n.n >= NIGHT.morning ? "you saw the morning" : `your highest is ${best}`, 20, 36, n.n > was ? GOLD : DIM);
  const m = Math.floor(n.time / 3600), s = Math.floor(n.time / 60) % 60; text(fb, `${m}:${String(s).padStart(2, "0")} of lamplight   ${n.flies} firefl${n.flies === 1 ? "y" : "ies"}`, 20, 50, PAPER);
  n.kept.forEach((k, i) => icon(fb, k, 20 + i * 14, 62));
  const y = n.kept.length ? 80 : 68, ls = wrap(f.hint, 250, keys); text(fb, `the lamp went out at: ${f.name.toLowerCase()}`, 20, y, 0xffb070); ls.forEach((l, i) => rich(fb, l, 20, y + 12 + i * 12, keys, 0xc8b8c0));
  items.forEach((it, i) => { const yy = 142 + i * 13, on = i === sel; if (on) fb.rect(14, yy - 3, 150, 11, 0x5a3a60); text(fb, it.label, 20, yy, on ? 0xffffff : PAPER); if (it.value) text(fb, it.value, 158 - textW(it.value), yy, on ? GOLD : DIM); });
  // the tower: a row per floor, a line per landing
  const base = Math.floor(Math.max(0, n.n - 1) / NIGHT.morning) * NIGHT.morning, tx = 330, up = Math.min(NIGHT.morning, Math.max(0, Math.min(n.n - base, (t - 20) / 3)));
  fb.rect(tx - 3, 14, 30, 182, 0x171431, 0.8);
  for (let i = 0; i < NIGHT.morning; i++) { const yy = 188 - i * 7, L = LOOKS[Math.floor((base + i) / STRETCH) % 6]; fb.rect(tx, yy, 24, 6, i < up ? L.lip : mix(L.wall, INK, 0.3)); if (i < up) { fb.rect(tx, yy, 24, 1, L.lipHi); fb.rect(tx + 5 + (i * 7) % 14, yy + 2, 2, 3, 0xffe6a0); } if (i % STRETCH === 0 && i) fb.rect(tx - 3, yy + 6, 30, 1, 0x9a86e0); }
  if (was > base && was <= base + NIGHT.morning) { const yy = 188 - (was - base) * 7 + 6; fb.rect(tx - 8, yy, 5, 1, GOLD); text(fb, `${was}`, tx - 11 - textW(`${was}`), yy - 2, GOLD); }
  textC(fb, base ? `${base + NIGHT.morning}` : "morning", tx + 12, 6, 0xffb8a0);
}
