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

## It-6 (Dec 9-10): energy, mirroring, dilemma rooms
- Berries became energy: walking 0.02/frame, jump 4, very slow rest regen (0.01/frame after 2 s still;
  the one-energy room keeps 0.08). One energy = +1/3; at 3/4+ you carry one; auto-eat below 1/2;
  punch throws a spare that floats to a partner in reach. Down drops through thin platforms; trapdoors gone.
- Mirror buddy: an opportunity tracker sees every chance either player has to help or take (energy, gift,
  fetch, wait, steal, door, stone, exit, one-energy); the buddy predicts the player's P(selfish) per
  category and answers each opportunity the same way. Personas with latent kindness (some changing
  part-way, some reciprocal) give the training data. Signal check: kindness vs choice corr -0.22..-0.28.
- Four dilemma rooms (hold the door, stepping stone, fast exit, one energy): each has a kind and a
  selfish ending, scored +-1.5. Bot (scripted) bench v3 seeds 200-205: 84/84.
- Fixed: chooser-driven personas had the dilemma rolls inverted (kind ones took the selfish ending).

## It-7 (Dec 10): play feel from a session
- From play: tap = full jump; camera stays on you; no timed room resets with a person (R only);
  buddy waits until you are in a two-person room and never fumbles a step you are waiting on;
  6 energies per room + 1-2 per climb; keys go up one platform at a time (aim reaches 12 x 4 tiles);
  a rock by the walls of box rooms (boxes can't be wedged); moving platforms teal with a track,
  crumbling platforms cracked stone; the mood heart only flashes; a thread between the players shows
  how the buddy sees you (gold = friend, frayed grey = rival).
- Bots refuel: tired, they step off the plan to eat an energy (never down a climb), or catch their breath.
- Mirror predictors: logistic regression (hand features of the history) and an MLP as simple baselines,
  a causal 1D CNN (last ~15 decisions) and the GRU (whole history); prior and counts as reference lines.
- Research notes: `docs/buddy_interactions.md`.

## It-8 (Dec 11): scoring fix, predictor comparison
- First comparison (it-7 data, 90 towers, 3,913 decisions, 577 held out), log-loss / acc:
  prior 0.575 / .685, counts 0.564 / .683, logreg 0.548 / .738, MLP 0.522 / .718, CNN 0.668 / .662, GRU 0.540 / .686.
- A smoke test caught a scoring bug: in the one-energy room, eating it was credited as the *partner's*
  kindness whenever the eater was 5+ lower (always true: both enter at 6, the fetcher spends more), so a
  fully selfish pair logged energy_kind. Now: eating it while the partner is still tired = selfish.
- Those it-7 one-energy labels were wrong: re-collecting (it-8) and retraining all four.
- play / play_buddy.sh default to the best predictor (MLP so far).

## It-9 (Dec 11): polish (branch cloud/polish)
- New room set **v4**, the play default (`play`, `play_buddy.sh`): the v3 rules and teaching order, then
  a shuffled bag of rooms (never the same twice in a row, half mirrored), 150 rooms / ~4,500 tiles.
  One new co-op room, `spring_gate` (hold the gate open over a mushroom spring; the bouncer grows a
  bridge back down). **v3 is untouched** (tower fingerprints of v1/v2/v3/solo checked identical), so the
  benchmark on cloud/bench is not affected; mirror.py labels and what counts as kind/selfish unchanged.
- Zones (`zones.py`): seven biomes by height (glade, treetops, cliffs, clouds, sky ruins, starry night,
  beyond the sky), then endless laps of the sky biomes reshuffled, each lap a season (golden / frosted /
  blossom tint plus leaves, snow or petals). Banner on each new biome, a banner + confetti every 100 m.
- Climb quirks (v4 climbs only; puzzle rooms keep the normal rules): more springs in the glade, gusts on
  the cliffs (mid-air only, streaks warn ~1.5 s ahead, max 0.55 px/frame), more drifting platforms in the
  clouds, more crumbling stones in the ruins, lighter gravity in the stars (0.8) and beyond (0.65; springs
  keep their height). The scripted bot plans by simulating, so it handles all of them (smoke tests).
- HUD: height / best / zone / quirk panel, energy bars, "buddy sees you as a friend 72%" with a heart
  that cracks for a rival; key help on a soft panel; hints wrap.
- Buddy life (`life.py`, render only, a test checks the simulation is identical with and without it):
  heart / anger mark when helped / wronged (from the tracker's counts), a note for the helper, sweat when
  tired, blinks, looks at you, sits and dozes while waiting, waves from up ahead, hums if it likes you,
  a high five out of a room together (a snub with crossed arms if it sees you as a rival); E = wave
  (it waves back, shrugs "?", or turns its back).
- Screens: `docs/screens/` (`scripts/make_screens.py`).
- Playtests (`scripts/playtest.py`: whole towers, no room resets, like with a person; stalls saved as
  PNGs). The first bot-pair runs stalled within 2-5 rooms on every seed. **Same in v3** (seed 1 sat
  6+ min at room 2); none of it came from v4. The scripted bot had three tired-state loops:
  1. tired in a climb, it chased an energy 4 rows up that a tired hop can't reach, walking off its ledge;
  2. resting one hop at a time, it rested on crumbling stone, which gave way: back to the floor, forever;
  3. the door holder at 0 energy, on a "go" step, stood still on the button, where nobody regains energy.
  Fixes (bot.py, only when tired): in a climb, only energies within a tired hop; catch the breath once,
  up to 50, and never on crumbling stone; a tired bot not on a "hold" step walks off a door button.
  **Note for cloud/bench:** puzzle-room recipes are unchanged, but tired bots in climbs and in
  hold_the_door now behave as above (v3 too), so tower-length persona runs move on where they used
  to stall. Tracker labels unchanged.
- The ruins' crumble quirk softened (+0.3 to +0.2 crumbling) after the bot pair kept losing ledges there.
