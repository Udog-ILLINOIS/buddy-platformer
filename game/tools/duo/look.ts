// Pictures of the best made rooms: node tools/duo/look.ts out.png a.json b.json ...
import { readFileSync } from "node:fs"; import { World, type Level } from "../../src/sim.ts"; import { Scene } from "../../src/scene.ts"; import { Fb } from "../../src/gfx.ts"; import { png } from "../png.ts";
const [out, ...fs] = process.argv.slice(2), k = fs.flatMap(f => JSON.parse(readFileSync(f, "utf8"))).sort((a, b) => b.score - a.score).slice(0, 12), o = new Fb(388 * 4, 220 * 3);
k.forEach((r, i) => { const l: Level = { id: "x", name: "", zone: i % 6, duo: "same", map: r.map }, sc = new Scene(), w = new World(l); sc.enter(w); sc.tick(); o.blit(sc.draw(), (i % 4) * 388, Math.floor(i / 4) * 220); console.log(i, r.kinds.join(), (r.t / 60).toFixed(1) + "s", r.kind, r.seen, r.jumps); }); png(o, out, 1);
