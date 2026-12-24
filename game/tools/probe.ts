// node tools/probe.ts <room> "<steps>": play steps one at a time and say where everyone is.
import { ROOMS } from "../src/levels.ts";
import { Player } from "../test/solver.ts";
const r = ROOMS.find(r => r.id === process.argv[2])!, p = new Player(r);
for (const s of (process.argv[3] ?? r.solution).split(" ")) {
  const t = performance.now();
  try { p.play(s); console.log(s.padEnd(7), p.where(), p.w.done ? "OUT" : "", p.w.got ? "memory" : "", `${(performance.now() - t).toFixed(0)}ms`); }
  catch (e) { console.log(s, "FAILED:", (e as Error).message, `${(performance.now() - t).toFixed(0)}ms`); break; }
}
