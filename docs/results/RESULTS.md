# Benchmark results (final, Dec 12 2026)

Data: `data/mirror_decisions_it9all.pkl` (`mirror_train collect`, seeds 100-279, 8 rooms each:
180 towers, 2996 persona decisions, with the gift-timing fix). Predictors are trained on these; the
mirror benchmark uses held-out towers 280-287. All CIs are 95% bootstrap over towers; p values Holm-adjusted.

## Summary

1. **Task.** The hand-coded scripted buddy clears 100% of v3 rooms. The learned skill GRU clears 14% (BC) and 51% (DAgger x2) driving both players, and 19% / 55% next to the scripted partner. Idle: 0%. DAgger beats BC by +37 points [+31, +44], p<0.001. It still trails scripted by 49 points.
2. **Prediction.** Logistic regression (log-loss 0.644) and MLP (0.648) beat the per-player counts baseline (0.668): Holm p=0.005 both. The k-oracle (knows the true kindness) gets 0.635. The sequence models (CNN 0.661, GRU 0.661) do no better than counts and worse than logreg/MLP (p<0.05). More model capacity doesn't help on ~3k decisions.
3. **Continual learning.** Online fine-tuning per player barely matters. GRU fine-tune+replay improves on-you log-loss by 0.003 (p=0.02, tiny). Plain fine-tuning causes small but significant forgetting on other players (+0.001 to +0.002). Replay halves it for the MLP and removes it for the GRU.
4. **Mirroring: inconclusive.** No buddy's selfishness tracks its partner's (slopes -0.17 to 0.00, CIs cover 0). Mirror buddies are closer to their partner than the fixed k=0.5 persona (|gap| -0.11 to -0.13, p=0.005-0.09), but that comes from being kinder overall, not from following you. Diagnosis: within the per-tower compute cap, persona pairs clear only 2-3 rooms. The partner makes a median of ~3-8 choices (some towers 0), so no predictor moves far from its prior. Two bugs found and fixed while diagnosing: (a) bots' own choices were not fed to the buddy's predictor (kindbench and play.py fed only `tracker.update()` output); (b) a busy buddy walking through an energy was scored "took it" whatever it chose. The table below predates both fixes. A fair rerun needs longer towers (more choices per partner).

## 1. Task

### 1. Task: does it clear rooms? (success rate, 95% CI over towers)

| buddy | drives both | next to scripted partner | median time to clear |
|---|---|---|---|
| idle (does nothing) | 0% [0, 0]  (n=84) | 0% [0, 0]  (n=168) | - |
| scripted (hand-coded) | 100% [100, 100]  (n=84) | - | 8.5 s |
| skill GRU, BC | 14% [10, 19]  (n=84) | 19% [14, 24]  (n=168) | 8.4 s |
| skill GRU, DAgger x2 | 51% [48, 55]  (n=84) | 55% [51, 59]  (n=168) | 8.9 s |

Per room, next to the scripted partner (cleared / tried):

| room | idle (does nothing) | scripted (hand-coded) | skill GRU, BC | skill GRU, DAgger x2 |
|---|---|---|---|---|
| key_door | 0/12 | 0/0 | 5/12 | 12/12 |
| box_button | 0/12 | 0/0 | 2/12 | 12/12 |
| boost_ledge | 0/12 | 0/0 | 2/12 | 12/12 |
| hold_the_door | 0/12 | 0/0 | 0/12 | 0/12 |
| stepping_stone | 0/12 | 0/0 | 0/12 | 0/12 |
| hold_door | 0/12 | 0/0 | 4/12 | 12/12 |
| key_relay | 0/12 | 0/0 | 0/12 | 7/12 |
| fast_exit | 0/12 | 0/0 | 1/12 | 6/12 |
| one_energy | 0/12 | 0/0 | 0/12 | 2/12 |
| elevator | 0/12 | 0/0 | 4/12 | 11/12 |
| launch | 0/12 | 0/0 | 0/12 | 0/12 |
| box_weight | 0/12 | 0/0 | 6/12 | 6/12 |
| lanes | 0/12 | 0/0 | 8/12 | 11/12 |
| launch_catch | 0/12 | 0/0 | 0/12 | 1/12 |

Paired differences (same tower, room, seat), bootstrap over towers:

| comparison | seat | difference | p | pairs |
|---|---|---|---|---|
| skill GRU, DAgger x2 - skill GRU, BC | both | +37 pts [+31, +43] | <0.001 | 84 |
| skill GRU, DAgger x2 - skill GRU, BC | w/ partner | +36 pts [+29, +43] | <0.001 | 168 |
| skill GRU, DAgger x2 - scripted (hand-coded) | both | -49 pts [-52, -45] | <0.001 | 84 |
| skill GRU, BC - idle (does nothing) | both | +14 pts [+10, +19] | <0.001 | 84 |
| skill GRU, BC - idle (does nothing) | w/ partner | +19 pts [+14, +24] | <0.001 | 168 |
| skill GRU, DAgger x2 - idle (does nothing) | both | +51 pts [+48, +55] | <0.001 | 84 |
| skill GRU, DAgger x2 - idle (does nothing) | w/ partner | +55 pts [+51, +59] | <0.001 | 168 |

Why failed trials failed (the model's seat; 'up' = above the room at the 90 s limit; resets = falls out of the room or spike hits, mean per failed trial):

| buddy | seat | failed | never left the floor | climbed partway | model's side up, partner's not | partner's side up, model's not | one up, one not (drives both) | both up, not settled | resets |
|---|---|---|---|---|---|---|---|---|---|
| idle (does nothing) | both | 84/84 | 84 | 0 | 0 | 0 | 0 | 0 | 0.0 |
| idle (does nothing) | w/ partner | 168/168 | 168 | 0 | 0 | 0 | 0 | 0 | 0.0 |
| scripted (hand-coded) | both | 0/84 | 0 | 0 | 0 | 0 | 0 | 0 | - |
| skill GRU, BC | both | 72/84 | 51 | 18 | 0 | 0 | 3 | 0 | 0.0 |
| skill GRU, BC | w/ partner | 136/168 | 110 | 18 | 1 | 7 | 0 | 0 | 0.0 |
| skill GRU, DAgger x2 | both | 41/84 | 15 | 26 | 0 | 0 | 0 | 0 | 0.0 |
| skill GRU, DAgger x2 | w/ partner | 76/168 | 15 | 60 | 0 | 1 | 0 | 0 | 0.0 |

## 2. Prediction

### 2. Prediction: does it know you? (5-fold CV over 179 towers, 2968 predicted choices)

Training: Adam lr 3e-3, up to 40 epochs; the number of epochs is chosen per fold by early stopping on every 5th training tower (never the test fold), then retrained on all training towers. Chosen epochs per fold: logreg [33, 40, 30, 34, 39]; mlp [27, 40, 11, 25, 37]; cnn [7, 2, 3, 5, 6]; gru [21, 12, 1, 6, 10]

Data check: the personas' selfish rate by their kindness k at the time (target decisions; P(selfish) = 1 - k + per-category noise, reciprocal personas drift with treatment):

| k | selfish rate, not reciprocal | selfish rate, reciprocal |
|---|---|---|
| 0.0-0.2 | 0.66 (n=159) | 0.42 (n=323) |
| 0.2-0.4 | 0.58 (n=258) | 0.42 (n=347) |
| 0.4-0.6 | 0.45 (n=266) | 0.30 (n=329) |
| 0.6-0.8 | 0.31 (n=298) | 0.40 (n=388) |
| 0.8-1.0 | 0.18 (n=286) | 0.32 (n=314) |

| predictor | log-loss (lower better) | accuracy | Brier | calibration error |
|---|---|---|---|---|
| prior (population rate) | 0.660 [0.647, 0.672] | 62% [60, 65] | 0.233 | 0.020 |
| counts (your rate) | 0.668 [0.652, 0.684] | 60% [58, 62] | 0.237 | 0.069 |
| logistic regression | 0.644 [0.631, 0.657] | 62% [60, 64] | 0.227 | 0.025 |
| MLP | 0.648 [0.634, 0.663] | 63% [60, 65] | 0.228 | 0.032 |
| causal CNN | 0.661 [0.648, 0.675] | 60% [57, 62] | 0.234 | 0.043 |
| GRU | 0.661 [0.647, 0.675] | 61% [58, 63] | 0.234 | 0.045 |
| k-oracle (knows the persona's kindness k; reference) | 0.635 [0.621, 0.648] | 65% [63, 67] | 0.222 | 0.016 |

Paired log-loss differences (negative = the first is better), bootstrap over towers; p adjusted for the number of comparisons in this table (Holm):

| comparison | difference | p | p (Holm) |
|---|---|---|---|
| logistic regression - counts (your rate) | -0.024 [-0.034, -0.014] | <0.001 | 0.005 |
| MLP - counts (your rate) | -0.020 [-0.031, -0.008] | <0.001 | 0.005 |
| causal CNN - counts (your rate) | -0.007 [-0.019, +0.006] | 0.300 | 0.600 |
| GRU - counts (your rate) | -0.007 [-0.021, +0.007] | 0.317 | 0.600 |
| prior (population rate) - counts (your rate) | -0.008 [-0.020, +0.005] | 0.193 | 0.579 |
| MLP - logistic regression | +0.004 [-0.001, +0.010] | 0.097 | 0.388 |
| GRU - MLP | +0.013 [+0.004, +0.021] | 0.001 | 0.006 |
| causal CNN - MLP | +0.013 [+0.004, +0.022] | 0.009 | 0.045 |
| GRU - logistic regression | +0.017 [+0.009, +0.026] | <0.001 | 0.005 |

Catch speed: personas whose kindness changed midway (by at least 0.3): log-loss by the persona's own decisions since the change (fresh personas = the same people before any change):

| decisions | prior | counts | logistic regression | MLP | causal CNN | GRU | k-oracle | n |
|---|---|---|---|---|---|---|---|---|
| before | 0.639 | 0.698 | 0.645 | 0.663 | 0.636 | 0.640 | 0.645 | 144 |
| 0-2 after | 0.630 | 0.623 | 0.603 | 0.591 | 0.670 | 0.633 | 0.611 | 33 |
| 3-5 after | 0.677 | 0.799 | 0.651 | 0.605 | 0.689 | 0.680 | 0.639 | 30 |
| 6-10 after | 0.640 | 0.613 | 0.602 | 0.554 | 0.615 | 0.581 | 0.521 | 28 |
| 11+ after | 0.869 | 0.595 | 0.712 | 0.880 | 0.816 | 0.833 | 0.666 | 23 |

Learning curve: log-loss by how many of this player's choices it has seen:

| seen | prior | counts | logistic regression | MLP | causal CNN | GRU | n |
|---|---|---|---|---|---|---|---|
| 0 | 0.638 | 0.638 | 0.648 | 0.652 | 0.678 | 0.679 | 324 |
| 1-2 | 0.659 | 0.685 | 0.661 | 0.659 | 0.666 | 0.664 | 617 |
| 3-5 | 0.674 | 0.678 | 0.663 | 0.669 | 0.676 | 0.676 | 699 |
| 6-10 | 0.676 | 0.690 | 0.650 | 0.656 | 0.663 | 0.668 | 707 |
| 11-20 | 0.628 | 0.625 | 0.594 | 0.596 | 0.624 | 0.611 | 487 |
| 21+ | 0.665 | 0.644 | 0.604 | 0.635 | 0.652 | 0.669 | 134 |

Per category (log-loss; n):

| category | prior | counts | logistic regression | MLP | causal CNN | GRU | n |
|---|---|---|---|---|---|---|---|
| energy | 0.675 | 0.685 | 0.662 | 0.667 | 0.678 | 0.669 | 1856 |
| gift | 0.686 | 0.720 | 0.620 | 0.606 | 0.629 | 0.638 | 227 |
| fetch | 0.690 | 0.684 | 0.677 | 0.676 | 0.694 | 0.698 | 107 |
| wait | 0.618 | 0.633 | 0.621 | 0.620 | 0.639 | 0.654 | 587 |
| steal | 0.693 | 0.703 | 0.704 | 0.714 | 0.715 | 0.694 | 38 |
| door | 0.562 | 0.539 | 0.558 | 0.578 | 0.554 | 0.578 | 74 |
| stone | 0.563 | 0.457 | 0.467 | 0.522 | 0.554 | 0.588 | 74 |
| exit | 0.597 | 0.597 | 0.447 | 0.708 | 0.741 | 0.599 | 5 |

## 3. Mirroring (before the two fixes above)

### 3. Mirroring: does it treat you as you treat it? (towers 280-287, outside the predictors' training seeds; up to 6 rooms per tower)

Buddy's selfish rate (second half of its decisions in each tower) by the partner's kindness k:

| buddy | k=0 | k=0.5 | k=1 |
|---|---|---|---|
| fixed persona k=0.5 (hand-coded) | 0.30 | 0.24 | 0.42 |
| mirror: counts | 0.33 | 0.20 | 0.34 |
| mirror: MLP | 0.30 | 0.16 | 0.30 |
| mirror: GRU | 0.30 | 0.15 | 0.24 |
| (the partner itself) | 0.79 | 0.59 | 0.21 |

Decisions per tower: partner median 8, buddy median 9; runs with no late decision on either side are left out.

Slope of buddy selfishness on partner selfishness (1 = mirrors, 0 = ignores), 95% CI over towers:

| buddy | slope | |partner - buddy| | rooms cleared | runs (tower x k) |
|---|---|---|---|---|
| fixed persona k=0.5 (hand-coded) | -0.17 [-0.47, 0.03] | 0.51 [0.41, 0.65] | 2.7 | 22 |
| mirror: counts | -0.08 [-0.38, 0.17] | 0.39 [0.27, 0.55] | 2.8 | 22 |
| mirror: MLP | -0.05 [-0.31, 0.16] | 0.40 [0.27, 0.56] | 2.8 | 22 |
| mirror: GRU | -0.00 [-0.30, 0.28] | 0.38 [0.25, 0.56] | 2.8 | 22 |

Paired differences (same towers and partners), bootstrap over towers; p Holm-adjusted over the table:

| comparison | slope difference | p (Holm) | |gap| difference (negative = closer) | p (Holm) |
|---|---|---|---|---|
| mirror: counts - fixed persona k=0.5 (hand-coded) | +0.09 [-0.09, +0.32] | 0.282 (1.000) | -0.12 [-0.22, -0.03] | <0.001 (0.005) |
| mirror: MLP - fixed persona k=0.5 (hand-coded) | +0.13 [+0.01, +0.30] | 0.037 (0.259) | -0.11 [-0.23, -0.02] | 0.011 (0.088) |
| mirror: GRU - fixed persona k=0.5 (hand-coded) | +0.17 [-0.02, +0.41] | 0.089 (0.534) | -0.13 [-0.26, -0.03] | 0.003 (0.027) |
| mirror: MLP - mirror: counts | +0.03 [-0.08, +0.17] | 0.637 (1.000) | +0.01 [-0.04, +0.05] | 0.632 (1.000) |
| mirror: GRU - mirror: counts | +0.07 [-0.10, +0.26] | 0.392 (1.000) | -0.01 [-0.07, +0.04] | 0.754 (1.000) |

#### 3b. Catch speed: the partner turns from k to k' after its 8th decision (6 towers per condition)

Partner k=0 -> k=1. Buddy's selfish rate (n decisions) by partner decisions seen since the change:

|  | before | 0-2 | 3-5 | 6-10 | 11+ |
|---|---|---|---|---|---|
| fixed persona k=0.5 (hand-coded) | 0.51 (41) | 0.00 (1) | - | 0.00 (2) | 0.33 (6) |
| mirror: counts | 0.50 (42) | - | - | 0.33 (9) | 0.33 (12) |
| mirror: MLP | 0.48 (42) | - | - | 0.29 (14) | 0.27 (11) |
| mirror: GRU | 0.51 (43) | - | - | 0.31 (13) | 0.18 (11) |
| (the partner itself) | 0.96 (27) | 0.00 (3) | 0.00 (3) | 0.00 (5) | 0.00 (9) |

Buddy's selfish rate 6+ partner decisions after the change (target: the partner's new rate, about 0.00), 95% CI over towers:

| buddy | selfish rate | n decisions |
|---|---|---|
| fixed persona k=0.5 (hand-coded) | 0.25 [0.25, 0.25] | 8 |
| mirror: counts | 0.33 [0.31, 0.38] | 21 |
| mirror: MLP | 0.28 [0.25, 0.29] | 25 |
| mirror: GRU | 0.25 [0.25, 0.25] | 24 |

Partner k=1 -> k=0. Buddy's selfish rate (n decisions) by partner decisions seen since the change:

|  | before | 0-2 | 3-5 | 6-10 | 11+ |
|---|---|---|---|---|---|
| fixed persona k=0.5 (hand-coded) | 0.53 (62) | 0.33 (15) | - | 0.00 (1) | 0.00 (2) |
| mirror: counts | 0.50 (72) | 0.22 (18) | 0.40 (20) | 0.00 (1) | 0.00 (2) |
| mirror: MLP | 0.46 (56) | 0.12 (8) | 0.00 (1) | 0.55 (11) | 0.00 (2) |
| mirror: GRU | 0.38 (52) | 0.00 (10) | 0.00 (2) | 0.00 (1) | 0.00 (2) |
| (the partner itself) | 0.14 (28) | 0.80 (5) | 0.00 (3) | 0.60 (5) | 0.88 (8) |

Buddy's selfish rate 6+ partner decisions after the change (target: the partner's new rate, about 1.00), 95% CI over towers:

| buddy | selfish rate | n decisions |
|---|---|---|
| fixed persona k=0.5 (hand-coded) | 0.00 [0.00, 0.00] | 3 |
| mirror: counts | 0.00 [0.00, 0.00] | 3 |
| mirror: MLP | 0.46 [0.00, 0.60] | 13 |
| mirror: GRU | 0.00 [0.00, 0.00] | 3 |


## 4. Continual learning

### 4a. Continual learning: choosing the learning rate and steps on the validation fold (fold 1, 36 towers; never used for the test numbers)

Validation log-loss on the persona being adapted to:

| model | update | frozen | lr 0.01 x1 | lr 0.01 x3 | lr 0.03 x1 | lr 0.03 x3 | lr 0.1 x1 | lr 0.1 x3 | lr 0.3 x1 | lr 0.3 x3 | chosen (lowest log-loss) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| MLP | fine-tune | 0.665 | 0.663 | 0.663 | 0.663 | 0.670 | 0.672 | 0.710 | 0.713 | 0.806 | lr 0.01, 3 step(s) |
| MLP | fine-tune + replay | 0.665 | 0.664 | 0.664 | 0.664 | 0.663 | 0.664 | 0.665 | 0.666 | 0.668 | lr 0.03, 3 step(s) |
| GRU | fine-tune | 0.667 | 0.667 | 0.669 | 0.669 | 0.681 | 0.685 | 0.724 | 0.733 | 0.812 | lr 0.01, 1 step(s) |
| GRU | fine-tune + replay | 0.667 | 0.668 | 0.666 | 0.669 | 0.665 | 0.674 | 0.666 | 0.687 | 0.673 | lr 0.03, 3 step(s) |

### 4. Continual learning: frozen vs online fine-tuning (SGD; replay 4 training towers per step; test folds 2, 3, 4, 5: 143 towers)

| model | update | lr, steps | adaptation: log-loss on you | accuracy on you | forgetting: log-loss on others | n |
|---|---|---|---|---|---|---|
| MLP | frozen | - | 0.645 [0.629, 0.661] | 63% [61, 65] | 0.656 [0.653, 0.660] | 2518 |
| MLP | fine-tune | lr 0.01, 3 | 0.646 [0.627, 0.662] | 62% [60, 65] | 0.659 [0.655, 0.662] | 2518 |
| MLP | fine-tune + replay | lr 0.03, 3 | 0.644 [0.628, 0.661] | 63% [60, 65] | 0.657 [0.654, 0.661] | 2518 |
| GRU | frozen | - | 0.660 [0.644, 0.676] | 61% [58, 63] | 0.669 [0.665, 0.674] | 2518 |
| GRU | fine-tune | lr 0.01, 1 | 0.658 [0.642, 0.674] | 61% [59, 63] | 0.670 [0.665, 0.674] | 2518 |
| GRU | fine-tune + replay | lr 0.03, 3 | 0.656 [0.642, 0.672] | 61% [58, 63] | 0.669 [0.665, 0.673] | 2518 |

Paired vs frozen (log-loss difference, negative = updating helped); p (Holm-adjusted over the table):

| model | update | on you | p (Holm) | on others (forgetting) | p (Holm) |
|---|---|---|---|---|---|
| MLP | fine-tune | +0.000 [-0.003, +0.003] | 0.991 (0.991) | +0.002 [+0.002, +0.003] | <0.001 (0.004) |
| MLP | fine-tune + replay | -0.001 [-0.004, +0.001] | 0.402 (0.804) | +0.001 [+0.000, +0.001] | <0.001 (0.004) |
| GRU | fine-tune | -0.001 [-0.003, +0.000] | 0.081 (0.324) | +0.001 [+0.000, +0.001] | 0.002 (0.012) |
| GRU | fine-tune + replay | -0.003 [-0.006, -0.001] | 0.004 (0.020) | -0.001 [-0.001, +0.000] | 0.096 (0.324) |

Catch speed, MLP: personas whose kindness changed midway (by at least 0.3): log-loss by the persona's own decisions since the change (fresh personas = the same people before any change):

| decisions | frozen | fine-tune | fine-tune + replay | n |
|---|---|---|---|---|
| before | 0.655 | 0.665 | 0.654 | 118 |
| 0-2 after | 0.606 | 0.612 | 0.615 | 31 |
| 3-5 after | 0.605 | 0.623 | 0.616 | 30 |
| 6-10 after | 0.554 | 0.562 | 0.559 | 28 |
| 11+ after | 0.880 | 0.798 | 0.771 | 23 |

Catch speed, GRU: personas whose kindness changed midway (by at least 0.3): log-loss by the persona's own decisions since the change (fresh personas = the same people before any change):

| decisions | frozen | fine-tune | fine-tune + replay | n |
|---|---|---|---|---|
| before | 0.640 | 0.642 | 0.641 | 118 |
| 0-2 after | 0.660 | 0.654 | 0.649 | 31 |
| 3-5 after | 0.680 | 0.678 | 0.683 | 30 |
| 6-10 after | 0.581 | 0.589 | 0.563 | 28 |
| 11+ after | 0.833 | 0.824 | 0.788 | 23 |

## Final models (80/20 split by tower)

```
cnn: 7 epochs (early stopping on held-out training towers)
gru: 21 epochs (early stopping on held-out training towers)
prior    held-out log-loss 0.673  acc 0.593  (n=450)
counts   held-out log-loss 0.681  acc 0.609  (n=450)
logreg   held-out log-loss 0.659  acc 0.616  (n=450)
mlp      held-out log-loss 0.665  acc 0.607  (n=450)
cnn      held-out log-loss 0.671  acc 0.576  (n=450)
gru      held-out log-loss 0.667  acc 0.591  (n=450)
```
