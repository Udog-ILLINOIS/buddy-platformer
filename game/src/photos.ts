// The memories: photographs of the twins' family, found in order up the tower. The words are orange's, written
// on the back to blue while blue was away, and left on the stairs when no answer came.
import { text, Fb, mix } from "./gfx.ts";
import { hero, HX, HY, type Pose } from "./hero.ts";
import { LOOKS, paintBack } from "./scene.ts";

export const PW = 96, PH = 66;
interface Photo { room: string; line: string; zone: number; paint: (f: Fb) => void }
const who = (f: Fb, id: 0 | 1, x: number, o: Partial<Pose> = {}, flip = false) => f.blit(hero({ who: id, move: "stand", step: 0, arm: "none", wig: 0, blink: false, look: 0, breath: 0, glad: false, ...o }), x - HX, 54 - 14 - HY, { flip });
/** A grown-up: taller, in a long coat. Their parents wear the hoods they wear in the films; grandma has white hair in a knot. */
const adult = (f: Fb, x: number, coat: number, hood: number, scarf = -1) => { const K = 0x2c1a28; f.rect(x, 34, 12, 18, K); f.rect(x + 1, 35, 10, 17, coat); f.rect(x + 9, 35, 2, 17, mix(coat, K, 0.35)); f.rect(x + 2, 52, 3, 2, K); f.rect(x + 7, 52, 3, 2, K); f.rect(x, 23, 12, 12, K); f.rect(x + 1, 22, 10, 14, K);
  f.rect(x + 1, 24, 10, 10, hood); f.rect(x + 2, 23, 8, 12, hood); f.rect(x + 2, 23, 5, 1, mix(hood, 0xffffff, 0.4)); if (scarf >= 0) { f.rect(x + 2, 19, 6, 4, K); f.rect(x, 18, 5, 3, K); f.rect(x + 3, 20, 4, 3, hood); f.rect(x + 1, 19, 3, 1, hood); } else { f.rect(x + 3, 18, 6, 5, K); f.rect(x + 4, 19, 4, 3, hood); }
  f.rect(x + 3, 26, 7, 7, mix(hood, K, 0.35)); f.rect(x + 4, 27, 6, 5, 0xf4dcc4); f.rect(x + 5, 28, 1, 2, K); f.rect(x + 8, 28, 1, 2, K); f.rect(x + 6, 31, 2, 1, 0xa84a50); if (scarf >= 0) f.rect(x + 1, 34, 10, 2, scarf); };

export const PHOTOS: Photo[] = [
  { room: "Come up here", zone: 0, line: "our room. i keep to my half of the blanket. you don't write back, so i'll leave these here.", paint: f => { f.rect(9, 9, 20, 26, 0x1a1220); f.rect(10, 10, 18, 24, 0x96603e); f.rect(12, 12, 14, 20, 0x1e2348); f.rect(18, 12, 2, 20, 0x96603e); f.rect(12, 21, 14, 1, 0x96603e); f.disc(23, 16, 2, 0xf4f0ff); f.rect(7, 34, 24, 2, 0x96603e); who(f, 0, 34, { move: "sit", blink: true }); who(f, 1, 52, { move: "sit", blink: true, mem: 1 }, true); f.rect(30, 49, 36, 6, 0x9a4a50); f.rect(30, 49, 36, 1, 0xd08078); } },
  { room: "Amber", zone: 1, line: "dad still lights two spots. i do my half, and wave at the empty one.", paint: f => { who(f, 0, 14, { arm: "wave" }); who(f, 1, 72, { arm: "wave", mem: 1 }, true); f.disc(20, 40, 14, 0xffe0a0, 0.18); f.disc(77, 40, 14, 0xffe0a0, 0.18); } },
  { room: "Dress rehearsal", zone: 1, line: "i forgot my line tonight. it was very quiet where you used to stand.", paint: f => { who(f, 1, 34, { look: -1, mem: 1 }); who(f, 0, 52, { glad: true }, true); for (let i = 0; i < 7; i++) { f.disc(6 + i * 14, 64, 5, 0x1a1020); } } },
  { room: "Up the clock", zone: 2, line: "grandma still listens for whose feet are on the stairs. it's always me.", paint: f => { adult(f, 14, 0x5a7a68, 0xd8d8e0); who(f, 0, 44); who(f, 1, 62, { move: "walk", step: 1, mem: 1 }); f.disc(72, 18, 11, 0xd8b860); f.disc(72, 18, 9, 0xf4ead8); f.line(72, 18, 72, 11, 0x2c1a28); f.line(72, 18, 77, 20, 0x2c1a28); } },
  { room: "Kite", zone: 3, line: "good wind today. nobody to run with it, so i just held the string.", paint: f => { who(f, 0, 22, { arm: "wave" }); who(f, 1, 42, { arm: "wave", glad: true, mem: 1 }); f.line(33, 41, 74, 16, 0xffffff, 0.7); for (let q = 0; q < 7; q++) { f.rect(74 - q, 8 + q, q * 2 + 1, 1, 0xe0605a); f.rect(74 - 6 + q, 15 + q, 13 - q * 2, 1, 0xf0a050); } } },
  { room: "The copying game", zone: 4, line: "i played it with the mirror. nobody laughed first.", paint: f => { f.rect(47, 10, 2, 44, 0xd8b860); who(f, 0, 30, { arm: "wave" }); who(f, 1, 56, { arm: "wave", glad: true, mem: 1 }, true); } },
  { room: "One more thing", zone: 5, line: "all four of us. if we get lost, meet me at the top. i light the lamp every night.", paint: f => { adult(f, 12, 0x7a3a52, 0xc8687a, 0xf4e0c8); adult(f, 70, 0x3c5650, 0x6a9a78, 0xd8a860); who(f, 0, 32, { glad: true }); who(f, 1, 52, { glad: true, mem: 1 }, true); } },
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
  to.rect(x - 1, y - 1, w + 2, h + 2, 0x1a1220); if (!f) {   // four paper corners and nothing between them yet
    to.rect(x, y, w, h, 0x33283a); for (const [i, j, a, b] of [[0, 0, 1, 1], [w - 1, 0, -1, 1], [0, h - 1, 1, -1], [w - 1, h - 1, -1, -1]]) for (let q = 0; q < 4; q++) for (let v = 0; v < 4 - q; v++) to.set(x + i + a * q, y + j + b * v, 0xa89050);
    if (k === 1) text(to, "?", x + (w >> 1) - 1, y + (h >> 1) - 2, 0xa89050); return; }
  to.rect(x - 1, y - 1, w + 2, h + 2, 0xf4ead8); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) to.set(x + i, y + j, f.get(Math.floor(i * d + d / 2), Math.floor(j * d + d / 2)));
}
export function print(to: Fb, room: string, x: number, y: number) { const f = photo(room); if (!f) return; to.rect(x - 3, y + 3, PW + 10, PH + 14, 0x000000, 0.35); to.rect(x - 5, y - 5, PW + 10, PH + 14, 0xf4ead8); to.blit(f, x, y); }
