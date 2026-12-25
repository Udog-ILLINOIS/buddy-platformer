// The music: slow, soft and mostly quiet. A felt piano with the pedal down, a warm pad that comes and goes under it,
// and long stretches of nothing at all, so a room can be thought about in peace. One piece a floor, two voices:
// blue is the piano ("you"), orange a small soft bell of a keyboard ("bud"), who has more to say on every floor.
//
// How it is written: a melody is "degree:beats" (' an octave up, , down, . silence, - hold); bars are divided by |.
// A chord is a degree with 7, 9 or s (fourth for third), and /degree for the bass. A part without a chord line is silence.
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
  const o = sum(n, l), A = Math.max(1, att * sr), R = Math.floor(sr * 0.6); for (let i = 0; i < A && i < n; i++) o[i] *= 0.5 - 0.5 * Math.cos(Math.PI * i / A); for (let i = 0; i < R && i < n; i++) o[n - 1 - i] *= i / R;
  return o;
}
/** The sound of the hand: a few milliseconds of dull noise. */
function touch(o: Float32Array, amp: number, sec: number, dull: number, sr = HI): Float32Array { let l = 0, m = 0; const n = Math.min(o.length, Math.floor(sec * 5 * sr)), k = 1 / (sec * sr); for (let i = 0; i < n; i++) { l += (rnd() - l) * dull; m += (l - m) * dull; o[i] += m * amp * Math.exp(-i * k) * Math.min(1, i / 60); } return o; }
const N = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
/** A section of strings that never ends: three players a side, each a hair out of tune, tuned so that the loop meets itself. */
const LOOP = 3;
function section(f: number, dark: number): Float32Array[] {
  const n = LOOP * LO; return [0, 1].map(() => {
    const l: Osc[] = []; for (const cents of [-5, 0.8, 6]) for (const h of N(11)) { const fr = Math.round(f * h * 2 ** (cents / 1200) * LOOP) / LOOP; const a = Math.exp(-fr / dark) / h ** 0.9 * (1 + 0.5 * Math.exp(-(((fr - 480) / 160) ** 2))); if (fr > 5000 || a < 1.5e-3) continue; const w = TAU * fr / LO, p = rnd() * Math.PI; l.push([n, 2 * Math.cos(w), 1, a * Math.sin(p - w), a * Math.sin(p - 2 * w)]); }
    return sum(n, l); });
}
export interface Voice { roots: number[]; make: (m: number) => Float32Array | Float32Array[]; sr: number; held?: [number, number]; loud: number }   // held: seconds to speak, seconds to fall silent
const slow = (f: number, p = 0.45) => (262 / f) ** p;   // low strings ring longer
/** A piano with felt on the hammers and the pedal down: dark, two strings a note a hair apart, long in dying. */
const felt = (m: number, dark: number, sec: number) => { const f = pitch(m), a = (n: number) => Math.exp(-n * f / dark) / n ** 0.9, r = (n: number) => n * Math.sqrt(1 + 0.0004 * n * n);
  return touch(ring(f, sec, N(8).flatMap((n): Mode[] => [[r(n), a(n), 0.9 * slow(f) / (1 + 0.35 * n)], [r(n) * 1.0009, a(n) * 0.5, 2.6 * slow(f) / (1 + 0.5 * n)]]), 0.007, LO), 0.3, 0.012, 0.12, LO); };
export const VOICES: Record<string, Voice> = {
  you: { roots: [48, 55, 62, 69, 76, 83], sr: LO, loud: 1, make: m => felt(m, 1300, 6) },
  bud: { roots: [60, 67, 74, 81], sr: LO, loud: 0.8, make: m => ring(pitch(m), 5, [[1, 1, 1.5], [1.0012, 0.35, 2.2], [2, 0.16, 0.8], [3, 0.03, 0.4], [4.02, 0.035, 0.18]], 0.012, LO) },
  bass: { roots: [34, 41, 48], sr: LO, loud: 0.9, make: m => felt(m, 420, 6) },
  pad: { roots: [48, 57, 66], sr: LO, loud: 0.8, held: [1.4, 1.5], make: m => section(pitch(m), 420) },
  cello: { roots: [52, 60], sr: LO, loud: 0.8, held: [0.7, 0.8], make: m => section(pitch(m), 520) },   // only in the films: the pad, with one note leaning out of it
};
/** Every sample as loud as the next: the loudest twentieth of a second is brought to the same level. */
function even(chs: Float32Array[], sr: number, loud: number) { const W = Math.floor(sr / 20); let top = 1e-9; for (let i = 0; i + W <= chs[0].length && i < sr; i += W) { let s = 0; for (let j = 0; j < W; j += 2) s += chs[0][i + j] ** 2; top = Math.max(top, s); } const k = 0.16 * loud / Math.sqrt(top * 2 / W); for (const c of chs) for (let i = 0; i < c.length; i++) c[i] *= k; return chs; }
export interface Sample { root: number; sr: number; chs: Float32Array[] }
export const WORK: [string, number][] = Object.entries(VOICES).flatMap(([k, v]) => v.roots.map((r): [string, number] => [k, r]));
export const sample = (k: string, root: number): Sample => { const v = VOICES[k], s = v.make(root); return { root, sr: v.sr, chs: even(Array.isArray(s) ? s : [s], v.sr, v.loud) }; };
/** A big soft room: four seconds of noise that gets darker as it dies. */
export function room(sr: number): Float32Array[] { return [0, 1].map(() => { const n = Math.floor(sr * 4), o = new Float32Array(n), pre = Math.floor(sr * 0.02); let l = 0, h = 0, e = 0; for (let i = pre; i < n; i++) { const t = (i - pre) / sr; l += (rnd() - l) * (0.06 + 0.3 * Math.exp(-t * 2.2)); h += (l - h) * 0.012; o[i] = (l - h) * Math.min(1, t * 30) * Math.exp(-t * 1.5) * Math.min(1, (n - i) / 4000); e += o[i] ** 2; } const g = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) o[i] *= g; return o; }); }

// ---------------------------------------------------------------- the score
const MAJ = [0, 2, 4, 5, 7, 9, 11], DOR = [0, 2, 3, 5, 7, 9, 10], LYD = [0, 2, 4, 6, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10];
/** hand: what the left hand does. open: root, fifth, tenth, one after another. two: root, and later the rest. one: a single low note. pad: does the pad play? */
interface Part { ch?: string; bars?: number; you?: string; bud?: string; hand?: "open" | "two" | "one"; pad?: boolean; dyn?: number }
export interface Song { name: string; beats: number; bpm: number; key: number; scale: number[]; form: string; parts: Record<string, Part>; hall: number; shy: number }   // shy: how far back orange stands
export const SONGS: Song[] = [
  { name: "inn", beats: 4, bpm: 60, key: 65, scale: MAJ, hall: 0.55, shy: 0.6, form: "I A r A2 B C Z", parts: {
    I: { ch: "17|49|17|49", hand: "two", dyn: 0.85 },
    A: { ch: "17|49|17|49|67|37|49|5s", hand: "open", you: "5:2 3:2|.:4|5 6 3:2|.:4|1':2 7 5|3:4|.:2 2 3|2:4" },
    r: { ch: "49|17", hand: "two", pad: true, dyn: 0.8 },
    A2: { ch: "17|49|17|49|67|37|49|19", hand: "open", pad: true, you: "5:2 3:2|.:3 1|5 6 3:2|.:4|1':2 2' 7|5:4|.:1 6 5 3|1:4", bud: ".:4|.:4|.:4|.:2 5':2|.:4|.:4|.:4|.:4" },
    B: { ch: "47|37|27|19|47|37|27|5s", hand: "two", pad: true, you: "6:3 5|3:4|4:3 3|1:4|6:2 1':2|7:3 5|4:2 2:2|5:4" },
    C: { ch: "49|19|49|19", hand: "one", you: "3:4|.:4|2:2 3:2|.:4", bud: ".:4|.:2 5:2|.:4|.:4", dyn: 0.8 }, Z: { bars: 6 } } },
  { name: "theatre", beats: 3, bpm: 66, key: 62, scale: MIN, hall: 0.6, shy: 0.65, form: "I A r B A2 C Z", parts: {
    I: { ch: "19|67|19|67", hand: "two", dyn: 0.8 },
    A: { ch: "19|67|37|7|49|19|67|5s", hand: "open", you: "5:3|.:1 3 5|2':2 7|.:3|1':3|.:1 7 5|6:3|.:3" },
    r: { ch: "67|37", hand: "one", pad: true, dyn: 0.8 },
    B: { ch: "67|37|49|19|67|37|7|7", hand: "two", pad: true, you: "1':2 7|5:3|4:2 5|1:3|1':2 3'|2':3|.:3|.:3", bud: ".:3|.:3|.:3|.:3|.:3|.:3|1':2 7|4:3" },
    A2: { ch: "19|67|37|7|49|19|67|19", hand: "open", pad: true, you: "5:3|.:1 3 5|2':2 7|.:3|1':2 7|5:3|3:2 2|1:3", bud: ".:3|.:3|.:3|.:1 5 4|.:3|.:3|.:3|.:3" },
    C: { ch: "19|67|19|67", hand: "one", you: "5:3|.:3|3:3|.:3", dyn: 0.75 }, Z: { bars: 8 } } },
  { name: "clocks", beats: 4, bpm: 63, key: 57, scale: DOR, hall: 0.6, shy: 0.7, form: "I A r B A2 C Z", parts: {
    I: { ch: "19|49|19|49", hand: "two", bud: "5':2 3':2|.:4|5':2 3':2|.:4", dyn: 0.8 },
    A: { ch: "19|49|37|7|19|49|37|5s", hand: "open", you: "1':3 2'|3':4|.:2 2' 7|5:4|1':3 2'|6':2 5':2|3':4|.:4" },
    r: { ch: "49|19", hand: "one", pad: true, dyn: 0.8 },
    B: { ch: "37|7|49|19|37|7|49|49", hand: "two", pad: true, you: "7:2 2':2|1':4|6:3 7|5:4|7:2 2':2|4':4|3':2 1':2|.:4", bud: ".:4|.:4|.:4|.:2 5' 3'|.:4|.:4|.:4|2':4" },
    A2: { ch: "19|49|37|7|19|49|19|19", hand: "open", pad: true, you: "1':3 2'|3':4|.:2 2' 7|5:4|3':2 2':2|1':4|.:4|.:4", bud: ".:4|.:2 5' 3'|.:4|.:4|.:4|.:2 5' 3'|5':4|.:4" },
    C: { ch: "49|19|49|19", hand: "one", you: "1':4|.:4|5:4|.:4", dyn: 0.75 }, Z: { bars: 6 } } },
  { name: "roof", beats: 4, bpm: 69, key: 67, scale: LYD, hall: 0.65, shy: 0.8, form: "I A r B A2 C Z", parts: {
    I: { ch: "19|2/1|19|2/1", hand: "two", pad: true, dyn: 0.8 },
    A: { ch: "19|2/1|37|67|19|2/1|67|5s", hand: "open", bud: "5:2 3:2|2:4|.:2 5 7|6:4|5:2 3:2|1':4|.:4|.:4", you: ".:4|.:4|.:4|.:4|.:4|.:4|.:1 3 5 6|5:4" },
    r: { ch: "2/1|19", hand: "one", pad: true, dyn: 0.8 },
    B: { ch: "67|37|2|19|67|37|2|5s", hand: "two", pad: true, you: "3':3 2'|7:4|6:2 2':2|1':4|3':2 5':2|2':4|.:4|.:4", bud: ".:4|.:4|.:4|.:4|.:4|.:4|2':2 6:2|5:4" },
    A2: { ch: "19|2/1|37|67|19|2/1|19|19", hand: "open", pad: true, bud: "5:2 3:2|2:4|.:2 5 7|6:4|5:2 3:2|2:4|1:4|.:4", you: ".:4|.:2 6 5|3:4|.:4|.:4|.:2 6 5|3:4|.:4" },
    C: { ch: "19|2/1|19|19", hand: "one", bud: "5:4|.:4|3:4|.:4", dyn: 0.75 }, Z: { bars: 7 } } },
  { name: "mirrors", beats: 4, bpm: 54, key: 64, scale: MIN, hall: 0.8, shy: 0.9, form: "I A r B A2 C Z", parts: {   // what one plays, the other plays upside down
    I: { ch: "19|67|19|67", hand: "one", pad: true, dyn: 0.8 },
    A: { ch: "19|67|37|7|49|19|67|67", hand: "two", you: "5:2 7:2|1':4|.:4|.:4|4':2 3':2|1':4|.:4|.:4", bud: ".:4|.:4|5:2 3:2|2:4|.:4|.:4|6:2 1':2|3':4" },
    r: { ch: "19|67", hand: "one", pad: true, dyn: 0.75 },
    B: { ch: "67|37|7|49|67|37|49|19", hand: "open", pad: true, you: "3':3 2'|7:4|.:4|.:4|3':3 5'|2':4|.:4|.:4", bud: ".:4|.:4|2:3 4|6:4|.:4|.:4|1':2 6:2|5:4" },
    A2: { ch: "19|67|37|7|19|67|19|19", hand: "two", pad: true, you: "5:2 7:2|1':4|.:4|.:4|5:4|3:4|1:4|.:4", bud: ".:4|.:4|5:2 3:2|2:4|5':4|.:4|.:4|.:4" },
    C: { ch: "67|19|67|19", hand: "one", bud: "3':4|.:4|1':4|.:4", dyn: 0.7 }, Z: { bars: 5 } } },
  { name: "top", beats: 4, bpm: 60, key: 60, scale: MAJ, hall: 0.65, shy: 1, form: "I A r B A2 C Z", parts: {
    I: { ch: "49|19|49|19", hand: "two", pad: true, bud: ".:4|5':2 3':2|.:4|.:4", dyn: 0.85 },
    A: { ch: "49|19|67|5s|49|37|27|5s", hand: "open", pad: true, you: "3':2 2':2|5:4|.:4|.:4|3':2 5':2|2':4|.:4|.:4", bud: ".:4|.:4|1':2 3':2|2':4|.:4|.:4|4':2 1':2|2':4" },
    r: { ch: "49|19", hand: "one", pad: true, dyn: 0.8 },
    B: { ch: "67|37|49|19|67|37|27|5s", hand: "two", pad: true, you: "3':2 1':2|7:4|6:2 1':2|5:4|3':2 6':2|5':4|4':3 3'|2':4", bud: ".:4|.:2 5:2|.:4|.:2 3':2|.:4|.:4|.:4|.:4" },
    A2: { ch: "49|19|67|5s|49|37|49|19", hand: "open", pad: true, you: "3':2 2':2|5:4|1':2 3':2|2':4|3':2 5':2|2':4|1':2 6:2|5:4", bud: ".:4|.:2 5' 3'|.:4|.:4|.:4|.:2 7' 5'|.:4|3':4" },
    C: { ch: "49|19|49|19", hand: "one", you: "5':4|.:4|1':4|.:4", bud: ".:4|5':2 3':2|.:4|.:4", dyn: 0.75 }, Z: { bars: 6 } } },
];

// ---------------------------------------------------------------- from the page to the notes
export type Lane = "you" | "bud" | "hand" | "pad" | "lean" | "bass";
export interface Note { t: number; d: number; lane: Lane; v: string; m: number; g: number }     // t, d: in beats from the bar line
const deg = (s: Song, d: number) => s.key + s.scale[((d - 1) % 7 + 7) % 7] + 12 * Math.floor((d - 1) / 7);
type Tune = { t: number; d: number; m: number }[];
export function line(s: Song, src: string): Tune[] {
  let last: { d: number } | null = null; return src.split("|").map(b => { let t = 0; const o: Tune = [];
    for (const w of b.split(" ")) { const [n, l] = w.split(":"), d = l ? +l : 1, x = /^(\d)([',]*)$/.exec(n); if (n === "-") { if (last) last.d += d; } else if (x) { const q = { t, d, m: deg(s, +x[1]) + 12 * [...x[2]].reduce((a, c) => a + (c === "'" ? 1 : -1), 0) }; o.push(q); last = q; } else if (n !== ".") throw new Error(`${s.name}: ${w}`); t += d; }
    if (Math.abs(t - s.beats) > 1e-6) throw new Error(`${s.name}: ${b} is ${t} beats long`); return o; });
}
/** low: the bass. up: fifth, tenth and the colour, as the left hand has them. */
interface Chord { low: number; up: number[]; pad: number[] }
function chord(s: Song, c: string): Chord {
  const x = /^(\d)([79s]?)(?:\/(\d))?$/.exec(c); if (!x) throw new Error(`${s.name}: chord ${c}`); const r = +x[1], into = (m: number, lo: number) => lo + ((m - lo) % 12 + 12) % 12;
  const root = deg(s, r), third = deg(s, r + (x[2] === "s" ? 3 : 2)), fifth = deg(s, r + 4), more = x[2] === "7" ? deg(s, r + 6) : x[2] === "9" ? deg(s, r + 1) : root;
  const low = into(x[3] ? deg(s, +x[3]) : root, 36), a = into(fifth, low + 5), b = into(third, a + 3); return { low, up: [a, b, into(more, b + 2)], pad: [into(root, 48), into(fifth, 53), into(third, 57)] };
}
interface Bar { part: string; p: Part; ch: Chord | null; you: Tune; bud: Tune }
const books = new Map<number, Bar[]>();
/** The whole piece, bar by bar, and the silence after it; then it starts again with other small choices. */
export function book(z: number): Bar[] {
  const have = books.get(z); if (have) return have; const s = SONGS[z], out: Bar[] = [];
  for (const part of s.form.split(" ")) { const p = s.parts[part]; if (!p.ch) { for (let i = 0; i < p.bars!; i++) out.push({ part, p, ch: null, you: [], bud: [] }); continue; }
    const ch = p.ch.split("|").map(c => chord(s, c)), get = (x?: string) => { const l = x ? line(s, x) : ch.map((): Tune => []); if (l.length !== ch.length) throw new Error(`${s.name} ${part}: ${l.length} bars over ${ch.length}`); return l; }, y = get(p.you), b = get(p.bud);
    ch.forEach((c, i) => out.push({ part, p, ch: c, you: y[i], bud: b[i] })); }
  books.set(z, out); return out;
}
const chance = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
/** All the notes of one bar. bar counts on for ever. */
export function barNotes(z: number, bar: number): Note[] {
  const s = SONGS[z], bk = book(z), B = bk[bar % bk.length], out: Note[] = [], L = s.beats, dyn = B.p.dyn ?? 1, R = (k: number) => chance(bar + z * 97, k), c = B.ch; if (!c) return out;
  const put = (lane: Lane, v: string, t: number, d: number, m: number, g: number) => out.push({ t: lane === "pad" ? t : t + 0.07 * chance(bar * 3.7 + t, m), d, lane, v, m, g: g * dyn * (0.86 + 0.22 * chance(bar + t * 1.3, m + 0.5)) });   // hands are never quite together
  for (const n of B.you) put("you", "you", n.t, n.d, n.m, n.t ? 0.82 : 1);
  for (const n of B.bud) put("bud", "bud", n.t, n.d, n.m, n.t ? 0.85 : 1);
  put("bass", "bass", 0, L, c.low, 0.9);
  const [a, b, e] = c.up, rubs = (m: number) => [...B.you, ...B.bud].some(n => [1, 13].includes(Math.abs(n.m - m))), hand = (t: number, m: number, g: number) => rubs(m) || put("hand", "you", t, L - t, m, g), busy = B.you.length + B.bud.length > 2;
  if (B.p.hand === "open") { hand(1, a, 0.8); hand(L === 3 ? 1.5 : 2, b, 0.7); if (!busy && R(1) > 0.35) hand(L - 1, e, 0.6); }
  else if (B.p.hand === "two") { hand(L === 3 ? 1 : 2, a, 0.65); hand((L === 3 ? 1 : 2) + 0.06, b, 0.75); if (!busy && R(2) > 0.6) hand(L - 1 + 0.5, e, 0.45); }
  else if (R(3) > 0.5) hand(L === 3 ? 1.5 : 2, b, 0.5);
  if (B.p.pad) for (const m of c.pad) put("pad", "pad", 0, L, m, 1);
  return out;
}

// ---------------------------------------------------------------- the players
const LEVEL: Record<Lane, number> = { you: 0.95, bud: 0.7, hand: 0.5, pad: 0.17, lean: 0.24, bass: 0.6 };
const SIDE: Record<Lane, number> = { you: -0.15, bud: 0.25, hand: -0.05, pad: 0, lean: 0.12, bass: 0 };
const WET: Record<Lane, number> = { you: 0.8, bud: 1, hand: 0.8, pad: 0.7, lean: 0.7, bass: 0.3 };
interface Stage { out: GainNode; send: GainNode; lanes: Record<Lane, GainNode>; all: AudioNode[] }
export class Band {
  private c: AudioContext; private to: AudioNode; private bufs = new Map<string, { root: number; b: AudioBuffer }[]>(); private wet: ConvolverNode;
  private stage: Stage | null = null; private films: Stage | null = null; private held: { g: GainNode; s: AudioBufferSourceNode; v: string; t: number }[] = [];
  private z = -1; private bar = 0; private next = 0;
  static made = new Map<string, Sample[]>(); private static left = [...WORK];
  /** Make the next instrument. True while there are more. Called in quiet moments before the first key, so the first key doesn't wait. */
  static warm(): boolean { const w = Band.left.shift(); if (!w) return false; const l = Band.made.get(w[0]) ?? []; l.push(sample(...w)); Band.made.set(w[0], l); return Band.left.length > 0; }
  constructor(c: AudioContext, to: AudioNode) {
    this.c = c; this.to = to; while (Band.warm());
    for (const [k, l] of Band.made) this.bufs.set(k, l.map(s => { const b = c.createBuffer(s.chs.length, s.chs[0].length, s.sr); s.chs.forEach((d, i) => b.getChannelData(i).set(d)); return { root: s.root, b }; }));
    const r = room(c.sampleRate), ir = c.createBuffer(2, r[0].length, c.sampleRate); r.forEach((d, i) => ir.getChannelData(i).set(d)); this.wet = c.createConvolver(); this.wet.buffer = ir; this.wet.connect(to);
  }
  private build(s: Song | null): Stage {
    const c = this.c, all: AudioNode[] = [], g = (v: number, to: AudioNode) => { const n = c.createGain(); n.gain.value = v; n.connect(to); all.push(n); return n; };
    const out = g(1, this.to), send = g(s?.hall ?? 0.6, this.wet), lanes = {} as Record<Lane, GainNode>;
    for (const k of Object.keys(LEVEL) as Lane[]) { const p = c.createStereoPanner(); p.pan.value = SIDE[k]; all.push(p); lanes[k] = g(LEVEL[k] * (k === "bud" ? s?.shy ?? 1 : 1), p); p.connect(out); p.connect(g(WET[k], send)); }
    return { out, send, lanes, all };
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
    const c = this.c, now = c.currentTime, st = this.films ??= this.build(null), lane: Lane = v === "pad" ? "pad" : v === "cello" ? "lean" : v === "bass" ? "bass" : v === "bud" ? "bud" : "you";
    if (VOICES[v]?.held) this.hush(h => h.v === v && now - h.t > 0.05, v === "pad" ? 0.4 : 0.05); const n = this.hit(st, lane, v, m, now, v === "pad" ? 7 : v === "cello" ? 4 : 1.7, vol); if (n && VOICES[v].held) this.held.push({ ...n, v, t: now });
  }
  private hush(which: (h: { v: string; t: number }) => boolean, sec: number) { const now = this.c.currentTime; this.held = this.held.filter(h => { if (!which(h)) return now - h.t < 12; h.g.gain.cancelScheduledValues(now); h.g.gain.setTargetAtTime(0, now, sec); h.s.stop(now + sec * 8); return false; }); }
  endFilm() { this.hush(() => true, 0.5); }
  /** Keep the music a little ahead. Call every frame. */
  tick(z: number) {
    const c = this.c, now = c.currentTime;
    if (z !== this.z) { if (this.stage) this.leave(this.stage, now, 3); this.z = z; this.stage = z >= 0 ? this.build(SONGS[z]) : null; this.next = now + 1.5; this.bar = 0; }
    const st = this.stage; if (!st) return;
    if (this.next < now) this.next = now + 0.05;   // the tab was asleep, or the machine was
    while (this.next < now + 0.5) { const beat = 60 / SONGS[z].bpm; for (const n of barNotes(z, this.bar)) this.hit(st, n.lane, n.v, n.m, this.next + n.t * beat, n.d * beat, n.g); this.bar++; this.next += beat * SONGS[z].beats; }
  }
}
