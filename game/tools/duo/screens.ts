// Pictures of the game itself, through the real Game: node tools/duo/screens.ts <out dir>
import { Game, OK, UP, PAUSE, SHOW, unpack } from "../../src/both/game.ts"; import { fresh } from "../../src/both/save.ts"; import { ALL } from "../../src/both/book.ts"; import { WAYS } from "../../src/both/ways.ts"; import { DOWN, RIGHT } from "../../src/sim.ts"; import { Fb } from "../../src/gfx.ts"; import { png } from "../png.ts";
const dir = process.argv[2], pics: Fb[] = [], H = { save() {}, sfx() {}, volumes() {}, fullscreen() {} };
const snap = (g: Game) => { const f = new Fb(384, 216); f.copy(g.draw()); pics.push(f); }, run = (g: Game, n: number, k = 0) => { for (let i = 0; i < n; i++) { g.tick(k); g.draw(); } };
let g = new Game(fresh(), H); run(g, 20); snap(g); run(g, 40, RIGHT); snap(g);
const w = WAYS[ALL[0].id]; if (w) { g = new Game(fresh(), H); for (const k of unpack(w.way)) g.tick(k); run(g, 14); snap(g); run(g, 45); snap(g); }
const s = fresh(); ALL.slice(0, 30).forEach((l, i) => s.done[l.id] = { t: i % 3 ? 100 : 9999, star: i % 2 === 0, falls: 2 }); s.at = ALL[31].id; s.hat = [4, 11];
g = new Game(s, H); run(g, 5); snap(g); g.sel = 2; run(g, 1, OK); run(g, 3); snap(g); g.screen = "title"; g.sel = 4; run(g, 1, OK); run(g, 3); snap(g); g.screen = "play"; run(g, 3); run(g, 1, PAUSE); run(g, 2); snap(g);
g.screen = "play"; run(g, 1, SHOW); run(g, 60); snap(g); void UP; void DOWN;
g = new Game(s, H); run(g, 3); g.startFive(); run(g, 60); snap(g); (g as any).run.t = 3140; (g as any).endFive(); run(g, 40); snap(g); const o = new Fb(384 * 3 + 8, 220 * Math.ceil(pics.length / 3)); pics.forEach((p, i) => o.blit(p, (i % 3) * 388, Math.floor(i / 3) * 220)); png(o, dir + "/screens.png", 1);
