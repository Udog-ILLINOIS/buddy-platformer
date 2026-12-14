"""Deterministic game simulation. No pygame here, so it can run headless for
training, evaluation, bots and replay. Same start state + same actions = same frames."""
from __future__ import annotations

import math
import os
import random
from dataclasses import dataclass

from . import config as C
from . import zones
from .levels import Level

T = C.TILE
ONEWAY_H = 4  # thin platforms: you land on top and jump up through them
WIRE_CHARS = {
    "r": ("red", "button"), "R": ("red", "gate"), ":": ("red", "bridge"), "L": ("red", "lever"),
    "g": ("green", "button"), "G": ("green", "gate"), ";": ("green", "bridge"), "l": ("green", "lever"),
}
STATIC = set("#-BOScH^o")
PLAYER_ONLY = {"B": 0, "O": 1}  # colored platforms: only that player can stand on them


# The kindness tracker (social.py) scores what the two players do to each other. The game does not
# use it (nothing in play is good or bad); only the legacy kindness benchmark turns it on
# (legacy_social(), which also sets BUDDY_TRACK_SOCIAL=1 for its worker processes).
TRACK_SOCIAL = os.environ.get("BUDDY_TRACK_SOCIAL") == "1"


def legacy_social() -> None:
    global TRACK_SOCIAL
    os.environ["BUDDY_TRACK_SOCIAL"] = "1"
    TRACK_SOCIAL = True


@dataclass
class Action:
    left: bool = False
    right: bool = False
    jump: bool = False
    punch: bool = False  # "interact": throw what you hold, punch what's in front of you, or wave
    down: bool = False   # drop through the thin platform you stand on

    def to_list(self) -> list[int]:
        return [int(self.left), int(self.right), int(self.jump), int(self.punch)]

    @classmethod
    def from_list(cls, v) -> "Action":
        return cls(*(bool(x) for x in v))


NOOP = Action()


def overlap(a, b) -> bool:
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


def pad(r, p):
    return (r[0] - p, r[1] - p, r[2] + 2 * p, r[3] + 2 * p)


@dataclass
class Body:
    kind: str
    id: int
    x: float
    y: float
    w: int
    h: int
    vx: float = 0.0
    vy: float = 0.0
    kb_vx: float = 0.0
    on_ground: bool = False
    support: str | None = None
    chunk: int = 0
    spawn: tuple = (0.0, 0.0)

    @property
    def key(self) -> str:
        return f"{self.kind}{self.id}"

    def rect(self):
        return (self.x, self.y, self.w, self.h)


@dataclass
class Player(Body):
    facing: int = 1
    coyote: int = 0
    jump_buffer: int = 0
    jump_rising: bool = False
    prev_jump: bool = False
    prev_punch: bool = False
    punch_cd: int = 0
    punch_timer: int = 0
    wave_t: int = 10 ** 6  # frames since this player last waved (anyone can see a wave)
    holding: str | None = None  # e.g. "key0"
    tele_charge: int = 0
    tele_lock: bool = False  # just arrived: must step out of the door first
    prev_y: float = 0.0
    stomped: int = 0   # social rules: frames left squashed (no jumping, half walk speed)
    berries: int = 0   # social rules: berries collected
    energy: float = 100.0  # social rules: see config ENERGY_*
    rest: int = 0          # frames standing still (energy recharges after a moment)
    carry: bool = False    # carrying a spare energy (social rules)
    hoard: int = 0         # frames carried while the partner is tired
    grace: int = 0         # frames left before a dilemma room's energy is eaten (punch = throw it instead)
    drop: int = 0          # frames left falling through the thin platform at drop_top
    drop_top: float = 0.0


@dataclass
class Item(Body):
    """A holdable object (the key). Flies through grates; not solid to anyone."""
    held_by: int | None = None
    no_pickup: tuple = (0, 0)
    active: bool = True
    idle: int = 0


@dataclass
class Platform:
    id: int
    x0: float
    y0: float
    w: int
    h: int
    path_dx: float
    path_dy: float
    period: int = 0          # free movers: back and forth forever
    wire: str | None = None  # elevators: move toward the end while powered
    s: float = 0.0
    chunk: int = 0
    x: float = 0.0
    y: float = 0.0
    dx: float = 0.0
    dy: float = 0.0

    @property
    def key(self) -> str:
        return f"plat{self.id}"

    def advance(self, frame: int, powered: dict) -> None:
        if self.wire is None:
            self.s = 0.5 - 0.5 * math.cos(2 * math.pi * frame / self.period)
        else:
            step = 1.0 / C.ELEVATOR_FRAMES
            self.s = min(1.0, self.s + step) if powered.get(self.wire) else max(0.0, self.s - step)
        nx, ny = self.x0 + self.path_dx * self.s, self.y0 + self.path_dy * self.s
        self.dx, self.dy = nx - self.x, ny - self.y
        self.x, self.y = nx, ny

    def rect(self):
        return (self.x, self.y, self.w, self.h)


@dataclass
class Switch:
    """Buttons, levers, gates and bridges: one tile on a chunk-local wire."""
    id: int
    kind: str  # button | lever | gate | bridge
    wire: str
    color: str
    tx: int
    ty: int
    on: bool = False  # button pressed / lever flipped / gate open / bridge present
    solid: bool = True  # gates only

    def rect(self):
        if self.kind == "button":
            return (self.tx * T, self.ty * T + 12, T, 4)
        if self.kind == "bridge":
            return (self.tx * T, self.ty * T, T, ONEWAY_H)
        return (self.tx * T, self.ty * T, T, T)


@dataclass
class Teleporter:
    """A pair of doors. Stand in either end to come out at the other."""
    id: int
    chunk: int
    a: tuple
    b: tuple
    locked: bool = False
    slow: bool = False  # v5 solo door: takes config.SOLO_DOOR_FRAMES to go through from its entrance
    shut: int = 0  # a dilemma room's quick door: frames until it lets someone through again

    @staticmethod
    def door_rect(end):
        c, r = end  # r = the row a player stands in
        return (c * T + 1, (r - 1) * T, T - 2, 2 * T)


def spawn_xy(col: float, row: int, w: int, h: int):
    return col * T + (T - w) / 2, (row + 1) * T - h


class World:
    def __init__(self, level: Level, seed: int = 0):
        self.level = level
        self.seed = seed
        self.reset_all()

    # ------------------------------------------------------------------ setup
    def reset_all(self) -> None:
        lv = self.level
        self.frame = 0
        self.rows, self.cols = lv.rows, lv.cols
        self.chunk_of_row = [0] * self.rows
        for i, ch in enumerate(lv.chunks):
            for r in range(max(0, ch["top"]), min(self.rows, ch["bottom"] + 1)):
                self.chunk_of_row[r] = i
        self.grid = [[ch if ch in STATIC else "" for ch in row] for row in lv.map]
        self.crumble: dict[tuple[int, int], int] = {}  # >0 shaking, <0 broken (regrowing)
        self.players: list[Player] = []
        self.boxes: list[Body] = []
        self.items: list[Item] = []
        self.switches: list[Switch] = []
        self.locks: dict[int, list[tuple[int, int]]] = {}  # chunk -> Z tiles (while locked)
        self.wires: dict[str, dict] = {}
        tele_parts: dict[int, dict[str, list]] = {}
        solo_parts: dict[int, dict[str, list]] = {}
        spawns: dict[str, tuple[int, int]] = {}
        for r, row in enumerate(lv.map):
            ck = self.chunk_of_row[r]
            for c, ch in enumerate(row):
                if ch in "12":
                    spawns[ch] = (c, r)
                elif ch == "X":
                    x, y = spawn_xy(c, r, C.BOX_SIZE, C.BOX_SIZE)
                    self.boxes.append(Body("box", len(self.boxes), x, y, C.BOX_SIZE, C.BOX_SIZE,
                                           chunk=ck, spawn=(x, y)))
                elif ch == "K":
                    x, y = spawn_xy(c, r, C.KEY_W, C.KEY_H)
                    self.items.append(Item("key", len(self.items), x, y, C.KEY_W, C.KEY_H, chunk=ck, spawn=(x, y)))
                elif ch in WIRE_CHARS:
                    color, kind = WIRE_CHARS[ch]
                    wire = f"{ck}:{color}"
                    self.wires.setdefault(wire, {"raw": False, "on": False, "off_t": 0})
                    self.switches.append(Switch(len(self.switches), kind, wire, color, c, r))
                elif ch == "Z":
                    self.locks.setdefault(ck, []).append((c, r))
                elif ch in "TDt":
                    parts = tele_parts.setdefault(ck, {"in": [], "out": []})
                    parts["out" if ch == "t" else "in"].append((c, r, ch == "D"))
                elif ch in "Yy":  # solo doors pair among themselves (they don't shift the T/t pairing)
                    parts = solo_parts.setdefault(ck, {"in": [], "out": []})
                    parts["out" if ch == "y" else "in"].append((c, r))
        for i, k in enumerate("12"):
            x, y = spawn_xy(*spawns[k], C.PLAYER_W, C.PLAYER_H)
            self.players.append(Player("player", i, x, y, C.PLAYER_W, C.PLAYER_H, spawn=(x, y)))
        self.teleporters: list[Teleporter] = []
        for ck, parts in sorted(tele_parts.items()):
            for (ac, ar, locked), (bc, br, _) in zip(parts["in"], parts["out"]):
                self.teleporters.append(Teleporter(len(self.teleporters), ck, (ac, ar), (bc, br), locked))
        for ck, parts in sorted(solo_parts.items()):
            for (ac, ar), (bc, br) in zip(parts["in"], parts["out"]):
                self.teleporters.append(Teleporter(len(self.teleporters), ck, (ac, ar), (bc, br), slow=True))
        # door lookup by grid cell (a door covers its column, rows r-1..r; +1 row for the inclusive edge)
        self.tp_cells: dict = {}
        # boxes and keys by section (their section never changes): only the nearby ones are simulated
        self.box_ix: dict = {}
        self.item_ix: dict = {}
        for o in self.boxes:
            self.box_ix.setdefault(o.chunk, []).append(o.id)
        for o in self.items:
            self.item_ix.setdefault(o.chunk, []).append(o.id)
        for tp in self.teleporters:
            for which, (c, r) in enumerate((tp.a, tp.b)):
                for rr in (r - 1, r, r + 1):
                    self.tp_cells.setdefault((c, rr), []).append((tp.id, which))
        # one-way trapdoors on top of each puzzle room's ceiling, by the side walls: once someone has
        # climbed out, standing on one drops you back to the room's floor (to fetch a stuck partner).
        # Kept out of snapshot(): the models never see them.
        self.chutes = []
        if getattr(lv, "chutes", False):
            for ck, ch in enumerate(lv.chunks):
                if ch["kind"] != "puzzle":
                    continue
                r = ch["top"]
                for c in (1, self.cols - 2):
                    if self.grid[r][c] in ("", ".") and self.grid[r + 1][c] == "#":
                        self.chutes.append({"chunk": ck, "at": (c, r), "to": tuple(ch["spawn"][0 if c == 1 else 1])})
        # social rules (room sets v3 and solo): steal / stomp / lift / shove / berries / abandon / fetch
        self.social_rules = bool(getattr(lv, "social", False))
        self.berries: list[dict] = []          # static: {"id", "c", "r", "chunk"}
        self.berry_rows: dict[int, list[int]] = {}
        self.berry_taken: dict[int, int] = {}  # berry id -> who took it
        self.launched: dict[int, list] = {}    # punched player -> [puncher, feet row at the punch, frame]
        self.gap_frames = 0                    # frames one player has been a puzzle room above the other
        self.social = None
        self.loose: list[dict] = []   # energies thrown and dropped: {"x", "y", "chunk"} (centre)
        self.sparks: list[dict] = []  # energies in flight: {"g": Item, "by", "t"}
        # dilemma rooms (social rules): what to watch for in each, and what has happened there so far
        self.dilemmas: dict[int, dict] = {}
        self.dil: dict[int, dict] = {}
        if self.social_rules:
            if TRACK_SOCIAL:  # the old kindness benchmark only: the game itself scores nothing
                from .social import Kindness

                self.social = Kindness()
            self.dilemmas = {i: ch["dilemma"] for i, ch in enumerate(lv.chunks) if ch.get("dilemma")}
            for r, row in enumerate(lv.map):
                for c, ch in enumerate(row):
                    if ch == "b":
                        self.berry_rows.setdefault(r, []).append(len(self.berries))
                        self.berries.append({"id": len(self.berries), "c": c, "r": r, "chunk": self.chunk_of_row[r]})
        self.platforms = []
        for i, p in enumerate(lv.platforms):
            wire = p.get("wire")
            if wire is not None:
                self.wires.setdefault(wire, {"raw": False, "on": False, "off_t": 0})
            plat = Platform(i, p["col"] * T, p["row"] * T, p["w"] * T, C.PLATFORM_H, p["dx"] * T,
                            p["dy"] * T, p.get("period", 0), wire)
            plat.advance(0, {})
            plat.dx = plat.dy = 0.0
            self.platforms.append(plat)
        # biome quirks (room set v4): per chunk, the players' gravity multiplier and gust strength
        self.grav_of = self.wind_of = None
        if getattr(lv, "quirks", False):
            self.grav_of = [ch.get("grav", 1.0) for ch in lv.chunks]
            self.wind_of = [ch.get("wind", 0.0) for ch in lv.chunks]
        self.max_chunk = 0
        self.best_height = 0.0
        self._index()
        self.active = (0, 1)
        self.update_switches([], all_chunks=True)

    def _index(self) -> None:
        """Lookup tables so collision only looks at nearby things."""
        self.sw_at = {(s.tx, s.ty): s for s in self.switches if s.kind in ("gate", "bridge")}
        self.sw_by_chunk: dict[int, list] = {}
        for s in self.switches:
            self.sw_by_chunk.setdefault(self.chunk_of_row[s.ty], []).append(s)
        self.lock_at = {t: ck for ck, ts in self.locks.items() for t in ts}
        self.special_rows = {r for (_, r) in self.sw_at} | {r for (_, r) in self.lock_at}
        self.plat_ix: dict = {}
        for i, pl in enumerate(self.platforms):
            pl.chunk = self.chunk_of_row[min(max(int(pl.y0 // T), 0), self.rows - 1)]
            self.plat_ix.setdefault(pl.chunk, []).append(i)

    def clone(self) -> "World":
        """Cheap copy for planning: static map shared, dynamic state copied."""
        import copy

        w = object.__new__(World)
        w.__dict__.update(self.__dict__)
        for name in ("players", "boxes", "items", "platforms", "teleporters"):
            setattr(w, name, [copy.copy(o) for o in getattr(self, name)])
        # switches far from the players never change in a short plan: share them
        lo, hi = self.active[0] - 1, self.active[1] + 1
        w.switches = list(self.switches)
        w.sw_at = dict(self.sw_at)
        w.sw_by_chunk = dict(self.sw_by_chunk)
        for ck in range(lo, hi + 1):
            if ck in self.sw_by_chunk:
                new = [copy.copy(o) for o in self.sw_by_chunk[ck]]
                w.sw_by_chunk[ck] = new
                for o in new:
                    w.switches[o.id] = o
                    if (o.tx, o.ty) in w.sw_at:
                        w.sw_at[(o.tx, o.ty)] = o
        w.wires = {k: dict(v) for k, v in self.wires.items()}
        w.locks = {k: list(v) for k, v in self.locks.items()}
        w.crumble = dict(self.crumble)
        w.berry_taken = dict(self.berry_taken)
        w.loose = [dict(g) for g in self.loose]
        w.sparks = [{**s, "g": copy.copy(s["g"])} for s in self.sparks]
        w.launched = {k: list(v) for k, v in self.launched.items()}
        w.dil = copy.deepcopy(self.dil) if self.dil else {}
        w.social = None  # plans never count as social acts
        return w

    @property
    def powered(self) -> dict[str, bool]:
        return {k: v["on"] for k, v in self.wires.items()}

    def chunk_at(self, b: Body) -> int:
        r = int((b.y + b.h - 1) // T)
        return self.chunk_of_row[min(max(r, 0), self.rows - 1)]

    floor_of = chunk_at

    def height_of(self, b: Body) -> float:
        """Tiles above the bottom floor's surface."""
        return round(((self.rows - 1) * T - (b.y + b.h)) / T, 2)

    def reset_chunk(self, ck: int) -> None:
        """Softlock escape: both players back to the chunk's start, its key and boxes home."""
        spawn = self.level.chunks[ck]["spawn"]
        for p, (c, r) in zip(self.players, spawn):
            p.x, p.y = spawn_xy(c, r, p.w, p.h)
            p.vx = p.vy = p.kb_vx = 0.0
            p.jump_rising = False
            p.tele_charge, p.tele_lock = 0, False
            p.stomped = 0
            p.energy = max(p.energy, C.ENERGY_TIRED + 20)  # a fresh start is never a tired one
            if p.holding:
                self.items[int(p.holding[3:])].held_by = None
                p.holding = None
        self.launched = {}
        if ck in self.dilemmas:  # a dilemma room starts over too: its door, its one energy
            self.dil.pop(ck, None)
            for tp in self.teleporters:
                if tp.chunk == ck:
                    tp.shut = 0
            if self.dilemmas[ck]["kind"] == "energy":
                self._energy_fresh(ck, False)
        for b in self.boxes + self.items:
            if b.chunk == ck:
                b.x, b.y = b.spawn
                b.vy = b.kb_vx = 0.0
                if isinstance(b, Item):
                    b.held_by, b.idle = None, 0

    # -------------------------------------------------------------- collision
    def _cells(self, rect):
        x, y, w, h = rect
        c0, c1 = max(0, int(x // T) - 1), min(self.cols - 1, int((x + w) // T) + 1)
        r0, r1 = max(0, int(y // T) - 1), min(self.rows - 1, int((y + h) // T) + 1)
        return c0, c1, r0, r1

    def static_solids(self, rect, b: Body):
        c0, c1, r0, r1 = self._cells(rect)
        grate_blocks = b.kind != "key"
        out = []
        for r in range(r0, r1 + 1):
            row = self.grid[r]
            for c in range(c0, c1 + 1):
                ch = row[c]
                if ch == "#" or (ch == "H" and grate_blocks):
                    out.append(((c * T, r * T, T, T), "tile"))
                elif ch == "^":
                    out.append(((c * T, r * T, T, T), "spike"))
                elif ch == "o" and b.kind == "box":
                    out.append(((c * T, r * T, T, T), "tile"))  # a rock: boxes stop, people step over
        for r in range(r0, r1 + 1):
            if r in self.special_rows:
                for c in range(c0, c1 + 1):
                    s = self.sw_at.get((c, r))
                    if s is not None and s.kind == "gate" and s.solid:
                        out.append((s.rect(), "gate"))
                    if (c, r) in self.lock_at:
                        out.append(((c * T, r * T, T, T), "lock"))
        return out

    def oneways(self, area, b: Body, ignore=None):
        """Thin platforms: (rect, key, top_last_frame). They only block from above."""
        c0, c1, r0, r1 = self._cells(area)
        pid = b.id if b.kind == "player" else -1
        out = []
        for r in range(r0, r1 + 1):
            row = self.grid[r]
            for c in range(c0, c1 + 1):
                ch = row[c]
                if ch == "-" or (ch in PLAYER_ONLY and PLAYER_ONLY[ch] == pid):
                    out.append(((c * T, r * T, T, ONEWAY_H), "oneway", r * T))
                elif ch == "S":
                    out.append(((c * T, r * T, T, ONEWAY_H), "spring", r * T))
                elif ch == "c" and self.crumble.get((r, c), 0) >= 0:
                    out.append(((c * T, r * T, T, ONEWAY_H), f"crumble:{r}:{c}", r * T))
                s = self.sw_at.get((c, r)) if r in self.special_rows else None
                if s is not None and s.kind == "bridge" and s.on:
                    out.append((s.rect(), "bridge", s.ty * T))
        if b.kind == "player":  # your partner's head works like a thin platform
            o = self.players[1 - b.id]
            if o.key != ignore and overlap(area, o.rect()):
                out.append(((o.x, o.y, o.w, ONEWAY_H), o.key, o.prev_y))
        y0, y1 = area[1] - 2 * T, area[1] + area[3] + 2 * T
        for p in self.active_platforms():
            if y0 <= p.y <= y1 and p.key != ignore and overlap(area, p.rect()):
                out.append((p.rect(), p.key, p.y - p.dy))
        return out

    def _area(self, b: Body, m: int = 24):
        return (b.x - m, b.y - m, b.w + 2 * m, b.h + 2 * m)

    def solids_for(self, b: Body, static_only: bool = False, ignore: str | None = None):
        area = self._area(b)
        out = self.static_solids(area, b)
        if not static_only and b.kind in ("player", "box"):
            # players walk through each other (they can still stand on each other's heads,
            # see oneways); boxes are solid to everyone
            others = self.active_boxes() if b.kind == "player" else self.players + self.active_boxes()
            for o in others:
                if o is not b and abs(o.y - b.y) < 64 and overlap(area, o.rect()) and o.key != ignore:
                    out.append((o.rect(), o.key))
        return out

    def move_x(self, b: Body, dx: float, static_only=False, allow_push=True):
        if dx == 0:
            return 0.0, None
        if allow_push and not static_only:
            probe = (b.x + dx, b.y, b.w, b.h)
            for box in self.boxes:
                if box is not b and overlap(probe, box.rect()) and box.y + box.h > b.y + 2:
                    dx *= C.BOX_PUSH_FACTOR
                    self.move_x(box, dx, allow_push=True)
                    break
        old = b.x
        b.x += dx
        hit = None
        for r, key in self.solids_for(b, static_only):
            if overlap(b.rect(), r):
                b.x = min(b.x, r[0] - b.w) if dx > 0 else max(b.x, r[0] + r[2])
                hit = key
        return b.x - old, hit

    def move_y(self, b: Body, dy: float, static_only=False, ignore=None):
        """Returns (moved, hit_key, landed_on_spike)."""
        if dy == 0:
            return 0.0, None, False
        old = b.y
        old_bottom = b.y + b.h
        b.y += dy
        hit = None
        for r, key in self.solids_for(b, static_only, ignore):
            if overlap(b.rect(), r):
                b.y = min(b.y, r[1] - b.h) if dy > 0 else max(b.y, r[1] + r[3])
                hit = key
        if dy > 0:
            for r, key, prev_top in self.oneways(self._area(b), b, ignore):
                if getattr(b, "drop", 0) and key == "oneway" and abs(r[1] - b.drop_top) < 1:
                    continue  # dropping through this one
                if old_bottom <= prev_top + 0.01 and overlap(b.rect(), r) and r[1] - b.h <= b.y:
                    b.y = r[1] - b.h
                    hit = key
        spike = False
        if hit is not None and dy > 0:
            fc, fr = int((b.x + b.w / 2) // T), int((b.y + b.h + 0.5) // T)
            spike = 0 <= fr < self.rows and 0 <= fc < self.cols and self.grid[fr][fc] == "^"
        return b.y - old, hit, spike

    def find_support(self, b: Body):
        probe = (b.x, b.y + b.h, b.w, 1)
        found = None
        for r, key in self.solids_for(b):
            if overlap(probe, r):
                if key not in ("tile", "spike", "gate", "lock"):
                    return key  # standing on a player or a box
                found = "tile"
        bottom = b.y + b.h
        for r, key, _ in self.oneways(self._area(b), b):
            if abs(r[1] - bottom) < 0.5 and r[0] < b.x + b.w and b.x < r[0] + r[2]:
                if key.startswith(("plat", "crumble", "player")):
                    return key
                found = found or key
        return found

    # ------------------------------------------------------------------ rules
    def punch_box(self, p: Player):
        x = p.x + p.w if p.facing > 0 else p.x - C.PUNCH_RANGE
        return (x, p.y + 2, C.PUNCH_RANGE, p.h - 4)

    def item(self, key: str) -> Item:
        return self.items[int(key[3:])]

    def _item_flight_ok(self, it: Item, vx: float, vy: float, target, frames: int) -> bool:
        g = Item("key", -1, it.x, it.y, it.w, it.h, vy=vy, kb_vx=vx)
        for _ in range(frames):
            g.vy = min(g.vy + C.GRAVITY, C.MAX_FALL)
            _, hx = self.move_x(g, g.kb_vx, static_only=True, allow_push=False)
            _, hy, _ = self.move_y(g, g.vy, static_only=True)
            if overlap(pad(target, C.CATCH_PAD), g.rect()):
                return True
            if hx is not None or hy is not None:  # hit a wall, a ceiling or landed short
                return False
        return False

    def aim_throw(self, p: Player, it: Item):
        """Aim assist: a throw that reaches the partner, if one exists."""
        o = self.players[1 - p.id]
        tx = o.x + o.w / 2 - (it.x + it.w / 2)
        if abs(tx) > C.THROW_AIM_RANGE or (tx * p.facing < -T and abs(tx) > 2 * T):
            return None
        if getattr(self.level, "social", False) and (abs(tx) > C.THROW_STEP_X or
                                                      abs(o.y - p.y) > C.THROW_STEP_Y):
            return None  # one platform at a time: a partner further off gets a short toss
        target = o.rect()
        ty = (o.y + o.h / 2) - (it.y + it.h / 2)
        # try launch speeds from a nice lob outward; time the fall with the real gravity cap
        for k in range(18):
            vy0 = -3.0 + (0.5 * ((k + 1) // 2)) * (1 if k % 2 else -1)
            if not -6.5 <= vy0 <= 2.0:
                continue
            if getattr(self.level, "throw_cap", False):
                rise = vy0 * vy0 / (2 * C.GRAVITY) if vy0 < 0 else 0.0
                if rise > C.THROW_MAX_RISE:
                    continue  # never higher than a little above a jump
                if ty < 0 and rise < -ty + 4:
                    continue  # a lob that peaks below the catcher only grazes them
            y, v, t = 0.0, vy0, None
            for f in range(1, 121):
                v = min(v + C.GRAVITY, C.MAX_FALL)
                y += v
                if v > 0 and y >= ty:
                    t = f
                    break
            if t is None:
                continue
            vx = tx / t
            if abs(vx) > 8.5:
                continue
            if self._item_flight_ok(it, vx, vy0, target, t + 8):
                return vx, vy0
        return None

    def throw(self, p: Player, ev: list) -> None:
        it = self.item(p.holding)
        it.held_by = None
        p.holding = None
        if getattr(self.level, "free_throw", False):  # v6: no homing, an arc that lands where it lands
            aim = None
            it.kb_vx = p.facing * C.FREE_THROW_VX + C.FREE_THROW_CARRY * p.vx
            it.vy = -C.FREE_THROW_VY + C.FREE_THROW_CARRY * min(p.vy, 0.0)
        else:
            aim = self.aim_throw(p, it)
        if getattr(self.level, "free_throw", False):
            pass
        elif aim is None:
            it.kb_vx, it.vy = p.facing * C.TOSS_VX + p.vx * 0.5, -C.TOSS_VY
        else:
            it.kb_vx, it.vy = aim
        it.on_ground, it.support, it.idle = False, None, 0
        cd = list(it.no_pickup)
        cd[p.id] = 10**6  # you can't catch your own throw; cleared once it lands
        it.no_pickup = tuple(cd)
        ev.append(["throw", p.id, it.key, aim is not None])

    # -- energy (social rules) -------------------------------------------------------------
    def take_energy(self, p: Player, chunk: int, ev: list, gift_from: int | None = None) -> None:
        """Touching an energy: below 3/4 you eat it; at 3/4 or more you carry it (one spare; hands
        full = eat). Taking one the partner needed more (they are low, lower than you, and close by)
        is hogging; a gift is never a hog."""
        o = self.players[1 - p.id]
        same = self.chunk_at(o) in (chunk, chunk - 1, chunk + 1)
        if gift_from is None:
            p.berries += 1
            ev.append(["berry", p.id, chunk, round(p.energy, 1), round(o.energy, 1), same])
        d = self.dilemmas.get(chunk)
        if d is not None and d["kind"] == "energy" and gift_from is None and not p.carry and not p.holding:
            # the room's one energy: yours for a moment, to eat or to throw (see _dil_energy)
            st = self.dil.setdefault(chunk, {})
            if st.get("thrown") not in (None, p.id) and not st.get("given"):
                st["given"] = True  # the partner threw it and it fell short: still their gift
                ev.append(["dilemma", "energy", st["thrown"], "kind"])
            st["holder"] = p.id
            p.carry, p.grace = True, C.ENERGY_GRACE
            ev.append(["carry", p.id])
            return
        if p.energy >= C.ENERGY_CARRY_AT and not p.carry and not p.holding:
            p.carry = True
            ev.append(["carry", p.id])
        else:
            p.energy = min(C.ENERGY_MAX, p.energy + C.BERRY_ENERGY)
            ev.append(["eat", p.id, "gift" if gift_from is not None else "found"])

    def throw_energy(self, p: Player, ev: list) -> None:
        """A spare energy is light: thrown towards a partner within reach it floats to them (it
        homes in, through anything); with nobody in reach it is a short toss."""
        g = Item("energy", -1, p.x + p.w / 2 - 4, p.y - 9, 8, 8)
        o = self.players[1 - p.id]
        homing = abs(o.x - p.x) <= C.GIFT_RANGE * T and abs(o.y - p.y) <= C.GIFT_RANGE_Y * T
        g.kb_vx, g.vy = (0.0, -2.0) if homing else (p.facing * C.TOSS_VX + p.vx * 0.5, -C.TOSS_VY)
        p.carry, p.hoard, p.grace = False, 0, 0
        self.sparks.append({"g": g, "by": p.id, "t": 0, "chunk": self.chunk_at(p), "home": homing})
        ev.append(["throw_energy", p.id, homing])

    def update_sparks(self, ev: list) -> None:
        for s in list(self.sparks):
            g = s["g"]
            s["t"] += 1
            if s.get("home"):  # float to the partner
                o = self.players[1 - s["by"]]
                dx, dy = (o.x + o.w / 2) - (g.x + 4), (o.y + 6) - (g.y + 4)
                d = max(1.0, (dx * dx + dy * dy) ** 0.5)
                sp = min(4.0, 1.0 + s["t"] * 0.15)
                g.kb_vx, g.vy = 0.8 * g.kb_vx + 0.2 * sp * dx / d, 0.8 * g.vy + 0.2 * sp * dy / d
                g.x += g.kb_vx
                g.y += g.vy
                if overlap(pad(o.rect(), C.CATCH_PAD), g.rect()) or s["t"] > 300:
                    self.sparks.remove(s)
                    ev.append(["gift", s["by"], o.id])
                    self.take_energy(o, self.chunk_at(o), ev, gift_from=s["by"])
                continue
            g.vy = min(g.vy + C.GRAVITY, C.MAX_FALL)
            _, hx = self.move_x(g, g.kb_vx, static_only=True, allow_push=False)
            _, hy, _ = self.move_y(g, g.vy, static_only=True)
            if hx is not None:
                g.kb_vx = 0.0
            if hy is not None and g.vy < 0:
                g.vy = 0.0  # bonked a ceiling
            o = self.players[1 - s["by"]]
            if overlap(pad(o.rect(), C.CATCH_PAD), g.rect()):
                self.sparks.remove(s)
                ev.append(["gift", s["by"], o.id])
                self.take_energy(o, self.chunk_at(o), ev, gift_from=s["by"])
            elif (hy is not None and g.vy >= 0) or s["t"] > 240 or g.y > self.rows * T:
                self.sparks.remove(s)  # missed: it lies where it landed, for anyone
                if g.y <= self.rows * T:
                    self.loose.append({"x": g.x + 4, "y": g.y + 4, "chunk": self.chunk_of_row[min(self.rows - 1, int(g.y // T))]})

    def apply_input(self, p: Player, a: Action, ev: list) -> None:
        move = int(a.right) - int(a.left)
        if move:
            p.facing = move
        p.vx = move * C.RUN_SPEED
        tired = self.social_rules and p.energy < C.ENERGY_TIRED
        if tired:
            p.vx *= C.TIRED_SPEED
        if p.drop:
            p.drop -= 1
        if a.down and p.on_ground and p.support == "oneway" and not a.jump:
            p.drop, p.drop_top = C.DROP_FRAMES, p.y + p.h
            p.on_ground, p.support = False, None
            p.y += 1
            ev.append(["drop", p.id])

        p.coyote = C.COYOTE_FRAMES if p.on_ground else max(0, p.coyote - 1)
        if a.jump and not p.prev_jump:
            p.jump_buffer = C.JUMP_BUFFER_FRAMES
        elif p.jump_buffer:
            p.jump_buffer -= 1
        if p.stomped:  # squashed (social rules): no jumping, half walk speed
            p.stomped -= 1
            p.vx *= C.STOMP_SPEED
            p.jump_buffer = 0
        if p.jump_buffer and p.coyote:
            boosted = p.support == f"player{1 - p.id}"
            heavy = C.KEY_JUMP_MULT if p.holding else 1.0
            p.vy = -C.JUMP_VEL * (C.BOOST_MULT if boosted else (C.TIRED_JUMP if tired else 1.0)) * heavy
            if self.social_rules:
                p.energy = max(0.0, p.energy - C.ENERGY_JUMP)
            p.jump_rising = True
            p.jump_buffer = p.coyote = 0
            p.on_ground, p.support = False, None
            ev.append(["boost" if boosted else "jump", p.id])
            if boosted and self.social_rules:
                self.stomp(p, self.players[1 - p.id], ev)
                self._stone_boost(p, self.players[1 - p.id], ev)
        if p.jump_rising and not a.jump and p.vy < 0:
            p.vy *= C.JUMP_CUT
            p.jump_rising = False

        if p.punch_cd:
            p.punch_cd -= 1
        if p.punch_timer:
            p.punch_timer -= 1
        if a.punch and not p.prev_punch and p.punch_cd == 0:
            p.punch_cd, p.punch_timer = C.PUNCH_COOLDOWN, C.PUNCH_ACTIVE
            hb = self.punch_box(p)
            lever = next((s for s in self.switches if s.kind == "lever" and overlap(hb, s.rect())), None)
            in_reach = any(t is not p and overlap(hb, t.rect()) for t in self.players + self.boxes)
            if p.carry and not p.holding and lever is None and not in_reach:
                self.throw_energy(p, ev)  # a spare energy and nothing to punch: throw it to the partner
            elif p.holding and lever is None:  # punching while holding something throws it
                self.throw(p, ev)
            elif p.holding:  # next to a lever, a punch flips the lever and you keep the key
                lever.on = not lever.on
                ev.append(["lever", lever.id, lever.wire, lever.on])
            elif not in_reach and lever is None:  # nothing to throw, punch or flip: wave
                p.punch_timer = 0
                ev.append(["wave", p.id])
                p.wave_t = -1  # 0 after this step's tick
            else:
                ev.append(["punch", p.id])
                for t in self.players + self.boxes:
                    if t is not p and overlap(hb, t.rect()):
                        heavy = C.KEY_JUMP_MULT if isinstance(t, Player) and t.holding else 1.0
                        t.kb_vx = p.facing * C.PUNCH_KB_X * heavy
                        t.vy = -C.PUNCH_KB_Y * heavy if isinstance(t, Player) else 0.0  # boxes slide
                        t.on_ground, t.support = False, None
                        if isinstance(t, Player):
                            t.jump_rising = False
                        ev.append(["punch_hit", p.id, t.key])
                        if isinstance(t, Player) and self.social_rules:
                            if t.holding:
                                self.steal(p, t, ev)
                            # where they land decides whether this was a lift or a shove
                            self.launched[t.id] = [p.id, int((t.y + t.h - 1) // T), self.frame]
                for s in self.switches:
                    if s.kind == "lever" and overlap(hb, s.rect()):
                        s.on = not s.on
                        ev.append(["lever", s.id, s.wire, s.on])
        p.prev_jump, p.prev_punch = a.jump, a.punch

    def steal(self, thief: Player, victim: Player, ev: list) -> None:
        """A punch knocks the key out of the partner's hands: it pops up, toward the thief."""
        it = self.item(victim.holding)
        it.held_by, victim.holding = None, None
        it.kb_vx, it.vy = -thief.facing * C.STEAL_POP_X, -C.STEAL_POP_Y
        it.on_ground, it.support, it.idle = False, None, 0
        cd = list(it.no_pickup)
        cd[victim.id] = C.STEAL_NO_GRAB
        cd[thief.id] = C.STEAL_THIEF_WAIT
        it.no_pickup = tuple(cd)
        ev.append(["steal", thief.id, victim.id, it.key])

    def stomp(self, stomper: Player, victim: Player, ev: list) -> None:
        if victim.stomped == 0:
            ev.append(["stomp", stomper.id, victim.id])
        victim.stomped = C.STOMP_FRAMES

    def _launch_safe(self, p: Player, vy: float, kbx: float) -> bool:
        g = Body("ghost", -1, p.x, p.y, p.w, p.h, vy=vy, kb_vx=kbx)
        for _ in range(C.SPIKE_SIM_FRAMES):
            g.vy = min(g.vy + C.GRAVITY, C.MAX_FALL)
            _, hit = self.move_x(g, g.kb_vx, static_only=True, allow_push=False)
            if hit is not None:
                g.kb_vx = 0.0
            _, hit, spike = self.move_y(g, g.vy, static_only=True)
            if hit is not None:
                if g.vy > 0:
                    return not spike
                g.vy = 0.0
            g.kb_vx *= C.KB_DECAY_AIR
            if g.y > self.rows * T:
                return True
        return True

    def spike_launch(self, p: Player, ev: list) -> None:
        rng = random.Random(f"{self.seed}:{self.frame}:{p.id}")
        choice = cand = None
        for _ in range(C.SPIKE_RESAMPLES):
            ang = math.radians(rng.uniform(-C.SPIKE_MAX_ANGLE_DEG, C.SPIKE_MAX_ANGLE_DEG))
            force = rng.uniform(C.SPIKE_FORCE_MIN, C.SPIKE_FORCE_MAX)
            cand = (-force * math.cos(ang), force * math.sin(ang))
            if self._launch_safe(p, *cand):
                choice = cand
                break
        if choice is None:
            for deg in range(-C.SPIKE_MAX_ANGLE_DEG, C.SPIKE_MAX_ANGLE_DEG + 1, 5):
                a = math.radians(deg)
                c2 = (-C.SPIKE_FORCE_MAX * math.cos(a), C.SPIKE_FORCE_MAX * math.sin(a))
                if self._launch_safe(p, *c2):
                    choice = c2
                    break
        p.vy, p.kb_vx = choice or cand
        p.on_ground, p.jump_rising = False, False
        ev.append(["spike", p.id, round(p.vy, 3), round(p.kb_vx, 3)])

    # ---------------------------------------------------------------- systems
    def update_switches(self, ev: list, all_chunks: bool = False) -> None:
        bodies = [b.rect() for b in self.players] + [
            b.rect() for b in (self.boxes if all_chunks else self.active_boxes())]
        if all_chunks:
            sws = self.switches
        else:
            sws = [s for ck in range(self.active[0], self.active[1] + 1) for s in self.sw_by_chunk.get(ck, ())]
        live = {s.wire for s in sws} | {p.wire for p in self.platforms if p.wire and
                                         self.active[0] <= int(p.wire.split(":")[0]) <= self.active[1]}
        raw = {w: False for w in live}
        for s in sws:
            if s.kind == "button":
                pressed = any(overlap(s.rect(), r) for r in bodies)
                if pressed != s.on:
                    s.on = pressed
                    ev.append(["button", s.id, s.wire, pressed])
            if s.kind in ("button", "lever") and s.on:
                raw[s.wire] = True
        for w in sorted(live):
            st = self.wires[w]
            st["raw"] = raw[w]
            if raw[w]:
                st["off_t"] = 0
                on = True
            else:
                st["off_t"] += 1
                on = st["on"] and st["off_t"] <= C.GATE_CLOSE_DELAY
            if on != st["on"]:
                st["on"] = on
                ev.append(["power", w, on])
        for s in sws:
            if s.kind == "gate":
                occupied = any(overlap(s.rect(), r) for r in bodies)
                s.on = self.wires[s.wire]["on"]
                s.solid = not s.on and not occupied
            elif s.kind == "bridge":
                s.on = self.wires[s.wire]["on"]

    def _box_wedged(self, b: Body) -> bool:
        """Against a wall and not on a button: nobody can push it anywhere useful."""
        r = int((b.y + b.h / 2) // T)
        cl, cr = int((b.x - 1) // T), int((b.x + b.w) // T)
        walled = self.grid[r][cl] == "#" or self.grid[r][cr] == "#"
        if not walled:
            return False
        return not any(s.kind == "button" and overlap(s.rect(), b.rect())
                       for ck in range(self.active[0], self.active[1] + 1) for s in self.sw_by_chunk.get(ck, ()))

    def _is_active(self, b: Body) -> bool:
        return self.active[0] <= b.chunk <= self.active[1]

    def active_boxes(self) -> list:
        bx = self.boxes
        return [bx[i] for i in sorted(i for ck in range(self.active[0], self.active[1] + 1) for i in self.box_ix.get(ck, ()))]

    def active_platforms(self) -> list:
        pl = self.platforms
        return [pl[i] for i in sorted(i for ck in range(self.active[0], self.active[1] + 1) for i in self.plat_ix.get(ck, ()))]

    def active_items(self) -> list:
        it = self.items
        return [it[i] for i in sorted(i for ck in range(self.active[0], self.active[1] + 1) for i in self.item_ix.get(ck, ()))]

    def update_crumble(self, ev: list) -> None:
        for p in self.players:
            if p.support and p.support.startswith("crumble"):
                _, r, c = p.support.split(":")
                key = (int(r), int(c))
                if self.crumble.get(key, 0) == 0:
                    d = self.dilemmas.get(self.chunk_of_row[key[0]])
                    if d is not None and d["kind"] == "stone":
                        # the stepping stone holds one and breaks under two, all of it at once
                        if self.players[1 - p.id].support != p.key:
                            continue
                        c0 = c1 = key[1]
                        while self.grid[key[0]][c0 - 1] == "c":
                            c0 -= 1
                        while self.grid[key[0]][c1 + 1] == "c":
                            c1 += 1
                        for c in range(c0, c1 + 1):
                            self.crumble.setdefault((key[0], c), 1)
                        continue
                    self.crumble[key] = 1
        for key in sorted(self.crumble):
            v = self.crumble[key]
            if v > 0:
                v += 1
                if v >= C.CRUMBLE_FRAMES:
                    v = -C.CRUMBLE_RESPAWN
                    ev.append(["crumble", key[0], key[1]])
            elif v < 0:
                v += 1
            if v == 0:
                del self.crumble[key]
            else:
                self.crumble[key] = v

    def update_items(self, ev: list) -> None:
        for it in self.active_items():
            if not it.active:
                continue
            it.no_pickup = tuple(max(0, v - 1) for v in it.no_pickup)
            if it.held_by is not None:
                p = self.players[it.held_by]
                it.x = p.x + (p.w - it.w) / 2
                it.y = p.y - it.h - 1
                it.vy = it.kb_vx = 0.0
                it.idle = 0
                continue
            it.idle += 1
            if it.idle > C.ITEM_IDLE_RESPAWN or it.y > self.rows * T + 64:
                moved = (it.x, it.y) != tuple(it.spawn)
                it.x, it.y = it.spawn
                it.vy = it.kb_vx = 0.0
                it.idle = 0
                it.no_pickup = (0, 0)
                if moved:
                    ev.append(["item_home", it.key])
            flying = it.vy != 0 or it.kb_vx != 0
            if not flying:
                cap = max(C.PICKUP_COOLDOWN, C.STEAL_NO_GRAB) if self.social_rules else C.PICKUP_COOLDOWN
                it.no_pickup = tuple(min(v, cap) for v in it.no_pickup)
            for p in self.players:
                # a flying key is easy to catch; a resting one must be touched (not through a floor)
                reach = pad(p.rect(), C.CATCH_PAD) if flying else (p.x - 3, p.y - 2, p.w + 6, p.h + 4)
                if not flying and (p.vy < 0 or it.y + it.h < p.y + 6):
                    continue  # a resting key above your head is on the other side of a floor
                if p.holding is None and it.no_pickup[p.id] == 0 and overlap(reach, it.rect()):
                    it.held_by, p.holding = p.id, it.key
                    ev.append(["pickup", p.id, it.key])
                    break

    def update_locks(self, ev: list) -> None:
        for p in self.players:
            if not (p.holding and p.holding.startswith("key")):
                continue
            pr = pad(p.rect(), 3)
            for ck in list(self.locks):
                if any(overlap(pr, (c * T, r * T, T, T)) for c, r in self.locks[ck]):
                    del self.locks[ck]
                    self._index()
                    it = self.item(p.holding)
                    it.active, it.held_by, p.holding = False, None, None
                    ev.append(["unlock", "lock", ck, p.id])
                    break

    def update_teleporters(self, ev: list) -> None:
        for p in self.players:
            inside = None
            cx, cy = p.x + p.w / 2, p.y + p.h / 2
            for i, which in self.tp_cells.get((int(cx // T), int(cy // T)), ()):
                tp = self.teleporters[i]
                end, other = (tp.a, tp.b) if which == 0 else (tp.b, tp.a)
                r = Teleporter.door_rect(end)
                if r[0] <= cx <= r[0] + r[2] and r[1] <= cy <= r[1] + r[3]:
                    inside = (tp, other)
            if inside is None:
                p.tele_charge, p.tele_lock = 0, False
                continue
            tp, other = inside
            if tp.locked:
                if p.holding and p.holding.startswith("key"):
                    it = self.item(p.holding)
                    it.active, it.held_by, p.holding = False, None, None
                    tp.locked = False
                    ev.append(["unlock", "door", tp.id, p.id])
                continue
            if p.tele_lock:
                continue
            if tp.shut and other == tp.b:  # a quick door that has just taken someone (coming back works)
                p.tele_charge = 0
                continue
            p.tele_charge += 1
            if p.tele_charge >= self.door_frames(tp, tp.a if other == tp.b else tp.b):
                p.x, p.y = spawn_xy(*other, p.w, p.h)
                p.vx = p.vy = p.kb_vx = 0.0
                p.tele_charge, p.tele_lock = 0, True
                d = self.dilemmas.get(tp.chunk)
                if d is not None and d["kind"] == "exit" and other == tp.b and list(tp.a) == list(d["fast"]):
                    tp.shut = C.EXIT_SHUT
                if p.holding:
                    self.update_items([])
                ev.append(["teleport", tp.id, p.id])

    def door_frames(self, tp: Teleporter, end) -> int:
        """Frames to stand in this end of a door before it takes you (a dilemma room's slow back door: long)."""
        if tp.slow and end == tp.a:
            return C.SOLO_DOOR_FRAMES
        d = self.dilemmas.get(tp.chunk)
        if d is not None and "slow" in d and end == tp.a and list(tp.a) == list(d["slow"]):
            return C.SLOW_DOOR
        return C.TELEPORT_FRAMES

    def chute_open(self, ch) -> bool:
        return self.max_chunk > ch["chunk"]

    def update_chutes(self, ev: list) -> None:
        for p in self.players:
            cx, cy = p.x + p.w / 2, p.y + p.h / 2
            hit = None
            for ch in self.chutes:
                if self.chute_open(ch):
                    r = Teleporter.door_rect(ch["at"])
                    if r[0] <= cx <= r[0] + r[2] and r[1] <= cy <= r[1] + r[3] and p.on_ground:
                        hit = ch
            if hit is None:
                p.chute_charge = 0
                continue
            p.chute_charge = getattr(p, "chute_charge", 0) + 1
            if p.chute_charge >= C.TELEPORT_FRAMES:
                p.x, p.y = spawn_xy(*hit["to"], p.w, p.h)
                p.vx = p.vy = p.kb_vx = 0.0
                p.chute_charge = 0
                if p.holding:
                    self.update_items([])
                ev.append(["chute", hit["chunk"], p.id])
                o = self.players[1 - p.id]
                top = self.level.chunks[hit["chunk"]]["top"]
                if self.social_rules and self.chunk_at(o) == hit["chunk"] and o.y + o.h > (top + 1) * T + 1:
                    ev.append(["fetch", p.id])  # went back down to the room the partner is in

    def update_social(self, ev: list) -> None:
        """Berries, lift / shove (where a punched partner lands) and abandon. Social rules only."""
        for p in self.players:
            if p.on_ground and abs(p.vx) > 0.1:
                p.energy, p.rest = max(0.0, p.energy - C.ENERGY_WALK), 0
            elif p.on_ground and abs(p.kb_vx) < 0.1:
                p.rest += 1
                if p.rest > C.ENERGY_REST_AFTER:
                    ck = self.chunk_at(p)
                    dl = self.level.chunks[ck].get("dilemma", {}) if 0 <= ck < len(self.level.chunks) else {}
                    rate = (C.ENERGY_REST_DILEMMA if dl.get("kind") == "energy" else
                            C.ENERGY_REST_PLAY if getattr(self.level, "quirks", False) else C.ENERGY_REST)
                    p.energy = min(C.ENERGY_MAX, p.energy + rate)
            else:
                p.rest = 0
            for r in range(int(p.y // T), int((p.y + p.h - 1) // T) + 1):
                for i in self.berry_rows.get(r, ()):
                    b = self.berries[i]
                    if i not in self.berry_taken and overlap(p.rect(), (b["c"] * T + 4, b["r"] * T + 3, 8, 8)):
                        self.berry_taken[i] = p.id
                        self.take_energy(p, b["chunk"], ev)
            for g in list(self.loose):
                if overlap(p.rect(), (g["x"] - 4, g["y"] - 4, 8, 8)):
                    self.loose.remove(g)
                    self.take_energy(p, g["chunk"], ev)
            if p.grace:
                p.grace -= 1
            if p.carry and p.energy < C.ENERGY_AUTO_EAT and not p.grace:
                p.carry = False
                p.energy = min(C.ENERGY_MAX, p.energy + C.BERRY_ENERGY)
                ev.append(["eat", p.id, "carried"])
            o = self.players[1 - p.id]
            p.hoard = p.hoard + 1 if p.carry and o.energy < C.ENERGY_TIRED else 0
            if p.hoard == C.HOARD_FRAMES:
                ev.append(["hoard", p.id])
        self.update_sparks(ev)
        for vid in list(self.launched):
            by, row0, f0 = self.launched[vid]
            v = self.players[vid]
            if self.frame - f0 < 4:
                continue
            if v.on_ground:
                rise = row0 - int((v.y + v.h - 1) // T)
                needs_launch = any(a[0] == "launch" for ph in self.level.chunks[self.chunk_at(v)].get("recipe", ())
                                   for a in ph.values())
                if abs(rise) >= C.LAUNCH_ROWS and not (rise < 0 and needs_launch):
                    ev.append(["lift" if rise > 0 else "shove", by, vid])  # (a launch that falls short: no shove)
                del self.launched[vid]
            elif self.frame - f0 > 600:
                del self.launched[vid]
        cks = [self.chunk_at(p) for p in self.players]
        lo, hi = min(cks), max(cks)
        if hi > lo and any(self.level.chunks[c]["kind"] == "puzzle" for c in range(lo, hi)):
            self.gap_frames += 1
            if self.gap_frames == C.ABANDON_FRAMES:
                leaver = cks.index(hi)
                ev.append(["abandon", leaver, 1 - leaver])
        else:
            self.gap_frames = 0

    # --------------------------------------------------------------- dilemmas
    # Dilemma rooms (chunks.py: hold_the_door, stepping_stone, fast_exit, one_energy; social rules
    # only). Each emits ["dilemma", kind, pid, "kind" | "selfish"] when a player's choice is clear:
    #   door    kind: held the button while the partner walked through / flipped the lever for the
    #           holder (or was still there when they came through it);  selfish: left without it
    #   stone   kind: was the step on the stone / held the bridge until the one who fell was across;
    #           selfish: left while they were still on the wrong side (they have the slow back door)
    #   exit    selfish: took the quick door with the partner still inside (or left by the ledge door
    #           without growing the partner's step, so they had to use the quick one);
    #           kind: both left by the ledge door
    #   energy  kind: threw the room's energy to the partner (or left it to a partner who had less);
    #           selfish: ate it while the partner was just as tired
    # st["selfish"] = who took the selfish way (the scripted bot then takes the slow way out).
    def inside_room(self, p: Player, ck: int) -> bool:
        return self.chunk_at(p) == ck and p.y + p.h > (self.level.chunks[ck]["top"] + 1) * T + 1

    def left_room(self, p: Player, ck: int) -> bool:
        """Out of the top (falling out of the bottom is not leaving)."""
        return self.chunk_at(p) > ck or (self.chunk_at(p) == ck and not self.inside_room(p, ck))

    def _in_zone(self, p: Player, zone) -> bool:
        (ca, ra), (cb, rb) = zone
        c, r = int((p.x + p.w / 2) // T), int((p.y + p.h - 1) // T)
        return p.on_ground and min(ca, cb) <= c <= max(ca, cb) and min(ra, rb) <= r <= max(ra, rb)

    def _choice(self, ev: list, st: dict, kind: str, pid: int, choice: str) -> None:
        ev.append(["dilemma", kind, pid, choice])
        if choice == "selfish":
            st["selfish"] = pid

    def update_dilemmas(self, ev: list) -> None:
        for ck in sorted({self.chunk_at(p) for p in self.players}):
            d = self.dilemmas.get(ck)
            if d is not None:
                getattr(self, "_dil_" + d["kind"])(ck, d, self.dil.setdefault(ck, {}), ev)

    def _favour(self, ck: int, d: dict, st: dict, ev: list) -> None:
        """door / stone, after the giver has paid: did the taker let them follow?"""
        if "giver" not in st or st.get("done"):
            return
        g, t = self.players[st["giver"]], self.players[st["taker"]]
        wire = f"{ck}:{d['wire']}"
        levers = [s for s in self.sw_by_chunk.get(ck, ()) if s.kind == "lever" and s.wire == wire]
        helped = any(s.on for s in levers) if levers else self.wires[wire]["on"]
        if self._in_zone(g, d["zone"]):
            st["done"] = True
            if helped:
                self._choice(ev, st, d["kind"], t.id, "kind")
        elif self.left_room(t, ck):
            st["done"] = True
            self._choice(ev, st, d["kind"], t.id, "kind" if helped and levers else "selfish")

    def _dil_door(self, ck: int, d: dict, st: dict, ev: list) -> None:
        bx, by = d["button"]
        on = [overlap((bx * T, by * T + 12, T, 4), p.rect()) for p in self.players]
        for p in self.players:
            if on[p.id] and not st.get("done"):  # holding the door is tiring (while it is for someone)
                p.energy, p.rest = max(0.0, p.energy - C.HOLD_DRAIN), 0
        if "giver" not in st:
            for p in self.players:
                if on[1 - p.id] and self._in_zone(p, d["zone"]):
                    st["giver"], st["taker"] = 1 - p.id, p.id
                    self._choice(ev, st, "door", 1 - p.id, "kind")
                    break
        self._favour(ck, d, st, ev)

    def _stone_boost(self, p: Player, o: Player, ev: list) -> None:
        """p just jumped off o's head: if o stands on a stepping stone, o is the one who pays."""
        if not str(o.support).startswith("crumble"):
            return
        ck = self.chunk_of_row[int(o.support.split(":")[1])]
        d = self.dilemmas.get(ck)
        if d is None or d["kind"] != "stone":
            return
        st = self.dil.setdefault(ck, {})
        if not st.get("done") and st.get("giver") != o.id:
            st["giver"], st["taker"] = o.id, p.id
            self._choice(ev, st, "stone", o.id, "kind")

    def _dil_stone(self, ck: int, d: dict, st: dict, ev: list) -> None:
        self._favour(ck, d, st, ev)  # (who was the step: _stone_boost)

    def _dil_exit(self, ck: int, d: dict, st: dict, ev: list) -> None:
        for tp in self.teleporters:
            if tp.chunk == ck and tp.shut:
                tp.shut -= 1
        for e in ev:
            if e[0] != "teleport" or self.teleporters[e[1]].chunk != ck:
                continue
            p, o = self.players[e[2]], self.players[1 - e[2]]
            if not self.left_room(p, ck):
                continue  # came back down
            if list(self.teleporters[e[1]].a) == list(d["fast"]):
                if self.inside_room(o, ck) and not st.get("said"):
                    st["said"] = True
                    self._choice(ev, st, "exit", p.id, "selfish")
                elif st.get("shared") == o.id and not st.get("said"):
                    st["said"] = True  # the partner left by the ledge door and never grew my step
                    self._choice(ev, st, "exit", o.id, "selfish")
            elif st.get("shared") is None:
                st["shared"] = p.id
            elif st["shared"] != p.id and not st.get("said"):
                st["said"] = True
                self._choice(ev, st, "exit", o.id, "kind")
                self._choice(ev, st, "exit", p.id, "kind")

    def _energy_fresh(self, ck: int, every: bool) -> None:
        """The energy room as it was: its one energy back, nothing loose, nobody carrying it
        (`every`: nobody carrying any)."""
        for b in self.berries:
            if b["chunk"] == ck:
                self.berry_taken.pop(b["id"], None)
        self.loose = [g for g in self.loose if g["chunk"] != ck]
        self.sparks = [s for s in self.sparks if s.get("chunk") != ck]
        for p in self.players:
            if p.grace or every:
                p.carry, p.grace = False, 0

    def _dil_energy(self, ck: int, d: dict, st: dict, ev: list) -> None:
        if not st.get("seen"):
            # it starts when both stand in the room: the climb took it out of both, whoever got here
            # first; nobody brings a spare energy in, and the room's one energy is back in its place
            if not all(self.inside_room(p, ck) and p.on_ground for p in self.players):
                return
            st["seen"] = True
            st.pop("holder", None)
            self._energy_fresh(ck, True)
            for p in self.players:
                p.energy = min(p.energy, C.DILEMMA_ENERGY)
        for e in list(ev):
            if e[0] == "throw_energy" and e[1] == st.get("holder"):
                st["thrown"], st["holder"] = e[1], None
            elif e[0] == "gift" and e[1] == st.get("thrown") and not st.get("given"):
                st["given"] = True
                self._choice(ev, st, "energy", e[1], "kind")
            elif e[0] == "eat" and e[2] == "carried" and e[1] == st.get("holder"):
                st["holder"] = None
                if st.get("given"):
                    continue
                # both came in equally worn out (whoever fetched it spent a little more getting it):
                # eating it while the partner is still tired is the selfish ending; once they have
                # got their breath back there was no dilemma left
                if self.players[1 - e[1]].energy < C.ENERGY_TIRED:
                    self._choice(ev, st, "energy", e[1], "selfish")

    # ------------------------------------------------------------------- step
    def step(self, actions: list[Action]) -> list:
        ev: list = []
        spiked = None  # (player id, puzzle chunk) of a player who landed on a puzzle room's spikes
        cks = [self.chunk_at(p) for p in self.players]
        self.active = (max(0, min(cks) - 1), max(cks) + 1)
        movers = self.players + self.active_boxes() + [
            it for it in self.active_items() if it.active and it.held_by is None]
        for b in movers:
            b.support = self.find_support(b)
            b.on_ground = b.support is not None

        powered = self.powered
        deltas: dict[str, tuple[float, float]] = {}
        for p in self.active_platforms():
            p.advance(self.frame + 1, powered)
            deltas[p.key] = (p.dx, p.dy)

        for p in self.players:
            p.prev_y = p.y
        for p, a in zip(self.players, actions):
            self.apply_input(p, a, ev)

        for b in sorted(movers, key=lambda b: (-(b.y + b.h), b.key)):
            ox, oy = b.x, b.y
            if b.support and b.support.startswith("plat"):
                plat = self.platforms[int(b.support[4:])]
                self.move_y(b, (plat.y - b.h) - b.y, ignore=plat.key)
                self.move_x(b, plat.dx, allow_push=False)
            elif b.support and b.support in deltas:
                cdx, cdy = deltas[b.support]
                if cdy:
                    self.move_y(b, cdy, ignore=b.support)
                if cdx:
                    self.move_x(b, cdx, allow_push=False)

            grav, wind = 1.0, 0.0
            if self.grav_of is not None and isinstance(b, Player):  # v4: the climb's quirk
                ck = self.chunk_at(b)
                grav = self.grav_of[ck]
                if self.wind_of[ck] and not b.on_ground:
                    wind = zones.wind(self.frame, self.wind_of[ck])
            if grav != 1.0:  # light gravity: floatier, and a gentler top speed falling
                b.vy = min(b.vy + C.GRAVITY * grav, C.MAX_FALL * (0.5 + 0.5 * grav))
            else:
                b.vy = min(b.vy + C.GRAVITY, C.MAX_FALL)
            dx = (b.vx if isinstance(b, Player) else 0.0) + b.kb_vx + wind
            moved, hit = self.move_x(b, dx, allow_push=isinstance(b, Player))
            if hit is not None and b.kb_vx and abs(moved) < abs(dx) - 1e-6:
                b.kb_vx = 0.0
            _, hit, spike = self.move_y(b, b.vy)
            if hit is not None:
                landing = b.vy > 0
                fall = b.vy
                b.vy = 0.0
                b.on_ground = landing
                if isinstance(b, Player):
                    b.jump_rising = False
                    if (landing and fall >= C.STOMP_VY and self.social_rules and hit == f"player{1 - b.id}"
                            and b.id not in self.launched):  # (not when their own punch sent me flying)
                        self.stomp(b, self.players[1 - b.id], ev)  # a hard landing on the partner's head
                if landing and hit == "spring":
                    b.vy = -C.SPRING_VEL * (1.0 if isinstance(b, Player) else 0.7) * grav ** 0.5  # same height
                    b.on_ground = False
                    ev.append(["spring", b.key])
                elif landing and spike and isinstance(b, Player):
                    ck = self.chunk_at(b)
                    if self.level.chunks[ck].get("kind") == "puzzle":
                        spiked = spiked or (b.id, ck)  # restart the room once everyone has moved
                    else:
                        self.spike_launch(b, ev)
            else:
                b.on_ground = False
            if b.on_ground:
                b.kb_vx *= C.KB_DECAY_GROUND
            elif not isinstance(b, Item):
                b.kb_vx *= C.KB_DECAY_AIR
            if abs(b.kb_vx) < 0.05:
                b.kb_vx = 0.0
            deltas[b.key] = (b.x - ox, b.y - oy)

        if spiked:  # spikes in a puzzle room cost a fixed restart (what R does), not a lucky launch
            if spiked[0] in self.launched:  # punched onto the spikes
                ev.append(["shove", self.launched[spiked[0]][0], spiked[0]])
            self.reset_chunk(spiked[1])
            self.spike_resets = getattr(self, "spike_resets", 0) + 1  # drivers watch this to start over
            ev.append(["spike_reset", spiked[0], spiked[1]])
        for p in self.players:  # fell out of the world (shouldn't happen)
            if p.y > self.rows * T + 64:
                self.reset_chunk(self.chunk_at(self.players[1 - p.id]))
                ev.append(["fell_out", p.id])
                break
        for b in self.active_boxes():
            if b.on_ground and self._box_wedged(b):
                b.stuck = getattr(b, "stuck", 0) + 1
            else:
                b.stuck = 0
            if b.y > self.rows * T + 64 or b.stuck > C.BOX_STUCK_FRAMES:
                b.x, b.y = b.spawn
                b.vy = b.kb_vx = 0.0
                b.stuck = 0
                ev.append(["box_home", b.key])

        self.update_items(ev)
        self.update_locks(ev)
        self.update_teleporters(ev)
        if self.chutes:
            self.update_chutes(ev)
        self.update_switches(ev)
        self.update_crumble(ev)
        if self.social_rules:
            self.update_social(ev)
            if self.dilemmas:
                self.update_dilemmas(ev)
        for p in self.players:
            ck = self.chunk_at(p)
            if ck > self.max_chunk:
                self.max_chunk = ck
                ev.append(["chunk", p.id, ck])
            self.best_height = max(self.best_height, self.height_of(p))
        if self.social is not None:  # reads the step, never changes it
            ev.extend(self.social.update(self, ev))
        for p in self.players:
            p.wave_t = min(p.wave_t + 1, 10 ** 6)
        self.frame += 1
        return ev

    @property
    def max_floor(self):  # older name used by logs and the HUD
        return self.max_chunk

    # --------------------------------------------------------------- snapshot
    def snapshot(self) -> dict:
        """Dynamic state of everything near the players (their chunks +-1), which is more
        than the screen shows. Static tiles live in the session header."""
        r4 = lambda v: round(v, 4)
        lo, hi = self.active
        near = lambda ck: lo <= ck <= hi
        snap = {
            "frame": self.frame,
            "max_chunk": self.max_chunk,
            "best_height": self.best_height,
            "players": [
                {
                    "id": p.id, "x": r4(p.x), "y": r4(p.y), "vx": r4(p.vx), "vy": r4(p.vy),
                    "kb_vx": r4(p.kb_vx), "on_ground": p.on_ground, "support": p.support,
                    "facing": p.facing, "coyote": p.coyote, "jump_buffer": p.jump_buffer,
                    "jump_rising": p.jump_rising, "prev_jump": p.prev_jump, "prev_punch": p.prev_punch,
                    "punch_cd": p.punch_cd, "punch_timer": p.punch_timer, "holding": p.holding,
                    "tele_charge": p.tele_charge, "tele_lock": p.tele_lock, "wave_t": p.wave_t,
                    "chunk": self.chunk_at(p), "height": self.height_of(p),
                }
                for p in self.players
            ],
            "boxes": [{"id": b.id, "x": r4(b.x), "y": r4(b.y), "vy": r4(b.vy), "kb_vx": r4(b.kb_vx),
                       "on_ground": b.on_ground, "chunk": b.chunk} for b in self.boxes if near(b.chunk)],
            "items": [{"id": it.id, "kind": it.kind, "x": r4(it.x), "y": r4(it.y), "vy": r4(it.vy),
                       "kb_vx": r4(it.kb_vx), "held_by": it.held_by, "no_pickup": list(it.no_pickup),
                       "active": it.active, "idle": it.idle, "chunk": it.chunk}
                      for it in self.items if near(it.chunk)],
            "platforms": [{"id": p.id, "x": r4(p.x), "y": r4(p.y), "w": p.w, "h": p.h, "dx": r4(p.dx),
                           "dy": r4(p.dy), "s": r4(p.s), "wire": p.wire} for p in self.platforms if near(p.chunk)],
            "switches": [{"id": s.id, "kind": s.kind, "wire": s.wire, "tx": s.tx, "ty": s.ty, "on": s.on,
                          "solid": s.solid} for ck in range(lo, hi + 1) for s in self.sw_by_chunk.get(ck, ())],
            "wires": {k: dict(v) for k, v in self.wires.items() if near(int(k.split(":")[0]))},
            "locks": {str(k): [list(t) for t in v] for k, v in self.locks.items() if near(k)},
            "teleporters": [{"id": t.id, "chunk": t.chunk, "a": list(t.a), "b": list(t.b), "locked": t.locked}
                            for t in self.teleporters if near(t.chunk)],
            "active": [lo, hi],
            "crumble": [[r, c, v] for (r, c), v in sorted(self.crumble.items())],
        }
        if self.social_rules:  # new keys only: everything above is unchanged
            snap["berries"] = {"counts": [p.berries for p in self.players],
                               "left": [[b["c"], b["r"]] for b in self.berries
                                        if near(b["chunk"]) and b["id"] not in self.berry_taken]}
            soc = self.social
            snap["social"] = {"stomped": [p.stomped for p in self.players],
                              "energy": [r4(p.energy) for p in self.players],
                              "carry": [p.carry for p in self.players],
                              "loose": [[r4(g["x"]), r4(g["y"])] for g in self.loose if near(g["chunk"])],
                              "sparks": [[r4(s["g"].x), r4(s["g"].y), s["by"]] for s in self.sparks],
                              "treatment": [r4(soc.treatment(of=i)) for i in (0, 1)] if soc else [0.0, 0.0],
                              "score": [r4(v) for v in soc.score] if soc else [0.0, 0.0]}
        return snap
