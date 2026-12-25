// The title: the tower at sunset, and the twins in front of it.
import { Fb, bayer, hash, mix } from "./gfx.ts";
import { hero, HX, HY, type Pose } from "./hero.ts";
import { VW, VH } from "./scene.ts";

let still: Fb | null = null;
function sunset(): Fb {
  const f = new Fb(VW, VH, 0), bands = [0x12132c, 0x3d275c, 0xa9608a, 0xfaa998, 0xfde0bc];
  for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) { const v = (y / 168) * 5 + (bayer(x, y) - 0.5) * 0.5; f.p[y * VW + x] = bands[Math.max(0, Math.min(4, Math.floor(v)))]; }
  f.disc(292, 150, 26, 0xfff2d4);
  for (let i = 0; i < 60; i++) f.blend(Math.floor(hash(i, 1) * VW), Math.floor(hash(i, 2) * 70), 0xffffff, 0.4 + hash(i, 3) * 0.6);
  const long = (x: number, y: number, w: number, c: number, a: number) => { for (let j = -2; j <= 2; j++) { const k = w * Math.sqrt(1 - (j / 3) ** 2) * (0.8 + 0.2 * hash(x, j + 9)); for (let i = -k; i <= k; i++) if (bayer(x + i + 99 | 0, y + j + 99) < a) f.set(Math.round(x + i), y + j, j > 0 ? mix(c, 0x3d275c, 0.18) : c); } };
  for (const [x, y, w, c] of [[60, 128, 46, 0xfdc8a8], [150, 114, 30, 0xf0a0a0], [236, 124, 38, 0xfdc8a8], [350, 108, 34, 0xe898a0], [24, 98, 26, 0xc87898], [200, 88, 40, 0xb87098]] as const) long(x, y, w, c, 0.95);   // evening clouds
  for (const [n, base, high, c] of [[1, 160, 14, 0xc88a98], [2, 170, 12, 0x7a5070]] as const) for (let x = 0; x < VW; x++) { const h = base - Math.round((Math.sin(x / (38 / n) + n * 2) + Math.sin(x / (17 / n) + n)) * high * 0.35); f.rect(x, h, 1, VH - h, c); if (n === 2 && hash(x, 7) < 0.05) { f.rect(x, h - 4, 1, 4, c); f.rect(x - 1, h - 3, 3, 2, c); } }   // hills, and trees on the near ones
  for (const [x, y] of [[206, 60], [214, 64], [225, 58]]) { f.set(x - 2, y - 1, 0x2a1c38); f.set(x - 1, y, 0x2a1c38); f.set(x, y + 1, 0x2a1c38); f.set(x + 1, y, 0x2a1c38); f.set(x + 2, y - 1, 0x2a1c38); }
  for (let y = 22; y < 180; y++) { const k = y < 44 ? (y - 22) * 0.42 : 9 + (y > 48 && y < 54 ? 2 : 0) + (y - 44) * 0.035; for (let x = Math.round(292 - k); x <= 292 + k; x++) f.set(x, y, 0x271a33); }
  for (let i = 0; i < 6; i++) f.rect(290 + (i % 2) * 5 - 3, 54 + i * 19, 3, 5, 0x5a3a48);
  for (let y = 44; y < 176; y++) { const k = 9 + (y - 44) * 0.035; f.set(Math.round(292 - k), y, 0xc07888); if (y % 9 === 0) f.rect(292 - Math.round(k) + 3 + (y * 7) % 11, y, 4, 1, 0x35243f); }   // the evening on its edge, a few stones
  for (let x = 0; x < VW; x++) { const h = 178 - Math.floor(hash(x, 4) * 5); f.rect(x, h, 1, VH - h, 0x191022); }
  return f;
}
export function figure(fb: Fb, t: number, who: 0 | 1, x: number, y: number, o: Partial<Pose> = {}, flip = false) {
  fb.blit(hero({ who, move: "stand", step: 0, arm: "none", wig: Math.floor(t / 9) % 2, blink: (t + who * 77) % 210 < 6, look: 0, breath: Math.floor((t + who * 30) / 36) % 2, glad: false, ...o }), x - HX, y - 14 - HY, { flip });
}
/** lit: the lamp on top burns again, once you have finished the story. */
export function drawTower(fb: Fb, t: number, lit = false) {
  fb.copy(still ??= sunset()); if (lit) { fb.disc(292, 40, 16 + Math.sin(t / 14), 0xffd890, 0.14); fb.disc(292, 40, 9, 0xffe0a0, 0.25); fb.rect(289, 37, 6, 6, 0xfff0c0); }
  for (let x = 0; x < VW; x += 3) { const h = 3 + Math.floor(hash(x, 21) * 4), s = Math.round(Math.sin(t / 40 + x / 24) * 1.2); fb.rect(x, 180 - h, 1, h, 0x191022); fb.set(x + s, 179 - h, 0x191022); }   // grass in the wind
  const q = t % 520; figure(fb, t, 0, 62, 181, { arm: q > 380 && q < 460 ? "wave" : "none" }); figure(fb, t, 1, 90, 181, { arm: q > 440 ? "wave" : "none" }, true);
}
