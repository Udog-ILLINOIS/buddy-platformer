// Today's five: five rooms you know, the wrong way round, one after the other, on one clock. A new five every day, and one star for it.
import { World, LEFT, RIGHT, parseMoves, type Level } from "../sim.ts"; import type { Save } from "./save.ts"; import { ALL } from "./book.ts"; import { WAYS } from "./ways.ts";
export const NEEDS = 5, FIVE = 5, POOL = 24;
export const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const before = (d: string) => { const [y, m, n] = d.split("-").map(Number); return dayOf(new Date(y, m - 1, n - 1, 12)); };
/** Days in a row, up to today or yesterday: today is not lost before it is over. */
export function streak(days: string[], today: string): number { const s = new Set(days); let d = s.has(today) ? today : before(today), n = 0; while (s.has(d)) { n++; d = before(d); } return n; }
const FLIP: Record<string, string> = { ">": "<", "<": ">" };
export const turned = (l: Level): Level => ({ ...l, map: l.map.map(r => [...r].reverse().map(c => FLIP[c] ?? c).join("")), plats: l.plats?.map(p => ({ ...p, x: 24 - p.x - p.w, dx: -p.dx })) });
export const flipKeys = (k: number) => (k & ~(LEFT | RIGHT)) | (k & LEFT ? RIGHT : 0) | (k & RIGHT ? LEFT : 0);
/** Nobody gets a room that is only right one way round. */
const fair = new Map<string, boolean>();
export function works(l: Level): boolean { let f = fair.get(l.id); if (f === undefined) { const w = new World(turned(l)); for (const k of parseMoves(WAYS[l.id].way)) if (!w.done && w.failed < 0) w.step(flipKeys(k)); f = w.done; fair.set(l.id, f); } return f; }
export const ready = (s: Save) => ALL.filter(l => s.done[l.id]).length >= NEEDS;
/** Easy ones first, out of the first two floors: the same five for everybody, so friends can compare. */
export function five(day: string): Level[] {
  let h = 2166136261; for (const c of day) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; const rnd = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
  const known = ALL.slice(0, POOL).filter(works), out: Level[] = []; for (let i = 0; i < FIVE; i++) { const a = Math.floor(known.length * i / FIVE), b = Math.floor(known.length * (i + 1) / FIVE); out.push(turned(known[a + Math.floor(rnd() * (b - a))])); } return out;
}
/** What you send a friend. */
export const boast = (t: number, falls: number, days: number) => `Twins, today's five: ${(t / 60).toFixed(1)} s, ${falls === 1 ? "1 fall" : falls ? `${falls} falls` : "no falls"}${days > 1 ? `, ${days} days in a row` : ""}`;
/** The last seven days, today last: played or not. */
export const week = (days: string[], today: string): boolean[] => { const out: boolean[] = []; let d = today; for (let i = 0; i < 7; i++) { out.unshift(days.includes(d)); d = before(d); } return out; };
export const par5 = (r: Level[]) => Math.ceil(r.reduce((n, l) => n + WAYS[l.id].t * 1.6 + 90, 0) / 60) * 60;
