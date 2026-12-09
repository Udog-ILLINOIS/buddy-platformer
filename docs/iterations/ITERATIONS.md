# Iteration log

Each iteration: what changed, why, and the measured result. Results files live in `data/results/`.

## It-1 (Dec 8): skill buddy + DAgger (room set v1)
- GRU skill chooser, demonstrations only: 22-28% of puzzle rooms. + 4 DAgger rounds: 75 / 62 / 70%
  (self / blue+bot / orange+bot). Memory helps in self-play only. Transformer = GRU.
## It-2 (Dec 8): movement fixes
- No retargeting mid-jump (the buddy froze at the start): v1 puzzles 77 / 73 / 90%.
- Stuck watchdog (unreachable decoy ledges). Climb benchmark (`bench climb`): human 12.9 climbs/2 min,
  buddy 1.4-1.8; the executor (router) is the climbing bottleneck.
- Player data: 14-min solo session -> 12k labels. Fine-tune > retrain from scratch (0.7 climbs/2 min).
## It-3 (Dec 8-9): game iteration
- Solo endless mode; cozy style with altitude biomes; room set v3: key throw capped at ~1 tile above a
  jump, key door/relay rebuilt (bot 100%); one-way trapdoors back into cleared rooms.
- `personalize` command: fine-tune the prior on a player's sessions (strength knob).
## It-4 (Dec 9, in progress): kindness benchmark
- Goal: base buddy playable but not good on v3; selfish shortcuts that bite later (steal, stomp, shove,
  berry hogging, abandoning) vs kind acts (lift/jump-punch, fetch, catchable throws, waiting);
  persona bots with kindness k and reciprocity r; the buddy conditions on how it is treated and repays it.
- Benchmark (own designed test): partner personas k in {0,.25,.5,.75,1} x models, held-out towers.
  Metrics: rooms cleared and stalls by depth, buddy reciprocity (its kindness vs partner's), baseline vs GRU.
- v3 base pipeline running: bot demos on v3 -> GRU -> 2 DAgger rounds -> bench (bench_v3.jsonl).

## It-5: v3 base buddy (room set v3, throw cap, chutes)
- Bot demos on v3 seeds 100–115 (104,823 decisions) → GRU `skill_gru_v3` (held-out top-1 0.682), then 2 DAgger rounds (beta 0.3).
- Bench v3, seeds 200–205, success % (self / blue+bot / orange+bot):
  - skill_gru_v3: 20 / 27 / 27
  - skill_gru_v3_dag1: 53 / 55 / 60 ← "playable but not good" prior
  - skill_gru_v3_dag2: 73 / 65 / 80
- Results: `data/results/bench_v3.jsonl`.
