// A very small 3D renderer that draws straight into game pixels: flat bands of light, hard shadows, ink
// outlines, no smoothing. The films are played by 3D puppets so that a head can turn and a camera can
// choose its angle, but every frame still belongs to the same pixel world as the rooms.
import { Fb, mix, bayer, type Col } from "../gfx.ts";

export type V = [number, number, number];
export const v = {
  add: (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k], dot: (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a: V) => Math.hypot(a[0], a[1], a[2]), norm: (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k],
};
/** A stiff frame: three axes and a place. */
export interface M { x: V; y: V; z: V; o: V }
export const ID: M = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], o: [0, 0, 0] };
export const dir = (m: M, p: V): V => [m.x[0] * p[0] + m.y[0] * p[1] + m.z[0] * p[2], m.x[1] * p[0] + m.y[1] * p[1] + m.z[1] * p[2], m.x[2] * p[0] + m.y[2] * p[1] + m.z[2] * p[2]];
export const at = (m: M, p: V): V => v.add(dir(m, p), m.o);
export const mul = (a: M, b: M): M => ({ x: dir(a, b.x), y: dir(a, b.y), z: dir(a, b.z), o: at(a, b.o) });
export const move = (o: V): M => ({ ...ID, o });
/** Turn: pitch about x, then roll about z, then yaw about y. */
export const turn = (yaw: number, pitch = 0, roll = 0): M => {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  const Y: M = { x: [cy, 0, -sy], y: [0, 1, 0], z: [sy, 0, cy], o: [0, 0, 0] }, X: M = { x: [1, 0, 0], y: [0, cp, sp], z: [0, -sp, cp], o: [0, 0, 0] }, Z: M = { x: [cr, sr, 0], y: [-sr, cr, 0], z: [0, 0, 1], o: [0, 0, 0] };
  return mul(Y, mul(Z, X));
};

/** What a surface looks like. `tex` paints it from its place in the world. */
export interface Mat { c: Col; sh?: Col; hi?: Col; glow?: boolean; tex?: (p: V, n: V) => Col; group: number; part?: number; line?: boolean; dither?: number }
export interface Light { p: V; r: number; k: number; c: Col }
export interface Look3 { key: V; keyC: Col; keyK: number; amb: number; shade: Col; lights: Light[]; fog?: { from: number; to: number; c: Col } }
export interface Cam { from: V; to: V; fov: number; shiftX?: number; shiftY?: number }

const SM = 640;
export class R3 {
  w: number; h: number; z: Float32Array; nx: Float32Array; ny: Float32Array; nz: Float32Array; mt: Int16Array;
  mats: Mat[] = []; ids = new Map<Mat, number>();
  cam!: { o: V; x: V; y: V; z: V; f: number; cx: number; cy: number };
  look!: Look3; sm = new Float32Array(SM * SM); private smBase = new Float32Array(SM * SM); private L!: { x: V; y: V; z: V; o: V; s: number };
  tris = 0; detail = 1;   // detail: rounder shapes for close shots
  private base: { z: Float32Array; nx: Float32Array; ny: Float32Array; nz: Float32Array; mt: Int16Array; tc: Int32Array; on: Int32Array; off: Int32Array; si: Int32Array; sz: Float32Array; lit: string } | null = null;   // tc: painted colour; on, off: finished colour in and out of the sun; si, sz: where to ask the shadow map
  constructor(w: number, h: number) { this.w = w; this.h = h; const n = w * h; this.z = new Float32Array(n); this.nx = new Float32Array(n); this.ny = new Float32Array(n); this.nz = new Float32Array(n); this.mt = new Int16Array(n); }
  aim(c: Cam) {
    const z = v.norm(v.sub(c.to, c.from)), x = v.norm(v.cross(z, [0, 1, 0])), y = v.cross(x, z);
    this.cam = { o: c.from, x, y, z, f: (this.h / 2) / Math.tan(c.fov * Math.PI / 360), cx: this.w / 2 + (c.shiftX ?? 0), cy: this.h / 2 + (c.shiftY ?? 0) };
  }
  /** `center`, `size`: the part of the world that can throw and catch shadows. */
  begin(look: Look3, center: V, size: number) {
    this.look = look; this.z.fill(1e9); this.mt.fill(-1); this.sm.fill(1e9); this.tris = 0; this.base = null; this.mats = []; this.ids.clear();
    const z = v.mul(v.norm(look.key), -1), x = v.norm(v.cross(z, Math.abs(z[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), y = v.cross(x, z);
    this.L = { x, y, z, o: center, s: SM / (size * 2) };
  }
  /** Keep everything drawn so far (the set): later frames with the same camera start from it. */
  keep() { this.base = { z: this.z.slice(), nx: this.nx.slice(), ny: this.ny.slice(), nz: this.nz.slice(), mt: this.mt.slice(), tc: new Int32Array(this.mt.length).fill(-1), on: new Int32Array(this.mt.length).fill(-1), off: new Int32Array(this.mt.length).fill(-1), si: new Int32Array(this.mt.length).fill(-3), sz: new Float32Array(this.mt.length), lit: "" }; this.smBase.set(this.sm); }
  again() { const b = this.base!; this.z.set(b.z); this.nx.set(b.nx); this.ny.set(b.ny); this.nz.set(b.nz); this.mt.set(b.mt); this.sm.set(this.smBase); }
  private id(m: Mat) { let i = this.ids.get(m); if (i === undefined) { i = this.mats.length; this.mats.push(m); this.ids.set(m, i); } return i; }
  project(p: V): [number, number, number] { const c = this.cam, d = v.sub(p, c.o), z = v.dot(d, c.z); return [c.cx + v.dot(d, c.x) / z * c.f, c.cy - v.dot(d, c.y) / z * c.f, z]; }

  tri(a: V, b: V, c: V, na: V, nb: V, nc: V, m: Mat, shadow = true, solid = false) {
    this.tris++;
    const cam = this.cam;
    if (solid) {   // the far side of a closed shape is hidden by its near side, from the camera and from the light
      const D = this.L.z; if (shadow && !(v.dot(na, D) > 0.02 && v.dot(nb, D) > 0.02 && v.dot(nc, D) > 0.02)) this.shadowTri(a, b, c);
      if (v.dot(na, v.sub(a, cam.o)) > 0 && v.dot(nb, v.sub(b, cam.o)) > 0 && v.dot(nc, v.sub(c, cam.o)) > 0) return;
    } else if (shadow) this.shadowTri(a, b, c);
    const P = [a, b, c].map(p => { const d = v.sub(p, cam.o); return [v.dot(d, cam.x), v.dot(d, cam.y), v.dot(d, cam.z)] as V; }), N = [na, nb, nc], NEAR = 0.05;
    let poly = P.map((p, i) => ({ p, n: N[i] }));
    if (poly.some(q => q.p[2] < NEAR)) {
      const out: typeof poly = [];
      for (let i = 0; i < poly.length; i++) { const s = poly[i], e = poly[(i + 1) % poly.length], si = s.p[2] >= NEAR, ei = e.p[2] >= NEAR; if (si) out.push(s); if (si !== ei) { const k = (NEAR - s.p[2]) / (e.p[2] - s.p[2]); out.push({ p: v.lerp(s.p, e.p, k), n: v.lerp(s.n, e.n, k) }); } }
      poly = out; if (poly.length < 3) return;
    }
    const id = this.id(m), S = poly.map(q => { const iz = 1 / q.p[2]; return [cam.cx + q.p[0] * iz * cam.f, cam.cy - q.p[1] * iz * cam.f, iz]; });
    for (let i = 1; i + 1 < poly.length; i++) this.fill(S[0], S[i], S[i + 1], poly[0].n, poly[i].n, poly[i + 1].n, id);
  }
  private fill(a: number[], b: number[], c: number[], na: V, nb: V, nc: V, id: number) {
    const W = this.w, H = this.h, area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(area) < 1e-9) return;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0]))), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    const ia = 1 / area;
    for (let y = y0; y <= y1; y++) for (let x = x0, inside = false; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const u = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) * ia, w = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) * ia, t = 1 - u - w;
      if (u < 0 || w < 0 || t < 0) { if (inside) break; continue; } inside = true;
      const iz = u * a[2] + w * b[2] + t * c[2], z = 1 / iz, k = y * W + x; if (z >= this.z[k]) continue;
      const pu = u * a[2] * z, pw = w * b[2] * z, pt = t * c[2] * z;
      this.z[k] = z; this.mt[k] = id; this.nx[k] = na[0] * pu + nb[0] * pw + nc[0] * pt; this.ny[k] = na[1] * pu + nb[1] * pw + nc[1] * pt; this.nz[k] = na[2] * pu + nb[2] * pw + nc[2] * pt;
    }
  }
  private lp(p: V): V { const L = this.L, d = v.sub(p, L.o); return [SM / 2 + v.dot(d, L.x) * L.s, SM / 2 + v.dot(d, L.y) * L.s, v.dot(d, L.z)]; }
  private shadowTri(p: V, q: V, r: V) {
    const a = this.lp(p), b = this.lp(q), c = this.lp(r), area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(area) < 1e-9) return;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(SM - 1, Math.ceil(Math.max(a[0], b[0], c[0]))), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(SM - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    const ia = 1 / area;
    for (let y = y0; y <= y1; y++) for (let x = x0, inside = false; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5, u = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) * ia, w = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) * ia, t = 1 - u - w;
      if (u < 0 || w < 0 || t < 0) { if (inside) break; continue; } inside = true;
      const z = u * a[2] + w * b[2] + t * c[2], k = y * SM + x; if (z < this.sm[k]) this.sm[k] = z;
    }
  }

  // ---------------------------------------------------------------- shapes
  /** An egg: half sizes s, in frame m. */
  ball(m: M, s: V, mat: Mat, n = 14, shadow = true) {
    n = Math.round(n * this.detail);
    const rows = Math.max(5, Math.round(n * 0.6)), P: V[][] = [], N: V[][] = [];
    for (let j = 0; j <= rows; j++) { const a = (j / rows - 0.5) * Math.PI, y = Math.sin(a), r = Math.cos(a), pr: V[] = [], nr: V[] = []; for (let i = 0; i <= n; i++) { const b = i / n * Math.PI * 2, x = Math.cos(b) * r, z = Math.sin(b) * r; pr.push(at(m, [x * s[0], y * s[1], z * s[2]])); nr.push(v.norm(dir(m, [x / s[0], y / s[1], z / s[2]]))); } P.push(pr); N.push(nr); }
    this.grid(P, N, mat, shadow, true);
  }
  /** A limb or cone from a to b, round at both ends. */
  limb(a: V, b: V, ra: number, rb: number, mat: Mat, n = 10, shadow = true) {
    n = Math.round(n * this.detail);
    const ax = v.norm(v.sub(b, a)), s = v.norm(v.cross(ax, Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), t = v.cross(ax, s), P: V[][] = [], N: V[][] = [];
    const ring = (c: V, r: number, up: number) => { const pr: V[] = [], nr: V[] = []; for (let i = 0; i <= n; i++) { const q = i / n * Math.PI * 2, d = v.add(v.mul(s, Math.cos(q)), v.mul(t, Math.sin(q))); pr.push(v.add(c, v.mul(d, r * Math.sqrt(1 - up * up)))); nr.push(v.norm(v.add(v.mul(d, Math.sqrt(1 - up * up)), v.mul(ax, up)))); } P.push(pr); N.push(nr); };
    for (const u of [-1, -0.7, -0.3]) ring(v.add(a, v.mul(ax, u * ra)), ra, u); ring(a, ra, 0); ring(b, rb, 0); for (const u of [0.3, 0.7, 1]) ring(v.add(b, v.mul(ax, u * rb)), rb, u);
    this.grid(P, N, mat, shadow, true);
  }
  /** Something turned on a lathe: [radius, height] from the bottom up; `sx` `sz` flatten it, `bend` moves each ring. */
  lathe(m: M, prof: [number, number][], mat: Mat, n = 16, sx = 1, sz = 1, bend?: (h: number, a: number) => V, shadow = true) {
    n = Math.round(n * this.detail);
    const P: V[][] = [], N: V[][] = [];
    prof.forEach(([r, y], j) => {
      const q = prof[Math.min(prof.length - 1, j + 1)], p = prof[Math.max(0, j - 1)], dr = q[0] - p[0], dy = q[1] - p[1] || 1e-6, pr: V[] = [], nr: V[] = [];
      for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, x = Math.cos(a), z = Math.sin(a), b = bend ? bend(y, a) : [0, 0, 0]; pr.push(at(m, [x * r * sx + b[0], y + b[1], z * r * sz + b[2]])); nr.push(v.norm(dir(m, [x / sx, -dr / dy, z / sz]))); }
      P.push(pr); N.push(nr);
    });
    this.grid(P, N, mat, shadow);
  }
  private grid(P: V[][], N: V[][], mat: Mat, shadow: boolean, solid = false) {
    for (let j = 0; j + 1 < P.length; j++) for (let i = 0; i + 1 < P[j].length; i++) { this.tri(P[j][i], P[j][i + 1], P[j + 1][i + 1], N[j][i], N[j][i + 1], N[j + 1][i + 1], mat, shadow, solid); this.tri(P[j][i], P[j + 1][i + 1], P[j + 1][i], N[j][i], N[j + 1][i + 1], N[j + 1][i], mat, shadow, solid); }
  }
  quad(a: V, b: V, c: V, d: V, mat: Mat, shadow = true) { const n = v.norm(v.cross(v.sub(b, a), v.sub(d, a))); this.tri(a, b, c, n, n, n, mat, shadow); this.tri(a, c, d, n, n, n, mat, shadow); }
  /** A box: middle at the frame's origin, half sizes s. */
  box(m: M, s: V, mat: Mat, shadow = true) {
    const [x, y, z] = s, p = (i: number, j: number, k: number) => at(m, [i * x, j * y, k * z]);
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), mat, shadow); this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), mat, shadow);
    this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), mat, shadow); this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), mat, shadow);
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), mat, shadow); this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), mat, shadow);
  }

  // ---------------------------------------------------------------- light and ink
  /** Turn what was drawn into pixels, on top of the sky already in `fb`. */
  shade(fb: Fb, ink: Col) {
    const W = this.w, H = this.h, K = this.look, key = v.norm(K.key), p = fb.p;
    const tint = (c: Col, t: Col) => (((c >> 16) * (t >> 16) / 255) << 16) | ((((c >> 8) & 255) * ((t >> 8) & 255) / 255) << 8) | ((c & 255) * (t & 255) / 255);
    const B = this.base, C = this.cam, L = this.L, sm = this.sm, P: V = [0, 0, 0], N: V = [0, 0, 0], [ox, oy, oz] = C.o, lights = K.lights, fog = K.fog;
    if (B) { const lit = JSON.stringify(K); if (lit !== B.lit) { B.lit = lit; B.on.fill(-1); B.off.fill(-1); } }   // new light: every finished colour is out of date
    const dx = L.x, dy = L.y, dz = L.z, lo = L.o, ls = L.s;
    for (let y = 0; y < H; y++) { const b0 = -(y + 0.5 - C.cy) / C.f; for (let x = 0; x < W; x++) {
      const k = y * W + x, id = this.mt[k]; if (id < 0) continue;
      const kept = B !== null && B.mt[k] === id && B.z[k] === this.z[k];
      if (kept && B.si[k] !== -3) { const i = B.si[k], c = (i === -1 ? false : i === -2 || sm[i] >= B.sz[k]) ? B.on[k] : B.off[k]; if (c >= 0) { p[k] = c; continue; } }   // nothing here has changed but, perhaps, the shadow
      const m = this.mats[id], z = this.z[k], a = (x + 0.5 - C.cx) / C.f * z, b = b0 * z;
      const px = ox + C.x[0] * a + C.y[0] * b + C.z[0] * z, py = oy + C.x[1] * a + C.y[1] * b + C.z[1] * z, pz = oz + C.x[2] * a + C.y[2] * b + C.z[2] * z;
      let nx = this.nx[k], ny = this.ny[k], nz = this.nz[k]; const nl = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); nx *= nl; ny *= nl; nz *= nl; if (nx * (ox - px) + ny * (oy - py) + nz * (oz - pz) < 0) { nx = -nx; ny = -ny; nz = -nz; }
      let base = m.c; const same = kept; let sun = false;   // part of the kept room: painted once
      if (same && m.tex && B.tc[k] >= 0) base = B.tc[k]; else if (m.tex) { P[0] = px; P[1] = py; P[2] = pz; N[0] = nx; N[1] = ny; N[2] = nz; base = m.tex(P, N); if (same) B.tc[k] = base; }
      let out: Col;
      if (m.glow) { out = base; if (same) B!.si[k] = -1; }
      else {
        const d = nx * key[0] + ny * key[1] + nz * key[2]; let lit = 0; if (same) B!.si[k] = -1;
        if (d > 0) { const qx = px + nx * 0.02 - lo[0], qy = py + ny * 0.02 - lo[1], qz = pz + nz * 0.02 - lo[2], sx = Math.floor(SM / 2 + (qx * dx[0] + qy * dx[1] + qz * dx[2]) * ls), sy = Math.floor(SM / 2 + (qx * dy[0] + qy * dy[1] + qz * dy[2]) * ls); const out = sx < 0 || sy < 0 || sx >= SM || sy >= SM, far = qx * dz[0] + qy * dz[1] + qz * dz[2] - 0.03; if (same) { B!.si[k] = out ? -2 : sy * SM + sx; B!.sz[k] = far; } sun = out || sm[sy * SM + sx] >= Math.fround(far); if (sun) lit = d * K.keyK; }
        let I = K.amb + lit, w1 = lit, c1 = K.keyC, w2 = 0, c2 = K.keyC;   // the two strongest lights colour a surface; where they are equal they meet dot by dot
        for (const l of lights) { const lx = l.p[0] - px, ly = l.p[1] - py, lz = l.p[2] - pz, q2 = lx * lx + ly * ly + lz * lz; if (q2 > l.r * l.r) continue; const q = Math.sqrt(q2), g = l.k * Math.pow(1 - q / l.r, 1.2) * Math.max(0, (nx * lx + ny * ly + nz * lz) / q * 0.75 + 0.25); I += g; if (g > w1) { w2 = w1; c2 = c1; w1 = g; c1 = l.c; } else if (g > w2) { w2 = g; c2 = l.c; } }
        if (m.dither) I += (bayer(x, y) - 0.5) * m.dither;
        const sh = m.sh ?? mix(base, K.shade, 0.55);
        out = I < 0.3 ? mix(sh, K.shade, 0.35) : I < 0.52 ? sh : I < 0.72 ? mix(sh, base, 0.55) : I < 1.12 ? base : m.hi ?? mix(base, 0xffffff, 0.22);
        if (I >= 0.52) { const w = tint(out, m.group < 10 || bayer(x, y) < 0.5 + (w1 - w2) / (w1 + w2 + 1e-6) / 0.7 ? c1 : c2); out = m.group < 10 ? mix(out, w, 0.4) : w; }   // the twins keep their colours in any light
      }
      if (fog) { const f = Math.max(0, Math.min(1, (z - fog.from) / (fog.to - fog.from))); if (f > 0) out = mix(out, fog.c, Math.floor(f * 6 + bayer(x, y) * 0.9) / 6); }
      p[k] = out; if (same) (sun ? B!.on : B!.off)[k] = out;
    } }
    // ink: around whatever stands in front, and softer between parts of one body
    const src = p.slice();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = y * W + x, me = this.mt[k], mm = me < 0 ? null : this.mats[me], z = this.z[k]; let edge = 0;
      for (let q = 0; q < 4; q++) {
        const X = x + (q === 0 ? 1 : q === 1 ? -1 : 0), Y = y + (q === 2 ? 1 : q === 3 ? -1 : 0); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const o = this.mt[Y * W + X]; if (o < 0 || o === me) continue;
        const mo = this.mats[o]; if (mo.line === false) continue; const zo = this.z[Y * W + X]; if (zo >= z) continue;
        if (!mm || mo.group !== mm.group) edge = 2; else if (edge < 1 && (z - zo > 0.045 || mo.part !== mm.part)) edge = 1;
      }
      if (edge === 2) p[k] = mm && !mm.glow || !mm ? ink : mix(src[k], ink, 0.7); else if (edge === 1) p[k] = mix(src[k], ink, 0.5);
    }
  }
}
