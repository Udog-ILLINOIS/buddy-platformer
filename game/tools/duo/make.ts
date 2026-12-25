// Makes rooms by dice, throws nearly all of them away, keeps what the solver and the filters like.   node tools/duo/make.ts <seconds> <seed> <out.json>
import { writeFileSync } from "node:fs"; import type { Level } from "../../src/sim.ts"; import { JUMP } from "../../src/sim.ts"; import { slot } from "./slot.ts"; import { solve, naive, forgiving } from "./solve.ts";
const [secs, seed, out] = [+process.argv[2], +process.argv[3], process.argv[4]]; let s = seed * 7919 + 13; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return ((s ^ (s >>> 15)) >>> 0) / 4294967296; };
const I = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1)), one = <T>(a: T[]) => a[I(0, a.length - 1)], yes = (p: number) => rnd() < p;
/** Two lanes, one over the other; each gets a floor with gaps, steps and things on it. */
function dice(): { map: string[]; kinds: string[] } {
  const g = Array.from({ length: 14 }, (_, r) => Array.from({ length: 24 }, (_, c) => r === 0 || c === 0 || c === 23 ? "#" : ".") as string[]), kinds = new Set<string>(); const flip = yes(.5), goal = [I(17, 21), yes(.6) ? I(17, 21) : I(12, 21)], from = [I(1, 4), I(1, 6)], top = I(4, 6), low = I(11, 12), fl = [top, low];
  const theme = one(["plain", "plain", "colour", "colour", "button", "rot", "belt", "spring", "ice"]);
  for (const n of [0, 1]) { const y = fl[n]; let h = y; for (let c = 1; c < 23; c++) { if (n === 0) { g[y][c] = "#"; } else for (let r = h; r < 14; r++) g[r][c] = "#"; }
    const safe = (c: number, w: number) => c > from[n] + 1 && c + w - 1 < goal[n] - 1; let c = from[n] + I(2, 4);
    while (c < goal[n] - 2) { const k = one(["gap", "gap", "wall", "wall", "spike", "lid", "thing", "thing", "none"]), w = I(2, 3); if (!safe(c, w)) break;
      if (k === "gap") { for (let q = 0; q < w; q++) for (let r = y; r < (n ? 14 : y + 1); r++) g[r][c + q] = "."; kinds.add("gap"); }
      else if (k === "wall") { const t = I(1, 2); for (let q = 0; q < I(1, 2); q++) for (let r = y - t; r < y; r++) g[r][c + q] = "#"; kinds.add("wall"); }
      else if (k === "spike") { for (let q = 0; q < Math.min(2, w); q++) g[y - 1][c + q] = "^"; kinds.add("spike"); }
      else if (k === "lid") { for (let q = 0; q < w + 1 && c + q < 23; q++) if (g[y - 2][c + q] === ".") g[y - 2][c + q] = "#"; kinds.add("lid"); }
      else if (k === "thing") {
        if (theme === "colour") { if (yes(.5)) g[y - 1][c] = g[y - 2][c] = g[y - 3][c] = g[y - 4]?.[c] === "." ? (g[y - 4][c] = n ? "u" : "o") : n ? "u" : "o"; else for (let q = 0; q < w + 1; q++) for (let r = y; r < (n ? 14 : y + 1); r++) g[r][c + q] = r === y ? (yes(.5) ? (n ? "u" : "o") : g[r][c + q - 1] === "o" ? "o" : n ? "u" : "o") : "."; kinds.add("colour"); }
        else if (theme === "rot") { for (let q = 0; q < w + 1; q++) for (let r = y; r < (n ? 14 : y + 1); r++) g[r][c + q] = r === y ? "c" : "."; kinds.add("rot"); }
        else if (theme === "belt") { const d = one([">", "<"]); for (let q = 0; q < w + 2; q++) if (g[y][c + q] === "#") g[y][c + q] = d; kinds.add("belt"); }
        else if (theme === "ice") { for (let q = 0; q < w + 2; q++) if (g[y][c + q] === "#") g[y][c + q] = "_"; kinds.add("ice"); }
        else if (theme === "spring") { g[y - 1][c] = "S"; for (let r = Math.max(1, y - 4); r < y; r++) if (n) g[r][c + 2] = "#"; kinds.add("spring"); }
        else if (theme === "button") { if (!kinds.has("button")) { g[y - 1][c] = "a"; const o = 1 - n, x = I(9, goal[o] - 2); for (let r = fl[o] - 1; r > 0 && g[r][x] === "."; r--) g[r][x] = "A"; kinds.add("button"); } }
      }
      c += w + I(2, 4); }
  }
  if (g[top][goal[0]] !== "#") g[top][goal[0]] = "#"; g[top - 1][goal[0]] = "E"; g[low - 1][goal[1]] = "E"; const who = yes(.5); g[top - 1][from[0]] = who ? "Q" : "P"; g[low - 1][from[1]] = who ? "P" : "Q"; if (!who) for (const r of g) for (let c = 0; c < 24; c++) r[c] = r[c] === "o" ? "u" : r[c] === "u" ? "o" : r[c];
  const m = g.map(r => r.join("")); return { map: flip ? m.map(r => [...r].reverse().map(c => c === ">" ? "<" : c === "<" ? ">" : c).join("")) : m, kinds: [...kinds] };
}
await slot();
const kept: { map: string[]; kinds: string[]; t: number; kind: number; seen: number; jumps: number; score: number }[] = [], T0 = Date.now(), why: Record<string, number> = {}; const no = (k: string) => { why[k] = (why[k] ?? 0) + 1; };
while (Date.now() - T0 < secs * 1000) { const d = dice(), l: Level = { id: "x", name: "x", zone: 0, duo: "same", map: d.map }; if (d.kinds.length < 2) { no("dull"); continue; }
  const r = solve(l, { max: 60000, hold: 8 }); if (!r.ok) { no("no way"); continue; } if (r.keys.length < 170 || r.keys.length > 1000) { no("length"); continue; } if (r.seen < 1200) { no("easy"); continue; }
  if (naive(l, 0) || naive(l, 1)) { no("careless"); continue; }
  const f = forgiving(l, r.keys, 2, 40); if (f < .4) { no("fiddly"); continue; } const jumps = r.keys.filter((k, i) => k & JUMP && !(r.keys[i - 1] & JUMP)).length, turns = r.keys.filter((k, i) => i && (k & 3) && (r.keys[i - 1] & 3) !== (k & 3)).length;
  kept.push({ ...d, t: r.keys.length, kind: f, seen: r.seen, jumps, score: Math.log10(r.seen) + turns * .25 + f }); }
kept.sort((a, b) => b.score - a.score); writeFileSync(out, JSON.stringify(kept)); console.log(kept.length, "kept", JSON.stringify(why));
