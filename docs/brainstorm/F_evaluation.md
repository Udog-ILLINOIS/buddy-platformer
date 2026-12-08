# F. Evaluation and report design (6 days, one person, CPU laptop)

Based on BRIEF.md and a read of `src/buddy_platformer/evaluate.py`. I could not run anything, and I did not read `goals.py`, so claims about offline metrics refer to what the brief reports, not to code I checked.

## 0. The one-paragraph plan

Make the **primary automated metric "sections cleared with a scripted partner, both roles, on 30 held-out towers"**, not self-play best height. Keep self-play as a secondary condition whose gap to the with-partner score is itself a finding. Pre-declare 6 comparisons, test them paired across tower seeds, Holm-correct, and report effect sizes with bootstrap CIs. Add a 2-hour blinded, randomized, single-subject human study comparing prior vs prior+you. Report the DAgger null honestly with a diagnosis.

## 1. What evaluate.py does wrong (ordered by how much it threatens the conclusions)

1. **Too few seeds for the number of tests.** `cmd_report` runs Wilcoxon on every model pair (up to 36 pairs for 9 models) with no correction. With n=8 the smallest possible exact two-sided p is 2/2^8 = 0.0078; Bonferroni over 36 pairs needs p < 0.0014. So no pair can survive correction, and the reported "p <= 0.04" results are uncorrected. The `len(seeds) < 5` gate also lets n=5 through, where the minimum p is 0.0625 and nothing can ever be significant.
2. **Seed 0 is the training tower and is pooled into the means and the tests.** The docstring says "seed 0 is the tower you played". It must be excluded from held-out results and shown separately. Also check that the DAgger "16 practice towers" and prior towers (100+) are disjoint from the evaluation seeds.
3. **Self-play is the headline, but the product is a companion to a human.** Carroll et al. (Overcooked-AI) showed self-play scores and with-human scores diverge sharply. Here self-play adds an artefact the human game does not have: the symmetric "both stand at the door" failure. `--with-bot` exists but only puts the model on orange (index 1), never blue, and is not in the report.
4. **No record of which model produced a row.** `selfplay.jsonl` is append-only, "latest run per (model, seed) wins", and rows carry no model hash, training-data hash, or timestamp. After a retrain, a table can mix old and new models across seeds. Without `--minutes`, runs of different lengths are mixed too.
5. **One trained model per kind.** Differences between "forest" and "boost" are confounded with one training draw. Training-seed variance is never measured (the MLP has `random_state=0`; I could not see the others).
6. **Test metric and table metric differ.** The table shows sections; the test is on best height. Pick one primary metric in advance.
7. **`±` is population SD (`ddof=0`) across seeds, unlabeled.** It is not a CI and understates spread at n=8.
8. **Floor effects and ties.** idle and frame models score 0 on most seeds. Wilcoxon drops zero differences, so the effective n is smaller than printed. `np.allclose` pairs are skipped silently rather than reported as identical.
9. **Collected but unused:** `first_frame_at_chunk` (time per section) never reaches the report. "Sections" is `max_chunk` = sections reached, not cleared, and the run is censored at 4 minutes without saying so.
10. **No dev/test split of seeds.** `YOU_WEIGHT = 5.0` and model choices have nothing to be tuned on except the seeds that are reported.
11. **No offline evaluation in this file,** and `cmd_train` fits on all sessions. Any held-out accuracy must be split by session or tower (grouped), never by row, because adjacent stops are near-duplicates.
12. Minor: `scripted --with-bot` is labelled `scripted+bot` but is just the bot; `--gif` is overwritten by each seed; `idle+bot` (the essential floor) is possible but not part of a standard run.

## 2. Research questions and hypotheses

| # | Question | Hypothesis (direction stated in advance) |
|---|---|---|
| RQ1 | Does predicting *where to go* beat predicting *key presses*? | Goal models clear more sections than frame models with the same data. |
| RQ2 | Within goal models, does model class matter? | boost >= forest > logreg, online and offline. |
| RQ3 | Does a scripted-demo prior help, and does fine-tuning on the player help further? | prior+you > prior > you-only with a scripted partner. |
| RQ4 | How many minutes of player data are needed? | prior+you beats prior after roughly 5-10 minutes; you-only needs far more. |
| RQ5 | Does self-play predict performance with a partner? | No: model rankings and absolute scores differ, mostly from the symmetric-choice failure. |
| RQ6 | Does offline next-spot accuracy predict online success? | Weakly: errors compound off the training distribution. |
| RQ7 | Did automatic DAgger help, and if not, why? | Expected null (already observed). Diagnose with on-policy error and a failure taxonomy. |
| RQ8 | With the real player, does the personalised buddy need fewer takeovers and feel better? | prior+you < prior on takeovers per section; higher "right place" rating. |

RQ3 and RQ8 are the headline. RQ5-RQ7 are the "what I learned" part and are cheap.

## 3. Metrics

**Primary (online):** sections cleared in a fixed sim budget (keep 4 min = 14,400 frames), partner = scripted bot, averaged over the model playing blue and orange.

**Normalised score** per seed, so towers of different difficulty are comparable:
`(score - idle+bot) / (bot+bot - idle+bot)`, clipped to [0, 1]. 0 = the partner gets no help, 1 = scripted ceiling.

**Secondary (online), all computable from the deterministic sim log:**
- Puzzle solve rate by puzzle type: solved within T seconds of entering the room (binary per puzzle instance).
- Time per puzzle, censored at T. Report median and the fraction censored; do not average censored times.
- Takeovers per section: scripted-expert takeovers in automatic runs, Tab takeovers in human runs. Also the fraction of frames under takeover.
- Stuck events per minute (no height progress for 15 s).
- Falls caused by buddy: a fall of the partner of at least k tiles where, in the previous 60 frames, the buddy (a) punched the partner, (b) stepped away while the partner stood on its head, or (c) left a button/lever spot that held the partner's gate, bridge or elevator. Hand-label 20 falls once to check the rule and report its agreement.
- Partner-in-the-right-place rate: fraction of puzzle frames where the buddy is within r tiles of the spot the scripted recipe assigns to its role. Companion metric: **wait time**, frames the partner stands on its own role spot before the buddy reaches its spot. This is the number that best matches "runs away randomly".
- Symmetry-failure rate (self-play only): fraction of puzzle frames where both characters target the same role spot.

**Offline (grouped by session, last session or leave-one-session-out):**
- Next-spot top-1, top-3, mean reciprocal rank.
- **Top-1 on "move" decisions only.** The "stay" baseline gets 53%, so 69% overall mostly reflects staying. Report stay-vs-move confusion and accuracy given the true label is a move. Baselines: stay, nearest spot, most common spot kind, random.
- Per-puzzle-type accuracy.
- Punch: precision-recall curve and average precision; precision/recall at the deployed threshold. Score at the **event** level (a predicted punch within ±10 frames of a real one counts), not per frame. With 145 positive frames there are perhaps a few dozen events, so the CI will be wide; say so.
- Leave model: AUC, Brier score, a 10-bin calibration plot.
- On-policy expert disagreement: on states visited by the learner, how often its chosen spot differs from the scripted bot's. This is the standard DAgger diagnostic and is what should fall across rounds.

## 4. Experiments

Seeds: **dev = 200-207** (tuning, debugging), **test = 1000-1029** (30 towers, touched only for final runs). Seed 0 reported on its own line as "training tower".

| Exp | Conditions | Partner | Seeds | Answers |
|---|---|---|---|---|
| E1 model comparison | idle, random-spot, frame_logreg/forest/mlp, goal_logreg/forest/boost, scripted | scripted bot, both roles | 30 test | RQ1, RQ2 |
| E2 prior and personalisation | you-only, prior, prior+you, prior+DAgger r4 | scripted bot, both roles | 30 test | RQ3 |
| E3 partner condition | top 4 models from E1/E2 | self-play; scripted; handicapped bot (reaction delay 0.3 s + 5% random spot); behaviour-cloned human proxy trained on sessions held out from buddy training | 30 test | RQ5 |
| E4 learning curve | you-only and prior+you at 0, 2, 5, 10, 20, all minutes of player data; chronological prefixes | offline on the last session (all points); online with scripted bot at 4 points | 15 test online | RQ4 |
| E5 ablations | goal_boost minus partner-goal feature; minus candidate-relative features; WHERE only vs +leave vs +punch; YOU_WEIGHT in {1, 5, 20}; any role/tie-break fix | offline for all; online for the 3 most interesting | 15 test online | why it works |
| E6 DAgger | rounds 0-4 | on-policy disagreement, takeovers per round, online score | 16 practice + 30 test | RQ7 |
| E7 failure taxonomy | 50 randomly sampled stuck events from prior+you | watch replays, label: wrong spot / right spot but navigator failed / never punched / waited on partner / other | - | RQ7, future work |
| E8 offline vs online | every model from E1, E2, E5 | scatter of offline move-accuracy vs online normalised score, Spearman rho with bootstrap CI | - | RQ6 |
| E9 human study | prior vs prior+you (+ scripted pal as reference) | the student | 12 fresh towers | RQ8 |

Training-seed robustness: retrain goal_boost, prior, prior+you with 3 training seeds each and rerun on the 30 towers. If that is too slow, do it on 10 towers and report it as a robustness table.

Compute: time one 4-minute run first. Total E1-E3 is about 30 seeds x 2 roles x ~17 conditions, roughly 1,000 runs; they are independent, so run one process per core. If a run costs more than ~60 s of wall time, cut the horizon to 3 minutes before cutting seeds.

Every result row should store: model file hash, training-data hash, role, partner type, seed, frames, code version, timestamp.

## 5. Statistics

**Design.** Everything is paired by tower seed. The unit of analysis is the tower, never the frame or the puzzle (puzzles within a tower are not independent).

**Planned comparisons (the family for multiple-comparison control), all on the primary metric:**
1. goal_boost vs best frame model (RQ1)
2. goal_boost vs goal_logreg (RQ2)
3. prior vs you-only (RQ3)
4. prior+you vs prior (RQ3)
5. prior+you with scripted partner vs prior+you self-play (RQ5)
6. prior+DAgger r4 vs prior (RQ7)

Apply **Holm** across these six. Everything else is exploratory and labelled so, with no significance stars.

**Test.** Wilcoxon signed-rank, exact, two-sided; or a paired sign-flip permutation test on the mean difference (10,000 flips), which handles ties cleanly. With n=30 the minimum p is far below any Holm threshold.

**Effect size and interval, reported for every comparison:**
- Mean paired difference in sections with a 95% paired bootstrap CI (resample towers, 10,000 draws, percentile).
- Probability of improvement P(A > B) over towers, ties counted as half, as in rliable.
- Optionally the matched-pairs rank-biserial correlation.

**Aggregates.** For the summary figure use the interquartile mean of normalised score with a stratified bootstrap CI (strata = towers, resampling training seeds within them where available), following Agarwal et al. 2021. Report the mean alongside.

**Binary outcomes** (puzzle solved or not, same puzzle instance under two models): McNemar exact test; solve rates per puzzle type with Wilson intervals. For pooled rates, bootstrap by tower so clustering is respected.

**Offline comparisons.** Per-example correctness of two models is paired, so McNemar is the natural test, but examples within a session are correlated: give a session-level (cluster) bootstrap CI on the accuracy difference. With few sessions this will be wide; report that rather than a row-level p-value.

**Floor cases.** For idle and frame models, report "cleared at least one section on k of 30 towers" rather than a rank test on a column of zeros.

**Power.** n=30 paired gives about 80% power for a standardised paired effect of about 0.5. n=8 only detects effects above about 1.1. The human study (n=12 pairs) detects about 0.9, so it can confirm a large effect only.

**Negative results.** For DAgger, report the CI on the difference and state the largest improvement it rules out. A flat line with a tight CI is a result.

## 6. Single-person human evaluation (honest N-of-1 design)

The claim is narrow by construction: "for this player, the buddy fine-tuned on their play is a better partner than the generic prior". A single-subject randomized design supports exactly that claim.

**Before starting**
- Freeze both models. No learning during the study; takeovers are counted, not trained on.
- Write the hypotheses, metrics, exclusion rules and the test into a dated file (a pre-registration).
- Pick 12 tower seeds never played or trained on (for example 2000-2011).
- A small launcher script draws the schedule from a fixed RNG seed, shows only "Trial 7", writes the condition to a sealed log, and uses the same buddy sprite and name for both conditions.

**Schedule**
- 12 blocks. Each block = one tower, played twice, once per condition, order randomized with 6 blocks each way.
- 3 minutes per trial, fixed. One unscored warm-up trial per sitting.
- Two sittings of 6 blocks on different days. About 40 minutes of play per sitting.
- Optional reference arm: the scripted pal as partner on the same 12 towers, run after the blinded trials (it is recognisable, so it cannot be blinded; report it as a reference only).

**Rules of play, fixed in advance**
- Take over with Tab only after the buddy has made no useful progress for 10 seconds (on-screen timer), then hand back when the step is done.
- R restarts are allowed and counted.

**Recorded per trial**
- Sections cleared, takeovers, fraction of frames under takeover, falls caused by buddy, wait time, restarts (all automatic).
- Three 1-7 ratings entered before unblinding: "the buddy was where I needed it", "fun", "frustrating".
- A guess of which model it was. Guess accuracy near 50% shows the blinding held; if it is high, say so.

**Analysis**
- Primary: takeovers per section cleared, prior+you minus prior, paired by tower. Randomization (sign-flip) test, which is valid here because the order was randomized; paired bootstrap CI on the difference.
- Check for an order effect (second play of a tower vs first) and report it; the counterbalancing removes it from the main contrast.
- Ratings: median paired difference and a sign test. Treat as supporting evidence.

**Limitations to state in the report**
- One participant, who built the game, supplied the training data and knows the hypotheses. Blinding reduces but does not remove bias.
- The player learns each tower on its first play; counterbalancing handles the average, not the interaction.
- Results say nothing about other players. If two friends can each give 15 minutes, add them as a descriptive, unblinded-to-nothing-extra pilot and do not pool them into the test.

## 7. Figures and tables

Figures (six, each answering one question):
1. Game screenshot with the candidate spots and the chosen spot drawn, plus the pipeline diagram (WHERE / WHEN-leave / WHEN-punch / navigator).
2. Main result: normalised score with a scripted partner for all models, dots per tower plus IQM and 95% CI.
3. Learning curve: score and offline move-accuracy vs minutes of player data, you-only vs prior+you, with CI bands and the prior as a horizontal line.
4. Partner condition: self-play vs scripted vs handicapped vs human-proxy for the top 4 models (grouped dot plot).
5. Offline vs online scatter with Spearman rho.
6. Human study: paired lines per tower for takeovers per section, prior vs prior+you.

Optional if space: puzzle-type solve-rate heatmap (model x puzzle type); DAgger on-policy disagreement by round; punch precision-recall curve.

Tables:
- T1 Data: sessions, minutes, choices, punch events, per source (you / bot prior / DAgger).
- T2 Offline: top-1, move-only top-1, top-3, MRR, punch AP, leave AUC, with baselines.
- T3 Planned comparisons: mean difference, 95% CI, P(improvement), raw p, Holm p.
- T4 Ablations: change in offline move-accuracy and online score.
- T5 Failure taxonomy: counts from 50 stuck events.
- T6 Human study: per-condition medians, paired difference, CI, blinding guess accuracy.

## 8. Report outline

I do not know the CS441 page limit; this budget assumes 6 pages and scales proportionally.

| Section | Pages | Content |
|---|---|---|
| 1 Introduction | 0.5 | The game, the goal (a partner that learns from you), contributions, headline number |
| 2 Related work | 0.4 | Behaviour cloning and DAgger; Overcooked-AI on self-play vs human partners; BASALT on human evaluation; rliable on reporting |
| 3 Game and data | 0.6 | Mechanics that matter for learning, logging, stops, Fig 1, T1 |
| 4 Method | 1.0 | Frame-level baseline; goal formulation, features, three sub-models, navigator; prior and fine-tuning; DAgger |
| 5 Evaluation protocol | 0.8 | Seeds and splits, partner conditions, metrics, planned comparisons, statistics, human protocol |
| 6 Results | 1.7 | E1/E2 (Fig 2, T3), learning curve (Fig 3), partner condition (Fig 4), offline vs online (Fig 5), ablations (T4), human study (Fig 6, T6) |
| 7 What did not work | 0.5 | DAgger null with CI, symmetric-choice failure, punch data scarcity, T5 |
| 8 Limitations and conclusion | 0.5 | Single player, scripted partner as a human stand-in, navigator dependence, next steps |
| Appendix | free | Feature list, hyperparameters, per-seed table, pre-registration text |

## 9. Six-day schedule for the evaluation work

- Day 1: fix the result schema (hashes, role, partner), both-role `with_bot`, dev/test seeds, `idle+bot` and `bot+bot` baselines; time one run.
- Day 2: metric extraction from logs (time per puzzle, wait time, buddy-caused falls, right-place rate); offline grouped evaluation with move-only accuracy.
- Day 3: freeze models. Launch E1-E3 overnight. Write the pre-registration; human sitting 1.
- Day 4: E4-E6 runs; human sitting 2; unblind.
- Day 5: statistics script, figures, failure taxonomy (about 1 hour of replays).
- Day 6: write. No new experiments.

If time runs short, cut in this order: E5 online ablations, handicapped/proxy partners in E3, training-seed robustness, the scripted reference arm of the human study. Do not cut: 30 held-out seeds, both roles, Holm on the six planned comparisons, the blinded human study.

## Sources

- Carroll et al., "On the Utility of Learning about Humans for Human-AI Coordination", NeurIPS 2019: https://arxiv.org/abs/1910.05789
- Agarwal et al., "Deep Reinforcement Learning at the Edge of the Statistical Precipice", NeurIPS 2021: https://arxiv.org/abs/2108.13264 ; rliable overview: https://research.google/blog/rliable-towards-reliable-evaluation-reporting-in-reinforcement-learning/
- Shah et al., "The MineRL BASALT Competition on Learning from Human Feedback": https://arxiv.org/abs/2107.01969
- Milani et al., "BEDD: The MineRL BASALT Evaluation and Demonstrations Dataset": https://arxiv.org/abs/2312.02405
- BASALT 2022 retrospective: https://arxiv.org/abs/2303.13512
- From memory, not re-checked online: Ross, Gordon and Bagnell 2011 (DAgger); Agresti, *Categorical Data Analysis* (McNemar and paired proportions); Holm 1979; the N-of-1 randomization-test literature.
