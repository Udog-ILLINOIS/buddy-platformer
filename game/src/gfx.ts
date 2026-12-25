import { LETTERS, sent } from "./letters.ts";
export { sent };
// A tiny software canvas: 32-bit pixels in an array. No browser needed, so tests can take screenshots.
export type Col = number;   // 0xRRGGBB

export const mix = (a: Col, b: Col, k: number): Col => {
  const r = (a >> 16) + ((b >> 16) - (a >> 16)) * k, g = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * k, l = (a & 255) + ((b & 255) - (a & 255)) * k;
  return (r << 16) | (g << 8) | l;
};
export const hash = (a: number, b: number, c = 0) => {
  let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

export class Fb {
  w: number; h: number; p: Int32Array;     // -1 = clear
  constructor(w: number, h: number, fill = -1) { this.w = w; this.h = h; this.p = new Int32Array(w * h).fill(fill); }
  copy(from: Fb) { this.p.set(from.p); }
  set(x: number, y: number, c: Col) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.p[y * this.w + x] = c; }
  get(x: number, y: number): Col { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.p[y * this.w + x] : -1; }
  rect(x: number, y: number, w: number, h: number, c: Col, a = 1) {
    x = Math.round(x); y = Math.round(y);
    const x1 = Math.min(this.w, x + w), y1 = Math.min(this.h, y + h);
    for (let j = Math.max(0, y); j < y1; j++) for (let i = Math.max(0, x); i < x1; i++) {
      const k = j * this.w + i; this.p[k] = a === 1 ? c : mix(this.p[k], c, a);
    }
  }
  frame(x: number, y: number, w: number, h: number, c: Col) { this.rect(x, y, w, 1, c); this.rect(x, y + h - 1, w, 1, c); this.rect(x, y, 1, h, c); this.rect(x + w - 1, y, 1, h, c); }
  blend(x: number, y: number, c: Col, a: number) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const k = y * this.w + x; this.p[k] = mix(this.p[k], c, a);
  }
  disc(cx: number, cy: number, r: number, c: Col, a = 1) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) this.blend(x, y, c, a);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: Col, a = 1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) this.blend(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), c, a);
  }
  /** Draw a sprite; sx/sy squash it (nearest pixel) around its bottom centre. */
  blit(s: Fb, x: number, y: number, o: { flip?: boolean; a?: number; tint?: Col; sx?: number; sy?: number } = {}) {
    const sx = o.sx ?? 1, sy = o.sy ?? 1, w = Math.round(s.w * sx), h = Math.round(s.h * sy), a = o.a ?? 1;
    x = Math.round(x + (s.w - w) / 2); y = Math.round(y + s.h - h);
    for (let j = 0; j < h; j++) {
      const v = Math.min(s.h - 1, Math.floor((j + 0.5) / sy));
      for (let i = 0; i < w; i++) {
        let u = Math.min(s.w - 1, Math.floor((i + 0.5) / sx)); if (o.flip) u = s.w - 1 - u;
        const c = s.p[v * s.w + u];
        if (c < 0) continue;
        if (a === 1) this.set(x + i, y + j, o.tint ?? c); else this.blend(x + i, y + j, o.tint ?? c, a);
      }
    }
  }
  outlined(ink: Col): Fb {
    const o = new Fb(this.w, this.h); o.copy(this);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++)
      if (this.get(x, y) < 0 && (this.get(x - 1, y) >= 0 || this.get(x + 1, y) >= 0 || this.get(x, y - 1) >= 0 || this.get(x, y + 1) >= 0)) o.set(x, y, ink);
    return o;
  }
}

// ---------------------------------------------------------------- letters: 5 tall, drawn for this game
const G: Record<string, string> = {
  A: ".##. #..# #### #..# #..#", B: "###. #..# ###. #..# ###.", C: ".### #... #... #... .###", D: "###. #..# #..# #..# ###.",
  E: "#### #... ###. #... ####", F: "#### #... ###. #... #...", G: ".### #... #.## #..# .###", H: "#..# #..# #### #..# #..#",
  I: "# # # # #", J: "..## ...# ...# #..# .##.", K: "#..# #.#. ##.. #.#. #..#", L: "#... #... #... #... ####",
  M: "#...# ##.## #.#.# #...# #...#", N: "#..# ##.# #.## #..# #..#", O: ".##. #..# #..# #..# .##.", P: "###. #..# ###. #... #...",
  Q: ".##. #..# #..# #.#. .#.#", R: "###. #..# ###. #.#. #..#", S: ".### #... .##. ...# ###.", T: "### .#. .#. .#. .#.",
  U: "#..# #..# #..# #..# .##.", V: "#.# #.# #.# #.# .#.", W: "#...# #...# #.#.# ##.## #...#", X: "#.# #.# .#. #.# #.#", Y: "#.# #.# .#. .#. .#.",
  Z: "#### ...# .##. #... ####", "0": ".##. #..# #..# #..# .##.", "1": ".# ## .# .# .#", "2": "###. ...# .##. #... ####", "3": "###. ...# .##. ...# ###.",
  "4": "#..# #..# #### ...# ...#", "5": "#### #... ###. ...# ###.", "6": ".##. #... ###. #..# .##.", "7": "#### ...# ..#. .#.. .#..",
  "8": ".##. #..# .##. #..# .##.", "9": ".##. #..# .### ...# .##.", ".": ". . . . #", ",": ".. .. .. .# #.", "!": "# # # . #", "?": "##. ..# .#. ... .#.",
  "'": "# # . . .", '"': "#.# #.# ... ... ...", ";": ".. .# .. .# #.", "_": "... ... ... ... ###", ":": ". # . # .", "-": "... ... ### ... ...", "+": "... .#. ### .#. ...", "/": "..# ..# .#. #.. #..", "(": ".# #. #. #. .#", ")": "#. .# .# .# #.", "%": "#..# ...# .##. #... #..#",
  "<": "..# .#. #.. .#. ..#", ">": "#.. .#. ..# .#. #..", "^": ".#. #.# ... ... ...", "=": "... ### ... ### ...", "&": ".#.. #.#. .#.. #.## .##.", "*": "... #.# .#. #.# ...",
};
const GLYPH = new Map(Object.entries(G).map(([k, v]) => [k, v.split(" ")]));
/** Speech is written small; keys, numbers and anything bigger than life in capitals. */
const spoken = (s: string, k: number) => k === 1 && /[a-z]/.test(s);
const glyph = (c: string, small: boolean) => { if (small && LETTERS[c]) return LETTERS[c]; const r = GLYPH.get(c.toUpperCase()); return r && { at: 0, r }; };
export const textW = (s: string, k = 1) => { const m = spoken(s, k); return [...s].reduce((w, c) => w + ((glyph(c, m)?.r[0].length ?? 2) + 1) * k, -k); };
export function text(fb: Fb, s: string, x: number, y: number, c: Col, k = 1, shadow = -1, a = 1): number {
  if (shadow >= 0) { text(fb, s, x, y + k, shadow, k, -1, a); }
  const m = spoken(s, k);
  for (const ch of s) {
    const g = glyph(ch, m);
    if (g) g.r.forEach((row, j) => [...row].forEach((v, i) => { if (v === "#") fb.rect(x + i * k, y + (j + g.at) * k, k, k, c, a); }));
    x += ((g?.r[0].length ?? 2) + 1) * k;
  }
  return x;
}
export const textC = (fb: Fb, s: string, cx: number, y: number, c: Col, k = 1, shadow = -1, a = 1) => text(fb, s, Math.round(cx - textW(s, k) / 2), y, c, k, shadow, a);
