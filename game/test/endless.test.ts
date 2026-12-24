import test from "node:test";
import assert from "node:assert/strict";
import { floor, STRETCH } from "../src/endless.ts";
import { kinds } from "./endless-kinds.ts";

kinds(0, 3);
test("a climb is the same for the same seed, in any order", () => { const a = Array.from({ length: 40 }, (_, n) => floor(5, n)); for (let n = 39; n >= 0; n--) assert.deepEqual(floor(5, n), a[n]); });
test("no floor comes back within a stretch", () => { for (let s = 1; s < 40; s++) for (let n = STRETCH; n < 40; n++) for (let j = 1; j < STRETCH; j++) { const a = floor(s, n), b = floor(s, n - j); if (!a.follow) assert.notEqual(a.name, b.name, `seed ${s} floor ${n}`); } });
