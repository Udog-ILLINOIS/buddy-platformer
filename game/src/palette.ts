// Every floor is painted from one box of colours. Light, shadow and mist may mix whatever they like: at the end each pixel takes the nearest colour from the box, so nothing on a floor can clash.
import { Fb, mix, type Col } from "./gfx.ts";
import { PAL } from "./hero.ts";
import { PIECE } from "./backdrop.ts";
const lin = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
/** Oklab: distances in it are what the eye sees. */
export function lab(c: Col): [number, number, number] {
  const r = lin[c >> 16], g = lin[(c >> 8) & 255], b = lin[c & 255], l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0815 * b), m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b), s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
}
export interface Box { c: Col[]; l: [number, number, number][]; near: Int32Array }
const boxes = new Map<string, Box>();
interface Tones { sky: [Col, Col]; mid?: Col; wall: Col; wallHi: Col; wallSh: Col; lip: Col; lipHi: Col; wood: Col; far: Col; far2: Col; lamp: Col }
export function palette(zone: number, L: Tones): Box {
  const key = `${zone} ${L.sky[0]}`, had = boxes.get(key); if (had) return had;
  const INK = 0x1a1220, COLD = [0x1e0e14, 0x1c0c1c, 0x08161e, 0x1a1238, 0x120e30, 0x1a1238][zone], all: Col[] = [INK, mix(L.wallSh, 0x08040c, 0.35), ...PIECE[zone], 0xffffff, 0xfff0d8, 0xffe0a0, 0xffd27a, 0xfff6d8, L.wallSh, L.wall, L.wallHi];
  const ramp = (c: Col, dark = [0.72, 0.5, 0.26], light = [0.22, 0.45]) => { for (const k of dark) all.push(mix(c, COLD, k)); all.push(c); for (const k of light) all.push(mix(c, L.lamp, k)); };   // shadows go cold, lights take the colour of the lamp
  const inside = zone !== 3 && zone !== 5, wall = mix(L.sky[0], L.sky[1], 0.6);
  if (inside) { ramp(wall, [0.7, 0.52, 0.36, 0.2, 0.1], [0.12, 0.26, 0.42]); ramp(L.far, [0.4, 0.2]); const lo = mix(wall, L.far, zone === 0 ? 0.32 : 0.45); for (const k of [0, 0.15, 0.3]) all.push(mix(lo, 0x0a0406, k), mix(wall, 0x0a0406, k)); } else for (let i = 0; i <= 6; i++) { const k = i / 6; all.push(L.mid === undefined ? mix(L.sky[0], L.sky[1], k) : k < 0.6 ? mix(L.sky[0], L.mid, k / 0.6) : mix(L.mid, L.sky[1], (k - 0.6) / 0.4)); }
  if (zone === 3) all.push(0xdfe8d8, 0xb4cfcc, 0x9dbcc4, 0xa89aa8, 0x7a9fb4, 0xb0706a, 0x8a5a60, 0xe0ecf0, 0xc4d8e4, 0xa8c4d4); if (zone === 5) all.push(0xeca080, 0xb0607a, 0x8a4c74, 0x64386a, 0xc88898, 0x9a86b0, 0x483058);
  ramp(L.lip); all.push(L.lipHi); ramp(L.wood, [0.6, 0.34], [0.3]);
  for (const c of [0xf0605a, 0x58d0a0, 0xf0c84a, 0xffa040, 0x6ab8ff]) all.push(mix(c, INK, 0.62), mix(c, INK, 0.32), c, mix(c, 0xffffff, 0.45));
  for (const g of [0xffa040, 0x6ab8ff]) for (const k of [0.26, 0.48]) all.push(mix(inside ? wall : L.sky[1], g, k), mix(mix(inside ? wall : L.sky[1], g, k), COLD, 0.25));   // coloured glass, in the light and out of it
  if (!inside) for (let i = 0; i <= 4; i++) all.push(mix(L.mid === undefined || i > 2 ? mix(L.sky[0], L.sky[1], i / 4) : mix(L.sky[0], L.mid, i / 2), 0xe0e8f0, 0.28));   // wind you can see through
  for (const p of PAL) for (const c of Object.values(p)) all.push(c);
  const c = [...new Set(all)], b = { c, l: c.map(lab), near: new Int32Array(1 << 18).fill(-1) }; boxes.set(key, b); return b;
}
export function snap(fb: Fb, b: Box, x0: number, w: number) {
  for (let y = 0; y < fb.h; y++) for (let i = y * fb.w + x0, e = i + w; i < e; i++) {
    const c = fb.p[i], k = ((c >> 18) << 12) | (((c >> 10) & 63) << 6) | ((c >> 2) & 63); let n = b.near[k];
    if (n < 0) { const q = lab(c); let best = 9; for (let j = 0; j < b.l.length; j++) { const l = b.l[j], d = (l[0] - q[0]) ** 2 * 1.6 + (l[1] - q[1]) ** 2 + (l[2] - q[2]) ** 2; if (d < best) { best = d; n = b.c[j]; } } b.near[k] = n; }
    fb.p[i] = n;
  }
}
