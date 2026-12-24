// node tools/measure/rooms.ts [ids...] [--save name]: what a machine can say about every room of the tower.
// Not "is it fun": only whether it can be done by someone clumsy, how much of it is waiting, how much is new,
// how much there is to read, and whether you can get stuck. Under a minute, three processes.
//
//   secs   length of the written solution            wait   share of it spent standing still for a twin or a lift
//   think  decisions in it: lessons, calls, goes, places that matter
//   1st    how often it works the first time for somebody who is up to half a tile off everywhere, never looks at
//          the dotted line and is late or early with every key (24 tries)
//   pace   action rooms: slowest hands that still get through, in frames per key change (higher is easier)
//   new    pieces and pairs of pieces no earlier room had         like   the most similar earlier room, 0 to 1
//   read   words shown without asking     both   words of story on screen at the same time as an instruction
//   lock   after ten seconds of nonsense, how often the solution can still be played without a reset (6 tries)
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { ROOMS, type Room } from "../../src/levels.ts";
import { World, T, LEFT, RIGHT, JUMP, WATCH, GO, DOWN } from "../../src/sim.ts";
import { COACH } from "../../src/hints.ts";
import { TALK } from "../../src/story.ts";
import { Player, search } from "../../test/solver.ts";

const rng = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** Plays the written solution the way a hurried person would. */
class Clumsy extends Player {
  r: () => number; off: number;
  constructor(level: Room, seed: number, off: number) { super(level); this.r = rng(seed); this.off = off; }
  jig(n: number) { return Math.round((this.r() * 2 - 1) * n); }
  override to(c: number, r: number) {
    const goal = c * T + 8, ty = r * T + T;
    for (const d of [this.jig(this.off), this.jig(this.off), 0]) {   // a spot you can't stand on: try nearer
      const tx = goal + d, p = search(this.w, w => w.man.ground && Math.abs(w.man.x + 5 - tx) <= 2 && Math.abs(w.man.y + 14 - ty) < 2 && Math.abs(w.man.vx) < 0.1, tx, ty, 20000);
      if (p) { for (const a of p) this.press(a); this.idle(3 + Math.floor(this.r() * 20)); return; }
    }
    throw new Error(`can't get to ${c},${r}`);
  }
  /** First what anybody tries: just hold towards the door. Only then look for a way (the search gives up early on long flights). */
  override exit() {
    let ex = 0; this.w.level.map.forEach(row => { const c = row.indexOf("E"); if (c >= 0) ex = c * T; });
    const k = ex > this.w.man.x ? RIGHT : LEFT, w = this.w.clone(); let n = 0; while (n < 700 && !w.done && !w.dead) { w.step(k); n++; }
    if (w.done) { for (let i = 0; i < n; i++) this.press(k); return; }
    super.exit(30000);
  }
  override run(k: number, n: number) { super.run(k, Math.max(4, n + this.jig(Math.min(8, n * 0.25)))); }
  override tap(k: number) { this.idle(Math.floor(this.r() * 12)); super.tap(k); }
}

/** Hands that can only change what they press every `h` frames. */
class Slow extends Player {
  h: number;
  constructor(level: Room, h: number) { super(level); this.h = h; }
  override to(c: number, r: number) {
    const tx = c * T + 8, ty = r * T + T, p = search(this.w, w => w.man.ground && Math.abs(w.man.x + 5 - tx) <= 6 && Math.abs(w.man.y + 14 - ty) < 2, tx, ty, 60000, 4, this.h);
    if (!p) throw new Error("too fast"); for (const a of p) this.press(a);
  }
  override exit() {
    let e = [0, 0]; this.w.level.map.forEach((row, y) => { const c = row.indexOf("E"); if (c >= 0) e = [c, y]; });
    const p = search(this.w, w => w.done, e[0] * T + 8, e[1] * T + T, 60000, 4, this.h); if (!p) throw new Error("too fast"); for (const a of p) this.press(a);
  }
}

export interface Row { id: string; name: string; secs: number; wait: number; think: number; first: number; pace: number; fresh: number; like: number; likeId: string; read: number; both: number; why: Record<string, number>; lock: number; hard: number; score: number }

/** What a room is made of: its pieces and what the solution does with them. */
function pieces(r: Room): Set<string> {
  const s = new Set<string>(), m = r.map.join(""), sol = r.solution;
  const add = (re: RegExp, n: string) => { if (re.test(m)) s.add(n); };
  add(/[ABD]/, "door"); add(/[123]/, "bridge"); add(/[o=]/, "amber"); add(/u/, "blue"); add(/[cj]/, "breaks"); add(/[ij]/, "hidden"); add(/S/, "spring"); add(/m/, "mirror"); add(/w/, "wind"); add(/[xy]/, "held wind"); add(/\^/, "spikes");
  if (new Set(m.match(/[abd]/g)).size > 1) s.add("two buttons");
  if (r.plats?.length) s.add("platform"); if (r.follow) s.add("no teaching"); if (r.lead) s.add("they lead"); if (r.roof) s.add("roof");
  if (r.needsBuddy !== false) {
    const goes = (sol.match(/(^| )g/g) ?? []).length, t = sol.split(" ");
    if (/w t\d+ w/.test(sol)) s.add("call"); if (goes) s.add("copy"); if (goes > 1) s.add("copy again");
    if (/J\d+ t30 g|ride/.test(sol)) s.add("ride"); if (/ w x$/.test(sol)) s.add("called, not copied"); if (/w J\d+ t\d+ w/.test(sol)) s.add("jump under"); if (/w R(9|1)\d+ /.test(sol)) s.add("push on nothing"); if (/w [^w]*t\d\d+ \d+,[^w]* w/.test(sol)) s.add("a pause in the lesson");
    const last = t.lastIndexOf("w"); if (goes && t.slice(last).some(x => /,/.test(x))) s.add("you work too");
  }
  return s;
}
const pairs = (s: Set<string>) => { const a = [...s].sort(), o: string[] = []; a.forEach((x, i) => a.slice(i + 1).forEach(y => o.push(x + "+" + y))); return o; };

function words(r: Room) {
  const n = (s: string | null | undefined) => s ? s.split(/\s+/).length : 0;
  const w = new World(r); for (let i = 0; i < 30; i++) w.step(0);
  const c = COACH[r.name] ? n(COACH[r.name](w)) : 0, t = (TALK[r.name] ?? []).reduce((a, l) => a + n(l[1]), 0);
  return { read: c + t + (r.signs?.length ?? 0), both: c && t ? t : 0 };
}

function measure(r: Room): Row {
  const p = new Player(r).play(r.solution), log = p.log.slice(20), n = log.length;
  let idle = 0; for (let i = 0; i < n;) { let j = i; while (j < n && !(log[j] & (LEFT | RIGHT | JUMP | DOWN))) j++; if (j - i > 20) idle += j - i; i = Math.max(j, i + 1); }
  const steps = r.solution.split(" "), action = r.needsBuddy === false;
  const think = action ? 0 : steps.filter(s => /^(w|g|p\d|ride\d+|\d+,\d+)$/.test(s)).length - (r.solution.match(/w t\d+ w/g) ?? []).length;
  let first = 1, pace = 0, lock = 1; const why: Record<string, number> = {};
  if (r.roof) return { id: r.id, name: r.name, secs: n / 60, wait: 0, think: 0, first: 1, pace: 0, fresh: 0, like: 0, likeId: "", ...words(r), why, lock: 1, hard: 0, score: 0 };
  if (!action) {
    const tries = 24; let ok = 0;
    for (let i = 0; i < tries; i++) { try { if (new Clumsy(r, i * 97 + 5, 8).play(r.solution).w.done) ok++; } catch (e) { const m = process.env.WHERE ? String(e) : String(e).replace(/^Error: (\S+: )?|\(.*$/g, "").trim(); why[m] = (why[m] ?? 0) + 1; } }
    first = ok / tries;
    ok = 0;
    for (let i = 0; i < 6; i++) {   // nonsense first, then the solution from there
      const q = new Player(r), rr = rng(i * 31 + 7); for (let f = 0; f < 600 && !q.w.done;) { const k = [LEFT, RIGHT, LEFT | JUMP, RIGHT | JUMP, 0, WATCH, GO, DOWN][Math.floor(rr() * 8)], h = k & (WATCH | GO) ? 1 : 5 + Math.floor(rr() * 40); q.run(k, h); q.press(0); f += h + 1; }
      try { if (!q.w.done) { if (q.w.mode === "watch") q.tap(WATCH); q.play(". " + r.solution); } if (q.w.done) ok++; } catch { /* stuck */ }
    }
    lock = ok / 6;
  } else {
    for (const h of [4, 6, 9, 12, 16]) { try { if (new Slow(r, h).play(r.solution).w.done) pace = h; } catch { if (h > 6) break; } }
    first = Math.min(1, pace / 12);
  }
  // what is new, compared with everything before
  const me = pieces(r), mp = pairs(me), before = ROOMS.slice(0, ROOMS.findIndex(q => q.id === r.id)), old = new Set(before.flatMap(b => [...pieces(b)])), oldP = new Set(before.flatMap(b => pairs(pieces(b))));
  const fresh = [...me].filter(x => !old.has(x)).length + 0.34 * mp.filter(x => !oldP.has(x)).length;
  let like = 0, likeId = ""; for (const b of before) { const o = pieces(b), i = [...me].filter(x => o.has(x)).length, j = i / (me.size + o.size - i || 1); if (j >= like) { like = j; likeId = b.id; } }
  const w = words(r), wait = idle / n, secs = n / 60;
  const hard = think * 0.6 + [...me].length * 0.5 + (1 - first) * 4 + [...me].filter(x => !old.has(x)).length * 0.8 + (action ? 2 + (16 - pace) / 4 : 0);
  // 100 = nothing a machine can object to
  const score = 34 * Math.min(1, first / 0.85) + 18 * Math.min(1, (1 - wait) / 0.75) + 22 * Math.min(1, fresh / 2) + 10 * (1 - Math.min(1, Math.max(0, w.read - 14) / 20)) + 6 * (w.both ? 0 : 1) + 10 * lock;
  return { id: r.id, name: r.name, secs, wait, think, first, pace, fresh, like, likeId, ...w, why, lock, hard, score };
}

const args = process.argv.slice(2);
if (args[0] === "--part") { const ids = args.slice(1); for (const r of ROOMS.filter(r => ids.includes(r.id))) { const t = Date.now(); let row: Row | { id: string; error: string }; try { row = measure(r); } catch (e) { row = { id: r.id, error: String(e) }; } console.log(JSON.stringify({ ...row, ms: Date.now() - t })); } }
else {
  const si = args.indexOf("--save"), save = si >= 0 ? args.splice(si, 2)[1] : "", t0 = Date.now();
  const ids = ROOMS.map(r => r.id).filter(id => !args.length || args.includes(id)), rows: (Row & { ms: number; error?: string })[] = [], queue = ids.slice();
  await Promise.all([0, 1, 2].map(async () => {   // each process takes the next room when it is free
    while (queue.length) { const id = queue.shift()!; await new Promise<void>(ok => { const c = spawn(process.execPath, [import.meta.filename, "--part", id]); let s = ""; c.stdout.on("data", d => s += d); c.stderr.pipe(process.stderr); c.on("close", () => { for (const l of s.trim().split("\n")) if (l) rows.push(JSON.parse(l)); ok(); }); }); }
  }));
  rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  const pc = (x: number) => `${Math.round(x * 100)}%`, out = ["| room | score | hard | secs | wait | think | 1st | pace | new | like | read | both | lock |", "|---|---|---|---|---|---|---|---|---|---|---|---|---|"];
  for (const r of rows) out.push(r.error ? `| ${r.id} | ${r.error} |` : `| ${r.id} ${r.name} | ${r.score.toFixed(0)} | ${r.hard.toFixed(1)} | ${r.secs.toFixed(0)} | ${pc(r.wait)} | ${r.think || "-"} | ${pc(r.first)} | ${r.pace || "-"} | ${r.fresh.toFixed(1)} | ${r.like.toFixed(2)} ${r.likeId} | ${r.read} | ${r.both || "-"} | ${pc(r.lock)} |`);
  const good = rows.filter(r => !r.error && !ROOMS.find(q => q.id === r.id)!.roof), avg = (f: (r: Row) => number) => good.reduce((a, r) => a + f(r), 0) / good.length;
  out.push("", `mean score ${avg(r => r.score).toFixed(1)}, lowest ${Math.min(...good.map(r => r.score)).toFixed(0)}, works first time ${pc(avg(r => r.first))}, waiting ${pc(avg(r => r.wait))}`, "", "how hard, room by room:", "```", ...good.map(r => `${r.id.padEnd(4)} ${"#".repeat(Math.round(r.hard))} ${r.hard.toFixed(1)}`), "```");
  console.log(out.join("\n")); console.log(`(${((Date.now() - t0) / 1000).toFixed(0)}s; slowest ${[...rows].sort((a, b) => b.ms - a.ms).slice(0, 4).map(r => `${r.id} ${(r.ms / 1000).toFixed(0)}s`).join(", ")})`);
  if (args.length || rows.length < 8) for (const r of rows) console.log(r.id, "misses:", r.error ?? JSON.stringify(r.why));
  if (save) { writeFileSync(`measure/rooms-${save}.md`, `# Rooms, machine table: ${save}\n\nColumns are explained at the top of tools/measure/rooms.ts.\n\n${out.join("\n")}\n`); writeFileSync(`measure/rooms-${save}.json`, JSON.stringify(rows)); }
}
