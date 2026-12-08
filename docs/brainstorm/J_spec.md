# J. Implementation spec: hierarchical skill buddy

Method: static read of world.py, logger.py, bot.py, agents.py, play.py, evaluate.py, simulate.py,
chunks.py, goals.py, features.py, config.py, harness.py, levels.py. Nothing was run, so every
runtime claim (speed, success rates, whether `Nav` can route) is unmeasured. Paths are under
`src/buddy_platformer/`. Hour estimates are guesses.

## Part 1. The five open points, resolved

### 1. Events available for segmentation

`World.step` returns `ev` (world.py:750-843). A logged frame row is
`{type:"frame", f, t, human, act:[[l,r,j,p],[l,r,j,p]], src:[..,..], state:<snapshot BEFORE step>, ev}`
(logger.py:37-41; called at play.py:187-189). Separate rows `{type:"event", name, ...}` exist for
`swap`, `reset_chunk`, `buddy_mode`, `pal_left`, `goal_model`, `model_swap` (play.py:150-224).

Complete event list:

| Event | Fields | Line | Use |
|---|---|---|---|
| `throw` | pid, item key, aimed(bool) | world.py:503 | ends `throw`; `aimed` = was there a clear shot (style "risk") |
| `pickup` | pid, item key | :701 | ends `grab` or `catch` (not distinguished, see below) |
| `lever` | lever id, wire, on | :540, :556 | ends `lever`; **no pid** |
| `punch` | pid | :542 | empty-handed punch (not emitted for a throw or for the lever-while-holding case at :538-540) |
| `punch_hit` | pid, target key (`player1`, `box0`) | :552 | `punch_hit` on `player*` = launch |
| `button` | switch id, wire, pressed | :613 | press/release; **no presser** (a box can press too) |
| `power` | wire, on | :627 | gate/bridge/elevator state change (45-frame release delay, :624) |
| `jump` / `boost` | pid | :523 | `boost` = jumped off partner's head |
| `unlock` | "lock"/"door", chunk or door id, pid | :715, :736 | key used |
| `teleport` | door id, pid | :747 | ends `enter` |
| `chunk` | pid, chunk | :840 | new highest section = `advance`/exit done |
| `item_home`, `box_home`, `spring`, `spike`, `crumble`, `fell_out` | | :689, :829, :800, :595, :662, :816 | resets / noise |

Missing, and how to get each with no change to world.py (every frame row carries the full snapshot,
so use state diffs; this also works on the existing human sessions, which cannot be re-recorded):

| Wanted | Derivation | Cost |
|---|---|---|
| who flipped the lever | the pid with `act[pid][3]==1 and not state.players[pid].prev_punch and punch_cd==0` on that frame; tie -> the one whose `punch_box` overlaps the lever | 5 lines |
| catch vs grab | `pickup` is a `catch` if the last event on that key was a `throw` by the other player (this matches the bot's `catch` role, which also walks to a landed key, bot.py:476-480); else `grab` | 5 lines |
| who pressed a button | overlap of the button rect (`Switch.rect`, world.py:146-147) with player / box rects in the next row's state | 5 lines |
| box push | box `x` changes between consecutive snapshots (world.py:872), no `punch_hit` on that box, a player on the same level within `(BOX+PLAYER_W)/2+3` px moving that way | 10 lines |
| on partner's head | `state.players[i].support == "player{o}"` (world.py:436-437, 863); the jump off it is the `boost` event | 0 |
| landing | `on_ground` False -> True in consecutive snapshots | 0 |
| chunk restart | human: `reset_chunk` event row (play.py:156). Bot: **not logged** (bot.py:678 calls it silently) -> detect as both players jumping to `chunks[k].spawn` in one frame | 5 lines |

Consequence: do not replay sessions (bot resets make `harness.cmd_replay` diverge, harness.py:168-174).
Segment from stored states. No world.py edit is needed. Optional 1-line nicety: append `p.id` to the
two `lever` events (only play.py:228 reads `ev[0]`, so it is safe).

Also missing: the buddy's own chosen skill is not in the log. Add `log.event(frame, "skill", pid=, skill=, arg=)`
on every change (logger.py:44 takes arbitrary fields; `goal_dataset` ignores non-frame rows, goals.py:307).

### 2. Shadow scripted bot as labeller

What the code does with `ScriptedBot(world, control=())`:
- `act()` still steps every `Nav` and `RoleAction` for both players (bot.py:654-661, 672-673) and
  returns `[None, None]` (bot.py:741). Both roles are built `lenient=True` (bot.py:589).
- Outcome-based (stays in sync): filler climbing (`climb=True`: any landing above the waypoint
  counts, bot.py:270); gathering for a non-controlled player = "in the chunk and on the ground"
  (bot.py:662-664); `grab` (holding, :454), `throw` (:431-434), `catch` (:465), `lever` (any lever
  state change, :403-407), `push` (box on button, :490), `launch` (partner flying, :506),
  `enter` (`tele_lock`, :399), `stage_done` (both above the chunk top, :631-636).
- Not robust:
  - `go` finishes only within 10 px of the recipe's last waypoint (bot.py:371-374, 268). A learner
    standing elsewhere on the right ledge stalls the phase.
  - Phases only move forward, or back one on `failed` (bot.py:686). A dropped key or a partner who
    walked off the button is never re-labelled.
  - `follow_lead` (role swap when the other one took the key) only runs with exactly one
    non-controlled player (bot.py:701-703), so not with `control=()`.
  - **Hazard:** on every third failure the bot calls `w.reset_chunk` on the world it watches
    (bot.py:675-685). Set `shadow.retries = 0` before each `shadow.act()` so this never fires.
  - Cost: lenient navs call `planner.plan` on the real world (bot.py:298). Give the shadow a
    `NullPlanner` (`plan`/`plan_air` return None): arrival checks at bot.py:265-275 run before any
    planning, so tracking is unaffected and costs no clones.

So: a shadow bot gives the label `bot.actions[me]` (kind, args) only while the learner stays near the
recipe. It cannot be trusted alone. Stateless inference of the phase from the world state is not
possible either (a `go` postcondition does not persist: A stood on the button, then left).

Solution = two tiers, both using only existing bot code:

Tier 1, tracker (free): shadow bot with `NullPlanner`, `retries=0` guard, plus a copy of the
`follow_lead` swap applied to both players (if I hold the chunk key and my action is not
grab/throw while my partner's is, swap `roles` and `start_phase()`; same logic as bot.py:707-712).

Tier 2, expert from an arbitrary state by rollout search (the real answer to "what would the expert
do here"): for each candidate `(phase k, roles)`: clone the world, install a controlling bot at that
phase, play the clone, and keep the candidate that clears the chunk fastest. Installing a bot
mid-recipe needs no bot.py change:

```python
def bot_at(w, ck, phase, roles, control=(0, 1)):      # phase -1 = gather at spawn first
    b = ScriptedBot(w, control); b.stage = ck
    b.begin_stage()                                   # sets stage_frames/up_frames/recipe_done (bot.py:595-624)
    if phase >= 0:
        b.gathering, b.navs = False, {}
        b.roles, b.phase = roles, phase
        b.start_phase()                               # act() skips begin_stage since actions is set (bot.py:642)
    return b
```
Precedent for setting `stage` by hand: simulate.py:113-114. Candidates: phases
{tracker.phase-1, tracker.phase, tracker.phase+1, -1} x {roles, swapped roles} (swap only for
"A"/"B" recipes, bot.py:565), max 8 rollouts, each capped at 2400 frames. Label = that bot's
`actions[me]` at its first frame; then write `(phase, roles)` back into the tracker. If no
candidate clears the chunk: label `reset`, and in DAgger runs actually call `w.reset_chunk(ck)`
(what the bot itself does, and what R does for a person).

Tier 2 runs only (a) when the players enter a puzzle, (b) when the tracker phase has not changed
for 600 frames, (c) when a precondition of the tracker's current action is false (`throw` but I do
not hold the key and it is not in the air; `launch`/`boost` but partner not on my floor within 3
tiles; `catch` but no active key). Otherwise tier 1 labels are used. In filler chunks the label is
always `advance`. Rollout cost is unknown; test 1 measures it. If it is above ~3 s per search,
drop the +-1 phases and keep {tracker.phase, -1}.

Report wording: "DAgger with a planning expert: the expert's label is the first action of its best
completion from the learner's state".

### 3. Where SkillBuddy plugs in

play.py
- :56 add `"skill"` to `--buddy` choices (make it the default); :104 add to `modes`.
- :98-103 construct `SkillTrainer` + load `data/models/skill_prior.pkl` next to the Goal ones.
- :106-113 `make_buddy`: `if mode == "skill": return SkillBuddy(world, LearnedPolicy(skill_model, style))`.
  Same shape as `GoalBuddy(world, goal_model)` at :112. The call site is unchanged:
  `buddy.act(state, 1 - human)` at :184.
- :131, :197, :202, :203 `trainer.start(train_paths())` -> start both trainers (or pick by `args.buddy`).
- :206-214 `trainer.poll()` block: add `if isinstance(buddy, SkillBuddy): buddy.policy.model = new`.
- :147-150 Tab: nothing needed if `SkillBuddy.act` drops its skill when `me` changes (as goals.py:551).
- :151-157 R: call `buddy.reset()` (agents.py:14 exists, never called today) so the skill restarts.
- :256-263 speech bubble is hard-wired to `buddy.name == "pal"` and `buddy.bot.say()`. Change to
  `msg = buddy.say() if hasattr(buddy, "say") else ""` and give `ScriptedBuddy.say` = `self.bot.say()`.
  `SkillBuddy.say()` returns the intent text ("I'll get the key", "?" when unsure).
- After :189 add the skill log line: `if log and buddy.changed: log.event(world.frame, "skill", ...)`.
- :185 `sources` uses `buddy.name`, so learner frames are logged as src `"skill"` automatically.
- `--watch-model skill_boost` works through `make_players` (:78-82) with no change.

evaluate.py
- :36 add `SKILL_KINDS = ["skill_oracle", "skill_logreg", "skill_forest", "skill_boost"]` to `ALL`
  (argparse `choices=ALL` at :279).
- `make_players` :153: before the pickle load at :174 add
  `if name.startswith("skill_"): from .skills import make_skill_players; return make_skill_players(name, world)`.
  It builds two `SkillBuddy`s and cross-links `.partner` exactly like :183.
- `selfplay` :187-227 works as is. `with_bot` (:195-204) hard-codes the model on orange; add
  `buddy_id=1` and put `Lead` on `1 - buddy_id` (bot `control=(1 - buddy_id,)`).
- `cmd_train` :64: add `train_skill()` call; `cmd_report` :240 unchanged for tower runs.
- Per-puzzle benchmark goes in a new `bench.py` (point 4), not into `selfplay`.

simulate.py: nothing to edit. `cmd_prior` (:57-85) is the template for the new demo recorder;
`dagger_run` (:88-136) is the template for the new DAgger loop.

### 4. Per-puzzle benchmark

No snapshot machinery is needed. `World.reset_chunk(k)` (world.py:293-309) puts both players on
`level.chunks[k]["spawn"]` and sends that chunk's key and boxes home; on a freshly built world all
levers, locks, doors, wires and elevators are pristine, and free movers are a pure function of
`frame` (world.py:121). So:

```python
def puzzle_start(seed, k, jitter=0):
    w = World(load_level(seed=seed), seed=seed)
    w.reset_chunk(k)
    w.max_chunk = k; w.best_height = w.height_of(w.players[0])
    return w
```
This is the same state R produces in play. The bot accepts it: `bot.stage = k` then `act()` runs
`begin_stage` (bot.py:642).

`World.clone()` (world.py:253-277) is fine for planning and for rollouts inside the same puzzle,
but it shares `Switch` objects outside `active +-1` chunks (world.py:261-271) and the static
`grid`/`level`. For a long-lived save use `copy.deepcopy(world)` (plain data only), or just rebuild
as above.

Facts that shape the benchmark:
- Puzzle k (k < 10) is `TEACH_ORDER[k]` at chunk index `2k+2` (chunks.py:400-422); mirroring is a
  coin flip per tower (chunks.py:410). Puzzle rooms do not vary otherwise. So without jitter there
  are only 10 templates x 2 mirrors = 20 distinct start states, and "30 held-out towers" would
  repeat them. Add start jitter: each player's column drawn (rng seeded by `(seed, k)`) from free
  landing tiles in cols 2..23, at least 1.5 tiles from any key/box/button. Trials = 30 seeds x 10
  puzzles = 300 distinct paired trials per model.
- Success = both players `feet_row <= chunks[k]["top"]` and on the ground (the bot's own test,
  bot.py:631-636) within `T` frames. Start with T = 5400 (the bot's stage timeout, bot.py:746) and
  tighten to about 3x the scripted bot's median after test 1.
- Conditions: self-play (model on both), model as p0 with scripted p1, model as p1 with scripted p0.
- Record per trial: success, frames, events (throws aimed/unaimed, item_home, resets), last skill
  of each player (failure census).

### 5. Facing fix

- Facing is set from the move input before the punch is processed in the same call
  (world.py:506-508, then :532). So `Action(left|right, punch=True)` turns and punches in one frame.
  The turn frame moves the player `RUN_SPEED` = 2 px (config.py:11).
- Throw: `aim_throw` refuses only when the partner is more than 2 tiles behind (world.py:465); an
  unaimed throw goes `facing * TOSS_VX` (:496). Lever and launch use `punch_box`, which is on the
  facing side, 12 px deep (world.py:442-444, config.py:28).
- The skill executors reuse `RoleAction`, which already turns first: throw bot.py:436-438, lever
  :411-413, launch :515-516. So SkillBuddy gets the fix for free, provided the affordance generator
  supplies the facing: lever at `(tx, ty)` -> stand spots `(tx-1, ty)` facing +1 and `(tx+1, ty)`
  facing -1 (keep the standable ones; from the centre of the adjacent tile the fist covers the lever:
  right edge `tx*16-2`, reach 12 px); launch direction = sign of (far surface x - my x).
- Baseline fairness: patch `GoalBuddy` too (goals.py:576-579): compute `punch_extras` for both
  facings (flip `p.facing` temporarily), and if the other facing scores higher and passes the
  threshold return `Action(left=.., right=.., punch=True)`. About 8 lines. Report it as its own row
  ("spot + facing") so the abstraction comparison is not confounded by a motor bug.

## Part 2. Spec

### Module layout (all new; existing files get only the hooks listed in point 3)

```
skills.py    Skill names, Cand, affordances(), make_executor(), Router, SkillBuddy, policies
shadow.py    NullPlanner, bot_at(), Tracker (tier 1), expert_search() (tier 2), to_skill()
skilldata.py features, online collection (demos, DAgger), SkillModel, SkillTrainer
segment.py   sync_full(), segment_session() for human logs, validate_segmenter()
bench.py     puzzle_start(), run_puzzle(), cmd bench / report (McNemar, bootstrap, Holm)
tests/skill_test.py
```

### skills.py

```python
SKILLS = ["goto", "advance", "grab", "throw", "catch", "lever", "push", "launch",
          "fly", "boost", "enter", "wait", "follow"]          # + "reset" as a label only

@dataclass(frozen=True)
class Cand:
    skill: str
    col: float = 0.0        # target stand spot (tile coords), for features and Nav
    row: int = 0
    ref: int | None = None  # key / lever / box / door / platform id
    aux: int = 0            # facing (lever), direction (launch, push), button id (push)

def chunk_objects(w, ck) -> dict            # keys, levers, buttons, gates, boxes, doors, locks, elevators of chunk ck
def anchors(w, me, ck) -> list[Cand]        # goto targets, see below
def affordances(w, me) -> list[Cand]        # 8-25 legal candidates
def make_executor(c: Cand, w, me) -> RoleAction | Executor
def make_skill_players(name, world) -> [SkillBuddy, SkillBuddy]
```

Affordance rules (all from live world objects in my chunk and the one above; never from the recipe):

| Skill | Offered when | Executor |
|---|---|---|
| `wait` | always | `Action()` |
| `goto(anchor)` | one per anchor: left end / centre / right end of each surface within 11 rows up, 6 down (dedupe by `surface_span`, bot.py:45); every button tile; every elevator (`Target(plat=)`); surfaces above the chunk top are flagged `exit` | `RoleAction(("go", route))`, route from `Router` |
| `advance` | I am in a filler chunk | `Nav(paths[str(me)], climb=True)` exactly as bot.py:620-624 |
| `grab(key)` | active key in chunk, not held | `RoleAction(("grab",))` |
| `throw` | I hold a key | `RoleAction(("throw",))`, `partner_human` set when partner is human |
| `catch` | active key exists and I do not hold it | `RoleAction(("catch",))` |
| `lever(id, side)` | per lever, per standable side | `RoleAction(("lever", spot, facing))` |
| `push(box, button, d)` | box in chunk x each button not held by the box | `RoleAction(("push", (tx, ty), d))` |
| `launch(d)` | partner on the ground on my row within 3 tiles; d in {-1, +1} | `RoleAction(("launch", d))` |
| `fly(surface)` | I am airborne with `kb_vx != 0` (just punched) | `RoleAction(("fly", spot))` with `stage = 2` |
| `boost(surface)` | partner on the ground; surfaces 3-5 rows above the partner within 4 cols | `RoleAction(("boost", spot))` |
| `enter(door)` | teleporter in chunk (locked ones only if I hold the key) | `RoleAction(("enter", spot))` |
| `follow` | always | `Nav` to the partner's surface, stop 1.5 tiles away |

All `RoleAction.step` calls use `ctx = {"chunk": w.chunk_at(p)}` (bot.py:380).

```python
class Router:
    """goto over more than one jump. v0: Nav + Nav.detour (bot.py:227). v1 (only if the oracle
    gate fails on routing): surface graph per (template name, mirror), edges = surface-to-surface
    landings seen in bot demos, BFS -> list[Target]."""
    def route(self, w, me, cand) -> list[Target]

class Policy:                                   # interface
    def choose(self, w, me, cands, hist, partner_cand) -> tuple[int, np.ndarray]   # index, scores
class OraclePolicy(Policy)                      # shadow label -> nearest candidate (gate, upper bound)
class LearnedPolicy(Policy)                     # SkillModel scores (+ temperature from Style)
class FixedPolicy(Policy)                       # scripted list of skills, for unit tests

class SkillBuddy(Buddy):
    name = "skill"
    RECHECK = 30; MARGIN = 0.15
    def __init__(self, world, policy, planner=None)   # Planner(allow_push=False)
    partner: "SkillBuddy | None"
    cur: Cand | None; ex; hist: History; changed: bool; banned: dict
    def reset(self)                                # drop skill (R, Tab, takeover)
    def partner_cand(self) -> Cand | None          # partner.cur, or hard evidence for a human
    def say(self) -> str
    def act(self, state, me) -> Action
```

`act` loop: re-decide when (a) no skill, (b) executor `finished` or `failed`, (c) an event since last
frame: my or partner's `holding` changed, any lever/button/wire in the chunk changed, partner's skill
changed, I was punched, chunk changed, (d) every `RECHECK` frames. On (c)/(d) switch only if the
current candidate is no longer offered or `best > current + MARGIN` (stay is the default; no leave
model, no sampling). When both are SkillBuddies the lower id decides first and the other conditions
on it. `nav.failures > 6` bans that candidate for 240 frames (as goals.py:587-588).
Human partner intent (v1, no model): holds key -> `throw`; standing on a button -> `wait`; standing
still on the ground > 45 frames -> `wait`; else unknown.

### shadow.py

```python
class NullPlanner(Planner):  plan = plan_air = lambda self, *a, **k: None
def bot_at(w, ck, phase, roles, control=(0, 1)) -> ScriptedBot          # see point 2
class Tracker:
    def __init__(self, w, ck=None)            # ScriptedBot(w, control=()), NullPlanner
    def step(self) -> None                    # retries=0 guard; act(); both-player follow_lead swap
    def stale(self) -> bool                   # triggers (b) and (c) from point 2
    def label(self, me) -> tuple[str, tuple]  # RoleAction kind,args | ("gather", spot) | ("advance",)
def expert_search(w, tracker, max_frames=2400) -> dict | None   # {phase, roles, frames, labels:[.., ..]}
def to_skill(kind, args, w, me, cands) -> int | None            # label -> candidate index
```

`to_skill` mapping: hold -> `wait`; base(spot) -> `goto` nearest anchor until there, then `wait`;
go(list) -> `goto` anchor nearest the last waypoint (same surface required; an `exit` anchor if the
waypoint is above the chunk top); gather -> `goto` nearest anchor to the spawn spot; enter -> `enter`
door nearest the spot; lever(spot, facing) -> `lever` with that id and side; boost(spot) -> `boost`
whose surface contains the spot; push((tc, tr), d) -> `push` with the button at (tc, tr);
fly(spot) -> `wait` while on the ground, `fly` on the surface containing the spot once airborne;
grab / throw / catch / launch(d) map by name. Return None if nothing matches and count it
(coverage metric).

### skilldata.py

Features. One row per candidate = context (shared) + candidate block. All x-distances in tiles/10.

Context, about 60:
- me: holding, on_ground, facing toward partner, support one-hot (5, `features.SUPPORTS`), progress
  in chunk, chunk is puzzle, standing on a button, on an elevator, above chunk top.
- partner: dx, dy, holding, on_ground, support one-hot, on my head, I am on theirs, on a button, on
  an elevator, above chunk top, moving.
- chunk objects: free key exists, key airborne, locked door exists, lock exists, levers count and
  any on, buttons count and pressed count, red wire powered, green wire powered, any solid gate, any
  bridge off, box exists, box on a button, elevator exists and its `s`.
- role breakers: `|me-key| - |partner-key|`, I am nearer the key, I am higher than partner, I am
  nearer the exit column.
- history: my last finished skill one-hot (13), frames since (cap 600)/600, partner's last finished
  skill one-hot (13), partner's current skill one-hot (13) plus a "known" flag (masked to unknown
  on a random 30% of training rows so the model cannot lean on it).

Candidate, about 35:
- skill one-hot (13); is my current skill and arg (hysteresis); same skill and arg as partner's current.
- target dx, dy from me; dx, dy from partner; `|me-target| - |partner-target|`; I am nearer.
- target on my surface; on partner's surface; above chunk top (exit); row/chunk height; col/26.
- target on a button; that button is pressed; pressed by the partner; its wire is powered.
- lever: on; its wire powered. push: box-to-button distance; box already on it.
- throw: `aim_throw` is not None now. goto/catch while the partner holds the key: would the
  partner's throw reach me there (clone, move me to the anchor, `aim_throw`).
- launch: partner within punch reach now; something standable in direction d within 12 tiles.
- candidate banned in the last 240 frames.

```python
def context_features(w, me, hist, partner_cand) -> np.ndarray
def cand_features(w, me, c: Cand, cur: Cand | None, partner_cand) -> np.ndarray
def collect_demo(seed, stages=22, out=None) -> dict       # bot plays both; online rows + session log with "skill" events
def collect_bench_demo(seed, k, jitter) -> dict           # same, from puzzle_start (jittered starts = more distinct decisions)
def dagger_episode(model_blob, seed, k, jitter, beta=0.0) -> dict   # learner acts, shadow labels; returns rows + outcome
def dagger(rounds=3, seeds=range(100, 116), workers=8)    # aggregate, refit, per-round bench on held-out seeds
class SkillModel:   fit(d, weights=None), score(X), blob(), from_blob(blob)     # goals.make_scorer(kind), no class weights
class SkillTrainer: same interface as goals.GoalTrainer (start, busy, poll, version, choices)
def merge_weighted(prior, you, weight)                    # as evaluate.merge_weighted
```

Dataset dict: `X, y, group` (decision id), `chunk_name, mirror, seed, k, pid, source, round, weight`.
Rows are written online (live world in hand), so no state reconstruction is needed for bot and
DAgger data. A decision example = all candidates at one frame, one positive. Emit one at every label
change, plus every 30th frame inside a segment (teaches "keep going"), each with weight
`1 / (examples in that segment)`. Split by seed, never by row. Use `sample_weight`, not
`class_weight` (D finding 4: balanced weights inflate probabilities).

Label pipeline, three sources into one table:
1. Bot demos (truth): label = `to_skill(bot.actions[pid])` per frame, 16 towers x 22 stages plus
   16 seeds x 10 puzzles x 3 jitters from `puzzle_start`.
2. DAgger: at every learner decision point and every 30 frames, label = tracker (tier 1) or
   `expert_search` (tier 2). Learner's own features (its history, its partner's actual skill).
   Rows where `to_skill` is None or the label is `reset` are kept in a side table, not trained on.
3. Human sessions (segment.py): `sync_full(w, state)` = `goals.sync_world` extended with boxes,
   platforms (x, y, s), teleporter `locked`, wires, crumble, frame, player vx/vy/kb_vx/punch_cd,
   item vy/kb_vx/idle. Hindsight segmentation per character: terminating event -> label for the
   frames since that character's previous terminator:
   `pickup` (grab or catch, point 1), `throw`, `lever` (attributed), `punch_hit` on the partner
   (`launch(d)`; the partner's airborne span = `fly`), box reached a button after I pushed it
   (`push`), `boost` event then landed higher (`boost`), `teleport` (`enter`), `chunk` or left a
   filler upward (`advance`), stood >= 45 frames (`wait` if on a button, under the partner, or the
   partner had an active segment; else the walk before it is `goto(anchor)`), landed within 2 tiles
   of a partner who was already there (`follow`). Then the same row builder as 1.
   `validate_segmenter(seeds)`: run it on bot demo logs and compare with source-1 labels (agreement,
   confusion matrix). Human rows get `you_weight` = 5 (evaluate.py:37).

### bench.py

```python
def puzzle_start(seed, k, jitter=0) -> World
def run_puzzle(make, seed, k, jitter=0, mode="self"|"p0"|"p1", T=5400) -> dict
    # make(world) -> [player0, player1]; modes p0/p1 put a ScriptedBot(control=(other,)) on the other side
def cmd_bench(models, seeds="200-229", puzzles=range(10), modes=...)   # -> data/results/bench.jsonl, stamped with model hash
def cmd_report()   # success table per template x model x mode; McNemar on paired trials, Holm; bootstrap CI by seed
```

### Order of work (about 27 h)

| # | Task | h | Done when |
|---|---|---|---|
| 1 | bench.py `puzzle_start`, `run_puzzle`, scripted both sides, timing | 2 | test 1 passes |
| 2 | skills.py: `Cand`, `chunk_objects`, `anchors`, `affordances`, `make_executor`, `FixedPolicy`, `SkillBuddy` loop | 5 | test 2 passes |
| 3 | shadow.py: `NullPlanner`, `Tracker`, `to_skill`, `OraclePolicy` (tier 1 only) | 3 | test 3 runs |
| 4 | Debug the oracle gate; `Router` v1 only if routing is the failure | 3 | gate met |
| 5 | skilldata.py: features, `collect_demo`, `SkillModel`, `LearnedPolicy`; first BC bench | 4 | BC numbers on 300 trials |
| 6 | `bot_at`, `expert_search`, `dagger_episode`, `dagger` | 4 | curve over 3 rounds |
| 7 | play.py / evaluate.py hooks, `SkillTrainer`, skill log events, `say()` | 2 | playable with `--buddy skill` |
| 8 | segment.py: `sync_full`, `segment_session`, `validate_segmenter`; prior + you fit | 3 | agreement table |
| 9 | GoalBuddy facing patch + baseline rows on the bench | 1 | E1 table complete |

Cut order if late: 8 (use only Tab/skill-event data from new sessions), Router v1, tier-2 phases
+-1. Never cut 1, 3, 4.

### First three tests

1. **Benchmark sanity and timing** (`test_bench_scripted`): for seeds 200-205, k = 0..9, jitter 0
   and 1: scripted bot on both sides from `puzzle_start`. Assert success >= 95%, and that the same
   trial run twice gives identical frame counts (determinism). Print median frames per template and
   wall seconds per trial; time one `expert_search` on a clone. These numbers set `T`, the DAgger
   budget, and show whether the bot tolerates jittered starts (if not, jitter only the start
   columns within the spawn side).
2. **Executors and facing** (`test_executors`): with `FixedPolicy` and a scripted partner
   (`mode="p1"`), start each with `p.facing` set the wrong way: key_door `[grab, throw]` -> expect
   `["throw", pid, key, True]` within 900 frames; launch room, players placed on the launch ledge,
   `[launch(d)]` -> expect `["punch_hit", pid, "player1"]`; boost_ledge top, `[lever]` -> expect a
   `lever` event; box_button `[push]` -> expect the red `power` event. Also assert
   `8 <= len(affordances) <= 30` on every frame of a scripted run.
3. **Oracle gate** (`test_oracle_gate`): `skill_oracle` (both SkillBuddies driven by
   `OraclePolicy` over the tracker) on the test-1 trials, self-play and both scripted-partner modes.
   Assert label coverage (`to_skill` not None) >= 98% of frames, and success >= 80% of the scripted
   bot's per template. Any template below that is fixed before a model is trained; the failing
   template's last skills tell whether it is affordances, routing, or tracker sync.
