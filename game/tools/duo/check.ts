// node tools/duo/check.ts <levels file> [ids,comma] [--pic dir]   One line per room: can it be done, how long, how exact, does a careless walk already do it.
import { resolve } from "node:path"; import { spawn } from "node:child_process"; import type { Level } from "../../src/sim.ts"; import { JUMP } from "../../src/sim.ts"; import { solve, naive, forgiving } from "./solve.ts"; import { slot } from "./slot.ts"; import { strip } from "./pic.ts";
const [file, ids = "", ...rest] = process.argv.slice(2), dir = rest[rest.indexOf("--pic") + 1], one = process.env.ONE;
const all: Level[] = (await import(resolve(file))).ROOMS, want = all.filter(l => !ids || ids === "all" || ids.split(",").includes(l.id));
if (!one) { const q = [...want]; let bad = 0; const next = (): Promise<void> => { const l = q.shift(); if (!l) return Promise.resolve(); return new Promise<void>(ok => { const c = spawn(process.execPath, [import.meta.filename, file, l.id, ...rest], { env: { ...process.env, ONE: "1" }, stdio: "inherit" }); const t = setTimeout(() => { c.kill(); console.log(l.id, "stopped after 180 s"); }, 180000); c.on("exit", () => { clearTimeout(t); ok(); }); }).then(next); }; await Promise.all([next(), next()]); process.exit(bad); }
await slot();
for (const l of want) {
  const w = Math.max(...l.map.map(r => r.length)); if (l.map.some(r => r.length !== w) || l.map.length !== 14 || w < 24) { console.log(l.id, "MAP: must be 14 rows of equal length (24 or more); rows are", l.map.map(r => r.length).join()); continue; }
  const s = solve(l, { max: 300000 }), st = l.map.some(r => r.includes("*")) ? solve(l, { max: 300000, star: true }) : null;
  const jumps = s.keys.filter((k, i) => k & JUMP && !(s.keys[i - 1] & JUMP)).length;
  console.log(l.id.padEnd(16), s.ok ? `ok ${(s.keys.length / 60).toFixed(1)}s jumps ${jumps} looked-at ${s.seen}` : s.steps ? "NOT FOUND (too big a search, or no way)" : "IMPOSSIBLE", s.ok ? "forgiving " + forgiving(l, s.keys).toFixed(2) : "", `careless-blue ${naive(l, 0) ? "WORKS" : "fails"} careless-orange ${naive(l, 1) ? "WORKS" : "fails"}`, st ? (st.ok ? `star ok ${(st.keys.length / 60).toFixed(1)}s` : "STAR NOT FOUND") : "no star");
  if (dir && rest.includes("--pic")) strip(l, s.keys.length ? s.keys : Array(60).fill(0), `${dir}/${l.id}.png`);
}
