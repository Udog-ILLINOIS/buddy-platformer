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

        m.recipe = [{role: flip_action(a) for role, a in ph.items()} for ph in self.recipe]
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
}

TEACH_ORDER = [key_door_intro, box_button, boost_ledge, hold_door, key_relay,
               elevator, launch, box_weight, lanes, launch_catch]
ALL_PUZZLES = TEACH_ORDER


# ---------------------------------------------------------------------------
# Procedural climbing chunks (Doodle-Jump-like).

def filler(rng: random.Random, d: float, h: int, base_row: int, solid_below: str) -> CB:
    """Climb from the surface at local row `base_row` to within 2 rows of the chunk top.
    d in [0, 1] = difficulty: fewer, narrower, rarer-static platforms, wider gaps."""
    b = CB("climb", h, d, kind="filler")
    two_lanes = d >= 0.45 and rng.random() < 0.45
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
            if not spring_next and r_ < 0.25 * d and w >= 2 and ch == "-":
                kind = "c"
            elif not spring_next and r_ < 0.25 * d + 0.2 * d and hi - lo > 10 and ch == "-":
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
                if rng.random() < 0.08 + 0.06 * d and new_row > 6 and kind == "-":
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

def build_tower(seed: int = 0, n_puzzles: int = 40) -> Level:
    rng = random.Random(seed)
    sequence: list[CB] = [start_chunk()]
    last_name = None
    for k in range(n_puzzles):
        d = min(1.0, k / 14)
        if k < len(TEACH_ORDER):
            p = TEACH_ORDER[k]()
        else:
            options = [f for f in ALL_PUZZLES if f().name != last_name and f().tier <= d + 0.1]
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
            meta["recipe"] = [{role: gaction(a) for role, a in ph.items()} for ph in cb.recipe]
        if cb.kind == "filler":
            meta["paths"] = {str(k): [gspot(s) for s in v] for k, v in cb.paths.items()}
        chunks.append(meta)
        bottom = top - 1
    for r, above in overlays:  # objects standing on top of each puzzle's ceiling
        for c, ch in enumerate(above):
            if ch != ".":
                grid[r][c] = ch
    return Level(name=f"tower_s{seed}", seed=seed, map=["".join(r) for r in grid], chunks=chunks,
                 platforms=platforms)
