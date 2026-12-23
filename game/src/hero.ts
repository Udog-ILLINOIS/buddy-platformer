// The two climbers. The man: blue hood with a curled tip, yellow scarf, a borrowed navy coat, a plaster on
// his cheek. His twin: the same shape, all orange. As his memory returns (mem 0 to 1) his own face comes back.
import { Fb, mix, type Col } from "./gfx.ts";

export interface Pose {
  who: 0 | 1;
  move: "stand" | "walk" | "up" | "down" | "sit";
  step: number;               // walk frame 0-5
  arm: "none" | "wave";
  wig: number; blink: boolean; look: number; breath: number; glad: boolean; mem?: number;
}
const INK = 0x2c1a28;
const PAL: Record<string, Col>[] = [0, 1].map(who => {
  const hood = who ? 0xf28a3c : 0x5aa2c8, coat = who ? 0xc4601f : 0x2e4478, dark = who ? 0x6a2f14 : 0x18213f;
  return {
    hood, hoodHi: mix(hood, 0xffffff, 0.4), hoodSh: mix(hood, dark, 0.35),
    coat, coatHi: mix(coat, 0xffffff, 0.18), coatSh: mix(coat, dark, 0.45), hem: mix(coat, dark, 0.65),
    leg: who ? 0x8a4018 : 0x55546a, legSh: who ? 0x6a2f14 : 0x3c3a4e, boot: who ? 0x7a3714 : 0x453446, bootHi: who ? 0xb05a26 : 0x7a5f70,
    scarf: who ? 0xffc27a : 0xf7d777, scarf2: who ? 0xe89a50 : 0xc99a3e,
    skin: who ? 0xf9b063 : 0xf4dcc4, skinSh: who ? 0xe08e44 : 0xd2a48e, hair: who ? 0xd97430 : 0x4a2c34,
  };
});
const WALK: [number, number][] = [[2, 0], [1, 0], [0, 1], [-2, 0], [-1, 0], [0, 1]];
const cache = new Map<string, Fb>();
export const HW = 26, HH = 24, HX = 8, HY = 7;    // sprite size, and where the 10 x 14 body sits in it

export function hero(p: Pose): Fb {
  const id = Object.values(p).join();
  const hit = cache.get(id); if (hit) return hit;
  const s = new Fb(HW, HH), m = p.who ? p.mem ?? 0 : 0, A = PAL[p.who], P = m ? { ...A, skin: mix(A.skin, PAL[0].skin, m), skinSh: mix(A.skinSh, PAL[0].skinSh, m), hair: mix(A.hair, PAL[0].hair, m) } : A;
  const px = (x: number, y: number, w: number, h: number, c: Col) => s.rect(HX + x, HY + y, w, h, c);
  const sit = p.move === "sit", air = p.move === "up" || p.move === "down", walk = p.move === "walk";
  const bob = walk ? (WALK[p.step][1] ? -1 : 0) : 0;
  const u = sit ? 3 : bob, br = !walk && !air ? p.breath : 0;
  const boot = (x: number, y: number) => { px(x, y, 3, 2, P.boot); px(x + 2, y, 1, 1, P.bootHi); };
  if (sit) { px(3, 11, 6, 2, P.leg); px(8, 11, 3, 3, P.boot); px(10, 11, 1, 1, P.bootHi); }
  else if (air) {
    if (p.move === "up") { px(2, 10, 2, 2, P.legSh); boot(1, 12); px(6, 9, 2, 2, P.leg); boot(6, 11); }
    else { px(2, 10, 2, 2, P.legSh); boot(1, 12); px(6, 10, 2, 2, P.leg); boot(7, 12); }
  } else {
    const [a, la] = walk ? WALK[(p.step + 3) % 6] : [0, 0], [b, lb] = walk ? WALK[p.step] : [0, 0];
    px(2 + a, 11, 2, 1, P.legSh); boot(2 + a, 12 - la);
    px(6 + b, 11, 2, 1, P.leg); boot(6 + b, 12 - lb);
  }
  const swing = walk ? [1, 1, 0, -1, -1, 0][p.step] : 0, busy = p.arm !== "none";
  // far arm, coat, belt line
  if (!busy) air ? px(-1, 4, 2, 3, P.coatSh) : px(0, 6 + u - swing, 2, 4, P.coatSh);
  px(1, 6 + u, 8, sit ? 5 : 6 - Math.min(0, bob), P.coat);
  px(1, 7 + u, 1, 4, P.coatHi); px(8, 7 + u, 1, 4, P.coatSh);
  px(1, 11 + (sit ? 2 : bob), 8, 1, P.hem);
  px(6, 8 + u, 1, 1, P.hem); px(6, 10 + u, 1, 1, P.hem);
  // hood: round, with a curl at the tip that lags behind
  const h = u + br;
  px(1, -1 + h, 8, 1, P.hood); px(0, h, 10, 7, P.hood); px(-1, 1 + h, 1, 5, P.hood); px(1, 7 + h, 8, 1, P.hoodSh);
  px(1, h, 4, 1, P.hoodHi); px(0, 1 + h, 1, 3, P.hoodHi);
  px(-1, 5 + h, 1, 2, P.hoodSh); px(0, 6 + h, 2, 1, P.hoodSh);
  const lag = walk || air ? 1 : 0, lift = p.move === "down" ? -1 : p.move === "up" ? 1 : 0;
  px(1, -2 + h, 5, 1, P.hood); px(1 - lag, -3 + h, 3, 1, P.hood); px(-1 - lag, -3 + h + lift, 2, 1, P.hood); px(-1 - lag, -2 + h + lift, 1, 1, P.hoodSh); px(2, -2 + h, 1, 1, P.hoodHi);
  // face
  const l = p.look;
  px(3, 1 + h, 7, 5, P.hoodSh); px(4, 2 + h, 6, 4, P.skin); px(4, 2 + h, 5, 1, P.hair); px(4, 5 + h, 1, 1, P.skinSh);
  if (p.blink) { px(5 + l, 4 + h, 1, 1, INK); px(8 + l, 4 + h, 1, 1, INK); }
  else { px(5 + l, 3 + h, 1, 2, INK); px(8 + l, 3 + h, 1, 2, INK); }
  if (!p.who) { px(9, 5 + h, 1, 1, 0xe7b98e); if (p.glad) px(6, 5 + h, 2, 1, 0xa84a50); }
  else if (p.glad && m >= 0.6) px(6, 5 + h, 2, 1, 0xa84a50);
  else if (p.glad) { px(5 + l, 3 + h, 1, 1, P.skin); px(8 + l, 3 + h, 1, 1, P.skin); px(4 + l, 4 + h, 1, 1, INK); px(9, 4 + h, 1, 1, INK); }
  // scarf
  px(1, 7 + h, 8, 1, P.scarf); px(3, 7 + h, 1, 1, P.scarf2);
  if (lag) { const f = p.step & 1; px(-3, 7 + u - f + lift, 5, 1, P.scarf); px(-5, 7 + u + f - 1 + lift, 2, 1, P.scarf2); }
  else { px(0, 8 + u, 2, 3, P.scarf); px(0, 10 + u, 2, 1, P.scarf2); }
  // near arm
  if (p.arm === "wave") { px(9, 3 + u, 2, 5, P.coat); px(9 + p.wig, 1 + u, 2, 2, P.skin); }
  else if (air) { px(9, 5, 2, 3, P.coat); px(10, 3, 2, 2, P.skin); }
  else { px(7, 7 + u + (swing > 0 ? 0 : 0), 2, 4, P.coatSh); px(7 + swing, 11 + u, 2, 1, P.skin); }
  const out = s.outlined(INK);
  cache.set(id, out); return out;
}
