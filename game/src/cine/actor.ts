// The twins as puppets: the same two people as the 14-pixel ones in the rooms, seen from closer.
// A pose is plain numbers. Hands and feet are placed (the elbows and knees follow), so a planted foot stays planted.
import { Fb, mix, type Col } from "../gfx.ts";
import { R3, v, at, dir, mul, move, turn, type V, type M, type Mat } from "./r3.ts";

export type Mouth = "" | "smile" | "grin" | "o" | "flat" | "sad";
export interface Pose3 {
  p: V; yaw: number; hip: number; lean: number; roll: number; twist: number; sq: number;   // root; hip: how far the hips sink
  hy: number; hp: number; hr: number;                   // head: yaw, pitch (+ down), roll
  L: V; R: V;                                            // hands, from the shoulder: [out to the side, up, forward]
  fL: V; fR: V; tL: number; tR: number;                  // feet from the root: [side, height, forward], and toe pitch
  grip: number; st: number;                             // grip: a closed hand; st: how far a reaching arm stretches
  open: number; lx: number; ly: number; brow: number; mouth: Mouth;   // eyes 0..1, where they look -1..1, brow -1 worried .. 1 raised
}
export const REST: Pose3 = { p: [0, 0, 0], yaw: 0, hip: 0, lean: 0, roll: 0, twist: 0, sq: 0, hy: 0, hp: 0, hr: 0, L: [0.07, -0.33, 0.05], R: [0.07, -0.33, 0.05], fL: [0.11, 0, 0], fR: [0.11, 0, 0], tL: 0, tR: 0, grip: 0, st: 0, open: 1, lx: 0, ly: 0, brow: 0, mouth: "" };
export const HIP = 0.36, SH = 0.37, HEAD = 0.305;         // hip height, hip to shoulder, shoulder to head middle

const INK = 0x2c1a28;
interface Suit { hood: Mat; rim: Mat; coat: Mat; sleeve: Mat; leg: Mat; boot: Mat; scarf: Mat; skin: Mat; hair: Mat; btn: Mat; skinC: Col }
/** The parents: the same hoods, longer legs. */
export interface Grown { hood: Col; coat: Col; dark: Col; scarf: Col }
export const GROWN: Grown[] = [{ hood: 0xc8687a, coat: 0x7a3a52, dark: 0x33182c, scarf: 0xf4e0c8 }, { hood: 0x6a9a78, coat: 0x3c5650, dark: 0x16262c, scarf: 0xd8a860 }];
function suit(who: number, mem: number, up?: Grown): Suit {
  const hood = up?.hood ?? (who ? 0xf28a3c : 0x5aa2c8), coat = up?.coat ?? (who ? 0xc4601f : 0x2e4478), dark = up?.dark ?? (who ? 0x6a2f14 : 0x18213f), g = up ? 3 + who : 1 + who; if (up) { who = 0; }
  const skin = mix(who ? 0xf9b063 : 0xf4dcc4, 0xf4dcc4, who ? mem : 1), skSh = mix(who ? 0xe08e44 : 0xd2a48e, 0xd2a48e, who ? mem : 1), hair = mix(who ? 0xd97430 : 0x4a2c34, 0x4a2c34, who ? mem : 1);
  const m = (c: Col, part: number, sh = mix(c, dark, 0.45), hi = mix(c, 0xffffff, 0.3)): Mat => ({ c, sh, hi, group: g, part });
  return { hood: m(hood, 1), rim: m(mix(hood, dark, 0.3), 1), coat: m(coat, 2, mix(coat, dark, 0.55), mix(coat, 0xffffff, 0.16)), sleeve: m(mix(coat, 0xffffff, 0.05), 3, mix(coat, dark, 0.5), mix(coat, 0xffffff, 0.2)), leg: m(who ? 0x8a4018 : 0x55546a, 4), boot: m(who ? 0x7a3714 : 0x453446, 5, undefined, who ? 0xb05a26 : 0x7a5f70), scarf: up ? m(up.scarf, 6) : m(who ? 0xffc27a : 0xf7d777, 6, who ? 0xe89a50 : 0xc99a3e, who ? 0xffe0b0 : 0xfff2b0), skin: m(skin, 7, skSh, mix(skin, 0xffffff, 0.25)), hair: m(hair, 8), btn: m(mix(coat, dark, 0.65), 2), skinC: skin };
}

/** One of the twins. Keeps the parts that swing (hood tip, scarf end), so it has to be stepped in order. */
export class Actor {
  who: 0 | 1; mem: number; s: Suit; tip: V[] = []; tail: V[] = []; private pt: V[] = []; private pl: V[] = [];
  pose: Pose3 = REST; head!: M; chest!: M; hands: [V, V] = [[0, 0, 0], [0, 0, 0]]; wind: V = [0, 0, 0]; up: boolean; tk = 1; lk = 1;   // tk, lk: how much longer the body and the legs are
  constructor(who: 0 | 1, mem = 0, up?: Grown) { this.who = who; this.mem = mem; this.s = suit(who, mem, up); this.up = !!up; if (up) { this.tk = who ? 1.32 : 1.18; this.lk = who ? 1.95 : 1.5; } }   // one tall, one less so
  /** Weight: every joint follows its pose like a spring, the chest quickest, the hands last, so moves wind up, overshoot and
   *  never start or stop together. Second-order response: f = how quick, z = how damped, r < 0 = a small move the other way first. */
  private sp = new Map<string, [number, number, number]>();
  spring(p: Pose3, dt: number): Pose3 {
    const one = (k: string, x: number, f: number, z: number, r: number): number => { const s = this.sp.get(k); if (!s || dt === 0) { this.sp.set(k, [x, 0, x]); return x; } const k1 = z / (Math.PI * f), k2 = 1 / (6.2832 * f) ** 2, k3 = r * z / (6.2832 * f), xd = (x - s[2]) / dt; s[2] = x; s[0] += dt * s[1]; s[1] += dt * (x + k3 * xd - s[0] - k1 * s[1]) / Math.max(k2, dt * dt / 2 + dt * k1 / 2, dt * k1); return s[0]; };
    const o = { ...p }; for (const [c, f, z, r] of [["twist", 4.5, 0.7, -0.3], ["lean", 4.5, 0.7, -0.2], ["roll", 4, 0.65, -0.2], ["hy", 3.8, 0.7, -0.35], ["hp", 3.8, 0.62, -0.35], ["hr", 3.4, 0.6, -0.3]] as const) o[c] = one(c, p[c], f, z, r);
    for (const c of ["L", "R"] as const) o[c] = [0, 1, 2].map(i => one(c + i, p[c][i], c === "L" ? 3.5 : 3.3, 0.6, -0.5)) as unknown as V;
    // the body answers its arms: it leans away from a raised one
    const lift = Math.max(0, o.L[1] + 0.05) - Math.max(0, o.R[1] + 0.05); const reach = (h: V) => Math.max(0, h[1] + 0.05) * (h[0] - 0.2), sw = reach(o.L) - reach(o.R); o.roll = o.roll - lift * 0.22 + sw * 1.3; o.hr = o.hr + lift * 0.16 - sw * 1.2; o.twist = o.twist + sw * 1.0; return o;   // and rocks with a waving one
  }
  /** Work out where everything is; `dt` 0 = arrive here without any swing. */
  set(p: Pose3, dt: number) {
    this.pose = p; const root = mul(move(p.p), turn(p.yaw)), LEG = 0.345 * this.lk;
    // the hips come down as far as the longer step needs, measured from the real joints: a leg never stretches
    const lean = turn(p.twist, p.lean, p.roll); let hy = (HIP - 0.02) * this.lk + 0.02 - p.hip;
    if (p.p[1] < 0.001) for (const [f, sd] of [[p.fL, 1], [p.fR, -1]] as [V, number][]) { const j = dir(lean, [0.09 * sd, 0.02, 0]), d = Math.hypot(f[0] * sd - j[0], f[2] - j[2]); hy = Math.min(hy, f[1] + 0.07 - j[1] + Math.sqrt(Math.max(0.01, LEG * LEG - d * d))); }
    const hip = mul(root, mul(move([0, hy, 0]), lean));
    this.chest = hip; this.reach(); const neck = at(hip, [0, SH * this.tk * (1 - p.sq * 0.5), 0]);
    this.head = mul(move(v.add(neck, dir(hip, [0, HEAD * (1 - p.sq * 0.4), 0.02]))), mul(turn(p.yaw + p.twist), mul(turn(0, p.lean * 0.35, p.roll * 0.4), turn(p.hy, p.hp, p.hr))));
    // the tip of the hood and the end of the scarf: little ropes
    const rope = (anchor: V, restDirs: V[], cur: V[], old: V[], stiff: number, grav: number): void => {
      const rest: V[] = []; let q = anchor; for (const d of restDirs) { q = v.add(q, d); rest.push(q); }
      if (!cur.length || dt === 0) { cur.length = 0; old.length = 0; rest.forEach(r => { cur.push(r); old.push(r); }); return; }
      for (let i = 0; i < cur.length; i++) {
        const vel = v.mul(v.sub(cur[i], old[i]), 0.86); old[i] = cur[i];
        const w = v.mul(this.wind, (0.6 + 0.4 * i) * 0.0022); let n = v.add(v.add(cur[i], vel), v.add(v.mul(v.sub(rest[i], cur[i]), stiff), w)); n = [n[0], n[1] - grav, n[2]];
        const base = i ? cur[i - 1] : anchor, l = v.len(restDirs[i]), d = v.sub(n, base); cur[i] = v.add(base, v.mul(v.norm(d), l));
      }
    };
    const H = this.head, C = hip, sw = 1 - Math.min(0.75, v.len(this.wind) * 0.22);
    rope(at(H, [0, 0.27, -0.12]), [dir(H, [0, 0.12, -0.08]), dir(H, [0, 0.075, -0.10]), dir(H, [0, -0.005, -0.10]), dir(H, [0, -0.045, -0.05])], this.tip, this.pt, 0.16 * sw, 0.0004);
    rope(at(C, [-0.13, SH * this.tk - 0.02, -0.13]), [dir(C, [-0.03, -0.09, -0.05]), dir(C, [-0.01, -0.10, -0.03]), dir(C, [0, -0.09, -0.01])], this.tail, this.pl, 0.07 * sw, 0.0012);
  }
  private reach() {   // hands stop where the arms end
    ([[this.pose.L, 1], [this.pose.R, -1]] as [V, number][]).forEach(([h, sd], i) => { const y = 0.30 * this.tk * (1 - this.pose.sq * 0.5), R = 0.385 * this.tk * (1 + this.pose.st), sh = at(this.chest, [0.155 * sd, y, 0]), hand = at(this.chest, [0.155 * sd + h[0] * sd, y + h[1], h[2]]), d = v.sub(hand, sh), l = v.len(d); this.hands[i] = l > R ? v.add(sh, v.mul(d, R / l)) : hand; });
  }
  draw(r: R3) {
    const p = this.pose, s = this.s, C = this.chest, H = this.head, root = mul(move(p.p), turn(p.yaw)); r.detail = r.cam.f / r.project(H.o)[2] > 90 ? 1.9 : 1;
    const stretch = (1 - p.sq * 0.5) * this.tk, bl = 0.175 * this.lk, al = 0.195 * this.tk * (1 + p.st);
    // legs: hip joint to foot, knee forward
    ([[p.fL, 1, p.tL], [p.fR, -1, p.tR]] as [V, number, number][]).forEach(([f, sd, toe]) => {
      const foot = at(root, [f[0] * sd, f[1] + 0.07, f[2]]), hj = at(C, [0.09 * sd, 0.02, 0]), k = bend(hj, foot, bl, bl, dir(root, [0.15 * sd, 0, 1]));
      r.limb(hj, k, 0.075, 0.07, s.leg, 8); r.limb(k, foot, 0.07, 0.065, s.leg, 8);
      const d = v.sub(k, C.o), up = v.dot(d, C.y) + 0.13, out = v.dot(d, C.z); if (up > -0.02 && out > 0.06) { r.limb(hj, k, 0.098, 0.092, s.coat, 9); }   // a raised knee lifts the coat, it doesn't come through it
      const F = mul(move(foot), turn(p.yaw + (sd * 0.12), toe)); r.ball(mul(F, move([0, -0.005, 0.045])), [0.078, 0.068, 0.13], s.boot, 10);
    });
    // the coat: a bell that sways a little with the hips
    const flare = 0.02 + Math.min(0.05, Math.abs(p.fL[2] - p.fR[2]) * 0.09);
    r.lathe(C, [[0.02, -0.13], [0.215 + flare, -0.13], [0.225 + flare, -0.10], [0.205, 0.02], [0.185, 0.16 * stretch], [0.165, 0.28 * stretch], [0.10, 0.36 * stretch], [0.02, 0.39 * stretch]], s.coat, 16, 1, 0.86);
    for (const y of [0.02, 0.13, 0.24]) r.ball(mul(C, move([0.02, y * stretch, 0.185 - y * 0.09])), [0.02, 0.02, 0.02], s.btn, 6, false);
    // arms
    [1, -1].forEach((sd, i) => {
      const sh = at(C, [0.155 * sd, 0.30 * stretch, 0]), hand = this.hands[i], e = bend(sh, hand, al, al, dir(C, [0.55 * sd, -0.55, -0.75]));
      r.limb(sh, e, 0.075, 0.068, s.sleeve, 8); r.limb(e, v.lerp(e, hand, 0.82), 0.068, 0.074, s.sleeve, 8); const u = v.norm(v.sub(hand, e)), side = v.norm(v.cross(u, dir(C, [0, 0, 1]))), h = i ? p.R : p.L;
      if (h[1] < -0.1 || p.grip > 0.5) r.ball({ ...C, o: hand }, [0.064, 0.064, 0.064], s.skin, 9);
      else { r.ball({ ...C, o: hand }, [0.062, 0.062, 0.05], s.skin, 9); for (const [a, l] of [[-0.55, 0.085], [0, 0.105], [0.55, 0.085], [1.5 * sd, 0.09]]) r.limb(hand, v.add(hand, v.add(v.mul(u, Math.cos(a) * l), v.mul(side, Math.sin(a) * l))), 0.03, 0.026, s.skin, 6); }
    });
    // scarf
    r.lathe({ ...C, o: at(C, [0, 0.335 * stretch, 0]) }, [[0.10, -0.055], [0.185, -0.045], [0.205, 0], [0.18, 0.045], [0.10, 0.055]], s.scarf, 14, 1, 0.95);
    let q = at(C, [-0.13, SH * this.tk - 0.02, -0.13]); this.tail.forEach((t, i) => { r.limb(q, t, 0.045 + i * 0.004, 0.049 + i * 0.004, s.scarf, 7); q = t; });
    r.limb(at(C, [-0.10, SH * this.tk - 0.02, -0.14]), at(C, [0.0, SH * this.tk - 0.15, -0.2]), 0.04, 0.046, s.scarf, 7);   // the short end of the knot: with one end only it read as a 7
    // head: hood, rim, face, fringe
    r.ball(mul(H, move([0, 0.02, -0.03])), [0.315, 0.305, 0.30], s.hood, 18);
    r.lathe(mul(H, mul(move([0, -0.015, 0.165]), turn(0, Math.PI / 2))), [[0.215, 0.03], [0.262, 0.015], [0.272, -0.03], [0.255, -0.08], [0.22, -0.09]], s.rim, 18, 1, 0.92);
    r.ball(mul(H, move([0, -0.02, 0.10])), [0.222, 0.205, 0.175], s.skin, 16);
    r.ball(mul(H, mul(move([0.02, 0.135, 0.15]), turn(0, 0.2, -0.12))), [0.165, 0.05, 0.078], s.hair, 12, false);
    q = at(H, [0, 0.24, -0.10]); this.tip.forEach((t, i) => { r.limb(q, t, [0.135, 0.095, 0.066, 0.045][i], [0.095, 0.066, 0.045, 0.03][i], s.hood, 9); q = t; }); r.detail = 1;
  }
  /** Eyes and mouth, drawn as pixels where the face is, so they never shimmer. */
  face(r: R3, fb: Fb) {
    const p = this.pose, H = this.head, look = v.norm(v.sub(r.cam.o, H.o)), scale = r.cam.f / r.project(H.o)[2];   // pixels per unit
    const spot = (x: number, y: number): { x: number; y: number; k: number } | null => {
      const u = Math.max(-0.95, Math.min(0.95, x / 0.222)), w = Math.max(-0.9, Math.min(0.9, y / 0.205)), z = Math.sqrt(Math.max(0, 1 - u * u - w * w)), P = at(H, [x, y - 0.02, 0.10 + z * 0.175]), n = v.norm(dir(H, [u / 0.222, w / 0.205, z / 0.175]));
      const k = v.dot(n, look); if (k < 0.26) return null; const s = r.project(P), X = Math.round(s[0]), Y = Math.round(s[1]); if (X < 0 || Y < 0 || X >= r.w || Y >= r.h) return null;
      return s[2] > r.z[Y * r.w + X] + 0.07 ? null : { x: s[0], y: s[1], k };
    };
    const eh = Math.max(2, Math.round(0.118 * scale)), ew = Math.max(1, Math.round(0.047 * scale)), big = scale > 60;
    const EX = 0.088, ox = p.lx * 0.028, oy = p.ly * 0.02;
    [-1, 1].forEach(sd => {
      const e = spot(sd * EX + ox, -0.022 + oy); if (!e) return; const w = Math.max(1, Math.round(ew * Math.min(1, e.k * 1.25))), h = Math.max(1, Math.round(eh * p.open)), x = Math.round(e.x - w / 2), y = Math.round(e.y - eh / 2) + (eh - h);
      if (p.mouth === "grin" && p.open < 0.5 && eh > 3) { const q = Math.max(3, Math.round(ew * 1.8)); for (let i = 0; i < q; i++) fb.set(x - Math.floor((q - w) / 2) + i, y - Math.round(Math.sin((i + 0.5) / q * Math.PI) * (eh > 6 ? 2 : 1)), INK); if (big) for (let i = 1; i < q - 1; i++) fb.set(x - Math.floor((q - w) / 2) + i, y - Math.round(Math.sin((i + 0.5) / q * Math.PI) * 2) + 1, INK); }
      else if (big && h === 1) { const q = Math.max(4, Math.round(ew * 1.9)), x0 = x - Math.floor((q - w) / 2); for (let i = 0; i < q; i++) { const d = Math.round(Math.sin((i + 0.5) / q * Math.PI) * 2); fb.rect(x0 + i, y - 2 + d, 1, 2, INK); } }
      else { fb.rect(x, y, w, h, INK); const lid = big && h > 1 && h < eh * 0.8; if (lid) fb.rect(x - 1, y, w + 2, 1, INK); if (h === 1 && w < 4 && scale > 30) fb.rect(x - 1, y, w + 2, 1, INK); if (big && h > 4 && !lid && e.k > 0.62) { const g = Math.max(1, Math.round(ew * 0.4)); fb.rect(x + (p.lx > 0.3 ? w - g : 0) + (w > 3 ? 1 : 0) * (p.lx > 0.3 ? -1 : 1), y + 1, g, Math.max(1, Math.round(eh * 0.25)), 0xffffff); } }
      if (scale > 38) { const b = spot(sd * EX + ox * 0.6, 0.062 + oy * 0.5 + p.brow * 0.014); if (b) { const bw = Math.max(2, Math.round(0.075 * scale * Math.min(1, b.k * 1.2))), tilt = p.brow < 0 ? -p.brow : 0, c = mix(this.s.skinC, INK, 0.62); for (let i = 0; i < bw; i++) { const inner = sd > 0 ? 1 - i / (bw - 1) : i / (bw - 1); fb.set(Math.round(b.x - bw / 2) + i, Math.round(b.y - inner * tilt * 0.045 * scale), c); if (big) fb.set(Math.round(b.x - bw / 2) + i, Math.round(b.y - inner * tilt * 0.045 * scale) + 1, c); } } }
    });
    const m = spot(p.lx * 0.012, -0.112); if (m && p.mouth) {
      const w = Math.max(2, Math.round((p.mouth === "o" ? 0.045 : p.mouth === "flat" || p.mouth === "sad" ? 0.07 : 0.10) * scale * Math.min(1, m.k * 1.15))), x = Math.round(m.x - w / 2), y = Math.round(m.y), C = 0x9a3f48;
      if (p.mouth === "o") { const h = Math.max(1, Math.round(0.05 * scale)); for (let j = 0; j < h; j++) { const cut = h > 3 && (j === 0 || j === h - 1) ? 1 : 0; fb.rect(x + cut, y + j, w - cut * 2, 1, h > 3 && j >= h - 2 ? 0xd06a68 : 0x7a2c3c); } }
      else if (p.mouth === "flat") fb.rect(x, y, w, 1, INK);
      else if (p.mouth === "grin") { const h = Math.max(1, Math.round(0.05 * scale)); for (let j = 0; j < h; j++) fb.rect(x + Math.floor(j * j / (h * 0.9)), y + j, Math.max(1, w - 2 * Math.floor(j * j / (h * 0.9))), 1, j === 0 && big ? 0xfff4e8 : C); }
      else for (let i = 0; i < w; i++) { const c = Math.abs(i - (w - 1) / 2) / ((w - 1) / 2 || 1), d = Math.round(c * c * Math.max(1, 0.03 * scale)); fb.set(x + i, y + (p.mouth === "smile" ? -d : d) + (p.mouth === "smile" ? 1 : 0), INK); }
    }
  }
}
/** Where the joint goes between a and b for two bones, leaning towards `hint`. */
export function bend(a: V, b: V, la: number, lb: number, hint: V): V {
  const d = v.sub(b, a), l = Math.min(v.len(d), (la + lb) * 0.999), u = v.norm(d), x = (la * la - lb * lb + l * l) / (2 * l || 1), y = Math.sqrt(Math.max(0, la * la - x * x));
  let h = v.sub(hint, v.mul(u, v.dot(hint, u))); h = v.norm(h); return v.add(a, v.add(v.mul(u, x), v.mul(h, y)));
}
/** Two hands that hold each other: one mitten closed over the other, and its thumb. `side`: 1 seen from in front, -1 from behind. */
export function clasp(r: R3, a: V, b: V, side: number) {
  if (v.len(v.sub(a, b)) > 0.15) return; const m = v.lerp(a, b, 0.5), z = 0.03 * side;
  r.limb(v.add(m, [0.05, 0.012, z]), v.add(m, [-0.03, -0.012, z]), 0.062, 0.056, { c: 0xf4d0ac, group: 1, part: 60 }, 8, false); r.limb(v.add(m, [0.03, 0.05, z * 1.6]), v.add(m, [-0.03, 0.04, z * 1.8]), 0.02, 0.018, { c: 0xffe2c4, group: 1, part: 61 }, 5, false);
}
