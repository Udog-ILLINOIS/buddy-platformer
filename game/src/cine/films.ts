import type { Shot } from "./film.ts";
import { INTRO } from "./intro.ts";
import { HALFWAY } from "./halfway.ts";
import { ENDING } from "./ending.ts";
export const FILMS: Record<"intro" | "halfway" | "ending", Shot[]> = { intro: INTRO, halfway: HALFWAY, ending: ENDING };
