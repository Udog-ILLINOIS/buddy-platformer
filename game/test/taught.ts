import { fresh as blank } from "../src/save.ts";
import { LESSONS } from "../src/lessons.ts";
/** A new save of somebody who has seen all the lessons, so a room starts at once. */
export const fresh = () => ({ ...blank(), taught: LESSONS.map(l => l.id) });
