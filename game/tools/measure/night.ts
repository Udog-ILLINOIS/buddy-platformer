// node tools/measure/night.ts [--seeds=30] [--floors=30] [--runs=400] [--solo=60]
// Measures the night climb: do the floors work, are they different from each other, and how do runs go for
// climbers of four strengths? The climbers are arithmetic on real solutions, not people: every constant is below.
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { floor, KINDS, STRETCH } from "../../src/endless.ts";
import { NIGHT, KEEPSAKES, newNight, cap, add, glow, land, choose, type Keep } from "../../src/night.ts";
import { World } from "../../src/sim.ts";
import { soloable } from "../../test/solver.ts";
import { Climber as Player, lazy } from "../../test/endless-player.ts";

export interface Facts { n: number; seed: number; name: string; ideas: string[]; map: string[]; ok: string; frames: number; first: number; watch: number; go: number; lessons: number; par: number; fly: number; swarm?: boolean; solo?: string; lazy?: string }   // fly: seconds the firefly costs, 0 = none
/** Solve one floor for real and note where the time went. */
export function facts(seed: number, n: number, solo = false): Facts {
  const r = floor(seed, n);
  const f: Facts = { n, seed, name: r.name, ideas: r.ideas, map: r.map, ok: "", frames: 0, first: 0, watch: 0, go: 0, lessons: 0, par: r.par, fly: 0, swarm: r.swarm };
  try {
    const log = new Player(r).play(r.solution).log.slice(20), w = new World(r); for (let i = 0; i < 20; i++) w.step(0);
    for (const k of log) { w.step(k); if (w.mode === "watch") f.watch++; if (w.mode === "go") f.go++; for (const e of w.ev) if (e.t === "learned") f.lessons++; if (w.deaths) f.ok = "falls"; if (w.done) break; }
    f.frames = log.length; if (!w.done) f.ok = "not out";
    if (r.bright) { const p = new Player(r).play(r.bright.split(" * ")[0] + " *"); if (!p.w.got) f.ok = "firefly"; f.fly = Math.max(0.3, (p.log.length - 20) / 60); }
  } catch (e) { f.ok = (e as Error).message; }
  if (solo) { f.solo = soloable(r); f.lazy = lazy(r); }
  return f;
}

// ---- the climbers. t in seconds
interface Climber { name: string; mult: number; think: [number, number]; fumble: number; wrong: [number, number]; seen: number }
const CLIMBERS: Climber[] = [
  { name: "first night", mult: 2.2, think: [13, 3.5], fumble: 0.45, wrong: [0.5, 9], seen: 0 },   // mult: how much slower than the solver; think: [new idea, known idea]
  { name: "knows it", mult: 1.65, think: [8, 2.2], fumble: 0.25, wrong: [0.35, 6], seen: 2 },     // fumble: chance to spoil each lesson and show it again
  { name: "good", mult: 1.3, think: [5, 1.2], fumble: 0.12, wrong: [0.2, 4], seen: 5 },           // wrong: [chance of a wrong plan on a new idea, seconds lost]
  { name: "master", mult: 1.1, think: [2.5, 0.6], fumble: 0.04, wrong: [0.08, 2.5], seen: 20 },   // seen: how often each idea was met before tonight
];
const rnd = (s: number) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pct = (a: number[], q: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0; };

interface Way { fly: "never" | "always" | "sensible"; keep?: Keep; low?: boolean; from?: number; start?: number }   // keep: take this first, whatever is offered; from: which tower
/** One climb by arithmetic: the same lamp rules as the game, with seconds instead of frames. */
function climb(c: Climber, F: Facts[], r: () => number, way: Way = { fly: "sensible" }) {
  const t = newNight(way.from ?? 1, "", way.start ?? 0); if (t.offer) choose(t, 0); const seen = new Map<string, number>(); let low = 0, dec = 0, time = 0, tense = 0, did = false, onset = 0;
  for (; t.n < F.length; ) {
    const f = F[t.n], has = (k: Keep) => t.kept.includes(k); let think = 0, wrong = 0;
    for (const id of f.ideas) { const k = c.seen + (seen.get(id) ?? 0); seen.set(id, (seen.get(id) ?? 0) + 1); think += c.think[1] + (c.think[0] - c.think[1]) * 0.6 ** k; for (let g = 0; g < 4 && r() < c.wrong[0] * 0.6 ** k; g++) wrong += c.wrong[1]; }
    const noise = Math.exp((r() + r() + r() - 1.5) * 0.4), watch = f.watch / 60 * c.mult, go = f.go / 60, walk = (f.frames - f.watch - f.go) / 60 * c.mult; let again = 0;
    for (let l = 0; l < f.lessons; l++) while (r() < c.fumble) again += (watch + go) / Math.max(1, f.lessons) + 1;
    let s = (think + wrong + watch + go + walk + again) * noise, free = 0; dec += f.lessons + 1;
    if (has("clock")) free += go * noise; if (has("ticket")) free += watch * noise * 0.5; if (has("string")) free += think * 0.6 * noise;   // some thinking happens later, on the way
    if (f.fly) {
      let cost = 0.5 * c.think[1] + f.fly * c.mult; while (r() < c.fumble) cost += 1.5; const gain = glow(t, f.swarm) / 60, left = t.light / 60, want = c.think[1] * 0.5 + f.fly * c.mult + c.fumble * 1.5; dec++;
      if (way.fly === "always" || (way.fly === "sensible" && (want * NIGHT.rate(t.n) * (t.windy > 0 ? NIGHT.dare : 1) < gain || (t.windy <= 0 && t.caught < NIGHT.three && t.light > cap(t) * 0.4)) && t.light / 60 > want + 1)) { s += cost; if (t.light / 60 > cost) { add(t, (gain) * 60); t.caught += f.swarm ? 3 : 1; } void left; }
    }
    time += s + 0.9; const burnt = (s - free) * 60 * NIGHT.rate(t.n) * (t.windy > 0 ? NIGHT.dare : 1), Q = NIGHT.full / 4;
    if (burnt >= t.light) { const m = t.kept.indexOf("matches"); if (m >= 0 && burnt < t.light + Q) { t.kept.splice(m, 1); t.light += Q; } else { low += Math.min(t.light, Q); break; } }
    if (!onset && t.light - burnt < cap(t) / 2) onset = t.n + 1; low += Math.max(0, Math.min(burnt, Q - (t.light - burnt))); tense += t.light - burnt < Q ? 1 : 0; t.light -= burnt;
    t.n++; if (t.windy > 0 && !--t.windy) t.windy = -1; add(t, NIGHT.door); if (t.n % STRETCH === 0) add(t, cap(t) * NIGHT.rest); if (has("shoes") && s < f.par * 1.7) add(t, 6 * 60);
    if (t.n % STRETCH === 0 && t.n < F.length) { land(t); dec++; if (way.keep && (way.low === undefined ? t.n === STRETCH : t.n >= 2 * STRETCH && !did && t.light < cap(t) * 0.75)) { did = true; t.offer = [way.keep, way.keep]; choose(t, 0); } else { const d = t.offer!.indexOf("dare"); choose(t, d >= 0 ? (t.light > cap(t) * 0.75 ? d : 1 - d) as 0 | 1 : r() < 0.5 ? 0 : 1); } time += 6; }
  }
  return { n: t.n, t: time * 60, low, dec, tense, did, onset: onset || t.n + 1 };
}

// ---- how different two floors look: same picture, mirrored or shifted a little, counts as the same
const cells = (m: string[]) => m.slice(1, 13).map(r => r.slice(1, 23));
const diff = (a: string[], b: string[]) => { let d = 0, u = 0; for (let r = 0; r < 12; r++) for (let c = 0; c < 22; c++) { const x = a[r][c], y = b[r][c]; if (x !== "." || y !== ".") { u++; if (x !== y) d++; } } return u ? d / u : 0; };
export const unlike = (a: string[], b: string[]) => { const A = cells(a), B = cells(b); let m = 1; for (const Q of [B, B.map(r => [...r].reverse().join(""))]) for (const s of [-1, 0, 1]) m = Math.min(m, diff(A, Q.map(r => s > 0 ? "." + r.slice(0, 21) : s < 0 ? r.slice(1) + "." : r))); return m; };
/** Expressive range, one number each: how far you climb (0..1), how much of the room is built, how many kinds of thing are in it, how many seconds. */
const range = (f: Facts) => { const g = f.map.join(""), p = f.map.findIndex(r => r.includes("P")), e = f.map.findIndex(r => r.includes("E")); return { climb: (p - e) / 11, built: (g.split("#").length - 1 - 72) / 264, kinds: new Set(g.replace(/[.#PE]/g, "")).size, secs: f.frames / 60 }; };

if (!isMainThread) { const { jobs } = workerData as { jobs: [number, number, boolean][] }; parentPort!.postMessage(jobs.map(([s, n, solo]) => facts(s, n, solo))); }
else {
  const opt = (k: string, d: number) => +(process.argv.find(a => a.startsWith(`--${k}=`))?.split("=")[1] ?? d), S = opt("seeds", 8), N = opt("floors", 45), RUNS = opt("runs", 400), SOLO = opt("solo", 24), t0 = Date.now();
  const jobs: [number, number, boolean][] = []; for (let s = 1; s <= S; s++) for (let n = 0; n < N; n++) jobs.push([s, n, (s * N + n) % Math.floor(S * N / SOLO) === 0]);
  // floors already solved are remembered (outside the project) by picture and solution; delete the file or pass --fresh=1 after changing the physics
  const file = `${tmpdir()}/twins-night-facts.json`, key = (s: number, n: number) => { const f = floor(s, n); return f.map.join("") + f.solution + (f.bright ?? ""); };
  let known: Record<string, Facts> = {}; if (!opt("fresh", 0)) try { known = JSON.parse(readFileSync(file, "utf8")) as Record<string, Facts>; } catch { /* first time */ }
  const old: Facts[] = [], todo = jobs.filter(([s, n, solo]) => { const k = known[key(s, n)]; if (!k || (solo && !k.lazy)) return true; const f = floor(s, n); old.push({ ...k, seed: s, n, par: f.par, name: f.name, ideas: f.ideas, swarm: f.swarm }); return false; });
  const fresh = (await Promise.all([0, 1, 2].map(k => new Promise<Facts[]>((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { jobs: todo.filter((_, i) => i % 3 === k) } }); w.on("message", ok); w.on("error", no); })))).flat(), all = [...old, ...fresh];
  for (const f of fresh) known[key(f.seed, f.n)] = f; writeFileSync(file, JSON.stringify(known));
  const by = new Map<number, Facts[]>(); for (const f of all) (by.get(f.seed) ?? by.set(f.seed, []).get(f.seed)!)[f.n] = f;
  const bad = all.filter(f => f.ok), solo = all.filter(f => f.solo), leak = solo.filter(f => f.solo === "yes"), p1 = (x: number) => (100 * x).toFixed(1) + "%";
  console.log(`floors ${all.length}  solvable ${p1(1 - bad.length / all.length)}  can be left alone ${leak.length} of ${solo.length} (search gave up on ${solo.filter(f => f.solo === "gave up").length})  solved by only calling your twin over ${solo.filter(f => f.lazy === "yes").length} of ${solo.length}`);
  for (const b of [...bad, ...leak].slice(0, 5)) console.log(`  BAD seed ${b.seed} floor ${b.n} ${b.name}: ${b.ok || "solo"}\n${b.map.join("\n")}`);
  // variety
  const looks = Array.from({ length: 30 }, (_, s) => Array.from({ length: N }, (_, n) => floor(s + 1, n))), names = new Set(looks.flat().map(f => f.name)), maps = new Set(looks.flat().map(f => f.map.join())), dist: number[] = [], near: number[] = [];
  for (const F of looks) F.forEach((f, i) => { let d = 0; for (let j = i - 1; j >= 0; j--) if (F[j].name === f.name) { d = i - j; break; } if (d) dist.push(d); if (i >= 10) near.push(Math.min(...F.slice(i - 10, i).map(q => unlike(f.map, q.map)))); });
  console.log(`30 towers of ${N}: kinds of floor ${names.size}  different pictures ${maps.size}  same kind comes back after: median ${pct(dist, 0.5)}, soonest tenth ${pct(dist, 0.1)}  near-copies of one of the last 10 floors (under 15% different) ${p1(near.filter(x => x < 0.15).length / near.length)}`);
  // another climb should be another climb: how often is a floor the same kind as that floor in another tower, and what share of kinds do two climbs of 15 floors have in common?
  let same = 0, pairs = 0, common = 0, duos = 0; looks.forEach((A, i) => looks.slice(0, i).forEach(B => { duos++; const a = new Set(A.slice(0, 15).map(f => f.name)), b = new Set(B.slice(0, 15).map(f => f.name)); common += [...a].filter(x => b.has(x)).length / a.size; for (let n = 0; n < 15; n++) { pairs++; same += A[n].name === B[n].name ? 1 : 0; } }));
  console.log(`two towers, floors 1 to 15: the same kind on the same floor ${p1(same / pairs)}, kinds in common ${p1(common / duos)}`);
  // and climbs one after the other, ten floors each, the tower knowing what was solved: floors of a kind solved before, and floors made only of ideas met before
  const kind = [0, 0, 0, 0], met = [0, 0, 0, 0]; for (let i = 0; i < 60; i++) { const K: string[] = [], I = new Set<string>(); for (let c = 0; c < 4; c++) { const known = [...K]; for (let n = 0; n < 10; n++) { const f = floor(i * 4 + c + 1, n, known); if (K.some(k => k === f.kind)) kind[c]++; if (f.ideas.every(x => I.has(x))) met[c]++; K.push(f.kind); f.ideas.forEach(x => I.add(x)); } } }
  console.log(`climb 1, 2, 3, 4 of ten floors: a kind solved before ${kind.map(x => p1(x / 600)).join(" ")}, only ideas met before ${met.map(x => p1(x / 600)).join(" ")}`);
  const R = all.map(range), sd = (k: "climb" | "built" | "kinds" | "secs") => { const v = R.map(x => x[k]), m = v.reduce((a, b) => a + b) / v.length; return `${k} ${m.toFixed(2)} ±${Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length).toFixed(2)}`; };
  const bins = new Set(R.map(x => [Math.floor(x.climb * 6), Math.floor(x.built * 8), Math.min(4, x.kinds), Math.min(5, Math.floor(x.secs / 3))].join()));
  console.log(`expressive range: ${(["climb", "built", "kinds", "secs"] as const).map(sd).join("  ")}  boxes filled ${bins.size}`);
  // runs
  const seeds = [...by.values()], res = CLIMBERS.map((c, ci) => ({ c, runs: Array.from({ length: RUNS }, (_, i) => climb(c, seeds[i % seeds.length], rnd(i * 7919 + ci * 13 + 1), { fly: "sensible", from: i % seeds.length + 1 })) }));
  console.log("climber        floors p10/median/p90   minutes median   lamp under 25%   choices a minute   top reached   first under half on floor");
  for (const { c, runs } of res) { const fl = runs.map(x => x.n), T = runs.reduce((a, x) => a + x.t, 0); console.log(`${c.name.padEnd(14)} ${[0.1, 0.5, 0.9].map(q => pct(fl, q)).join(" / ").padEnd(23)} ${(pct(runs.map(x => x.t), 0.5) / 3600).toFixed(1).padEnd(16)} ${p1(runs.reduce((a, x) => a + x.low, 0) / T).padEnd(16)} ${(runs.reduce((a, x) => a + x.dec, 0) / (T / 3600)).toFixed(1).padEnd(18)} ${p1(fl.filter(n => n >= N).length / fl.length).padEnd(12)} ${pct(runs.map(x => x.onset), 0.5)}`); }
  const sep = res.slice(1).map((r, i) => { let w = 0; for (const a of r.runs) for (const b of res[i].runs) w += a.n > b.n ? 1 : a.n === b.n ? 0.5 : 0; return p1(w / RUNS / RUNS); });
  console.log(`skill: the stronger of two neighbours gets higher in ${sep.join(", ")} of pairs (50% = luck)`);
  // is a choice a choice?
  const mean = (c: Climber, w: Way) => { let a = 0; for (let i = 0; i < RUNS; i++) a += climb(c, seeds[i % seeds.length], rnd(i * 7919 + 5), { ...w, from: i % seeds.length + 1 }).n; return a / RUNS; };
  console.log("floors by what is done with fireflies        never  always  when it pays"); for (const c of CLIMBERS) console.log(`  ${c.name.padEnd(42)} ${(["never", "always", "sensible"] as const).map(fly => mean(c, { fly }).toFixed(1).padEnd(7)).join("")}`);
  console.log("floors reached by where you begin (landing)    0      5      10     15"); for (const c of CLIMBERS.slice(1)) console.log(`  ${c.name.padEnd(42)} ${[0, 5, 10, 15].map(start => mean(c, { fly: "sensible", start }).toFixed(1).padEnd(7)).join("")}`);
  const keeps = Object.keys(KEEPSAKES) as Keep[]; console.log(`floors by first keepsake       ${keeps.map(k => k.padEnd(8)).join("")}`);
  for (const c of CLIMBERS.slice(1)) { const v = keeps.map(keep => mean(c, { fly: "sensible", keep })); console.log(`  ${c.name.padEnd(28)} ${v.map(x => (x.toFixed(1) + (x === Math.max(...v) ? "*" : "")).padEnd(8)).join("")}`); }
  console.log("floors gained by taking it at a later landing with the lamp under three quarters");
  for (const c of CLIMBERS.slice(1)) { const v = keeps.map(keep => { let a = 0, q = 0; for (let i = 0; i < RUNS; i++) { const x = climb(c, seeds[i % seeds.length], rnd(i * 7919 + 5), { fly: "sensible", keep, low: true, from: i % seeds.length + 1 }); if (x.did) { a += x.n; q++; } } return q > 20 ? a / q : NaN; }); console.log(`  ${c.name.padEnd(28)} ${v.map(x => (x.toFixed(1) + (x === Math.max(...v) ? "*" : "")).padEnd(8)).join("")}`); }
  const off = all.filter(f => !f.ok).map(f => (f.par * 60 - f.frames) / f.frames); console.log(`expected time against solved time: median ${p1(pct(off, 0.5))} off, worst tenth ${p1(pct(off, 0.05))} and ${p1(pct(off, 0.95))};  fireflies on ${p1(all.filter(f => f.fly).length / all.length)} of floors, cost ${pct(all.filter(f => f.fly).map(f => f.fly), 0.5).toFixed(1)}s;  kinds in the box ${KINDS.length}`);
  const ends = new Map<number, number>(); for (const x of res.flatMap(r => r.runs)) ends.set(x.n, (ends.get(x.n) ?? 0) + 1); const top = [...ends].filter(e => e[0] < N).sort((a, b) => b[1] - a[1])[0];
  console.log(`most runs end on floor ${top?.[0] + 1} (${p1((top?.[1] ?? 0) / (4 * RUNS))})   took ${((Date.now() - t0) / 1000).toFixed(0)}s (${fresh.length} floors solved now, ${old.length} remembered)`);
}
