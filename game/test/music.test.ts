// The music can't be heard here, but what is written can be checked: that it adds up, that it is slow and leaves silence,
// that nothing clashes, and that orange has more to say from floor to floor.
import test from "node:test";
import assert from "node:assert/strict";
import { SONGS, VOICES, WORK, sample, book, barNotes } from "../src/music.ts";
import { SCORE, notesFor } from "../src/cine/score.ts";

const held = (z: number) => book(z).flatMap((_, b) => barNotes(z, b).map(n => ({ ...n, at: b * SONGS[z].beats + n.t })));
test("every piece is written out in full, slow, sparse, and followed by silence", () => {
  for (const [z, s] of SONGS.entries()) {
    const b = book(z), bar = s.beats * 60 / s.bpm, ns = held(z), secs = b.length * bar, tune = ns.filter(n => n.lane === "you" || n.lane === "bud").length;   // book() throws if a bar doesn't add up
    assert.ok(secs > 100, `${s.name}: ${secs}`); assert.ok(b.filter(x => !x.ch).length * bar >= 18, `${s.name}: silence`);
    assert.ok(tune / secs < 0.6, `${s.name}: ${tune / secs} notes of tune a second`); assert.ok(ns.filter(n => n.lane !== "pad").length / secs < 1.4, `${s.name}: busy`);
    for (const n of ns) assert.ok(VOICES[n.v] && n.m >= 34 && n.m <= 93 && n.t >= 0 && n.t < s.beats && n.g > 0 && n.g < 1.3, `${s.name} ${JSON.stringify(n)}`);
  }
});
test("no harsh rubs: tune notes held against the chord are never a semitone, or a minor ninth, off what is held", () => {
  for (const [z, s] of SONGS.entries()) for (let b = 0; b < book(z).length; b++) {
    const ns = barNotes(z, b); for (const x of ns.filter(n => (n.lane === "you" || n.lane === "bud") && n.d >= 2)) for (const y of ns) if (y !== x && y.t < x.t + x.d - 0.1 && x.t < y.t + y.d - 0.1 && [1, 13].includes(Math.abs(x.m - y.m))) assert.fail(`${s.name} bar ${b}: ${x.lane} ${x.m} on ${y.lane} ${y.m}`);
  }
});
test("orange has more to say on the last floor than on the first", () => {
  const part = (z: number) => { const ns = held(z), of = (l: string) => ns.filter(n => n.lane === l).length; return of("bud") / (of("you") + of("bud")); };
  assert.ok(part(0) < 0.15 && part(1) < 0.25 && part(2) > part(0) && part(5) > part(1), [0, 1, 2, 3, 4, 5].map(part).join()); assert.ok(held(3).findIndex(n => n.lane === "bud") < held(3).findIndex(n => n.lane === "you"), "on the roof they begin");
});
test("the instruments: no steps, no drift, loops that meet, nothing silent", () => {
  for (const [k, root] of WORK) { const { chs, sr } = sample(k, root), loops = chs.length > 1; for (const c of chs) {
    let sum = 0, top = 0, step = 0; for (let i = 0; i < c.length; i++) { sum += c[i]; top = Math.max(top, Math.abs(c[i])); if (i) step = Math.max(step, Math.abs(c[i] - c[i - 1])); }
    assert.ok(Number.isFinite(sum) && top > 0.05 && top < 1.2, `${k} ${root}: top ${top}`); assert.ok(Math.abs(sum / c.length) < 0.004, `${k} ${root}: drift ${sum / c.length}`);
    if (loops) assert.ok(Math.abs(c[0] - c[c.length - 1]) <= step * 1.01, `${k} ${root}: the loop jumps`); else assert.ok(Math.abs(c[0]) < 0.02 && Math.abs(c[c.length - 1]) < 0.002, `${k} ${root}: ends ${c[0]} ${c[c.length - 1]} at ${sr}`);
  } }
});
test("the films play only instruments that exist", () => { for (const [f, shots] of Object.entries(SCORE)) for (const shot of Object.keys(shots)) for (const n of notesFor(f, shot)) assert.ok(VOICES[n.voice] && n.m > 30 && n.m < 95 && n.t >= 0, `${f} ${shot}`); });
