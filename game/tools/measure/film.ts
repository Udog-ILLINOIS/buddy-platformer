// node tools/measure/film.ts [film...]: looks at every frame of the films for the mistakes that give amateur
// animation away. Prints what it finds and a score: faults per 1000 frames. 0 is the only pass.
import { Film, poseAt, falls, type Shot } from "../../src/cine/film.ts";
import { FILMS } from "../../src/cine/films.ts";
import { v, at, mul, move, turn, type V } from "../../src/cine/r3.ts";
import { HIP } from "../../src/cine/actor.ts";
const names = process.argv.slice(2).filter(a => !a.startsWith("-")) as (keyof typeof FILMS)[], lum = (c: number) => ((c >> 16) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;
let total = 0;
for (const name of names.length ? names : Object.keys(FILMS) as (keyof typeof FILMS)[]) {
  const film = new Film(FILMS[name]), faults: { shot: string; t: number; kind: string; what: string }[] = [], bad = (s: Shot, t: number, kind: string, what: string) => { const last = faults.filter(f => f.kind === kind && f.shot === s.name).pop(); if (!last || t - last.t > 0.3 || last.what.split(" ")[0] !== what.split(" ")[0]) faults.push({ shot: s.name, t, kind, what }); else last.t = t; };
  let frames = 0, prev: Int32Array | null = null, prev2: Int32Array | null = null, flick = 0, flickMax = 0, flickAt = "", hist: Record<string, V[]> = {}, lastShot = -1, frozen = 0, flash: number[] = [], prevLum = 0, dirn = 0, shake = 0; const side: string[] = [];
  const T0 = performance.now(); let drawMs = 0, worst = 0;
  while (!film.done) {
    const s = film.shot, t = film.t / 60;
    if (film.i !== lastShot) { prev = prev2 = null; hist = {}; frozen = 0; flash = []; dirn = 0;
      if (s.dur < 1.6 || s.dur > 10) bad(s, 0, "length", `${s.dur}s: outside 1.6 to 10`);
      const cast = s.cast ?? [], a = cast.findIndex(c => c.who === 0 && !c.grown), b = cast.findIndex(c => c.who === 1 && !c.grown); if (a >= 0 && b >= 0 && !s.flat) { const x = (film.r.project(film.actors[a].head.o)[0] < film.r.project(film.actors[b].head.o)[0]) !== !!s.reverse ? "blue left" : "blue right"; side.push(`${s.name}: ${x}`); }
      for (const q of s.say ?? []) { const cps = q.s.length / q.d; if (cps > 12) bad(s, q.t, "text", `"${q.s}" ${cps.toFixed(0)} letters a second (12 at most)`); if (q.d < 1.5) bad(s, q.t, "text", `"${q.s}" up for only ${q.d}s`); if (q.t + q.d > s.dur - 0.06) bad(s, q.t, "text", `"${q.s}" runs into the cut`); }
      cast.forEach((c, i) => { for (const [k, w] of (c.walks ?? []).entries()) { if (w.t1 < s.dur && w.t1 > 0 && k === 0 && c.keys.length < 1) bad(s, w.t1, "stop", "walk just ends"); } void i; });
      lastShot = film.i; }
    if (film.t % 2 === 0) {
      const a = performance.now(), fb = film.draw(), ms = performance.now() - a; drawMs += ms; worst = Math.max(worst, ms); frames++;
      const p = fb.p.slice(); let same = 0, l = 0, back = 0; for (let i = 0; i < p.length; i += 1) { l += lum(p[i]); if (prev && p[i] === prev[i]) same++; if (prev && prev2 && p[i] === prev2[i] && p[i] !== prev[i] && Math.abs(lum(p[i]) - lum(prev[i])) > 0.12) back++; }
      l /= p.length; if (prev) { frozen = same === p.length ? frozen + 1 : 0; if (frozen > 15) bad(s, t, "dead", "nothing on screen moves for half a second"); const d = l - prevLum; if (Math.abs(d) > 0.08 && Math.sign(d) !== dirn) { dirn = Math.sign(d); flash.push(t); if (flash.filter(x => t - x < 1).length > 4) bad(s, t, "flash", "more than 2 flashes a second"); } }
      flick += back; if (back > flickMax) { flickMax = back; flickAt = `${s.name} ${t.toFixed(1)}s`; }
      prevLum = l; prev2 = prev; prev = p;
    }
    if (film.t % 4 === 0 && !s.flat) (s.cast ?? []).forEach((c, i) => {
      const A = film.actors[i], P = A.pose, root = mul(move(P.p), turn(P.yaw)), scr = (q: V) => film.r.project(q), key = (k: string, q: V) => { const h = hist[`${i}${k}`] ??= []; h.push(scr(q)); return h; };
      // feet that stand must stand still
      ([[P.fL, 1], [P.fR, -1]] as [V, number][]).forEach(([f, sd]) => { const w = at(root, [f[0] * sd, f[1], f[2]]), h = key(`foot${sd}`, w), g = hist[`${i}lift${sd}`] ??= []; g.push([f[1] + P.p[1], 0, 0]); const n = h.length; if (n > 1 && g[n - 1][0] < 0.004 && g[n - 2][0] < 0.004 && f[1] < 0.02) { const d = Math.hypot(h[n - 1][0] - h[n - 2][0], h[n - 1][1] - h[n - 2][1]); if (d > 1.01) bad(s, t, "slide", `${c.who ? "orange" : "blue"} foot slides ${d.toFixed(1)}px`); }
        const reach = v.len(v.sub(v.add(w, [0, 0.07, 0]), at(A.chest, [0.09 * sd, 0.02, 0]))); if (reach > 0.36 * A.lk) bad(s, t, "reach", `${c.who ? "orange" : "blue"} leg stretched ${(reach / 0.35 / A.lk * 100).toFixed(0)}%`); if (!c.hang && w[1] < -0.02 && P.p[1] >= 0) bad(s, t, "sink", "foot under the floor"); });
      // nothing may jump: a step much bigger than the ones around it
      for (const [k, q] of [["head", A.head.o], ["left hand", A.hands[0]], ["right hand", A.hands[1]], ["tip", A.tip[3]]] as [string, V][]) { const h = key(k, q), n = h.length; if (n > 3) { const d = (j: number) => Math.hypot(h[j][0] - h[j - 1][0], h[j][1] - h[j - 1][1]), mid = d(n - 2), near = Math.max(d(n - 1), d(n - 3)), scale = film.r.cam.f / h[n - 2][2]; if (mid > near * 3 + 0.05 * scale + 1.5) bad(s, t, "jump", `${c.who ? "orange" : "blue"} ${k} jumps ${mid.toFixed(0)}px`); } }
      // a raised hand is there to be seen: not behind a head, not outside the picture
      for (const [j, p] of [P.L, P.R].entries()) { const [x, y, z] = scr(A.hands[j]), X = Math.round(x), Y = Math.round(y), k = `${i}hid${j}`, h = hist[k] ??= [[0, 0, 0]]; const out = X < 2 || X > 381 || Y < 20 || Y > 196, hd = scr(A.head.o), near = Math.hypot(x - hd[0], y - hd[1]) < 0.33 * film.r.cam.f / hd[2], hid = p[1] > 0.12 && (out || near || film.r.z[Y * film.r.w + X] < z - 0.13), up = p[1] > 0.12; if (up) { h[0][1]++; if (hid) h[0][0]++; } else { if (h[0][1] > 5 && h[0][0] / h[0][1] > 0.3) bad(s, t, "hidden", `${c.who ? "orange" : "blue"} ${j ? "right" : "left"} raised hand doesn't read ${(h[0][0] / h[0][1] * 100).toFixed(0)}% of the time`); h[0] = [0, 0, 0]; } }
      // hands inside a head or a body, heads through each other
      for (const [j, h] of A.hands.entries()) { if (v.len(v.sub(h, A.head.o)) < 0.27) bad(s, t, "clip", `${c.who ? "orange" : "blue"} ${j ? "right" : "left"} hand inside the head`); const cp = v.sub(h, A.chest.o), y = v.dot(cp, A.chest.y), r = Math.hypot(v.dot(cp, A.chest.x), v.dot(cp, A.chest.z)); if (y > -0.05 && y < 0.3 && r < 0.13) bad(s, t, "clip", `${c.who ? "orange" : "blue"} hand inside the coat`); }
      for (const [j, B] of film.actors.entries()) if (j > i && v.len(v.sub(A.head.o, B.head.o)) < 0.6) bad(s, t, "clip", "heads touch");
      void HIP;
    });
    film.tick();
  }
  FILMS[name].forEach(s => (s.cast ?? []).forEach(c => { if (s.flat || s.dur < 3) return; let shut = 0, last = 0, gap = 0; for (let t = 0; t < s.dur; t += 1 / 30) { if (poseAt(c, t).open < 0.3) { shut++; last = t; } gap = Math.max(gap, t - last); } const faces = Math.cos(poseAt(c, s.dur / 2).yaw) > -0.5; if (faces && gap > 6) bad(s, last, "stare", `${c.who ? "orange" : "blue"} doesn't blink for ${gap.toFixed(1)}s`); void falls; void shut; }));
  const sides = new Set(side.map(x => x.split(": ")[1])); if (sides.size > 1) faults.push({ shot: "-", t: 0, kind: "line", what: `the twins swap sides: ${side.join(", ")}` });
  const per = faults.length / frames * 1000; total += faults.length;
  console.log(`\n${name}: ${(film.length / 60).toFixed(1)}s, ${FILMS[name].length} shots (average ${(film.length / 60 / FILMS[name].length).toFixed(1)}s), ${frames} pictures, ${(drawMs / frames).toFixed(1)}ms each, worst ${worst.toFixed(0)}ms`);
  console.log(`faults: ${faults.length} = ${per.toFixed(1)} per 1000 pictures   flicker: ${(flick / frames).toFixed(0)} pixels a picture, most ${flickMax} at ${flickAt}`); void shake; void T0;
  for (const f of faults) console.log(`  ${f.shot.padEnd(9)} ${f.t.toFixed(1).padStart(5)}s  ${f.kind.padEnd(7)} ${f.what}`);
}
process.exitCode = total ? 1 : 0;
