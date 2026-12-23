// The memories: small photographs, each with one line. Before you, everyone he copied went away.
// (Words and pictures are a first draft, to be replaced by the author's own.)
import { Fb, mix } from "./gfx.ts";
import { hero, HX, HY, type Pose } from "./hero.ts";
import { LOOKS, paintBack } from "./scene.ts";

export const PW = 96, PH = 66;
interface Photo { room: string; line: string; zone: number; paint: (f: Fb) => void }
const who = (f: Fb, id: 0 | 1, x: number, o: Partial<Pose> = {}, flip = false) => f.blit(hero({ who: id, move: "stand", step: 0, arm: "none", wig: 0, blink: false, look: 0, breath: 0, glad: false, ...o }), x - HX, 54 - 14 - HY, { flip });
const dog = (f: Fb, x: number, c: number) => { const d = mix(c, 0x1a1220, 0.4); f.rect(x, 46, 11, 5, c); f.rect(x + 9, 42, 6, 5, c); f.rect(x + 14, 44, 2, 2, d); f.rect(x + 9, 40, 2, 3, d); f.set(x + 12, 43, 0x1a1220); f.rect(x + 1, 51, 2, 3, d); f.rect(x + 8, 51, 2, 3, d); f.rect(x - 2, 43, 2, 4, c); };
const bird = (f: Fb, x: number, y: number) => { f.rect(x, y, 5, 3, 0x3a4a6a); f.rect(x + 4, y - 1, 3, 3, 0x3a4a6a); f.set(x + 7, y, 0xf0b040); f.rect(x - 3, y - 2, 4, 2, 0x5a6a8a); };

export const PHOTOS: Photo[] = [
  { room: "Watch me", zone: 3, line: "a dog tilted its head, so he did too. then the dog ran home.", paint: f => { dog(f, 22, 0x9a6a48); who(f, 1, 56, {}, true); } },
  { room: "Amber", zone: 3, line: "a bird taught him to look up. he couldn't do the rest.", paint: f => { bird(f, 62, 14); who(f, 1, 34); } },
  { room: "Dress rehearsal", zone: 5, line: "someone taught him to walk like them. he walked behind them until the road ended.", paint: f => { who(f, 1, 24, { move: "walk", step: 2 }); f.rect(72, 34, 6, 20, 0x2a2038, 0.6); f.disc(75, 31, 4, 0x2a2038, 0.6); } },
  { room: "Elevator", zone: 5, line: "he practised being tall. nobody came to see.", paint: f => { f.rect(30, 48, 30, 6, 0x4a3a50); f.blit(hero({ who: 1, move: "up", step: 0, arm: "none", wig: 0, blink: false, look: 0, breath: 0, glad: false }), 38 - HX, 24 - HY); } },
  { room: "Lift off", zone: 0, line: "this one is new. you're both in it.", paint: f => { who(f, 0, 34, { glad: true }); who(f, 1, 52, { glad: true }, true); } },
];
const cache = new Map<string, Fb>();
export function photo(room: string): Fb | null {
  const p = PHOTOS.find(x => x.room === room); if (!p) return null;
  let f = cache.get(room); if (f) return f;
  f = new Fb(PW, PH, 0); paintBack(f, p.zone, LOOKS[p.zone], 5); f.rect(0, 54, PW, PH - 54, mix(LOOKS[p.zone].wall, 0x000000, 0.1)); f.rect(0, 54, PW, 1, LOOKS[p.zone].lip); p.paint(f);
  for (let i = 0; i < f.p.length; i++) f.p[i] = mix(f.p[i], 0xd8a878, 0.22);   // a little faded
  cache.set(room, f); return f;
}
export function print(to: Fb, room: string, x: number, y: number) { const f = photo(room); if (!f) return; to.rect(x - 3, y + 3, PW + 10, PH + 14, 0x000000, 0.35); to.rect(x - 5, y - 5, PW + 10, PH + 14, 0xf4ead8); to.blit(f, x, y); }
