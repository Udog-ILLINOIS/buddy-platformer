import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { FILMS } from "../src/cine/films.ts";
import { SCORE } from "../src/cine/score.ts";
import { SFX, VOICES } from "../src/audio.ts";
import { Film } from "../src/cine/film.ts";
for (const name of Object.keys(FILMS)) test(`film ${name}: no faults in any frame`, { concurrency: true }, () => { execFileSync("node", ["tools/measure/film.ts", name], { encoding: "utf8" }); });
test("every sound and note a film asks for exists, every scored shot too", () => {
  for (const [name, shots] of Object.entries(FILMS)) {
    for (const k of Object.keys(SCORE[name])) assert.ok(shots.some(s => s.name === k), `${name}: no shot "${k}"`);
    const f = new Film(shots, name); const heard = new Set<string>(); f.onSound = k => heard.add(k); while (!f.done) f.tick();
    for (const k of heard) assert.ok(k[0] === "@" ? VOICES[k.slice(1).split(" ")[0]] : SFX[k], `${name}: ${k}`); assert.ok(heard.size > 6);
  }
});
