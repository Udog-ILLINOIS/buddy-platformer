// The title: the tower at sunset, and the twins in front of it.
import { Fb, bayer, hash } from "./gfx.ts";
import { hero, HX, HY, type Pose } from "./hero.ts";
import { VW, VH } from "./scene.ts";

let still: Fb | null = null;
function sunset(): Fb {
  const f = new Fb(VW, VH, 0), bands = [0x12132c, 0x3d275c, 0xa9608a, 0xfaa998, 0xfde0bc];
  for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) { const v = (y / 168) * 5 + (bayer(x, y) - 0.5) * 0.5; f.p[y * VW + x] = bands[Math.max(0, Math.min(4, Math.floor(v)))]; }
  f.disc(292, 150, 26, 0xfff2d4);
  for (let i = 0; i < 60; i++) f.blend(Math.floor(hash(i, 1) * VW), Math.floor(hash(i, 2) * 70), 0xffffff, 0.4 + hash(i, 3) * 0.6);
  for (let y = 22; y < 180; y++) { const k = y < 44 ? (y - 22) * 0.42 : 9 + (y > 48 && y < 54 ? 2 : 0) + (y - 44) * 0.035; for (let x = Math.round(292 - k); x <= 292 + k; x++) f.set(x, y, 0x271a33); }
  for (let i = 0; i < 6; i++) f.rect(290 + (i % 2) * 5 - 3, 54 + i * 19, 3, 5, i ? 0x5a3a48 : 0xffd27a);
  for (let x = 0; x < VW; x++) { const h = 178 - Math.floor(hash(x, 4) * 5); f.rect(x, h, 1, VH - h, 0x191022); }
  return f;
}
export function figure(fb: Fb, t: number, who: 0 | 1, x: number, y: number, o: Partial<Pose> = {}, flip = false) {
  fb.blit(hero({ who, move: "stand", step: 0, arm: "none", wig: Math.floor(t / 9) % 2, blink: (t + who * 77) % 210 < 6, look: 0, breath: Math.floor((t + who * 30) / 36) % 2, glad: false, ...o }), x - HX, y - 14 - HY, { flip });
}
export function drawTower(fb: Fb, t: number) {
  fb.copy(still ??= sunset()); if (t % 240 < 200) fb.rect(287, 54, 3, 5, 0xffe6a0);
  const q = t % 520; figure(fb, t, 0, 62, 181, { arm: q > 380 && q < 460 ? "wave" : "none" }); figure(fb, t, 1, 90, 181, { arm: q > 440 ? "wave" : "none" }, true);
}
