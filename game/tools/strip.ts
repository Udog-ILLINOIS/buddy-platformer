// node tools/strip.ts [--to=folder] [--every=1] [--zone=0] [moments...]: film strips, consecutive frames side by side and enlarged, to look at how a movement reads.
// With --cost it only measures: frame time, frames from key to picture, sounds a second.
import { Scene, VW, VH } from "../src/scene.ts";
import { World, parseMoves, WATCH, GO, type Level } from "../src/sim.ts";
import { ROOMS } from "../src/levels.ts";
import { Player } from "../test/solver.ts";
import { Fb, text } from "../src/gfx.ts";
import { png } from "./png.ts";

const arg = (k: string, d: string) => process.argv.find(a => a.startsWith(`--${k}=`))?.split("=")[1] ?? d;
type Put = [number, number, string];   // column, row, tiles from there to the right
const room = (put: Put[], zone: number): Level => {
  const g = Array.from({ length: 14 }, (_, r) => [...(r > 11 ? "#".repeat(24) : ".".repeat(24))]);
  for (const [c, r, s] of put) [...s].forEach((ch, i) => { g[r][c + i] = ch; });
  return { id: "strip", name: "strip", zone, map: g.map(r => r.join("")) };
};
/** What to build, which keys, first frame shown, how many, whom to look at. W and G press watch and go for one frame. */
interface Moment { put: Put[]; keys: string; from: number; n: number; who?: 0 | 1; big?: boolean }
export const MOMENTS: Record<string, Moment> = {
  start: { put: [[4, 11, "P"], [16, 11, "Q"]], keys: ".10 R40", from: 9, n: 24 },
  stop: { put: [[4, 11, "P"], [16, 11, "Q"]], keys: "R40 .40", from: 36, n: 20 },
  turn: { put: [[4, 11, "P"], [16, 11, "Q"]], keys: "R40 L40", from: 38, n: 24 },
  jump: { put: [[4, 11, "P"], [16, 11, "Q"]], keys: ".8 J30 .30", from: 7, n: 48 },
  leap: { put: [[4, 11, "P"], [16, 11, "Q"]], keys: "R30 RJ30 R30", from: 28, n: 48 },
  hop: { put: [[4, 11, "P"], [16, 11, "Q"]], keys: ".8 J2 .40", from: 7, n: 24 },
  drop: { put: [[2, 2, "P"], [16, 11, "Q"], [1, 3, "###"]], keys: "R40 .50", from: 14, n: 60 },
  coyote: { put: [[4, 7, "P"], [16, 11, "Q"], [3, 8, "###"]], keys: "R18 RJ25 R30", from: 10, n: 24 },
  wall: { put: [[4, 11, "P"], [16, 11, "Q"], [7, 11, "#"], [7, 10, "#"]], keys: "R50", from: 14, n: 24 },
  head: { put: [[4, 11, "P"], [16, 11, "Q"], [3, 9, "###"]], keys: ".6 J30 .20", from: 5, n: 24 },
  onhead: { put: [[4, 11, "P"], [6, 11, "Q"]], keys: "RJ18 R4 .40", from: 14, n: 36 },
  under: { put: [[4, 11, "P"], [16, 11, "Q"]], keys: ".4 W1 .2 J20 .24 W1 .10 R14 .6 G1 J16 .60", from: 60, n: 60 },
  button: { put: [[4, 11, "P"], [16, 11, "Q"], [6, 11, "a"], [9, 11, "A"], [9, 10, "A"], [9, 9, "A"]], keys: "R24 .20 L20 .30", from: 8, n: 60, big: true },
  gate: { put: [[8, 11, "P"], [16, 11, "Q"], [6, 11, "a"], [10, 11, "A"], [10, 10, "A"], [10, 9, "A"], [12, 11, "1"]], keys: "L20 R16 .60", from: 8, n: 64, big: true },
  wind: { put: [[4, 11, "P"], [16, 11, "Q"], [6, 11, "w"], [6, 10, "w"], [6, 9, "w"], [6, 8, "w"]], keys: "R20 .70", from: 8, n: 60 },
  spring: { put: [[4, 11, "P"], [16, 11, "Q"], [6, 11, "S"]], keys: "RJ20 .60", from: 14, n: 48 },
  crumble: { put: [[4, 8, "P"], [16, 11, "Q"], [2, 9, "###cc##"]], keys: "R22 .60", from: 8, n: 60 },
  spikes: { put: [[4, 11, "P"], [16, 11, "Q"], [7, 11, "^^"]], keys: "R60 .40", from: 20, n: 64, big: true },
  watch: { put: [[4, 11, "P"], [8, 11, "Q"]], keys: ".6 W1 .20 R20 .10 W1 .40", from: 4, n: 84, big: true },
  go: { put: [[4, 11, "P"], [8, 11, "Q"]], keys: ".4 W1 R20 RJ12 R12 W1 .10 G1 .60", from: 56, n: 60, who: 1, big: true },
  halt: { put: [[4, 11, "P"], [8, 11, "Q"]], keys: ".4 W1 R40 W1 .10 G1 .12 G1 .30", from: 62, n: 36, who: 1, big: true },
  photo: { put: [[4, 11, "P"], [16, 11, "Q"], [6, 11, "*"]], keys: "R30 .30", from: 8, n: 48, big: true },
  door: { put: [[4, 11, "P"], [5, 11, "Q"], [8, 11, "E"]], keys: "R60", from: 24, n: 60, big: true },
};
const keysOf = (s: string) => s.split(" ").flatMap(p => p[0] === "W" ? [WATCH] : p[0] === "G" ? [GO] : parseMoves(p));

export function strip(name: string, zone: number, every: number): Fb {
  const m = MOMENTS[name], w = new World(room(m.put, zone)), s = new Scene(), cw = m.big ? 112 : 56, ch = m.big ? 72 : 56, per = m.big ? 8 : 12, shown = Math.ceil(m.n / every);
  s.enter(w); const out = new Fb(per * (cw + 2), Math.ceil(shown / per) * (ch + 2), 0x808080), keys = keysOf(m.keys); let k = 0, cx = -1, cy = -1;
  for (let f = 0; f < m.from + m.n; f++) {
    w.step(keys[f] ?? 0); if (w.done) { w.ev = f && s.out ? [] : w.ev; s.out = Math.min(1, s.out + 1 / 44); } s.tick(); if (f < m.from || (f - m.from) % every) continue;
    const pic = s.draw(), b = m.who ? w.bud : w.man;
    cx = cx < 0 || !m.big ? Math.round(b.x) + 5 - cw / 2 : cx; cy = cy < 0 ? Math.round(b.y) + (m.big ? 16 : 14) - ch + 10 : m.big ? cy : Math.min(Math.round(b.y) + 14 - ch + 16, cy + 99);   // small strips follow, big ones stand still
    if (!m.big) cy = Math.round(b.y) - 24;
    const ox = (k % per) * (cw + 2), oy = Math.floor(k / per) * (ch + 2); k++;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) out.p[(oy + y) * out.w + ox + x] = Math.max(0, pic.get(cx + x, cy + y));
    text(out, `${f - m.from}`, ox + 1, oy + 1, 0xffffff, 1, 0);
  }
  return out;
}

function cost() {
  let n = 0, tick = 0, draw = 0, worst = 0, snd = 0; const many: Record<string, number> = {};
  for (const r of ROOMS) {
    const log = new Player(r).play(r.solution).log, w = new World(r), s = new Scene(); s.enter(w);
    for (const k of log) { w.step(k); const a = performance.now(); s.tick(); const b = performance.now(); s.draw(); const c = performance.now(); n++; tick += b - a; draw += c - b; worst = Math.max(worst, c - a);
      for (const q of (s as unknown as { sounds?: { k: string }[] }).sounds ?? w.ev.map(e => ({ k: e.t }))) { snd++; many[q.k] = (many[q.k] ?? 0) + 1; } }
  }
  console.log(`${n} frames of all solutions: tick ${(tick / n).toFixed(3)} ms, draw ${(draw / n).toFixed(3)} ms, worst ${worst.toFixed(1)} ms; ${(snd / n * 60).toFixed(2)} sounds a second`);
  console.log(Object.entries(many).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", "));
}
/** Frames until the picture of the climber differs from one where the key was not pressed. */
function react() {
  for (const [name, before, key] of [["run", ".30", "R20"], ["turn", "R40", "L20"], ["stop", "R40", ".20"], ["jump", ".30", "J20"], ["wave", ".30", "U20"]]) {
    const run = (keys: number[]) => { const w = new World(room([[8, 11, "P"], [18, 11, "Q"]], 0)), s = new Scene(); s.enter(w); const o: Int32Array[] = []; const r = Math.random; let q = 1; Math.random = () => (q = (q * 16807) % 2147483647) / 2147483647; for (const k of keys) { w.step(k); s.tick(); o.push(s.draw().p.slice()); } Math.random = r; return o; };
    const b = parseMoves(before), on = run([...b, ...parseMoves(key)]), off = run([...b, ...Array(20).fill(b.at(-1)!)]);
    const diff = on.map((p, i) => { let d = 0; for (let j = 0; j < p.length; j++) if (p[j] !== off[i][j]) d++; return d; });
    console.log(`${name}: first frame that differs ${diff.findIndex(d => d > 0) - b.length + 1}, more than 40 pixels on ${diff.findIndex(d => d > 40) - b.length + 1}; pixels ${diff.slice(b.length, b.length + 8).join(" ")}`);
  }
}
if (process.argv.includes("--cost")) { cost(); react(); }
else for (const m of process.argv.slice(2).filter(a => !a.startsWith("-")).flatMap(a => a === "all" ? Object.keys(MOMENTS) : [a])) png(strip(m, +arg("zone", "0"), +arg("every", "1")), `${arg("to", "shots")}/${m}.png`, MOMENTS[m].big ? 2 : 3);
void VW; void VH;
