// All rooms in order, and what a room is worth.
import type { Level } from "../sim.ts"; import type { Save } from "./save.ts";
import * as f1 from "./f1.ts"; import * as f2 from "./f2.ts"; import * as f3 from "./f3.ts"; import * as f4 from "./f4.ts"; import * as f5 from "./f5.ts"; import * as f6 from "./f6.ts";
import { WAYS } from "./ways.ts";
export const FLOORS: { name: string; rooms: Level[] }[] = [
  { name: "The inn", rooms: f1.ROOMS }, { name: "The theatre", rooms: f2.ROOMS }, { name: "The clock", rooms: f3.ROOMS }, { name: "The terrace", rooms: f4.ROOMS }, { name: "The mirrors", rooms: f5.ROOMS }, { name: "The lamp", rooms: f6.ROOMS }];
export const ALL: Level[] = FLOORS.flatMap(f => f.rooms);
export const HAS_STAR = (l: Level) => l.map.some(r => r.includes("*"));
/** The time that earns the clock: half again what the shortest known way takes, and a second to look. */
export const par = (id: string) => Math.ceil(((WAYS[id]?.t ?? 600) * 1.5 + 60) / 30) * 30;
export const starsOf = (s: Save, l: Level): number => { const d = s.done[l.id]; return d ? 1 + (d.star || !HAS_STAR(l) ? 1 : 0) + (d.t <= par(l.id) ? 1 : 0) : 0; };
export const total = (s: Save) => ALL.reduce((n, l) => n + starsOf(s, l), 0);
/** Hats also count the days you played today's five. */
export const purse = (s: Save) => total(s) + s.days.length;
/** Open: everything done or passed over, and the next three. One hard room never stops anybody. */
export function open(s: Save, l: Level): boolean { if (s.done[l.id] || s.skipped.includes(l.id)) return true; let left = 0; for (const r of ALL) { if (r === l) return left < 3; if (!s.done[r.id]) left++; } return false; }
