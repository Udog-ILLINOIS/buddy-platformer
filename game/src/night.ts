// The rules of a night: the lamp, the keepsakes, the landings, and what the twins say there. No drawing here.
import { STRETCH, rng, type Floor } from "./endless.ts";
import type { Room } from "./levels.ts";
import type { World } from "./sim.ts";
import type { Line } from "./story.ts";

const S = 60;
export const NIGHT = {
  full: 45 * S, fly: 6 * S, hint: 5 * S, morning: 25, dare: 1.35,
  /** Light for the next floor: a share of the time it takes, and the share gets smaller. */
  refill: (n: number, par: number) => Math.round(par * S * (0.6 + 5.6 * 0.89 ** n)),
  /** The wind gets stronger with every landing: how fast the lamp burns. The first stretch is calm. */
  rate: (n: number) => 0.6 + 0.35 * Math.floor(n / STRETCH),
};

/** Things from home. Each changes how you want to play, not only how much light there is. */
export const KEEPSAKES = {
  clock: { name: "grandma's clock", does: "the lamp rests while your twin copies you" },
  ticket: { name: "dad's ticket", does: "the lamp burns half as fast while your twin watches you" },
  string: { name: "the kite string", does: "on every floor the lamp waits until you move" },
  jar: { name: "the jam jar", does: "a firefly gives twice the light" },
  lamp: { name: "the inn's big lamp", does: "holds half as much light again" },
  shoes: { name: "the stage shoes", does: "a quick floor gives a little more light" },
  matches: { name: "a box of matches", does: "when the lamp goes out, it burns once more" },
  soup: { name: "a bowl of soup", does: "eat it now: the lamp is full" },
  dare: { name: "the windy stairs", does: "nothing now. the lamp burns faster for five floors, then you may take both things" },
} as const;
export type Keep = keyof typeof KEEPSAKES;

export interface Night { seed: number; n: number; light: number; flies: number; kept: Keep[]; offer: [Keep, Keep] | null; time: number; date: string; moved: boolean; hinted: boolean; lit: boolean; windy: number; from: number }   // from: the landing this climb began on; windy: how many floors of windy stairs are left; -1: at their top
export const newNight = (seed: number, date = "", from = 0): Night => { const t: Night = ({ from, seed, n: from, light: NIGHT.full, flies: 0, kept: [], offer: null, time: 0, date, moved: false, hinted: false, lit: false, windy: 0 }); if (from) t.offer = offer(t); return t; };
/** Landings you may begin on: you have been a whole stretch higher. You save the easy floors, and miss what lay on the way. */
export const starts = (best: number) => Array.from({ length: Math.max(1, Math.min(4, Math.floor(best / STRETCH))) }, (_, i) => i * STRETCH);
export const cap = (t: Night) => t.kept.includes("lamp") ? NIGHT.full * 1.5 : NIGHT.full;
export const add = (t: Night, light: number) => { t.light = Math.min(cap(t), t.light + light); };

/** How fast the lamp burns right now: 0 = it rests, 1 = as usual. */
export const speed = (t: Night, mode: string) => (mode === "go" && t.kept.includes("clock")) || (!t.moved && t.kept.includes("string")) ? 0 : (mode === "watch" && t.kept.includes("ticket") ? 0.5 : 1);
/** One frame of a floor. False when the light is gone. */
export function burn(t: Night, w: World, keys: number): boolean {
  t.time++; if (keys) t.moved = true;
  t.light -= speed(t, w.mode) * NIGHT.rate(t.n) * (t.windy > 0 ? NIGHT.dare : 1);
  if (t.light > 0) return true;
  const m = t.kept.indexOf("matches"); if (m < 0) return false;
  t.kept.splice(m, 1); t.light = NIGHT.full / 4; return true;
}
export const firefly = (t: Night) => { t.flies++; add(t, NIGHT.fly * (t.kept.includes("jar") ? 2 : 1)); };
/** Up one floor, after `frames` on this one. True when a landing comes next. */
export function up(t: Night, f: Floor, next: Floor, frames: number): boolean {
  t.n++; add(t, NIGHT.refill(t.n, next.par)); if (t.kept.includes("shoes") && frames < f.par * S * 1.7) add(t, 6 * S);
  t.moved = t.hinted = t.lit = false; if (t.windy > 0 && !--t.windy) t.windy = -1;
  if (t.n % STRETCH) return false;
  t.offer = offer(t); return true;
}
/** Two things to choose from: never one you have, the same for everybody on the same night with the same things. */
export function offer(t: Night): [Keep, Keep] {
  const r = rng(t.seed * 53 + t.n * 7), left = (Object.keys(KEEPSAKES) as Keep[]).filter(k => !t.kept.includes(k) && (k !== "dare" || (!t.windy && r() < 0.5))), pick = () => left.splice(Math.floor(r() * left.length), 1)[0];
  const a = pick(); return [a, pick() ?? "soup"];
}
export function choose(t: Night, side: 0 | 1): Keep {
  const k = t.offer![side], all = t.windy < 0 ? t.offer! : [k]; t.offer = null; t.windy = k === "dare" ? STRETCH : 0;
  for (const q of all) if (q === "soup") t.light = cap(t); else if (q !== "dare") { t.kept.push(q); if (q === "lamp") add(t, NIGHT.full / 4); }
  return k;
}

/** A landing: no puzzle, the lamp rests, a door on each side. */
export const LANDING = (n: number): Room => ({
  id: `landing-${n}`, name: "Landing", zone: n % NIGHT.morning ? (Math.floor(n / STRETCH) + 5) % 6 : 5, follow: true, needsBuddy: false, solution: "x",
  map: ["########################", ...Array(8).fill("#......................#"), "#......................#", "#.E..................E.#", "#####..............#####", "#####.....P........#####", "########################"],
});

export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** The same tower for everybody on the same date. */
export const seedOf = (date: string) => { let h = 2166136261; for (const c of date) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) % 1e9; };

// (First-draft words, to be replaced by the author's own.) One conversation per landing, in order, over all nights.
export const TALES: Line[][] = [
  [[1, "why do we climb at night?"], [0, "you couldn't sleep. so i couldn't either."]],
  [[0, "we used to count these stairs."], [1, "how many?"], [0, "we always lost count."]],
  [[1, "is somebody waiting up there?"], [0, "only the morning."]],
  [[1, "it smells like something in here."], [0, "like sundays."]],
  [[0, "you once hid here a whole evening."], [1, "did you find me?"], [0, "i was hiding too."]],
  [[1, "tell me something true."], [0, "you snore."]],
  [[1, "did we have a secret knock?"], [0, "knock on the floor and see."]],
  [[0, "tired?"], [1, "a little. don't slow down."]],
  [[1, "i dreamed about a red kite."], [0, "that was not a dream."]],
  [[0, "dad would be asleep by now."], [1, "in the front row?"], [0, "...yes. in the front row."]],
  [[1, "what do i do when i'm scared?"], [0, "you hum."], [1, "oh. that's what that is."]],
  [[1, "you never ask me anything."], [0, "i'm afraid you won't know."], [1, "ask."]],
];
export const MORNING: Line[] = [[1, "look. it's getting light."], [0, "we climbed all night."], [1, "again tomorrow?"]];
