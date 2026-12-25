const only = process.argv[2];
import { ROOMS } from "./proto.ts"; import { solve, naive, forgiving } from "./solve.ts";
for (const r of ROOMS) if (!only || r.id === only) for (const duo of ["same", "turned", "echo"] as const) { const l = { ...r, duo }, t = Date.now(), s = solve(l, { max: 250000 }); console.log(r.id.padEnd(10), duo.padEnd(7), s.ok ? `ok ${(s.keys.length / 60).toFixed(1)}s` : s.steps ? "gave up" : "no way", "seen", s.seen, "naive", naive(l, 0), naive(l, 1), s.ok ? "forgiving " + forgiving(l, s.keys).toFixed(2) : "", Date.now() - t + "ms"); }
