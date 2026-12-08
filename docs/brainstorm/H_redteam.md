# H. Red-team of PLAN.md (2026-12-07)

Method: read BRIEF, PLAN, reports A-G; read bot.py, simulate.py, evaluate.py, logger.py and parts of
world.py, chunks.py, goals.py, play.py; read `data/results/selfplay.jsonl`, `data/prior/*/training_log.json`
and scanned the human session logs. Nothing was run in the sim and nothing was edited.
"Verified" = read in code or data. "Inferred" = my reasoning, needs a run.

## Verdict

The diagnosis is right. The plan is about twice what fits. Tuesday breaks first, and three plan items
quietly remove the ML problem the report is supposed to be about. The largest thing every report missed:
**there are only 10 hand-made rooms, so "30 held-out towers" is not held-out and the skill chooser can
memorise the recipes.** Fix the framing and the experiment around that and the project gets both smaller
and stronger.

## New facts from code and data (all verified)

1. **Human data in the current game is one session.** Of 7 session folders, only `20261207-093333`
   (34.7 min, reached section 14) and `20261207-105609` (1 min) are tower play; the four Dec 6 sessions
   never leave chunk 0 (older game). Rough event counts across everything: about 23 throws, 26 pickups,
   3 door unlocks, 9 lever flips, 11 punch hits. The human was in the blue seat for 87% of frames. Three
   room types (box_weight, lanes, launch_catch) come after section 14 in every tower, so the human has
   probably never demonstrated them.
2. **Rooms are templates.** `build_tower` uses `TEACH_ORDER` for the first 10 puzzles of every seed, then
   samples the same 10; the only variation is a 50% mirror (chunks.py:299-411). Train towers and test
   towers contain identical rooms.
3. **The scripted expert is not perfect.** Prior logs: seed 108 stopped at stage 13, seed 110 at stage 3
   (the other 14 reached 30). Any "scripted partner" ceiling is below 100% and must be measured.
4. **Runs with a scripted partner are slow when the buddy is stuck.** 4-minute wall times: scripted 141 s
   mean; `idle+bot` 210 s mean, 796 s max; `frame_forest+bot` 471 s mean. Likely cause (inferred): for the
   character it does not control, `RoleAction.step` still calls `nav.step`, which runs the full `Planner`
   search (up to about 45 candidates x 170 simulated frames) every 15 frames and throws the result away.
   The machine has 10 cores.
5. **A shadow `ScriptedBot` can reset the real world.** On every third failed phase it calls
   `w.reset_chunk(self.stage)` on the world it was given (bot.py, `act`, failure branch). A shadow expert
   attached to a learner run would teleport the learners back to spawn.
6. **`ScriptedBot(control=())` cannot re-cast roles.** `follow_lead` returns unless exactly one character
   is human. Roles are fixed at gather time by "who is nearer the key". If the learner takes the other
   role, every shadow label after that is for the wrong character.
7. **No expert resume.** `begin_stage` always walks both characters back to spawn and starts at phase 0.
   "Expert relabels a learner state in a cloned world" needs a phase-inference function that does not exist.
8. **`reset_chunk` restores players, boxes and keys only.** Levers, crumble tiles, platforms and locks keep
   their state. A "saved puzzle start" made by `reset_chunk` on a fresh world is clean; one made mid-run is not.
9. **`goto` has no route.** Recipes carry hand-written zigzag waypoints (for example boost_ledge:
   `(16,11),(21,9),(14,7),(4,5)`). `Planner.plan` finds one jump; `Nav.detour` is a greedy "closer in
   |dc| + 2.5|dr|" hop that a zigzag defeats. Filler climbs use generator-supplied `paths`.
10. Logs store the full state before every step plus events (`throw`, `pickup`, `lever`, `button`,
    `punch_hit`, `unlock`, `teleport`, `boost`). Skill labels can be cut from logged states and events
    with no re-simulation.

## 1. Is the 6-day schedule realistic? What breaks first?

No. Summing the reports' own estimates: E's skills build is "2 days if the oracle passes on day 1", D's real
DAgger is "1 to 2 days", A's minimum rooms 6 h plus sound 2 h, C's ping 5 to 6 h, F's human study 2 h of
play plus tooling, then about 1,000 evaluation runs and a report with video in one day. That is 8 to 10
working days with zero slack.

Order of failure:
- **Tuesday (first to break).** Four deliverables, and the oracle gate hides the hardest one: routing
  (fact 9). The oracle will stall on long `goto`s, and the natural fix (a route table mined from bot demos)
  is the recipe waypoints coming in by the back door. Expect Tuesday to end with the oracle clearing the
  short rooms only.
- **Wednesday.** Real DAgger depends on facts 5, 6, 7. Each is a bug hunt in emergent behaviour.
- **Thursday.** New rooms need recipes the bot can execute (it already sticks on 2 of 16 towers), then
  re-recorded demos and a retrain. Putting room changes after the learner means doing Wednesday twice.
- **Friday** is the only human data collection for the new system. If the buddy is not playable Thursday
  night, E2 and E5 have no data.
- **Sunday.** A CS441 report with figures and a video is more than one day.

The bottleneck is not code volume. Only the student can see the game; every behavioural bug costs a
watch-replay-describe loop. Plan for about 3 real fixes per day.

Changes: freeze `world.py`, `config.py` and room geometry by Tuesday night (render-only juice is safe any
time). Move writing to start Friday. Drop from the plan now: style vector, learned partner-intent model,
new rooms beyond a reorder, report card, before/after replay, blinded crossover (keep a 20-minute
unblinded version), training-seed robustness, Holm over more than 4 planned tests.

## 2. Does a skill buddy still count as "learned from the player"?

Two separate honesty problems.

**(a) Scripted execution.** This one is fine if disclosed. Print a table: scripted = physics planner,
skill executors, affordance list, any route table; learned = which (skill, argument) to commit to, when to
switch, which role to take. Hierarchical imitation with scripted low-level controllers is standard. The
existing ladder (per-frame keys 0.8, spots 1.8, skills ?) is an inductive-bias experiment with the same
data and the same learners, which is a good CS441 point: representation mattered more than model class.

**(b) The ML may be trivial, and it is mostly not the player's.** 10 rooms x about 6 phases x 2 roles is
roughly 120 distinct decisions. With features like "objects present, who holds the key, my last skill", a
tree memorises the recipes; offline accuracy near 100% on "held-out towers" would be a lookup table, and a
grader can see that. And with one 35-minute session mostly in one seat (fact 1), the behaviour comes from
the scripted prior. Also note the seat problem: imitation teaches the buddy to do what you do, but it
plays the seat you are not in. Only Tab takeovers and pings are labels in the buddy's seat.

Framing that is honest and strong:
- Claim: "Buddy learns co-op puzzle procedures from demonstrations, and from the player specifically for
  rooms and habits the prior does not cover." Not "Buddy learned to play from me".
- Make generalisation the test, since memorisation is free: (i) train on unmirrored rooms, test mirrored;
  (ii) leave-one-room-type-out (for example hold out key_relay, keep key_door and launch_catch);
  (iii) jittered start states and both seats.
- **Headline experiment: teach a held-out room.** Remove one or two room types from the prior entirely.
  The player demonstrates that room k = 1, 2, 4, 8 times (taking each seat on alternate attempts). Plot
  solve rate with a scripted partner against k, for you-only, prior-without-room, and prior+you. This is
  the only experiment where the player's data is necessary, it needs minutes of play, and it is the
  game's fantasy as well.
- Report the share of decisions where prior and prior+you differ, and held-out likelihood of the
  player's own choices under each. That is the personalisation evidence.
- Keep the fake-DAgger null with its diagnosis (no learner state was ever labelled). It is a real finding.

## 3. Contradictions

With each other:
1. **Geometry-assigned roles (A) vs learned roles (C, E) vs ablation E4.** If colour tiles decide who
   fetches, the symmetry problem is designed away, the "no relative-distance features" ablation shows
   nothing, and the intent model has no job. Also, `lanes` is the only room that already uses fixed
   blue/orange roles and the plan cuts it. Pick one: keep rooms symmetric and learn the role (my
   recommendation; it is the ML content), or use geometry in the first tutorial room only.
2. **"Buddy's punch is never required; levers become buttons" (A) vs skills.** The rule existed because
   145 punch frames cannot train a punch model. With a scripted `throw_to`/`punch(lever)` skill that
   reason is gone. Keeping the rule means the buddy never throws, which fixes the roles again (item 1).
3. **Style vector with sampled patience and temperature (E) vs hysteresis and no sampled leaver (C, D).**
   Sampled departures are exactly what the user called "runs away randomly". Five style numbers from one
   session cannot be validated.
4. **Hypothesis "prior+you clears more than prior" (F) vs the golden-rule design.** If the buddy copies a
   sloppy player, prior+you should clear less. Decide before running: competence and fidelity-to-you
   are two metrics, and the design goal predicts they can move in opposite directions.
5. **Ping labels are tiles; the learner chooses skills.** A ping must map to (skill, object) or it trains
   nothing in the new model.
6. **Room changes vs comparable numbers.** Cutting or shrinking rooms changes every tower, so the existing
   table (scripted 27.5 / 394, goal_boost 1.8 / 14) must be rerun before it can sit next to new results.

With the user's decisions:
7. **"?" then wait for a ping, lesson toasts, follow-by-default** soften or remove mistakes. A buddy that
   asks never punishes, and a stall is the worst outcome by A's own rule. Show "?" but act after about
   1 second.
8. **A's "Call for it"** (your punch makes the partner throw) is one human operating both characters. It
   is not in PLAN.md; keep it out. The ping is acceptable (the user asked for "go to the marker"), but a
   hold-to-slow-time menu is close to the line; a single tap is safer.
9. **Headline metric.** The user's benchmark is best height. Per-puzzle success from saved starts is the
   right diagnostic, but height in real human play must stay in the report as the outcome.
10. No report proposes respawn-at-buddy. Note that fact 5 (expert `reset_chunk`) and E's "stuck 15 s, reset"
    are teleports inside training runs: fine for data, never in play or in reported scores.
11. Key throw/catch is kept by everyone. A's rework replaces `key_door` as first room; that is a reorder,
    not a removal.

## 4. Hidden risks in the code

- **Pseudo-replication (fact 2).** From `reset_chunk` starts a deterministic policy has two outcomes per
  room type (plain, mirrored). 30 towers x 10 rooms is not 300 samples. Use starts captured as the pair
  arrives from the climb below (these do vary by tower), or jitter spawn, and treat room type x mirror x
  seat as the unit, or towers for whole-run metrics. McNemar over instances would badly overstate n.
- **Role assignment in shadow labels (fact 6)** and **live reset (fact 5)**. Either give the shadow its own
  cloned world and a `no_reset` flag, or skip automatic DAgger.
- **Expert ceiling (fact 3).** Drop room instances where bot+bot fails, and report how many.
- **Eval compute (fact 4).** F's roughly 1,000 4-minute runs at 140 to 800 s each is 40 to 200 CPU-hours.
  Skip planning for uncontrolled characters (use `at_target` only), cap per-room attempts at about 40 s of
  sim, and budget about 200 attempts per condition. Time one condition on Tuesday.
- **Saved starts (fact 8).** Always build from a fresh `World` plus `reset_chunk(k)` and set
  `ScriptedBot.stage = k` (as `dagger_run` does). Never reuse a world.
- **Determinism.** The sim is deterministic (spike RNG is seeded by seed:frame:player). But `cmd_demos`,
  `cmd_pair`, `cmd_dagger` build `World(lv)` without the seed, both buddies share one RNG seed
  (goals.py:503), in-play retraining swaps models on wall-clock time, and `selfplay.jsonl` keeps "latest
  row wins" with no model hash. Stamp rows with model and code hashes.
- **Stale caches** (D finding 9): the cache key ignores world.py, bot.py, chunks.py. Re-recording the bot
  prior is cheap (16 towers at about 150 s each, minutes on 10 cores), so re-record after every freeze.
- **Old sessions.** The four Dec 6 sessions are a different level. Exclude them explicitly.
- **Training time** is not a risk (boosting on 166k rows already trains during play).
- **Segmenter.** Cut skills from logged states and `ev`, not by re-simulating; replays desync as soon as
  physics or rooms change.

## 5. Minimum viable version (3 working days)

Do not write a new `skills.py` stack with its own trainer, DAgger and play hook. Extend the existing
scorer so every step is an ablation row and `goal_dataset`, `GoalTrainer` and `play.py` are reused.

Day 1: measure and unblock.
- Per-room harness: fresh world, start at room k, scripted partner, both seats, mirrored and not, varied
  starts, 40 s limit. Skip planning for the uncontrolled character. Record bot+bot ceiling and idle floor.
- Two oracle tests, about an hour each, which settle patch-versus-rewrite with data: feed `GoalBuddy` the
  expert's next stop as its target (oracle WHERE), with and without a facing rule. If rooms clear, the spot
  abstraction is enough for those rooms.
- Facing rule; current spot as a "stay" candidate with a margin; delete the sampled leaver.

Day 2: action candidates.
- Add object-anchored candidates to the same pairwise scorer: grab(key), throw (face, wait for aim),
  press(lever), push(box to button), launch(partner), stay. Each executes through the existing
  `RoleAction`. Labels from logged events. Delete the punch head.
- Role features: my distance minus partner's distance to key/lever/box, who holds the key, partner's
  current candidate; give each buddy its own RNG seed.
- Re-record the prior, retrain, per-room table. Draw the buddy's target flag and reorder `TEACH_ORDER` so
  an anchor room (hold_door or boost_ledge) comes first. No new rooms.

Day 3: player data, experiments, writing.
- Play 45 minutes; the game swaps your seat at each new room so both seats get demonstrated. Include k
  demonstrations of one room held out of the prior.
- Run: (E1) ladder frame, spot, spot + facing/stay, + action candidates, + role features, three learners
  on the final step, per-room solve rate with scripted partner; (E2) held-out-room teaching curve; (E3)
  fake-DAgger null with on-policy disagreement. Paired tests over room x mirror x seat cells, at most 4
  planned comparisons, bootstrap CIs.

A good report from this: all learned models currently clear 0 of 10 room types even with a perfect
partner. Going to k of 10 with a step-by-step attribution, an honest table of scripted versus learned, a
mirror/held-out-room generalisation result, a few-shot teaching curve, and a diagnosed negative result is
a complete applied-ML story even if k is 4. Human-play best height before and after is the closing figure.

## 6. Bigger levers the reports missed

1. **Teach-a-held-out-room** as both the headline experiment and the core game loop (section 2). G's
   "watch me, then your turn" is close but was ranked 14th and not tied to the prior or to an experiment.
2. **Automatic seat swap per room or per restart.** Solves the seat problem without anyone operating both
   characters at once, doubles the useful labels per minute, and costs a few lines in `play.py`.
3. **Oracle-WHERE test on the existing buddy** before any rewrite. One hour, and it decides the architecture.
4. **Template pseudo-replication.** It changes the statistics, the meaning of "held-out", and the honest
   wording of every claim.
5. **Stop planning for the uncontrolled character.** Probably the largest single speed-up for evaluation,
   and it may also remove stutter when playing with the pal.
6. **Collect player data on Wednesday, not Friday.** Logs are state-based, so data recorded with any buddy
   stays usable after the learner changes, as long as rooms and physics are frozen first.
