# Buddy: puzzle rooms v2 (agent I, level design)

Six new or reworked rooms plus a shrunk `box_button`, as paste-ready `chunks.py` templates.

**How these were checked.** The shell could read the project after all, so I ran the real sim from the scratchpad (nothing written to the project, bytecode disabled). Every room below was built with `build_tower`, played by `ScriptedBot` driving both characters, plain and mirrored, and its throws were scanned with `World.aim_throw`. Scripts: `/private/tmp/claude-501/s/629978372131/scratchpad/roomtest/` (`rooms.py`, `run2.py`, `aim.py`, `aim3.py`, `fall.py`, `dbg.py`).

Not checked: a human has not played any of these, and the "buddy mistake" outcomes are reasoned from the code, except the bridge fall in room 3, which I simulated.

## 1. Results

| Room | Replaces | Rows | Bot clears (plain + mirrored) | Colour-swapped | Bot median time |
|---|---|---|---|---|---|
| `mail_slot` | `key_door` | 9 | 12/12 | 6/6 | 8.0 s / 11.6 s mirrored |
| `stool` | `boost_ledge` | 10 | 12/12 | 6/6 | 7.8 / 6.2 s |
| `trust_bridge` | `hold_door`, `elevator` | 11 | 12/12 | 6/6 | 10.2 / 9.2 s |
| `window` | new | 11 | 12/12 | n/a (A/B roles) | 9.0 / 8.4 s |
| `relay` | `key_relay` | 11 | 12/12 | 6/6 | 8.5 / 14.6 s |
| `island_toss` | `launch`, `launch_catch` | 10 | 16/16 | 16/16 | 7.0 / 6.6 s |
| `box_button` (short) | `box_button` | 9 | 12/12 | n/a | 13.8 / 13.2 s |

- No resets were needed in any run.
- For comparison, the bot's times in the current 15-row rooms are 6 to 16 s (`elevator` 13.8 to 15.6 s is the slowest, `key_door` 6 to 7 s). The new rooms are not faster for a perfect bot. What they buy is 4 to 6 fewer rows each, an exit where the beat ends, and roles fixed by geometry.
- The slow mirrored times in `mail_slot` and `relay` come from the bot's gather step, not the room (flag B1 in section 6).

## 2. Physics, with the arithmetic

Per frame the sim does `vy += 0.18` and then moves, so the apex is the sum of `(v0 - 0.18k)` while positive. One tile is 16 px.

| Move | v0 | Apex | Design limit |
|---|---|---|---|
| Jump | 4.0 | 22 frames, 42.5 px = **2.65 tiles** | rise 2 yes, rise 3 no |
| Jump holding the key | 4.0 x 0.5 = 2.0 | 11 frames, 10.1 px = **0.63 tiles** | cannot climb even 1 tile |
| Boost off partner's head | 4.0 x 1.15 = 4.6 | 25 frames, 56.5 px = 3.53 tiles, plus 1 tile for the head = **4.53 tiles** above the partner's floor | rise 4 yes (8.5 px spare), rise 5 no |
| Boost holding the key | 2.3 | 13.6 px = 0.85, plus 1 = 1.85 tiles | a carrier on a head can step up 1 tile |
| Punch launch | 5.2 | 28 frames, 72.5 px = **4.53 tiles** | rise 4 yes |
| Punched while holding the key | 2.6 | 17.5 px = 1.09 tiles | 1.5 px over a 1-tile step: treat as no |
| Spring | 6.5 | 114 px = 7.1 tiles | unused here |

Horizontal reach (run speed 2 px per frame, body 12 px, coyote 8 frames):

- Level jump: 44 frames x 2 = 88 px = 5.5 tiles of travel; with body width and coyote the widest gap is about 7.25 tiles. A gap must be 8 or more to stop a jumper.
- Carrier hop: 22 frames x 2 = 44 px; widest gap about 4.5 tiles. A_design's Launch Delivery uses a 3-tile gap "a carrier cannot hop": a carrier can hop it.
- Punch launch drift: 3.0 x (1 - 0.97^57) / 0.03 = 82 px = 5.15 tiles with no input, plus up to 7 tiles of steering.
- Because gaps are leaky, every gate in these rooms is a **rise**, not a gap: rise 1 stops the carrier, rise 3 stops a lone jumper, rise 5 stops a boost.

Throw (`aim_throw`): tries launch speeds 3.0, 2.5, 3.5, ... up to 6.5, with `|vx| <= 8.5`, and accepts the first arc that reaches the partner's rectangle padded by 6 px without touching `#`, a closed gate, a lock, or the top of a thin platform on the way down.

- Measured: a throw from the floor reaches a catcher **8 rows up** under the ceiling (scan in `aim.py`: floor to standing row 1 in an 11-row room). So the `key_relay` docstring ("too far for one throw") is only true in a 15-row room. In short rooms a relay has to be forced by who can carry, not by range.
- Keys fly through grates `H` and also **fall through `B`/`O` tiles** (colour tiles are only solid to their player). A key must rest on `-` or `#`.
- A closed gate blocks the arc; an open one does not. Room 4 is built on this.

## 3. Layout rules I hit while testing (apply to any new room)

1. **The standing row above the landing must stay open.** Players arrive from the climb below at any column, and the filler's last waypoint is `(col, -2)`. So no wall, spike floor or pit can split the floor. Anything horizontal has to happen on a raised level.
2. **Never leave the key on the shared floor in a colour-role room.** In the first `relay` draft orange walked over the key during the gather, picked it up, and the room deadlocked. Fix: the key sits on a pedestal 3 rows up that only the fetcher's colour steps reach.
3. **A solid shelf directly under the ceiling cannot be mounted from the side** (the jumper bumps the slab at exactly shelf height). Give it a thin `-` lip to come up through.
4. **The bot's `throw` only shuffles along the surface it stands on.** If the arc exists only from another spot, add a `go` phase before `throw` (room 4).
5. **Two fixed-colour players sent to the same ledge can end up in the wrong order** (the bot's "aim for the free side" rule). Send them one phase at a time (room 6).

## 4. The rooms

Map legend as in `levels.py`. Column ruler on top; row `-1` is the `above` row.

### 4.1 `mail_slot` (h = 9, tier 0.0): first key room

```
   01234567890123456789012345
 0 ###########ZZZ############
 1 #......H.................#
 2 #......H..-----..........#
 3 #......H.................#
 4 #.K...........-----......#
 5 #---BBBBBBB..............#
 6 #..................----..#
 7 #....BB..................#
 8 #------------------------#
```

```python
def mail_slot() -> CB:
    """Key on a shelf only blue's steps reach; lock over a perch on the shared steps.
    Blue throws through the grate, orange catches under the lock."""
    b = CB("mail_slot", 9, 0.0).slab((11, 13), fill="Z").landing()
    b.hline(5, 1, 3).put(2, 4, "K")
    b.hline(5, 4, 10, "B").hline(7, 5, 6, "B")
    b.vline(7, 1, 3, "H")
    b.hline(6, 19, 22).hline(4, 14, 18).hline(2, 10, 14)
    b.spawn = [(7, 7), (19, 7)]
    b.recipe = [
        {"blue": ("go", [(5, 6), (4, 4)]), "orange": ("go", [(20, 5), (16, 3), (12, 1)])},
        {"blue": ("grab",), "orange": ("hold",)},
        {"blue": ("throw",), "orange": ("catch",)},
        {"blue": ("go", [(9, 4), (15, 3), (13, 1), (14, -1)]), "orange": ("go", [(10, -1)])},
    ]
    return b
```

- Hint: `"Blue steps lead to the key, the other steps to the lock. Throw it across."`
- Roles: blue fetches and throws (only blue can stand on the walkway). Orange climbs three shared steps and stands under the lock. Catching under the lock opens it at once.
- Arithmetic: blue 7 to 6 (rise 1) to 4 (rise 2). Orange 7, 5, 3, 1 (rise 2 each). Exit 1 to -1 (rise 2). Pedestal is 3 above the floor (3 > 2.65), so orange cannot jump to it, and the grate stops a drop from the perch. Blue with the key stands at row 4; the next step is rise 1 (> 0.63) and the lock needs row 1, so blue has to throw.
- Throw: 3 rows up, 2 to 10 columns. Scan: an arc exists from walkway columns 2 to 10, through the grate.
- After the throw blue has 2 hops (walkway to (15,3) is rise 1 over a 3-tile gap, then rise 2).
- Buddy mistake: Buddy leaves the perch, the dotted arc disappears; if you throw anyway the key drops to the floor. Either player picks it up and throws from the floor (scan: every floor column reaches the perch). Costs about 8 s. Mild on purpose: this is the tutorial.

### 4.2 `stool` (h = 10, tier 0.1): boost, then a button instead of a lever

```
   01234567890123456789012345
-1 ...............t..........
 0 ##########################
 4 #.r............T.........#
 5 #.OOOOOO...------........#
 7 #.......:::..............#
 9 #------------------------#
```
(rows 1-3, 6, 8 are empty)

```python
def stool() -> CB:
    """An orange ledge 4 up: orange jumps off blue's head, then stands on the button
    that grows blue's step. The door is on the far ledge."""
    b = CB("stool", 10, 0.1).slab().landing()
    b.hline(5, 2, 7, "O").put(2, 4, "r")
    b.hline(7, 8, 10, ":")
    b.hline(5, 11, 16).put(15, 4, "T").put(15, -1, "t")
    b.spawn = [(4, 8), (7, 8)]
    b.recipe = [
        {"blue": ("base", (4, 8)), "orange": ("go", [(6, 8)])},
        {"blue": ("base", (4, 8)), "orange": ("boost", (4, 4))},
        {"blue": ("hold",), "orange": ("go", [(2, 4)])},
        {"blue": ("go", [(9, 6), (13, 4)]), "orange": ("hold",)},
        {"blue": ("enter", (15, 4)), "orange": ("go", [(12, 4)])},
        {"blue": ("hold",), "orange": ("enter", (15, 4))},
    ]
    return b
```

- Hint: `"Orange ledge, orange jumper. Blue is the stool; orange holds the button for blue."`
- Roles: the ledge is orange-only, so orange is the jumper and blue the stool. Blue spawns on the stool spot. Nobody has to punch.
- Arithmetic: floor (row 8) to ledge (row 4) is rise 4: boost 4.53 clears it by 8.5 px, a lone jump (2.65) does not. Blue: floor to bridge rise 2, bridge to door ledge rise 2. Orange to the door ledge: level gap of 3 tiles (reach 5.5).
- The door replaces the 4-hop climb to a ceiling hole.
- Buddy mistakes: as stool it walks off, so you cannot get up (visible, costs seconds). As button holder it steps off while you stand on the bridge step: 0.75 s later (`GATE_CLOSE_DELAY` 45 frames) the step is gone and you drop 2 rows to the floor.
- Known alternative: orange can also boost blue straight to the door ledge (rise 4). Blue then has to come back through the door, because orange cannot follow. Harmless.

### 4.3 `trust_bridge` (h = 11, tier 0.2): the fair-punishment room

```
   01234567890123456789012345
-1 ....................t.....
 0 ##########################
 4 #r..................T..r.#
 5 #BBB...--:::::::::-------#
 6 #...---..................#
 7 #........^^^^^^^^^.......#
 8 #---.....................#
 9 #........................#
10 #------------------------#
```

```python
def trust_bridge() -> CB:
    """A 9-tile bridge over spikes exists only while someone stands on a button.
    Blue's button is on blue tiles; the far button returns the favour."""
    b = CB("trust_bridge", 11, 0.2).slab().landing()
    b.hline(8, 1, 3).hline(6, 4, 6)
    b.hline(5, 1, 3, "B").put(1, 4, "r")
    b.hline(5, 7, 8).hline(5, 9, 17, ":").hline(5, 18, 24)
    b.hline(7, 9, 17, "^")
    b.put(23, 4, "r").put(20, 4, "T").put(20, -1, "t")
    b.spawn = [(2, 9), (5, 9)]
    b.recipe = [
        {"blue": ("go", [(2, 7), (5, 5), (1, 4)]), "orange": ("go", [(2, 7), (5, 5), (7, 4)])},
        {"blue": ("hold",), "orange": ("go", [(12, 4), (23, 4)])},
        {"blue": ("go", [(7, 4), (13, 4), (18, 4)]), "orange": ("hold",)},
        {"blue": ("enter", (20, 4)), "orange": ("hold",)},
        {"blue": ("hold",), "orange": ("enter", (20, 4))},
    ]
    return b
```

- Hint: `"The bridge is only there while your buddy stands on the button. Then hold it for them."`
- Roles: the near button sits on blue-only tiles, so blue holds first and orange crosses first. Both roles are "walk to the marker and stay".
- Arithmetic: climb 9, 7, 5, 4 (rises 2, 2, 1). Bridge gap 9 tiles > 7.25 widest jump. Far ledge is 5 above the floor > 4.53, so no boost from below. The spike strip floats at row 7, leaving rows 8 and 9 open, so the floor stays enterable (rule 1). Crossing takes 9 x 16 / 2 = 72 frames (1.2 s); the grace after the holder steps off is 0.75 s.
- Buddy mistake: it steps off while you are on the bridge. You fall 2 rows onto spikes.
- **Needs sim change S1 to be fair.** With today's spikes (random safe launch) I simulated 40 falls from the bridge: 16 landed on the floor, 14 back on the left side, and **9 were thrown onto the far ledge**, which skips the puzzle. That is reward by RNG. With S1 (spikes in a puzzle room restart the section) the cost is fixed: both back at the spawn, about 6 s.
- Without S1: delete the `"^"` line. A fall is then 5 rows to the floor and a 3-hop climb back (about 4 s), still fair, less dramatic.
- Known alternative: a punch launch can carry a player across (5.15 tiles drift plus steering). They still have to stand on the far button for the partner, so the reciprocity beat survives.

### 4.4 `window` (h = 11, tier 0.3): the marker opens the throw

```
   01234567890123456789012345
-1 .....................t....
 0 ##########################
 5 #............g.......D...#
 6 ###########GG#############
 7 #........................#
 8 #K.........--............#
 9 #--.g....................#
10 #------------------------#
```

```python
def window() -> CB:
    """A solid floor splits the room; the only opening is a green gate. One holds the
    floor button so the other can climb through, and the upper button is the catching
    spot: standing on it opens the window for the key and then for the thrower."""
    b = CB("window", 11, 0.3).slab().landing()
    b.hline(6, 1, 24, "#").put(11, 6, "G").put(12, 6, "G")
    b.hline(8, 11, 12)
    b.hline(9, 1, 2).put(1, 8, "K").put(4, 9, "g").put(13, 5, "g")
    b.put(21, 5, "D").put(21, -1, "t")
    b.spawn = [(6, 9), (12, 9)]
    b.recipe = [
        {"A": ("go", [(4, 9)]), "B": ("go", [(11, 7), (13, 5)])},
        {"A": ("grab",), "B": ("hold",)},
        {"A": ("go", [(11, 9)]), "B": ("hold",)},
        {"A": ("throw",), "B": ("catch",)},
        {"A": ("go", [(12, 7), (10, 5)]), "B": ("hold",)},
        {"A": ("hold",), "B": ("enter", (21, 5))},
        {"A": ("enter", (21, 5)), "B": ("hold",)},
    ]
    return b
```

- Hint: `"Hold the green button so your buddy can climb through. Their button opens the window: throw the key up, then follow it."`
- Roles by spawn: A spawns beside the floor button and the key; B spawns under the step. The bot assigns A by distance to the first spot. This is the one room where both colours can take either role, so it is the test of whether Buddy reads position and not colour.
- Chain: hold, climb, stand on marker, carry, throw, catch, wait, follow, door. Five positional beats, no precision.
- Arithmetic: step rise 2, step to upper floor rise 2 through the open gate. The key pedestal is a thin tile 1 above the floor, so nobody picks the key up by walking past (rule 2), and the carrier walks off it (no jump needed). The carrier cannot reach the step (rise 2 > 0.63), so the key has to be thrown.
- Throw: 4 rows up through a 2-tile window. Scan: with the catcher on the button an arc exists from floor columns 10 to 12 only; with the catcher 2 tiles off the button, or left of the window, **no arc from any column**. So the dotted line appears exactly when Buddy is on its marker.
- The return favour is built in: the catcher must stay on the button, holding the key, until the thrower has climbed through.
- Buddy mistakes: (a) it leaves the marker before you throw: no arc, nothing lost. (b) it catches and runs for the door: the window shuts and you are stuck below until it comes back. This is the one stall in the set; the fix is in the buddy's skill ("stay until partner is up"), and it is a clean DAgger correction.
- Known alternative: with the gate open, a boost from the floor (rise 4) also gets a player up.

### 4.5 `relay` (h = 11, tier 0.4): throw, climb past, throw back

```
   01234567890123456789012345
 0 ##ZZZ###############...###
 1 #........................#
 2 #####--............OOOO..#
 3 #........................#
 4 #......BBB............OOO#
 5 #........................#
 6 #.K......BBB....OOOOOO...#
 7 #---.....................#
 8 #.....BBB...........OOO..#
 9 #........................#
10 #------------------------#
```

```python
def relay() -> CB:
    """Only blue's ladder reaches the key and the lock, and the key is too heavy to
    climb with. Blue throws it to orange on the orange ledge, climbs, and gets it back."""
    b = CB("relay", 11, 0.4).slab((2, 4), fill="Z").landing()
    b.hline(0, 20, 22, ".")
    b.hline(2, 1, 4, "#").hline(2, 5, 6)
    b.hline(7, 1, 3).put(2, 6, "K")
    b.hline(8, 6, 8, "B").hline(6, 9, 11, "B").hline(4, 7, 9, "B")
    b.hline(8, 20, 22, "O").hline(6, 16, 21, "O").hline(4, 22, 24, "O").hline(2, 19, 22, "O")
    b.spawn = [(7, 9), (19, 9)]
    b.recipe = [
        {"blue": ("go", [(7, 7), (3, 6)]), "orange": ("go", [(21, 7), (17, 5)])},
        {"blue": ("grab",), "orange": ("hold",)},
        {"blue": ("throw",), "orange": ("catch",)},
        {"blue": ("go", [(7, 7), (10, 5), (8, 3), (5, 1), (3, 1)]), "orange": ("hold",)},
        {"blue": ("catch",), "orange": ("throw",)},
        {"blue": ("go", [(5, -1)]), "orange": ("go", [(23, 3), (21, 1), (23, -1)])},
    ]
    return b
```

- Hint: `"Blue can reach the key and the lock, but not while carrying. Pass it to orange, climb, and call for it back."`
- Roles: blue fetches, throws, climbs, catches under the lock. Orange catches on its ledge, waits, throws. Each player throws once and catches once: this is the throw and catch showcase.
- What forces two throws: only blue's tiles reach the key (pedestal 3 above the floor) and the lock shelf, and a carrier cannot climb (0.63 < 1). So the key must leave blue's hands and come back. Range does not force it (see section 2).
- Arithmetic: blue 9 to 7 (rise 2) to pedestal 6 (rise 1, 2-tile gap); ladder 7, 5, 3, 1 (rise 2 each), onto the shelf through its thin lip (rule 3). Orange 9, 7, 5 and later 3, 1, out through an open hole (rise 2 each).
- Throws (scan): pedestal to orange ledge, 1 up and 14 across: arc from all pedestal columns. Orange ledge to blue under the lock at (3,1), 4 up and 13 across: arc from ledge columns 16 to 18 (the bot walks to that edge by itself).
- Orange's exit is an open hole, not a second lock: with a lock there, blue could throw from the floor straight to orange under it and skip the relay (scan confirmed that arc exists).
- Buddy mistakes: it is off its ledge when you throw: no arc, and a throw anyway drops the key to the floor (about 8 s to recover: the carrier on the floor throws up again). Buddy holding the key walks off the ledge: it lands on the floor still holding it and can throw from there. Nothing softlocks.
- Not forced: orange may catch lower (on the floor or the first orange step) and still reach the shelf with its throw from many columns. The ledge is the comfortable spot, not the only one.

### 4.6 `island_toss` (h = 10, tier 0.5): launch, grab, throw down, door

```
   01234567890123456789012345
-1 ..t.......................
 0 ##########################
 2 #................K.......#
 3 #..............OO-OOO....#
 6 #.D......................#
 7 #.-------................#
 9 #------------------------#
```

```python
def island_toss() -> CB:
    """The key is on an orange island nobody can jump to. Blue punches orange across
    from the pad, orange throws the key back down, blue carries it into the door."""
    b = CB("island_toss", 10, 0.5).slab().landing()
    b.hline(7, 2, 8).put(2, 6, "D").put(2, -1, "t")
    b.hline(3, 15, 20, "O").put(17, 3, "-").put(17, 2, "K")
    b.spawn = [(10, 8), (13, 8)]
    b.recipe = [
        {"orange": ("go", [(5, 6), (8, 6)]), "blue": ("hold",)},
        {"orange": ("hold",), "blue": ("go", [(4, 6), (7, 6)])},
        {"orange": ("fly", (17, 2)), "blue": ("launch", 1)},
        {"orange": ("grab",), "blue": ("go", [(6, 6)])},
        {"orange": ("throw",), "blue": ("catch",)},
        {"orange": ("go", [(12, 8), (6, 6)]), "blue": ("enter", (2, 6))},
        {"orange": ("enter", (2, 6)), "blue": ("hold",)},
    ]
    return b
```

- Hint: `"The island is orange. Blue: punch orange across from the pad edge, then catch the key and take it to the door."`
- Roles: the island is orange tiles (one plain tile under the key, because keys fall through colour tiles), so orange flies. Blue punches, then stays on the pad as the catcher and carries the key 4 tiles to the door.
- Arithmetic: floor to pad rise 2. Pad (row 6) to island (row 2) is rise 4: launch 4.53 clears it, and the flyer's head tops out at 23.5 px, below the ceiling at 16. Island is 6 above the floor (no jump, no boost). A boost from the pad reaches the height but drifts only about 4.4 tiles against the 7 needed, so the launch is required.
- Throw: 4 rows down, 9 to 14 across. Scan: an arc exists from every island column.
- Removed from `launch_catch`: the lever, the bridge, the 4-hop ladder and the walk home. Orange drops off the island and has one hop to the door.
- Buddy mistakes: as catcher it leaves the pad: the key lands on the floor, and whoever picks it up there can throw to someone on the pad (scan: all floor columns reach the pad). As flyer it does not steer: it lands back on the floor, about 5 s to reset.
- Still needs one punch from blue. If Buddy's launch skill is not reliable by Thursday, use the colour swap (section 5) only in the direction that makes the human the puncher.

### 4.7 `box_button`, shrunk (h = 9)

```python
def box_button() -> CB:
    b = CB("box_button", 9, 0.25).slab((11, 13), fill="R").landing()
    b.put(8, 7, "X").put(17, 7, "G").put(3, 7, "g").put(24, 7, "r")
    b.hline(6, 3, 6).hline(4, 7, 10).hline(2, 9, 15)
    b.spawn = [(4, 7), (6, 7)]
    b.recipe = [
        {"A": ("go", [(3, 7)]), "B": ("go", [(6, 7)])},
        {"A": ("hold",), "B": ("push", (24, 7), 1)},
        {"A": ("hold",), "B": ("go", [(14, 7)])},
        {"A": ("go", [(5, 5), (8, 3), (10, 1), (10, -1)]), "B": ("go", [(4, 5), (9, 3), (14, 1), (14, -1)])},
    ]
    return b
```

Same puzzle, 3 hops out instead of 7. Tested with tier 0.05; the tier only moves it in the order. Hint unchanged.

## 5. Optional helper: colour swap (so the human gets both roles)

Mirroring flips left and right but blue is still always the fetcher. This swaps the colours instead. Tested: 6/6 on each colour room, 16/16 on `island_toss`.

```python
def swapped(cb: CB) -> CB:
    """Same room with the colours exchanged, so the other player gets each role."""
    tr = str.maketrans("BO", "OB")
    cb.g = [list("".join(r).translate(tr)) for r in cb.g]
    other = {"blue": "orange", "orange": "blue"}
    cb.recipe = [{other.get(role, role): a for role, a in ph.items()} for ph in cb.recipe]
    return cb
```

Use it in `build_tower` next to the mirror coin flip. It also doubles the role coverage of the training data.

## 6. Changes outside `chunks.py`

| # | Where | Change | Needed? |
|---|---|---|---|
| S1 | `world.py`, `step` (the `spike_launch` call) | In a puzzle chunk, landing on spikes calls `reset_chunk` and emits an event instead of the random launch. About 6 lines. Climb sections keep the launch. | Needed for `trust_bridge` to be fair (9 of 40 simulated falls were thrown past the puzzle). Otherwise drop the spike line. |
| B1 | `bot.py`, `begin_stage` gather | For blue/orange recipes, send each colour to its own spawn spot. Today the left player takes the left spot, so in a mirrored colour room both walk to the wrong side first. | Optional. Rooms still clear; it costs 4 to 6 s (`relay` 8.5 s plain, 14.6 s mirrored). |
| R1 | `render.py` | Draw a floor marker at the recipe's stand spots; blink the bridge during the 0.75 s grace. | Optional, makes the mistake readable. |
| C1 | `chunks.py` | `HINTS` entries above; new `TEACH_ORDER`; optional `swapped`. | Yes. |

No new tile types, no new recipe verbs, no physics constants changed. Teleporter doors (`T`/`D` with `t` on the `above` row) as exits work with the bot's `stage_done` as is.

## 7. What to cut or shrink

| Current room | Action |
|---|---|
| `key_door` | Replace with `mail_slot`. |
| `box_button` | Keep, shrunk to 9 rows (4.7). |
| `boost_ledge` | Replace with `stool` (lever becomes a button, door exit). |
| `hold_door` | Replace with `trust_bridge`. |
| `elevator` | Cut. Same idea as `hold_door`, 7 phases of waiting, slowest room for the bot. |
| `key_relay` | Replace with `relay`. |
| `launch` | Cut. `island_toss` contains it. |
| `box_weight` | Cut. Same anchor structure as `stool`, and it needs a boost plus a long climb. |
| `lanes` | Cut. No interaction between the players. |
| `launch_catch` | Replace with `island_toss`. |

```python
TEACH_ORDER = [mail_slot, stool, trust_bridge, box_button, window, relay, island_toss]
```

Seven rooms, average 10.1 rows instead of 15. Four of the seven use the key, three have a throw and catch, and `relay` has two. Only `island_toss` needs a partner punch.

Climb sections are outside this brief, but the same cut applies: `h = 11 + round(5d) + randint(0, 2)` could drop to about `8 + round(4d) + randint(0, 2)`.

Changing the room set changes every tower, so freeze it before the model comparison and rerun all baselines.
