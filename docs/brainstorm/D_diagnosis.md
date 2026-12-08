# D: Why the "go to the spot" buddy is weak, and why 4 DAgger rounds were flat

Method: static code read only (nothing was run). Paths are under
`/Users/emcphilliamy/Desktop/University_of_Illinois/Classes/CS_Assignments/CS441/finalProject/src/buddy_platformer/`.
"Verified" = follows directly from the code. "Inferred" = likely, but needs a run or a look at data to confirm.

Short version: the WHERE model is not the main problem. Three things outside it cap the score at "dies in the
first puzzle": (1) the execution layer cannot turn around, so throws/levers/launches mostly cannot fire;
(2) the leave model is a miscalibrated random hazard with no "stay" option; (3) the partner-goal feature is an
oracle of the expert's future that teaches "follow your partner". DAgger was flat because it never labels a
learner state: it only adds more expert demos of the same sections.

---

## Ranked findings

### 1. The buddy cannot turn to face anything, so key throws (and often levers/launches) cannot happen (verified; hard blocker)
- `GoalBuddy.act` only ever emits: nav steps, `Action()` at the target, or `Action(punch=True)` (goals.py:568-593). There is no "face" action. Facing is whatever direction it last walked.
- The expert explicitly turns first: throw (bot.py:436-438), lever (bot.py:411-413), launch (bot.py:515-516).
- `aim_throw` returns None when the partner is more than 2 tiles behind you (world.py:465). `punch_extras` then reports aim=0 (goals.py:243), so the punch head sees "nothing to do" and never fires; if it did fire, the key is tossed the wrong way (world.py:495-496).
- In both key puzzles the key is to the LEFT of both spawns and the catcher's route goes RIGHT/up: key_door key col 5, spawns 8/11, ledges to the right (chunks.py:109-118); key_relay key col 4, spawns 6/9 (chunks.py:177-181). The grabber arrives facing left, the partner is up-right: no aim, ever, unless it wanders. This alone explains "can't do the key".
- Punch is also only considered while standing exactly on the chosen tile (goals.py:569-579), every 12 frames.
- Fix: built-in motor rule (same category as the navigator, so the "choices are learned" story holds): when at the target and about to evaluate the punch head, compute `punch_extras` for both facings; if the other facing gives a higher punch probability, tap that direction for one frame. Optionally let the punch head be evaluated when on the ground within ~1 tile of the target, not only at exact arrival.

### 2. Automatic DAgger never labels a learner state; it just appends more expert demos (verified)
- Learner frames are logged as src "goal" and discarded by the `sources=("bot",)` filter (simulate.py:127-128; goals.py:326). The state where the learner made the wrong choice gets no label.
- On takeover a fresh `ScriptedBot` runs until the whole section is cleared (simulate.py:112-125). Its first act is `begin_stage`, which for a puzzle walks both characters back to the spawn spots (bot.py:606-616) and replays the recipe from phase 0. So the only "correction" attached to a stuck state is "hop back down to spawn"; everything after is the same trajectory the prior demos already contain, on the same 16 towers and the same early sections, 4 times over. 98k -> 166k rows adds almost no new information.
- From spawn the learner faces the identical decision again and makes the identical mistake (finding 3), so there is a loop: door -> stuck 15 s -> expert -> next section -> stuck. "Mean section ~6 with ~5 takeovers per tower" means the learner itself still clears about 1.
- Runtime-only inputs are never seen in training: at runtime `pgoal` comes from the partner buddy's current target and `frames_here` from its own arrival (goals.py:531-546, 583); in every training row both come from expert play. Only labels on learner-generated frames can fix that shift.
- Fix (real DAgger): every ~30 learner frames, clone the world (`w.clone()`), let the expert play the clone for up to HORIZON frames, cut its first stop, and store (learner state, learner-side features incl. learner pgoal, expert's next stop) as a training row. Needs an expert that resumes from an arbitrary state: add a `resume()` that infers the phase by fast-forwarding phases whose finish condition already holds, instead of regathering at spawn. Cheaper alternative: takeovers of one stop only (expert picks one spot, control returns), with beta decaying per round. Also weight correction rows above demo rows.

### 3. The partner-goal feature leaks the expert's future and teaches "go where my partner goes"; plus full symmetry (verified mechanism, inferred as the cause of the key-door stand-off)
- Training `pgoal` is the partner's actual upcoming stop, read from the future of the log (goals.py:377-384). Runtime `pgoal` is the partner's current (possibly already reached) target, or the partner's position, or the model's own guess (goals.py:531-546).
- Most rows are climbing sections and gathering, where both characters go to the same place, so `abs(cx-gc-0.5)<=NEAR and r==gr` (goals.py:163-164) is a strong POSITIVE cue. The few rows where roles split (one grabs, one climbs) are outvoted. Result: both go to the door ledge.
- The role rule the expert uses is "whoever is nearer the key grabs" (bot.py:568-573). No feature states that. A tree must compare `|cx-px|` with `|cx-ox|` across mirrored layouts, which axis-aligned splits learn poorly from a few dozen instances.
- Both buddies share one model, deterministic argmax, and even the same RNG seed (goals.py:503: `seed*7+1`, no `me`), so nothing breaks ties.
- Fix: (a) add explicit features: "I am nearer to this candidate than my partner", "my distance to nearest key minus partner's", "partner already at/heading to an equivalent spot"; (b) make training pgoal match runtime: use the partner's current committed stop, not the future one, and mask it randomly (dropout) so the model does not lean on it; (c) sequential commitment at runtime: lower id decides first with pgoal=None, the other conditions on that, and build training rows the same way; (d) seed the rng with `me`.

### 4. Leaving is a miscalibrated coin flip, and "stay" is not a choice (verified)
- The leaver is a forest with `class_weight="balanced_subsample"` (goals.py:440-441, 450). Balanced weights inflate `predict_proba` for the rare class, but the runtime treats it as a calibrated hazard and samples it (goals.py:583-585). A true 3% hazard becomes tens of percent, so the buddy walks off buttons, base spots and catch spots within a second or two. This matches "runs away randomly". `LEAVE_THRESHOLD` (goals.py:487) is unused.
- Even calibrated, a sampled hazard is the wrong model: a hold ends on an event (partner through the gate), not after a random time. 50 checks at 5% each = 8% chance of holding for 10 s.
- When it does leave, `drop_here` removes every tile within 2 tiles on the same floor (goals.py:252-268, NEAR at :37), so it must go somewhere else, and nearby fine moves are impossible. The same dead zone merges stops in the labels (goals.py:205). Cases that become inexpressible: box_button A 4->3 onto the button (chunks.py:128-130), elevator top 19->18 onto the button (chunks.py:201-203), launch landing 19 -> lever spot 21 (chunks.py:221-222).
- Bot hop landings are 1-10 frame "stops", all labelled "leaving", so the leaver mostly learns `frames_here<30 => leave` (goals.py:361-367).
- Fix (biggest structural simplification): delete the leaver. Re-run the WHERE model every DECIDE_EVERY frames with the current spot kept as a candidate; label = current stop while the expert stays, next stop once it is within LEAVE_SOON of leaving. Staying is then just the top-scoring candidate, it is event-driven through the features, and DAgger relabelling (finding 2) becomes ordinary classification. Shrink NEAR to ~0.75, or exempt tiles that hold a button/lever/key/door. If the leaver is kept: no class weights, calibrate, and threshold instead of sampling.

### 5. State the expert conditions on is missing from the features (verified)
- Lever on/off is in neither context nor candidate features (features.py:159; goals.py:117). Door locked is read but unused (goals.py:119, 158; features.py:160). Bridge state only shows up as candidates appearing.
- Partner's support (on elevator / on my head / on a button) is not given; only my own support one-hot is (features.py:139-152). The elevator and boost recipes sequence on exactly that.
- No recipe-progress proxy, no absolute column or "distance to wall" of a candidate (routes are fixed zigzags per template), no "is this candidate a throw/catch spot" (would `aim_throw` succeed from here to the partner / from the partner to here), lever side is unsigned (`near()` returns abs dx, goals.py:141).
- Who holds the key IS present (features.py:148, 152), so that is not the gap.
- `N_CTX = 65` (goals.py:34) but the scalar block appears to be 61 long (11 + 5 + 9 + 2 + 24 + 10, features.py:146-168), so 4 tile-patch corner cells leak in as junk. Verify with `len(f)`.
- Fix: add lever_on, door_locked, wire powered, partner support one-hot, partner on a button, candidate col/26 and distance to each wall, signed dx to lever, aim-feasible flags per candidate (computed with `sync_world` + `aim_throw`), "I am nearer than partner" (finding 3). Set N_CTX from the real length.

### 6. Punch head: noisy positives, no lever state, inflated probabilities (verified)
- Positives are the 5 frames up to a press (goals.py:346). The expert turns to face on the frame before pressing, so up to 4 of 5 positives have extras = [0,0,0] (wrong facing): the model is taught to punch with nothing in reach.
- With no lever-on feature it cannot tell "flip it" from "already flipped"; a buddy standing by a lever re-toggles it every 30+ frames (goals.py:576), closing its own bridge.
- Same `balanced_subsample` inflation against a fixed 0.6 threshold (goals.py:440, 488). Human data has ~29 presses (145 frames / 5).
- Fix: label only the press frame (or copy the press-frame extras onto the window), add lever_on / door_locked, drop class weights and pick the threshold on held-out sections; or simplify to "punch when extras say a punch does something useful AND model agrees".

### 7. Row count hides a tiny number of real decisions; offline accuracy is optimistic (inferred)
- Rows are every 3rd frame of the same trajectory (goals.py:353). Most are mid-walk/mid-air frames whose label is "where I am about to land", which the runtime never asks (it chooses only on arrival/leave/failure, goals.py:563-590). The hard rows (standing, choose next) are a small minority and puzzle role decisions are tens of instances. Climbing rows dominate the loss.
- "Random 4%" is about 1/21, i.e. top-1 is scored on the positive plus 20 sampled negatives (goals.py:392-395). At runtime the argmax runs over every standable tile in a 17-row window (goals.py:97-100), typically 100+, many of them neighbours of the right tile with near-identical features. 69% vs a 53% "stay/nearest" baseline says the model barely beats "nearest spot".
- `chunk` is a bare chunk index (goals.py:400), not (session, chunk), and DAgger rounds replay the same towers, so held-out splits can leak near-duplicates.
- Fix: report top-1 on decision rows only, over the full candidate set, split by tower seed, per puzzle template. Weight rows 1/(rows per decision) and up-weight puzzle sections. Collapse candidates to one per surface segment plus object-anchored spots (key, button, lever-punch side, door, partner head) to remove near-duplicate negatives. Generate puzzle-heavy demo towers with jittered start positions for more distinct decisions.

### 8. Evaluation cannot see improvement (verified)
- Sections-in-4-min self-play saturates at the first puzzle: every fix to later puzzles reads as "2". Both halves must be right, so errors multiply.
- `cmd_report` keeps the latest row per (model, seed) from an append-only file (evaluate.py:236, 248): after retraining, seeds not re-run still show the old model.
- One stochastic run per seed; seed 0 is a training tower for human-trained models; all-pairs Wilcoxon with no multiple-comparison correction (evaluate.py:259-270).
- Fix: per-puzzle success table: start at each puzzle chunk (`reset_chunk`), N tries, success within T seconds, for self-play and `--with-bot` (already exists, evaluate.py:187-204). Make `--with-bot` the headline metric (it matches the real use: buddy plus a competent human). Stamp results with a model hash; Holm-correct the p-values.

### 9. Caching and stale data (verified mechanism; staleness itself unverified)
- The cache key hashes only goals.py + features.py (goals.py:597-601). `punch_extras` depends on world.py and config.py (aim_throw, punch range); changes there do not invalidate.
- Demo towers and DAgger rounds are skipped if their folder exists (simulate.py:70-72, 153-154). If world/bot/chunks changed after recording (key weight, throw arc, recipes), the prior still imitates the old game. Check file dates against the last edits; re-record if older.
- Fix: include world.py, config.py, bot.py, chunks.py, levels.py in the version hash and store it in `training_log.json` too.

### 10. Smaller label noise (verified)
- "Fly" landings are labelled as the flyer's chosen goal (goals.py:187), so the buddy targets an unreachable spot instead of standing still to be punched.
- Nav's 15-frame "wait, partner in the way" (bot.py:312) exceeds STOP_MIN=12 and creates stops at arbitrary places.
- Stops on a box have no matching candidate and are dropped (goals.py:271-284).
- `Planner(allow_push=True)` (goals.py:494) lets the buddy shove boxes by accident; the bot avoids that (bot.py:177).

---

## What I would do in 6 days (order)
1. Facing rule + lever_on/door_locked features + press-frame punch labels (findings 1, 5, 6). Half a day; unblocks key, lever, launch.
2. Replace leaver with "stay" candidate and periodic re-decision; shrink NEAR (finding 4). One day.
3. Role features, runtime-consistent pgoal, sequential commit, rng per character (finding 3). Half a day.
4. Per-puzzle evaluation harness and `--with-bot` headline (finding 8). Half a day. Do this before 5 so gains are visible.
5. True DAgger by expert relabelling in a cloned world (finding 2). One to two days; this becomes the report's centrepiece (round-by-round curve per puzzle).
6. Re-record demos, fix cache hash, decision-row weighting, honest offline metric (7, 9).
