# CS 441 Final Project: Buddy, a partner that learns to play like you

Ewan McPhilliamy (ewanjm2). Code: https://github.com/Udog-ILLINOIS/buddy-platformer ·
Data card: https://github.com/Udog-ILLINOIS/buddy-platformer/blob/main/docs/DATA_CARD.md

## Problem description

**Motivation.** *(your text)*

**Use case.** *(your text)*

**Formalizing the ML problem.** Every frame (60 per second) the model sees the game from one player's
view: 63 numbers (own motion, the partner's relative position and motion, the nearest key / box /
button / door / platform, how recently each player waved) and the 13 x 19 tiles around the player.
It predicts that player's next keys: move (left / none / right), jump, interact, down. The buddy is a
model that presses keys the way a particular person would.

## ML approach

*(Approach-design paragraphs as agreed: frequency baseline, logistic regression, behaviour-cloning GRU,
hand-coded/solo bot, the proposed style-conditioned GRU + DAgger + GAIL, and the alternatives tried:
JEPA, plan + chunk, skill buddy.)*

**Innovation.**
- A style vector learned from raw play: an encoder turns a sample of a person's play into 16 numbers,
  trained so that a vector from one game predicts that person's other games.
- No reward anywhere: GAIL's only reward is "looks like the person".
- Continual learning: updating only the style vector as a person keeps playing tracks them without
  forgetting.
- Hindsight labels (where you stopped next, when you left, when you pressed) for the skill buddy, read
  from recordings with no hand annotation.

## Data

**Design.** Simulated players: a coded agent plus personal habits (reaction lag, hops, waves,
clumsiness, "watch me" holds), generated for this project; 104 players, 256 six-minute games.

| Split | Players | Towers | Hours of player time |
|---|---|---|---|
| Training | 28 (later 92) | 0-3 | 16.8 (42.4) |
| Validation | 4 | 0-3 offline, 8-9 in play | 2.4 |
| Test | 8 | 4-7 | 6.4 |

No player or tower is shared between splits. Real play: 11 of the author's own games, used only to
personalise the buddy and for the you-vs-buddy reports (not published). For benchmark part (b): 12
games of two coded bots (18 minutes).

**Innovation / effort.** Synthetic people give ground truth for "is this person X"; generation is
deterministic and fingerprint-checked; a recorder captures real play from the game's data port;
higher-level labels come free from game events in hindsight.

## Experiments & analysis

**Metrics.** Offline: negative log-likelihood (NLL) of the next keys, movement accuracy, accuracy at
direction changes. In play: climb (height reached vs the person), behaviour match (a classifier
tries to tell 30 s clips of buddy from person; 100% = it can't), coverage of the person's kinds of
action, all with 95% bootstrap intervals. Benchmark: height in tiles reached in 2 minutes next to the
coded bot on the test towers.

**Offline (held-out players).**

| Model | NLL | Move acc | Acc at direction changes |
|---|---|---|---|
| Frequency baseline | 0.713 | 79% | 45% |
| Logistic regression | 0.220 | 97% | 1% |
| MLP | 0.189 | 97% | 2% |
| CNN | 0.191 | 97% | 3% |
| GRU | 0.160 | 97% | 12% |
| Style-conditioned GRU | 0.147 | | |

Style vector: identifies a held-out player from one game 41% of the time (chance 12%). Continual
learning: re-fitting only the style vector improved prediction of that person's later games (NLL
-0.008, p = 0.001); fine-tuning the network forgot. Keyframe weighting x5 raised accuracy at
direction changes from 16% to 37%; "watch me" weighting, motion dropout and JEPA pretraining gave no
gain.

**In play, validation (held-out players, unseen towers).**

| Model | Climb vs person | Match | Coverage |
|---|---|---|---|
| BC GRU | 18% | | |
| Plan + chunk | 33% | | |
| Plan + GCSL | 33% | 22% | 86% |
| JEPA-pretrained | 28% [12, 47] | 78% | 75% |
| Annealed curated demos | 28% [11, 44] | 51% | 82% |
| GAIL, continued iteration 5 / 10 / 15 | 31% / **44% [21, 75]** / 36% | 79% / **78%** / 64% | 89% / 89% / 93% |
| Skill buddy (hybrid) | 21% [11, 32] | 41% | 24% |

**Benchmark (a): best version of each model, 2 min next to the coded bot, test towers 4-7 (v5).**

| Model | Training data | Height (tiles) | Sections |
|---|---|---|---|
| Solo bot alone (rules) | none | 124.5 | 10.0 |
| Plan + chunk | 42.4 h | 16.1 | 1.8 |
| Skill buddy (hybrid: learned choices, planner moves) | 3.2 h | 15.9 | 1.8 |
| GAIL (proposed) | 16.8 h then 42.4 h | 12.2 | 1.2 |
| JEPA | 42.4 h | 9.4 | 1.2 |
| BC GRU | 16.8 h | 8.4 | 1.2 |
| Held-out simulated players, same condition | | 15.6 | 1.8 |
| ... alone | | 19.2 | 2.0 |
| ... next to another simulated player | | 41.9 | 3.5 |
| The author (real recordings, other partners and room sets; 7 of 11 games, 4 under 2 min excluded) | | 36.6 (20.6-55.0) | 3.1 |

Sections start at 0 (the start room): 1 = entered the first climb but did not finish it.
One run per tower; differences of a few tiles are within noise.

**Benchmark (b): each model type retrained on 18 minutes of coded-bot play, same test.**

| Model | Height (tiles) |
|---|---|
| Skill buddy (hybrid) | 13.9 |
| Style policy (BC stage only; one "person", so no personalisation) | 5.4 |
| BC GRU | 3.1 |
| Plan + chunk | 2.9 |
| JEPA | 2.4 |

## Conclusions

- **Style is learnable from raw play.** GAIL reached 78% behaviour match (a classifier tells it from
  the person ~61% of the time), and the style vector identifies players far above chance.
- **Offline accuracy does not predict play.** BC predicts 97% of moves but froze in play (18% climb);
  closed-loop training (DAgger, then GAIL) was needed.
- **Competence is the gap.** On the benchmark, plan + chunk and the skill buddy matched held-out
  simulated players in the same condition (16.1 and 15.9 vs 15.6, within noise); BC, GAIL and JEPA
  did not finish the first climb on 3 of 4 towers, and they match their teachers' height better than
  their behaviour.
- **The benchmark's partner matters.** Simulated players climb 2.7x higher next to a cooperating
  partner than next to the coded bot, which never cooperates, so this benchmark cannot reward the
  co-op skills the game is built around.
- **Hybrids are data-efficient.** Trained on 18 minutes of expert play, the pure learned models fell to
  2-5 tiles, while the skill buddy kept 13.9: learning *what* to do from play and leaving *how* to
  move to a planner works with little data.

## Thoroughness / innovation

Held-out players and towers for validation and test; bootstrap intervals; a two-sample classifier for
behaviour match; nine continual-learning methods compared; negative results reported (JEPA, motion
dropout, "watch me" weighting, annealed curation); a rule-based baseline plus human references
measured in the same units; confounds checked (the simulated players' partner effect) and reported.

## Video

*(YouTube link)*: clips in docs/videos (bench_a_*, bench_b_*).

## Acknowledgments

Citations: see the list in the submission. AI assistance: Claude (Anthropic) wrote the code and
assisted with experiment design and writing. Group: solo project.
