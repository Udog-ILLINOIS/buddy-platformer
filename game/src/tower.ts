// The title: the lamp house at sunset, and the twins in front of it. And the page between floors: the house cut open.
import { Fb, bayer, hash, mix } from "./gfx.ts";
import { hero, HX, HY, type Pose } from "./hero.ts";
import { VW, VH } from "./scene.ts";
import { building, base, FLOORS } from "./building.ts";

let still: Fb | null = null;
function sunset(): Fb {
  const f = new Fb(VW, VH, 0), bands = [0x12132c, 0x3d275c, 0xa9608a, 0xfaa998, 0xfde0bc];
  for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) { const v = (y / 168) * 5 + (bayer(x, y) - 0.5) * 0.5; f.p[y * VW + x] = bands[Math.max(0, Math.min(4, Math.floor(v)))]; }
  f.disc(236, 146, 24, 0xfff2d4);
  for (let i = 0; i < 60; i++) f.blend(Math.floor(hash(i, 1) * VW), Math.floor(hash(i, 2) * 70), 0xffffff, 0.4 + hash(i, 3) * 0.6);
  const long = (x: number, y: number, w: number, c: number, a: number) => { for (let j = -2; j <= 2; j++) { const k = w * Math.sqrt(1 - (j / 3) ** 2) * (0.8 + 0.2 * hash(x, j + 9)); for (let i = -k; i <= k; i++) if (bayer(x + i + 99 | 0, y + j + 99) < a) f.set(Math.round(x + i), y + j, j > 0 ? mix(c, 0x3d275c, 0.18) : c); } };
  for (const [x, y, w, c] of [[60, 128, 46, 0xfdc8a8], [150, 114, 30, 0xf0a0a0], [236, 124, 38, 0xfdc8a8], [350, 108, 34, 0xe898a0], [24, 98, 26, 0xc87898], [200, 88, 40, 0xb87098]] as const) long(x, y, w, c, 0.95);   // evening clouds
  for (const [n, base, high, c] of [[1, 160, 14, 0xc88a98], [2, 170, 12, 0x7a5070]] as const) for (let x = 0; x < VW; x++) { const h = base - Math.round((Math.sin(x / (38 / n) + n * 2) + Math.sin(x / (17 / n) + n)) * high * 0.35); f.rect(x, h, 1, VH - h, c); if (n === 2 && hash(x, 7) < 0.05) { f.rect(x, h - 4, 1, 4, c); f.rect(x - 1, h - 3, 3, 2, c); } }   // hills, and trees on the near ones
  for (const [x, y] of [[206, 60], [214, 64], [225, 58]]) { f.set(x - 2, y - 1, 0x2a1c38); f.set(x - 1, y, 0x2a1c38); f.set(x, y + 1, 0x2a1c38); f.set(x + 1, y, 0x2a1c38); f.set(x + 2, y - 1, 0x2a1c38); }
  for (let x = 0; x < VW; x++) { const h = 178 - Math.floor(hash(x, 4) * 5); f.rect(x, h, 1, VH - h, 0x191022); }
  return f;
}
export function figure(fb: Fb, t: number, who: 0 | 1, x: number, y: number, o: Partial<Pose> = {}, flip = false) {
  fb.blit(hero({ who, move: "stand", step: 0, arm: "none", wig: Math.floor(t / 9) % 2, blink: (t + who * 77) % 210 < 6, look: 0, breath: Math.floor((t + who * 30) / 36) % 2, glad: false, ...o }), x - HX, y - 14 - HY, { flip });
}
/** Where the house stands on the title. */
const HX0 = 312, FOOT = 180;
/** lit: the lamp on top burns again, once you have finished the story. Before that, one window of the inn. */
export function drawTower(fb: Fb, t: number, lit = false, people = true) {
  fb.copy(still ??= sunset()); building(fb, HX0, FOOT, 1, { c: 0x2c1d3c, edge: 0xd08890, lit: i => lit ? (i === 3 ? 0 : 0.9) : i === 0 ? 0.9 : 0, lamp: lit ? 0.92 + 0.08 * Math.sin(t / 14) : 0 });
  for (let x = 0; x < VW; x += 3) { const h = 3 + Math.floor(hash(x, 21) * 4), s = Math.round(Math.sin(t / 40 + x / 24) * 1.2); fb.rect(x, 180 - h, 1, h, 0x191022); fb.set(x + s, 179 - h, 0x191022); }   // grass in the wind
  if (!people) return; const q = t % 520; figure(fb, t, 0, 222, 181, { arm: q > 380 && q < 460 ? "wave" : "none" }); figure(fb, t, 1, 250, 181, { arm: q > 440 ? "wave" : "none" }, true);
}

/** The inside of each floor, on the page between floors. */
const INSIDE = [0x7a4c34, 0x8a3440, 0x2e6258, 0x6f9fb8, 0x4c4284, 0xb0606c];
/** How long the page between floors stays when nobody touches a key: long enough to read it at 15 letters a second, and two seconds more. */
export const pageTime = (tell: string[]) => 120 + Math.round(tell.join(" ").length * 4);
/** When the twins leave the old floor, and when they reach the new one. */
const GO1 = 26, GO2 = 74, UP2 = 112;
/** The page between floors: the house cut open, and the two of them going up one. t: frames since it opened; from: the floor they leave (-1: they only arrive). */
export function drawHouse(fb: Fb, t: number, floor: number, from: number) {
  for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) fb.p[y * VW + x] = bayer(x, y) < (y - 40) / 260 ? 0x241a3a : 0x171228;
  for (let i = 0; i < 44; i++) fb.blend(Math.floor(hash(i, 1) * VW), Math.floor(hash(i, 2) * 150), 0xffffff, 0.15 + hash(i, 3) * 0.3);
  const X = 298, F = 204, K = 1.24, there = t >= GO2 || from < 0, now = there ? floor : from, e = Math.max(0, Math.min(1, (t - GO2) / 24)), c = 0x3a2a4e;
  fb.rect(0, F, VW, VH - F, 0x0e0a18);
  // floors they have been through keep a little light; the one they are on is bright; what is above is still dark
  building(fb, X, F, K, { c, edge: 0x6a5078, open: i => { const seen = i < floor || i === from, on = i === now; return on ? mix(INSIDE[i], 0xffd8a0, 0.12 * (there && from >= 0 ? e : 1)) : seen ? mix(INSIDE[i], 0x171228, 0.62) : mix(INSIDE[i], 0x171228, 0.88); } });
  const f = FLOORS[now], y = Math.round(F - (base(now) + 1.5) * K), w = f.w * K - 12, out = Math.max(0, Math.min(1, (t - GO1) / (GO2 - GO1 - 4))), inn = Math.max(0, Math.min(1, (t - (from < 0 ? 10 : GO2)) / (UP2 - GO2)));
  for (const who of [1, 0] as const) {
    const home = X + (who ? 7 : -7), x = there ? X + w - (w - (home - X)) * inn : home + (X + w - home) * out, go = there ? inn < 1 : out > 0, s = Math.floor(t / 4 + who * 3) % 8;
    if (!there && out >= 1 || there && inn <= 0) continue;
    figure(fb, t, who, Math.round(x), y + 1, go ? { move: "walk", step: s } : {}, there ? go || who === 1 : false);
  }
}
