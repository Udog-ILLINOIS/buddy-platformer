# The loop: measure, research, change, measure again

Rule: **a change stays only if its number goes up and no guard goes down.** Everything on screen has to say why it is there; if it can't, it goes.
Before each change, write the guess ("this should move X because Y"). After it, write what happened, also when it failed.

No human was awake for this, so these are stand-ins for players, not players. Two kinds:

1. **Machine measures**: exact, repeatable, cheap. `node tools/measure/*.ts`. They catch mistakes; they can't tell you if it is fun.
2. **Blind players and judges**: agents that have never seen the code, the solution or the author's intention.
   They play from pictures (`tools/play.ts`) or see only frames. Never the same agent twice on the same thing; versions are compared
   in random order without saying which is new. They are told to be harsh, and that "no difference" is a valid answer.

| stream | what is measured |
|---|---|
| rooms | solvable by blind players without hints, time to the idea, wrong ideas that looked right, timing slack, dead time, difficulty curve, each room's one new idea |
| night climb | variety, repeats, how long runs last at three skill levels, does skill matter, choices per minute, reason to go again |
| story animation | does a stranger retell the story right from the pictures alone; mistakes per 1000 frames (jumps, sliding feet, clipped things, unreadable text); craft against a written rubric |

Results go in `measure/`, one line per try in `measure/log.md`: date, stream, guess, before, after, kept or dropped.
