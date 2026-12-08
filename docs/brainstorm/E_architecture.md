# E. Buddy architecture: learned skill chooser over scripted skills

Read: BRIEF.md, chunks.py, bot.py, goals.py, agents.py, logger.py, top of world.py.
Not read: evaluate.py, simulate.py, play.py, features.py, the rest of world.py. Anything about those
files below is an assumption and is marked "check".
All performance numbers for new designs are my guesses, not measurements.

## 1. Why the current buddy is stuck (from the code)

1. **The action space cannot express the puzzles.** `GoalBuddy` chooses a tile to stand on. But six of
   the eleven `RoleAction` kinds are not "stand at a tile": `grab`, `throw`, `catch`, `push`, `launch`,
   `fly`. They are folded into "go somewhere" plus a separate punch classifier trained on 145 positive
   frames. So the buddy can walk to the key door but has no way to decide "I am the thrower".
2. **The choice is symmetric.** Both characters see near-identical context and score the same spot
   highest. `pgoal` (partner's target tile) is a weak tie-breaker; the scripted bot breaks the tie
   with one line in `ScriptedBot.assign_roles` (who is closer to the key / first spot).
3. **The state is not Markov at tile level.** "Hold the button until the pusher is back" and "I
   already threw" depend on what just happened. There are no history features.
4. **DAgger added data, not information.** Takeover only starts after 15 s stuck, and its labels are
   again "next stop", so rounds 1-4 add more ambiguous labels of the same kind. Flat results fit that.
5. **Hundreds of candidates, one positive.** 69% top-1 against a 53% "stay" baseline means the model
   is right mostly when the answer is "don't move".

The scripted bot reaches 27.5 sections with the same `Planner`/`Nav`. So motor control is fine; the
gap is entirely in *what to do*, and the fix is to learn at the level the game is actually played at.

## 2. Option A (recommended): learned skill policy + learned partner-intent + learned style

### What is scripted
The skill executors, which already exist as `RoleAction.step` branches plus `Nav`/`Planner`:

| Skill | Argument (from world objects, never from the recipe) | Existing executor |
|---|---|---|
| `goto` | a surface (one per platform span, not per tile) or a button | `Nav` |
| `advance` | none: head for this section's exit / climb | filler `paths`, `Nav(climb=True)` |
| `grab` | key id | `RoleAction "grab"` |
| `throw` | none (to partner) | `"throw"` |
| `catch` | none | `"catch"` |
| `lever` | lever id (facing derived from which side I stand) | `"lever"` |
| `push` | box id + button id | `"push"` |
| `launch` | direction ±1 | `"launch"` |
| `fly` | none: steer to the nearest surface in flight direction | `"fly"` |
| `boost` | surface above partner | `"boost"` |
| `wait` | none: stay put (covers `hold`, `base`, standing on a button) | `"hold"` |
| `follow` | none: go next to partner | `Nav` to partner's surface |
| `enter` | door id | `"enter"` |

Also scripted: the **affordance generator** that lists legal (skill, arg) candidates from the state
(key exists and is free -> `grab`; I hold a key -> `throw`; partner within punch range on my floor
-> `launch ±1`; etc.). Typical count: 8-25 candidates instead of several hundred tiles.

### What is learned (three models, all sklearn, all explainable)
1. **Skill policy** `pi(skill,arg | state, history, partner intent)`: same pairwise-scorer design as
   `GoalModel.scorer` (context + per-candidate features, label = the one taken). New features that
   target the diagnosed failures:
   - relative: `my_dist_to_obj - partner_dist_to_obj`, `I am higher than partner`, `I hold key`,
     `partner holds key` (breaks symmetry the way `assign_roles` does, but learned);
   - history: one-hot of my last finished skill, partner's last finished skill, frames since;
   - partner intent: one-hot of partner's current skill and `same skill & same arg as partner`;
   - cheap precondition flags: `aim_throw is not None`, gate open, button pressed, candidate surface
     reachable in one `Planner.plan` (cached).
2. **Partner-intent model** `P(partner skill | state)` personalised to the player. In self-play the
   other buddy just reports its skill (as `GoalBuddy.partner` does now). With a human it is the same
   scorer run from the human's side, trained with the human's sessions weighted up. This is the piece
   that makes the buddy *complement* you instead of copying you: if you always grab the key, it
   predicts `grab` for you and its own policy, conditioned on that, picks `goto`/`catch`.
3. **Style vector** (5 numbers, fitted per player by simple estimators, bot prior as default):
   - `pace`: lognormal fit of the pause between a skill ending and the next movement -> reaction lag;
   - `patience`: hazard of abandoning `wait`/`catch` while the partner is not done (reuse the
     `leaver` model, restricted to passive skills);
   - `risk`: share of throws taken with `aim_throw is None`, and of jumps landing < 6 px from an
     edge -> P(throw without a clear shot), planner takes first plan vs. widest-margin plan;
   - `punch_happy`: punch rate per second when the partner is in reach and no candidate needs a punch;
   - `lead`: P(takes the active role | symmetric start) -> feeds the intent prior.
   Plus a sampling temperature on the skill policy, calibrated so the policy's entropy on held-out
   human choices matches the human's.

Five numbers are identifiable from ten minutes of play; 5000 tree splits are not. That is the honest
answer to "the human data is tiny" and it is a clean report point.

### Segmenting logs into skill labels (one code path for human and bot data)
Logs replay exactly (`logger.py`: state before step, both actions, `src`, `ev`). Replay each session
in a `World`, detect terminating events per character, and label the frames *since that character's
previous event* with the skill that the event completes (hindsight labelling):

| Event at frame t (detected from replayed state) | Segment label |
|---|---|
| `holding` becomes a key that was on the ground | `grab(key)` |
| punch pressed while holding; key leaves hand | `throw` |
| `holding` becomes a key that was airborne / just thrown by partner | `catch` |
| punch and a lever's `on` flips | `lever(id)` |
| punch and partner gets `kb_vx` | `launch(dir)`; the partner's airborne span is `fly` |
| a box moved > 1 tile while I was adjacent at its level | `push(box, nearest button at rest)` |
| `support == "player{o}"` then land higher | `boost(surface)` |
| `tele_lock` set | `enter(door)` |
| stood >= 45 frames on a button, or under a partner, or anywhere while partner was active | `wait` |
| landed and stopped within 2 tiles of partner, partner arrived first | `follow` |
| left the section upward | `advance` |
| any other stop (`stops_from_track`) | `goto(surface)` |

One training example per decision point (the first frame of each segment) plus a few subsampled
frames inside it, so the policy also learns to *keep* a skill.

**Validation of the segmenter (report number):** on bot sessions the truth is known: re-run
`ScriptedBot` on the same seeds and record `bot.actions[pid].kind` per frame. Report agreement and a
confusion matrix. This also catches segmenter bugs before any model is trained.

### Data
- Bot prior: the 16 practice towers, relabelled (about 16 x 27 sections x ~6 skills x 2 characters,
  roughly 5k decision points, plus in-segment frames).
- Human: existing sessions; expect only a few hundred decision points. Used with `you_weight` (the
  existing `merge_weighted`) for the policy and intent model, and alone for the style vector.
- Skill-level DAgger: learner self-plays; a **shadow** `ScriptedBot(world, control=())` (both roles
  lenient, so it only tracks phase by outcomes) supplies the expert skill at every learner-visited
  state. No takeover needed, so labels cover exactly the states where the learner goes wrong. Risk:
  lenient phase tracking may lose sync when the learner goes far off recipe. Mitigation: if the
  section is stuck 15 s, call `reset_chunk` and continue; drop frames where the shadow bot is in
  `gathering` or has `failed`.

### Expected self-play result (guess)
- Oracle check first: skill executor driven by recipe labels should land near the scripted 27.5. If
  it does not, the bug is in executors/affordances, not in learning.
- Learned policy, bot prior only: I would expect 8-15 sections. Skill choice per chunk is close to a
  deterministic function of (object configuration, history), which trees fit well; the losses will
  come from `goto` arguments on long routes and from desync between the two characters.
- After 2-3 shadow-DAgger rounds: 12-20. Not expected to match scripted.
- Honest failure case: `goto` routing. `Planner` plans one jump; the recipes carry hand-written
  waypoint lists because of that. See build step 3 for the fix.

### How it makes human-like mistakes that punish you
Mistakes happen at the decision level and are executed with competent motor control, so they read as
"my partner made a bad call", not as jitter:
- low `patience` -> steps off the button while you are under the gate, or leaves the catch spot;
- high `risk` -> throws the key before you are in place; it falls and someone has to refetch it;
- high `punch_happy` -> punches you off a ledge when you stand close;
- `lead` mismatch -> both go for the key, or both wait;
- temperature -> occasionally picks the second-best skill, at the rate you do.
Because these are fitted to the player, a careless player gets a careless buddy. That is the golden
rule mechanic the user asked for, and it is measurable (section 5).

### Cost
About 2 days if the oracle check passes on day 1. Biggest risks: routing for `goto`, shadow-bot sync.

## 3. Alternatives

### B. Learned role choice inside recipes
- Learned: who is A/B (binary), when to give up and reset, plus the style vector.
- Scripted: everything else, including the recipe itself.
- Data/labels: one label per puzzle (which character performed the first non-passive recipe action);
  a few hundred from bot play, tens from the human.
- Self-play: about the scripted 27.5, because it is the scripted bot.
- Mistakes: only style-driven ones (impatience, early throws, stray punches).
- Report: thin. A binary classifier with tens of human labels cannot carry a model comparison, and a
  grader will see that the recipe does the work.
- Build: half a day.
- Verdict: do not ship as "the buddy". Keep it as the **oracle upper bound** row in the results
  table, and as the optional green pal, which it already is.

### C. Learned residual on the scripted bot
- Learned: per-frame override, P(human's action differs from bot's action | state) and the replacement.
- Scripted: base behaviour.
- Data/labels: run the bot in shadow on human sessions, label = disagreement. Per-frame key labels.
- Self-play: near scripted when the residual is small; degrades as it grows.
- Mistakes: frame-level noise. This is the "runs away randomly" feel the user already disliked.
- Report: weak. The brief's own results show frame-level models learn nothing here (0-0.8 sections),
  and "bot + noise" is hard to defend as learned behaviour.
- Build: one day.
- Verdict: reject. Its one good idea (timing residuals) is already inside A's style vector.

### D. Preference-learned reward + planner search
- Learned: linear reward over outcome features (height gained, key progress, gates opened, distance
  to partner, time), fitted from choices by a conditional-logit / Bradley-Terry model: the human's
  chosen skill beats the unchosen candidates.
- Scripted: skills, plus a joint search over skill sequences in cloned worlds.
- Data/labels: same segmentation as A.
- Self-play: could generalise to unseen puzzles, which A cannot. But each skill rollout is hundreds
  of frames with nested `Planner.simulate` clones, for two characters, with a branching factor of
  10-25. Not real-time on a laptop without a lot of pruning work.
- Mistakes: via reward weights (a player who undervalues waiting). Elegant but indirect.
- Report: strongest in theory (interpretable weights), highest risk in practice.
- Build: 4+ days. Does not fit.
- Verdict: reject as the main design. Steal the cheap part: precondition/outcome flags as candidate
  features in A, and mention D as future work.

### Comparison

| | A skills | B roles | C residual | D reward+search |
|---|---|---|---|---|
| Competence (guess) | 12-20 sections | ~27 | ~20-27 | unknown |
| Share of behaviour learned | high | very low | low | high |
| Fits 2 days | yes, with risk | yes | yes | no |
| Report strength | strong | weak | weak | strong but risky |
| Human-like mistakes | decision-level | style only | jitter | via weights |

**Pick A. Keep B as the oracle row and the safety net.**

## 4. Build plan (new file `skills.py`; small hooks elsewhere)

Day 1 morning: executor and oracle
1. `skills.py: affordances(w, me) -> list[(skill, arg)]`. Objects from the live `World`
   (`w.items`, `w.switches`, `w.boxes`, `w.platforms`, `w.locks`, teleporters). Surfaces: collapse
   `SpotSpace.candidates` tiles with `bot.surface_span` to one candidate per span.
2. `skills.py: make_action(skill, arg, w, me) -> RoleAction`. Build the spec tuple that `RoleAction`
   expects (`("grab",)`, `("lever", spot, facing)`, `("push", (col,row), d)`, ...) and reuse
   `RoleAction.step(w, planner, {"chunk": p.chunk})`. New small executors only for `advance`,
   `follow`, `wait`.
3. `skills.py: Router`. Surface graph per chunk template (mirror-normalised): edges = every
   surface-to-surface landing observed in bot and human logs. `route(w, me, surface) -> [Target]`
   is a shortest path fed to `Nav`; fall back to `Nav.detour`. This is a map mined from
   demonstrations, not the recipe, and it removes the single-jump limit of `Planner`.
4. `skills.py: SkillBuddy(Buddy)` with a pluggable `policy`. Loop: if the current `RoleAction` is
   `finished`/`failed`, or the patience hazard fires, or every 30 frames a re-check finds a candidate
   scoring well above the current one, choose again. Keep `GoalBuddy`'s `banned` idea for unreachable
   arguments.
5. `skills.py: OraclePolicy`: reads the shadow `ScriptedBot`'s `actions[pid]` and maps it onto the
   nearest affordance. Run through the existing self-play evaluation (check: `evaluate.py` /
   `simulate.py` entry points). **Gate: must reach roughly 20+ sections. If not, fix before going on.**

Day 1 afternoon: labels and first model
6. `skills.py: segment_session(path) -> list[Segment]` (the event table in section 2), built on
   replay. Check what `ev` already records in `world.py`; if throws/lever flips/pickups are there,
   use them instead of state diffs.
7. `skills.py: validate_segmenter(seeds)`: agreement against `ScriptedBot.actions` labels.
8. `skills.py: skill_features(w, me, cands, hist, partner_skill)` and `skill_dataset(paths, sources)`
   mirroring `goals.goal_dataset` (returns `X, y, group, chunk`), with `cached_...` wrapper.
9. `skills.py: SkillModel` (`fit`, `score`, `blob`, `from_blob`) reusing `goals.make_scorer`
   for logreg / forest / boost. `LearnedPolicy(model, style)`.

Day 2 morning: coordination, DAgger, style
10. `SkillBuddy.partner_skill()`: other `SkillBuddy` reports directly; for a human, argmax of the
    intent model from their side, overridden by hard evidence (they hold the key, they stand on a
    button), the same idea as `ScriptedBot.follow_lead`.
11. `skills.py: shadow_dagger(model, seeds, rounds)`: self-play with shadow expert labels, aggregate,
    refit. Log sections per round.
12. `skills.py: fit_style(paths, source) -> Style` and its use in `SkillBuddy` (lag, patience hazard,
    risky throw, stray punch, temperature). `Style.bot_default()` for the prior.

Day 2 afternoon: integration and experiments
13. Hook into `play.py` (check): `--buddy skill`; retrain in the child process via a `SkillTrainer`
    copied from `GoalTrainer`; Tab takeover frames get `you_weight`.
14. Stuck behaviour in real play: after 8 s without progress the buddy switches to `follow` and shows
    a "?" bubble (reuse the `say()` path). Reads as a confused partner rather than a broken one.
15. Run the experiment grid (section 5). Raise seeds from 8 to 16 if runtime allows.

Cut order if time runs short: drop the personalised intent model (use hard evidence only), then
DAgger rounds beyond 1, then `risk`. Never cut the oracle check or segmenter validation.

## 5. Report experiments this enables

**Headline figure: abstraction level vs. competence.** Same data source, same learners, three action
abstractions: per-frame keys (0.8) -> next spot (1.8) -> skill (new) -> oracle skills (B) -> scripted
(27.5). Paired by tower seed, Wilcoxon signed-rank, Holm correction across the comparisons.

**Model comparison:** logreg vs forest vs boost on the skill scorer. Offline: top-1 and top-3 skill
accuracy, grouped split by tower seed, against "repeat last skill" and "most common skill for this
object set" baselines. Also leave-one-puzzle-type-out, which will probably be poor; report it
honestly as the limit of imitation. Online: sections reached and best height in self-play.

**Ablations (each removes one diagnosed fix):**
1. no relative-distance features (expect the both-at-the-door failure to return);
2. no history features;
3. no partner-intent features;
4. bot prior only / + human weighted / human only;
5. BC vs shadow-DAgger rounds 1-3 (learning curve; contrast with the flat takeover-DAgger curve);
6. router off (single-jump `Nav` only).

**Cross-play (the metric that matches the actual game):** learned buddy on one character, scripted
bot on the other as a stand-in human. Self-play flatters or punishes symmetric quirks; cross-play
shows whether the buddy can partner someone who knows what to do.

**Personalisation and mistakes:**
- held-out log-likelihood of the human's skill choices and wait times under prior style vs. fitted
  style (does the 5-number vector make the buddy more like *this* player?);
- temperature / style sweep: sections reached vs. divergence from the human's timing distributions:
  a competence vs. human-likeness curve;
- mistake census in cross-play: early button releases, dropped throws, stray punches per section,
  under bot style vs. the player's fitted style.
With one player these are descriptive; say so. If a second person can play 10 minutes, a two-player
style contrast becomes possible.

**Segmenter validation:** agreement and confusion matrix against scripted-bot ground truth.

## 6. Open points to check before building
- `ev` contents in `world.py` (may make the segmenter much shorter).
- That `ScriptedBot(world, control=())` tracks phases sensibly when neither character is its own.
- Self-play harness entry point and whether it can attach a shadow bot (`evaluate.py`/`simulate.py`).
- `World.clone()` cost: the affordance reachability flag calls `Planner.plan`; cache per surface
  pair and refresh only when switches/locks change.
