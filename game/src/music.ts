// The music: one theme, written out, for instruments made from arithmetic.
//
// The theme grows from the family's wave, four notes that rock between the fifth and the third: 5 3 5 3.
// Blue calls, orange answers. The floors tell the story in how well orange answers:
//   1 the inn       F major, 4/4   two notes of the wave, late. Blue finishes the tune for them. By the end, three notes
//   2 the theatre   D minor, 3/4   the wave as a waltz. They get the first half of the answer, later all of it
//   3 the clocks    A dorian, 4/4  the wave comes back whole; at first the ending doesn't
//   4 the roof      G lydian, 6/8  they wave first. Blue answers, then takes the lower part
//   5 the mirrors   E minor, 4/4   every answer is the call upside down or backwards, then both at once
//   6 the top       F major, 4/4   the inn's tune again, whole, and in the end they lead it
// The title is the top's music. The endless climb plays the six floors faster, over a light rhythm.
//
// How it is written: a melody is "degree:beats" (' an octave up, , down, # raised, . silence, - hold); a chord is a degree
// with 7, s (fourth for third) or M (major third) and /degree for the bass. "2,5" are two chords in one bar.
const TAU = Math.PI * 2, HI = 44100, LO = 22050;

// ---------------------------------------------------------------- instruments
let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741824 - 1; };
const pitch = (m: number) => 440 * 2 ** ((m - 69) / 12);
/** Sines by recursion, two at a time: y = c y1 - q y2. The one loop that has to be fast. */
function add2(o: Float64Array, n: number, c: number, q: number, y1: number, y2: number, C: number, Q: number, Y1: number, Y2: number) { for (let i = 0; i < n; i++) { const y = c * y1 - q * y2, Y = C * Y1 - Q * Y2; y2 = y1; y1 = y; Y2 = Y1; Y1 = Y; o[i] += y + Y; } }
type Osc = [number, number, number, number, number];                    // samples, c, q, y1, y2
function sum(n: number, l: Osc[]): Float32Array { const o = new Float64Array(n); l.sort((a, b) => b[0] - a[0]); for (let i = 0; i < l.length; i += 2) { const a = l[i], b = l[i + 1] ?? [0, 0, 0, 0, 0]; add2(o, a[0], a[1], a[2], a[3], a[4], b[1], b[2], b[3], b[4]); } return Float32Array.from(o); }
/** Things that are struck or plucked: a sum of dying sines. [ratio, loudness, seconds to die] */
type Mode = [number, number, number];
function ring(f: number, sec: number, modes: Mode[], att = 0.002, sr = HI): Float32Array {
  const n = Math.floor(sec * sr), l: Osc[] = [];
  for (const [r, a, d] of modes) {
    const w = TAU * f * r / sr; if (w > 2.4 || a < 2e-3) continue;
    const g = Math.exp(-1 / (d * sr)), c = 2 * g * Math.cos(w);
    l.push([Math.min(n, Math.ceil(d * sr * 8)), c, g * g, 0, -a * Math.sin(w) / g]);
  }
  const o = sum(n, l), A = Math.max(1, att * sr), R = Math.floor(sr * 0.25); for (let i = 0; i < A && i < n; i++) o[i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / A); for (let i = 0; i < R && i < n; i++) o[n - 1 - i] *= i / R;
  return o;
}
/** The sound of the hand: a few milliseconds of dull noise. */
function touch(o: Float32Array, amp: number, sec: number, dull: number, sr = HI): Float32Array { let l = 0, m = 0; const n = Math.min(o.length, Math.floor(sec * 5 * sr)), k = 1 / (sec * sr); for (let i = 0; i < n; i++) { l += (rnd() - l) * dull; m += (l - m) * dull; o[i] += m * amp * Math.exp(-i * k) * Math.min(1, i / 60); } return o; }
const N = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
/** Things that are blown: steady sines, a little breath, a vibrato that only comes when the note is held. */
function blow(f: number, sec: number, amps: number[], o: { breath: number; vib: number; rate: number; att: number }): Float32Array {
  const sr = LO, n = Math.floor(sec * sr), out = new Float32Array(n), ph = amps.map(() => 0); let n1 = 0, n2 = 0, b1 = 0, b2 = 0; const w = TAU * f / sr, bc = 2 * 0.985 * Math.cos(w), bq = 0.985 ** 2;
  for (let i = 0; i < n; i += 32) {
    const t = i / sr, on = Math.min(1, Math.max(0, (t - 0.28) / 0.6)), v = Math.sin(TAU * o.rate * t) * on, inc = w * 2 ** ((v * o.vib - 18 * Math.exp(-t * 28)) / 1200), e = (1 - Math.exp(-t / o.att)) * (0.86 + 0.14 * Math.exp(-t * 2)) * (1 + 0.07 * v), e2 = (1 - Math.exp(-(t + 32 / sr) / o.att)) * (0.86 + 0.14 * Math.exp(-(t + 32 / sr) * 2)) * (1 + 0.07 * Math.sin(TAU * o.rate * (t + 32 / sr)) * on), m = Math.min(32, n - i);
    amps.forEach((a, h) => { if (f * (h + 1) > 9000) return; const d = inc * (h + 1), c = Math.cos(d), s = Math.sin(d); let x = Math.cos(ph[h]) * a, y = Math.sin(ph[h]) * a; for (let j = 0; j < m; j++) { out[i + j] += y * (e + (e2 - e) * j / 32); const q = x * c - y * s; y = x * s + y * c; x = q; } ph[h] = (ph[h] + d * m) % TAU; });
    for (let j = 0; j < m; j++) { const x = rnd() * 0.02, b = x - n2 + bc * b1 - bq * b2; n2 = n1; n1 = x; b2 = b1; b1 = b; out[i + j] += b * o.breath * e * (1 + 2 * Math.exp(-t * 16)); }
  }
  const R = Math.floor(sr * 0.4); for (let i = 0; i < R; i++) out[n - 1 - i] *= i / R; return out;
}
/** A section of strings that never ends: three players a side, each a hair out of tune, tuned so that the loop meets itself. */
const LOOP = 3;
function section(f: number, dark: number): Float32Array[] {
  const n = LOOP * LO; return [0, 1].map(() => {
    const l: Osc[] = []; for (const cents of [-5, 0.8, 6]) for (const h of N(11)) { const fr = Math.round(f * h * 2 ** (cents / 1200) * LOOP) / LOOP; const a = Math.exp(-fr / dark) / h ** 0.9 * (1 + 0.5 * Math.exp(-(((fr - 480) / 160) ** 2))); if (fr > 5000 || a < 1.5e-3) continue; const w = TAU * fr / LO, p = rnd() * Math.PI; l.push([n, 2 * Math.cos(w), 1, a * Math.sin(p - w), a * Math.sin(p - 2 * w)]); }
    return sum(n, l); });
}
const noise = (sec: number, die: number, body: (n: number, i: number) => number) => { const o = new Float32Array(Math.floor(sec * HI)); for (let i = 0; i < o.length; i++) o[i] = body(rnd(), i) * Math.exp(-i / HI / die) * Math.min(1, i / 90, (o.length - i) / 200); return o; };
export interface Voice { roots: number[]; make: (m: number) => Float32Array | Float32Array[]; sr: number; held?: [number, number]; loud: number }   // held: seconds to speak, seconds to fall silent
const slow = (f: number, p = 0.45) => (262 / f) ** p;   // low strings ring longer
export const VOICES: Record<string, Voice> = {
  /** Blue: a piano with felt on the hammers. */
  you: { roots: [53, 60, 66, 72, 78, 85], sr: HI, loud: 1, make: m => { const f = pitch(m), a = (n: number) => Math.exp(-n * f / 2000) / n ** 0.8, r = (n: number) => n * Math.sqrt(1 + 0.0004 * n * n); return touch(ring(f, 2.6, N(9).flatMap((n): Mode[] => [[r(n), a(n), 0.62 * slow(f) / (1 + 0.3 * n)], [r(n) * 1.0007, a(n) * 0.4, 2 * slow(f) / (1 + 0.45 * n)]]), 0.004), 0.5, 0.012, 0.09); } },
  /** Orange: a clay pipe, nearly a sine, with breath in it. */
  bud: { roots: [62, 69, 76, 83], sr: LO, loud: 0.9, held: [0.02, 0.1], make: m => blow(pitch(m), 3.6, [1, 0.1, 0.09, 0.02], { breath: 0.4, vib: 14, rate: 4.8, att: 0.035 }) },
  /** Orange at the theatre: a small wooden clarinet. */
  reed: { roots: [62, 69, 76], sr: LO, loud: 0.8, held: [0.02, 0.08], make: m => { const f = pitch(m); return blow(f, 3.2, [1, 0.05, 0.5, 0.05, 0.26, 0.05, 0.12, 0.03, 0.05].map((a, i) => a * Math.exp(-i * f / 2600)), { breath: 0.15, vib: 7, rate: 4.4, att: 0.03 }); } },
  pluck: { roots: [48, 55, 62, 69, 76], sr: HI, loud: 0.9, make: m => { const f = pitch(m); return touch(ring(f, 2.2, N(12).flatMap((n): Mode[] => [[n, Math.sin(n * 0.85) / n * Math.exp(-n * f / 3200), 0.95 * slow(f) / (1 + 0.28 * n)]]), 0.0025), 0.35, 0.007, 0.16); } },
  box: { roots: [69, 76, 83], sr: HI, loud: 0.75, make: m => touch(ring(pitch(m), 2, [[1, 1, 0.75], [1.003, 0.3, 1.1], [2, 0.14, 0.45], [3.01, 0.05, 0.25], [6.27, 0.07, 0.06]], 0.0015), 0.12, 0.003, 0.3) },
  glass: { roots: [64, 71, 78, 85], sr: HI, loud: 0.8, make: m => ring(pitch(m), 3, [[1, 1, 0.95], [1.0025, 0.45, 1.3], [2.004, 0.1, 0.7], [2.76, 0.07, 0.35], [5.4, 0.02, 0.12]], 0.012) },
  bass: { roots: [33, 40, 47], sr: LO, loud: 1, make: m => { const f = pitch(m); return touch(ring(f, 2, [[1, 0.8, 0.8], [2, 0.6, 0.6], [3, 0.3, 0.38], [4, 0.16, 0.25], [5, 0.08, 0.16], [6, 0.04, 0.1]], 0.007, LO), 0.4, 0.014, 0.2, LO); } },
  pad: { roots: [48, 57, 66], sr: LO, loud: 0.8, held: [0.55, 0.5], make: m => section(pitch(m), 900) },
  cello: { roots: [52, 60], sr: LO, loud: 0.9, held: [0.22, 0.22], make: m => section(pitch(m), 1300) },
  kick: { roots: [60], sr: LO, loud: 1, make: () => { let p = 0; const o = new Float32Array(LO * 0.3); for (let i = 0; i < o.length; i++) { const t = i / LO; p += (52 + 75 * Math.exp(-t * 38)) / LO; o[i] = Math.sin(p * TAU) * Math.exp(-t * 15) * Math.min(1, i / 40, (o.length - i) / 200); } return o; } },
  shake: { roots: [60], sr: HI, loud: 0.5, make: () => { let l = 0, h = 0; return noise(0.12, 0.022, (n, i) => { l += (n - l) * 0.6; const y = l - h; h += y * 0.35; return y * Math.min(1, i / 500); }); } },
  rim: { roots: [60], sr: HI, loud: 0.6, make: () => touch(ring(1, 0.2, [[430, 1, 0.03], [815, 0.6, 0.02], [1370, 0.3, 0.012]], 0.001), 0.3, 0.004, 0.4) },
  tick: { roots: [60], sr: HI, loud: 0.5, make: () => touch(ring(1, 0.15, [[1180, 1, 0.012], [1920, 0.4, 0.008], [520, 0.5, 0.02]], 0.001), 0.15, 0.002, 0.4) },
};
/** Every sample as loud as the next: the loudest twentieth of a second is brought to the same level. */
function even(chs: Float32Array[], sr: number, loud: number) { const W = Math.floor(sr / 20); let top = 1e-9; for (let i = 0; i + W <= chs[0].length && i < sr; i += W) { let s = 0; for (let j = 0; j < W; j += 2) s += chs[0][i + j] ** 2; top = Math.max(top, s); } const k = 0.16 * loud / Math.sqrt(top * 2 / W); for (const c of chs) for (let i = 0; i < c.length; i++) c[i] *= k; return chs; }
export interface Sample { root: number; sr: number; chs: Float32Array[] }
export const WORK: [string, number][] = Object.entries(VOICES).flatMap(([k, v]) => v.roots.map((r): [string, number] => [k, r]));
export const sample = (k: string, root: number): Sample => { const v = VOICES[k], s = v.make(root); return { root, sr: v.sr, chs: even(Array.isArray(s) ? s : [s], v.sr, v.loud) }; };
/** A room: two seconds of noise that gets darker as it dies. */
export function room(sr: number): Float32Array[] { return [0, 1].map(() => { const n = Math.floor(sr * 2.1), o = new Float32Array(n), pre = Math.floor(sr * 0.012); let l = 0, h = 0; for (let i = pre; i < n; i++) { const t = (i - pre) / sr; if ((i & 63) === 0) h = 0.05 + 0.42 * Math.exp(-t * 2.6); l += (rnd() - l) * h; o[i] = l * Math.exp(-t * 3.1) * Math.min(1, t * 90) * Math.min(1, (n - i) / 2000); } let m = 0; for (let i = 0; i < n; i++) { m += (o[i] - m) * 0.02; o[i] -= m; } return o; }); }

// ---------------------------------------------------------------- the score
const MAJ = [0, 2, 4, 5, 7, 9, 11], DOR = [0, 2, 3, 5, 7, 9, 10], LYD = [0, 2, 4, 6, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10];
interface Part { ch: string; you?: string; bud?: string; mid?: string; acc?: string; bass?: string; tick?: boolean; dyn?: number }
export interface Song {
  name: string; beats: number; bpm: number; run: number;              // run: beats a minute in the endless climb
  key: number; scale: number[]; you: string; bud: string; wave: number;   // wave: how many of its four notes orange has back
  form: string[]; parts: Record<string, Part>;                         // "B/chime": part B with another accompaniment
  hall: number; echo: [number, number]; soft: number;                  // reverb; an echo so many beats late, so loud; where the strings are cut off
}
export const SONGS: Song[] = [
  { name: "inn", beats: 4, bpm: 72, run: 100, key: 65, scale: MAJ, you: "you", bud: "bud", wave: 2, hall: 0.5, echo: [1.5, 0.08], soft: 1500,
    form: ["I", "A", "r", "B", "R", "A2", "C", "R/chime", "B/chor", "A/hush", "r", "A2/chor", "C"], parts: {
      I: { ch: "1|4/1|1|5s,5", you: ".:4|.:4|5 3 5 3|.:4", acc: "pick", dyn: 0.85 },
      A: { ch: "1|4|1/3|27|67|3|27,5|1", acc: "pick", bass: "two",
        you: "5 3 5 3|6:1.5 5:.5 5:2|.:4|.:4|5 3 5 1'|7 6 5:2|.:4|.:1 3:.5 2:.5 1:2",
        bud: ".:4|.:4|.:1.5 5 3:1.5|.:4|.:4|.:4|.:1 6 5 .|.:4" },
      r: { ch: "4|1/3|27|5s,5", acc: "pick", dyn: 0.8 },
      B: { ch: "4|27|1/5|37|27|4|67|5s,5", acc: "chor", bass: "long",
        you: "6 4 6 4|1':2 6:2|.:4|.:4|4 2 4 2|6:1.5 5:.5 4:2|.:4|.:4",
        bud: ".:4|.:4|.:1.5 5 3:1.5|.:4|.:4|.:4|.:2 3 4|5:3 ." },
      R: { ch: "67|37|4|1|27|4/6|5s|5", acc: "hush", bass: "long", mid: "1:4|7,:4|6,:4|5,:4|4,:4|6,:4|5,:4|5,:3 .", dyn: 0.85 },
      A2: { ch: "1|4|1/3|27|67|3|27,5|1", acc: "pick", bass: "two", mid: "5,:4|6,:4|5,:4|4,:2 6,:2|6,:4|5,:4|6,:2 7,:2|1:4",
        you: "5 3 5 3|6:1.5 5:.5 5:2|.:4|.:4|5 3 5 1'|7 6 5:2|.:4|.:2 2:.5 1:1.5",
        bud: ".:4|.:4|.:1 5 3 5|.:4|.:4|.:4|6 5 3 .|.:4" },
      C: { ch: "1|4/1|1|4/1", acc: "hush", you: "5 3 5 3|.:4|5 3:3|.:4", bud: ".:4|.:4|.:4|.:2 5:2", dyn: 0.8 },
    } },
  { name: "theatre", beats: 3, bpm: 98, run: 134, key: 62, scale: MIN, you: "pluck", bud: "reed", wave: 3, hall: 0.7, echo: [2, 0.05], soft: 1300,
    form: ["I", "A", "r", "B", "R", "A2", "r/hush", "B/lift", "R/chime", "A2/lift", "R"], parts: {
      I: { ch: "1|4|1|5M", acc: "waltz", bass: "long", dyn: 0.8 },
      A: { ch: "1|1|4|1|6|3|7|3|1|3|4|1|4|5M|1|1", acc: "waltz", bass: "long",
        you: "5:2 3|5:2 3|6:2 4|5:3|.:3|.:3|.:3|.:3|5:2 1'|7:2 5|6 5 4|5:3|.:3|.:3|1:3|.:3",
        bud: ".:3|.:3|.:3|.:3|5:2 3|5:2 .|.:3|3:2 .|.:3|.:3|.:3|.:3|4:2 3|2:2 .|.:3|.:3" },
      r: { ch: "1|4|1|4|6|3|4|5M", acc: "waltz", bass: "long", dyn: 0.75 },
      B: { ch: "6|7|6|3|3|1|4|5M|1|1/5|2/4|5M|1|3|5M|1", acc: "lift", bass: "long", mid: "1:3|2:3|1:3|7,:3|7,:3|5,:3|6,:3|5,:3|5,:3|-:3|6,:3|5,:3|5,:3|5,:3|#7,:3|1:3",
        you: "1' 7 1'|2':2 7|1':2 6|5:3|.:3|.:3|.:3|.:3|3 5 1'|1':2 5|4 6 2'|2':2 #7|.:3|.:3|.:3|.:3",
        bud: ".:3|.:3|.:3|.:3|5:2 3|5:2 3|4:2 6|5:2 .|.:3|.:3|.:3|.:3|1':3|5:2 4|3 2:2|1:2 ." },
      R: { ch: "6|6|3|3|4|4|5s|5M", acc: "hush", bass: "long", mid: "1:3|-:3|7,:3|5,:3|6,:3|4,:3|1:3|#7,:2 .", dyn: 0.8 },
      A2: { ch: "1|1|4|1|6|3|7|3|1|3|4|1|4|5M|1|1", acc: "waltz", bass: "long",
        you: "5:2 3|5:2 3|6:2 4|5:3|.:3|.:3|.:3|.:3|5:2 1'|7:2 5|6 5 4|5:3|.:3|.:3|.:3|.:3",
        bud: ".:3|.:3|.:3|.:3|5:2 3|5:2 3|4:2 2|3:2 .|.:3|.:3|.:3|.:3|4:2 3|2:2 3|1:3|.:3" },
    } },
  { name: "clocks", beats: 4, bpm: 86, run: 112, key: 69, scale: DOR, you: "box", bud: "bud", wave: 4, hall: 0.55, echo: [1.5, 0.07], soft: 1300,
    form: ["I", "A", "r", "B", "R", "A2/chime", "r", "B/pick", "R/hush", "A2", "I/hush"], parts: {
      I: { ch: "1|4|1|4", acc: "clock", tick: true, dyn: 0.8 },
      A: { ch: "1|7|3|7,1|1|5,4|4|5M,1", acc: "clock", bass: "two",
        you: "5 3 5 3|4:1.5 3:.5 2:2|.:4|.:4|5 3 5 1'|7 5 6:2|.:4|.:4",
        bud: ".:4|.:4|5 3 5 3|2:1.5 .:2.5|.:4|.:4|6 5 4 3|2:1.5 .:2.5" },
      r: { ch: "1|4|1|5", acc: "clock", bass: "long", tick: true, dyn: 0.75 },
      B: { ch: "1|4|7|3|1|4|4|5s,5M", acc: "chime", bass: "long", mid: "1,:4|1,:4|7,,:4|7,,:4|5,,:4|6,,:4|1,:4|1,:2 #7,,:2",
        you: "1' 7 1' 5|6:3 4|.:4|.:4|1' 7 1' 5|3' 2' 1' 6|.:4|.:4",
        bud: ".:4|.:4|7 6 7 4|5:3 .|.:4|.:4|6:2 1':2|2:3 ." },
      R: { ch: "3|7|4|1|3|7|5s|5M", acc: "chime", bass: "long", mid: "3,:4|2,:4|1,:4|1,:4|7,,:4|7,,:4|1,:4|#7,,:3 .", dyn: 0.8 },
      A2: { ch: "1|7|3|7,1|1|5,4|4|5M,1", acc: "clock", bass: "two",
        you: "5 3 5 3|4:1.5 3:.5 2:2|.:4|.:4|5 3 5 1'|7 5 6:2|.:4|.:4",
        bud: ".:4|.:4|5 3 5 3|2:1.5 3:.5 1:2|.:4|.:4|6 5 4 3|2 #7, 1:2" },
    } },
  { name: "roof", beats: 6, bpm: 158, run: 200, key: 67, scale: LYD, you: "pluck", bud: "bud", wave: 4, hall: 0.6, echo: [4, 0.07], soft: 1900,
    form: ["I", "A", "R", "B", "A2", "R/hush", "I", "A/lift", "B/hush", "R", "A2"], parts: {
      I: { ch: "1|2/1|1|2/1", acc: "roll", bud: ".:6|.:6|5:2 3 5:2 3|.:6", dyn: 0.8 },
      A: { ch: "1|2|1/3|5|6|3|2|1", acc: "roll", bass: "long",
        bud: "5:2 3 5:2 3|6:3 4:3|.:6|.:6|5:2 1' 2':2 1'|7:3 5:3|.:6|.:6",
        you: ".:6|.:6|5:2 3 5:2 3|2:6|.:6|.:6|6:2 5 4:2 2|1:6" },
      B: { ch: "6|2|1/3|2|6|37|1|5", acc: "roll", bass: "long", mid: "1:6|6,:6|5,:6|6,:6|7,:6|5,:6|5,:6|2,:6",
        bud: "1':6|2':3 3':3|5':5 .|4':3 2':3|3':6|2':3 7:3|1':6|5:4 .:2",
        you: ".:6|.:6|.:2 1' 5:2 3|.:6|.:6|.:6|.:2 5 3:2 1|.:6" },
      A2: { ch: "1|2|1/3|5|6|37|2|1", acc: "roll", bass: "two", mid: "5,:6|6,:6|5,:6|5,:6|5,:6|5,:6|6,:6|5,:6",
        bud: "5:2 3 5:2 3|6:3 4:3|5:2 3 5:2 3|2:5 .|5:2 1' 2':2 1'|7:3 5:3|6:2 5 4:2 2|1:5 .",
        you: "3:2 1 3:2 1|4:3 2:3|3:2 1 3:2 1|7,:6|3:2 5 7:2 5|5:3 2:3|4:2 3 2:2 6,|3,:6" },
      R: { ch: "1|2/1|6|2|1/3|5|6|5", acc: "roll", bass: "long", mid: "5,:6|6,:6|1:6|6,:6|5,:6|5,:6|3,:6|2,:4 .:2", dyn: 0.8 },
    } },
  { name: "mirrors", beats: 4, bpm: 64, run: 90, key: 64, scale: MIN, you: "glass", bud: "glass", wave: 4, hall: 0.9, echo: [2, 0.2], soft: 1100,
    form: ["I", "A", "r", "B", "R", "A2", "r/hush", "B/chor", "R/pick", "A2/chor", "I"], parts: {
      I: { ch: "1|6|1|6", acc: "chime", dyn: 0.8 },
      A: { ch: "1|4,1|3|7,3|1|3|3|1", acc: "hush", bass: "long",
        you: "5 3 5 3|6:2 5:2|.:4|.:4|5 3 5 1'|7 6 5:2|.:4|.:4",
        bud: ".:4|.:4|3 5 3 5|2:2 3:2|.:4|.:4|3 5 3 7,|1 2 3:2" },
      r: { ch: "6|7|1|1", acc: "chime", bass: "long", dyn: 0.8 },
      B: { ch: "1|6|6|1|6|4|4|3", acc: "hush", bass: "long", mid: "5,:4|1:4|1:4|7,:4|1:4|1:4|1:4|7,:4",
        you: "1 2 3 5|6:3 5|.:4|.:4|1' 7 6 5|4:3 5|.:4|.:4",
        bud: ".:4|.:4|5 6:3|5 3 2 1|.:4|.:4|5 4:3|5 6 7 1'" },
      R: { ch: "6|3|7|4|6|3|5|1", acc: "chime", bass: "long", mid: "1:4|7,:4|7,:4|6,:4|6,:4|5,:4|5,:4|5,:3 .", dyn: 0.85 },
      A2: { ch: "1|4,1|3|7,3|1|3|3,7|1", acc: "hush", bass: "two", mid: "5,:4|6,:2 5,:2|5,:4|4,:2 5,:2|5,:4|5,:4|5,:2 4,:2|5,:4",
        you: "5 3 5 3|6:2 5:2|3 5 3 5|2:2 3:2|5 3 5 1'|7 6 5:2|3 2 1 7,|1:4",
        bud: "3 5 3 5|4:2 3:2|5 3 5 3|4:2 5:2|3 5 3 3|5 4 3:2|5 4 3 2|3:4" },
    } },
  { name: "top", beats: 4, bpm: 69, run: 100, key: 65, scale: MAJ, you: "you", bud: "bud", wave: 4, hall: 0.7, echo: [1.5, 0.08], soft: 1700,
    form: ["I", "A", "R", "B", "A2", "C", "R/chime", "A/hush", "B/pick", "R", "A2/chor", "C/chime"], parts: {
      I: { ch: "1|4/1|1|1/3", acc: "pick", bud: ".:4|.:4|5 3 5 3|.:4", you: ".:4|.:4|.:4|5 3 5 3", dyn: 0.85 },
      A: { ch: "1|4,1|1/3|27|67|37|27,5|1", acc: "pick", bass: "two",
        you: "5 3 5 3|6:1.5 5:.5 5:2|.:4|.:4|5 3 5 1'|7 6 5:2|.:4|.:4",
        bud: ".:4|.:4|5 3 5 3|4:1.5 3:.5 2:2|.:4|.:4|6 5 3 2|1:3 ." },
      B: { ch: "4|27|1/5|37|27|4|67|5s,5", acc: "chor", bass: "long", mid: "4,:4|6,:4|5,:4|5,:4|4,:4|6,:4|6,:4|1:2 7,:2",
        you: "6 4 6 4|1':2 6:2|.:4|.:4|4 2 4 2|6:1.5 5:.5 4:2|.:4|.:4",
        bud: ".:4|.:4|5 3 5 3|7:2 5:2|.:4|.:4|3 4 5 6|5:3 ." },
      R: { ch: "4|1/3|27|67|4|1/3|5s|5", acc: "hush", bass: "long", mid: "6,:4|5,:4|4,:4|6,:4|1:4|1:4|1:4|7,:3 .", dyn: 0.85 },
      A2: { ch: "1|4,1|1/3|27,5|67|37|27,5|1", acc: "pick", bass: "two", mid: "5,:4|6,:2 5,:2|5,:4|6,:2 5,:2|6,:4|5,:4|6,:2 5,:2|5,:4", dyn: 1.08,
        bud: "5 3 5 3|6:1.5 5:.5 5:2|5 3 5 3|4:1.5 3:.5 2:2|5 3 5 1'|7 6 5:2|6 5 3 2|1:3 .",
        you: "3 1 3 1|4:1.5 3:.5 3:2|3 1 3 1|2:1.5 1:.5 7,:2|3 1 3 5|5 4 3:2|4 3 1 7,|1:4" },
      C: { ch: "1|1|4|4|1|27,5|1|1", acc: "hush", bass: "long", dyn: 0.85,        // the wave goes round the family, then all of them
        you: "5 3 5 3|.:4|.:4|.:4|3 1 3 1|2:2 7,:2|1:4|.:4", bud: ".:4|5 3 5 3|.:4|.:4|5 3 5 3|4:2 2:2|1:3 .|.:4",
        mid: ".:4|.:4|6, 4, 6, 4,|6,:4|5,:4|4,:2 5,:2|3,:4|.:4" },
    } },
];

// ---------------------------------------------------------------- from the page to the notes
export type Lane = "you" | "bud" | "wave" | "pad" | "mid" | "acc" | "bass" | "beat";
export interface Note { t: number; d: number; lane: Lane; v: string; m: number; g: number }     // t, d: in beats from the bar line
const deg = (s: Song, d: number) => s.key + s.scale[((d - 1) % 7 + 7) % 7] + 12 * Math.floor((d - 1) / 7);
/** A line of melody as bars of notes. */
export function line(s: Song, src: string): { t: number; d: number; m: number }[][] {
  let last: { d: number } | null = null; return src.split("|").map(b => { let t = 0; const o: { t: number; d: number; m: number }[] = []; for (const w of b.split(" ")) { const [n, l] = w.split(":"), d = l ? +l : 1, x = /^(#?)(\d)([',]*)$/.exec(n); if (n === "-") { if (last) last.d += d; } else if (x) { const q = { t, d, m: deg(s, +x[2]) + (x[1] ? 1 : 0) + 12 * [...x[3]].reduce((a, c) => a + (c === "'" ? 1 : -1), 0) }; o.push(q); last = q; } else if (n !== ".") throw new Error(`${s.name}: ${w}`); t += d; } if (Math.abs(t - s.beats) > 1e-6) throw new Error(`${s.name}: "${b}" is ${t} beats`); return o; });
}
export interface Chord { t: number; d: number; up: number[]; bass: number; v: number[] }   // up: pitch classes above the bass; v: where the strings put them
function chords(s: Song, src: string, prev: number[]): Chord[][] {
  return src.split("|").map(b => { const cs = b.split(","), L = s.beats / cs.length; return cs.map((c, i) => {
    const x = /^(\d)([Ms]?)(7?)(?:\/(\d))?$/.exec(c); if (!x) throw new Error(`${s.name}: chord ${c}`); const r = +x[1], root = deg(s, r), third = x[2] === "M" ? root + 4 : deg(s, r + (x[2] === "s" ? 3 : 2)), up = [...(x[3] ? [deg(s, r + 6)] : [root]), third, deg(s, r + 4)].map(m => m % 12);
    let best = prev, cost = 1e9; const at = (pc: number) => [48, 60, 72].map(o => o + pc).filter(m => m >= 52 && m <= 72);   // every way to lay it out: take the one where the hands move least
    for (const a of at(up[0])) for (const e of at(up[1])) for (const g of at(up[2])) { const v = [a, e, g].sort((p, q) => p - q), gap = Math.min(v[1] - v[0], v[2] - v[1]), k = v.reduce((q, m, j) => q + Math.abs(m - prev[j]), 0) + (gap < 3 ? 5 : 0) + (v[2] - v[0] > 14 ? 5 : 0) + Math.abs(v[1] - 62) * 0.35 + (v[2] === prev[2] ? 2.5 : 0); if (k < cost) { cost = k; best = v; } }
    prev = best; const low = (x[4] ? deg(s, +x[4]) : root) % 12; return { t: i * L, d: L, up, bass: low + (low >= 8 ? 24 : 36), v: best }; }); });
}
interface Bar { part: string; acc: string; p: Part; first: boolean; ch: Chord[]; you: ReturnType<typeof line>[0]; bud: ReturnType<typeof line>[0]; mid: ReturnType<typeof line>[0]; pad: { t: number; d: number; m: number }[] }
const books = new Map<number, Bar[]>();
/** The whole song, bar by bar, as far as it is written; then it starts again with other small choices. */
export function book(z: number): Bar[] {
  const have = books.get(z); if (have) return have; const s = SONGS[z], out: Bar[] = []; let prev = [57, 60, 65];
  for (const f of s.form) {
    const [name, acc] = f.split("/"), p = s.parts[name], ch = chords(s, p.ch, prev), none = ch.map(() => []), get = (x?: string) => { const l = x ? line(s, x) : none; if (l.length !== ch.length) throw new Error(`${s.name} ${name}: ${l.length} bars over ${ch.length}`); return l; }, y = get(p.you), b = get(p.bud), m = get(p.mid); prev = ch[ch.length - 1].at(-1)!.v;
    const pads: Bar["pad"][] = ch.map(() => []), open = new Map<number, { d: number }>();
    ch.forEach((cs, i) => cs.forEach(c => { for (const k of [...open.keys()]) if (!c.v.includes(k)) open.delete(k); for (const k of c.v) { const o = open.get(k); if (o && o.d < s.beats * 3) o.d += c.d; else { const q = { t: c.t, d: c.d, m: k }; pads[i].push(q); open.set(k, q); } } }));   // a note both chords share is held
    ch.forEach((c, i) => out.push({ part: name, acc: acc ?? p.acc ?? "hush", p, first: i === 0, ch: c, you: y[i], bud: b[i], mid: m[i], pad: pads[i] }));
  }
  books.set(z, out); return out;
}
const chance = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
/** All the notes of one bar. bar counts on for ever. run: the endless climb, which wants a beat. */
export function barNotes(z: number, bar: number, run = false): Note[] {
  const s = SONGS[z], bk = book(z), B = bk[bar % bk.length], dyn = B.p.dyn ?? 1, out: Note[] = [], L = s.beats, R = (k: number) => chance(bar + z * 97, k);
  const put = (lane: Lane, v: string, t: number, d: number, m: number, g: number) => out.push({ t: Math.max(0, t + (lane === "beat" || lane === "pad" ? 0 : (chance(bar * 3.7 + t, m) - 0.5) * 0.03)), d, lane, v, m, g: g * (0.93 + 0.14 * chance(bar + t * 1.3, m + 0.5)) });
  const at = (t: number) => B.ch.find(c => t < c.t + c.d - 1e-6) ?? B.ch[0];
  for (const p of B.pad) put("pad", "pad", p.t, p.d, p.m, dyn);
  for (const n of B.mid) put("mid", "cello", n.t, n.d, n.m, dyn);
  const sing = (lane: "you" | "bud", ns: Bar["you"]) => ns.forEach((n, i) => put(lane, s[lane], n.t, n.d, n.m, dyn * (n.t === 0 ? 1.04 : n.t % (L === 6 ? 3 : L === 3 ? 3 : 2) === 0 ? 0.98 : 0.86) * (i === ns.length - 1 && n.d < 2 ? 0.92 : 1)));   // the bar line leans, the off beats don't
  sing("you", B.you); sing("bud", B.bud);
  // while orange performs they wave along, with as much of the wave as they have back
  if (!B.bud.length && bar % 2 === 0) { const beats = L === 4 ? [0, 1, 2, 3] : L === 3 ? [0, 2] : [0, 2, 3, 5]; for (const [i, t] of beats.entries()) if (i < s.wave) { const c = at(t), up = c.up[i % 2 ? 1 : 2]; put("wave", s.bud, t, i === Math.min(s.wave, beats.length) - 1 ? 1.6 : 1, 69 + ((up - 69) % 12 + 12) % 12, 0.8); } }
  // the accompaniment: never quite the same bar twice
  const acc = run && B.acc === "hush" ? (L === 4 ? "pick" : L === 3 ? "lift" : "roll") : B.acc;
  const a = (v: string, t: number, i: number, g: number, oct = 0) => { const c = at(t).v; put("acc", v, t, 2, c[i % 3] + 12 * (Math.floor(i / 3) + oct), g * dyn); };
  if (acc === "pick") { const shape = R(1) < 0.5 ? [0, 1, 2, -1, 1, 2, -1, 1] : [0, 2, 1, -1, 0, -1, 2, 1]; shape.forEach((i, k) => { if (i >= 0 && (run || k === 0 || R(k + 2) > 0.18)) a("pluck", k / 2, i, k === 0 ? 0.95 : 0.7); }); }
  else if (acc === "waltz") { for (const t of [1, 2]) if (t === 1 || R(3) > 0.3) for (const i of t === 1 ? [0, 1, 2] : [1, 2]) a("pluck", t + i * 0.02, i, t === 1 ? 0.55 : 0.45); }
  else if (acc === "lift") { a("pluck", 0, 0, 0.7); a("pluck", 1, 1, 0.6); if (run || R(4) > 0.35) a("pluck", 2, 2, 0.6); }
  else if (acc === "clock") { for (let k = 0; k < L * 2; k++) { const c = (bar * L * 2 + k) % 3; if (c < 2 && (run || R(k + 5) > 0.12)) a("box", k / 2, c ? 1 : 2, c ? 0.42 : 0.55, 1); } }        // two clocks: three against four
  else if (acc === "roll") { const shape = R(1) < 0.5 ? [0, 1, 2, 3, 2, 1] : [0, 2, 1, 3, 1, 2]; shape.forEach((i, k) => { if (run || k % 3 === 0 || R(k + 2) > 0.15) a("pluck", k, i, k === 0 ? 0.9 : k === 3 ? 0.7 : 0.55); }); }
  else if (acc === "chime") { a("glass", 0, 2, 0.6, 1); if (R(2) > 0.3) a("glass", L / 2, 1, 0.45, 1); }
  else if (acc === "chor") for (const t of L === 4 ? [0, 2] : [0, 3]) for (const i of [0, 1, 2]) a("you", t + i * 0.03, i, t ? 0.42 : 0.55);
  const bass = B.p.bass; if (bass || run) for (const c of B.ch) { const fifth = c.up[2] === c.bass % 12 ? 0 : ((c.up[2] - c.bass) % 12 + 12) % 12;
    if (run) { put("bass", "bass", c.t, 1.4, c.bass, 1); if (c.d >= 3) put("bass", "bass", c.t + (L === 6 ? 3 : L === 3 ? 2 : 2.5), 1, c.bass + (L === 3 ? fifth : 0), 0.75); if (L === 4) put("bass", "bass", c.t + c.d - 0.5, 0.5, c.bass + fifth, 0.6); }
    else { put("bass", "bass", c.t, c.d, c.bass, 0.95 * dyn); if (bass === "two" && c.d === L && R(9) > 0.25) put("bass", "bass", c.t + (L === 6 ? 5 : 2.5), 1.5, c.bass + fifth, 0.6 * dyn); } }
  if (B.p.tick && !run) for (let k = 0; k < L; k++) put("beat", "tick", k, 1, k % 2 ? 57 : 60, k % 2 ? 0.45 : 0.6);
  if (run) for (let k = 0; k < L * (L === 6 ? 1 : 2); k++) { const t = L === 6 ? k : k / 2, down = L === 6 ? k % 3 === 0 : k % 2 === 0; put("beat", "shake", t, 1, down ? 60 : 62, down ? 0.5 : 0.85); if (t === 0 || (L === 4 && t === 2) || (L === 4 && t === 2.5 && bar % 2)) put("beat", "kick", t, 1, 60, t === 0 ? 1 : 0.8); if (L === 4 ? t === 1 || t === 3 : L === 3 ? t === 1 || t === 2 : t === 3) put("beat", "rim", t, 1, 60, L === 3 ? 0.4 : 0.6); }
  return out;
}

// ---------------------------------------------------------------- the players
const LEVEL: Record<Lane, number> = { you: 1, bud: 0.82, wave: 0.6, pad: 0.28, mid: 0.4, acc: 0.42, bass: 0.8, beat: 0.36 };
/** How far back orange stands when they only answer: every floor a little nearer. Performing brings them right forward. */
const shy = (s: Song | null) => { const z = s ? SONGS.indexOf(s) : 6; return { g: 0.6 + 0.06 * z, f: 2200 + 500 * z }; };
const SIDE: Record<Lane, number> = { you: -0.28, bud: 0.28, wave: 0.28, pad: 0, mid: 0.12, acc: -0.1, bass: 0, beat: 0.15 };
const WET: Record<Lane, number> = { you: 0.5, bud: 0.6, wave: 0.7, pad: 0.5, mid: 0.5, acc: 0.6, bass: 0.06, beat: 0.15 };
interface Stage { out: GainNode; send: GainNode; lanes: Record<Lane, GainNode>; near: BiquadFilterNode; mine: GainNode; mute: GainNode; all: AudioNode[] }
export class Band {
  private c: AudioContext; private to: AudioNode; private bufs = new Map<string, { root: number; b: AudioBuffer }[]>(); private wet: ConvolverNode;
  private stage: Stage | null = null; private films: Stage | null = null; private held: { g: GainNode; s: AudioBufferSourceNode; v: string; t: number }[] = [];
  private z = -1; private bar = 0; private next = 0; private forward = false;
  static made = new Map<string, Sample[]>(); private static left = [...WORK];
  /** Make the next instrument. True while there are more. Called in quiet moments before the first key, so the first key doesn't wait. */
  static warm(): boolean { const w = Band.left.shift(); if (!w) return false; const l = Band.made.get(w[0]) ?? []; l.push(sample(...w)); Band.made.set(w[0], l); return Band.left.length > 0; }
  constructor(c: AudioContext, to: AudioNode) {
    this.c = c; this.to = to; while (Band.warm());
    for (const [k, l] of Band.made) this.bufs.set(k, l.map(s => { const b = c.createBuffer(s.chs.length, s.chs[0].length, s.sr); s.chs.forEach((d, i) => b.getChannelData(i).set(d)); return { root: s.root, b }; }));
    const r = room(c.sampleRate), ir = c.createBuffer(2, r[0].length, c.sampleRate); r.forEach((d, i) => ir.getChannelData(i).set(d)); this.wet = c.createConvolver(); this.wet.buffer = ir; this.wet.connect(to);
  }
  private build(s: Song | null, run = false): Stage {
    const c = this.c, all: AudioNode[] = [], g = (v: number, to: AudioNode) => { const n = c.createGain(); n.gain.value = v; n.connect(to); all.push(n); return n; };
    const out = g(1, this.to), send = g((s?.hall ?? 0.7) * 0.9, this.wet), lanes = {} as Record<Lane, GainNode>;
    const near = c.createBiquadFilter(); near.type = "lowpass"; near.frequency.value = s ? shy(s).f : 6000; near.Q.value = -3; const mine = g(s ? shy(s).g : 1, near), mute = g(0, mine); all.push(near);
    const dull = c.createBiquadFilter(); dull.type = "lowpass"; dull.frequency.value = s?.soft ?? 1500; dull.Q.value = -3; all.push(dull);
    const beat = s ? 60 / (run ? s.run : s.bpm) : 0.4, dl = c.createDelay(2), fb = g(0.38, dl), tail = g(s?.echo[1] ?? 0.06, out); dl.delayTime.value = beat * (s?.echo[0] ?? 1); dl.connect(fb); dl.connect(tail); tail.connect(send); all.push(dl);
    for (const k of Object.keys(LEVEL) as Lane[]) {
      const p = c.createStereoPanner(); p.pan.value = SIDE[k]; all.push(p); const l = g(LEVEL[k], p), via = k === "pad" || k === "mid" ? dull : k === "bud" ? mine : k === "wave" ? mute : null; lanes[k] = l;
      if (via === mine || via === mute) p.connect(via); else { if (via) p.connect(via); else p.connect(out); const w = g(WET[k], send); p.connect(w); if (k === "you") p.connect(dl); }
    }
    dull.connect(out); near.connect(out); near.connect(g(WET.bud, send)); near.connect(dl);
    return { out, send, lanes, near, mine, mute, all };
  }
  private leave(st: Stage, when: number, sec: number) { const c = this.c; for (const n of [st.out, st.send]) n.gain.setTargetAtTime(0, when, sec / 3.5); setTimeout(() => { for (const n of st.all) n.disconnect(); }, (when - c.currentTime + sec * 2 + 0.5) * 1000); }
  private hit(st: Stage, lane: Lane, v: string, m: number, at: number, sec: number, g: number) {
    const c = this.c, V = VOICES[v], l = this.bufs.get(v); if (!l) return null; let best = l[0]; for (const x of l) if (Math.abs(x.root - m) < Math.abs(best.root - m)) best = x;
    const s = c.createBufferSource(), e = c.createGain(); s.buffer = best.b; s.playbackRate.value = 2 ** ((m - best.root) / 12); if (m > 74) g *= 2 ** ((74 - m) / 30);   // the ear is keener up there
    s.connect(e); e.connect(st.lanes[lane]);
    if (V.held) { const [a, r] = V.held, end = at + Math.max(0.05, sec - r * 0.4); e.gain.setValueAtTime(0, at); e.gain.setTargetAtTime(g, at, Math.min(a, sec / 3)); e.gain.setTargetAtTime(0, end, r); if (best.b.numberOfChannels > 1) { s.loop = true; s.loopStart = 0; s.loopEnd = best.b.duration; } s.start(at); s.stop(end + r * 7); }
    else { e.gain.setValueAtTime(g, at); s.start(at); }
    s.onended = () => { s.disconnect(); e.disconnect(); }; return { g: e, s };
  }
  /** One note of a film, now. Strings hold until the next chord, a blown note until the next one. */
  cue(v: string, m: number, vol: number) {
    const c = this.c, now = c.currentTime, st = this.films ??= this.build(null), lane: Lane = v === "pad" ? "pad" : v === "cello" ? "mid" : v === "bass" ? "bass" : v === "bud" ? "bud" : "you";
    if (VOICES[v]?.held) this.hush(h => h.v === v && now - h.t > 0.05, v === "pad" ? 0.4 : 0.05); const n = this.hit(st, lane, v, m, now, v === "pad" ? 7 : v === "cello" ? 4 : 1.7, vol); if (n && VOICES[v].held) this.held.push({ ...n, v, t: now });
  }
  private hush(which: (h: { v: string; t: number }) => boolean, sec: number) { const now = this.c.currentTime; this.held = this.held.filter(h => { if (!which(h)) return now - h.t < 12; h.g.gain.cancelScheduledValues(now); h.g.gain.setTargetAtTime(0, now, sec); h.s.stop(now + sec * 8); return false; }); }
  endFilm() { this.hush(() => true, 0.5); }
  /** Keep the music a little ahead. Call every frame. run: the endless climb. */
  tick(z: number, performing: boolean, run = false) {
    const c = this.c, now = c.currentTime;
    if (z !== this.z) {
      const old = this.stage, was = this.z; this.z = z; this.stage = null;
      if (z >= 0) { const at = old && this.next > now ? Math.min(this.next, now + (run ? 2.4 : 1.1)) : now + 0.25; if (old) this.leave(old, run ? Math.max(now, at - 0.35) : now, run ? 0.9 : 1.6); this.stage = this.build(SONGS[z], run); this.next = at; this.bar = run && was >= 0 ? SONGS[z].parts.I.ch.split("|").length : 0; this.forward = !performing; }   // climbing on: straight into the tune, on the beat
      else if (old) this.leave(old, now, 0.7);
    }
    const st = this.stage; if (!st) return;
    if (performing !== this.forward) { this.forward = performing; st.mine.gain.setTargetAtTime(performing ? 1.1 : shy(SONGS[z]).g, now, 0.12); st.mute.gain.setTargetAtTime(performing ? 1 : 0, now, 0.12); st.near.frequency.setTargetAtTime(performing ? 7000 : shy(SONGS[z]).f, now, 0.15); }
    if (this.next < now) this.next = now + 0.05;   // the tab was asleep, or the machine was
    while (this.next < now + 0.5) { const beat = 60 / (run ? SONGS[z].run : SONGS[z].bpm); for (const n of barNotes(z, this.bar, run)) this.hit(st, n.lane, n.v, n.m, this.next + n.t * beat, n.d * beat, n.g); this.bar++; this.next += beat * SONGS[z].beats; }
  }
}
