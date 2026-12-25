# Level brief: "Both"

One set of keys (left, right, jump) moves BOTH twins at the same moment. Blue is `P`, orange is `Q`. Nothing else: no switching, no recording.
A room is done when both stand on a door (`E`) at the same moment (either door, or the same one). If either falls or touches spikes, the room starts again for both.
The whole game is one question: *how do I get them out of step, or back in step?* Walls, ledges, gaps, ceilings and things only one of them can touch do that.
Players: a crowd in a browser, 8 to 30 years old. They must see the goal at once, fail fast, laugh, and try again. Target: 5 to 20 seconds for a clean run, a few tries to get it.

## Format
A TypeScript file `src/both/<floor>.ts` that exports `ROOMS: Level[]` (`import type { Level } from "../sim.ts"`). Each: `{ id: "f1-01", name, zone, duo: "same", map }`, map = exactly 14 rows of 24 characters, row 0 and the side columns solid `#`. The lowest half of row 13 is just off the picture. Holes in the floor (row 13 open too) are deadly.
Tiles are 16 px. A twin is 10 x 14 px, runs 1.75 px a frame, a full jump clears 3 tiles up at most (check in the tool, a small one about 1) and about 5 tiles across.
`#` solid. `-` thin floor (jump up through it; Down drops). `^` spikes (stand on a floor tile below). `c` rotten boards: solid, fall 0.5 s after someone steps on them. `S` springboard. `_` ice. `>` `<` belts. `w` wind that lifts.
`a` `b` `d` buttons (in the air tile above a floor; work while someone stands there); `A` `B` `D` gates that open while held; `1` `2` `3` bridges that are solid while held. (a/A/1 belong together, b/B/2, d/D/3.) `x` `y` wind while a / b is held.
`o` amber block and `=` thin amber: only orange can touch it. `u` blue block: only blue can.
`*` one optional star: a detour that is harder or cleverer than the way out, never on the way. `plats: [{ x, y, w, dx, dy, period, sig? }]` = moving platforms in tiles (period in frames; with sig "a" it only moves while a is held).
They pass through each other sideways, but one can stand on the other's head.

## What makes a room good
1. ONE idea, seen at a glance, that no earlier room had. Give it a short plain name (1 to 3 words, a joke is fine).
2. The first thing a player tries should fail in an instructive or funny way: `careless-blue` AND `careless-orange` should both say fails (only looking at one twin must not be enough), except in teaching rooms.
3. Kind hands: `forgiving` 0.5 or more (0.35 for the last three). The puzzle is in the head, not in pixel jumps. No waiting more than 2 seconds for anything.
4. No dead ends where nobody dies and nothing can be done. R restarts, but the player shouldn't need it.
5. Few tiles. Empty space is fine; symmetric or clearly built shapes, no scattered single blocks. The two should have clearly separate, readable lanes, or a clear reason to share one.
6. Order them: teach the floor's thing safely, develop it, twist it, then a last room that uses all of it.
7. Try to break every room: is there a boring way round? Fix it. Say what is needed and why.

## Tools (run from the game folder)
`node tools/duo/check.ts src/both/<floor>.ts all` (or ids: f1-01,f1-02) prints: solved or not, clean time, jumps, forgiving, careless. `--pic <dir>` also writes `<dir>/<id>.png`: six moments of the solver's run. LOOK at that picture for every room you keep (Read tool).
"NOT FOUND" means too big a search or no way: make it smaller. "IMPOSSIBLE" is proof there is no way. Two rooms run at a time; don't start more than one check at once (other people use this computer).
Only write your own file in `src/both/`. Don't change anything else, don't commit, don't push. Leave no process running.
