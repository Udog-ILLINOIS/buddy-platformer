"""The endless tower: hand-made co-op puzzle chunks, separated by procedurally
generated climbing chunks that get harder with height (seeded, so the same seed
always builds the same tower).

Physics reference (tiles): normal jump rises ~2.75 (design for 2), boosted jump off
your partner rises ~4.7 total (design for 4), a punch launches your partner ~4.7 up,
springs ~7. Horizontal reach at a 2-tile rise: ~3.5 tiles of gap.

Puzzle chunk layout (local rows): row 0 = ceiling slab with the exit; row h-1 = a
full-width thin "landing" you can jump up through from below. Objects in `above` sit
on top of the slab (in the row above the chunk) and still belong to the chunk.

Recipes describe one solution for the scripted bot, as phases. Each phase gives every
role one action; the phase ends when every active action is done.
Roles are "A"/"B" (either player) or "blue"/"orange" (fixed by platform colour).
Coordinates are (col, standing_row) where standing_row = the row a player stands IN.
"""
from __future__ import annotations

import random

from .levels import Level

W = 26  # tower width in tiles


class CB:
    """Chunk builder."""

    def __init__(self, name: str, h: int, tier: float = 0.0, kind: str = "puzzle"):
        self.name, self.h, self.tier, self.kind = name, h, tier, kind
        self.g = [["."] * W for _ in range(h)]
        for r in range(h):
            self.g[r][0] = self.g[r][W - 1] = "#"
        self.above = ["."] * W
        self.platforms: list[dict] = []
        self.recipe: list[dict] = []
        self.spawn = [(10, h - 2), (13, h - 2)]
        self.paths: dict = {}
        self.dilemma: dict | None = None  # dilemma rooms (v3): what the world watches for (spots are local)
        self.alts: list[dict] = []        # the selfish ways out: {"role", "at": phase, "recipe": from there on}

    # drawing helpers (rows are local; row -1 = the `above` row)
    def put(self, c: int, r: int, ch: str) -> "CB":
        if r == -1:
            self.above[c] = ch
        else:
            self.g[r][c] = ch
        return self

    def hline(self, r: int, c0: int, c1: int, ch: str = "-") -> "CB":
        for c in range(c0, c1 + 1):
            self.put(c, r, ch)
        return self

    def vline(self, c: int, r0: int, r1: int, ch: str = "#") -> "CB":
        for r in range(r0, r1 + 1):
            self.put(c, r, ch)
        return self

    def slab(self, *holes: tuple, fill: str = ".") -> "CB":
        self.hline(0, 0, W - 1, "#")
        for c0, c1 in holes:
            self.hline(0, c0, c1, fill)
        return self

    def landing(self) -> "CB":
        return self.hline(self.h - 1, 1, W - 2, "-")

    def mirrored(self) -> "CB":
        m = CB(self.name, self.h, self.tier, self.kind)
        m.g = [list(reversed(row)) for row in self.g]
        m.above = list(reversed(self.above))
        fc = lambda c: W - 1 - c
        m.platforms = [dict(p, col=W - p["col"] - p["w"], dx=-p["dx"]) for p in self.platforms]
        m.spawn = [(fc(c), r) for c, r in self.spawn]

        def flip_spot(x):
            return x if x[0] == "elev" else (fc(x[0]), x[1])

        def flip_action(a):
            kind, *args = a
            out = [kind]
            for x in args:
                if isinstance(x, tuple) and len(x) == 2:
                    out.append(flip_spot(x))
                elif isinstance(x, list):
                    out.append([flip_spot(c) for c in x])
                elif kind in ("lever", "launch", "push") and x in (1, -1):
                    out.append(-x)
                else:
                    out.append(x)
            return tuple(out)

        flip_recipe = lambda rec: [{role: flip_action(a) for role, a in ph.items()} for ph in rec]
        m.recipe = flip_recipe(self.recipe)
        m.alts = [dict(a, recipe=flip_recipe(a["recipe"])) for a in self.alts]
        if self.dilemma:
            m.dilemma = {k: flip_spot(v) if isinstance(v, tuple) else [flip_spot(x) for x in v] if isinstance(v, list)
                         else v for k, v in self.dilemma.items()}
        m.mirror = True
        return m

    def rows(self) -> list[str]:
        return ["".join(r) for r in self.g]


# ---------------------------------------------------------------------------
# Puzzle chunks. Each one needs both players. h = 15: row 0 = ceiling slab with the
# exit (3 tiles wide), row 14 = the landing. The key is heavy (you can only hop while
# carrying it), so keys always have to be thrown UP to whoever is higher.

def key_door_intro() -> CB:
    """Key on the floor, locked door up on a lookout. One climbs, the other throws."""
    b = CB("key_door", 15, 0.0).slab().landing()
    b.put(5, 13, "K").put(21, 7, "D").put(12, -1, "t")
    b.hline(12, 9, 12).hline(10, 13, 16).hline(8, 17, 22)
    b.spawn = [(8, 13), (11, 13)]
    b.recipe = [
        {"A": ("grab",), "B": ("go", [(10, 11), (14, 9), (18, 7)])},
        {"A": ("throw",), "B": ("catch",)},
        {"A": ("hold",), "B": ("enter", (21, 7))},
        {"A": ("go", [(10, 11), (14, 9), (19, 7)]), "B": ("hold",)},
        {"A": ("enter", (21, 7)), "B": ("hold",)},
    ]
    return b


def box_button() -> CB:
    """The box needs to reach the red button, but a low green gate is in the way.
    One holds the green button, the other pushes. The box then holds the ceiling gate."""
    b = CB("box_button", 15, 0.05).slab((11, 13), fill="R").landing()
    b.put(8, 13, "X").put(17, 13, "G").put(3, 13, "g").put(24, 13, "r")
    b.hline(12, 3, 6).hline(10, 6, 9).hline(8, 2, 5).hline(6, 6, 9).hline(4, 10, 13).hline(2, 9, 15)
    b.spawn = [(4, 13), (6, 13)]
    b.recipe = [
        {"A": ("go", [(3, 13)]), "B": ("go", [(6, 13)])},
        {"A": ("hold",), "B": ("push", (24, 13), 1)},
        {"A": ("hold",), "B": ("go", [(14, 13)])},  # keep the gate open while the pusher comes back
        {"A": ("go", [(5, 11), (8, 9), (4, 7), (8, 5), (11, 3), (10, 1), (12, -1)]),
         "B": ("go", [(4, 11), (7, 9), (3, 7), (7, 5), (12, 3), (14, 1), (11, -1)])},
    ]
    return b


def boost_ledge() -> CB:
    """A ledge 4 tiles up: jump off your partner's head. Up top, punch the lever to
    grow a bridge so your partner can follow."""
    b = CB("boost_ledge", 15, 0.15).slab((3, 5)).landing()
    b.hline(2, 2, 7).hline(6, 2, 8).hline(4, 9, 11, ":").put(8, -1, "L")
    b.hline(12, 14, 18).hline(10, 19, 23).hline(8, 12, 16)
    b.spawn = [(10, 13), (13, 13)]
    b.recipe = [
        {"A": ("go", [(16, 11), (21, 9), (14, 7), (4, 5)]), "B": ("go", [(15, 11)])},
        {"A": ("base", (4, 5)), "B": ("go", [(20, 9), (13, 7), (6, 5)])},
        {"A": ("base", (4, 5)), "B": ("boost", (4, 1))},
        {"A": ("hold",), "B": ("go", [(7, -1)])},
        {"A": ("hold",), "B": ("lever", (7, -1), 1)},
        {"A": ("go", [(10, 3), (6, 1), (4, -1)]), "B": ("hold",)},
    ]
    return b


def hold_door() -> CB:
    """One holds the floor button so the ceiling gate opens; whoever gets through stands
    on the button up top so the other can follow."""
    b = CB("hold_door", 15, 0.25).slab((19, 21), fill="R").landing()
    b.put(3, 13, "r").put(23, -1, "r")
    b.hline(12, 8, 12).hline(10, 13, 16).hline(8, 9, 12).hline(6, 14, 17).hline(4, 19, 22).hline(2, 17, 23)
    b.spawn = [(6, 13), (9, 13)]
    path = [(10, 11), (15, 9), (11, 7), (15, 5), (20, 3), (18, 1)]
    b.recipe = [
        {"A": ("go", [(3, 13)]), "B": ("go", path)},
        {"A": ("hold",), "B": ("go", [(20, -1), (23, -1)])},
        {"A": ("go", path + [(20, -1)]), "B": ("hold",)},
    ]
    return b


def key_relay() -> CB:
    """Key on the floor, lock in the ceiling 12 tiles up: too far for one throw.
    Throw it to your buddy halfway up, climb past them, and get it thrown up again."""
    b = CB("key_relay", 15, 0.3).slab((18, 20), fill="Z").landing()
    b.put(4, 13, "K")
    b.hline(12, 8, 11).hline(10, 12, 15).hline(8, 15, 19).hline(6, 20, 23).hline(4, 15, 18).hline(2, 17, 22)
    b.spawn = [(6, 13), (9, 13)]
    b.recipe = [
        {"A": ("grab",), "B": ("go", [(9, 11), (13, 9), (17, 7)])},
        {"A": ("throw",), "B": ("catch",)},
        {"A": ("go", [(9, 11), (13, 9), (19, 7), (21, 5), (16, 3), (19, 1)]), "B": ("hold",)},
        {"A": ("catch",), "B": ("throw",)},
        {"A": ("go", [(22, -1)]), "B": ("go", [(21, 5), (16, 3), (20, 1), (16, -1)])},
    ]
    return b


def elevator() -> CB:
    """The elevator only rises while someone stands on a button. Ride up, then stand on
    the top button to bring your partner."""
    b = CB("elevator", 15, 0.35).slab((21, 22)).landing()
    b.put(14, 13, "r").put(18, -1, "r")
    b.platforms.append({"col": 21, "row": 12, "w": 2, "dx": 0, "dy": -12, "wire": "red"})
    b.hline(10, 3, 6).hline(7, 8, 11)  # somewhere to stand while waiting
    b.spawn = [(16, 13), (18, 13)]  # both past the button, so gathering never presses it
    b.recipe = [
        {"B": ("go", [("elev", 0)]), "A": ("go", [(17, 13)])},  # off the button until B is aboard
        {"A": ("go", [(14, 13)]), "B": ("hold",)},          # A on the button: B rides up
        {"A": ("hold",), "B": ("go", [(19, -1)])},
        {"A": ("go", [("elev", 0)]), "B": ("hold",)},       # A steps off: the elevator comes back
        {"A": ("hold",), "B": ("go", [(18, -1)])},          # B on the top button: A rides up
        {"A": ("go", [(24, -1)]), "B": ("hold",)},
        {"A": ("hold",), "B": ("go", [(15, -1)])},          # off the button: the elevator goes home
    ]
    return b


def launch() -> CB:
    """A gap too wide to jump: punch your partner across, then they punch the lever that
    grows a bridge back to you."""
    b = CB("launch", 15, 0.4).slab((16, 18)).landing()
    b.hline(12, 4, 7).hline(10, 2, 8)
    b.hline(6, 15, 23).hline(8, 9, 14, ":").put(22, 5, "L")
    b.hline(4, 19, 22).hline(2, 14, 19)
    b.spawn = [(10, 13), (13, 13)]
    b.recipe = [
        {"A": ("go", [(5, 11), (8, 9)]), "B": ("go", [(4, 11)])},
        {"A": ("hold",), "B": ("go", [(7, 9)])},
        {"A": ("fly", (19, 5)), "B": ("launch", 1)},
        {"A": ("lever", (21, 5), 1), "B": ("hold",)},
        {"A": ("go", [(20, 3), (16, 1), (17, -1)]),
         "B": ("go", [(11, 7), (16, 5), (20, 3), (15, 1), (16, -1)])},
    ]
    return b


def box_weight() -> CB:
    """The box is on a high shelf. Boost up and push it off: it lands on the button and
    the ceiling gate stays open for both of you."""
    b = CB("box_weight", 15, 0.45).slab((3, 5), fill="R").landing()
    b.hline(6, 19, 23).put(22, 5, "X").put(24, 13, "r")
    b.hline(10, 16, 21).hline(12, 10, 13)
    b.hline(10, 3, 6).hline(8, 7, 10).hline(6, 2, 5).hline(4, 3, 6).hline(2, 2, 7)
    b.spawn = [(7, 13), (9, 13)]
    left = [(11, 11), (5, 9), (8, 7), (3, 5), (5, 3), (6, 1)]
    b.recipe = [
        {"A": ("go", [(11, 11), (18, 9)]), "B": ("go", [(12, 11)])},
        {"A": ("base", (18, 9)), "B": ("go", [(16, 9)])},
        {"A": ("base", (18, 9)), "B": ("boost", (20, 5))},
        {"A": ("hold",), "B": ("push", (24, 13), 1)},
        {"A": ("go", left + [(4, -1)]), "B": ("go", [(17, 9)] + left + [(3, -1)])},
    ]
    return b


def lanes() -> CB:
    """Colour lanes: blue can only stand on blue, orange on orange. Each lane has a lever
    that grows the bridge in the OTHER lane."""
    b = CB("lanes", 15, 0.5).slab((4, 6), (19, 21)).landing()
    b.vline(12, 1, 12).vline(13, 1, 12)
    b.hline(12, 2, 5, "B").hline(10, 6, 9, "B").put(10, 9, "l").hline(8, 2, 4, "B")
    b.hline(6, 5, 8, ":").hline(4, 2, 5, "B").hline(2, 3, 8)
    b.hline(12, 20, 23, "O").hline(10, 16, 19, "O").put(15, 9, "L").hline(8, 21, 23, "O")
    b.hline(6, 17, 20, ";").hline(4, 20, 23, "O").hline(2, 17, 22)
    b.spawn = [(6, 13), (19, 13)]
    b.recipe = [
        {"blue": ("go", [(4, 11), (8, 9)]), "orange": ("go", [(21, 11), (17, 9)])},
        {"blue": ("lever", (9, 9), 1), "orange": ("lever", (16, 9), -1)},
        {"blue": ("go", [(3, 7), (6, 5), (3, 3), (7, 1), (5, -1)]),
         "orange": ("go", [(22, 7), (19, 5), (22, 3), (18, 1), (20, -1)])},
    ]
    return b


def launch_catch() -> CB:
    """The key is on an island nobody can jump to. Punch your buddy over, climb under the
    lock, and have them throw the key back to you. A lever on the island brings them home."""
    b = CB("launch_catch", 15, 0.55).slab((3, 5), fill="Z").landing()
    b.hline(12, 3, 6).hline(10, 2, 8).hline(8, 2, 4).hline(6, 4, 7).hline(4, 2, 5).hline(2, 3, 7)
    b.hline(6, 15, 20).put(17, 5, "K").put(20, 5, "L").hline(8, 9, 14, ":")
    b.spawn = [(10, 13), (13, 13)]
    b.recipe = [
        {"A": ("go", [(5, 11), (8, 9)]), "B": ("go", [(4, 11)])},
        {"A": ("hold",), "B": ("go", [(7, 9)])},
        {"A": ("fly", (16, 5)), "B": ("launch", 1)},
        {"A": ("grab",), "B": ("go", [(3, 7), (6, 5), (3, 3), (5, 1)])},
        {"A": ("throw",), "B": ("catch",)},
        {"A": ("lever", (19, 5), 1), "B": ("go", [(7, -1)])},
        {"A": ("go", [(12, 7), (6, 5), (3, 3), (5, 1), (8, -1)]), "B": ("hold",)},
    ]
    return b


# ---------------------------------------------------------------------------
# Rooms v2 (docs/brainstorm/I_rooms.md): 9 to 11 rows, the exit where the beat ends,
# roles fixed by geometry. Every gate is a rise, not a gap: rise 1 stops the key
# carrier, rise 3 a lone jumper, rise 5 a boost. Opt-in: build_tower(rooms="v2").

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


def trust_bridge() -> CB:
    """A 9-tile bridge over spikes exists only while someone stands on a button.
    Blue's button is on blue tiles; the far button returns the favour. Falling on the
    spikes restarts the room."""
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


def island_toss() -> CB:
    """The key is on an orange island nobody can jump to. Blue punches orange across
    from the pad, orange throws the key back down, blue carries it into the door."""
    b = CB("island_toss", 10, 0.5).slab().landing()
    b.hline(7, 2, 8).put(2, 6, "D").put(2, -1, "t")
    b.hline(3, 15, 20, "O").put(17, 3, "-").put(17, 2, "K")
    b.spawn = [(10, 8), (13, 8)]
    b.recipe = [
        # blue is up first and out of the way: if it jumped up through the pad under orange,
        # orange would ride off on its head
        {"orange": ("hold",), "blue": ("go", [(3, 6)])},
        {"orange": ("go", [(6, 6), (8, 6)]), "blue": ("hold",)},
        {"orange": ("hold",), "blue": ("go", [(7, 6)])},
        {"orange": ("fly", (17, 2)), "blue": ("launch", 1)},
        {"orange": ("grab",), "blue": ("go", [(6, 6)])},
        {"orange": ("throw",), "blue": ("catch",)},
        {"orange": ("go", [(12, 8), (6, 6)]), "blue": ("enter", (2, 6))},
        {"orange": ("enter", (2, 6)), "blue": ("hold",)},
    ]
    return b


def box_button_v2() -> CB:
    """box_button in 9 rows: same puzzle, 3 hops out instead of 7."""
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


HINTS = {
    "key_door": "The key is heavy: you can't climb with it. Punch to throw it up to your buddy.",
    "box_button": "One holds the green button while the other pushes the box onto red and comes back.",
    "boost_ledge": "Too high? Jump off your buddy's head.",
    "hold_door": "One holds the button, the other goes through. Then return the favour.",
    "key_relay": "Too far for one throw. Pass the key up, climb past, pass it again.",
    "elevator": "The elevator only moves while someone holds a button.",
    "launch": "Too far to jump? Punch your buddy across. Flyer: hold toward the ledge.",
    "box_weight": "Boost up to the shelf and push the box off onto the button.",
    "lanes": "Blue stands on blue, orange on orange. Your lever builds their bridge.",
    "launch_catch": "Punch your buddy to the island, wait under the lock, catch the key.",
    # rooms v2
    "mail_slot": "Blue steps lead to the key, the other steps to the lock. Throw it across.",
    "stool": "Orange ledge, orange jumper. Blue is the stool; orange holds the button for blue.",
    "trust_bridge": "The bridge is only there while your buddy stands on the button. Then hold it for them.",
    "window": "Hold the green button so your buddy can climb through. Their button opens the window: "
              "throw the key up, then follow it.",
    "relay": "Blue can reach the key and the lock, but not while carrying. Pass it to orange, climb, "
             "and call for it back.",
    "island_toss": "The island is orange. Blue: punch orange across from the pad edge, then catch the key "
                   "and take it to the door.",
}

TEACH_ORDER = [key_door_intro, box_button, boost_ledge, hold_door, key_relay,
               elevator, launch, box_weight, lanes, launch_catch]
ALL_PUZZLES = TEACH_ORDER
# the opt-in v2 tower: new rooms + the shrunk box_button (lanes/elevator/launch/box_weight cut)
TEACH_ORDER_V2 = [mail_slot, stool, trust_bridge, box_button_v2, window, relay, island_toss]


# v3: the key can only be thrown a little higher than a jump (config.THROW_MAX_RISE), so the
# key rooms are rebuilt around short throws. Everything else is as in v1.
def key_door_v3() -> CB:
    """Key on the floor, locked door on a low perch: too high to hop to with the key, an easy throw."""
    b = CB("key_door", 15, 0.0).slab().landing()
    b.put(5, 13, "K").put(21, 10, "D").put(12, -1, "t")
    b.hline(12, 9, 11).hline(11, 14, 22)
    b.spawn = [(8, 13), (11, 13)]
    b.recipe = [
        {"A": ("grab",), "B": ("go", [(10, 11), (16, 10)])},
        {"A": ("throw",), "B": ("catch",)},
        {"A": ("hold",), "B": ("enter", (21, 10))},
        {"A": ("go", [(10, 11), (17, 10)]), "B": ("hold",)},
        {"A": ("enter", (21, 10)), "B": ("hold",)},
    ]
    return b


def key_relay_v3() -> CB:
    """Locked door 6 tiles up, two short throws: throw the key to your buddy on the first perch,
    climb past them, catch their throw on the top perch, and open the door."""
    b = CB("key_relay", 15, 0.3).slab().landing()
    b.put(4, 13, "K").put(22, 7, "D").put(12, -1, "t")
    b.hline(12, 8, 10).hline(11, 12, 15).hline(9, 16, 18).hline(8, 19, 23)
    b.spawn = [(6, 13), (9, 13)]
    b.recipe = [
        {"A": ("grab",), "B": ("go", [(9, 11), (13, 10)])},
        {"A": ("throw",), "B": ("catch",)},
        {"A": ("go", [(9, 11), (17, 8), (20, 7)]), "B": ("hold",)},
        {"A": ("catch",), "B": ("throw",)},
        {"A": ("enter", (22, 7)), "B": ("hold",)},
        {"A": ("hold",), "B": ("go", [(17, 8), (20, 7)])},
        {"A": ("hold",), "B": ("enter", (22, 7))},
    ]
    return b


def launch_v3() -> CB:
    """launch with a wider landing: the far ledge reaches back to col 11, so a plain standing punch
    lands you even if you don't steer (still 4 rows up: no jump makes it)."""
    b = launch()
    b.hline(6, 11, 14)
    return b


# ---------------------------------------------------------------------------
# Dilemma rooms (v3, social rules). In each one helping your partner costs YOU something (time,
# height, energy) and there is a selfish way that is quicker for you. Nobody is ever stuck for good:
# there is always a slow way (a long climb, a door that reopens, standing still to rest).
# `dilemma` tells the world what to watch (world.update_dilemmas emits ["dilemma", kind, pid,
# "kind" | "selfish"]); `giver` is the role that pays first; `alts` are the selfish endings of the
# recipe (the recipe itself is the kind solution).

def hold_the_door() -> CB:
    """A wall with a green gate, up on a raised floor. One stands on the button (tiring: it drains
    energy) while the other walks through to the door out. Past the gate, a lever at the far end
    keeps the gate open for the holder: a detour. Or just leave: the holder then has the long climb
    over the wall. (Under the raised floor is a crawl space: whoever comes up there walks out left.)"""
    b = CB("hold_the_door", 15, 0.2).slab().landing()
    b.vline(12, 4, 11).put(12, 10, "G").hline(11, 13, 24, "#")
    b.put(3, 13, "g").put(23, 10, "l").put(16, 10, "T").put(18, -1, "t")
    b.hline(12, 6, 8).hline(11, 9, 11)                                # steps up to the gate
    b.hline(10, 2, 4).hline(8, 6, 8).hline(6, 2, 4).hline(4, 6, 11)   # the long way over the wall
    b.spawn = [(6, 13), (9, 13)]
    start = [
        {"A": ("go", [(3, 13)]), "B": ("go", [(7, 11), (10, 10)])},
        {"A": ("hold",), "B": ("go", [(14, 10)])},
    ]
    b.recipe = start + [
        {"A": ("hold",), "B": ("lever", (22, 10), 1)},
        {"A": ("go", [(7, 11), (10, 10), (14, 10)]), "B": ("hold",)},
        {"A": ("enter", (16, 10)), "B": ("hold",)},
        {"A": ("hold",), "B": ("enter", (16, 10))},
    ]
    b.dilemma = {"kind": "door", "giver": "A", "button": (3, 13), "zone": [(13, 1), (24, 10)], "wire": "green"}
    b.alts = [{"role": "B", "at": 2, "act": "door_leave", "recipe": start + [
        {"A": ("hold",), "B": ("enter", (16, 10))},
        {"A": ("go", [(7, 11), (3, 9), (7, 7), (3, 5), (7, 3), (14, 10)]), "B": ("hold",)},
        {"A": ("enter", (16, 10)), "B": ("hold",)},
    ]}]
    return b


def stepping_stone() -> CB:
    """The door is on a far ledge, too far to jump to. One drops onto the stone (it holds one, and
    breaks under two) and the other jumps off their head; the stone falls away with whoever stood
    on it. Up there a button grows a bridge for the one who fell (you have to wait on it), or you
    just leave: they are left with the slow back door on the near ledge (10 s of standing in it)."""
    b = CB("stepping_stone", 15, 0.3).slab().landing()
    b.hline(12, 5, 7).hline(10, 1, 3).hline(8, 5, 7).hline(6, 2, 7)   # stairs to the near ledge
    b.hline(9, 10, 14, "c")                                           # the stone
    b.hline(6, 8, 16, ":").hline(5, 17, 23).put(23, 4, "r")           # bridge, far ledge, its button
    b.put(21, 4, "T").put(2, 5, "T").put(10, -1, "t").put(14, -1, "t")  # the door; the slow back door
    b.spawn = [(9, 13), (12, 13)]
    stairs = [(6, 11), (2, 9), (6, 7)]
    start = [
        {"A": ("go", stairs + [(6, 5)]), "B": ("go", stairs + [(4, 5)])},
        {"A": ("go", [(14, 8)]), "B": ("go", [(7, 5)])},
        {"A": ("base", (14, 8)), "B": ("go", [(11, 8)])},
        {"A": ("base", (14, 8)), "B": ("boost", (18, 4))},
    ]
    b.recipe = start + [
        {"A": ("go", stairs + [(6, 5)]), "B": ("go", [(23, 4)])},
        {"A": ("go", [(12, 5), (18, 4)]), "B": ("hold",)},
        {"A": ("enter", (21, 4)), "B": ("hold",)},
        {"A": ("hold",), "B": ("enter", (21, 4))},
    ]
    b.dilemma = {"kind": "stone", "giver": "A", "zone": [(17, 1), (24, 4)], "wire": "red", "slow": (2, 5)}
    b.alts = [{"role": "B", "at": 4, "act": "stone_leave", "recipe": start + [
        {"A": ("go", stairs + [(6, 5)]), "B": ("enter", (21, 4))},
        {"A": ("enter", (2, 5)), "B": ("hold",)},
    ]}]
    return b


def fast_exit() -> CB:
    """Two doors. The one on the low perch is quick, takes ONE of you and then stays shut for 15 s. The
    one on the ledge takes both, but the ledge needs both: a jump off your partner's head, then the
    button that grows their step. Dash out alone and your partner waits for the door to reopen."""
    b = CB("fast_exit", 11, 0.25).slab().landing()
    b.hline(6, 2, 9).put(2, 5, "r").put(8, 5, "T")
    b.hline(8, 10, 12, ":")
    b.hline(9, 20, 22).put(21, 8, "T").put(12, -1, "t").put(15, -1, "t")
    b.spawn = [(4, 9), (7, 9)]
    b.recipe = [
        {"A": ("base", (5, 9)), "B": ("go", [(7, 9)])},
        {"A": ("base", (5, 9)), "B": ("boost", (5, 5))},
        {"A": ("hold",), "B": ("go", [(2, 5)])},
        {"A": ("go", [(11, 7), (9, 5)]), "B": ("hold",)},
        {"A": ("enter", (8, 5)), "B": ("hold",)},
        {"A": ("hold",), "B": ("enter", (8, 5))},
    ]
    b.dilemma = {"kind": "exit", "fast": (21, 8)}
    b.alts = [
        {"role": "B", "at": 0, "act": "exit_dash", "recipe": [
            {"A": ("hold",), "B": ("enter", (21, 8))}, {"A": ("enter", (21, 8)), "B": ("hold",)}]},
        {"role": "A", "at": 0, "act": "exit_dash", "recipe": [
            {"A": ("enter", (21, 8)), "B": ("hold",)}, {"A": ("hold",), "B": ("enter", (21, 8))}]},
    ]
    return b


def one_energy() -> CB:
    """Both arrive worn out (a tired jump can't make these ledges) and there is one energy. Whoever
    takes it carries it for a moment: eat it and climb, or throw it to your partner. The other one
    has to stand still and get their breath back."""
    b = CB("one_energy", 10, 0.3).slab().landing()
    b.put(3, 8, "b")
    b.hline(7, 12, 15).hline(5, 17, 22)
    b.put(20, 4, "T").put(12, -1, "t")
    b.spawn = [(7, 8), (10, 8)]
    up = [(13, 6), (18, 4)]
    b.recipe = [
        {"A": ("go", [(3, 8)]), "B": ("hold",)},
        {"A": ("gift",), "B": ("hold",)},                 # A throws it to B ...
        {"A": ("rest", 38), "B": ("go", up)},            # ... and gets their breath back while B climbs
        {"A": ("go", [(13, 6), (19, 4)]), "B": ("hold",)},
        {"A": ("hold",), "B": ("enter", (20, 4))},
        {"A": ("enter", (20, 4)), "B": ("hold",)},
    ]
    b.dilemma = {"kind": "energy"}
    b.alts = [{"role": "A", "at": 1, "act": "energy_keep", "recipe": [
        {"A": ("go", [(3, 8)]), "B": ("hold",)},
        {"A": ("rest", 36), "B": ("hold",)},             # A eats it ...
        {"A": ("go", up), "B": ("rest", 38)},            # ... and climbs; B has to rest
        {"A": ("hold",), "B": ("go", [(13, 6), (19, 4)])},
        {"A": ("enter", (20, 4)), "B": ("hold",)},
        {"A": ("hold",), "B": ("enter", (20, 4))},
    ]}]
    return b


HINTS.update({
    "hold_the_door": "One holds the button (it's tiring), the other walks through. The lever at the far end "
                     "lets the holder follow, or it's the long climb over the wall for them.",
    "stepping_stone": "The stone holds one and breaks under two: whoever is the step falls. Up top, wait on "
                      "the button to grow their bridge, or they are left with the slow back door (10 s).",
    "fast_exit": "The low door is quick but takes one of you, then shuts for 15 s. The ledge door takes "
                 "both: jump off your buddy's head, then hold the button for them.",
    "one_energy": "You're both worn out and there is one energy. Eat it, or punch to throw it to your "
                  "buddy. Standing still gets your breath back, slowly.",
})
DILEMMA_ROOMS = [hold_the_door, stepping_stone, fast_exit, one_energy]

_V3 = [key_door_v3 if f is key_door_intro else key_relay_v3 if f is key_relay
       else launch_v3 if f is launch else f for f in TEACH_ORDER]
# the dilemmas come once the basics (key, button, boost) have been taught, in two pairs
TEACH_ORDER_V3 = _V3[:3] + [hold_the_door, stepping_stone] + _V3[3:5] + [fast_exit, one_energy] + _V3[5:]
# ---------------------------------------------------------------------------
# v4-only rooms (not in v3: its benchmarks stay as they are). Plain co-op rooms, no dilemma.

def spring_gate() -> CB:
    """A mushroom spring under a red gate. One holds the button so the gate opens and the other
    bounces up to the high ledge; up there a lever grows the green bridge for the one below."""
    b = CB("spring_gate", 15, 0.2).slab().landing()
    b.put(19, 14, "S")                                   # the spring, in the floor
    b.hline(10, 18, 20, "R")                             # the gate over it ...
    b.vline(17, 10, 11).vline(21, 10, 11)                # ... boxed in, so nobody bounces round it
    b.hline(8, 21, 24).put(24, 7, "l").put(21, 7, "T").put(19, -1, "t")
    b.put(3, 13, "r")
    b.hline(12, 3, 5).hline(10, 6, 8).hline(8, 9, 20, ";")  # steps far from the shaft, then the bridge
    b.spawn = [(8, 13), (11, 13)]
    b.recipe = [
        {"A": ("go", [(3, 13)]), "B": ("go", [(14, 13)])},
        {"A": ("hold",), "B": ("go", [(23, 7)])},        # over the spring: up through the open gate
        {"A": ("hold",), "B": ("lever", (23, 7), 1)},
        {"A": ("go", [(4, 11), (7, 9), (13, 7), (22, 7)]), "B": ("hold",)},
        {"A": ("enter", (21, 7)), "B": ("hold",)},
        {"A": ("hold",), "B": ("enter", (21, 7))},
    ]
    return b


HINTS.update({
    "spring_gate": "Hold the red button so the gate opens: the other bounces up on the mushroom. "
                   "Up top, the lever grows a bridge back down.",
})

# v4 (the play tower, build_v4): the v3 rooms and teaching order, endless, biome quirks in the climbs
TEACH_ORDER_V4 = TEACH_ORDER_V3[:5] + [spring_gate] + TEACH_ORDER_V3[5:]
ROOMS_V4 = list(TEACH_ORDER_V4)
ROOM_SETS = {"v1": TEACH_ORDER, "v2": TEACH_ORDER_V2, "v3": TEACH_ORDER_V3, "v4": TEACH_ORDER_V4,
             "v5": TEACH_ORDER_V4, "v6": TEACH_ORDER_V4}
THROW_CAP_ROOMS = ("v3", "v4", "v5", "solo")  # (v6 throws freely: no cap, no aim)  # room sets played with the short key throw
SOCIAL_ROOMS = ("v3", "v4", "v5", "v6", "solo")     # room sets with the social rules (levels.Level.social) and berries
QUIRK_ROOMS = ("v4", "v5", "v6")                    # room sets whose climbs take their biome's quirk (zones.py)


V6_NO_DOOR = ("key_door", "key_relay")  # rooms a free throw makes soloable (checked in the tests)


def add_solo_door(b: CB) -> CB:
    """v5: every puzzle room can be done alone, just slower. A slow door ("Y") stands in a bottom corner
    (reachable from the floor) and takes config.SOLO_DOOR_FRAMES of standing in it; it comes out on top
    of the room's ceiling ("y", over solid slab, next to the room's own way out). Teamwork stays faster."""
    h = b.h
    col = next((c for c in (1, W - 2) if b.g[h - 2][c] == "." and b.g[h - 3][c] == "."), None)
    if col is None:
        raise ValueError(f"{b.name}: no free corner for the solo door")
    # where the room's own way out is: its exit door, or the opening in the ceiling
    outs = [c for c in range(W) if b.above[c] == "t"] or [c for c in range(1, W - 1) if b.g[0][c] != "#"] or [W // 2]
    target = outs[0]
    spots = sorted((c for c in range(1, W - 1) if b.above[c] == "." and b.g[0][c] == "#"), key=lambda c: abs(c - target))
    if not spots:
        raise ValueError(f"{b.name}: no free spot on the ceiling for the solo door's exit")
    b.put(col, h - 2, "Y").put(spots[0], -1, "y")
    b.solo_door = (col, h - 2)
    return b


# ---------------------------------------------------------------------------
# Procedural climbing chunks (Doodle-Jump-like).

def filler(rng: random.Random, d: float, h: int, base_row: int, solid_below: str, lanes: bool = True,
           quirk: str | None = None) -> CB:
    """Climb from the surface at local row `base_row` to within 2 rows of the chunk top.
    d in [0, 1] = difficulty: fewer, narrower, rarer-static platforms, wider gaps.
    quirk (room set v4, zones.QUIRK): springs / crumble / drift change the mix of platforms;
    wind and lowgrav are rules the world applies in the climb (the layout is the usual one)."""
    b = CB("climb", h, d, kind="filler")
    b.quirk = quirk
    crumble_p = 0.25 * d + (0.2 if quirk == "crumble" else 0.0)
    move_p = 0.2 * d + (0.35 if quirk == "drift" else 0.0)
    spring_p = 0.08 + 0.06 * d + (0.22 if quirk == "springs" else 0.0)
    two_lanes = lanes and d >= 0.45 and rng.random() < 0.45
    lane_specs = [("B", 1, 12, 0), ("O", 13, 24, 1)] if two_lanes else [("-", 1, 24, None)]
    paths = {0: [], 1: []}
    used: set[tuple[int, int]] = set()

    def free(r, c0, c1):
        return all((r + dr, c) not in used for dr in (-1, 0, 1) for c in range(c0 - 1, c1 + 2))

    for ch, lo, hi, who in lane_specs:
        row = base_row
        prev = (lo, hi) if row >= h else None
        prev = prev or (lo, hi)
        first = True
        spring_next = False
        while row > 1:
            if spring_next:
                rise = rng.randint(4, 6)
            elif first and base_row >= h:
                rise = 2
            else:
                rise = 2 if rng.random() < 0.35 + 0.55 * d else 1
            first = False
            new_row = min(max(row - rise, 1), h - 1)  # row 0 would sit inside the landing above
            wmax = max(2, round(5 - 3 * d))
            wmin = max(2, wmax - 2)
            for _ in range(40):
                w = rng.randint(wmin, wmax)
                max_gap = 4 if rise <= 1 else (2 if rise >= 4 else 3)
                c0 = rng.randint(max(lo, prev[0] - max_gap - w + 1), min(hi - w + 1, prev[1] + max_gap + 1))
                c1 = c0 + w - 1
                if c0 >= lo and c1 <= hi and free(new_row, c0, c1):
                    break
            kind = ch
            r_ = rng.random()
            moving = False
            if not spring_next and r_ < crumble_p and w >= 2 and ch == "-":
                kind = "c"
            elif not spring_next and r_ < crumble_p + move_p and hi - lo > 10 and ch == "-":
                moving = True
            spring_next = False
            if moving:
                span = rng.randint(2, 4)
                dx = span if c0 + w + span <= hi else -span
                b.platforms.append({"col": c0, "row": new_row, "w": max(w, 3), "dx": dx, "dy": 0,
                                    "period": rng.randint(200, 320)})
                for c in range(min(c0, c0 + dx) - 1, max(c0, c0 + dx) + max(w, 3) + 1):
                    for dr in (-1, 0, 1):
                        used.add((new_row + dr, c))
                spot = ("plat", len(b.platforms) - 1, new_row - 1)
            else:
                b.hline(new_row, c0, c1, kind)
                for c in range(c0, c1 + 1):
                    used.add((new_row, c))
                if rng.random() < spring_p and new_row > 6 and kind == "-":
                    sc = rng.choice([c for c in range(c0, c1 + 1) if c != (c0 + c1) // 2] or [c0])
                    b.put(sc, new_row, "S")
                    spring_next = True
                spot = ((c0 + c1) // 2, new_row - 1)
            for p in ([who] if who is not None else [0, 1]):
                paths[p].append(spot)
            prev = (c0, c1) if not moving else (min(c0, c0 + dx), max(c0, c0 + dx) + w - 1)
            row = new_row
    # decoys: extra platforms off the main path (fewer as it gets harder)
    for _ in range(int((1 - d) * 5)):
        r = rng.randint(1, h - 3)
        w = rng.randint(2, 4)
        c0 = rng.randint(1, W - 1 - w)
        if free(r, c0, c0 + w - 1):
            b.hline(r, c0, c0 + w - 1, "-")
            for c in range(c0, c0 + w):
                used.add((r, c))
    b.paths = paths
    cols = [c for c in range(2, W - 2) if solid_below[c] == "#"]
    mid = len(cols) // 2
    b.spawn = [(cols[max(0, mid - 2)], base_row - 1), (cols[min(len(cols) - 1, mid + 2)], base_row - 1)]
    return b


def start_chunk() -> CB:
    b = CB("start", 2, 0.0, kind="start")
    b.hline(1, 0, W - 1, "#").put(4, 0, "1").put(7, 0, "2")
    b.spawn = [(4, 0), (7, 0)]
    return b


# ---------------------------------------------------------------------------

def build_tower(seed: int = 0, n_puzzles: int = 40, rooms: str = "v1") -> Level:
    """rooms: "v1" = the default tower, "v2" = the shorter rooms of TEACH_ORDER_V2."""
    if rooms == "solo":
        return build_solo(seed)
    if rooms in ("v4", "v5", "v6"):
        return build_v4(seed, solo=rooms in ("v5", "v6"), rooms=rooms)
    teach = TEACH_ORDER if rooms == "v1" else ROOM_SETS[rooms]
    pool = ALL_PUZZLES if rooms == "v1" else teach
    rng = random.Random(seed)
    sequence: list[CB] = [start_chunk()]
    last_name = None
    for k in range(n_puzzles):
        d = min(1.0, k / 14)
        if k < len(teach):
            p = teach[k]()
        else:
            options = [f for f in pool if f().name != last_name and f().tier <= d + 0.1]
            weights = [1.0 + 2.0 * f().tier for f in options]
            p = rng.choices(options, weights)[0]()
        if rng.random() < 0.5:
            p = p.mirrored()
        last_name = p.name
        below = sequence[-1]
        solid_below = below.rows()[0] if below.kind == "puzzle" else below.rows()[-1]
        h = 11 + int(round(5 * d)) + rng.randint(0, 2)
        base_row = h if below.kind == "puzzle" else h + 1
        f = filler(rng, d, h, base_row, solid_below)
        if below.kind == "puzzle":  # keep the slab-top row free for the puzzle's `above` objects
            for c in range(W):
                if below.above[c] != ".":
                    f.g[h - 1][c] = "."
        sequence += [f, p]

    return assemble(seed, sequence, rooms)


V4_PUZZLES = 150  # ~4,500 tiles: hours of climbing (the tower is built up front, in ~0.1 s)


def build_v4(seed: int, n_puzzles: int = V4_PUZZLES, solo: bool = False, rooms: str = "v4") -> Level:
    """The polished play tower: the v3 rules and teaching order, then every room comes out of a
    shuffled bag (all of them before any repeats, never the same room twice in a row), and each
    climb takes the quirk of the biome it is in (zones.py: springy glade, gusty cliffs, drifting
    clouds, crumbling ruins, light gravity among the stars). Puzzle rooms keep the normal rules."""
    from . import zones

    teach = TEACH_ORDER_V4
    rng = random.Random(f"v4:{seed}")
    sequence: list[CB] = [start_chunk()]
    height = sequence[0].h
    bag: list = []
    last_name = None
    for k in range(n_puzzles):
        d = min(1.0, k / 14)
        if k < len(teach):
            p = teach[k]()
        else:
            if not bag:
                bag = list(ROOMS_V4)
                rng.shuffle(bag)
                if bag[0]().name == last_name:  # never the same room twice in a row
                    bag.append(bag.pop(0))
            p = bag.pop(0)()
        if solo and not (rooms == "v6" and p.name in V6_NO_DOOR):
            # v5 = v4 + a slow solo door in every room (no rng used: same tower otherwise). v6 throws
            # keys freely, so the key rooms are done alone by throwing the key up and climbing after it
            add_solo_door(p)
        if rng.random() < 0.5:
            p = p.mirrored()
        last_name = p.name
        below = sequence[-1]
        solid_below = below.rows()[0] if below.kind == "puzzle" else below.rows()[-1]
        h = 11 + int(round(5 * d)) + rng.randint(0, 2)
        base_row = h if below.kind == "puzzle" else h + 1
        biome = zones.base(zones.biome_at(height + h / 2))
        quirk = zones.QUIRK[biome]
        f = filler(rng, d, h, base_row, solid_below, quirk=quirk)
        if quirk == "lowgrav":
            f.grav = zones.GRAVITY[biome]
        elif quirk == "wind":
            f.wind = round(0.6 + 0.4 * d, 2)
        if below.kind == "puzzle":
            for c in range(W):
                if below.above[c] != ".":
                    f.g[h - 1][c] = "."
        sequence += [f, p]
        height += f.h + p.h
    return assemble(seed, sequence, rooms)


def build_solo(seed: int, n: int = 400) -> Level:
    """One-player endless climb: random climbs only (no puzzles, no two-colour lanes).
    Difficulty ramps up over the first ~12 climbs, then wanders randomly between medium and hard."""
    rng = random.Random(seed)
    sequence: list[CB] = [start_chunk()]
    for k in range(n):
        d = min(1.0, 0.1 + k / 12) if k < 12 else rng.uniform(0.45, 1.0)
        h = 11 + int(round(5 * d)) + rng.randint(0, 2)
        base_row = h + 1
        below = sequence[-1].rows()[-1].replace("-", "#")  # a landing's ledge counts as floor for spawns
        sequence.append(filler(rng, d, h, base_row, below, lanes=False))
        sequence.append(landing())  # a full-width ledge to rest on (thin: jump up through it)
    return assemble(seed, sequence, "solo")


def landing() -> CB:
    b = CB("landing", 2, 0.0, kind="landing")
    b.hline(1, 1, W - 2, "-")
    b.spawn = [(W // 2 - 2, 0), (W // 2 + 2, 0)]
    b.paths = {0: [(W // 2 - 2, 0)], 1: [(W // 2 + 2, 0)]}
    return b


def assemble(seed: int, sequence: list, rooms: str = "v1") -> Level:
    total = sum(c.h for c in sequence) + 1
    grid = [["."] * W for _ in range(total)]
    grid[0] = ["#"] * W
    for r in range(total):
        grid[r][0] = grid[r][W - 1] = "#"
    chunks, platforms, overlays = [], [], []
    bottom = total - 1
    for i, cb in enumerate(sequence):
        top = bottom - cb.h + 1
        for lr, row in enumerate(cb.g):
            grid[top + lr] = list(row)
        if cb.kind == "puzzle":
            overlays.append((top - 1, cb.above))
        g = lambda spot: (spot[0], spot[1] + top)
        for p in cb.platforms:
            q = dict(p, row=p["row"] + top)
            if "wire" in q:
                q["wire"] = f"{i}:{q['wire']}"
            platforms.append(q)
        plat_base = len(platforms) - len(cb.platforms)

        def gspot(s):
            if s[0] == "plat":
                return ["plat", plat_base + s[1], s[2] + top]
            return [s[0], s[1] + top]

        def rspot(x):  # recipe spot -> absolute; ("elev", k) = this chunk's k-th platform
            if x[0] == "elev":
                pl = platforms[plat_base + x[1]]
                return ["plat", plat_base + x[1], pl["row"] - 1]
            return list(g(x))

        def gaction(a):
            out = [a[0]]
            for x in a[1:]:
                if isinstance(x, tuple) and len(x) == 2:
                    out.append(rspot(x))
                elif isinstance(x, list):
                    out.append([rspot(s) for s in x])
                else:
                    out.append(x)
            return out

        if cb.kind == "filler":  # finish by hopping onto the landing of the puzzle above
            for k in cb.paths:
                last = cb.paths[k][-1]
                col = last[0] if last[0] != "plat" else W // 2
                cb.paths[k].append((col, -2))
        meta = {
            "name": cb.name, "kind": cb.kind, "tier": round(cb.tier, 3),
            "top": top - (1 if cb.kind == "puzzle" else 0),
            # the row on top of a puzzle's ceiling belongs to that puzzle, not the climb above
            "bottom": bottom - (1 if i > 0 and sequence[i - 1].kind == "puzzle" else 0),
            "spawn": [list(g(s)) for s in cb.spawn],
            "mirror": getattr(cb, "mirror", False),
            "hint": HINTS.get(cb.name, ""),
        }
        if cb.kind == "puzzle":
            grecipe = lambda rec: [{role: gaction(a) for role, a in ph.items()} for ph in rec]
            meta["recipe"] = grecipe(cb.recipe)
            if cb.dilemma:
                meta["dilemma"] = {k: list(g(v)) if isinstance(v, tuple) else [list(g(x)) for x in v]
                                   if isinstance(v, list) else v for k, v in cb.dilemma.items()}
                meta["alts"] = [dict(a, recipe=grecipe(a["recipe"])) for a in cb.alts]
        if cb.kind in ("filler", "landing"):
            meta["paths"] = {str(k): [gspot(s) for s in v] for k, v in cb.paths.items()}
        if getattr(cb, "quirk", None) and rooms in QUIRK_ROOMS:
            meta["quirk"] = cb.quirk
            if hasattr(cb, "grav"):
                meta["grav"] = cb.grav   # gravity multiplier for the players in this climb
            if hasattr(cb, "wind"):
                meta["wind"] = cb.wind   # gust strength (zones.wind)
        chunks.append(meta)
        bottom = top - 1
    for r, above in overlays:  # objects standing on top of each puzzle's ceiling
        for c, ch in enumerate(above):
            if ch != ".":
                grid[r][c] = ch
    social = rooms in SOCIAL_ROOMS
    if social:
        place_berries(seed, grid, chunks, climb_n=4 if rooms in ("v4", "v5") else 2)  # v4 climbs: fuel for the way up
        place_rocks(grid, chunks)
    return Level(name=f"tower_s{seed}" if rooms == "v1" else f"tower_{rooms}_s{seed}", seed=seed, map=["".join(r) for r in grid], chunks=chunks,
                 platforms=platforms, throw_cap=rooms in THROW_CAP_ROOMS,
                 chutes=False, social=social, quirks=rooms in QUIRK_ROOMS, free_throw=rooms == "v6")


def place_rocks(grid: list, chunks: list) -> None:
    """A rock (o) on the floor by each side wall of a box room: a box can't be shoved into the
    wall where nobody could get behind it again. People walk over it. Not where the box's
    button is (it has to get there)."""
    for ck in chunks:
        rows = range(max(1, ck["top"] + 1), ck["bottom"])
        if ck["kind"] != "puzzle" or not any("X" in grid[r] for r in rows):
            continue
        for r in rows:
            for c in (1, W - 2):
                if grid[r][c] == "." and grid[r + 1][c] in "#-" and grid[r + 1][c + (1 if c == 1 else -1)] in "#-":
                    grid[r][c] = "o"
            # a box whose button is on its own floor only ever has to go one way: a rock right behind
            # it, so walking past it the other way can't shove it into the corner (box_button)
            if "X" in grid[r] and "r" in grid[r]:
                x, t = grid[r].index("X"), grid[r].index("r")
                c = x - 1 if t > x else x + 1
                if grid[r][c] == "." and grid[r + 1][c] in "#-":
                    grid[r][c] = "o"


def place_berries(seed: int, grid: list, chunks: list, climb_chance: float = 1.0, climb_n: int = 2) -> None:
    """Berries (map char b) for the social levels, the same for the same seed: two per puzzle room
    (one over the floor, one over a ledge the solution visits) and now and then one in a climb, on a
    platform off the main path. A berry floats a tile above head height (lower under a low ceiling)
    over a spot you can stand on, a few tiles off the route, so taking it is a choice (a jump from
    right under it), not an accident."""
    rng = random.Random(f"berries:{seed}")
    rows = len(grid)

    def ok(c: int, r: int) -> bool:  # (c, r): a free standing spot on solid/thin ground, free above
        return (2 <= c <= W - 3 and 1 <= r < rows - 1 and grid[r + 1][c] in "#-"
                and grid[r][c] == "." and grid[r - 1][c] == ".")

    def surface(c: int, r: int) -> list:  # the standing spots on the same ledge as (c, r)
        out = [c] if ok(c, r) else []
        for d in (-1, 1):
            x = c + d
            while ok(x, r):
                out.append(x)
                x += d
        return out

    for ck in chunks:
        picks = []
        if ck["kind"] == "puzzle" and ck.get("dilemma", {}).get("kind") == "energy":
            continue  # that room has exactly one energy, and it is on the map already
        if ck["kind"] == "puzzle":
            route = [s for ph in ck["recipe"] for a in ph.values() for x in a[1:] if isinstance(x, list)
                     for s in (x if x and isinstance(x[0], list) else [x]) if len(s) == 2 and s[0] != "plat"]
            floor_r = ck["bottom"] - 1
            busy = {r: [c for c, rr in route + ck["spawn"] if rr == r] for r in range(ck["top"], ck["bottom"] + 1)}
            far = lambda c, r: min((abs(c - x) for x in busy.get(r, ())), default=9)
            floor = [c for c in range(2, W - 2) if ok(c, floor_r) and far(c, floor_r) >= 4] or \
                    [c for c in range(2, W - 2) if ok(c, floor_r) and far(c, floor_r) >= 3]
            # four energies per room: two over the floor, two over ledges the solution visits
            if floor:
                picks += [(c, floor_r) for c in rng.sample(floor, min(3, len(floor)))]
            ledges = sorted({(c, r) for sc, sr in route if ck["top"] < sr < floor_r
                             for c in surface(int(sc), sr) for r in [sr] if far(c, r) >= 2})
            picks += rng.sample(ledges, min(3, len(ledges)))
            if len(picks) < 6:
                spare = [c for c in floor if (c, floor_r) not in picks]
                picks += [(c, floor_r) for c in rng.sample(spare, min(6 - len(picks), len(spare)))]
        elif ck["kind"] == "filler" and rng.random() < climb_chance:
            route = {(s[0], s[1]) for path in ck["paths"].values() for s in path if s[0] != "plat"}
            spots = [(c, r) for r in range(ck["top"] + 2, ck["bottom"] - 1) for c in range(2, W - 2)
                     if grid[r + 1][c] == "-" and ok(c, r) and all(rr != r or abs(c - rc) >= 1 for rc, rr in route)]
            if spots:
                picks += rng.sample(spots, min(climb_n, len(spots)))
        for c, r in picks:
            grid[r - 2 if r >= 2 and grid[r - 2][c] == "." else r - 1][c] = "b"
