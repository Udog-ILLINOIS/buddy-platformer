// What is kept between visits. Its own place in the browser: the old game's save is left alone.
export interface Score { t: number; star: boolean; falls: number }   // t: best time in frames
export interface Save { v: 1; done: Record<string, Score>; at: string; music: number; effects: number; shake: boolean; hat: [number, number]; seen: number; films: string[]; days: string[]; skipped: string[]; two: boolean; five: { day: string; t: number } | null }
export const fresh = (): Save => ({ v: 1, done: {}, at: "f1-01", music: 0.7, effects: 0.8, shake: true, hat: [0, 0], seen: 0, films: [], days: [], skipped: [], two: false, five: null });
export function read(s: string | null): Save { const f = fresh(); try { const o = JSON.parse(s ?? "") as Partial<Save>; return o && o.v === 1 ? { ...f, ...o } : f; } catch { return f; } }
