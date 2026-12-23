export interface Settings { music: number; effects: number; shake: boolean; prompts: boolean; binds: Record<string, string[]> }
export interface Save { rooms: number; at: string; cleared: Record<string, number>; memories: string[]; finished: boolean; best: number; deaths: number; time: number; settings: Settings }
export const BINDS: Record<string, string[]> = {
  left: ["KeyA", "ArrowLeft"], right: ["KeyD", "ArrowRight"], down: ["KeyS", "ArrowDown"], jump: ["Space", "KeyW", "ArrowUp", "KeyZ"],
  watch: ["KeyJ", "KeyX"], go: ["KeyK", "KeyC"], use: ["KeyL", "KeyV"], restart: ["KeyR"], hint: ["KeyH"], pause: ["Escape", "KeyP"],
};
const ROOMSET = 2;   // goes up when rooms are replaced
export const fresh = (): Save => ({ rooms: ROOMSET, at: "1-1", cleared: {}, memories: [], finished: false, best: 0, deaths: 0, time: 0, settings: { music: 0.6, effects: 0.8, shake: true, prompts: true, binds: structuredClone(BINDS) } });
/** Anything missing or broken in a stored save falls back to the default. */
export function read(text: string | null): Save {
  const d = fresh();
  if (!text) return d;
  try {
    const s = JSON.parse(text) as Partial<Save>;
    const cleared = { ...s.cleared };
    if (s.rooms !== ROOMSET) { for (const id of Object.keys(cleared)) if (id >= "4") delete cleared[id]; if (typeof s.at === "string" && s.at >= "4") s.at = "4-1"; s.finished = false; s.rooms = ROOMSET; }   // zones 4 to 6 are new
    return { ...d, ...s, cleared, memories: Array.isArray(s.memories) ? s.memories : [], settings: { ...d.settings, ...s.settings, binds: { ...d.settings.binds, ...s.settings?.binds } } };
  } catch { return d; }
}
