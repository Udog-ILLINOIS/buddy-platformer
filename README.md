# Buddy — a co-op platformer whose partner learns from you

CS441 final project. An endless tower: Doodle-Jump-style climbing sections that get
harder with height, alternating with co-op puzzles (buttons and gates, levers and
bridges, colour lanes, elevators, a heavy key you throw to your partner, boosting off
your partner's head, punching your partner across gaps).

## Play

    scripts/play_buddy.sh [seed]         # the game: the scripted buddy on the endless v4 tower
    uv run buddy-play --seed 3           # a different tower
    uv run buddy-play --buddy mimic      # the learned mimic plays the buddy (see "Mimic" below)
    uv run buddy-play --buddy none       # no built-in buddy: drive it yourself over the control port

The screen has no words: your score (best height) and a clock that counts up. Nothing in the game
says what is good or bad: there is no kindness score.

**Moves.** A/D or arrows: move. W/Up/Space: jump (a tap is a full jump). S/Down: drop through the
thin platform you stand on. J, X or E: **interact**:
throw what you hold (a key, a spare energy), else punch your partner or a box in front of you (or flip
a lever), else wave: "hey, over here / let's go" (the buddy turns to look at you). **Hold** interact
to say "watch me": the buddy watches you, and the mimic models count those moments more.
R restarts the room, Esc pauses (Q quits). Your best height is kept in `data/record.json`.
Every game is recorded for the mimic (`data/mimic/sessions/human/`, local only; `--no-record` to skip).

**Three pieces** (`ports.py`, local TCP, one JSON object per line):

- **the game** (`play.py`): your window and your moves. It never waits more than a few ms on the buddy.
- **the data port** (47001): every frame, `{"f", "a": both players' [left, right, jump, interact, down],
  "ev": events, "s": compact state}`; room restarts as `{"f", "reset"}`. A new listener first gets
  `{"hello": {seed, rooms, buddy}}` and the replay so far, so it can rebuild the exact game
  (`World(load_level(seed, rooms))` stepped with the same actions: the simulation is deterministic).
- **the control port** (47002): `{"f": frame, "l", "r", "j", "i", "d"}` drives the buddy. A move that arrives late is dropped and the buddy stands still that frame.

The built-in buddy (`buddy.py`) is just one such client, started by the game as its own process: it
replays the data port into its own copy of the world and plans there, so its thinking never stalls
your frames. Write your own with `ports.Client` (see `buddy.py`, ~100 lines).

## Mimic: a buddy that plays like you (`mimic/`)

Learned from raw key presses only, from scratch, with no notion of good or bad anywhere. Method:
[docs/results/MIMIC_METHOD.md](docs/results/MIMIC_METHOD.md); results: [docs/results/MIMIC.md](docs/results/MIMIC.md).

    uv run buddy-play                                  # play a few games (each is recorded)
    python -m buddy_platformer.mimic.personal          # your style vector z from your games
    uv run buddy-play --buddy mimic                    # the buddy now plays like you

Rerun the research: `scripts/run_mimic.sh data scratch style watch continual dagger gail report`
(synthetic people stand in for players so every claim has a ground truth).

## The v4 play tower (`--rooms v4`, the default for play)

The v3 rooms and rules (v3 itself is unchanged: the benchmarks use it), plus:
- 150 rooms high (~4,500 tiles): after the teaching order every room comes out of a shuffled bag,
  never the same room twice in a row; one new room, `spring_gate` (hold the button so the gate
  over the mushroom spring opens; the bouncer grows a bridge back down).
- Seven biomes by height (`zones.py`, art in `heights.py`): mushroom glade, treetop village, misty
  cliffs, cloud islands, sky ruins, starry night, beyond the sky. Above the first pass (~250 tiles)
  the tower goes on in laps: the sky biomes reshuffled, each lap in a season (golden with falling
  leaves, frosted with snow, blossom with petals). A banner names each new biome; every 100 m
  gets a banner and confetti.
- Each biome's climbs have a quirk (climbs only; puzzle rooms keep the normal rules): springy
  mushrooms (glade), gusts that push you mid-air with streaks warning ~1.5 s before (cliffs), drifting
  platforms (clouds), crumbling stones (ruins), light gravity (stars, beyond the sky). The scripted
  bot plans by simulating, so it handles them too.
- The climbers have a little life (`life.py`, rendering only): a heart or an anger mark when the
  other one helps or wrongs them, a sweat drop when tired, blinking, looking at you, sitting down
  and dozing off while waiting, waving from up ahead, a high five when you come out of a room
  together (or a snub, arms crossed, if the buddy sees you as a rival), humming when it likes you.

## Styles

| `--style` | look |
|---|---|
| `classic` | the original flat slate look |
| `cozy` | (the game's look) dusk in the treetops: grassy soil, planks, lanterns, hooded climbers, rounded cream panels; the look changes as you climb (below) |
| `neon` | arcade night: dark blocks with glowing edges, robots, bloom + scanlines, pixel-font HUD |
| `paper` | a squared notebook page: ink outlines, pencil hatching, marker colours, sticky-note HUD |

`cozy` shifts with altitude (`heights.py`): mushroom glade -> treetops at dusk -> misty cliffs with
waterfalls -> cloud islands at sunset -> starry night with aurora and floating lanterns, then back and
forth between dusk and night in endless towers. Palettes, tile decoration, backdrops and ambient
particles blend over ~14 tiles. Screenshots: `docs/styles/cozy_heights/`, made with e.g.
`harness shot --style cozy --rooms v3 --frame 0 --chunk 9`.

Screenshots (same frame of the same autoplay): `docs/styles/<style>.png`. All art is drawn in
code (`render.py` = classic + shared juice, `styles.py` = the others). Juice works in every style
and is rendering only: landing dust, squash and stretch, punch hit-stop and screen shake, key
trail, button/lever/gate/unlock sparks, and an intent flag (a pennant, a dotted line and a word)
on the spot the buddy is heading for.

## Headless tools (no window)

    uv run python -m buddy_platformer.harness autoplay --seed 0 --stages 12 --gif out.gif
    uv run python -m buddy_platformer.harness clips --seed 0          # one GIF per puzzle
    uv run python -m buddy_platformer.harness validate --seeds 0-8    # can the bot clear every chunk?
    uv run python -m buddy_platformer.harness ascii --seed 0 --chunk 4
    uv run python -m buddy_platformer.harness replay data/sessions/<time> --gif replay.gif
    uv run python -m buddy_platformer.harness shot --style neon --frame 8500 --out shot.png   # one PNG, HUD included
    # autoplay, clips, replay and shot all take --style
    uv run python -m buddy_platformer.simulate demos|pair|dagger      # learning pipeline with a simulated player
    uv run python -m buddy_platformer.evaluate train      # fit all models on data/sessions
    uv run python -m buddy_platformer.evaluate selfplay --model goal_boost --seeds 0-7 [--with-bot]
    uv run python -m buddy_platformer.evaluate report     # table + Wilcoxon tests
    uv run python tests/smoke_test.py

## Code

- `world.py` deterministic simulation (no pygame); `config.py` constants
- `chunks.py` puzzle templates (each with a solution recipe) + procedural climbing + tower assembly
- `bot.py` scripted bot: plans jumps by simulating in a cloned world; follows recipes
- `features.py` model inputs (my state, partner, nearest objects, tile patch around me)
- `goals.py` the buddy: learns WHERE you go next, WHEN you leave a spot and WHEN you punch;
  the bot's jump planner does the moving. Retrains in a child process while you play
- `learn.py` the older per-frame key-press learner (a baseline)
- `evaluate.py` trains every model on your logs and lets each play both characters
- `play.py` the game; `ports.py` the data and control ports; `buddy.py` the built-in buddy process;
  `hud.py` the wordless HUD
- `mimic/` learning to play like a person: `session.py` / `record.py` (play logs), `users.py` /
  `synth.py` (synthetic people), `dataset.py`, `models.py` (prior, logreg, MLP, CNN, GRU),
  `style.py` (style encoder), `continual.py`, `closed.py` / `dagger.py` / `gail.py` (closed loop:
  DAgger teacher-student, GAIL + PPO actor-critic), `experiments.py`, `personal.py`
- `render.py` (classic look, juice, HUD), `styles.py` (cozy / neon / paper), `heights.py` (cozy's biomes by altitude), `logger.py`, `harness.py`, `simulate.py` (research tools)
