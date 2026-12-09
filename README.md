# Buddy — a co-op platformer whose partner learns from you

CS441 final project. An endless tower: Doodle-Jump-style climbing sections that get
harder with height, alternating with co-op puzzles (buttons and gates, levers and
bridges, colour lanes, elevators, a heavy key you throw to your partner, boosting off
your partner's head, punching your partner across gaps).

## Play

    uv run buddy-play                    # a green PAL plays the first 10 puzzles with you, then
                                         # BUDDY (trained on your play with the pal) takes over
    uv run buddy-play --pal 0            # buddy from the start (learns from your past sessions)
    uv run buddy-play --buddy scripted   # hand-written partner that knows every puzzle
    uv run buddy-play --watch            # the bot plays both characters
    uv run buddy-play --seed 3           # a different tower
    uv run buddy-play --style cozy       # art direction: classic (default) | cozy | neon | paper
    uv run buddy-play --no-juice         # no dust, shake, hit-stop or intent flag
    uv run buddy-play --rooms v2         # the shorter v2 rooms (clips in docs/rooms_v2/); harness.py and
                                         # bench.py take --rooms v2 too

A/D or arrows: move. W/Up/Space: jump. J or X: punch (throws what you hold).
Tab: swap characters (the buddy drives the other one; your takeover frames are the
DAgger corrections). R: restart the section. Esc: quit (the session is saved to
`data/sessions/<time>/`: every frame's full state + actions, PNGs, examples, model).

## Styles

| `--style` | look |
|---|---|
| `classic` | the original flat slate look (default) |
| `cozy` | dusk in the treetops: grassy soil, planks, lanterns, hooded climbers, rounded cream panels; the look changes as you climb (below) |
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
- `render.py` (classic look, juice, HUD), `styles.py` (cozy / neon / paper), `heights.py` (cozy's biomes by altitude), `play.py`, `logger.py`, `harness.py`, `simulate.py`
