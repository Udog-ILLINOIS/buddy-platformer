# B. Methods: learning Buddy from minutes of human play + a scripted-expert prior

Scope: literature scan, diagnosis of the plateau, and 5 ranked methods (plus a required "step 0" and a
"do not try" list) for the 6 days left. Nothing in the project was edited.

Sources of evidence used here:
- Code read: `goals.py`, `evaluate.py`, plus the parts of `bot.py`, `chunks.py`, `features.py`, `simulate.py`
  they depend on.
- Data read: `data/results/selfplay.jsonl` (per-seed results).
- Papers: those marked [S] were confirmed by a web search this session (abstract-level only, I did not
  read full texts); those marked [M] are cited from memory, so check the link and the exact claim before
  quoting them in the report.

---

## 0. The single most important finding (from the results file, not the literature)

Every tower starts `start, climb, key_door, climb, box_button, ...` (checked seeds 0, 1, 100). In
`selfplay.jsonl`:

| model | max_chunk per seed (8 seeds) | puzzles cleared |
|---|---|---|
| goal_boost | 2,2,2,2,2,1,1,2 | 0 on every seed |
| goal_forest | 0,2,2,2,1,1,1,1 | 0 |
| goal_logreg | 0,1,1,1,1,1,1,1 | 0 |
| frame_* | 0 or 1 | 0 |
| any model `+bot` (scripted bot plays blue) | 2 on every seed, **including `idle+bot`** | 0 |
| scripted | 22-29 | 10-14 |

So:
1. **No learned model has ever cleared a puzzle.** All of them stop at chunk 2, which is `key_door`, the
   first puzzle of every tower. "goal >> frame, p<=0.04" is a real result, but it measures "climbs one
   filler section" versus "does not".
2. **The benchmark is a serial chain, so it is censored by its first link.** Best height = the first puzzle
   the model cannot do. A model that became competent at 8 of 10 puzzle types but not `key_door` would
   score exactly the same as today. This alone can make DAgger rounds look flat.
3. **The `+bot` pairing has no resolution.** `goal_boost+bot` equals `idle+bot` (2 on all 8 seeds). So
   the buddy also fails `key_door` with a perfect partner; the failure is not only the symmetric
   self-play deadlock.
4. With all values tied at 2, Wilcoxon has nothing to rank. With 8 seeds the smallest possible two-sided
   p is 2/256 = 0.008, and ties remove pairs.

Consequence: before any new method, the measuring stick has to change (Step 0 below). Otherwise a method
that works will still read as "flat".

---

## 1. What the literature says (short, by topic)

### 1.1 Behaviour cloning pitfalls
- **Compounding error / covariate shift.** BC error grows as O(eps T^2) because the learner's own mistakes
  take it to states the expert never visited; DAgger-style interaction reduces it to O(eps T).
  Ross & Bagnell 2010 [M] https://proceedings.mlr.press/v9/ross10a.html ; Ross, Gordon & Bagnell 2011 [M]
  https://arxiv.org/abs/1011.0686 . Spencer et al. 2021 [M] https://arxiv.org/abs/2102.02872 separate an
  "easy" regime (BC is fine), a regime where more expert data cannot help and you need on-policy
  corrections, and one where the policy class cannot represent the expert at all.
- **Causal confusion.** More input features can make BC worse because the model latches onto correlates
  of the expert's action instead of its cause. de Haan, Jayaraman & Levine 2019 [S]
  https://arxiv.org/abs/1905.11979 . The "copycat" form: the previous action predicts the next one, so
  the model learns to keep doing what it is doing. Wen et al. 2020 [S] https://arxiv.org/abs/2010.14876 .
  Codevilla et al. 2019 [M] https://arxiv.org/abs/1904.08980 call the same thing the "inertia problem":
  a stopped car learns to stay stopped. This is exactly "stand still" collapse and "both wait at the door".
- **Offline accuracy does not predict closed-loop performance.** Codevilla et al. 2018 [M]
  https://arxiv.org/abs/1809.04843 . Relevant to the 69% top-1 number.
- **Multimodality.** When the expert does A or B in the same observed state, a point-estimate model
  averages or always picks the majority mode. Florence et al. 2021 (Implicit BC) [M]
  https://arxiv.org/abs/2109.00137 ; Chi et al. 2023 (Diffusion Policy) [M] https://arxiv.org/abs/2303.04137 .
  When the mode is chosen by a variable the learner cannot see (here: the bot's role assignment), the
  cleanest fix is to expose that variable, not a fancier density model. Ortega et al. 2021 [M]
  https://arxiv.org/abs/2110.10819 formalise the hidden-variable case.
- **Noise injection in the expert.** DART: add noise to the expert while it demonstrates so the data
  contains recoveries; no interactive labelling needed. Laskey et al. 2017 [S] https://arxiv.org/abs/1703.09327 .

### 1.2 DAgger and variants
- **DAgger** (Ross et al. 2011): roll out the *learner*, label the states *the learner visited* with what
  the expert would have done there, aggregate, retrain. The label on the learner's state is the whole point.
- **HG-DAgger** (Kelly et al. 2019 [S] https://arxiv.org/abs/1810.02890): the human decides when to take
  over; only takeover segments are labelled. More practical with people; weaker guarantee, because
  labels start where the expert takes control and then follow the expert's distribution.
- **SafeDAgger** (Zhang & Cho 2016 [M] https://arxiv.org/abs/1605.06450) and **ThriftyDAgger** (Hoque et al.
  2021 [M] https://arxiv.org/abs/2109.08273): a learned gate decides when to ask the expert (novelty/risk).
- **Hierarchical DAgger** (Le et al. 2018 [S] https://arxiv.org/abs/1803.00590): imitate at the subgoal level
  and only label low-level behaviour where needed; large savings in expert labels on long-horizon tasks
  (Montezuma's Revenge).

### 1.3 Goal-conditioned BC and hindsight relabelling
- HER (Andrychowicz et al. 2017 [M] https://arxiv.org/abs/1707.01495) and GCSL (Ghosh et al. 2019/ICLR 2021 [S]
  https://arxiv.org/abs/1912.06088): whatever state a trajectory actually reached is a valid goal label for
  the steps before it. "Learning latent plans from play" (Lynch et al. 2019 [M]
  https://arxiv.org/abs/1903.01973) does this on unstructured human play.
- The project's "next stop" labelling is already hindsight relabelling. The open choice is *which* future
  state counts as the goal (see diagnosis D3).

### 1.4 Hierarchical / options / skill-based imitation
- Options framework: Sutton, Precup & Singh 1999 [M] https://doi.org/10.1016/S0004-3702(99)00052-1 .
- Parameterised action primitives: the policy picks a primitive and its argument, hand-written controllers
  execute. Masson et al. 2016 [M] https://arxiv.org/abs/1509.01644 ; RAPS, Dalal et al. 2021 [M]
  https://arxiv.org/abs/2110.15360 report large gains in sample efficiency from this change of action space
  alone.
- Le et al. 2018 (above) is the imitation version. With ~10 skills instead of ~300 candidate tiles,
  minutes of data is a plausible amount.

### 1.5 Inverse RL / GAIL / preferences
- MaxEnt IRL (Ziebart et al. 2008 [M]), GAIL (Ho & Ermon 2016 [M] https://arxiv.org/abs/1606.03476),
  preferences (Christiano et al. 2017 [M] https://arxiv.org/abs/1706.03741), T-REX (Brown et al. 2019 [M]
  https://arxiv.org/abs/1904.06387). All need an inner RL loop with many environment steps and are known
  to be unstable. Not realistic here (section 4).
- Useful observation for the report: the pairwise spot scorer with a logistic model is a conditional-logit
  discrete-choice model, which is one-step MaxEnt IRL with a linear reward over spot features. The
  logreg coefficients can be shown as a "learned reward" without building any IRL.

### 1.6 Personalising a prior
- Pooling with sample weights (what `merge_weighted` does) is the baseline.
- "Frustratingly easy domain adaptation" (Daumé 2007 [M] https://arxiv.org/abs/0907.1815): duplicate
  features into shared / prior-only / you-only copies so a linear model learns where you differ.
- Prior-as-feature (stacking) and residual fitting: the small model only learns the correction.
- Fine-tuning with a penalty for drifting from the prior: VPT (Baker et al. 2022 [M]
  https://arxiv.org/abs/2206.11795) uses a KL-to-prior term; DAPG (Rajeswaran et al. 2017 [M]
  https://arxiv.org/abs/1709.10087) keeps a decaying BC term.
- Bayesian shrinkage: prior pseudo-counts updated by the user's counts. The most explainable option and
  the right one for a handful of observations.

### 1.7 Human-AI cooperation from data
- Carroll et al. 2019 [S] https://arxiv.org/abs/1910.05789 (Overcooked): self-play partners coordinate
  badly with humans; BC of humans used directly as the agent beats self-play agents but loses to agents
  that plan or train against the BC human model.
- Other-Play, Hu et al. 2020 [S] https://arxiv.org/abs/2003.02979 : self-play settles symmetric choices by
  arbitrary conventions a new partner does not share; symmetry is the central obstacle.
- Fictitious Co-Play, Strouse et al. 2021 [S] https://arxiv.org/abs/2110.08176 : train against a diverse
  partner pool; needs RL, too heavy here, but supports evaluating against several partners.
- piKL, Jacob et al. 2022 [S] https://arxiv.org/abs/2112.07544 : search regularised toward a human
  imitation policy is both stronger and more human-like than imitation alone.
- Bayesian sub-task allocation: Wu et al. 2021 "Too many cooks" [M] https://arxiv.org/abs/2003.11778 infers
  which sub-task the partner is doing and takes a complementary one. Built on inverse planning,
  Baker, Saxe & Tenenbaum 2009 [M].

---

## 2. Diagnosis: why it plateaued

Ordered by how much I think each one matters. D1-D4 are read directly off the code/data; D5-D8 are
inferences I have not tested.

**D1. The metric cannot show progress** (section 0). Serial tower + identical first puzzle = one bit of
information per run. Fix first.

**D2. The automatic "DAgger" is not DAgger; it adds more expert-distribution data.**
`simulate.dagger_run`: learner frames are logged with src `"goal"` and ignored; after 900 stuck frames
the scripted bot takes over *both* characters until the section is cleared and only those frames are
labelled. So:
- the labelled states are almost all on the expert's own state distribution (a few frames after takeover
  and it is back on its recipe), which the 98k-choice prior already covers;
- the takeover begins with the bot's "gather at the spawn spots" step, so the label attached to the
  stuck state is "walk to the spawn spot", not "you should have fetched the key";
- the stuck state is never labelled with the choice that would have avoided it;
- new rows are unweighted: ~17k per round into 98k+.
This is the regime Spencer et al. describe where more expert data cannot help. Flat rounds with ~80
takeovers are what the theory predicts. It is closer to HG-DAgger with a 15 s gate, without the
property (labels on learner states) that gives DAgger its guarantee.

**D3. The label is the next hop, not the intention.** `stops_from_track` counts every landing on a new
floor as a stop. In `key_door`, role B's "go" is three hops then a long wait; role A's is one walk to the
key. So (a) the model is mostly trained as a local navigator ("next platform up"), which the Planner
already does, and (b) role B produces several times more labelled rows than role A, so "climb toward
the door" is the majority class in that context. The rare, decisive choices (fetch the key, stand on
the button) are a small fraction of 98k rows and get no extra weight. 69% top-1 against a 53% trivial
baseline is consistent with "good at hops, at chance on decisions" (Codevilla 2018: offline accuracy
does not predict closed-loop success).

**D4. The role is a hidden variable.** `ScriptedBot.assign_roles` gives role A (grab) to whoever is
closer to the key (`d0 <= d1`). The scorer sees my distance to the key and the partner's offset from me,
but no feature "am I closer to the key than my partner", no player id, and no role. Trees can
approximate it from dx combinations, but nothing forces them to, and the class imbalance in D3 points
the other way. Result: both characters infer "I am B". This is the multimodal / hidden-confounder case
(1.1). The partner-goal features did not fix it because (i) `pgoal` in training is the partner's *next
hop*, not where they will end up; (ii) the six pgoal features are relative offsets only, with nothing
semantic ("partner is going for the key"); (iii) at run time two `GoalBuddy`s read each other's current
target, which is itself a hop.

**D5. The leave model converts the wrong choice into a permanent one.** At the door, the expert data
says "wait" (B holds until the key arrives). The hazard model has no feature for "the thing I am waiting
for is not coming", so it keeps both there. `time here` is its strongest feature, a textbook copycat /
inertia correlate.

**D6. Random easy negatives.** 20 negatives are sampled uniformly from a few hundred candidate tiles,
so most are far-away, obviously wrong tiles. The hard comparison (key spot vs door spot vs button) is
rarely in the same group. The scorer is a pointwise binary classifier with balanced class weights, not a
within-group ranker, so scores are not calibrated across candidates of one decision.

**D7. Punch is gated behind being right about the spot.** The punch head is only consulted when the
buddy has arrived at its chosen target. If the spot is wrong, punch never fires; "never learned to
punch" may be mostly a consequence of D3/D4. Also `punch_extras` (aim available, lever in reach, partner
in reach) is nearly a sufficient statistic; with 145 positives a 68-feature forest is more than needed.

**D8. Self-play with two copies of a human model is the hardest test and not the product.** Carroll et
al.: BC-human paired with BC-human is weak in general. The game ships as human + Buddy.

---

## 3. Ranked plan

Ordering is by (expected gain x probability it works in the time) / cost. Times are for one person.
CPU numbers are extrapolated from `wall_s` in `selfplay.jsonl` (a 4-minute goal-model run takes 25-75 s;
the scripted bot about 140 s) and are estimates.

### Step 0 (required, ~0.5 day). A puzzle-level benchmark

- **What.** A "puzzle gym": for each puzzle type, build a level that is just `start + that puzzle`
  (the chunk builders in `chunks.py` and the `mirrored()` variant already exist), run the pair for at most
  60-90 s, record solved yes/no, time to solve, and a deadlock flag (no progress for 15 s). Run three
  pairings: model+model, model+scripted bot, and model+human-proxy (the prior model, or the bot with
  delayed/noisy actions).
- **Why.** Turns one bit per run into about 10 puzzle types x 2 mirrors x several spawn jitters
  = 40-100 Bernoulli trials per model. A model that learns 3 puzzles shows as 30%, not as "still 2".
- **Stats.** Success rates with Wilson or bootstrap intervals; McNemar's test for paired
  solved/unsolved between two models on the same instances; Wilcoxon on time-to-solve. Keep the tower
  height table as the headline "real game" number.
- **CPU.** 100 trials x 90 s of game at 3-10x real time = 15-45 min per model single-core; parallelise
  over cores as `cmd_dagger_auto` already does.
- **Caveat.** If spawn jitter is not easy to add, mirror + both role orders still gives 4 instances
  per puzzle; say so in the report rather than overstating n.

### 1. Skill-level imitation: learn *which* role-action, let scripted controllers execute  (highest gain)

- **What.** Replace "score ~300 tiles" by "choose one of ~10 skills + its target object". The skill
  vocabulary already exists as `RoleAction` kinds: `grab`, `go` (to exit / to marker), `throw`, `catch`,
  `hold`, `base` (stand on button), `lever`, `boost`, `enter`, `push`. Learned: which skill, for which
  object, and when to switch. Scripted: how to do it (`RoleAction.step` + `Planner`).
- **Why it fits.** Addresses D3 directly (the label becomes the intention) and makes D4, D5, D7 easy to
  fix. It is the hierarchical-imitation recipe (Le et al. 2018; RAPS). Ten classes from 6.4k human
  choices + 98k prior choices is a comfortable ratio; hundreds of candidates was not. It also matches
  the stated design goal "buddy should learn go to the marker".
- **Labels.**
  - Bot data: free. Log `bot.actions[pid].kind` and its argument per frame (a new field in the frame
    record written by `simulate.py`; no change to the bot's behaviour). Regenerate the 16 prior towers.
  - Human data: a rule-based hindsight labeller over the existing stops: stop ends with key picked up ->
    `grab`; punch while holding -> `throw`; key arrives in hand without walking onto it -> `catch`; stood
    on a button -> `base`; lever state changed -> `lever`; support was the partner -> `boost`; teleported
    -> `enter`; left the chunk upward -> `go(exit)`; otherwise `hold`. About 80 lines next to
    `stops_from_track`.
  - Validate the labeller on bot sessions where the true skill is known and report its accuracy and
    confusion matrix. That is a small experiment in itself and tells you how noisy the human labels are.
- **Features** (object-centric, 25-40 numbers, no tile patch): I hold key / partner holds key; key
  exists; **I am closer to the key than my partner**; same for nearest unpressed button and lever; door
  locked; gate open; partner above/below me; partner's current skill (one-hot; from the labeller online,
  or from the partner buddy); frames since anything changed in the room; player id.
- **Model.** Multinomial logistic regression (interpretable coefficients), random forest, HistGB. Same
  three families as now, so the report's model comparison carries over.
- **Execution.** `SkillBuddy(Buddy)` beside `GoalBuddy`: every ~12 frames, or when the current
  `RoleAction` reports finished/failed, or after a timeout, call the classifier, build
  `RoleAction((kind, arg), me, 1-me)` and step it. Arguments come from the nearest object of the right
  type; for `go` use the chunk exit, or keep the existing spot scorer restricted to "semantic" spots as
  a learned argument head.
- **Expected gain.** My honest guess: from 0 puzzles to solving most puzzle types with the scripted
  partner, and a meaningful fraction in model+model once method 2 is in. Not a guarantee. The main
  risks are (a) recipe arguments that are layout-specific paths (`go [(10,11),(14,9),(18,7)]`) and need a
  generic "go to exit / lookout" target, and (b) `RoleAction` assumptions about phase order that break
  when called out of sequence. Budget a day of debugging for (b).
- **CPU.** Training is seconds (10 classes, ~40 features, ~100k rows). Play is cheaper than now (one
  small predict per decision instead of scoring hundreds of rows).
- **Honest framing for the report.** With the prior alone this distils the recipes into a classifier,
  so say that plainly. The ML content is: generalisation to mirrored / held-out layouts without the
  recipe, the human-specific part (method 4), and the action-space ablation below.
- **Experiment.** "Action abstraction ablation": per-frame keys vs go-to-spot vs skill, same data, same
  model families, on the puzzle gym. Three rungs, each with a clear reason for being better. Plus
  labeller accuracy and a held-out-puzzle-type generalisation table (train without puzzle X, test on X).

### 2. Role-aware coordination: break the symmetry on purpose  (cheap, fixes the visible bug)

- **What.** Three small pieces.
  1. Role features: "am I closer than my partner to the key / button / lever", player id (in method 1's
     feature list; can also be added to the current spot scorer as 4-6 extra context features).
  2. Partner intent as a *semantic* input: the partner's current skill, not a hop coordinate. For a
     human partner, infer it with a tiny Bayesian filter over 4-6 candidate intents:
     P(intent | movement) proportional to prior x exp(beta x progress toward that intent's object),
     updated each decision tick.
  3. Joint choice instead of two independent argmaxes: in model+model, score all (skill_me,
     skill_partner) pairs with p(me | partner) x p(partner | me) and take the best pair; with a human,
     take the best response to the inferred intent. Add a stall-breaker: if both have been in `hold`
     with nothing changing for N seconds, the lower-confidence one re-decides with `hold` masked out.
- **Why it fits.** D4 and D5. This is the Other-Play point (self-play needs symmetry broken by something
  both sides can observe) and the "Too many cooks" approach (infer partner sub-task, take the
  complement). The stall-breaker is the standard counter to the inertia problem.
- **Expected gain.** Should remove "both wait at the door" almost entirely; that is one specific,
  demo-visible failure. On its own, without method 1, I expect a smaller effect because D3 remains.
- **CPU.** Negligible.
- **Sketch.** Features in `SpotSpace.pair_features` / the new skill features; `partner_goal` in
  `GoalBuddy` becomes `partner_intent`; joint choice in `evaluate.make_players` where the two buddies
  are already linked.
- **Experiment.** Ablation table on the gym: independent argmax / + role features / + partner intent /
  + joint choice, reporting **deadlock rate** and success. Deadlock rate is a clean, countable metric
  with paired instances (McNemar).

### 3. Real DAgger with expert relabelling of learner states, plus DART noise in the prior

- **What.** (a) Let the learner play; at every decision the learner makes, ask the expert what it would
  choose *in that state* and store (learner state, expert label). Mix control with probability beta
  (expert acts) decaying over rounds so runs still progress. (b) Regenerate part of the prior with
  noise injected into the expert (every few seconds one character does something random for 1-2 s,
  then the bot recovers), so the prior itself contains recoveries.
- **Why it fits.** D2. The scripted bot is free to query, the ideal DAgger setting. At skill level the
  label is just "which recipe step would the bot assign this character now", which is far easier to
  extract than a spot label.
- **Sketch.** In `simulate.dagger_run`, keep a shadow `ScriptedBot` attached to the same world that is
  stepped for bookkeeping but whose actions are discarded unless beta fires; read
  `shadow.actions[pid].kind` as the label for the learner's state and log src `"bot_label"`. Risk: the
  bot's phase tracking assumes its plan is being followed. It already has `follow_lead` and a
  `lenient` judge-by-outcome mode for human partners; use those, and when the shadow reports failed,
  re-initialise it from the current state (as the takeover code already does with `expert.stage`).
  Weight on-policy rows 2-3x in `merge_weighted`. DART: a noise flag in the prior generator.
- **Expected gain.** Moderate, and conditional on method 1 (label quality). The main value is that
  the learning curve finally slopes: takeovers per round and gym success per round.
- **CPU.** One round = 16 towers x 4 min at roughly 1-2.5 min wall each, so 5-10 min on 8 cores plus
  seconds to retrain. Five rounds fit in an hour.
- **Experiment.** The classic DAgger figure: success and expert-intervention count vs round, for
  (i) BC on prior only, (ii) current takeover-only scheme, (iii) relabelled DAgger, (iv) DART prior with
  no interaction. Several seeds per point, with intervals. The "takeover-only is flat, relabelling is
  not" contrast is a good negative-result-explained story using data that already exists.

### 4. Personalisation as a measured experiment (how do minutes of you change the model?)

- **What.** Compare five ways of combining prior and human data on *held-out human sessions*:
  prior only; you only; pooled with weight w (sweep 1, 5, 20, 100; current is 5); prior-as-feature
  (the prior model's class probabilities become inputs to a small model trained only on you);
  Bayesian shrinkage (per-context Dirichlet/Beta counts: prior pseudo-counts from the bot, plus your
  counts). For linear models also Daumé's feature augmentation.
- **Why it fits.** This is the actual research question of the project and it runs entirely offline in
  seconds. It also produces the in-game moment that makes the buddy feel like yours: a handful of
  explainable preference parameters, e.g. P(you take the key role), P(you go first through the gate),
  your median wait before giving up, each a Beta/Gamma posterior that moves visibly after 3-5
  observations. The buddy takes the complementary role.
- **Expected gain.** On task success: small. On "it learned from me" and on the report: large. On
  held-out human next-choice accuracy I would expect a few points over prior-only, with the
  prior-based methods beating you-only at small data and converging later. If you-only never catches
  up, that is also a finding.
- **CPU.** Seconds per fit; the whole sweep in minutes.
- **Sketch.** A new evaluation command beside `cmd_train` that takes `cached_goal_dataset` outputs,
  does leave-one-session-out (7 human sessions exist), truncates the training sessions to 1, 2, 5, 10,
  all minutes, and reports top-1 and log-loss. The split unit must be the session (rows within a
  session are strongly correlated). With 7 sessions, be upfront that intervals are wide.
- **Experiment.** Learning curve: held-out accuracy vs minutes of human data, one line per method, plus
  a weight-sweep plot. Paired bootstrap over held-out decisions for the significance statement.

### 5. Affordance mask + (stretch) lookahead regularised toward the human model

- **What.** (a) Mask: before choosing, drop skills whose precondition is false or whose target the
  `Planner` cannot reach (`throw` without a key, `base` with no unpressed button, `go` to an unreachable
  spot). (b) Stretch: for the top 2-3 skills by model probability, roll each out in a cloned world for
  2-3 s with the partner predicted by the model, and choose argmax of
  log p_model(skill) + lambda x progress. This is piKL with a one-step search.
- **Why it fits.** "Runs away randomly" is a low-probability choice executed faithfully. A mask removes
  the nonsensical ones at no cost; the rollout removes the plausible-but-useless ones. The world is
  deterministic and cloneable and the planner already simulates clones, so the machinery exists.
- **Expected gain.** Mask: modest but nearly free, and it makes the buddy look sane. Rollout: could be
  large for robustness, but I would not promise it in 6 days.
- **CPU.** Mask: negligible. Rollout: the bot runs about 100 game-frames per second, so 3 skills x 150
  frames is roughly 4-5 s per decision. Too slow per tick; workable only because skill decisions are a
  few seconds apart and can be computed in the existing background process. Treat as optional.
- **Experiment.** Mask on/off; lambda sweep (0 = pure imitation, large = pure planner), plotting task
  success against agreement with held-out human choices. That trade-off curve is the piKL figure.

### Small fixes if the spot model stays as a baseline (an afternoon in total)

- Labels from "semantic" stops only (interaction, dwell >= 1 s, or on an object), not every landing (D3).
- Hard negatives: always include the candidates next to key / button / lever / door / partner (D6).
- Rank within group (softmax over a decision's candidates) or at least compare by group-normalised score.
- Punch as a rule on affordance (`aim available` or `lever in reach`) plus a learned "would the human
  do it now" gate; evaluate it everywhere, not only on arrival (D7).

---

## 4. What not to try (and one sentence each for the report's related-work section)

- **GAIL / IRL / reward learning from preferences.** Each needs an RL inner loop of 10^5-10^7 environment
  steps and is unstable; on this sim (about 100-500 frames/s with planning) that is days of CPU with no
  guarantee, and it is hard to explain. Mention the conditional-logit = one-step MaxEnt IRL
  correspondence instead and show the logreg weights.
- **Self-play RL, population training, Fictitious Co-Play.** Same cost problem.
- **Diffusion / implicit / transformer policies for multimodality.** The multimodality here comes from
  one hidden discrete variable (role). Exposing it is cheaper and more explainable.
- **More rounds of the current auto-DAgger, or just more prior towers.** D2 says this adds data where
  the model is already fine.
- **A bigger per-frame model.** The frame models are the bottom rung of the ablation and should stay
  there.

---

## 5. Suggested 6-day order

| Day | Work | Deliverable |
|---|---|---|
| 1 (Tue) | Step 0 gym + 3 pairings; small fixes to the spot model | baseline table with real resolution |
| 2 (Wed) | Method 1: skill logging for bot, hindsight labeller, classifier | labeller accuracy; offline skill accuracy |
| 3 (Thu) | Method 1: `SkillBuddy` execution + Method 2 role features / joint choice / stall-breaker | first puzzles solved; deadlock ablation |
| 4 (Fri) | Method 3: relabelled DAgger + DART (runs unattended); Method 5 mask | DAgger curve |
| 5 (Sat) | Method 4 personalisation sweep; play sessions with the new buddy for data and feel | learning-curve figure |
| 6 (Sun) | Final runs, stats, write-up | report |

Cut line: if Method 1's execution is not working by end of day 3, fall back to the spot model + small
fixes + Method 2 features, and present Methods 3 and 4 on that. Methods 2 (features only), 4 and
Step 0 do not depend on Method 1.

## 6. Things I did not verify

- I did not run any model or the gym; every "expected gain" is a judgement, not a measurement.
- D5-D8 are inferences from reading the code. D3's "role B produces more rows than A" is easy to
  confirm by counting labelled rows per recipe role in the prior.
- `selfplay.jsonl` has only one seed for `prior` and none for `prior_you`; the brief's DAgger numbers
  ("mean section ~6") come from the DAgger runs, which include expert-cleared sections, so they are not
  comparable to the self-play column.
- Papers marked [M] are from memory: links and claims need a check before citing.
