// A sheet of the menus and the ending.
import { Game, type Host } from "../src/game.ts"; import { ROOMS } from "../src/levels.ts"; import { fresh } from "../src/save.ts"; import { Fb } from "../src/gfx.ts"; import { VW, VH } from "../src/scene.ts"; import { png } from "./png.ts";
const host: Host = { save() {}, sfx() {}, volumes() {}, keyName: a => ({ left: "A", right: "D", jump: "space", watch: "J", go: "K", use: "L" } as Record<string, string>)[a] ?? a, rebind() {}, fullscreen() {}, copy: async () => true, cutscene(_n, d) { d(); } };
const g = new Game(fresh(), host), sheet = new Fb(3 * (VW + 4), 2 * (VH + 4), 0); let n = 0;
const snap = () => { const f = g.draw(); for (let y = 0; y < VH; y++) sheet.p.set(f.p.subarray(y * VW, (y + 1) * VW), (y + Math.floor(n / 3) * (VH + 4)) * sheet.w + (n % 3) * (VW + 4)); n++; };
ROOMS.slice(0, 15).forEach(r => { g.save.cleared[r.id] = 900; }); g.save.at = "3-4";
g.screen = "rooms"; g.sel = 14; snap(); g.enter(ROOMS[6]); for (let i = 0; i < 60; i++) g.tick(0); snap(); g.screen = "controls"; g.from = "pause"; snap();
g.startNight(); for (let i = 0; i < 2600; i++) g.tick(0); snap(); g.night = null; g.enter(ROOMS.at(-1)!); for (let i = 0; i < 275; i++) g.tick(0); snap(); g.screen = "end"; g.endT = 230; snap();
png(sheet, "shots/screens.png", 2);
