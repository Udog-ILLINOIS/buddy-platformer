// Reads the play notes friends sent back (settings > "copy play notes") and says which rooms to fix first, and why.
//   node tools/playnotes.ts anna.txt ben.txt ...      one or more files; a file may hold several pasted notes
//   node tools/playnotes.ts --all anna.txt            every room, not only the five worst
// The weights below are guesses, made before anybody sent notes. The order matters, the points don't.
import { existsSync, readFileSync } from "node:fs";
import { ROOMS } from "../src/levels.ts";

type Spots = Record<string, number>;
export interface Row { id: string; state: "done" | "SKIPPED" | "NOT DONE"; t: number; falls: number; lessons: number; hints: number; resets: number; undos: number; visits: number; stopped: string | null; fell: Spots; twin: Spots; behind: number; stall: number; stallAt: string; idle: number; last: number[]; goes: number; calls: number; empty: number; help: number; line: string; photo: boolean }
export interface Player { name: string; head: string; rows: Row[] }

const num = (s: string, re: RegExp) => +(s.match(re)?.[1] ?? 0);
const spots = (s: string, what: string): Spots => Object.fromEntries([...(s.match(new RegExp(`^\\s*${what}: (.*)$`, "m"))?.[1] ?? "").matchAll(/(\d+,\d+) x(\d+)/g)].map(m => [m[1], +m[2]]));
/** Pasting may add or lose spaces and "> " at the start of lines, or fold long lines: only words and numbers count. */
export function read(text: string, name: string): Player[] {
  const clean = text.replace(/\r/g, "").replace(/^[>\s]+/gm, "");
  return clean.split(/^Twins play notes.*$/m).slice(1).map((part, i, all) => {
    const heads = [...part.matchAll(/^(\d-\d) [^\n:]+: (done|SKIPPED|NOT DONE), /gm)];
    const rows = heads.map((h, k): Row => {
      const s = part.slice(h.index, heads[k + 1]?.index), flat = s.replace(/\n/g, " ");
      return {
        id: h[1], state: h[2] as Row["state"], t: num(flat, /(?:done|SKIPPED|NOT DONE), (\d+)s/), falls: num(flat, /falls (\d+)/), lessons: num(flat, /lessons (\d+)/), hints: num(flat, /hints (\d+)/), resets: num(flat, /resets (\d+)/), undos: num(flat, /rewinds (\d+)/), visits: num(flat, /visits (\d+)/) || 1,
        stopped: flat.includes("stopped here") ? flat.match(/stopped here, at (\d+,\d+)/)?.[1] ?? "?" : null, fell: spots(s, "fell at"), twin: spots(s, "twin fell at"), behind: num(flat, /could not keep up: (\d+)/),
        stall: num(flat, /nothing new for (\d+)s/), stallAt: flat.match(/nothing new for \d+s, mostly at (\d+,\d+)/)?.[1] ?? "", idle: num(flat, /stood still for (\d+)s/), last: [...(flat.match(/last lessons:((?: [\d.]+s)+)/)?.[1] ?? "").matchAll(/([\d.]+)s/g)].map(m => +m[1]),
        goes: num(flat, /your turn (\d+)/), calls: num(flat, /only called over (\d+)/), empty: num(flat, /nothing to copy (\d+)/), help: num(flat, /help shown longest: (\d+)s/), line: flat.match(/help shown longest: \d+s "([^"]*)"/)?.[1] ?? "", photo: flat.includes("photo missed"),
      };
    });
    return { name: all.length > 1 ? `${name} (${i + 1})` : name, head: part.trim().split("\n")[0].match(/^\d-\d /) ? "" : part.trim().split("\n")[0], rows };
  });
}

/** How much trouble one player had in one room. */
export const trouble = (r: Row) => (r.stopped ? 40 : 0) + (r.state === "SKIPPED" ? 40 : 0) + Math.min(40, r.stall / 4) + Math.min(30, r.t / 15) + Math.min(24, r.falls * 2) + Math.min(15, r.hints * 3) + Math.min(10, r.resets * 2) + Math.min(10, Math.max(0, r.lessons - 3)) + (r.behind > 2 ? 5 : 0);

const near = (a: string, b: string) => { const [x, y] = a.split(",").map(Number), [u, v] = b.split(",").map(Number); return Math.abs(x - u) <= 1 && Math.abs(y - v) <= 1; };
/** The place with the most falls, together with the tiles around it. */
function worst(m: Spots): { at: string; n: number; all: number } | null {
  const k = Object.keys(m); if (!k.length) return null;
  const sum = (at: string) => k.filter(q => near(at, q)).reduce((a, q) => a + m[q], 0), at = k.reduce((a, q) => sum(q) > sum(a) || sum(q) === sum(a) && m[q] > m[a] ? q : a);
  return { at, n: sum(at), all: k.reduce((a, q) => a + m[q], 0) };
}
const add = (rows: Spots[]) => { const o: Spots = {}; for (const r of rows) for (const [k, n] of Object.entries(r)) o[k] = (o[k] ?? 0) + n; return o; };
/** What probably went wrong, most telling first. `rows`: this room, one per player. */
export function reasons(rows: Row[]): string[] {
  const out: [number, string][] = [], n = rows.length, avg = (f: (r: Row) => number) => rows.reduce((a, r) => a + f(r), 0) / n, some = (f: (r: Row) => boolean) => rows.filter(f).length;
  const f = worst(add(rows.map(r => r.fell))), t = worst(add(rows.map(r => r.twin)));
  const glass = f && rows[0] && "o=".includes(ROOMS.find(r => r.id === rows[0].id)?.map[+f.at.split(",")[1]]?.[+f.at.split(",")[0]] ?? "#");
  if (glass && f.n >= 3) out.push([f.n * 3 / n + 5, `they fall through the amber glass at ${f.at} (${f.n} times): it isn't clear that only the twin can stand on it`]);
  else if (f && f.n >= 3 && f.n >= f.all / 2) out.push([f.n * 3 / n + 5, `one jump or edge is too hard: ${f.n} of ${f.all} falls are at ${f.at}`]);
  else if (f && f.all / n >= 4) out.push([f.all * 2 / n, `falls all over the room (${f.all}): too much precise jumping`]);
  if (t && t.all / n >= 3) out.push([t.all * 2 / n, `the twin keeps falling, most at ${t.at}: what they show looks right but isn't`]);
  const help = rows.reduce((a, r) => r.help > a.help ? r : a); if (help.help >= 25) out.push([help.help / 3, `the help is read but doesn't get them on (${help.help}s on the screen): "${help.line}"`]);
  const stuck = rows.filter(r => r.stall >= 45), at = stuck.length ? stuck.reduce((a, r) => r.stall > a.stall ? r : a) : null;
  if (at && avg(r => r.lessons) < 2.5) out.push([at.stall / 5 + 4, `they don't see the idea: ${at.stall}s with nothing new around ${at.stallAt}, and few lessons shown`]);
  if (at && avg(r => r.lessons) >= 2.5) out.push([at.stall / 5, `they have an idea but it doesn't work: ${at.stall}s with nothing new around ${at.stallAt}, ${avg(r => r.lessons).toFixed(0)} lessons`]);
  if (avg(r => r.last.length ? r.last.filter(s => s < 0.7).length / r.last.length : 0) > 0.5 && avg(r => r.lessons) >= 3) out.push([12, "most lessons are under a second: they press [watch] by mistake, or stop too early"]);
  if (avg(r => r.empty) >= 2) out.push([avg(r => r.empty) * 3, "they press [go] before showing anything: the two keys are not clear"]);
  if (avg(r => r.calls) >= 5) out.push([avg(r => r.calls), "they call the twin over again and again: where to stand is not clear"]);
  if (avg(r => r.idle) >= 40) out.push([avg(r => r.idle) / 6, `they stand and think a lot (${avg(r => r.idle).toFixed(0)}s)`]);
  if (some(r => r.behind > 2)) out.push([10, "the twin can't keep up in this walking room"]);
  const slow = rows.filter(r => r.t >= 120 && r.stall < 45); if (!out.length && slow.length) out.push([1, "long, but moving on all the time: maybe just big"]);
  if (some(r => !!r.stopped)) out.push([3, `${some(r => !!r.stopped)} of ${n} stopped here: ask them why`]);
  return out.sort((a, b) => b[0] - a[0]).map(x => x[1]);
}

/** The machine's difficulty for each room: "hard" and "score" from the measuring night. */
export function machine(md: string): Record<string, { score: number; hard: number }> {
  return Object.fromEntries([...md.matchAll(/^\| (\d-\d) [^|]*\| *([\d.]+) *\| *([\d.]+) *\|/gm)].map(m => [m[1], { score: +m[2], hard: +m[3] }]));
}
/** The room, with falls as numbers, the twin's as t, and the place where they were stuck as ?. */
function map(id: string, rows: Row[]): string[] {
  const r = ROOMS.find(q => q.id === id); if (!r) return [];
  const g = r.map.map(m => [...m]), put = (k: string, c: string) => { const [x, y] = k.split(",").map(Number); if (g[y]?.[x]) g[y][x] = c; };
  for (const q of rows) if (q.stallAt && q.stall >= 45) put(q.stallAt, "?");
  for (const k of Object.keys(add(rows.map(q => q.twin)))) put(k, "t");
  for (const [k, n] of Object.entries(add(rows.map(q => q.fell)))) put(k, String(Math.min(9, n)));
  return g.map((l, i) => `      ${String(i).padStart(2)} ${l.join("")}`);
}

export function summary(players: Player[], md: string, all = false): string {
  const m = machine(md), out: string[] = [], name = (id: string) => `${id} ${ROOMS.find(r => r.id === id)?.name ?? "?"}`;
  out.push(`${players.length} ${players.length === 1 ? "player" : "players"}`);
  for (const p of players) out.push(`  ${p.name}: ${p.head || "old notes, without places"}`);
  const ids = [...new Set(players.flatMap(p => p.rows.map(r => r.id)))].sort(), of = (id: string) => players.flatMap(p => p.rows.filter(r => r.id === id));
  const list = ids.map(id => ({ id, rows: of(id), pts: of(id).reduce((a, r) => a + trouble(r), 0) / of(id).length })).sort((a, b) => b.pts - a.pts);
  const hard = Object.keys(m).filter(id => m[id].hard).sort((a, b) => m[b].hard - m[a].hard), bad = list.filter(l => l.pts >= 25);
  out.push("", bad.length ? `rooms by trouble${all ? "" : " (the five worst; --all for the rest)"}` : "no room gave real trouble", "");
  list.slice(0, all ? undefined : 5).forEach((l, i) => {
    const q = l.rows, avg = (f: (r: Row) => number) => (q.reduce((a, r) => a + f(r), 0) / q.length).toFixed(0), k = hard.indexOf(l.id) + 1;
    out.push(`${i + 1}. ${name(l.id)}   trouble ${l.pts.toFixed(0)}${l.pts >= 25 ? "" : ", fine"}`);
    out.push(`      players: ${q.length} played, ${q.filter(r => r.state === "done").length} done, ${q.filter(r => r.state === "SKIPPED").length} skipped. each about ${avg(r => r.t)}s, ${avg(r => r.falls)} falls, ${avg(r => r.lessons)} lessons, ${avg(r => r.hints)} hints`);
    if (m[l.id]) out.push(`      machine: hard ${m[l.id].hard}, score ${m[l.id].score}${k ? `, number ${k} of ${hard.length} from the hardest` : ""}${l.pts >= 25 && k > hard.length / 2 ? "   <- THE MACHINE MISSED THIS ONE" : ""}`);
    if (l.pts >= 25) { const why = reasons(q); out.push(...(why.length ? why : ["no clear reason in the numbers: ask them"]).slice(0, 3).map((w, n) => `      ${n ? "also" : "why "}: ${w}`)); if (q.some(r => Object.keys(r.fell).length || Object.keys(r.twin).length || r.stall >= 45)) out.push(...map(l.id, q)); }
    out.push("");
  });
  const photos = ids.map(id => ({ id, n: of(id).filter(r => r.photo).length, of: of(id).filter(r => r.state === "done").length })).filter(p => p.n);
  if (photos.length) out.push("photos walked past:", ...photos.map(p => `  ${name(p.id)}: ${p.n} of ${p.of}`));
  if (bad.length) out.push("", "in the maps: 1-9 falls, t the twin fell, ? where they were stuck. one player is a hint, two the same is a fact.");
  return out.join("\n");
}

if (process.argv[1]?.endsWith("playnotes.ts")) {
  const args = process.argv.slice(2), files = args.filter(a => !a.startsWith("--")), lost = files.filter(f => !existsSync(f));
  if (!files.length || lost.length) { console.log(lost.length ? `can't find ${lost.join(", ")}` : "node tools/playnotes.ts <notes.txt> [more.txt ...] [--all]"); process.exit(1); }
  const players = files.flatMap(f => { const p = read(readFileSync(f, "utf8"), f.replace(/.*\//, "").replace(/\.\w+$/, "")); if (!p.length) console.log(`no play notes in ${f}: the first line should be "Twins play notes"`); return p; });
  if (players.length) console.log(summary(players, readFileSync(new URL("../measure/rooms-final.md", import.meta.url), "utf8"), args.includes("--all")));
}
