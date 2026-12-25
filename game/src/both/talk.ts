// What the twins say on the way up, between the parts of the story. Each floor asks for somebody, and the memory at its end is the answer.
// Never more than two short lines in a room, under the floor, while they play: nothing stops for it.
import type { Who } from "./tale.ts";
export const TALK: Record<string, [Who, string][]> = {
  // who is Blue?
  "f1-04": [["blue", "Just do what I do."], ["me", "All right."]],
  "f1-06": [["me", "Are we friends?"], ["blue", "Better than friends."]],
  "f1-07": [["me", "Why are you helping me?"], ["blue", "You would help me."]],
  "f1-11": [["me", "It smells like biscuits here."]],
  // who clapped?
  "f2-01": [["blue", "We put on shows here."], ["me", "Were we any good?"]],
  "f2-04": [["me", "Did anyone come to watch?"], ["blue", "One person. Every time."]],
  "f2-08": [["me", "Tell me who!"], ["blue", "I want you to remember."]],
  "f2-11": [["me", "I can almost hear them clap."]],
  // who lifted me?
  "f3-01": [["me", "Mum had a song for this clock."]],
  "f3-04": [["blue", "Setting it was your job."], ["me", "But I'm too small!"]],
  "f3-07": [["blue", "You had help."], ["me", "Somebody tall?"]],
  "f3-09": [["blue", "Somebody very tall."]],
  // who took the hat?
  "f4-01": [["me", "Fresh air!"], ["blue", "We played here all summer."]],
  "f4-07": [["me", "My head feels cold."], ["blue", "You had a red hat."]],
  "f4-09": [["me", "Where is it now?"], ["blue", "Ask the thief."]],
  "f4-11": [["me", "Did the thief have four legs?"]],
  // and who am I?
  "f5-01": [["me", "Now I remember everybody."], ["blue", "Not quite."]],
  "f5-04": [["me", "Who is missing?"], ["blue", "Somebody brave."]],
  "f5-07": [["me", "Do I know them?"], ["blue", "Better than anyone."]],
  "f5-11": [["blue", "They're in the next mirror."]],
  // together
  "f6-01": [["me", "Race you to the top?"], ["blue", "No. Together this time."]],
  "f6-04": [["me", "Were you scared when I fell?"], ["blue", "More than ever."]],
  "f6-08": [["me", "You never left me behind."], ["blue", "I never will."]],
  "f6-11": [["me", "I can hear Mum and Dad!"]],
  "f6-12": [["blue", "Ready?"], ["me", "Together."]],
};
/** Where the lines of a room go: on the bottom row, as near the middle as there is plain wall for the longest of them; else over a hole; else at the top. Never on a belt, a board or anybody's feet. */
export function place(map: string[], w: number): [number, number] {
  const row = map[13] ?? "", half = w / 2 + 2;
  for (const ok of ["#", "#."]) for (let d = 0; d < 192; d += 4) for (const x of [192 - d, 192 + d]) {
    if (x - half < 4 || x + half > 380) continue; let good = true; for (let c = Math.floor((x - half) / 16); c <= Math.floor((x + half) / 16); c++) if (!ok.includes(row[c] ?? "#")) good = false; if (good) return [x, 203];
  }
  return [Math.max(192, 122 + half), 1];
}
/** How long the first line stays before the answer comes: two seconds and a half. */
export const ANSWER = 150;
