// node tools/shots.ts [room ids...]: a contact sheet of rooms, half-way through their solutions.
import { ROOMS } from "../src/levels.ts";
import { Scene, VW, VH } from "../src/scene.ts";
import { World } from "../src/sim.ts";
import { Player } from "../test/solver.ts";
import { Fb } from "../src/gfx.ts";
import { png } from "./png.ts";
const ids = process.argv.slice(2).filter(a => !a.startsWith("-")), at = +(process.argv.find(a => a.startsWith("--at="))?.slice(5) ?? 0.6);
const rooms = ROOMS.filter(r => !ids.length || ids.some(i => r.id.startsWith(i)));
const cols = Math.min(rooms.length, 3), sheet = new Fb(cols * (VW + 4), Math.ceil(rooms.length / cols) * (VH + 4), 0);
rooms.forEach((r, n) => {
  const log = new Player(r).play(r.solution).log, w = new World(r), s = new Scene(); s.enter(w);
  for (const k of log.slice(0, Math.floor(log.length * at))) { w.step(k); s.tick(); }
  const f = s.draw(), ox = (n % cols) * (VW + 4), oy = Math.floor(n / cols) * (VH + 4);
  for (let y = 0; y < VH; y++) sheet.p.set(f.p.subarray(y * VW, (y + 1) * VW), (y + oy) * sheet.w + ox);
});
png(sheet, `shots/${ids.join("_") || "all"}.png`, rooms.length > 9 ? 1 : 2);
