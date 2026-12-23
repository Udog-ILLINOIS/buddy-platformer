export interface Settings { music: number; effects: number; shake: boolean; prompts: boolean; binds: Record<string, string[]> }
export interface Save { at: string; cleared: Record<string, number>; memories: string[]; finished: boolean; best: number; deaths: number; time: number; settings: Settings }
export const BINDS: Record<string, string[]> = {
  left: ["KeyA", "ArrowLeft"], right: ["KeyD", "ArrowRight"], down: ["KeyS", "ArrowDown"], jump: ["Space", "KeyW", "ArrowUp", "KeyZ"],
  watch: ["KeyJ", "KeyX"], go: ["KeyK", "KeyC"], use: ["KeyL", "KeyV"], restart: ["KeyR"], hint: ["KeyH"], pause: ["Escape", "KeyP"],
};
export const fresh = (): Save => ({ at: "1-1", cleared: {}, memories: [], finished: false, best: 0, deaths: 0, time: 0, settings: { music: 0.6, effects: 0.8, shake: true, prompts: true, binds: structuredClone(BINDS) } });
/** Anything missing or broken in a stored save falls back to the default. */
export function read(text: string | null): Save {
  const d = fresh();
  if (!text) return d;
  try {
    const s = JSON.parse(text) as Partial<Save>;
    return { ...d, ...s, cleared: { ...s.cleared }, memories: Array.isArray(s.memories) ? s.memories : [], settings: { ...d.settings, ...s.settings, binds: { ...d.settings.binds, ...s.settings?.binds } } };
  } catch { return d; }
}
