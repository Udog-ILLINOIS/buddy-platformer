# Buddy: brainstorm synthesis v1 (2026-12-07)
Reports: A_design B_methods C_coordination D_diagnosis E_architecture F_evaluation G_teaching (.md, same folder)

## Why the buddy is bad
1. Can't turn around to throw (VERIFIED goals.py:576 + world.py:465): punches at its spot without facing
   partner; aim_throw refuses backward throws. Key spawns left, catcher right -> no throws ever.
2. Picks tiles, not actions: grab/throw/catch/push/launch aren't "stand at tile X". Bot clears 27 sections
   with the SAME planner -> the gap is deciding, not moving.
3. Fake DAgger: learner states never labeled; expert takes over and replays recipe = more expert demos.
4. No asymmetry: all features "relative to me"; bot assigns roles by "who's closer to key" (not a feature).
5. "Runs away randomly" built in: balanced leave model sampled randomly, no stay option, drop_here bans
   adjacent spots.
6. Eval censored: every tower = start, climb, key_door; no learned model has ever cleared a puzzle;
   goal_boost+bot == idle+bot. 69% offline is over 21 sampled candidates. 8 seeds can't survive correction.

## Plan: hierarchical skill buddy (learn WHAT; scripted skills do HOW)
- skills.py: goto, fetch(key), throw_to(partner, faces first), catch, stand_on(button), punch(lever),
  push(box,to), launch, boost, wait, follow. Affordance generator: 8-25 (skill,arg) candidates from objects.
- Learned pairwise scorer + hysteresis; features incl. who holds key, am-I-closer, partner's skill, gate/lever/door.
- Labels: segment logs by events + bot RoleAction logs. Real DAgger via shadow expert relabeling.
- Personal style vector; partner-intent model -> complementary role. Mistakes decision-level, fair.
- Day-1 gate: oracle skill policy clears puzzles.

## Game
Geometry-assigned roles; levers->buttons on partner side; rooms from unused grates/spikes/crumble/springs;
cut lanes+elevator; shrink rooms; juice (intent flag, sound, emotes); ping key, "?" when unsure, lesson toasts,
report card, before/after replay.

## Experiments
Per-puzzle success from saved starts, scripted partner, both roles, 30 held-out towers.
E1 frame vs spot vs skill; E2 prior/you/prior+you + learning curve; E3 DAgger fake vs real; E4 ablations;
E5 blinded single-subject crossover. McNemar/Wilcoxon, Holm, bootstrap CIs.

## Schedule
Tue skills+facing+oracle gate+benchmark | Wed learned scorer, roles, real DAgger | Thu game rooms/juice/ping |
Fri you play 60-80 min, fine-tune | Sat eval runs | Sun report + video

## v2 changes after round 2 (H_redteam, I_rooms, J_spec)
- Schedule was ~8-10 days of work. Cut to a 3-day core:
  1. per-room benchmark (fresh World + reset_chunk(k), start jitter, both seats, mirrored)
  2. facing fix (~8 lines) + "stay" candidate + hysteresis (kills "runs away")
  3. action candidates (fetch key / throw to partner / punch lever / stand on button) inside the EXISTING scorer
     instead of a whole new skills.py; seat swap per room
  4. real DAgger only if time: shadow bot needs a guard (it calls reset_chunk on the live world)
- Honest framing: only ~10 room templates, so "held-out towers" aren't held out. Use generalisation tests:
  mirrored rooms, leave-one-room-out, and "teach a NEW room in k demos" learning curve (strong ML story).
- Keep the role-learning problem: don't let geometry decide roles in every room (some rooms ambiguous on purpose).
- Golden rule vs "fine-tuned = better": measure "plays like you" (imitation fidelity incl. your mistakes)
  separately from task success. "?" when unsure must not freeze the buddy (no punishment-free waiting).
- Rooms: 6 new paste-ready rooms in I_rooms.md (bot clears all, plain and mirrored); cut lanes/elevator/launch/box_weight.
  Sim change: spikes in puzzle rooms restart the section.
- Human data is thin (one ~35 min session, 87% one seat): the user's Fri session must swap seats.
