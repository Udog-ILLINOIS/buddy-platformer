import type { Shot } from "./film.ts";
import { INTRO } from "./intro.ts";
import { HALFWAY } from "./halfway.ts";
import { NIGHT } from "./night.ts";
import { ENDING } from "./ending.ts";
export const FILMS: Record<"intro" | "halfway" | "night" | "ending", Shot[]> = { intro: INTRO, halfway: HALFWAY, night: NIGHT, ending: ENDING };
