// The rules of a night: the lamp, the keepsakes, the landings, and what the twins say there. No drawing here.
import { STRETCH, rng, zoneAt, type Floor } from "./endless.ts";
import type { Room } from "./levels.ts";
import type { World } from "./sim.ts";
import type { Line } from "./story.ts";

const S = 60;
export const NIGHT = {
  full: 90 * S, /** A firefly gives this share of the light that is missing. */
  fly: 0.1, /** So many between two landings, and a gift waits behind either door, with a second one behind the calm door. */ three: 3, hint: 5 * S, morning: 25, dare: 1.1,
  /** A door gives a little light, a landing this share of a full lamp: every stretch is one budget of five floors. */
  door: 4 * S, rest: 0.3,
  /** The wind gets stronger with every landing: how fast the lamp burns. The first stretch is calm. */
  rate: (n: number) => 0.5 + 0.6 * Math.floor(n / STRETCH),
};

/** Things from home. Each changes how you want to play, not only how much light there is. */
export const KEEPSAKES = {
  clock: { name: "grandma's clock", does: "the lamp rests while your twin copies you" },
  ticket: { name: "dad's ticket", does: "the lamp burns half as fast while your twin watches you" },
  string: { name: "the kite string", does: "on every floor the lamp waits until you move" },
  jar: { name: "the jam jar", does: "a firefly gives twice the light" },
  lamp: { name: "the inn's big lamp", does: "holds a third more light" },
  shoes: { name: "the stage shoes", does: "a quick floor gives a little more light" },
  matches: { name: "a box of matches", does: "when the lamp goes out, it burns once more" },
  soup: { name: "a bowl of soup", does: "sit down and eat: the lamp is full again" },
  dare: { name: "the windy stairs", does: "no gift, and a faster lamp. five floors up, three gifts and a full lamp" },
} as const;
export type Keep = keyof typeof KEEPSAKES;

export interface Night { seed: number; n: number; light: number; flies: number; kept: Keep[]; offer: [Keep, Keep] | null; extra: Keep | null; time: number; date: string; moved: boolean; hinted: boolean; lit: boolean; windy: number; caught: number; from: number; known: string[] }   // known: kinds of floor solved before this climb, which this tower keeps away from; from: the landing this climb began on; windy: how many floors of windy stairs are left; -1: at their top
export const newNight = (seed: number, date = "", from = 0, known: string[] = []): Night => { const t: Night = ({ from, known, seed, n: from, light: NIGHT.full, flies: 0, kept: [], offer: null, extra: null, time: 0, date, moved: false, hinted: false, lit: false, windy: 0, caught: 0 }); if (from) t.offer = offer(t); return t; };
/** Landings you may begin on: you have been a whole stretch higher. You save the easy floors, and miss what lay on the way. */
export const starts = (best: number) => Array.from({ length: Math.max(1, Math.min(4, Math.floor(best / STRETCH))) }, (_, i) => i * STRETCH);
export const cap = (t: Night) => t.kept.includes("lamp") ? NIGHT.full * 1.3 : NIGHT.full;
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
export const firefly = (t: Night, swarm = false) => { t.flies += swarm ? 3 : 1; t.caught += swarm ? 3 : 1; add(t, glow(t, swarm)); };
/** Everything on a landing, three gifts: for the wind braved. (Two were no gamble: without the wind you have two by then as well.) */
export const both = (t: Night) => t.windy < 0;
/** Three fireflies on the way: one gift is yours whichever door you take, and the choice is a second one now, or the wind and two more. */
export const lit = (t: Night) => t.windy >= 0 && t.caught >= NIGHT.three;
/** How much light it would give now. */
export const glow = (t: Night, swarm = false) => (cap(t) - t.light) * Math.min(0.8, NIGHT.fly * (swarm ? 2 : 1) * (t.kept.includes("jar") ? 2 : 1));
/** Up one floor, after `frames` on this one. True when a landing comes next. */
export function up(t: Night, f: Floor, frames: number): boolean {
  t.n++; add(t, NIGHT.door); if (t.kept.includes("shoes") && frames < f.par * S * 1.7) add(t, 6 * S);
  t.moved = t.hinted = t.lit = false; if (t.windy > 0 && !--t.windy) t.windy = -1;
  if (t.n % STRETCH) return false;
  add(t, cap(t) * NIGHT.rest); land(t); return true;
}
/** What waits on this landing. With a dark lamp the second gift is light. */
export function land(t: Night) {
  if (both(t)) t.light = cap(t);   // the wind is behind you
  t.offer = offer(t); t.extra = null;
  if (lit(t) || both(t)) t.extra = t.light < cap(t) / 2 ? "soup" : (Object.keys(KEEPSAKES) as Keep[]).filter(k => k !== "soup" && k !== "dare" && !t.kept.includes(k) && !t.offer!.includes(k)).sort((a, b) => hashOf(t, a) - hashOf(t, b))[0] ?? "soup";
}
const hashOf = (t: Night, k: Keep) => seedOf(`${t.seed}:${t.n}:${k}`);
/** Something to keep, or light now. When the lamp is bright anyway, light would be no choice: then it is the dare. At the top of that, two things to keep. */
export function offer(t: Night): [Keep, Keep] {
  const r = rng(t.seed * 53 + t.n * 7), left = (Object.keys(KEEPSAKES) as Keep[]).filter(k => !t.kept.includes(k) && k !== "soup" && k !== "dare"), pick = () => left.splice(Math.floor(r() * left.length), 1)[0];
  const a = pick() ?? (lit(t) ? "soup" : "dare"), b = lit(t) ? "dare" : both(t) ? pick() ?? "soup" : t.light < cap(t) * 0.7 ? "soup" : a !== "dare" && !t.windy && (t.n === STRETCH || r() < 0.5) ? "dare" : pick() ?? "soup"; return r() < 0.5 ? [a, b] : [b, a];
}
export function choose(t: Night, side: 0 | 1): Keep {
  const k = t.offer![side], all = both(t) ? [...t.offer!, ...(t.extra ? [t.extra] : [])] : t.extra ? [...t.offer!, ...(k === "dare" ? [] : [t.extra])] : [k]; t.offer = t.extra = null; t.caught = 0; t.windy = k === "dare" ? STRETCH : 0;
  for (const q of all) if (q === "soup") t.light = cap(t); else if (q !== "dare") { t.kept.push(q); if (q === "lamp") add(t, NIGHT.full * 0.15); }
  return k;
}

/** A landing: no puzzle, the lamp rests, a door on each side. */
export const LANDING = (n: number, seed: number): Room => ({
  id: `landing-${n}`, name: "Landing", zone: n % NIGHT.morning ? zoneAt(seed, n - 1) : 5, follow: true, needsBuddy: false, solution: "x",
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
