import test from "node:test";
import assert from "node:assert/strict";
import { floor, MEMORY, STRETCH } from "../src/endless.ts";
import { kinds } from "./endless-kinds.ts";

kinds(0, 3);
test("a climb is the same for the same seed, in any order", () => { const a = Array.from({ length: 40 }, (_, n) => floor(5, n)); for (let n = 39; n >= 0; n--) assert.deepEqual(floor(5, n), a[n]); });
test("no floor comes back within a stretch", () => { for (let s = 1; s < 40; s++) for (let n = STRETCH; n < 40; n++) for (let j = 1; j < STRETCH; j++) { const a = floor(s, n), b = floor(s, n - j); assert.notEqual(a.name, b.name, `seed ${s} floor ${n}`); } });
test("a tower keeps away from what was solved, and stays the same tower for the same memory", () => {
  for (let s = 1; s < 15; s++) {
    const K = Array.from({ length: 10 }, (_, n) => floor(s, n).kind), F = Array.from({ length: 10 }, (_, n) => floor(s + 50, n, K));
    for (const f of F) assert.ok(!K.includes(f.kind), `seed ${s}: ${f.kind} again`);
    assert.deepEqual(floor(s + 50, 7, [...K]), F[7]);
  }
  const all = Array.from({ length: MEMORY + 30 }, (_, n) => floor(3, n % 45).kind); for (let n = 0; n < 45; n++) assert.ok(floor(4, n, all).solution); assert.ok(floor(4, 0, ["not a kind", ""]).solution);
});
test("no kind of floor comes twice in twelve floors, in a first climb or a later one", () => {
  for (let s = 1; s < 25; s++) { const K: string[] = []; for (let c = 0; c < 4; c++) { const known = [...K], F = Array.from({ length: 12 }, (_, n) => floor(s * 4 + c, n, known).kind); assert.equal(new Set(F).size, 12, `climb ${c + 1} of ${s}: ${F}`); K.push(...F); } }
});
test("whatever you know already, nothing big comes in the first three floors", () => {
  const big = /^(turns|order|pass|lift|three|twice|turned|ride|carried)$|\//;
  for (let s = 0; s < 40; s++) { const known: string[] = []; for (let c = 0; c < 3; c++) { const now = known.slice(); for (let i = 0; i < 9; i++) { const f = floor(s * 97 + c * 1009 + 5, i, now); if (!i) assert.ok(!f.kind.includes("+"), `${s} climb ${c + 1} opens with ${f.kind}`); if (i < 3) assert.ok(!big.test(f.kind), `${s} climb ${c + 1} floor ${i + 1}: ${f.kind}`); known.push(f.kind); } } }
});
