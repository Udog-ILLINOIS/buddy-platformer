# Mimic: learning to play like a particular person

Goal: a buddy that (1) **can** climb when the game is played properly, (2) **does** play like the
person it learned from, and (3) **isn't skewed** one way or the other. Trained only on play (raw key
presses), from scratch (no pretrained weights), with nothing anywhere saying what is good or bad.

## What the models see, and what they never see

- **Input, every frame** (`features.flat_features`, from the player's own point of view): own
  position and motion, the partner's relative position and motion, the nearest key / box / button /
  lever / door / lock / gate / platform, how recently each of the two waved, and a 13 x 19 tile
  patch around the player (one code per tile). Nothing else.
- **Output, every frame:** the keys: move (left / none / right), jump press, interact press, down.
- **Never seen:** any event, score or label about how the two treat each other. The game no longer
  scores anything (the old kindness tracker only runs inside the legacy kindness benchmark,
  `world.TRACK_SOCIAL`), nothing on screen judges, and no training loss or reward refers to it.
  A model can only learn what a person *does*.

## Data

Real games are recorded by a listener on the game's data port (`mimic/record.py`), in the same
format as everything else (`mimic/session.py`: the per-frame keys of both players + room restarts;
replaying them rebuilds the game exactly).

To measure the pipeline with a ground truth, **synthetic people** play the same game
(`mimic/users.py`): a persona bot (the coded agent) driven through a motor layer of personal habits:

| trait | what it does |
|---|---|
| `coop` (uniform 0..1) | how often they play for themselves (take the key, push past, go on alone) vs for the team (wait, lift, come back): behaviour only, fixed, never scored, no lean in the population |
| `lag` 0-6 frames | reaction delay |
| `hop`, `fidget`, `wave` | while waiting: little hops, steps side to side, waves |
| `answer` | when the partner waves ("over here" / "let's go"): comes over, sometimes waving back |
| `spam` | extra jump taps while running (only where it's safe) |
| `clumsy` | hesitates, mistimes jumps, wanders a moment |
| `teach`, `sloppy` | share of time they hold interact ("watch me"); while holding they play carefully, otherwise with `sloppy` extra clumsiness |

Population 0 (32 people) plays towers 0-3, each person with 3 partners in both seats, 6-minute
games, a third from the bottom and the rest from a random section up to 80 (so later sections are
seen too). Its last 4 people are held out for validation. Population 1 (8 different people) plays
towers 4-7 and is used **only for testing**: every test number is on people and towers no model
was trained on. Confidence intervals resample people (bootstrap), paired tests are Holm-adjusted.

## Models (`mimic/models.py`, `mimic/style.py`)

| model | what it is |
|---|---|
| prior | base rates (knows nothing about the moment) |
| logreg | linear on the numbers + one-hot of every patch cell |
| mlp | patch codes embedded, 2 x 256 hidden |
| cnn | patch codes embedded, 3 convolutions, joined with the numbers |
| gru | the cnn's per-frame summary through a GRU (sees the last seconds) |
| style-* | one shared policy + a style vector z per person: z = attention-pooled encoding of some of the person's frames (what they saw + what they pressed); the policy reads (now, z) |

The style model is trained the way individual-behaviour models are (McIlroy-Young et al. 2021,
behavioural stylometry; "Generative modeling of individual behavior at scale", 2025): z comes from
one session of a person and the loss is on their *other* sessions, so z must capture the person,
not the moment; with some probability the context is empty (z = 0 = the population model). A new
person is personalized by encoding their frames, optionally followed by fitting z alone by gradient
descent with the network frozen ("zfit").

No model gets its own previous keys as input (that teaches "keep doing what you did", the copycat
problem); the GRU sees its history of *observations* only.

## Experiments (`mimic/experiments.py`)

1. **Families from scratch**: NLL of the pressed keys per frame, move accuracy, move accuracy at the
   frames where the person changed move (the hard part), average precision of jump / interact presses.
2. **Style encoder**: NLL on a person's later sessions, given z from their first 0/1/2/5/10 minutes.
3. **"Watch me"**: frames inside a hold weighted x1 / x3 / x10; NLL on held-out people's watched
   frames (how they play when they mean it) and on the rest.
4. **Continual learning**: a held-out person's play arrives a minute at a time; each minute is
   predicted before it's learned from (prequential); then their later sessions, and everyone else
   (forgetting). Methods: frozen, scratch, finetune, replay, EWC (Kirkpatrick et al. 2017), head-only,
   style (re-encode z), zfit, style + finetune.
5. **Closed loop** (`mimic/dagger.py`, `mimic/gail.py`): the mimic plays a seat next to a partner.
   - behaviour cloning (iteration 0);
   - **DAgger** (Ross et al. 2011) as teacher-student: the student plays with person u's z, person u
     labels every state the student visited, the frames are aggregated, retrain;
   - **GAIL** (Ho & Ermon 2016) with **PPO** (actor-critic): a discriminator learns to tell the person's
     (state, keys) from the mimic's (conditioned on z); the only reward is looking like the person;
     a behaviour-cloning term anchors the policy to recorded play.

   Each is compared with the person themselves next to the same partner from the same starts:
   - **can it**: sections climbed, mimic / person;
   - **does it mimic**: per-person behaviour signature (moving, turns, jumps, interacts, airborne,
     speed, distance to partner, longest stand-still) and per-minute counts of every event the world
     reports for that player; correlation across people (does the mimic of a frequent jumper jump
     more?); a classifier two-sample test on 30 s clips (50% = indistinguishable);
   - **is it skewed**: mean (mimic - person) per behaviour with a bootstrap CI (0 inside = no lean).
