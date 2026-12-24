// The menus that are things: the inn's key board, the album, the house rules, and the last picture of all.
import { Fb, mix, bayer, text, textC, textW, type Col } from "./gfx.ts";
import { hero, HX, HY } from "./hero.ts";
import { ROOMS, ZONES } from "./levels.ts";
import { HOW } from "./hints.ts";
import { LOOKS, VW, VH, rich, richW, wrap, type HudKeys } from "./scene.ts";
import { PHOTOS, photo, thumb, PW, PH } from "./photos.ts";
import { valley, logo } from "./tower.ts";
import type { Save } from "./save.ts";
import { INK, PAPER, DIM, WARM, SHEET, PEN, PEN2, board, cut, ease, heading, pin, sheet, star, wood } from "./ui.ts";

const hasPhoto = (id: string) => ROOMS.find(r => r.id === id)!.map.some(m => m.includes("*"));
const line = (fb: Fb, s: string, x: number, y: number, w: number, keys: HudKeys, c: Col = PEN, gap = 10) => { for (const l of wrap(s, w, keys)) { text(fb, l, x, y, c); y += gap; } return y; };

/** The board behind the counter of the inn: a key for every room you may enter. */
export function drawKeys(fb: Fb, save: Save, sel: number, t: number, keys: HudKeys, open: (i: number) => boolean) {
  wood(fb); heading(fb, "rooms", 150, 9);
  ZONES.forEach((z, zi) => {
    const y = 29 + zi * 28, L = LOOKS[zi], rs = ROOMS.filter(r => r.zone === zi), any = rs.some(r => open(ROOMS.indexOf(r))), here = ROOMS[sel].zone === zi;
    board(fb, 10, y + 4, 96, 16, 1, any ? mix(L.lip, INK, 0.3) : 0x3e2a34); fb.rect(14, y + 8, 3, 8, any ? L.lipHi : 0x4a3a48); text(fb, any ? z.name : "- - -", 22, y + 10, any ? here ? 0xffffff : PAPER : 0x9a8490);
    rs.forEach((r, i) => {
      const n = ROOMS.indexOf(r), x = 126 + i * 28, on = n === sel, can = open(n), done = save.cleared[r.id] !== undefined, sw = on ? Math.sin(t / 11) * 2.4 : 0, a = Math.round(sw * 0.5), b = Math.round(sw);
      fb.rect(x - 2, y - 1, 5, 3, INK); fb.rect(x - 1, y - 1, 3, 2, 0xe0b060);
      if (!can) { fb.disc(x + 1, y + 11, 6, INK, 0.25); return; }   // the hook is empty
      const c = done ? L.lip : mix(L.wall, L.lip, 0.3), brass = done ? 0xe0b060 : 0x9a7a58; if (!on) fb.disc(x + 3, y + 12, 7, INK, 0.3);
      if (on) { fb.disc(x + a, y + 10, 11, PAPER, 0.18); fb.disc(x + a, y + 10, 9, 0xffffff); }
      fb.rect(x + b - 2, y + 16, 4, 9, INK); fb.rect(x + b + 1, y + 19, 4, 5, INK); fb.rect(x + b - 1, y + 16, 2, 8, brass); fb.rect(x + b + 1, y + 20, 2, 1, brass); fb.rect(x + b + 1, y + 22, 2, 1, brass);
      fb.disc(x + a, y + 10, 8, INK); fb.disc(x + a, y + 10, 7, c); fb.rect(x + a - 3, y + 4, 7, 1, mix(c, 0xffffff, 0.35)); textC(fb, `${i + 1}`, x + a + 1, y + 8, done ? INK : PAPER);
      if (hasPhoto(r.id)) { const got = save.photos.includes(r.name), px = x + 5, py = y + 12; fb.rect(px - 1, py - 1, 10, 9, INK); fb.rect(px, py, 8, 7, got ? 0xfff4d8 : INK); if (got) { fb.rect(px + 1, py + 1, 6, 4, 0x8ab0c8); fb.rect(px + 1, py + 3, 3, 2, 0xe0a060); } else fb.frame(px, py, 8, 7, t % 60 < 40 ? 0xffe080 : 0xa89050); }
      if ((save.few[r.id] ?? 9) <= 1) { fb.rect(x - 12, y, 9, 9, INK, 0.55); star(fb, x - 11, y + 1, 0xffe890); }
    });
  });
  // a note about the chosen room
  const r = ROOMS[sel], b = save.cleared[r.id], x = 303, w = 72, name = wrap(r.name, w - 10, keys), few = (save.few[r.id] ?? 9) <= 1; sheet(fb, x, 30, w, 38 + name.length * 9 + (hasPhoto(r.id) ? save.photos.includes(r.name) ? 49 : 58 : 0) + (b === 0 ? 0 : 11) + (few ? 11 : 0)); pin(fb, x + w / 2, 33);
  textC(fb, r.id, x + w / 2, 42, PEN, 2); let y = 58; for (const l of name) { textC(fb, l, x + w / 2, y, PEN); y += 9; }
  y += 4; if (hasPhoto(r.id)) { const got = save.photos.includes(r.name); if (got) thumb(fb, r.name, x + 12, y, 2); else { corners(fb, x + 12, y, PW / 2, PH / 2, PEN2); textC(fb, "?", x + w / 2, y + 12, PEN2, 2); } y += 40; for (const l of got ? ["photo found"] : ["a photo is", "still there"]) { textC(fb, l, x + w / 2, y, PEN2); y += 9; } } y += 3;
  if (b) { textC(fb, `${(b / 60).toFixed(1)} s`, x + w / 2, y, PEN2); y += 11; } else if (b === undefined) { textC(fb, "not done yet", x + w / 2, y, PEN2); y += 11; }
  if (few) { star(fb, x + 7, y - 1, 0xb06a28); text(fb, "one lesson", x + 18, y, PEN2); }
  const need = ROOMS.filter(q => q.needsBuddy !== false), got = need.filter(q => (save.few[q.id] ?? 9) <= 1).length, s = `${got} of ${need.length}: show them only once`, sx = Math.round(150 - textW(s) / 2); star(fb, sx - 12, 201, 0xffe890); text(fb, s, sx, 202, 0xd8c0b8, 1, INK);
  const k = "[jump] go in"; rich(fb, k, Math.round(x + w / 2 - richW(k, keys) / 2), 201, keys, PAPER);
}
/** Four paper corners that hold a photograph, or wait for one. */
function corners(fb: Fb, x: number, y: number, w: number, h: number, c: Col) { for (let q = 0; q < w; q += 4) { fb.rect(x + q, y, 2, 1, c, 0.6); fb.rect(x + q, y + h - 1, 2, 1, c, 0.6); } for (let q = 0; q < h; q += 4) { fb.rect(x, y + q, 1, 2, c, 0.6); fb.rect(x + w - 1, y + q, 1, 2, c, 0.6); } const n = Math.max(4, Math.round(h / 12)); for (let q = 0; q < n; q++) { fb.rect(x - 1, y - 1 + q, n - q, 1, c); fb.rect(x + w + 1 - n + q, y - 1 + q, n - q, 1, c); fb.rect(x - 1, y + h - q, n - q, 1, c); fb.rect(x + w + 1 - n + q, y + h - q, n - q, 1, c); } }

/** The family's album: thick pages on a cord. One photograph a page, and what it was. */
function page(n: number, save: Save, keys: HudKeys, open: (i: number) => boolean): Fb {
  const f = new Fb(348, 198, 0), p = PHOTOS[n], i = ROOMS.findIndex(q => q.name === p.room), r = ROOMS[i], has = save.photos.includes(r.name), X = 24, Y = 26; sheet(f, 0, 0, 348, 198); f.rect(0, 0, 14, 198, mix(SHEET, PEN, 0.16)); f.rect(14, 0, 1, 198, mix(SHEET, PEN, 0.4));
  text(f, "what they remember", X, 9, PEN, 2);
  if (has) { cut(f, X - 2, Y - 1, PW * 2 + 11, PH * 2 + 11, INK, 0.3); cut(f, X - 5, Y - 5, PW * 2 + 10, PH * 2 + 10, INK); f.rect(X - 4, Y - 4, PW * 2 + 8, PH * 2 + 8, 0xfdf4e0); const q = photo(p.room)!; for (let y = 0; y < PH * 2; y++) for (let x = 0; x < PW * 2; x++) f.set(X + x, Y + y, q.p[(y >> 1) * PW + (x >> 1)]);
    const T = 0xc8a878; for (let q = 0; q < 14; q++) { f.rect(X - 6, Y - 6 + q, 14 - q, 1, T); f.rect(X + PW * 2 + 6 - 14 + q, Y - 6 + q, 14 - q, 1, T); f.rect(X - 6, Y + PH * 2 + 5 - q, 14 - q, 1, T); f.rect(X + PW * 2 + 6 - 14 + q, Y + PH * 2 + 5 - q, 14 - q, 1, T); }
  } else { corners(f, X, Y, PW * 2, PH * 2, PEN2); textC(f, "?", X + PW, Y + 54, mix(SHEET, PEN2, 0.6), 5); }
  const x = 236, z = ZONES[r.zone]; f.rect(x, 32, 3, 13, LOOKS[r.zone].lip); f.rect(x, 32, 3, 1, INK, 0.4); const seen = open(i); text(f, seen ? z.name : "- - -", x + 8, 32, PEN); let y = 41; if (seen) for (const l of wrap(z.sub, 94, keys)) { text(f, l, x + 8, y, PEN2); y += 8; } y = Math.max(56, y + 6);
  line(f, has ? p.line : seen ? `there is a photo in ${r.id}.` : "not yet.", x, y, 104, keys, has ? PEN : PEN2, 11);
  PHOTOS.forEach((q, i) => { const got = save.photos.includes(q.room), tx = X + i * 28, ty = 173 + (i === n ? -2 : 0); if (got) { f.rect(tx - 2, ty - 2, 28, 20, i === n ? PEN : INK, i === n ? 1 : 0.35); thumb(f, q.room, tx, ty); } else { f.rect(tx - 1, ty - 1, 26, 18, mix(SHEET, PEN, 0.14)); corners(f, tx, ty, 24, 16, i === n ? PEN : PEN2); } if (i === n) for (let q = 0; q < 3; q++) f.rect(tx + 9 + q, ty + 18 + q, 6 - q * 2, 1, PEN); });
  text(f, `<  ${n + 1} of ${PHOTOS.length}  >`, x, 172, PEN); rich(f, "[jump] back", x, 184, keys, PEN2, -1);
  return f;
}
let shown = { key: "", f: null as Fb | null, old: null as Fb | null, t: -99, n: 0, d: 1, at: -99 };
export function drawAlbum(fb: Fb, n: number, save: Save, t: number, keys: HudKeys, open: (i: number) => boolean) {
  const key = `${n} ${save.photos.join()} ${save.at} ${keys.jump}`; if (key !== shown.key) shown = { key, f: page(n, save, keys, open), old: shown.f, t: t - shown.at < 9 && t >= shown.at ? t : -99, n, at: t, d: (n - shown.n + PHOTOS.length) % PHOTOS.length === 1 ? 1 : -1 };
  shown.at = t;
  const x = 20, y = 8; wood(fb); cut(fb, x - 5, y - 3, 362, 207, INK, 0.5); cut(fb, x - 9, y - 5, 362, 207, INK); cut(fb, x - 8, y - 4, 360, 205, 0x6a2e38); fb.rect(x - 8, y - 4 + 1, 7, 203, 0x4e2230); for (const q of [3, 2, 1]) { fb.rect(x, y, 348 + q, 197 - 3 + q, mix(SHEET, PEN, 0.1 + q * 0.12)); }
  const k = Math.min(1, (t - shown.t) / 18), turn = shown.old && k < 1, put = (f: Fb, w: number) => { for (let i = 0; i < w; i++) { const u = Math.min(347, Math.floor((i + 0.5) / w * 348)), sh = 1 - w / 348; for (let j = 0; j < 198; j++) { const c = f.p[j * 348 + u]; fb.set(x + i, y + j, sh ? mix(c, PEN, sh * 0.45) : c); } } if (w > 0 && w < 348) fb.rect(x + w, y, 1, 198, INK); };
  if (!turn) put(shown.f!, 348); else { const e = ease(k), fwd = shown.d > 0; put(fwd ? shown.f! : shown.old!, 348); put(fwd ? shown.old! : shown.f!, Math.round(348 * (fwd ? 1 - e : e))); }   // the page swings over on its cord
  for (const j of [30, 98, 166]) { fb.disc(x + 7, y + j, 2, INK); fb.rect(x - 9, y + j - 1, 16, 3, INK); fb.rect(x - 9, y + j, 16, 1, 0xd8b070); }
}
/** The house rules, pinned up. */
export function drawRules(fb: Fb, keys: HudKeys, count = "") {
  const x = 34, w = VW - 68; fb.rect(0, 0, VW, VH, INK, 0.55); sheet(fb, x, 8, w, 200); pin(fb, x + 8, 15); pin(fb, x + w - 9, 15); heading(fb, "how to play", VW / 2, 17, PEN, -1);
  let y = 38; HOW.forEach((s, i) => { for (const l of wrap(s, w - 32, keys)) { rich(fb, l, x + 16, y, keys, i === 0 ? 0xa04838 : PEN, -1); y += 13; } y += i === 0 || i === 4 ? 6 : 2; });
  const b = "[jump] back"; rich(fb, b, Math.round(VW / 2 - richW(b, keys) / 2), 193, keys, PEN2, -1); if (count) text(fb, count, x + w - 14 - textW(count), 193, PEN);
}
/** After the last film: the same morning, and who they are, in seven pictures. */
let morning: Fb | null = null;
export function drawLast(fb: Fb, t: number, frame: number, save: Save) {
  if (!morning) { const f = morning = new Fb(VW, VH, 0); valley(f, 0.9, 176); f.rect(0, 0, VW, 138, 0x2a2350, 0.55); for (let y = 138; y < 158; y++) for (let x = 0; x < VW; x++) if (bayer(x, y) < (158 - y) / 20) f.blend(x, y, 0x2a2350, 0.55); f.rect(0, 199, VW, 17, 0x342b54); f.rect(0, 198, VW, 1, INK); f.rect(0, 199, VW, 2, 0xc8a0b8); f.rect(0, 199, VW, 1, 0xffe0d0); for (let x = 0; x < VW; x += 22) f.rect(x, 202, 1, 14, 0x261f42); f.rect(0, 209, VW, 1, 0x261f42); }
  fb.copy(morning);
  for (const who of [0, 1] as const) fb.blit(hero({ who, move: "sit", step: 0, arm: "none", wig: 0, blink: (frame + who * 77) % 210 < 6, look: 0, breath: Math.floor((frame + who * 30) / 36) % 2, glad: true, mem: who }), 176 + who * 17 - HX, 199 - 14 - HY, { flip: who === 1 });
  const say = (at: number, s: string, y: number, c: Col) => { if (t > at) textC(fb, s, VW / 2, y, c, 1, INK, ease((t - at) / 40)); };
  if (t > 30) logo(fb, 144, 10, 4); say(70, "raised at an inn, one person on dad's stage, two sets of footsteps to grandma.", 42, PAPER); say(100, "you showed them the way. they remembered the rest.", 54, WARM);
  PHOTOS.forEach((p, i) => { const r = ROOMS.find(q => q.name === p.room)!, x = 13 + i * 52; if (t < 130 + i * 14) return; const has = save.photos.includes(r.name), y = 72 - Math.round((1 - ease((t - 130 - i * 14) / 16)) * 8); if (has) { cut(fb, x + 1, y + 2, 50, 35, INK, 0.4); thumb(fb, p.room, x, y, 2); } else { board(fb, x - 1, y - 1, 50, 35, 0.6); textC(fb, r.id, x + 24, y + 14, DIM); } });   // a gap says where it still hangs
  const mins = Math.floor(save.time / 3600), mem = PHOTOS.length;
  say(140, `${mins} minute${mins === 1 ? "" : "s"}   ${save.deaths} fall${save.deaths === 1 ? "" : "s"}   ${save.photos.length} of ${mem} photos${save.pats ? `   ${save.pats} pats` : ""}`, 112, PAPER);
  const left = PHOTOS.filter(p => !save.photos.includes(p.room)).map(p => ROOMS.find(r => r.name === p.room)!.id);
  say(200, left.length ? `still hanging in the tower: ${left.join(", ")}` : "you found every photo", 124, left.length ? WARM : PAPER); say(230, "thank you for playing", 136, PAPER);
}
