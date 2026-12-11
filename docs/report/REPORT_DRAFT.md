# Buddy: learning a co-op partner's decisions from demonstrations

**CS441 final project report, DRAFT (2026-12-08).**
Every number in Sections 5 and 6 is **preliminary**: 6 tower seeds, one trained model per kind, some runs
incomplete. Regenerate tables and figures with `python scripts/make_figures.py` before submitting; items marked
**[TODO]** or **[check]** need a new run or the author's confirmation.

---

## Abstract

Buddy is a two-player co-op platformer in which the second character is driven by a model learned from play.
Puzzles need two characters to act in a fixed order (one holds a button while the other passes, one throws a key
that the other catches), so a partner in the wrong place blocks progress. We compare three ways of posing the
imitation problem: predicting key presses per frame, predicting which tile to stand on next, and predicting which
*skill* to run next (go, grab, throw, catch, flip lever, push box, launch partner) from a list of options generated
from the objects in the room. In the last two, a hand-written planner turns the choice into motion; the model
learns only the decision. On a per-room benchmark with 10 puzzle rooms and 6 tower seeds (preliminary), a skill
chooser with a GRU memory clears 22% of rooms in self-play and 22-28% next to a scripted partner, against 0% and
5% for a memoryless gradient-boosted chooser trained on the same demonstrations (exact McNemar, Holm-corrected
p < 0.001; p = 0.001 with the room template as the unit of analysis). The GRU is not distinguishable from a small
transformer (p = 0.84) or, with a scripted partner, from the older tile-choosing model (25% vs 25%). With perfect
skill choices the same executors clear 90% of rooms, so most of the remaining gap is in the learned decision.
Low-level motion, the option list and the router are scripted; the demonstrations behind the benchmarked models
come from a scripted bot, not from the player. The pipeline that turns the player's own logs into skill labels is
built but its effect is not yet measured.

---

## 1. Introduction

Most game companions are scripted. A scripted partner knows every puzzle, which makes it reliable and also makes
it a guide rather than a partner. The goal of this project is a partner that learns what to do from watching play:
first from demonstrations of the puzzles, then from the specific player it is paired with.

The game is an endless vertical tower. Procedural climbing sections alternate with hand-made puzzle rooms. Each
character can move, jump and punch; a punch flips a lever, throws a held key, or launches the partner across a
gap. The ten rooms of the default tower are: `key_door` (throw a heavy key up to a partner at the door),
`box_button` (hold a gate open while the partner pushes a box through), `boost_ledge` (jump off the partner's
head, then lower a bridge for them), `hold_door` (hold a button so the partner can pass, then they hold one for
you), `key_relay` (pass the key up in two throws), `elevator`, `launch` (punch the partner across a gap),
`box_weight`, `lanes` (each colour can only stand on its own lane) and `launch_catch`.

This is a hard imitation problem for three reasons, each of which shapes the method:

1. **Little data.** The player's logs amount to about 35 minutes of play. Per-frame key prediction from that much
   data learned to stand still.
2. **Long horizons with hidden phase.** A room takes 10-20 s (600-1200 frames) and its solution is a sequence
   ("grab, throw, wait for the door, climb"). Two moments can look alike and need different actions.
3. **Two agents.** The right action depends on what the partner is doing, and a policy that is fine when paired
   with a copy of itself may be useless next to a different partner, and vice versa (Carroll et al., 2019).

**What is learned and what is scripted.** We state this up front because it bounds every claim below.

| Component | Learned or scripted | Where |
|---|---|---|
| Physics, rooms, win condition | scripted (the game) | `world.py`, `chunks.py` |
| Low-level motion: jump planning by simulating a cloned world | scripted | `bot.py` (`Planner`, `Nav`) |
| Skill executors: grab, throw (face partner, wait for aim), catch, lever, push, launch, fly | scripted | `bot.py` (`RoleAction`) |
| Option list: which (skill, target) pairs exist now, from the objects in the room | scripted, uses no solution recipe | `skills.affordances` |
| Router: chain single jumps to a far tile (BFS over floors) | scripted | `skills.route` |
| **Which option to commit to, and when to switch** | **learned** | `skills.py`, `seqmodel.py` |
| **Where in the room's procedure we are** (memory over the room's history) | **learned** (GRU / transformer state) | `seqmodel.py` |
| **Which role to take** (who fetches, who waits) | **learned**, implicitly, through the choice | same |
| Hysteresis margin (0.15) and decision period (8-10 frames) | hand-set constants | `SkillBuddy` |
| Demonstrations for the benchmarked models | **a scripted bot playing both characters** | `skills.collect_bot` |
| Skill labels from the player's own logs | inferred by a hindsight segmenter | `segment.py` |

So the claim is: *Buddy learns which skill to use, on what, and when, from demonstrations, and needs memory to do
it.* The claim is not "Buddy learned to play from me": the personalisation pipeline exists but is not yet
evaluated (Section 6.6).

**Contributions.**
- A ladder of three problem formulations (keys, tiles, skills) with the same data sources and the same planner
  underneath, which isolates how much the *representation of the decision* matters.
- A memory ablation at the skill level (GRU and causal transformer against memoryless choosers).
- A per-room benchmark with paired trials, both seats, a scripted-partner condition, an oracle that separates
  "wrong decision" from "executor cannot do it", and an idle floor.
- A hindsight segmenter that converts raw play logs (states, key presses, events) into skill labels, so that the
  player's own sessions can fine-tune the chooser.
- An honest account of what did not work: per-frame cloning, an earlier "DAgger" that never labelled the
  learner's own states, and a whole-tower metric that could not tell models apart.

---

## 2. Related work

**Behaviour cloning.** Learning a policy by supervised learning on expert state-action pairs goes back to ALVINN
(Pomerleau, 1989) and was studied as behavioural cloning by Bain and Sammut (1995). Its known weakness is
compounding error: the learner's mistakes take it to states the expert never visited, where it has no labels. Our
per-frame baseline (`learn.py`) is plain behaviour cloning and shows this failure.

**DAgger.** Ross, Gordon and Bagnell (2011) reduce imitation learning to no-regret online learning: run the current
learner, have the expert label the states *the learner* visits, aggregate, retrain. Our first automatic "DAgger"
(the scripted bot takes over when the learner is stuck and finishes the section) did not do this: it only added
more expert-distribution demonstrations, and it did not help. `skills.dagger_room` implements the real procedure at
the skill level (the learner drives; the bot's choice in the learner's state is the label; with probability
beta = 0.3 the expert drives for 2-second stretches so episodes keep moving).

**Human-AI coordination.** Carroll et al. (2019) introduced Overcooked-AI and showed that agents trained by
self-play coordinate well with themselves and poorly with humans, and that training against a behaviour-cloned
human model helps. Strouse et al. (2021) get robust partners without human data by training against a population
of self-play agents and their checkpoints. Two lessons carry over: self-play score is not the quantity of interest
for a companion, so we evaluate with a different partner in both seats; and a model of the specific human is
valuable, which motivates personalisation. Unlike those works we use no reinforcement learning.

**Options and hierarchical imitation.** Sutton, Precup and Singh (1999) formalise temporally extended actions
("options"). Le et al. (2018) show that asking an expert for labels at the high level of a hierarchy sharply
reduces labelling cost on long-horizon tasks. Our skill buddy is the simplest instance: the options are fixed and
hand-written, their initiation sets are the affordance list, and only the policy over options is learned.

**Sequence models for decision making.** We use the gated recurrent unit of Cho et al. (2014), a lighter relative
of the LSTM (Hochreiter and Schmidhuber, 1997). The transformer (Vaswani et al., 2017) replaces recurrence with
self-attention; Chen et al. (2021) cast control as sequence modelling with a causally masked transformer. Ours is
a small causal encoder over one room's history; unlike the Decision Transformer it conditions on no return and
chooses among a variable candidate set.

**Gradient-boosted trees.** The memoryless choosers are gradient-boosted trees (Friedman, 2001) in the
histogram-based form popularised by LightGBM (Ke et al., 2017), via scikit-learn's
`HistGradientBoostingClassifier`.

**Evaluation practice.** Agarwal et al. (2021) show how few-run point estimates mislead and recommend interval
estimates. We report bootstrap intervals, exact paired tests (McNemar, 1947) and Holm's (1979) correction, plus a
template-level sensitivity analysis because our trials are not independent (Section 5.4).

---

## 3. Game, data and labels

**Simulation.** `world.py` is a deterministic 60 fps simulation with no rendering dependency. A snapshot holds both
players, keys, boxes, switches (buttons, levers, gates, bridges), locks and moving platforms. Each step emits events
(`throw`, `pickup`, `lever`, `button`, `punch_hit`, `unlock`, ...). Sessions log full state and both players'
actions every frame.

**Scripted bot.** `bot.py` holds a jump planner (it simulates candidate jumps in a cloned world and keeps one that
lands) and, per room, a hand-written solution recipe. It clears 100 of 100 benchmark rooms (seeds 200-209) and
serves three purposes: source of prior demonstrations, stand-in partner in evaluation, and ceiling.

**Demonstration data (prior).** The bot plays both characters on 16 towers (seeds 100-115, 30 sections each).
Every 4 frames, for each character, we record the option list and which option the bot is executing (its role
action, or its route's final destination): 110,934 labelled decisions, 2.94 M (context, candidate) rows, 138
features.

**Player data.** About 35 minutes of play on tower seed 0, mostly in the blue seat; three room types never
demonstrated. The segmenter (below) turns the three most recent sessions into 31,946 labelled decisions
(857,595 rows) in `data/skill_human.npz`; 87% of them are `stay`.

**Hindsight segmentation (`segment.py`).** A log has no skill column. Every 4th frame of a human-controlled
character is labelled with the skill it was in the middle of, judged by what happens next: my pickup means `grab`
(or `catch`, if the partner threw that key); my throw means `throw`; a lever flipped by my punch means `lever`; my
punch hitting the partner means `launch` for me and `fly` for them; shoving a box that ends on a button means
`push`; standing still means `stay`; otherwise `go` to where I next stop. Validated by recording the bot as if it
were a human (towers 300-305, 25,052 decisions): skill kind agrees 73% of the time (candidate 45%); recall on the
acts is high (grab 37/37, throw 9/9, catch 134/134, lever 67/69, launch 7/7, push 60%), precision is low (grab
0.10, throw 0.07, lever 0.12) because hindsight labels the whole approach walk as the act, whereas the bot calls
it `go` until its phase starts. This definitional mismatch between bot and player labels is a known limitation.

---

## 4. Methods

All models answer "what should this character do now?" at three levels of abstraction.

### 4.1 Frame level: behaviour cloning of key presses (baseline)

Input: 65 scalars about me, my partner and the nearest objects, plus a 13 x 19 tile patch, all relative to "me"
(`features.py`). Output: keys pressed this frame (multi-label). Models: logistic regression, random forest, MLP.

### 4.2 Spot level: where to stand next (`goals.py`)

The trajectory is cut into *stops* (still for at least 12 frames, or punched). The label is the next stop. The
model scores every nearby standable tile, moving platforms and the partner's head; the best candidate wins.
Candidate features are geometric and object-relative. Two small extra models decide when to leave a spot and when
to punch. The planner walks there. Variants: logistic regression, forest, boosting; trained on the player's
sessions or on bot demonstrations (`prior_v0` = bot demos plus four rounds of takeover data).

Known limits: a tile cannot express grab / throw / catch / push / launch; the model punched without facing its
partner; the sampled "leave" model produced what the player described as "runs away randomly".

### 4.3 Skill level: which option to run next (`skills.py`)

**Options.** Each step `affordances` lists, from the room's objects only: `go(tile)` for standable tiles in the
room and its exit, `plat(platform)`, `head`, `stay`, `grab(key)`, `throw`, `catch`, `lever(side)`,
`push(box -> button)`, `launch(direction)`, `fly(landing)`.

**Features (138 per row).** Spot-level context and candidate features, a one-hot of the 11 kinds, and 14 step
features: is there a key, am I closer to it than my partner, who holds it, is it in the air, partner on a button,
partner on the ground, levers on, partner's height vs the exit, frames nobody has moved, and whether a punch now
would hit a lever, the partner, or aim a throw.

**Segment weights.** Each decision is weighted 1/sqrt(length of its segment), so a long wait counts about as much
as a quick grab rather than hundreds of times more (without this the chooser learned "always wait").

**Memoryless chooser ("boost").** Gradient-boosted trees score each row; the best candidate wins.

**Execution.** `SkillBuddy` re-decides every 10 frames (8 for sequence models) or when the running skill ends, and
keeps its option unless another scores higher by 0.15 (hysteresis). `go` is routed by BFS over floors one jump
apart; other kinds run the bot's executors.

**Oracle (the gate).** `OracleBuddy` lets the bot make every *choice* but runs it through the option list, router
and executors: the ceiling for any learned chooser with this machinery.

### 4.4 Memory: sequence models over one room (`seqmodel.py`)

The sequence models read the current room's history, one step every 8 frames (up to 400 steps, 53 s), reset on
entering a new room. Step encoder Linear(79 -> 96)+ReLU; the model's own past choices are deliberately not fed back
(that teaches "keep doing what you did"). Core: one-layer **GRU** (96); or **causal transformer** (2 layers, 4
heads, width 96); or **none** (memory zeroed: the like-for-like ablation). Candidate encoder Linear(59 -> 96)+ReLU;
an MLP head on [memory, step, candidate] gives one score per candidate. Softmax cross-entropy over each step's
candidates (up to 48), segment-weighted; AdamW (lr 2e-3), 40 epochs, batches of 16 room sequences, on the Apple
GPU (about 2 s per epoch).

### 4.5 Learning from the learner's own states (DAgger)

Spot level: four takeover rounds grew data from about 98k to 166k choices with no improvement. Skill level:
`dagger_room` runs the learner in each room and labels every visited state with the bot's choice.
**[TODO: results of 3 GRU DAgger rounds, running.]**

### 4.6 Personalisation

Spot level: `prior_you` = bot prior plus the player's choices at weight 5. Skill level: `segment.py` produces
`skill_human.npz` in the training format. **Not yet benchmarked.**

### 4.7 Mirroring: predicting the partner's social choices (`mirror.py`, `mirror_train.py`)

Buddy is not an opponent: it wants to reach the top too, but it treats you the way you treat it. An
*opportunity tracker* (`mirror.py`) watches for every moment either character could help or take: a nearby
energy the partner needs, a gift, fetching, waiting, stealing a key, and the four dilemma rooms (hold the door,
stepping stone, fast exit, one energy), each with a kind and a selfish ending. Every decision becomes a step
(category, who chose, kind/selfish). A predictor reads the human's history and outputs P(selfish) per category;
the buddy answers its own next opportunity in that category with that probability (`MirrorPolicy`).

Predictors, simplest first: **prior** (global rate), **counts** (smoothed per-category rate of this player);
**logistic regression** and an **MLP** on hand features of the history (per-category rates and counts, overall
rates, an EMA, the last choice of each player); a **causal 1D CNN** (dilations 1, 2, 4: the last ~15 decisions);
a **GRU** over the whole history. Training data: persona pairs with a latent kindness *k* (some reciprocal, some
changing part-way) play whole towers; the model predicts each persona's next choice. Held-out: whole towers.

---

## 5. Experiments

### 5.1 Why not whole-tower self-play

Every tower begins "start, climb, `key_door`", and no learned model cleared `key_door`, so every model was
censored at the same place; a spot buddy next to the scripted bot scored the same as an idle character next to it.

### 5.2 Per-room benchmark (`bench.py`)

A trial resets tower seed *s* to the start of puzzle *k* (what R does in play) and runs up to 5,400 frames (90 s).
**Success** = both characters on solid ground above the room's top for 30 frames. Falling out restarts the room.
**Seats:** `self` (model drives both), `p0` / `p1` (model drives blue / orange, the bot the other). **Seeds:**
demonstrations 100-115; benchmark 200-205 (60 trials per model and seat). The player's tower is seed 0.

### 5.3 Questions

Q1 representation (keys < tiles < skills?); Q2 memory; Q3 GRU vs transformer; Q4 self-play vs partner; Q5 where is
the gap (oracle); Q6 personalisation (not answered yet).

### 5.4 Statistics

95% percentile bootstrap over seeds; exact McNemar on paired trials, seven planned comparisons, Holm-corrected.
**Independence problem:** every tower contains the same 10 room templates, varying mainly by a mirror flip, and
several models give identical outcomes on every seed of a (room, mirror, seat) cell. So 60 trials are closer to 20
independent observations per seat; trial-level p-values are optimistic. Each test is repeated with cells as the
unit (exact sign-flip permutation test, Holm-corrected); a result counts only if it survives both.

---

## 6. Results (preliminary)

Figures in `figs/` (fig1 success by seat, fig2 room heatmap, fig3 paired differences, fig4 time to clear, fig5
whole-tower self-play); tables in `tables/`.

### 6.1 Representation (Q1)

**Keys vs tiles (whole-tower, 8 towers, 4 min; Fig. 5).** Mean best height in tiles: idle 0.0; per-frame
logistic regression 2.1, forest 0.7, MLP 0.0; spot buddy logistic regression 5.5, forest 10.8, boosting 14.4;
scripted bot 394. Descriptive only.

![Fig. 5](figs/fig5_tower_selfplay.png)

**Tiles vs skills (per-room; Table 1).**

![Fig. 1](figs/fig1_success_by_mode.png)

Table 1. Rooms cleared, of 60 per cell unless noted.

| Model | Self-play | Model = blue, bot partner | Model = orange, bot partner |
|---|---:|---:|---:|
| Idle | 0 (0%) | **[TODO]** | **[TODO]** |
| Spot buddy, player data | 1/59 (2%) | 0/21, incomplete | not run |
| Spot buddy, bot prior | 6 (10%) | 14 (23%) | 16 (27%) |
| Skill buddy, memoryless boost | 0 (0%) | 3 (5%) | 3 (5%) |
| Skill buddy, transformer | 12 (20%) | 6/54 (11%), incomplete | incomplete |
| Skill buddy, GRU | 13 (22%) | 13 (22%) | 17 (28%) |
| Oracle chooser + skill executors | 54 (90%) | n/a | n/a |
| Scripted bot | 100/100 (100%) | n/a | n/a |

- With a memoryless chooser the skill formulation is **worse** than the spot buddy (3% vs 20% pooled).
- With memory it **matches** the spot buddy next to a scripted partner (25% vs 25%) and is ahead in self-play
  (22% vs 10%, uncorrected p = 0.12). Pooled 24% vs 20%, Holm p = 0.84: **no significant difference.**
- The two solve different rooms (Fig. 2): the GRU is the only learned model to clear `launch_catch`, and in
  self-play `key_relay` (67%), both of which need a throw.
- The facing fix changed no benchmark outcome for the spot buddy (`prior_v0_noturn` identical on all 180 trials).

![Fig. 2](figs/fig2_room_heatmap.png)

### 6.2 Memory (Q2)

The like-for-like ablation separates two effects that the GRU-vs-boost comparison mixes.

| Comparison (180 paired trials) | A | B | A only / B only | Holm p | By seat |
|---|---:|---:|---|---|---|
| GRU vs the same net without memory | 24% | 18% | 35 / 24 | 0.77 | **self 22% vs 3% (p = 0.007)**; blue+bot 22 vs 30; orange+bot 28 vs 20 |
| No-memory net vs boosted trees | 18% | 3% | 26 / 0 | < 0.001 | self 3 vs 0; blue+bot 30 vs 5; orange+bot 20 vs 5 |

- **Memory helps when both characters are learned, not next to a scripted partner.** In self-play the GRU clears
  22% against 3% for the identical network without memory. With the bot as partner the difference vanishes: the
  partner's visible behaviour already reveals the phase of the procedure (the key is in the air, the partner is on
  the button). Two learned copies have no such cue, so the phase must be remembered.
- **The scorer matters more overall.** Scoring all of a step's candidates jointly with a softmax over the
  candidate list (the network) beats scoring each row independently with boosted trees, 18% vs 3%, with no trial
  won by the trees.
- Offline held-out top-1 (GRU 0.684, no-memory 0.647, transformer 0.647) understates both effects.

![Fig. 3](figs/fig3_paired_differences.png)

### 6.3 Architecture (Q3)

GRU vs transformer: 22% vs 16% on 117 paired trials, Holm p = 0.84. No significant difference; the GRU is cheaper
at run time (one recurrent step per decision).

### 6.4 Partner condition (Q4) and the gap (Q5)

The spot buddy more than doubles next to a scripted partner (10% -> 23-27%): in self-play both copies go to the
same place and nobody takes the other role. The GRU is flat across conditions but clears different rooms in each
(`key_relay` 67% self vs 17% with partner; `box_button` 17% vs 75%): the self-play / cross-play gap of Carroll et
al. in miniature. **Oracle:** 54/60 (90%), 9 of 10 room types at 100%, `lanes` at 0%; so for 9 room types the
remaining gap is a decision problem. No learned model clears `launch`; `key_door`, the first room of every tower,
is rarely cleared. When learned models clear a room they take about as long as the bot (medians 13-17 s vs 14 s).

![Fig. 4](figs/fig4_time_to_clear.png)

### 6.5 DAgger

**Spot level (not DAgger):** four rounds where the bot took over a stuck learner left performance flat (mean
section ~6, ~80 takeovers per round): no learner-visited state was ever labelled.

**Skill level (real DAgger):** in each round the GRU plays 108 practice rooms (12 towers x 9 room types; the bot
drives in random 2-second stretches with probability 0.3), the bot labels every state the learner visits, the
data is aggregated with the demonstrations, and the GRU is retrained (~70k new labels per round).

| GRU | Self-play | Blue + bot | Orange + bot |
|---|---:|---:|---:|
| demonstrations only | 22% | 22% | 28% |
| + DAgger round 1 | 38% | 38% | 67% |
| + DAgger round 2 | 47% | 43% | 60% |
| + DAgger round 3 | 63% | 53% | 63% |
| + DAgger round 4 | **75%** | **62%** | **70%** |
| + DAgger round 5 | 68% | 60% | 57% |

Round 3 vs no DAgger over 180 paired trials: 60% vs 24%, 78 trials won only by DAgger against 13, McNemar Holm
p < 0.001; cell level 32 vs 5 cells, p < 0.001. Every seat is significant on its own (p < 0.001). `key_door`, the
first room of every tower, goes from 0% to 100% in self-play. This is the largest effect in the project: the
learner's mistakes take it to states the demonstrations never cover, and labelling exactly those states fixes it.
Gains flatten after round 3-4 (round 5 is within noise of round 4); the ceiling (oracle) is 90%. Caveat: round 4
was chosen as the game's default by looking at these test seeds; confirm on fresh seeds before quoting it as the
final number. No learned model clears `launch` in self-play yet (it needs both characters to line up and one to
punch the other at the right moment).

### 6.6 Personalisation (Q6): not yet answered

### 6.7 Mirroring predictors

Held-out next-choice prediction (log-loss, accuracy; lower log-loss is better). **[TODO: it-8 numbers.]** The
first run (it-7, 3,913 decisions, 577 held out) had mislabeled one-energy choices (Section 3 bug, fixed): prior
0.575 / 68.5%, counts 0.564 / 68.3%, logreg 0.548 / 73.8%, MLP 0.522 / 71.8%, CNN 0.668 / 66.2%, GRU 0.540 / 68.6%.
Learned models beat the count baseline; the CNN overfits at this data size. **[TODO]** buddy kindness vs the
partner's kindness *k* in play (the mirror should track *k*; a fixed persona should not).

---

## 7. Discussion

**Supported:** (0) real DAgger at the skill level nearly triples success (24% -> 60%); (1) posing the decision above key presses is necessary with this much data; (2) at the skill level
a listwise neural chooser is far better than a memoryless boosted one, and memory adds a large effect exactly when
no scripted partner reveals the puzzle's phase (self-play 22% vs 3%); (3) with perfect choices the scripted machinery clears 90% of rooms.

**Not (yet) supported:** skill buddy > spot buddy; GRU > transformer; anything learned from the player; the buddy
being a good partner (about a quarter of rooms next to a perfect partner).

**Limitations.** Scripted executors, option list and router (shared code with the expert); ~10 room templates
(held-out towers test robustness to mirroring, not new puzzles); non-independent trials; bot-generated prior and
the same bot as evaluation partner (the most favourable partner); one human tester who built the game; seat
mismatch between the player's data and the buddy's seat; inferred hindsight labels with a different definition of
an act than the bot's; one trained model per kind; hand-set hysteresis and decision period; success within 90 s
ignores how pleasant the partner is.

**Future work, in order of value.**
1. Benchmark `skill_none` and idle+partner; finish the transformer; fresh seeds.
2. Fine-tune the GRU on `skill_human.npz`; report task success and fidelity to the player separately.
3. **Teach a held-out room:** remove one room type from the prior, have the player demonstrate it k = 1, 2, 4, 8
   times, plot solve rate vs k for player-only, prior-without-room and prior+player.
4. Generalisation: train unmirrored / test mirrored; leave-one-room-type-out; the v2 rooms as an unseen set.
5. Skill-level DAgger with on-policy disagreement per round.
6. Failure taxonomy from replays (wrong skill / wrong target / executor failed / waiting on partner).
7. A small blinded human comparison (prior vs prior+player), takeovers per section as the outcome.

---

## 8. Conclusion

With minutes of data, where the decision is posed matters more than the model that makes it. Lifting the decision
to skills did not help by itself; it helped once the chooser could remember where in a room's procedure it was.
The result is a partner that clears about a quarter of rooms, not a finished companion, and one whose behaviour so
far comes from a scripted demonstrator rather than from its player. The tools to change that (a per-room benchmark
with an oracle, paired tests that respect the template structure, and a segmenter that turns play logs into skill
labels) are in place.

---

## Reproducing

    uv run python -m buddy_platformer.skills build --seeds 100-115
    uv run python -m buddy_platformer.skills train --kind boost --name skill_prior
    uv run python -m buddy_platformer.seqmodel train --arch gru --epochs 40   # also: transformer, none
    uv run python -m buddy_platformer.skills dagger --model skill_gru --rounds 3
    uv run python -m buddy_platformer.segment build
    uv run python -m buddy_platformer.bench run --models skill_gru,skill_prior --seeds 200-205
    uv run python scripts/run_idle_partner.py
    uv run python scripts/make_figures.py

## References

(Checked against publisher / proceedings / arXiv records on 2026-12-08 except where noted.)

- Agarwal, R., Schwarzer, M., Castro, P. S., Courville, A., Bellemare, M. G. (2021). Deep Reinforcement Learning at
  the Edge of the Statistical Precipice. NeurIPS 34. arXiv:2108.13264.
- Bain, M., Sammut, C. (1995). A Framework for Behavioural Cloning. Machine Intelligence 15, Oxford University
  Press, 103-129. (Year and pages uncertain: check.)
- Carroll, M., Shah, R., Ho, M. K., Griffiths, T., Seshia, S., Abbeel, P., Dragan, A. (2019). On the Utility of
  Learning about Humans for Human-AI Coordination. NeurIPS 32, 5175-5186. arXiv:1910.05789.
- Chen, L., Lu, K., Rajeswaran, A., Lee, K., Grover, A., Laskin, M., Abbeel, P., Srinivas, A., Mordatch, I. (2021).
  Decision Transformer: Reinforcement Learning via Sequence Modeling. NeurIPS 34. arXiv:2106.01345.
- Cho, K., van Merriënboer, B., Gulcehre, C., Bahdanau, D., Bougares, F., Schwenk, H., Bengio, Y. (2014). Learning
  Phrase Representations using RNN Encoder-Decoder for Statistical Machine Translation. EMNLP 2014, 1724-1734.
- Friedman, J. H. (2001). Greedy Function Approximation: A Gradient Boosting Machine. Annals of Statistics 29(5),
  1189-1232.
- Hochreiter, S., Schmidhuber, J. (1997). Long Short-Term Memory. Neural Computation 9(8), 1735-1780.
- Holm, S. (1979). A Simple Sequentially Rejective Multiple Test Procedure. Scandinavian Journal of Statistics 6(2),
  65-70.
- Ke, G., Meng, Q., Finley, T., Wang, T., Chen, W., Ma, W., Ye, Q., Liu, T.-Y. (2017). LightGBM: A Highly Efficient
  Gradient Boosting Decision Tree. NeurIPS 30, 3146-3154.
- Le, H. M., Jiang, N., Agarwal, A., Dudík, M., Yue, Y., Daumé III, H. (2018). Hierarchical Imitation and
  Reinforcement Learning. ICML 2018, PMLR 80, 2917-2926.
- McNemar, Q. (1947). Note on the Sampling Error of the Difference Between Correlated Proportions or Percentages.
  Psychometrika 12(2), 153-157.
- Pomerleau, D. A. (1989). ALVINN: An Autonomous Land Vehicle in a Neural Network. NIPS 1, 305-313.
- Ross, S., Gordon, G., Bagnell, J. A. (2011). A Reduction of Imitation Learning and Structured Prediction to
  No-Regret Online Learning. AISTATS 2011, PMLR 15, 627-635.
- Strouse, D. J., McKee, K. R., Botvinick, M., Hughes, E., Everett, R. (2021). Collaborating with Humans without
  Human Data. NeurIPS 34. arXiv:2110.08176.
- Sutton, R. S., Precup, D., Singh, S. (1999). Between MDPs and Semi-MDPs: A Framework for Temporal Abstraction in
  Reinforcement Learning. Artificial Intelligence 112(1-2), 181-211.
- Vaswani, A., Shazeer, N., Parmar, N., Uszkoreit, J., Jones, L., Gomez, A. N., Kaiser, Ł., Polosukhin, I. (2017).
  Attention Is All You Need. NeurIPS 30, 5998-6008.
