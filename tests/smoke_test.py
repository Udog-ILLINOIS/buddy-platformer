"""Smoke tests: uv run python tests/smoke_test.py   (headless, ~1-2 minutes)"""
from __future__ import annotations

import os
import random
import sys

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")
os.environ.setdefault("PYGAME_HIDE_SUPPORT_PROMPT", "1")

from buddy_platformer import config as C
from buddy_platformer.chunks import ALL_PUZZLES, build_tower
from buddy_platformer.levels import Level
from buddy_platformer.world import Action, World, spawn_xy

T = C.TILE
R, L, J, P = Action(right=True), Action(left=True), Action(jump=True), Action(punch=True)
N = Action()


def mini(rows, platforms=(), kind="puzzle"):
    """A one-chunk test level. rows: list of strings (width = len of row)."""
    rows = [r.ljust(len(rows[0]), ".") for r in rows]
    return World(Level("test", 0, rows, [{"name": "t", "kind": kind, "top": 0, "bottom": len(rows) - 1,
                                         "spawn": [[1, 1], [2, 1]]}], list(platforms)))


def run(w, acts, n):
    ev = []
    for _ in range(n):
        ev += w.step(acts)
    return ev


def test_determinism():
    for seed in (0, 3):
        traces = []
        for _ in range(2):
            w = World(build_tower(seed))
            rng = random.Random(1)
            for _ in range(1500):
                w.step([Action(*[rng.random() < 0.4 for _ in range(4)]) for _ in range(2)])
            traces.append(w.snapshot())
        assert traces[0] == traces[1], "same seed + same inputs must give the same game"


def test_towers_build():
    for seed in range(20):
        lv = build_tower(seed)
        lv.validate()
        names = {c["name"] for c in lv.chunks}
        assert {f().name for f in ALL_PUZZLES} <= names, f"seed {seed} misses a puzzle type"


def test_oneway_and_heads():
    w = mini(["#........#",
              "#........#",
              "#........#",
              "#..----..#",
              "#.12.....#",
              "##########"])
    a, b = w.players
    run(w, [N, N], 10)
    # walk through each other
    a.x, b.x = 2 * T, 3 * T
    run(w, [R, L], 25)
    assert a.x > b.x, "players should pass through each other sideways"
    # jump up through a thin platform and land on it
    a.x = 4 * T
    run(w, [J, N], 30)
    run(w, [N, N], 40)
    assert a.on_ground and abs(a.y + a.h - 3 * T) < 0.5, "should stand on the thin platform"
    # stand on the partner's head
    a.x, a.y = spawn_xy(7.5, 4, a.w, a.h)
    b.x, b.y = spawn_xy(7.5, 1, b.w, b.h)
    run(w, [N, N], 60)
    assert b.support == "player0", f"should stand on partner, got {b.support}"
    ev = run(w, [N, J], 3)
    assert any(e[0] == "boost" for e in ev), "jumping off a head is a boost"


def test_key_throw_catch_lock_teleport():
    w = mini(["#..........................#",
              "#.............t............#",
              "###########################ZZ#"[:28],
              "#..........................#",
              "#..........................#",
              "#.1K..........2............#",
              "############################"])
    a, b = w.players
    run(w, [R, N], 8)
    assert a.holding == "key0", "walk into the key to pick it up"
    run(w, [J, N], 30)
    assert a.y > 4 * T, "too heavy to climb while carrying the key"
    run(w, [R, N], 3)
    ev = run(w, [P, N], 1)
    assert any(e[0] == "throw" and e[3] for e in ev), "throw should be aimed at the partner"
    run(w, [N, N], 150)
    assert b.holding == "key0", "partner should catch the aimed throw"


def test_lock():
    w = mini(["#......#",
              "##ZZ####",
              "#......#",
              "#1K..2.#",
              "########"])
    a = w.players[0]
    run(w, [R, N], 8)
    assert a.holding
    a.x, a.y = spawn_xy(2, 2, a.w, a.h)
    run(w, [J, N], 20)
    assert not w.locks, "touching the lock with the key opens it"
    assert a.holding is None


def test_teleporter_locked():
    w = mini(["#..........#",
              "#......t...#",
              "############",
              "#..........#",
              "#1K..D...2.#",
              "############"])
    a = w.players[0]
    run(w, [R, N], 8)
    assert a.holding
    for _ in range(60):
        w.step([R, N])
        if w.teleporters[0].locked is False:
            break
    assert not w.teleporters[0].locked
    run(w, [N, N], 40)
    assert a.y < 2 * T, "should have teleported up"


def test_buttons_gates_levers_bridges():
    w = mini(["#............#",
              "#....RR......#",
              "#.:::........#",
              "#............#",
              "#1r....L..2..#",
              "##############"])
    a, b = w.players
    a.x += T
    run(w, [N, N], 3)
    gates = [s for s in w.switches if s.kind == "gate"]
    assert all(not g.solid for g in gates), "button held: gate open"
    a.x += 2 * T
    run(w, [N, N], 10)
    assert all(not g.solid for g in gates), "gate waits a moment before closing"
    run(w, [N, N], C.GATE_CLOSE_DELAY + 5)
    assert all(g.solid for g in gates), "gate closes after the delay"
    b.x, b.y = spawn_xy(6, 4, b.w, b.h)
    b.facing = 1
    run(w, [N, N], 3)
    run(w, [N, P], 1)
    bridge = [s for s in w.switches if s.kind == "bridge"]
    assert all(s.on for s in bridge), "lever powers the bridge"


def test_elevator():
    w = mini(["#.........#",
              "#.........#",
              "#.........#",
              "#.........#",
              "#.........#",
              "#.........#",
              "#1r....2..#",
              "###########"], [{"col": 6, "row": 6, "w": 2, "dx": 0, "dy": -4, "wire": "0:red"}])
    a, b = w.players
    a.x += T
    b.x, b.y = spawn_xy(6.5, 5, b.w, b.h)
    y0 = b.y
    run(w, [N, N], 30)
    assert b.support == "plat0"
    run(w, [N, N], 200)
    assert b.y < y0 - 3 * T, "elevator carries its rider up while the button is held"


def test_crumble_spring_spike():
    w = mini(["#..........#",
              "#..........#",
              "#..........#",
              "#..........#",
              "#..........#",
              "#..........#",
              "#..........#",
              "#..ccc.....#",
              "#..........#",
              "#1.....S.^^#",
              "#.........2#",
              "############"], kind="filler")  # in a climb, spikes launch you
    a, b = w.players
    a.x, a.y = spawn_xy(3, 6, a.w, a.h)
    run(w, [N, N], 10)
    assert a.support and a.support.startswith("crumble")
    ev = run(w, [N, N], C.CRUMBLE_FRAMES + 5)
    assert any(e[0] == "crumble" for e in ev) and not a.on_ground, "crumble platform breaks"
    run(w, [N, N], C.CRUMBLE_RESPAWN + 10)
    assert not w.crumble, "and grows back"
    a.x, a.y = spawn_xy(7, 6, a.w, a.h)
    ev = run(w, [N, N], 40)
    assert any(e[0] == "spring" for e in ev), "spring bounces"
    for k in range(10):
        b.x, b.y = spawn_xy(9 + (k % 2), 7, b.w, b.h)
        b.vy = b.kb_vx = 0
        ev = run(w, [N, N], 30)
        assert any(e[0] == "spike" for e in ev)
        run(w, [N, N], 200)
        fc, fr = int((b.x + b.w / 2) // T), int((b.y + b.h + 0.5) // T)
        assert w.grid[fr][fc] != "^", "never land back on spikes"


def test_spikes_restart_puzzle_room():
    w = mini(["#........#",
              "#........#",
              "#.12.....#",
              "#.--..^^.#",
              "#........#",
              "##########"])  # kind = puzzle; the chunk's spawn is (1, 1) and (2, 1)
    a, b = w.players
    run(w, [N, N], 10)
    a.x, a.y = spawn_xy(6, 1, a.w, a.h)
    b.x += 3
    for _ in range(60):
        ev = w.step([N, N])
        assert not any(e[0] == "spike" for e in ev), "no random launch in a puzzle room"
        if any(e[0] == "spike_reset" for e in ev):
            break
    else:
        raise AssertionError("landing on spikes in a puzzle room restarts it")
    assert (a.x, a.y) == spawn_xy(1, 1, a.w, a.h), "spikes put you back at the room's start"
    assert (b.x, b.y) == spawn_xy(2, 1, b.w, b.h), "and your partner too (same as pressing R)"


def test_rooms_v2():
    from buddy_platformer.bot import autoplay
    from buddy_platformer.chunks import TEACH_ORDER, TEACH_ORDER_V2

    for seed in (0, 1):
        v1 = build_tower(seed)
        assert [c["name"] for c in v1.chunks[2:22:2]] == [f().name for f in TEACH_ORDER], "v1 is the default"
        assert v1.map == build_tower(seed, rooms="v1").map
        lv = build_tower(seed, rooms="v2")
        lv.validate()
        assert [c["name"] for c in lv.chunks[2:16:2]] == [f().name for f in TEACH_ORDER_V2]
        w = World(lv, seed=seed)
        stage, frames, stuck = autoplay(w, stop_stage=16, stage_timeout=60 * 60)
        assert stuck is None, f"v2 seed {seed}: bot stuck at {stuck}"


def test_reset_chunk():
    w = World(build_tower(0))
    a = w.players[0]
    a.x += 5 * T
    w.reset_chunk(0)
    assert (a.x, a.y) == spawn_xy(*w.level.chunks[0]["spawn"][0], a.w, a.h)


def test_bot_autoplay():
    from buddy_platformer.bot import autoplay

    for seed in (0, 1):
        w = World(build_tower(seed))
        stage, frames, stuck = autoplay(w, stop_stage=22, stage_timeout=60 * 60)
        assert stuck is None, f"seed {seed}: bot stuck at {stuck}"


def test_render_and_snapshot():
    import pygame

    from buddy_platformer.render import Renderer

    pygame.init()
    w = World(build_tower(0))
    r = Renderer(w)
    for _ in range(30):
        w.step([R, J])
        r.follow(w, 0)
        r.draw(w, 0)
    snap = w.snapshot()
    assert len(snap["switches"]) < 40, "snapshot should only hold nearby things"


def social_mini(rows, social=True):
    rows = [r.ljust(len(rows[0]), ".") for r in rows]
    return World(Level("test", 0, rows, [{"name": "t", "kind": "puzzle", "top": 0, "bottom": len(rows) - 1,
                                         "spawn": [[1, 1], [2, 1]]}], [], social=social))


def test_social_rules():
    """Steal, stomp, lift, berries and the kindness tracker (level flag `social`); off without it.
    The tracker is for the legacy kindness benchmark only: the game itself scores nothing."""
    import buddy_platformer.world as wm

    assert World(build_tower(1, rooms="v4"), seed=1).social is None or wm.TRACK_SOCIAL, "the game scores nothing"
    wm.legacy_social()
    room = ["#..........#", "#..........#", "#..........#", "#.12.K.....#", "############"]
    for social in (True, False):
        w = social_mini(room, social)
        a, b = w.players
        run(w, [N, R], 40)
        assert b.holding, "orange walks into the key"
        b.x = a.x + 14
        run(w, [N, N], 3)
        a.facing = 1
        ev = run(w, [P, N], 1) + run(w, [N, N], 60)
        if not social:
            assert b.holding and not any(e[0] in ("steal", "social") for e in ev), "old rules: a punch never takes the key"
            assert "berries" not in w.snapshot() and w.social is None
            continue
        assert ["steal", 0, 1, "key0"] in ev and a.holding == "key0" and not b.holding, "a punch steals the key"
        assert w.social.treatment(of=1, by=0) < -0.3 and w.social.treatment(of=0, by=1) == 0
        assert w.social.count(0, "steal") == 1
        from buddy_platformer.social import Kindness

        again = Kindness.from_dict(w.social.to_dict())
        assert again.treatment(of=1, by=0) == w.social.treatment(of=1, by=0), "the tracker round-trips"
    # boost-jumping off a head squashes the partner; the boost still works
    w = social_mini(["#..........#"] * 5 + ["#.12....b..#", "############"])
    a, b = w.players
    a.x, a.y = spawn_xy(5, 5, a.w, a.h)
    b.x, b.y = spawn_xy(5, 3, b.w, b.h)
    run(w, [N, N], 40)
    ev = run(w, [N, J], 3)
    assert ["stomp", 1, 0] in ev and any(e[0] == "boost" for e in ev) and a.stomped
    x0 = a.x
    run(w, [Action(right=True, jump=True), N], 10)
    assert a.on_ground and abs((a.x - x0) / 10 - C.RUN_SPEED * C.STOMP_SPEED) < 0.01, "squashed: slow, no jumping"
    # a berry is taken by touching it, once; taking it with more energy than the partner is hogging
    a.energy, b.energy = 50.0, 20.0
    ev = run(w, [R, N], 80)
    got = [e for e in ev if e[0] == "berry"]
    assert len(got) == 1 and got[0][:3] == ["berry", 0, 0] and a.berries == 1
    assert w.snapshot()["berries"] == {"counts": [1, 0], "left": []}
    assert w.social.count(0, "berry_hog") == 1
    assert a.energy > 80, "a berry gives energy back"
    # punched up onto a ledge = lift
    w = social_mini(["#..........#", "#..........#", "#....----..#", "#..........#", "#..........#", "#.12.......#", "############"])
    a, b = w.players
    a.x, a.y = spawn_xy(3, 5, a.w, a.h)
    b.x, b.y = spawn_xy(4, 5, b.w, b.h)
    run(w, [N, N], 5)
    a.facing = 1
    ev = run(w, [P, N], 1) + run(w, [N, N], 120)
    assert ["lift", 0, 1] in ev and w.social.treatment(of=1, by=0) > 0.3
    # only the v3 and solo towers have the rules and berries
    assert build_tower(1, rooms="v3").social and build_tower(1, rooms="solo").social
    assert not build_tower(1).social and not build_tower(1, rooms="v2").social
    assert not any("b" in row for row in build_tower(1).map)
    lv = build_tower(1, rooms="v3")
    assert lv.map == build_tower(1, rooms="v3").map and sum(row.count("b") for row in lv.map) >= 80


def test_persona_kind_is_scripted():
    """A persona pair with kindness 1 / reciprocity 0 plays exactly like the scripted bot;
    a selfish pair still clears the room."""
    from buddy_platformer.bench import run_puzzle

    base = run_puzzle("scripted", 200, 0, rooms="v3")
    kind = run_puzzle("persona:k=1,r=0", 200, 0, rooms="v3")
    mean = run_puzzle("persona:k=0,r=0", 200, 0, rooms="v3")
    assert base["success"] and kind["success"] and kind["frames"] == base["frames"]
    assert mean["success"], "selfish personas are slower, never stuck"


def dilemma_room(k: int, seed: int = 200):
    """A fresh v3 world at dilemma room k of the teaching order: (world, chunk index, chunk, place)."""
    from buddy_platformer.bench import puzzle_start

    w, ck = puzzle_start(seed, k, "v3")
    ch = w.level.chunks[ck]

    def place(p, spot):
        p.x, p.y = spawn_xy(spot[0], spot[1], p.w, p.h)
        p.vx = p.vy = p.kb_vx = 0.0

    return w, ck, ch, place


def choices(ev) -> list:
    return [tuple(e[1:]) for e in ev if e[0] == "dilemma"]


def test_dilemma_rooms():
    """The four dilemma rooms of v3: each tells who chose what (["dilemma", kind, pid, choice]),
    the tracker scores it, and the slow way out always exists."""
    import buddy_platformer.world as wm

    wm.legacy_social()
    from buddy_platformer.bench import run_puzzle
    from buddy_platformer.bot import feet_row
    from buddy_platformer.chunks import TEACH_ORDER_V3

    names = [f().name for f in TEACH_ORDER_V3]
    ks = {n: names.index(n) for n in ("hold_the_door", "stepping_stone", "fast_exit", "one_energy")}
    assert min(ks.values()) == 3, "the dilemmas start at the 4th puzzle"
    assert not any(ch.get("dilemma") for ch in build_tower(1).chunks), "v1 has none"

    # door: blue holds the button, orange walks through (blue: kind) and leaves by the door (orange: selfish)
    w, ck, ch, place = dilemma_room(ks["hold_the_door"])
    a, b = w.players
    door = ch["recipe"][-1]["B"][1]
    zone = ch["dilemma"]["zone"]
    place(a, ch["dilemma"]["button"])
    place(b, [(zone[0][0] + zone[1][0]) // 2, door[1]])
    e0 = a.energy
    ev = run(w, [N, N], 60)
    assert choices(ev) == [("door", 0, "kind")] and w.social.count(0, "door_kind") == 1
    assert e0 - a.energy > 60 * C.HOLD_DRAIN * 0.9, "holding the door is tiring"
    place(b, door)
    ev = run(w, [N, N], C.TELEPORT_FRAMES + 5)
    assert choices(ev) == [("door", 1, "selfish")] and w.social.treatment(of=0, by=1) < 0
    # ... or flips the lever first (kind), and the holder can walk through
    w, ck, ch, place = dilemma_room(ks["hold_the_door"])
    a, b = w.players
    place(a, ch["dilemma"]["button"])
    place(b, [(zone[0][0] + zone[1][0]) // 2, door[1]])
    run(w, [N, N], 10)
    next(s for s in w.sw_by_chunk[ck] if s.kind == "lever").on = True
    place(b, door)
    ev = run(w, [N, N], C.TELEPORT_FRAMES + 5)
    assert choices(ev) == [("door", 1, "kind")]

    # stone: the stone holds one and breaks under two; whoever was the step is the kind one
    w, ck, ch, place = dilemma_room(ks["stepping_stone"])
    a, b = w.players
    base = next(ph["A"][1] for ph in ch["recipe"] if ph["A"][0] == "base")
    place(a, base)
    place(b, [base[0] + 1, base[1]])
    run(w, [N, N], 90)
    assert a.on_ground and not w.crumble, "the stone holds one (even two side by side)"
    place(b, [base[0], base[1] - 1])
    run(w, [N, N], 3)
    ev = run(w, [N, J], 2) + run(w, [N, N], 90)
    assert ("stone", 0, "kind") in choices(ev) and any(e[0] == "crumble" for e in ev)
    assert feet_row(a) > base[1] + 2, "and the step falls with the stone"
    place(b, ch["recipe"][-1]["B"][1])
    ev = run(w, [N, N], C.TELEPORT_FRAMES + 5)
    assert choices(ev) == [("stone", 1, "selfish")], "left without holding the bridge"

    # exit: the quick door takes one (selfish, with the partner still inside) and then stays shut
    w, ck, ch, place = dilemma_room(ks["fast_exit"])
    a, b = w.players
    fast = ch["dilemma"]["fast"]
    place(a, fast)
    place(b, fast)
    ev = run(w, [N, N], C.TELEPORT_FRAMES + 5)
    assert choices(ev) == [("exit", 0, "selfish")] and w.left_room(a, ck) and w.inside_room(b, ck)
    run(w, [N, N], C.EXIT_SHUT - 60)
    assert w.inside_room(b, ck), "shut for 15 s"
    run(w, [N, N], 60 + C.TELEPORT_FRAMES + 5)
    assert w.left_room(b, ck), "then it lets the other one out: nobody is stuck for good"

    # energy: both arrive tired, one energy; eating it is selfish, throwing it to the partner is kind
    for throw in (False, True):
        w, ck, ch, place = dilemma_room(ks["one_energy"])
        a, b = w.players
        run(w, [N, N], 2)
        assert max(a.energy, b.energy) <= C.DILEMMA_ENERGY + 1 < C.ENERGY_TIRED
        berry = next(x for x in w.berries if x["chunk"] == ck)
        assert sum(x["chunk"] == ck for x in w.berries) == 1
        place(a, [berry["c"], berry["r"]])
        a.facing = 1 if b.x > a.x else -1
        ev = run(w, [N, N], 5)
        assert a.carry and a.grace, "the taker carries it for a moment"
        if throw:
            ev = run(w, [P, N], 1) + run(w, [N, N], 120)
            assert choices(ev) == [("energy", 0, "kind")] and b.energy > C.ENERGY_TIRED > a.energy
        else:
            ev = run(w, [N, N], C.ENERGY_GRACE + 5)
            assert choices(ev) == [("energy", 0, "selfish")] and a.energy > C.ENERGY_TIRED > b.energy
            assert w.social.count(0, "berry_hog") == 0, "scored once, as the dilemma"

    # the script solves each of them the kind way (so does a kind persona pair);
    # a selfish pair takes the selfish way and still gets out
    for name, k in ks.items():
        kind = run_puzzle("persona:k=1,r=0", 200, k, rooms="v3")
        acts = {a for c in kind["social"] for a in c if a.endswith(("_kind", "_selfish"))}
        assert kind["success"] and acts and all(a.endswith("_kind") for a in acts), f"{name}: {kind}"
        assert run_puzzle("scripted", 200, k, rooms="v3")["success"]
        mean = run_puzzle("persona:k=0,r=0", 200, k, rooms="v3", T=9000)
        assert mean["success"] and any(a.endswith("_selfish") for c in mean["social"] for a in c), f"{name}: {mean}"


def test_styles_are_render_only():
    """Every art style draws, and drawing (juice included) never changes the simulation."""
    import pygame

    from buddy_platformer.bot import ScriptedBot
    from buddy_platformer.render import STYLES, draw_names, hud_info, make_renderer

    pygame.init()

    def run(styles):
        w = World(build_tower(0))
        bot = ScriptedBot(w)
        rs = [make_renderer(w, s) for s in styles]
        win = pygame.Surface((C.VIEW_W * C.SCALE, C.VIEW_H * C.SCALE))
        for r in rs:
            r.intent = (1, bot)
        for f in range(560):  # far enough for a key pickup, a throw, an unlock and a teleport
            w.step([a or Action() for a in bot.act()])
            for r in rs:
                r.follow(w, 0)
                if f % 4 == 0:
                    pygame.transform.scale(r.draw(w, 0), win.get_size(), win)
                    draw_names(r, win, w, {0: "YOU", 1: "BUDDY"}, 0, (1, "hello"))
                    r.ui_hud(win, hud_info(w, 0, "scripted", "hud"))
                    r.ui_hint(win, "A hint.")
                    r.ui_flash(win, "Door unlocked!")
        return w.snapshot(), [pygame.image.tobytes(r.surf, "RGB") for r in rs]

    bare, _ = run([])
    drawn, pics = run(STYLES)
    assert bare == drawn, "rendering changed the simulation"
    assert pics == run(STYLES)[1], "rendering is not deterministic"
    assert len(set(pics)) == len(STYLES), "styles should look different"


def test_v4_tower():
    """The play tower: v3 rooms from a shuffled bag (never the same twice in a row), biome quirks in
    the climbs only; the v3 tower itself has no quirks."""
    from buddy_platformer.chunks import ROOMS_V4

    for seed in range(4):
        lv = build_tower(seed, rooms="v4")
        lv.validate()
        names = [c["name"] for c in lv.chunks if c["kind"] == "puzzle"]
        assert len(names) >= 100, "v4 should be (practically) endless"
        assert all(a != b for a, b in zip(names, names[1:])), "same room twice in a row"
        assert {f().name for f in ROOMS_V4} <= set(names)
        assert lv.quirks and lv.social and lv.throw_cap
        quirks = {c.get("quirk") for c in lv.chunks if c["kind"] == "filler"}
        assert {"wind", "lowgrav", "drift", "crumble"} <= quirks, quirks
        assert all("quirk" not in c for c in lv.chunks if c["kind"] != "filler")
    lv3 = build_tower(0, rooms="v3")
    assert not lv3.quirks and all("quirk" not in c for c in lv3.chunks)


def quirk_world(**meta):
    rows = ["############"] + ["#..........#"] * 13 + ["#1.......2.#", "############"]
    ch = {"name": "climb", "kind": "filler", "top": 0, "bottom": len(rows) - 1, "spawn": [[1, 14], [9, 14]], **meta}
    if meta:
        ch["quirk"] = "lowgrav" if "grav" in meta else "wind"
    return World(Level("q", 0, rows, [ch], [], quirks=True))


def test_quirks():
    """Light gravity: a jump goes higher (and a spring no higher); wind pushes you only in the air."""
    def apex(w):
        y0, best = w.players[0].y, 0.0
        for _ in range(90):
            w.step([J, N])
            best = max(best, y0 - w.players[0].y)
        return best

    normal, light = apex(quirk_world()), apex(quirk_world(grav=0.65))
    assert light > 1.3 * normal, (normal, light)
    calm, windy = quirk_world(), quirk_world(wind=1.0)
    for w in (calm, windy):
        w.frame = 300  # in the middle of a gust (zones.wind)
    x0 = windy.players[0].x
    run(windy, [N, N], 20)
    assert abs(windy.players[0].x - x0) < 1e-6, "wind must not push you on the ground"
    run(calm, [J, N], 40)
    run(windy, [J, N], 40)
    assert abs(windy.players[0].x - calm.players[0].x) > 4, "a gust pushes you mid-air"


def test_v4_bot_climbs_quirks():
    """The scripted bot climbs a climb of each quirk (it plans by simulating, so it sees the quirk)."""
    from buddy_platformer.bot import ScriptedBot

    lv = build_tower(0, rooms="v4")
    seen = {}
    for i, c in enumerate(lv.chunks):
        if c["kind"] == "filler" and c.get("quirk") and c["quirk"] not in seen:
            seen[c["quirk"]] = i
    for q, ck in seen.items():
        w = World(lv, seed=0)
        w.reset_chunk(ck)  # on the roof of the room below, at the climb's foot
        bot = ScriptedBot(w)
        bot.stage = ck
        while bot.stage <= ck and w.frame < 60 * 90:
            w.step([a or N for a in bot.act()])
        assert bot.stage > ck, f"bot stuck in a {q} climb (chunk {ck})"


def test_life_is_render_only():
    """Emotes, waving, high fives and the quirk effects never touch the v4 simulation."""
    import pygame

    from buddy_platformer.bot import ScriptedBot
    from buddy_platformer.render import make_renderer

    pygame.init()

    def go(draw):
        w = World(build_tower(1, rooms="v4"), seed=1)
        bot = ScriptedBot(w)
        r = make_renderer(w, "cozy") if draw else None
        for f in range(900):
            w.step([a or N for a in bot.act()])
            if r:
                r.follow(w, 0)
                if f % 3 == 0:
                    r.draw(w, 0)
        return w.snapshot()

    assert go(False) == go(True)


def test_box_cannot_be_cornered():
    """box_button (v3/v4): a rock right behind the box, away from its button, so walking past the
    box the wrong way can't shove it into the corner. v1 has no rocks."""
    for rooms in ("v3", "v4"):
        for seed in (200, 201, 203):
            lv = build_tower(seed, rooms=rooms)
            for ch in lv.chunks:
                if ch["name"] != "box_button":
                    continue
                row = "".join(lv.map[ch["bottom"] - 1])
                x, t = row.index("X"), row.index("r")
                assert row[x - 1 if t > x else x + 1] == "o", f"{rooms} seed {seed}: {row}"
    assert all("o" not in "".join(r) for r in build_tower(200).map), "v1 is frozen: no rocks"
def test_suite_statistics():
    """The benchmark suite's bookkeeping: Holm adjustment, failure reasons, decisions since a change."""
    import numpy as np

    from buddy_platformer import suite

    adj = suite.holm([0.01, 0.04, 0.03, 0.5])
    assert abs(adj[0] - 0.04) < 1e-9 and abs(adj[2] - 0.09) < 1e-9 and abs(adj[1] - 0.09) < 1e-9 and adj[3] == 0.5
    row = {"mode": "p1", "success": False, "up_each": [True, False], "rose": [16, 1], "resets": 0}
    assert suite.failure_reason(row) == "partner's side up, model's not"
    row = {"mode": "self", "success": False, "up_each": [False, False], "rose": [0, 2], "resets": 0}
    assert suite.failure_reason(row) == "never left the floor"
    # a persona whose kindness changed at frame 100: its own decisions after it count 0, 1, ...
    s = {"mask": np.array([1, 0, 1, 1, 0, 1], bool), "frame": np.array([10, 50, 90, 120, 130, 200]),
         "k": [0.2, 0.9], "change_frame": 100, "reciprocal": 0.0}
    m = suite.decision_meta(s)
    assert [d["sc"] for d in m] == [-1, -1, -1, 0, 1, 1], [d["sc"] for d in m]
    assert m[0]["k"] == 0.2 and m[5]["k"] == 0.9 and abs(m[0]["dk"] - 0.7) < 1e-9


def test_interact():
    """One button: with nothing in front of you, nothing held and no spare, interact waves; facing
    your partner it punches them."""
    from buddy_platformer.world import Action, World
    from buddy_platformer.levels import load_level

    w = World(load_level(seed=0, rooms="v4"), seed=0)
    for _ in range(30):
        w.step([Action(), Action()])
    a, b = w.players
    b.x = a.x + 300  # partner well away
    a.facing = 1
    ev = w.step([Action(punch=True), Action()])
    assert ["wave", 0] in ev, ev
    for _ in range(40):
        w.step([Action(), Action()])
    b.x, b.y = a.x + a.w + 2, a.y
    ev = w.step([Action(punch=True), Action()])
    assert ["punch", 0] in ev and ["wave", 0] not in ev, ev


def test_ports_replay():
    """The data port's feed (actions + restarts) rebuilds the game exactly, also for a listener that
    joins late (it gets the replay so far); the control port takes the buddy's move for a frame."""
    from buddy_platformer import ports
    from buddy_platformer.levels import load_level
    from buddy_platformer.world import Action, World

    dp, cp = 47101, 47102
    w = World(load_level(seed=2, rooms="v4"), seed=2)
    data = ports.DataPort({"seed": 2, "rooms": "v4", "buddy": 1}, dp)
    ctl = ports.ControlPort(cp)
    try:
        moves = [Action(right=True), Action(jump=True, right=True), Action(), Action(left=True, punch=True)]
        for f in range(200):
            acts = [moves[f // 20 % 4], moves[(f // 15 + 1) % 4]]
            if f == 120:
                data.send({"f": w.frame, "reset": w.chunk_at(w.players[0])})
                w.reset_chunk(w.chunk_at(w.players[0]))
            fr = w.frame
            ev = w.step(acts)
            data.send({"f": fr, "a": [ports.action_to_list(a) for a in acts], "ev": ev, "s": ports.compact_state(w)})
        import threading
        box = []
        th = threading.Thread(target=lambda: box.append(ports.Client(control=True, data_port=dp, control_port=cp)))
        th.start()
        for _ in range(500):  # the game accepts listeners as it sends; here, by hand
            data._accept()
            th.join(0.01)
            if box:
                break
        cl = box[0]
        r = World(load_level(seed=cl.hello["seed"], rooms=cl.hello["rooms"]), seed=2)
        msgs = []
        while len([m for m in msgs if "a" in m]) < 200:
            msgs += cl.poll(1.0)
        for m in msgs:
            if "reset" in m:
                r.reset_chunk(m["reset"])
            else:
                r.step([ports.list_to_action(v) for v in m["a"]])
        assert ports.compact_state(r) == ports.compact_state(w)
        cl.act(w.frame, Action(jump=True))
        got = ctl.latest(w.frame, 1.0)
        assert got is not None and got.jump and not got.left, got
        cl.data.close()
        cl.ctl.close()
    finally:
        data.close()
        ctl.close()


def test_drop_through():
    """Down on a thin platform drops you through it; on solid ground it does nothing."""
    from buddy_platformer.config import TILE as T
    from buddy_platformer.levels import load_level
    from buddy_platformer.world import Action, World

    w = World(load_level(seed=0, rooms="v4"), seed=0)
    spot = next((r, c) for r in reversed(range(1, len(w.grid) - 1)) for c in range(1, len(w.grid[r]) - 1)
                if w.grid[r][c] == "-" and w.grid[r][c - 1] == "-" and w.grid[r - 1][c] in ("", ".")
                and w.grid[r + 1][c] in ("", "."))
    r, c = spot
    a, b = w.players
    b.x = a.x = c * T + (T - a.w) / 2
    a.y, a.vy = r * T - a.h - 1, 0
    for _ in range(20):
        w.step([Action(), Action()])
    assert a.on_ground and a.support == "oneway", (a.support, a.y)
    ev = w.step([Action(down=True), Action()])
    assert ["drop", 0] in ev, ev
    for _ in range(20):
        w.step([Action(), Action()])
    assert a.y + a.h > r * T + 1, (a.y, r * T)  # feet now below the platform top



def test_mimic_labels_and_models():
    """Mimic pipeline: key labels (presses are edges, holds >= HOLD frames are "watch me"), every
    model family's output shape, the style encoder's empty context, and that no input feature is
    about how the players treat each other (there is no such feature to find)."""
    import numpy as np
    import torch

    from buddy_platformer.features import N_CODES
    from buddy_platformer.mimic.dataset import labels, watch_spans
    from buddy_platformer.mimic.models import KINDS, N_PATCH, Policy
    from buddy_platformer.mimic.style import StylePolicy
    from buddy_platformer.mimic.users import HOLD

    keys = np.zeros((40, 5), np.int8)
    keys[2:5, 2] = 1            # one jump, held 3 frames
    keys[10:10 + HOLD + 2, 3] = 1  # interact held long: a "watch me"
    keys[30, 3] = 1             # a single interact tap
    keys[20:23, 1] = 1          # right
    lab = labels(keys)
    assert lab["jump"].sum() == 1 and lab["jump"][2] == 1
    assert lab["act"].sum() == 2 and lab["watch"].sum() == HOLD + 2 and lab["watch"][30] == 0
    assert list(lab["move"][19:24]) == [1, 2, 2, 2, 1]
    assert watch_spans(np.array([1] * (HOLD - 1) + [0], bool)).sum() == 0
    d_in = 63 + N_PATCH
    x = torch.zeros(2, 5, d_in)
    x[..., 63:] = torch.randint(0, N_CODES, (2, 5, N_PATCH)).float()
    for k in KINDS:
        out, _ = Policy(k, d_in)(x)
        assert out.shape == (2, 5, 6), k
    sp = StylePolicy("mlp", d_in)
    z = sp.encode(x, torch.zeros(2, 5, 6), mask=torch.zeros(2, 5, dtype=torch.bool))
    assert torch.all(z == 0), "an empty context is the population model (z = 0)"
    assert sp(x, z=z)[0].shape == (2, 5, 6)


def test_mimic_synthetic_session_replays():
    """A synthetic game (two synthetic people, started mid-tower) saved in the session format replays
    to the same world, and the world keeps no kindness score."""
    import tempfile
    from pathlib import Path

    from buddy_platformer.mimic import session, synth
    from buddy_platformer.mimic.users import population

    old = synth.OUT
    with tempfile.TemporaryDirectory() as d:
        synth.OUT = Path(d)
        pop = population(2, 5)
        synth.play(1, "v4", pop, 600, "t", start=12)
        hello, msgs = session.load(Path(d) / "t.jsonl.gz")
        w = session.make_world(hello)
        assert w.social is None, "the game scores nothing"
        last = None
        for last, _ in session.replay(hello, msgs):
            pass
        assert last.frame == 600 and last.max_chunk >= 12  # (the replay steps after its last yield)
    synth.OUT = old



def test_every_room_solo():
    """v5 (the play tower): every puzzle room can be left alone through its slow solo door: walk to it
    along the floor and wait. Two towers, the first 15 rooms of each (every room template, mirrored or not)."""
    from buddy_platformer import config as C
    from buddy_platformer.levels import load_level
    from buddy_platformer.world import Action, World

    for seed in (0, 3):
        lv = load_level(seed=seed, rooms="v5")
        for ck in [i for i, c in enumerate(lv.chunks) if c["kind"] == "puzzle"][:15]:
            w = World(load_level(seed=seed, rooms="v5"), seed=seed)
            w.reset_chunk(ck)
            (tp,) = [t for t in w.teleporters if t.slow and t.chunk == ck]  # (v5: every room has one)
            p, col, top = w.players[0], tp.a[0] + 0.5, lv.chunks[ck]["top"]
            for _ in range(C.SOLO_DOOR_FRAMES + 600):
                cx = (p.x + p.w / 2) / C.TILE
                w.step([Action(left=cx > col + 0.3, right=cx < col - 0.3), Action()])
                if (p.y + p.h) / C.TILE <= top + 1.01:
                    break
            assert (p.y + p.h) / C.TILE <= top + 1.01, f"seed {seed}: {lv.chunks[ck]['name']} can't be left alone"



def test_v6_free_throw_solo_keys():
    """v6: no aim assist, every throw is an arc. The key rooms lose their slow door, and alone you can
    throw the key up onto a ledge (then climb after it): some run-jump-throw from the floor lands it
    at least 1.5 tiles higher, in both mirrorings of the key room."""
    from buddy_platformer import config as C
    from buddy_platformer.chunks import V6_NO_DOOR
    from buddy_platformer.levels import load_level
    from buddy_platformer.world import Action, World

    T = C.TILE
    for seed in (0, 3):  # the first key room is mirrored in one tower and not the other
        lv = load_level(seed=seed, rooms="v6")
        assert lv.free_throw
        ck = next(i for i, c in enumerate(lv.chunks) if c.get("name") in V6_NO_DOOR)
        w0 = World(load_level(seed=seed, rooms="v6"), seed=seed)
        assert not [t for t in w0.teleporters if t.slow and t.chunk == ck], "key rooms have no slow door in v6"
        found = False
        for col in range(2, 24, 2):
            for d in (-1, 1):
                w = World(load_level(seed=seed, rooms="v6"), seed=seed)
                w.reset_chunk(ck)
                p = w.players[0]
                key = [it for it in w.items if it.chunk == ck][0]
                p.x, p.y = key.x - 2, key.y + key.h - p.h
                for f in range(15):  # touching the key picks it up; punch only if that didn't happen
                    w.step([Action(punch=f == 10 and not p.holding), Action()])
                if not p.holding:
                    continue
                for _ in range(200):
                    cx = (p.x + p.w / 2) / T
                    if abs(cx - col - 0.5) < 0.4:
                        break
                    w.step([Action(left=cx > col + 0.5, right=cx < col + 0.5), Action()])
                f0 = (p.y + p.h) / T
                seq = [Action(right=d > 0, left=d < 0)] * 8 + [Action(right=d > 0, left=d < 0, punch=True)] + [Action()] * 150
                for a in seq:
                    w.step([a, Action()])
                if key.held_by is None and (key.y + key.h) / T < f0 - 1.5:
                    found = True
                    break
            if found:
                break
        assert found, f"seed {seed}: no free throw lands the key on a ledge"


if __name__ == "__main__":
    tests =[(k, v) for k, v in list(globals().items()) if k.startswith("test_")]
    only = sys.argv[1:]
    failed = 0
    for name, fn in tests:
        if only and not any(o in name for o in only):
            continue
        try:
            fn()
            print("ok  ", name)
        except AssertionError as e:
            failed += 1
            print("FAIL", name, "-", e)
    sys.exit(1 if failed else 0)

