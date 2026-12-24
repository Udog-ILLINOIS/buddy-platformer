// Can you play yourself into a corner? Purposeful messing about (walk to random places you can reach, call, show, go),
// then: can the written solution still be played, without a reset? Prints what led to each failure.
// A failure isn't always a dead end: the solver can lose its way. Play it by hand before you change a room.
//   node tools/measure/rooms-deadends.ts [room name | all] [tries per room]
import { ROOMS } from "../../src/levels.ts";
import { Player } from "../../test/solver.ts";

const [only = "all", tries = "20"] = process.argv.slice(2);
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
for (const r of ROOMS.filter(r => !r.roof && (only === "all" || r.name === only))) {
  const spots: string[] = [], bad: string[] = [], start = Date.now(); let ok = 0, n = 0;
  r.map.forEach((row, y) => [...row].forEach((c, x) => { const under = r.map[y + 1]?.[x]; if (!"#^wxyoucj=".includes(c) && under && "#-=ocuj".includes(under)) spots.push(`${x},${y}`); }));
  for (let i = 0; i < +tries && Date.now() - start < 25000; i++) {
    const p = new Player(r), did: string[] = [];
    for (let k = 0; k < 7 && !p.w.done; k++) {
      const q = rnd(), act = q < 0.55 ? spots[Math.floor(rnd() * spots.length)] : q < 0.8 ? "w" : q < 0.95 ? "g" : "t60", keep = p.w.clone();
      try { p.play(act); did.push(act); } catch { p.w = keep; }
    }
    if (p.w.done) continue;
    if (p.w.mode === "watch") { p.play("w"); did.push("w"); }
    n++; const snap = p.w.clone();
    const good = ["", "t200 ", "g t200 "].some(first => { p.w = snap.clone(); try { for (const t of (first + r.solution).split(" ")) p.play(t); return p.w.done; } catch { return false; } });
    if (good) ok++; else bad.push(`${did.join(" ")} -> you ${Math.round(snap.man.x / 16)},${Math.round(snap.man.y / 16)} twin ${Math.round(snap.bud.x / 16)},${Math.round(snap.bud.y / 16)}`);
  }
  console.log(`${r.id} ${r.name}: ${ok}/${n}${bad.slice(0, 3).map(b => `\n     ${b}`).join("")}`);
}
