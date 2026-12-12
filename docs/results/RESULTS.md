# Benchmark results (PARTIAL: task and mirror runs were still running at handback; continual not yet run)

Branch cloud/bench, code at commit be0347c. Data: data/mirror_decisions_it8.pkl from
mirror_train collect --seeds 100-189 --rooms 10 (90 towers, 2936 decisions; cut from 100-279 to keep the laptop usable).
The predictors are trained on seeds 100-189; the mirror benchmark uses towers 280-287 (catch speed 280-285), all held out.

## 2. Prediction

Command: `python -m buddy_platformer.suite predict --data data/mirror_decisions_it8.pkl`

### 2. Prediction: does it know you? (5-fold CV over 90 towers, 2932 predicted choices)

Training: Adam lr 3e-3, up to 40 epochs; the number of epochs is chosen per fold by early stopping on every 5th training tower (never the test fold), then retrained on all training towers. Chosen epochs per fold: logreg [30, 28, 28, 40, 35]; mlp [18, 26, 20, 9, 29]; cnn [9, 6, 7, 7, 9]; gru [40, 24, 31, 20, 28]

Data check: the personas' selfish rate by their kindness k at the time (target decisions; P(selfish) = 1 - k + per-category noise, reciprocal personas drift with treatment):

| k | selfish rate, not reciprocal | selfish rate, reciprocal |
|---|---|---|
| 0.0-0.2 | 0.71 (n=204) | 0.50 (n=415) |
| 0.2-0.4 | 0.60 (n=298) | 0.37 (n=295) |
| 0.4-0.6 | 0.46 (n=274) | 0.33 (n=313) |
| 0.6-0.8 | 0.28 (n=233) | 0.37 (n=317) |
| 0.8-1.0 | 0.16 (n=281) | 0.34 (n=302) |

| predictor | log-loss (lower better) | accuracy | Brier | calibration error |
|---|---|---|---|---|
| prior (population rate) | 0.660 [0.646, 0.673] | 62% [58, 65] | 0.234 | 0.030 |
| counts (your rate) | 0.653 [0.631, 0.673] | 61% [59, 64] | 0.231 | 0.056 |
| logistic regression | 0.639 [0.623, 0.655] | 62% [59, 65] | 0.225 | 0.020 |
| MLP | 0.636 [0.617, 0.654] | 63% [61, 66] | 0.223 | 0.013 |
| causal CNN | 0.656 [0.639, 0.672] | 60% [57, 62] | 0.232 | 0.044 |
| GRU | 0.646 [0.629, 0.661] | 62% [60, 65] | 0.228 | 0.039 |
| k-oracle (knows the persona's kindness k; reference) | 0.622 [0.604, 0.641] | 66% [63, 68] | 0.217 | 0.017 |

Paired log-loss differences (negative = the first is better), bootstrap over towers; p adjusted for the number of comparisons in this table (Holm):

| comparison | difference | p | p (Holm) |
|---|---|---|---|
| logistic regression - counts (your rate) | -0.014 [-0.023, -0.005] | 0.002 | 0.014 |
| MLP - counts (your rate) | -0.017 [-0.025, -0.009] | <0.001 | 0.005 |
| causal CNN - counts (your rate) | +0.003 [-0.009, +0.014] | 0.639 | 0.905 |
| GRU - counts (your rate) | -0.007 [-0.020, +0.005] | 0.243 | 0.905 |
| prior (population rate) - counts (your rate) | +0.007 [-0.006, +0.021] | 0.286 | 0.905 |
| MLP - logistic regression | -0.003 [-0.008, +0.002] | 0.205 | 0.905 |
| GRU - MLP | +0.009 [+0.000, +0.019] | 0.047 | 0.282 |
| causal CNN - MLP | +0.020 [+0.011, +0.029] | <0.001 | 0.005 |
| GRU - logistic regression | +0.006 [-0.003, +0.017] | 0.181 | 0.905 |

Catch speed: personas whose kindness changed midway (by at least 0.3): log-loss by the persona's own decisions since the change (fresh personas = the same people before any change):

| decisions | prior | counts | logistic regression | MLP | causal CNN | GRU | k-oracle | n |
|---|---|---|---|---|---|---|---|---|
| before | 0.597 | 0.526 | 0.550 | 0.531 | 0.542 | 0.520 | 0.511 | 156 |
| 0-2 after | 0.698 | 0.705 | 0.724 | 0.675 | 0.689 | 0.918 | 0.595 | 30 |
| 3-5 after | 0.652 | 0.661 | 0.627 | 0.573 | 0.645 | 0.558 | 0.602 | 19 |
| 6-10 after | 0.594 | 0.481 | 0.500 | 0.464 | 0.434 | 0.537 | 0.510 | 20 |
| 11+ after | 1.302 | 1.995 | 1.082 | 1.439 | 0.964 | 0.604 | 1.381 | 1 |

Learning curve: log-loss by how many of this player's choices it has seen:

| seen | prior | counts | logistic regression | MLP | causal CNN | GRU | n |
|---|---|---|---|---|---|---|---|
| 0 | 0.658 | 0.658 | 0.665 | 0.651 | 0.676 | 0.690 | 171 |
| 1-2 | 0.672 | 0.686 | 0.669 | 0.665 | 0.710 | 0.698 | 337 |
| 3-5 | 0.679 | 0.679 | 0.660 | 0.660 | 0.666 | 0.677 | 468 |
| 6-10 | 0.664 | 0.666 | 0.633 | 0.633 | 0.658 | 0.640 | 638 |
| 11-20 | 0.639 | 0.602 | 0.617 | 0.611 | 0.631 | 0.603 | 813 |
| 21+ | 0.665 | 0.672 | 0.636 | 0.635 | 0.640 | 0.643 | 505 |

Per category (log-loss; n):

| category | prior | counts | logistic regression | MLP | causal CNN | GRU | n |
|---|---|---|---|---|---|---|---|
| energy | 0.682 | 0.666 | 0.663 | 0.660 | 0.678 | 0.673 | 1880 |
| gift | 0.618 | 0.673 | 0.559 | 0.556 | 0.616 | 0.584 | 192 |
| fetch | 0.701 | 0.745 | 0.720 | 0.708 | 0.696 | 0.709 | 119 |
| wait | 0.659 | 0.660 | 0.654 | 0.651 | 0.676 | 0.667 | 438 |
| steal | 0.578 | 0.568 | 0.531 | 0.515 | 0.491 | 0.458 | 35 |
| door | 0.468 | 0.456 | 0.441 | 0.437 | 0.451 | 0.417 | 130 |
| stone | 0.572 | 0.535 | 0.505 | 0.526 | 0.508 | 0.477 | 126 |
| exit | 0.675 | 0.675 | 0.626 | 0.519 | 0.773 | 0.395 | 8 |
| dilemma_energy | 0.877 | 0.877 | 0.875 | 0.915 | 1.158 | 1.717 | 4 |

### Final models (mirror_train train: 80/20 split by tower, early stopping)

```
logreg: 30 epochs (early stopping on held-out training towers)
mlp: 18 epochs (early stopping on held-out training towers)
cnn: 9 epochs (early stopping on held-out training towers)
gru: 40 epochs (early stopping on held-out training towers)
prior    held-out log-loss 0.651  acc 0.639  (n=477)
counts   held-out log-loss 0.643  acc 0.614  (n=477)
logreg   held-out log-loss 0.626  acc 0.671  (n=477)
mlp      held-out log-loss 0.624  acc 0.669  (n=477)
cnn      held-out log-loss 0.655  acc 0.610  (n=477)
gru      held-out log-loss 0.666  acc 0.618  (n=477)
```

### Appendix: before early stopping (fixed 40 epochs), the CNN overfit

| predictor | log-loss (lower better) | accuracy | Brier | calibration error |
|---|---|---|---|---|
| prior (population rate) | 0.660 [0.646, 0.673] | 62% [58, 65] | 0.234 | 0.030 |
| counts (your rate) | 0.653 [0.631, 0.673] | 61% [59, 64] | 0.231 | 0.056 |
| logistic regression | 0.637 [0.621, 0.653] | 63% [60, 65] | 0.224 | 0.017 |
| MLP | 0.635 [0.616, 0.653] | 63% [60, 65] | 0.223 | 0.030 |
| causal CNN | 1.020 [0.968, 1.071] | 58% [56, 60] | 0.303 | 0.235 |
| GRU | 0.646 [0.627, 0.663] | 63% [60, 65] | 0.228 | 0.059 |
| k-oracle (knows the persona's kindness k; reference) | 0.622 [0.604, 0.641] | 66% [63, 68] | 0.217 | 0.017 |


## 1. Task (PARTIAL: only the BC rows so far; the DAgger and idle-next-to-partner rows are pending)

Command: `python -m buddy_platformer.suite task --run --workers 3` (v3 towers 200-205; resumable)

### 1. Task: does it clear rooms? (success rate, 95% CI over towers)

| buddy | drives both | next to scripted partner | median time to clear |
|---|---|---|---|
| idle (does nothing) | 0% [0, 0]  (n=84) | - | - |
| scripted (hand-coded) | 100% [100, 100]  (n=84) | - | 8.5 s |
| skill GRU, BC | 14% [10, 19]  (n=84) | 23% [17, 31]  (n=65) | 7.6 s |

Per room, next to the scripted partner (cleared / tried):

| room | idle (does nothing) | scripted (hand-coded) | skill GRU, BC |
|---|---|---|---|
| key_door | 0/0 | 0/0 | 4/5 |
| box_button | 0/0 | 0/0 | 0/5 |
| boost_ledge | 0/0 | 0/0 | 2/5 |
| hold_the_door | 0/0 | 0/0 | 0/5 |
| stepping_stone | 0/0 | 0/0 | 0/5 |
| hold_door | 0/0 | 0/0 | 2/5 |
| key_relay | 0/0 | 0/0 | 0/5 |
| fast_exit | 0/0 | 0/0 | 1/5 |
| one_energy | 0/0 | 0/0 | 0/5 |
| elevator | 0/0 | 0/0 | 2/5 |
| launch | 0/0 | 0/0 | 0/3 |
| box_weight | 0/0 | 0/0 | 2/5 |
| lanes | 0/0 | 0/0 | 2/3 |
| launch_catch | 0/0 | 0/0 | 0/4 |

Paired differences (same tower, room, seat), bootstrap over towers:

| comparison | seat | difference | p | pairs |
|---|---|---|---|---|
| skill GRU, BC - idle (does nothing) | both | +14 pts [+10, +19] | <0.001 | 84 |

Why failed trials failed (the model's seat; 'up' = above the room at the 90 s limit; resets = falls out of the room or spike hits, mean per failed trial):

| buddy | seat | failed | never left the floor | climbed partway | model's side up, partner's not | partner's side up, model's not | one up, one not (drives both) | both up, not settled | resets |
|---|---|---|---|---|---|---|---|---|---|
| idle (does nothing) | both | 84/84 | 84 | 0 | 0 | 0 | 0 | 0 | 0.0 |
| scripted (hand-coded) | both | 0/84 | 0 | 0 | 0 | 0 | 0 | 0 | - |
| skill GRU, BC | both | 72/84 | 51 | 18 | 0 | 0 | 3 | 0 | 0.0 |
| skill GRU, BC | w/ partner | 50/65 | 36 | 8 | 0 | 6 | 0 | 0 | 0.0 |
