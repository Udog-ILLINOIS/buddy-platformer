// The two climbers. The man: blue hood with a curled tip, yellow scarf, a borrowed navy coat, a plaster on
// his cheek. His twin: the same shape, all orange. As his memory returns (mem 0 to 1) his own face comes back.
import { Fb, mix, type Col } from "./gfx.ts";

export interface Pose {
  who: 0 | 1;
  move: "stand" | "walk" | "up" | "down" | "sit" | "top" | "crouch" | "brake" | "turn" | "push";   // top: the highest point of a jump
  step: number;               // walk frame 0-7; a foot comes down on 0 and on 4
  arm: "none" | "wave";
  wig: number; blink: boolean; look: number; breath: number; glad: boolean; mem?: number;
  sq?: number;                // squashed (-4) to stretched (3), in whole pixels. The face is never touched
  flow?: number; rise?: number; flap?: number;   // the scarf and the tip of the hood: how far they trail behind (-2 to 3) and up (-1 to 3), and the wave in them (0-3). Left out: the old still scarf
}
const INK = 0x2c1a28;
export const PAL: Record<string, Col>[] = [0, 1].map(who => {
  const hood = who ? 0xf28a3c : 0x5aa2c8, coat = who ? 0xc4601f : 0x2e4478, dark = who ? 0x6a2f14 : 0x18213f;
  return {
    hood, hoodHi: mix(hood, 0xffffff, 0.4), hoodSh: mix(hood, dark, 0.35),
    coat, coatHi: mix(coat, 0xffffff, 0.18), coatSh: mix(coat, dark, 0.45), hem: mix(coat, dark, 0.65),
    leg: who ? 0x8a4018 : 0x55546a, legSh: who ? 0x6a2f14 : 0x3c3a4e, boot: who ? 0x7a3714 : 0x453446, bootHi: who ? 0xb05a26 : 0x7a5f70,
    scarf: who ? 0xffc27a : 0xf7d777, scarf2: who ? 0xe89a50 : 0xc99a3e,
    skin: who ? 0xf9b063 : 0xf4dcc4, skinSh: who ? 0xe08e44 : 0xd2a48e, hair: who ? 0xd97430 : 0x4a2c34,
  };
});
/** One foot through a whole walk: [forward, off the ground]. The other foot is half a walk behind. */
const WALK: [number, number][] = [[3, 0], [1, 0], [0, 0], [-2, 0], [-3, 1], [-1, 2], [1, 2], [3, 1]], BOB = [0, 0, -1, -1, 0, 0, -1, -1], ARM = [-1, -1, 0, 1, 1, 1, 0, -1];
// which rows and columns of a body go first when it is squashed, and are doubled first when it is stretched: never the eyes
const ROWS = [9, 1, 8, 10].map(y => y + 7), COLS = [2, 7].map(x => x + 8);
function squashed(s: Fb, n: number): Fb {
  const rows = ROWS.slice(0, Math.abs(n)), cols = COLS.slice(0, Math.abs(n) >> 1), o = new Fb(s.w, s.h), ys: number[] = [], xs: number[] = [];
  for (let y = 0; y < s.h; y++) { const k = rows.includes(y); if (n < 0 ? !k : true) ys.push(y); if (n > 0 && k) ys.push(y); }
  for (let x = 0; x < s.w; x++) { const k = cols.includes(x); if (n > 0 ? !k : true) xs.push(x); if (n < 0 && k) xs.push(x); }
  const dy = ys.length - s.h, dx = (xs.length - s.w) >> 1;   // the feet stay where they are
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) { const v = ys[y + dy], u = xs[x + dx]; if (v !== undefined && u !== undefined) o.p[y * s.w + x] = s.p[v * s.w + u]; }
  return o;
}
const cache = new Map<string, Fb>();
export const HW = 26, HH = 24, HX = 8, HY = 7;    // sprite size, and where the 10 x 14 body sits in it

export function hero(p: Pose): Fb {
  const id = `${p.who}${p.move}${p.step}${p.arm}${p.wig}${p.blink}${p.look},${p.breath}${p.glad}${p.mem ?? 0},${p.sq ?? 0},${p.flow},${p.rise},${p.flap}`;
  const hit = cache.get(id); if (hit) return hit;
  if (cache.size > 3000) cache.clear();
  const s = new Fb(HW, HH), m = p.who ? p.mem ?? 0 : 0, A = PAL[p.who], P = m ? { ...A, skin: mix(A.skin, PAL[0].skin, m), skinSh: mix(A.skinSh, PAL[0].skinSh, m), hair: mix(A.hair, PAL[0].hair, m) } : A;
  const px = (x: number, y: number, w: number, h: number, c: Col) => s.rect(HX + x, HY + y, w, h, c);
  const M = p.move, sit = M === "sit", air = M === "up" || M === "down" || M === "top", walk = M === "walk", live = p.flow !== undefined, low = M === "crouch" ? 2 : 0;
  const bob = walk ? BOB[p.step] : 0;
  const u = sit ? 3 : bob + low, br = M === "stand" || sit ? p.breath : 0, lean = !live ? 0 : walk || M === "push" ? 1 : M === "brake" ? -1 : 0;
  const boot = (x: number, y: number) => { px(x, y, 3, 2, P.boot); px(x + 2, y, 1, 1, P.bootHi); };
  if (sit) { px(3, 11, 6, 2, P.leg); px(8, 11, 3, 3, P.boot); px(10, 11, 1, 1, P.bootHi); }
  else if (air) {
    if (M === "up") { px(2, 10, 2, 2, P.legSh); boot(0, 12); px(6, 9, 2, 2, P.leg); boot(6, 11); }   // pushed off with one foot, the other knee up
    else if (M === "top") { px(2, 10, 2, 1, P.legSh); boot(1, 11); px(6, 10, 2, 1, P.leg); boot(6, 11); }   // both tucked in
    else { px(2, 10, 2, 2, P.legSh); boot(1, 12); px(6, 10, 2, 2, P.leg); boot(7, 12); }   // reaching for the ground
  } else {
    const [a, la] = walk ? WALK[(p.step + 4) % 8] : [0, 0], [b, lb] = walk ? WALK[p.step] : [0, 0];
    const fa = walk ? 3 + a : M === "crouch" ? 0 : M === "brake" ? 4 : M === "turn" ? -1 : M === "push" ? 0 : 2, fb = walk ? 5 + b : M === "crouch" ? 7 : M === "brake" ? 8 : M === "turn" ? 4 : 6;
    px(fa + (fa < 2 ? 1 : 0), 11, 2, 1, P.legSh); boot(fa, 12 - la);
    px(fb - (fb > 6 ? 1 : 0), 11, 2, 1, P.leg); boot(fb, 12 - lb);
  }
  const swing = walk ? ARM[p.step] : 0, busy = p.arm !== "none";
  // far arm, coat, belt line
  if (!busy) air ? px(-1, M === "down" ? 4 : 6, 2, 3, P.coatSh) : px(0, 6 + u - swing, 2, 4, P.coatSh);
  px(1, 6 + u, 8, sit ? 5 : 6 - Math.min(0, bob) - low, P.coat);
  px(1, 7 + u, 1, 4 - low, P.coatHi); px(8, 7 + u, 1, 4 - low, P.coatSh);
  px(1, 11 + (sit ? 2 : bob), 8, 1, P.hem);
  px(6, 8 + u, 1, 1, P.hem); if (!low) px(6, 10 + u, 1, 1, P.hem);
  // the head leans into a run, and back when stopping
  const h = u + br, H = (x: number, y: number, w: number, hh: number, c: Col) => px(x + lean, y + h, w, hh, c);
  // hood: round, with a curl at the tip that lags behind
  H(1, -1, 8, 1, P.hood); H(0, 0, 10, 7, P.hood); H(-1, 1, 1, 5, P.hood); H(1, 7, 8, 1, P.hoodSh);
  H(1, 0, 4, 1, P.hoodHi); H(0, 1, 1, 3, P.hoodHi);
  H(-1, 5, 1, 2, P.hoodSh); H(0, 6, 2, 1, P.hoodSh);
  const lag = live ? Math.max(-1, Math.min(2, p.flow!)) : walk || air ? 1 : 0, lift = live ? -Math.max(-1, Math.min(1, p.rise!)) : M === "down" ? -1 : M === "up" ? 1 : 0, rag = Math.max(0, lag);
  H(1, -2, 5, 1, P.hood); H(1 - lag, -3, 3, 1, P.hood); if (lag > 1) H(1, -3, 1, 1, P.hood); H(-1 - lag, -3 + lift, 2, 1, P.hood); H(-1 - lag, -2 + lift, 1, 1, P.hoodSh); if (lift < 0) H(-rag, -3, 1, 1, P.hood); H(2, -2, 1, 1, P.hoodHi);
  // face
  const l = p.look, f = M === "turn" ? -2 : 0;   // turning round, they look at you for a moment
  H(3 + f, 1, f ? 8 : 7, 5, P.hoodSh); H(4 + f, 2, 6, 4, P.skin); H(4 + f, 2, 5, 1, P.hair); H(4 + f, 5, 1, 1, P.skinSh);
  if (p.blink) { H(5 + l + f, 4, 1, 1, INK); H(8 + l + f, 4, 1, 1, INK); }
  else { H(5 + l + f, 3, 1, 2, INK); H(8 + l + f, 3, 1, 2, INK); }
  if (!p.who) { H(9 + f, 5, 1, 1, 0xe7b98e); if (p.glad) H(6 + f, 5, 2, 1, 0xa84a50); }
  else if (p.glad && m >= 0.6) H(6 + f, 5, 2, 1, 0xa84a50);
  else if (p.glad) { H(5 + l + f, 3, 1, 1, P.skin); H(8 + l + f, 3, 1, 1, P.skin); H(4 + l + f, 4, 1, 1, INK); H(9 + f, 4, 1, 1, INK); }
  // scarf
  H(1, 7, 8, 1, P.scarf); H(3, 7, 1, 1, P.scarf2);
  if (live) {   // it hangs from the back of the neck and points where the air pushes it
    const fl = p.flow!, ri = p.rise!, vx = -fl, vy = 1.2 - ri, n = Math.hypot(vx, vy) || 1, wild = Math.min(1.3, (Math.hypot(fl, ri) - 0.8) * 0.6), long = Math.min(7, 3 + Math.abs(fl) + Math.abs(ri));
    for (let i = 0; i <= long && 7 + u + vy / n * i < 12.5; i++) { const k = wild > 0 ? Math.sin(i * 1.1 - p.flap! * 1.571) * wild * i / long : 0; px((fl < 0 ? 2 : 0) + lean + vx / n * i - vy / n * k, 7.5 + u + vy / n * i + vx / n * k, 1 + (i < long - 1 && Math.abs(vy) > Math.abs(vx) ? 1 : 0), 1 + (i < long - 1 && Math.abs(vy) <= Math.abs(vx) ? 1 : 0), i > long - 2 ? P.scarf2 : P.scarf); }
  }
  else if (lag) { const f = p.step & 1; px(-3, 7 + u - f + lift, 5, 1, P.scarf); px(-5, 7 + u + f - 1 + lift, 2, 1, P.scarf2); }
  else { px(0, 8 + u, 2, 3, P.scarf); px(0, 10 + u, 2, 1, P.scarf2); }
  // near arm. In the air the hand keeps clear of the face: right beside it, it looked like a beak
  if (p.arm === "wave") { px(9, 3 + u, 2, 5, P.coat); px(9 + p.wig, 1 + u, 2, 2, P.skin); }
  else if (M === "down") { px(9, 7, 2, 2, P.coatHi); px(11, 5, 1, 3, P.coatHi); px(11, 3, 1, 2, P.skin); }
  else if (air) { px(9, 7, 2, 2, P.coatHi); px(11, M === "up" ? 6 : 8, 1, 2, P.skin); }
  else if (M === "push") { px(8, 7 + u, 2, 2, P.coatSh); px(10, 7 + u, 1, 2, P.skin); }
  else if (low) { px(8, 9, 2, 2, P.coatSh); px(10, 10, 2, 1, P.skin); }
  else if (M === "brake" || M === "turn") { px(7, 7, 2, 3, P.coatSh); px(9, 8, 2, 1, P.coatSh); px(11, 8, 1, 1, P.skin); }
  else { px(7, 7 + u, 2, 4, P.coatSh); px(7 + swing, 11 + u, 2, 1, P.skin); }
  const out = (p.sq ? squashed(s, p.sq) : s).outlined(INK);
  cache.set(id, out); return out;
}
