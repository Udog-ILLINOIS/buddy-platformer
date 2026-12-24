// The play notes: what happened in every room, and where. They stay on the player's computer until they copy them.
// Places are "column,row" of a room's map, 0,0 at the top left, so they can be laid over src/levels.ts.
import { ROOMS, type Room } from "./levels.ts";
import { PHOTOS } from "./photos.ts";
import type { World } from "./sim.ts";
import type { Note, Save } from "./save.ts";

const cell = (x: number, y: number) => `${Math.max(0, Math.min(23, Math.floor(x / 16)))},${Math.max(0, Math.min(13, Math.floor(y / 16)))}`;
const count = (m: Record<string, number>, k: string) => { if (k in m || Object.keys(m).length < 12) m[k] = (m[k] ?? 0) + 1; };

/** Watches one visit to a room. Anywhere neither twin has been before, or a button never pressed before, is something new; the longest time without is where somebody was stuck. */
export class Watcher {
  private been = new Set<string>(); private still = 0; private since = 0;
  private spots = new Map<string, number>(); private lines = new Map<string, number>();
  enter(n: Note, again: boolean) { this.been.clear(); this.spots.clear(); this.lines.clear(); this.still = this.since = 0; if (!again) n.visits = (n.visits ?? 0) + 1; }
  /** After every step of the world. `help`: the words on the screen, unless they were asked for. */
  step(n: Note, w: World, keys: number, help: string | null | undefined) {
    n.t++;
    for (const e of w.ev) {
      if (e.t === "caught" && e.who === 0) count(n.fell ??= {}, cell(e.x, e.y));
      if (e.t === "caught" && e.who === 1) { if (w.level.follow && !w.level.glass && e.y < w.rows * 16 && w.cell(Math.floor(e.x / 16), Math.floor(e.y / 16)) !== "^") n.behind = (n.behind ?? 0) + 1; else count(n.twin ??= {}, cell(e.x, e.y)); }
      if (e.t === "learned") n.last = [...n.last ?? [], w.tape.length].slice(-6);
      if (e.t === "here") n.calls = (n.calls ?? 0) + 1;
      if (e.t === "go" || e.t === "mirror") n.goes = (n.goes ?? 0) + 1;
      if (e.t === "shrug") n.empty = (n.empty ?? 0) + 1;
    }
    this.still = keys || w.mode === "go" ? 0 : this.still + 1; if (this.still > 180) n.idle = (n.idle ?? 0) + 1;
    const m = w.man, b = w.bud, at = cell(m.x + 5, m.y + 7), was = this.been.size;
    if (!w.dead) this.been.add(at); if (!w.budDead && !b.ghost) this.been.add("twin " + cell(b.x + 5, b.y + 7));
    this.been.add("on " + ["a", "b", "d"].filter(c => w.on(c)));
    if (this.been.size > was) { this.since = 0; this.spots.clear(); }
    else { this.since++; this.spots.set(at, (this.spots.get(at) ?? 0) + 1); }
    if (this.since > (n.stall?.[0] ?? 0)) { const top = [...this.spots].reduce((a, c) => c[1] > a[1] ? c : a); if (n.stall) { n.stall[0] = this.since; n.stall[1] = top[0]; } else n.stall = [this.since, top[0]]; }
    if (n.t % 30 === 0) n.at = at;
    if (help) { const t = (this.lines.get(help) ?? 0) + 1; this.lines.set(help, t); if (t === 300) n.helps = (n.helps ?? 0) + 1; if (t > (n.line?.[0] ?? 0)) n.line = [t, help]; }
  }
}

const secs = (f: number) => `${Math.round(f / 60)}s`;
const places = (m: Record<string, number>) => Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} x${n}`).join("  ");
function row(r: Room, n: Note, s: Save, here: boolean): string {
  const done = s.cleared[r.id] !== undefined && s.cleared[r.id] !== 0, x: string[] = [];
  x.push(`${r.id} ${r.name}: ${done ? "done" : n.skips ? "SKIPPED" : "NOT DONE"}, ${secs(done ? n.won ?? n.t : n.t)}, falls ${n.falls}, lessons ${n.lessons}, hints ${n.hints}, resets ${n.resets}, rewinds ${n.undos}${(n.visits ?? 1) > 1 ? `, visits ${n.visits}` : ""}`);
  if (here && !done) x.push(`stopped here${n.at ? `, at ${n.at}` : ""}`);
  if (n.fell) x.push(`fell at: ${places(n.fell)}`);
  if (n.twin) x.push(`twin fell at: ${places(n.twin)}`);
  if (n.behind) x.push(`twin could not keep up: ${n.behind}`);
  if (n.stall && n.stall[0] >= 1200) x.push(`nothing new for ${secs(n.stall[0])}, mostly at ${n.stall[1]}`);
  if (n.idle && n.idle >= 600) x.push(`stood still for ${secs(n.idle)}`);
  if (n.last) x.push(`last lessons: ${n.last.map(f => `${(f / 60).toFixed(1)}s`).join(" ")}`);
  const keys = [n.goes && `your turn ${n.goes}`, n.calls && `only called over ${n.calls}`, n.empty && `your turn with nothing to copy ${n.empty}`].filter(Boolean); if (keys.length) x.push(`keys: ${keys.join(", ")}`);
  if (n.line && n.line[0] >= 600) x.push(`help shown longest: ${secs(n.line[0])} "${n.line[1]}"${n.helps && n.helps > 1 ? ` (${n.helps} different ones)` : ""}`);
  if (done && r.map.some(m => m.includes("*")) && !s.memories.includes(r.id)) x.push("photo missed");
  return x.join("\n    ");
}
declare const BUILT: string;   // filled in by tools/build.mjs
export function report(s: Save): string {
  const set = s.settings, rows = ROOMS.filter(r => s.notes[r.id]).map(r => row(r, s.notes[r.id], s, r.id === s.at));
  const off = [set.speed !== 1 && `game speed ${Math.round(set.speed * 100)}%`, !set.prompts && "button help off"].filter(Boolean).map(x => `, ${x}`).join("");
  return `Twins play notes\nbuilt ${typeof BUILT === "string" ? BUILT : "from source"}, played ${Math.round(s.time / 3600)} min, ${s.finished ? "finished the story" : `now in ${s.at}`}, photos ${s.memories.length} of ${PHOTOS.length}${off}\n${rows.join("\n")}\nclimb best ${s.high}, pats ${s.pats}\n(places are column,row in the room, from the top left)`;
}
