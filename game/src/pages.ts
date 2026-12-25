// The menu pages: rooms, photos, how to play, and the last picture of all.
import { sent, Fb, mix, text, textC, textW } from "./gfx.ts";
import { ROOMS, ZONES } from "./levels.ts";
import { HOW } from "./hints.ts";
import { LOOKS, VW, VH, paintBack, rich, wrap, type HudKeys } from "./scene.ts";
import { PHOTOS, photo, thumb, PW, PH } from "./photos.ts";
import { figure } from "./tower.ts";
import type { Save } from "./save.ts";
import { INK, PAPER, DIM, WARM, panel, star } from "./ui.ts";

export function drawKeys(fb: Fb, save: Save, sel: number, t: number, open: (i: number) => boolean) {
  const z = ROOMS[sel].zone; paintBack(fb, z, LOOKS[z], 7); fb.rect(0, 0, VW, VH, INK, 0.6);
  textC(fb, "rooms", VW / 2, 10, PAPER, 2);
  ZONES.forEach((zn, zi) => {
    const y = 32 + zi * 27, L = LOOKS[zi], rs = ROOMS.filter(r => r.zone === zi), any = rs.some(r => open(ROOMS.indexOf(r)));
    text(fb, any ? zn.name : "- - -", 26, y + 6, any ? PAPER : 0x5f4a58);
    rs.forEach((r, i) => {
      const n = ROOMS.indexOf(r), x = 132 + i * 27, can = open(n), done = save.cleared[r.id] !== undefined, on = n === sel;
      fb.rect(x, y, 22, 17, on ? 0xffffff : INK); fb.rect(x + 1, y + 1, 20, 15, can ? (done ? L.lip : mix(L.wall, L.lip, 0.35)) : 0x241a28);
      if (can) textC(fb, `${i + 1}`, x + 11, y + 6, done ? INK : PAPER); if (can && r.map.some(m => m.includes("*"))) { const got = save.photos.includes(r.name); fb.rect(x + 13, y + 1, 8, 7, got ? 0xfff4d8 : INK); if (got) { fb.rect(x + 14, y + 2, 6, 4, 0x8ab0c8); fb.rect(x + 14, y + 4, 3, 2, 0xe0a060); } else fb.frame(x + 13, y + 1, 8, 7, t % 60 < 40 ? 0xffe080 : 0xa89050); } if ((save.few[r.id] ?? 9) <= 1) star(fb, x + 1, y + 1, 0xfff0a0);
    });
  });
  const r = ROOMS[sel], b = save.cleared[r.id];
  textC(fb, sent(`${r.id}  ${r.name}${b ? `   ${(b / 60).toFixed(1)}s` : ""}${r.map.some(m => m.includes("*")) ? save.photos.includes(r.name) ? "   photo found" : "   a photo is still there" : ""}`), VW / 2, 197, WARM);
  const need = ROOMS.filter(q => q.needsBuddy !== false), got = need.filter(q => (save.few[q.id] ?? 9) <= 1).length; star(fb, VW / 2 - 78, 206, 0xffd860); textC(fb, `${got} of ${need.length}: show them only once`, VW / 2 + 4, 207, DIM);
}
/** The album, one page at a time. */
export function drawAlbum(fb: Fb, sel: number, save: Save, keys: HudKeys, open: (i: number) => boolean) {
  const n = sel, p = PHOTOS[n], r = ROOMS.find(q => q.name === p.room), has = !!r && save.photos.includes(r.name);
  paintBack(fb, 0, LOOKS[0], 9); fb.rect(0, 0, VW, VH, INK, 0.6); textC(fb, "what they remember", VW / 2, 8, PAPER, 2);
  const x = (VW - PW * 2) / 2, y = 30;
  if (has) { fb.rect(x - 5, y - 1, PW * 2 + 14, PH * 2 + 14, 0x000000, 0.35); fb.rect(x - 7, y - 5, PW * 2 + 14, PH * 2 + 14, 0xf4ead8); const f = photo(p.room)!; for (let j = 0; j < PH * 2; j++) for (let i = 0; i < PW * 2; i++) fb.set(x + i, y + j, f.get(i >> 1, j >> 1)); }
  else { fb.frame(x, y, PW * 2, PH * 2, 0x6a5a70); textC(fb, r && open(ROOMS.indexOf(r)) ? `There is a photo in ${r.id}` : "Not yet", VW / 2, y + 62, DIM); }
  if (has) wrap(p.line, 300, keys).forEach((l, i) => textC(fb, l, VW / 2, 178 + i * 10, PAPER, 1, INK));
  textC(fb, `<   ${n + 1} of ${PHOTOS.length}   >`, VW / 2, VH - 11, WARM);
}
export function drawRules(fb: Fb, keys: HudKeys, count = "") {
  const x = 34, w = VW - 68; fb.rect(0, 0, VW, VH, INK, 0.55); panel(fb, x, 8, w, 200); textC(fb, "how to play", VW / 2, 18, WARM, 2);
  let y = 38; HOW.forEach((s, i) => { for (const l of wrap(s, w - 32, keys)) { rich(fb, l, x + 16, y, keys, i === 0 ? WARM : PAPER); y += 13; } y += i === 0 || i === 4 ? 6 : 2; });
  rich(fb, "[jump] Back", x + 14, 193, keys, DIM); if (count) text(fb, count, x + w - 14 - textW(count), 193, WARM);
}
export function drawLast(fb: Fb, t: number, frame: number, save: Save) {
  const s = save; paintBack(fb, 5, LOOKS[5], 3); fb.rect(0, 186, VW, 30, 0x171431); fb.rect(0, 186, VW, 1, 0xffe0d0);
  figure(fb, frame, 0, 168, 186, { move: "sit" }); figure(fb, frame, 1, 190, 186, { move: "sit", mem: 1 });
  const line = (at: number, str: string, y: number, c: number, k = 1) => { if (t > at) textC(fb, sent(str), VW / 2, y, mix(0x3a2c56, c, Math.min(1, (t - at) / 40)), k, INK); };
  line(30, "twins", 14, 0xfff0d0, 4); line(70, "raised at an inn, one person on dad's stage, two sets of footsteps to grandma.", 42, PAPER); line(100, "you showed them the way. they remembered the rest", 54, 0xffc090);
  PHOTOS.forEach((p, i) => { const r = ROOMS.find(q => q.name === p.room)!, x = 13 + i * 52; if (t < 130 + i * 14) return; const has = s.photos.includes(r.name); thumb(fb, has ? p.room : "", x, 72, 2); if (!has) textC(fb, r.id, x + 24, 87, DIM); });   // who they are, in seven pictures: a gap says where it still hangs
  const mins = Math.floor(s.time / 3600), left = PHOTOS.filter(p => !s.photos.includes(p.room)).map(p => ROOMS.find(r => r.name === p.room)!.id);
  line(140, `${mins} minute${mins === 1 ? "" : "s"}   ${s.deaths} fall${s.deaths === 1 ? "" : "s"}   ${s.photos.length} of ${PHOTOS.length} photos${s.pats ? `   ${s.pats} pats` : ""}`, 114, PAPER);
  line(200, left.length ? `still hanging in the tower: ${left.join(", ")}` : "you found every photo", 126, 0xffc090); line(230, "thank you for playing", 138, PAPER);
}
