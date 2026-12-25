import { ROOMS } from "./levels.ts";
export interface Settings { music: number; effects: number; shake: boolean; prompts: boolean; speed: number; timer: boolean; knowsUndo?: boolean; binds: Record<string, string[]> }
/** What happened in a room, over all visits. Stays on this computer; "copy play notes" puts it on the clipboard. */
export interface Note { t: number; falls: number; hints: number; resets: number; undos: number; skips: number; lessons: number;
  // where and why (src/notes.ts); missing in older saves. Places are "column,row" of the room's map, times are in frames
  visits?: number; won?: number; at?: string; fell?: Record<string, number>; twin?: Record<string, number>; behind?: number;   // visits and time until the first time through the door; where you were last; falls
  stall?: [number, string]; idle?: number; last?: number[]; goes?: number; calls?: number; empty?: number;   // longest time with nothing new, and where; no key held; lengths of the last lessons
  line?: [number, string]; helps?: number }   // the help that was on the screen longest
/** photos: by the name of their room. (Older saves had `memories`, by number; the rooms were renumbered since, so photos nobody had found counted as found. Those lists can't be trusted and are not read.) taught: the lessons already shown. */
export interface Save { notes: Record<string, Note>; few: Record<string, number>; pats: number; rooms: number; at: string; cleared: Record<string, number>; photos: string[]; taught: string[]; finished: boolean; best: number; high: number; told: string[]; tonight: { date: string; best: number }; tales: number; solved: string[]; deaths: number; time: number; settings: Settings }
export const blank = (): Note => ({ t: 0, falls: 0, hints: 0, resets: 0, undos: 0, skips: 0, lessons: 0 });
export const BINDS: Record<string, string[]> = {
  left: ["KeyA", "ArrowLeft"], right: ["KeyD", "ArrowRight"], down: ["KeyS", "ArrowDown"], jump: ["Space", "KeyW", "ArrowUp", "KeyZ"],
  watch: ["KeyJ", "KeyX"], go: ["KeyK", "KeyC"], use: ["KeyL", "KeyV"], restart: ["KeyR"], hint: ["KeyH"], undo: ["KeyU", "Backspace"], pause: ["Escape", "KeyP"],
};
const ROOMSET = 4;   // goes up when rooms are replaced
/** The rooms of set 3, floor by floor: since then rooms were only added, so everything won there is carried over by name. */
const THREE = [["Come in", "Watch me", "Leg up", "Up and over", "Come up here", "The top shelf"], ["Amber", "Understudy", "Ferry", "Stage door", "Break a leg", "Dress rehearsal"], ["Wait for me", "Right on time", "The cookie jar", "Up the clock"], ["Let go", "Headwind", "Gusts", "Kite"], ["The other way round", "The copying game", "Mirror stair", "Hold on tight", "There and back"], ["It used to be here", "After you", "One more thing", "Keep up", "The roof"]];
const renumber = (id: string) => ROOMS.find(r => r.name === THREE[+id[0] - 1]?.[+id.slice(2) - 1])?.id;
const moved = <V>(o: Record<string, V> | undefined) => Object.fromEntries(Object.entries({ ...o }).flatMap(([id, v]) => { const n = renumber(id); return n ? [[n, v]] : []; })) as Record<string, V>;
export const fresh = (): Save => ({ notes: {}, few: {}, pats: 0, rooms: ROOMSET, at: "1-1", cleared: {}, photos: [], taught: [], finished: false, best: 0, high: 0, told: [], tonight: { date: "", best: 0 }, tales: 0, solved: [], deaths: 0, time: 0, settings: { music: 0.6, effects: 0.8, shake: true, prompts: true, speed: 1, timer: false, binds: structuredClone(BINDS) } });
/** Anything missing or broken in a stored save falls back to the default. */
export function read(text: string | null): Save {
  const d = fresh();
  if (!text) return d;
  try {
    const s = JSON.parse(text) as Partial<Save>;
    if (s && s.rooms === 3) { s.cleared = moved(s.cleared); s.few = moved(s.few); s.notes = moved(s.notes); s.at = renumber(String(s.at)) ?? "1-1"; s.rooms = ROOMSET; }
    const cleared = { ...s.cleared };
    if (s.rooms !== ROOMSET) {   // the same number is another room now: back to the first room of the floor you were on, with everything below the highest floor open
      const cap = s.rooms === 2 ? 6 : 4, num = (id: unknown) => Math.min(cap, Math.max(1, Number(String(id)[0]) || 1)), ids = Object.keys(cleared), top = s.finished === true ? 7 : Math.max(num(s.at), ...ids.map(num));
      for (const id of ids) if (num(id) >= top || !ROOMS.some(r => r.id === id)) delete cleared[id];
      if (ids.length) for (const r of ROOMS) if (r.zone < top - 1 || r.id === "1-1" || (r.id === "3-1" && top > 2 && ids.some(id => id >= "3"))) cleared[r.id] ??= 0;   // 3-1: the night climb was open already
      s.at = `${num(s.at)}-1`; s.few = {}; s.rooms = ROOMSET;   // one-lesson stars were won in other rooms
    }
    return { ...d, ...s, cleared, notes: Object.fromEntries(Object.entries({ ...s.notes }).filter(([, n]) => n && typeof n === "object").map(([k, n]) => [k, { ...blank(), ...n }])), few: { ...s.few }, tonight: typeof s.tonight?.date === "string" && s.tonight.best >= 0 ? s.tonight : d.tonight, tales: Number.isInteger(s.tales) && s.tales! >= 0 ? s.tales! : 0, told: Array.isArray(s.told) ? s.told.filter(x => typeof x === "string") : [], high: Number.isFinite(s.high) && s.high! >= 0 ? s.high! : 0, photos: Array.isArray(s.photos) ? [...new Set(s.photos)].filter(n => ROOMS.some(r => r.name === n && r.map.some(m => m.includes("*")))) : [], taught: Array.isArray(s.taught) ? s.taught.filter(x => typeof x === "string") : [], solved: Array.isArray(s.solved) ? s.solved.filter(x => typeof x === "string") : [], settings: { ...d.settings, ...s.settings, binds: { ...d.settings.binds, ...s.settings?.binds } } };
  } catch { return d; }
}
