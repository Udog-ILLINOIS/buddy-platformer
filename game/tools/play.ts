// Play from the picture alone, one move at a time: how a blind playtester (a person or an agent) is measured.
//   node tools/play.ts <session.json> new <room id | night:<seed> | title>
//   node tools/play.ts <session.json> "R40 RJ12 .10 W G"
// Hold keys for frames (60 = 1 second): L R J D, "." = nothing, together: RJ20.
// Taps: W show/stop  G go  H hint  X reset  V wave  O choose  E pause.  U30 = hold rewind.
// Writes <session>.png: the game as it looks now, below a strip of six pictures from the last move.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Game, UP, OK, RESTART, PAUSE, HINT, UNDO, type Host } from "../src/game.ts";
import { ROOMS } from "../src/levels.ts";
import { floor, NIGHT } from "../src/endless.ts";
import { fresh } from "../src/save.ts";
import { Fb } from "../src/gfx.ts";
import { LEFT, RIGHT, JUMP, DOWN, USE, WATCH, GO } from "../src/sim.ts";
import { png } from "./png.ts";

process.on("uncaughtException", e => { console.log("error:", e.message); process.exit(1); });   // a player must not see the source in an error
const [file, ...rest] = process.argv.slice(2), arg = rest.join(" ");
interface Session { start: string; log: [number, number][]; calls: number; since: number; cleared: string[] }
const KEYS: Record<string, string> = { left: "L", right: "R", down: "D", jump: "J", watch: "W", go: "G", use: "V", restart: "X", hint: "H", undo: "U", pause: "E" };
const host: Host = { save() {}, sfx() {}, volumes() {}, keyName: a => KEYS[a] ?? "?", rebind() {}, fullscreen() {}, copy: async () => false, cutscene: (_n, done) => done() };
const HOLD: Record<string, number> = { L: LEFT, R: RIGHT, J: JUMP, D: DOWN, ".": 0, U: UNDO, Y: UP };
const TAP: Record<string, number> = { W: WATCH, G: GO, H: HINT, X: RESTART, V: USE, O: OK, E: PAUSE };
function parse(s: string): [number, number][] {
  return s.trim().split(/\s+/).flatMap((w): [number, number][] => {
    if (TAP[w] !== undefined) return [[0, 1], [TAP[w], 2], [0, 1]];
    const m = (/\d$/.test(w) ? w : w + "6").match(/^([LRJDUY.]+)(\d+)$/); if (!m) throw new Error(`don't know "${w}"`);
    return [[[...m[1]].reduce((a, c) => a | HOLD[c], 0), Math.min(900, +m[2])]];
  });
}
function start(s: string): Game {
  const save = fresh(), g = new Game(save, host);
  if (s.startsWith("night:")) { g.night = { seed: +s.slice(6), n: 0, light: NIGHT.full, cells: 0 }; g.enter(floor(+s.slice(6), 0)); }
  else if (s !== "title") { const r = ROOMS.find(r => r.id === s); if (!r) throw new Error(`no room ${s}`); for (const q of ROOMS) { if (q === r) break; save.cleared[q.id] = 1; } g.enter(r); }
  return g;
}
let s: Session;
if (rest[0] === "new") s = { start: rest[1], log: [], calls: 0, since: 0, cleared: [] };
else { if (!existsSync(file)) throw new Error("start with: new <room>"); s = JSON.parse(readFileSync(file, "utf8")) as Session; s.log.push(...parse(arg)); s.calls++; }

const g = start(s.start), total = s.log.reduce((a, [, n]) => a + n, 0), from = rest[0] === "new" ? 0 : s.since, strip: Fb[] = [];
if (s.start !== "title") for (let i = 0; i < 330; i++) g.tick(0);   // past the name card
const at = new Set([0, 1, 2, 3, 4, 5].map(i => from + Math.max(1, Math.round((total - from) * (i + 1) / 6)))), done: string[] = [];
let t = 0, was = g.room.id;
for (const [k, n] of s.log) for (let i = 0; i < n; i++) {
  g.tick(k); t++; if (g.room.id !== was) { done.push(`${was} at ${(t / 60).toFixed(0)}s`); was = g.room.id; }
  if (at.has(t)) { const f = new Fb(384, 216, 0); f.copy(g.draw()); strip.push(f); }
}
const big = g.draw(), out = new Fb(768, 432 + 146, 0x101010);
for (let y = 0; y < 432; y++) for (let x = 0; x < 768; x++) out.set(x, y, big.get(x >> 1, y >> 1));
strip.slice(-6).forEach((f, q) => { for (let y = 0; y < 72; y++) for (let x = 0; x < 254; x++) out.set((q % 3) * 257 + x, 434 + Math.floor(q / 3) * 73 + y, f.get(Math.floor(x * 384 / 254), Math.floor(y * 3))); });
s.since = total; s.cleared = done; writeFileSync(file, JSON.stringify(s)); png(out, file.replace(/\.json$/, ".png"), 1);
const n = Object.values(g.save.notes).reduce((a, b) => ({ falls: a.falls + b.falls, lessons: a.lessons + b.lessons, hints: a.hints + b.hints, resets: a.resets + b.resets, undos: a.undos + b.undos }), { falls: 0, lessons: 0, hints: 0, resets: 0, undos: 0 });
console.log(JSON.stringify({ screen: g.screen, showing: g.screen === "play" ? g.room.name : "", played: `${(total / 60).toFixed(0)}s`, moves: s.calls, cleared: done, ...n, picture: file.replace(/\.json$/, ".png") }));
