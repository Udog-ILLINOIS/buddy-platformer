// The music can't be heard here, but what is written can be checked: that it adds up, that it doesn't clash, that it lasts,
// and that orange's answers grow from floor to floor.
import test from "node:test";
import assert from "node:assert/strict";
import { SONGS, VOICES, WORK, sample, book, barNotes, type Note } from "../src/music.ts";
import { SCORE, notesFor } from "../src/cine/score.ts";

test("every song is written out in full, long, and half of it leaves room to think", () => {
  for (const [z, s] of SONGS.entries()) {
    const b = book(z), secs = b.length * s.beats * 60 / s.bpm, tune = b.filter(x => x.you.length || x.bud.length).length / b.length;   // book() throws if a bar doesn't add up
    assert.ok(secs > 150, `${s.name}: ${secs}`); assert.ok(tune > 0.45 && tune < 0.7, `${s.name}: tune in ${tune}`);
    for (const f of s.form) assert.ok(s.parts[f.split("/")[0]]); for (const run of [false, true]) for (let i = 0; i < b.length; i++) for (const n of barNotes(z, i, run)) { assert.ok(VOICES[n.v], n.v); assert.ok(n.m >= 28 && n.m <= 91 && n.t >= 0 && n.t < s.beats && n.g > 0 && n.g < 1.6, `${s.name} ${i} ${JSON.stringify(n)}`); }
  }
});
test("nothing comes back exactly within a minute and a half", () => {
  for (const [z, s] of SONGS.entries()) {
    const N = book(z).length, sec = s.beats * 60 / s.bpm, key = Array.from({ length: N * 2 }, (_, b) => barNotes(z, b).map(n => `${n.v}${n.m}@${n.t.toFixed(1)}`).sort().join());
    for (let d = 1; d * sec < 90; d++) { let run = 0; for (let b = 0; b + d < key.length; b++) { run = key[b] === key[b + d] ? run + 1 : 0; assert.ok(run * sec < 13, `${s.name}: bar ${b} is bar ${b + d} for ${(run * sec).toFixed(0)} s`); } }
  }
});
test("no two held notes a semitone apart for more than two beats", () => {
  for (const [z, s] of SONGS.entries()) for (let b = 0; b < book(z).length; b++) {
    const ns = barNotes(z, b).filter((n: Note) => ["you", "bud", "mid", "pad"].includes(n.lane));
    for (const x of ns) for (const y of ns) if (y.m - x.m === 1) assert.ok(Math.min(x.t + x.d, y.t + y.d) - Math.max(x.t, y.t) <= 2.1, `${s.name} bar ${b}: ${x.lane} ${x.m} and ${y.lane} ${y.m}`);
  }
});
test("orange answers more on every step of the story: two notes, three, the whole wave, first, mirrored, together", () => {
  const first = (z: number) => book(z).find(b => b.bud.length)!, who = (z: number) => book(z).findIndex(b => b.bud.length) < book(z).findIndex(b => b.you.length);
  assert.equal(first(0).bud.length, 2); assert.equal(first(2).bud.length, 4); assert.ok(!who(0) && !who(1) && !who(2) && who(3), "they wave first on the roof");
  const notes = (z: number) => book(z).reduce((a, b) => a + b.bud.length, 0) / book(z).reduce((a, b) => a + b.you.length, 0); assert.ok(notes(0) < 0.5 && notes(0) < notes(2) && notes(2) < notes(5), [0, 1, 2, 3, 4, 5].map(notes).join());
  assert.ok(SONGS.every((s, i) => !i || s.wave >= SONGS[i - 1].wave));
});
test("the instruments: no steps, no drift, loops that meet, nothing silent", () => {
  for (const [k, root] of WORK) { const { chs, sr } = sample(k, root), held = chs.length > 1; for (const c of chs) {
    let sum = 0, top = 0, step = 0; for (let i = 0; i < c.length; i++) { sum += c[i]; top = Math.max(top, Math.abs(c[i])); if (i) step = Math.max(step, Math.abs(c[i] - c[i - 1])); }
    assert.ok(Number.isFinite(sum) && top > 0.05 && top < 1.2, `${k} ${root}: top ${top}`); assert.ok(Math.abs(sum / c.length) < 0.004, `${k} ${root}: drift ${sum / c.length}`);
    if (held) assert.ok(Math.abs(c[0] - c[c.length - 1]) <= step * 1.01, `${k} ${root}: the loop jumps`); else assert.ok(Math.abs(c[0]) < 0.02 && Math.abs(c[c.length - 1]) < 0.002, `${k} ${root}: ends ${c[0]} ${c[c.length - 1]} at ${sr}`);
  } }
});
test("the films play only instruments that exist", () => { for (const [f, shots] of Object.entries(SCORE)) for (const shot of Object.keys(shots)) for (const n of notesFor(f, shot)) assert.ok(VOICES[n.voice] && n.m > 30 && n.m < 95 && n.t >= 0, `${f} ${shot}`); });
