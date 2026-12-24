// The memories: photographs of the twins' family, found in order up the tower. Blue is speaking to orange.
// (Words and pictures are a first draft, to be replaced by the author's own.)
import { Fb, mix } from "./gfx.ts";
import { hero, HX, HY, type Pose } from "./hero.ts";
import { LOOKS, paintBack } from "./scene.ts";

export const PW = 96, PH = 66;
interface Photo { room: string; line: string; zone: number; paint: (f: Fb) => void }
const who = (f: Fb, id: 0 | 1, x: number, o: Partial<Pose> = {}, flip = false) => f.blit(hero({ who: id, move: "stand", step: 0, arm: "none", wig: 0, blink: false, look: 0, breath: 0, glad: false, ...o }), x - HX, 54 - 14 - HY, { flip });
/** A grown-up: a taller plain figure in a long coat. */
const adult = (f: Fb, x: number, coat: number, hair: number) => { f.rect(x, 30, 12, 22, 0x2c1a28); f.rect(x + 1, 31, 10, 21, coat); f.rect(x + 1, 20, 10, 11, 0x2c1a28); f.rect(x + 2, 21, 8, 9, 0xf4dcc4); f.rect(x + 1, 19, 10, 4, hair); f.set(x + 4, 25, 0x2c1a28); f.set(x + 7, 25, 0x2c1a28); f.rect(x + 2, 52, 3, 2, 0x2c1a28); f.rect(x + 7, 52, 3, 2, 0x2c1a28); };

export const PHOTOS: Photo[] = [
  { room: "Come up here", zone: 0, line: "our room at the inn. one blanket for two. you always stole it.", paint: f => { who(f, 0, 34, { move: "sit", blink: true }); who(f, 1, 52, { move: "sit", blink: true, mem: 1 }, true); f.rect(30, 49, 36, 6, 0x9a4a50); f.rect(30, 49, 36, 1, 0xd08078); } },
  { room: "Amber", zone: 1, line: "dad's theatre. we played one person, on both sides of the stage at once.", paint: f => { who(f, 0, 14, { arm: "wave" }); who(f, 1, 72, { arm: "wave", mem: 1 }, true); f.disc(20, 40, 14, 0xffe0a0, 0.18); f.disc(77, 40, 14, 0xffe0a0, 0.18); } },
  { room: "Dress rehearsal", zone: 1, line: "you forgot your line, so i said it for you. nobody could tell which of us it was.", paint: f => { who(f, 1, 34, { look: -1, mem: 1 }); who(f, 0, 52, { glad: true }, true); for (let i = 0; i < 7; i++) { f.disc(6 + i * 14, 64, 5, 0x1a1020); } } },
  { room: "Up the clock", zone: 2, line: "grandma's clocks. she knew us apart by our footsteps.", paint: f => { adult(f, 14, 0x5a7a68, 0xd8d8e0); who(f, 0, 44); who(f, 1, 62, { move: "walk", step: 1, mem: 1 }); f.disc(72, 18, 11, 0xd8b860); f.disc(72, 18, 9, 0xf4ead8); f.line(72, 18, 72, 11, 0x2c1a28); f.line(72, 18, 77, 20, 0x2c1a28); } },
  { room: "Kite", zone: 3, line: "the kite. you let go first, to see if i would.", paint: f => { who(f, 0, 22, { arm: "wave" }); who(f, 1, 42, { arm: "wave", glad: true, mem: 1 }); f.line(33, 41, 74, 16, 0xffffff, 0.7); for (let q = 0; q < 7; q++) { f.rect(74 - q, 8 + q, q * 2 + 1, 1, 0xe0605a); f.rect(74 - 6 + q, 15 + q, 13 - q * 2, 1, 0xf0a050); } } },
  { room: "The copying game", zone: 4, line: "the copying game. whoever laughed first lost. it was always you.", paint: f => { f.rect(47, 10, 2, 44, 0xd8b860); who(f, 0, 30, { arm: "wave" }); who(f, 1, 56, { arm: "wave", glad: true, mem: 1 }, true); } },
  { room: "One more thing", zone: 5, line: "all of us, the last summer. you wrote on the back: if we get lost, meet me at the top.", paint: f => { adult(f, 12, 0x8a4a58, 0x4a2c34); adult(f, 70, 0x3a4a6a, 0x3a2830); who(f, 0, 32, { glad: true }); who(f, 1, 52, { glad: true, mem: 1 }, true); } },
];
const cache = new Map<string, Fb>();
export function photo(room: string): Fb | null {
  const p = PHOTOS.find(x => x.room === room); if (!p) return null;
  let f = cache.get(room); if (f) return f;
  f = new Fb(PW, PH, 0); paintBack(f, p.zone, LOOKS[p.zone], 5); f.rect(0, 54, PW, PH - 54, mix(LOOKS[p.zone].wall, 0x000000, 0.1)); f.rect(0, 54, PW, 1, LOOKS[p.zone].lip); p.paint(f);
  for (let i = 0; i < f.p.length; i++) f.p[i] = mix(f.p[i], 0xd8a878, 0.22);   // a little faded
  cache.set(room, f); return f;
}
/** A tiny print, a quarter of the size (or half, k = 2): empty when you haven't found it. */
export function thumb(to: Fb, room: string, x: number, y: number, k: 1 | 2 = 1) {
  const d = 4 / k, w = Math.floor(PW / d), h = Math.floor(PH / d), f = room ? photo(room) : null;
  to.rect(x - 1, y - 1, w + 2, h + 2, 0x1a1220); if (!f) { to.frame(x, y, w, h, 0xa89050); return; }
  to.rect(x - 1, y - 1, w + 2, h + 2, 0xf4ead8); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) to.set(x + i, y + j, f.get(Math.floor(i * d + d / 2), Math.floor(j * d + d / 2)));
}
export function print(to: Fb, room: string, x: number, y: number) { const f = photo(room); if (!f) return; to.rect(x - 3, y + 3, PW + 10, PH + 14, 0x000000, 0.35); to.rect(x - 5, y - 5, PW + 10, PH + 14, 0xf4ead8); to.blit(f, x, y); }
