# Buddy: shared brief for brainstorm agents

CS441 (UIUC, applied ML) final project, due Sun Dec 13 2026 (6 days, no extensions). Student project, one person.
Goal: make the game genuinely fun ("fire") AND have a solid ML story with a model comparison + significance tests.

## The game
2-player co-op pixel platformer, endless vertical tower (Python, deterministic `World` sim + pygame renderer).
The human plays one character (blue/orange); "Buddy", an ML model that learns from the human, plays the other.
Tower = procedural climbing sections (get harder with height) alternating with co-op puzzle rooms ("chunks"):
launch_catch, key_relay, key_door (heavy key you carry/throw to partner, aimed dotted arc; carrier jumps lower),
box_button / box_weight (push box onto button), elevator, hold_door (one holds button, other passes gate),
boost_ledge (jump off partner's head), lanes (colour lanes), levers + bridges.
Actions: left/right, jump, punch. Punch = launch your partner across a gap, flip a lever, throw the held key.
Benchmark = best height reached. Falling is real: no respawn-at-buddy (it would ruin the height benchmark). R restarts section.
Tab swaps which character the human drives; human takeover frames are DAgger corrections.
Design decisions the user made: buddy's mistakes SHOULD punish you ("that's how we learn the golden rule"),
keep the key throw/catch, buddy should learn "go to the marker", mechanics needing one human to operate both
characters at once (jump-punch-jump) are out. Optional scripted green "pal" that knows every puzzle and leads the first N puzzles.
User feedback so far: "eh ok"; buddy "runs away randomly", never learned to punch, can't do the key; pal also clunky at the key.

## Code (READ with the Read/Grep tools: the shell CANNOT access this folder right now)
/Users/emcphilliamy/Desktop/University_of_Illinois/Classes/CS_Assignments/CS441/finalProject/
  README.md, src/buddy_platformer/{world.py, config.py, chunks.py (puzzle templates + solution recipes),
  bot.py (scripted bot: jump Planner simulating cloned worlds, recipes, RoleAction), goals.py (current buddy),
  learn.py + features.py (older per-frame key-press learner), evaluate.py, simulate.py, play.py, render.py, logger.py}

## Current ML approach ("go to the spot" imitation, goals.py)
Human play is cut into "stops" (stood still >=12 frames, interacted, or landed on a new floor). Models:
- WHERE: pairwise scorer over candidate standable spots (+ partner's head), features = 65 context + per-candidate
  (dx/dy to me/partner, kind, nearest key/button/lever/gate/box...), + partner's intended goal. Label = next stop.
  HistGradientBoosting / forest / logreg.
- WHEN to leave: hazard model (does the stop end in 20 frames).
- WHEN to punch: classifier on context + extras (aim available, lever in reach, partner in reach).
- Execution: the scripted bot's jump planner navigates to the chosen spot.
Data: user's human sessions (~6.4k choices, 145 punch frames — small). Prior: scripted bot playing both
characters on 16 practice towers (~98k choices). Then automatic DAgger: learner plays, when stuck 15 s the
scripted bot takes over to clear the section; 4 rounds -> ~166k choices. DID NOT HELP: mean section ~6, ~80
expert takeovers per round of 16 towers, flat across rounds.

## Results so far (self-play: model drives BOTH characters, 8 tower seeds, 4 min, sections reached / best height)
idle 0/0, frame_logreg 0.8/2, frame_forest 0.1/1, frame_mlp 0/0, goal_logreg 0.9/6, goal_forest 1.2/11,
goal_boost 1.8/14, scripted bot 27.5/394. Goal >> frame models (Wilcoxon p<=0.04). Offline held-out next-spot
top-1: boost 69%, "stay" baseline 53%, random 4%. Prior self-play: both characters go stand at the key door, nobody fetches the key
(symmetric choice; partner-goal features didn't fix it).

## Constraints
- 6 days left; one student; CPU laptop (Mac). Must stay explainable for a CS441 report.
- Do NOT build a recreation of a specific existing commercial game; original mechanics in common genres are fine.
- Don't use the Chrome browser tools.
- Deliver ideas, not code edits: do NOT edit files in the project folder. Write your output where told.
