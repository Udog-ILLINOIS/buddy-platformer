// How the night looks: moonlight, fireflies, the lamp, the doors of a landing, and the end of a climb.
import { Fb, mix, bayer, hash, text, textC, textW, type Col } from "./gfx.ts";
import { hero, HX, HY, type Pose } from "./hero.ts";
import { LOOKS, OY, VW, VH, paintBack, wrap, rich, type HudKeys } from "./scene.ts";
import { STRETCH, zoneAt, type Floor } from "./endless.ts";
import { KEEPSAKES, NIGHT, both, cap, starts, type Keep, type Night } from "./night.ts";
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

/** A word beside the strip of moves: almost every blind player asked what it was. */
export function stripWord(fb: Fb, w: World) {
  const s = w.mode === "watch" ? "showing" : w.mode === "go" ? "copying" : w.mode !== "follow" && w.tape.length ? "lesson" : ""; if (!s) return;
  const x = 100 - textW(s); fb.rect(x - 3, 13, textW(s) + 6, 11, INK, 0.75); text(fb, s, x, 15, w.mode === "wait" ? DIM : PAPER);
}

/** The same places by moonlight. Only the open-air floors need it: the others are dark enough. */
export function moonlight(fb: Fb, w: World) {
  if (w.level.zone !== 3) return;
  const lit: [number, number, number][] = [[w.man.x + 5, w.man.y + 6, 62], [w.bud.x + 5, w.bud.y + 6, 50]]; w.level.map.forEach((m, r) => [...m].forEach((ch, c) => { if (ch === "E") lit.push([c * 16 + 8, r * 16 + 4, 58]); else if ("abd".includes(ch)) lit.push([c * 16 + 8, r * 16 + 12, 30]); }));
  for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
    let k = 0; for (const [a, b, d] of lit) k = Math.max(k, 1 - Math.hypot(x - a, y + OY - b) / d);
    k = Math.min(1, Math.floor((k * 1.5 + (bayer(x, y) - 0.5) * 0.16) * 6) / 6); if (k < 0) k = 0;
    const i = y * VW + x, c = fb.p[i], R = c >> 16, G = (c >> 8) & 255, B = c & 255;
    fb.p[i] = ((R * (0.4 + 0.54 * k)) << 16) | ((G * (0.48 + 0.4 * k)) << 8) | Math.min(255, (B * (0.68 + 0.16 * k) + 12 * (1 - k)) | 0);
  }
}
/** One firefly, or three where they are hard to reach. */
export function drawFirefly(fb: Fb, w: World, t: number, swarm = false) {
  w.level.map.forEach((m, r) => { const c = m.indexOf("f"); if (c < 0) return;
    for (let i = 0; i < (swarm ? 3 : 1); i++) { const a = i * 2.1, x = Math.round(c * 16 + 8 + Math.sin(t / 23 + a) * (swarm ? 8 : 3)), y = Math.round(r * 16 + 8 - OY + Math.sin(t / 15 + a * 2) * (swarm ? 5 : 2)), k = 0.75 + 0.25 * Math.sin(t / 9 + a);
      if (!i) { fb.disc(x, y, 11, GOLD, 0.1 * k); fb.disc(x, y, 7, GOLD, 0.18 * k); } fb.disc(x, y, 3, 0xfff0a0, 0.5 * k); fb.rect(x - 1, y - 1, 3, 3, 0xfffbe0); const up = (t + i * 2) % 6 < 3; fb.set(x - 2, y - (up ? 3 : 2), 0xdfe8f0); fb.set(x + 2, y - (up ? 3 : 2), 0xdfe8f0); } });
}
/** By lamplight the thin amber steps pass for wood. So they are drawn as what they are: a pane of glass, with a glint that runs along it. */
export function amberEdges(fb: Fb, w: World, t: number) {
  w.level.map.forEach((m, r) => [...m].forEach((ch, c) => { if (ch !== "=") return; const x = c * 16, y = r * 16 - OY, l = m[c - 1] !== "=", e = m[c + 1] !== "=";
    fb.rect(x, y, 16, 6, 0xff9a28, 0.62); fb.rect(x, y, 16, 1, 0xffe8a8); fb.rect(x, y + 5, 16, 1, 0xc86a18); if (l) fb.rect(x, y, 1, 6, 0xffe8a8); if (e) fb.rect(x + 15, y, 1, 6, 0xffe8a8);
    for (let q = 1; q < 5; q++) { fb.set(x + 9 - q, y + q, 0xffd890); fb.blend(x + 10 - q, y + q, 0xffd890, 0.5); } for (let q = 6; q < 12; q++) fb.rect(x, y + q, 16, 1, 0xffa040, 0.14 - (q - 6) * 0.02);
    const g = (t * 0.7) % 190 - x % 96; if (g > 0 && g < 15) fb.rect(x + Math.floor(g), y + 1, 2, 4, 0xfff6d8, 0.7); }));
}
/** Blocks of glass get a bright rim: against the town at night they were nearly gone. */
export function glassRims(fb: Fb, w: World) {
  const g = w.level.map;
  g.forEach((m, r) => [...m].forEach((ch, c) => { if (ch !== "u" && ch !== "o") return; const x = c * 16, y = r * 16 - OY, k: Col = ch === "u" ? 0x9ad8ff : 0xffd080;
    if (g[r - 1]?.[c] !== ch) fb.rect(x, y, 16, 1, k, 0.9); if (g[r + 1]?.[c] !== ch && r < g.length - 1) fb.rect(x, y + 15, 16, 1, k, 0.45); if (m[c - 1] !== ch) fb.rect(x, y, 1, 16, k, 0.6); if (m[c + 1] !== ch) fb.rect(x + 15, y, 1, 16, k, 0.6); }));
}
/** Where something throws you up: small arrows that climb, so a spring and a sleeping vent say what they do. */
export function upSigns(fb: Fb, w: World, t: number) {
  const g = w.level.map, mark = (x: number, y: number, c: Col, a: number) => { fb.blend(x, y, c, a); for (let q = 1; q < 3; q++) { fb.blend(x - q, y + q, c, a); fb.blend(x + q, y + q, c, a); } };
  g.forEach((m, r) => [...m].forEach((ch, c) => {
    const x = c * 16 + 8, y = r * 16 - OY;
    if (ch === "S") { fb.disc(x, y + 11, 12, 0xffd860, 0.12); fb.rect(x - 7, y + 9, 14, 2, 0xffe8a0); fb.rect(x - 7, y + 11, 14, 1, 0xc86a48); for (let i = 0; i < 2; i++) { const k = ((t / 40 + i / 2) % 1); mark(x, y + 3 - Math.round(k * 12), 0xffe8a0, 0.9 * (1 - k)); } }
    if ("wxy".includes(ch) && !"wxy".includes(m[c - 1]) && g[r + 1]?.[c] === "#") { const wide = m[c + 1] === ch ? 8 : 0, on = w.blows(ch), R = wide ? 11 : 6, turn = on ? Math.abs(Math.cos(t / 5)) : 1, k = on ? 0xe8fbff : 0x8fa4b4;   // a rotor: it stands still, or it turns
      fb.rect(x + wide - 1, y + 7, 2, 7, INK); for (const s of [-1, 1]) { const l = Math.max(2, Math.round(R * turn)); fb.rect(s < 0 ? x + wide - l : x + wide, y + 7 + (s < 0 ? 0 : 1), l, 2, k); fb.rect(s < 0 ? x + wide - l : x + wide, y + 9 + (s < 0 ? 0 : 1), l, 1, INK, 0.6); } fb.rect(x + wide - 1, y + 7, 2, 3, 0xffe8a0); for (let i = 0; i < 3; i++) { const k = ((t / 90 + i / 3) % 1); mark(x + wide, y + 6 - Math.round(k * 26), 0xbfe8f0, 0.5 * Math.min(1, 3 * k) * (1 - k)); } }
  }));
}
/** The lamp, what you carry, and how high you are. */
export function drawHud(fb: Fb, n: Night, w: World, t: number, landing: boolean, speed: number, fly = 0) {   // fly: the light the firefly in this room would give
  const k = n.light / NIGHT.full, x0 = w.man.x + 5, y0 = w.man.y - OY + 7;
  const dark = landing ? 0 : Math.min(1, Math.max(0, 0.5 - k) * 2);   // the room closes in as the lamp burns down, but the door always glows
  if (dark) { let dx = -999, dy = -999; w.level.map.forEach((m, r) => { const c = m.indexOf("E"); if (c >= 0) { dx = c * 16 + 8; dy = r * 16 + 4 - OY; } });
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) { const d = Math.min(Math.hypot(x - x0, y - y0) / 230, 0.12 + Math.hypot(x - w.bud.x - 5, y - w.bud.y + OY - 7) / 170, 0.2 + Math.hypot(x - dx, y - dy) / 130), a = Math.floor(Math.min(1, Math.max(0, d - 0.3 + 0.12 * dark) * 1.5) * dark * 8 + bayer(x, y)) / 8; if (a > 0) fb.blend(x, y, 0x05040c, a * 0.6); } }
  const rests = speed < 1, full = Math.round(58 * cap(n) / NIGHT.full), low = k < 0.25 && t % 30 < 15 && !rests;
  fb.rect(3, 2, full + 15, 11, INK, 0.85); fb.rect(5, 4, 5, 6, low ? 0xff7050 : 0xffe6a0); fb.rect(6, 3, 3, 1, 0x8a5a40); fb.rect(5, 10, 5, 1, 0x8a5a40);
  fb.rect(13, 5, full, 4, 0x3a2c3c); fb.rect(13, 5, Math.max(1, Math.round(58 * k)), 4, rests ? 0xfff4d0 : low ? 0xff7050 : GOLD);
  if (fly > 0) { const a = 13 + Math.max(1, Math.round(58 * k)), b = 13 + Math.round(58 * (n.light + fly) / NIGHT.full); if (b > a) fb.rect(a, 5, b - a, 4, 0xfff0a0, 0.3 + 0.15 * Math.sin(t / 14)); }
  if (!landing) { fb.rect(12, 13, 20, 6, INK, 0.7); for (let i = 0; i < NIGHT.three; i++) { const on = i < n.caught; fb.rect(14 + i * 6, 14, 4, 3, on ? 0xfff0a0 : 0x5a4a5c); if (on) fb.rect(15 + i * 6, 14, 2, 2, 0xffffff); } }   // fireflies caught since the last landing
  n.kept.forEach((q, i) => { fb.rect(full + 21 + i * 12, 2, 11, 11, INK, 0.7); icon(fb, q, full + 22 + i * 12, 3); });
  if (n.windy > 0) for (let i = 0; i < 9; i++) { const y = 20 + Math.floor(hash(i, 5) * 170), x = VW + 40 - ((t * (3 + (i % 3)) + i * 97) % (VW + 90)); for (let q = 0; q < 26; q++) fb.blend(Math.round(x + q), Math.round(y + Math.sin((x + q) / 40) * 3), 0xe8f4ff, 0.05 + 0.2 * (1 - q / 26)); }
  const s = `floor ${n.n + 1}`; if (!landing) { for (let i = 0; i < STRETCH; i++) { const x = VW - 9 - (STRETCH - 1 - i) * 6; fb.rect(x - 1, 11, 6, 5, INK, 0.7); fb.rect(x, 12, 4, 3, i < n.n % STRETCH ? GOLD : i === n.n % STRETCH ? PAPER : 0x5a4a5c); }   // five steps to a landing
     fb.rect(VW - textW(s) - 9, 2, textW(s) + 6, 9, INK, 0.7); text(fb, s, VW - textW(s) - 6, 4, PAPER); }
}
export function drawLanding(fb: Fb, n: Night, w: World, t: number, keys: HudKeys) {
  const s = n.n % NIGHT.morning === 0 ? "morning. you climbed all night." : `${n.n} floors up. ${NIGHT.morning - n.n % NIGHT.morning} more to the morning.`;
  textC(fb, s, VW / 2, 22, n.n % NIGHT.morning ? PAPER : 0xffe0a0, 1, INK); const all = both(n); textC(fb, n.windy < 0 ? "you braved the wind: all three are yours, take either door." : n.extra ? "three fireflies: both gifts now, or one gift and the wind." : n.caught ? `${n.caught === 1 ? "one firefly" : "two fireflies"}. three bring a gift behind each door. choose one.` : "choose a door. with three fireflies, there is a gift behind each.", VW / 2, 34, all || n.extra ? GOLD : DIM, 1, INK);
  const gift = n.offer?.find(k => k !== "dare"), says = (k: Keep) => n.extra && gift && k === "dare" ? `${KEEPSAKES[gift].name} now, and a faster lamp. five floors up, three more gifts and a full lamp` : KEEPSAKES[k].does;
  const two = n.extra && gift ? [gift, n.extra].map(k => ({ k, ls: wrap(KEEPSAKES[k].does, 118, keys) })) : null;   // the calm door, with two gifts behind it
  const h = Math.max(two ? 8 + two.reduce((a, q) => a + 14 + 9 * q.ls.length, 0) : 0, 40 + 10 * Math.max(0, ...(n.offer ?? []).filter(k => !two || k !== gift).map(k => wrap(says(k), 118, keys).length)));
  n.offer?.forEach((k, i) => {
    const cx = i ? VW - 76 : 76, near = i ? w.man.x > 280 : w.man.x < 104, o = KEEPSAKES[k], ls = wrap(says(k), 118, keys);
    fb.rect(cx - 66, 48, 132, h, INK, 0.86); fb.frame(cx - 65, 49, 130, h - 2, near || all ? GOLD : 0x6f4a46);
    if (two && k !== "dare" && k === gift) { let y = 53; for (const q of two) { const m = KEEPSAKES[q.k].name; icon(fb, q.k, Math.round(cx - textW(m) / 2) - 8, y, 1); textC(fb, m, cx + 6, y + 1, near ? GOLD : PAPER); q.ls.forEach((l, j) => textC(fb, l, cx, y + 12 + j * 9, 0xc8b8c0)); y += 14 + 9 * q.ls.length; } return; }
    icon(fb, k, cx - 9, 53 + Math.round(Math.sin(t / 20 + i * 2)), 2); textC(fb, o.name, cx, 76, near ? GOLD : PAPER); ls.forEach((l, j) => textC(fb, l, cx, 87 + j * 10, 0xc8b8c0));
  });
}
const figure = (fb: Fb, who: 0 | 1, x: number, y: number, t: number, o: Partial<Pose> = {}, flip = false) => fb.blit(hero({ who, move: "sit", step: 0, arm: "none", wig: 0, blink: (t + who * 60) % 170 < (who ? 90 : 12), look: 0, breath: Math.floor((t + who * 30) / 40) % 2, glad: false, ...o }), x - HX, y - 14 - HY, { flip });
/** The lamp is out: they sit on the stairs and wait for the morning. Left: what this climb was. Right: the tower. */
export function drawOver(fb: Fb, n: Night, f: Floor, best: number, was: number, t: number, keys: HudKeys, items: { label: string; value: string }[], sel: number) {
  paintBack(fb, 5, LOOKS[5], 11); fb.rect(0, 0, VW, VH, 0x0c0a20, 0.55); for (let i = 0; i < 24; i++) if ((t + i * 41) % 190 < 40) fb.blend(Math.floor(hash(i, 3) * VW), Math.floor(hash(i, 4) * 90), 0xffffff, 0.8);
  fb.rect(0, 198, VW, 18, 0x171431); fb.rect(0, 198, VW, 1, 0x6a5a90); figure(fb, 0, 232, 198, t); figure(fb, 1, 250, 198, t, {}, true); fb.rect(212, 190, 5, 7, 0x4a3a50); fb.rect(213, 189, 3, 1, 0x8a5a40); fb.rect(212, 197, 5, 1, 0x8a5a40);
  text(fb, `${n.n} floor${n.n === 1 ? "" : "s"}`, 20, 14, PAPER, 3, INK);
  const k = starts(best).length, fresh = k > starts(was).length, next = fresh ? `. you may begin on floor ${(k - 1) * STRETCH + 1} now` : k < 4 ? `. at ${(k + 1) * STRETCH} you may begin on floor ${k * STRETCH + 1}` : "";   // what a climb leaves behind
  text(fb, (n.n > was && n.n > 0 ? "higher than ever before" : n.n >= NIGHT.morning ? "you saw the morning" : `your highest is ${best}`) + next, 20, 36, n.n > was ? GOLD : DIM);
  const m = Math.floor(n.time / 3600), s = Math.floor(n.time / 60) % 60; text(fb, `${m}:${String(s).padStart(2, "0")} of lamplight   ${n.flies} firefl${n.flies === 1 ? "y" : "ies"}`, 20, 50, PAPER);
  n.kept.forEach((k, i) => icon(fb, k, 20 + i * 14, 62));
  const y = n.kept.length ? 80 : 68, ls = wrap(f.hint, 250, keys); text(fb, `the lamp went out at: ${f.name.toLowerCase()}`, 20, y, 0xffb070); ls.forEach((l, i) => rich(fb, l, 20, y + 12 + i * 12, keys, 0xc8b8c0));
  items.forEach((it, i) => { const yy = 142 + i * 13, on = i === sel; if (on) fb.rect(14, yy - 3, 150, 11, 0x5a3a60); text(fb, it.label, 20, yy, on ? 0xffffff : PAPER); if (it.value) text(fb, it.value, 158 - textW(it.value), yy, on ? GOLD : DIM); });
  // the tower: a row per floor, a line per landing
  const base = Math.floor(Math.max(0, n.n - 1) / NIGHT.morning) * NIGHT.morning, tx = 330, up = Math.min(NIGHT.morning, Math.max(0, Math.min(n.n - base, (t - 20) / 3)));
  fb.rect(tx - 3, 14, 30, 182, 0x171431, 0.8);
  for (let i = 0; i < NIGHT.morning; i++) { const yy = 188 - i * 7, L = LOOKS[zoneAt(n.seed, base + i)]; fb.rect(tx, yy, 24, 6, i < up ? L.lip : mix(L.wall, INK, 0.3)); if (i < up) { fb.rect(tx, yy, 24, 1, L.lipHi); fb.rect(tx + 5 + (i * 7) % 14, yy + 2, 2, 3, 0xffe6a0); } if (i % STRETCH === 0 && i) fb.rect(tx - 3, yy + 6, 30, 1, 0x9a86e0); }
  if (was > base && was <= base + NIGHT.morning) { const yy = 188 - (was - base) * 7 + 6; fb.rect(tx - 8, yy, 5, 1, GOLD); text(fb, `${was}`, tx - 11 - textW(`${was}`), yy - 2, GOLD); }
  textC(fb, base ? `${base + NIGHT.morning}` : "morning", tx + 12, 6, 0xffb8a0);
}
