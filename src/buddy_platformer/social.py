"""Kindness tracker: how each character has treated the other.

It only reads the world and the events of each step (it never changes physics). For every ordered
pair (by -> of) it keeps a running score built from weighted social acts, with a slow decay, and
squashes it to a treatment in [-1, 1]:

    world.social.treatment(of=0, by=1)   how blue has been treated by orange

Acts (the weight is added to the doer's score towards the other):
  selfish  steal      punched the key out of the partner's hands
           stomp      squashed the partner (a hard landing on their head, or a boost-jump off it
                      in a room whose solution has no boost; a boost the room asks for is neutral)
           shove      punched the partner off a ledge (they landed >= 2 rows lower)
           abandon    stayed a puzzle room ahead of the partner for 10 s
           berry_hog  took an energy while the partner (close by) was below half and below you
           hoard      kept a spare energy for 5 s while the partner was tired
  kind     lift       punched the partner up to a ledge (they landed >= 2 rows higher)
           fetch      took a trapdoor back down to the room the partner is in
           pass       threw the key and the partner caught it
           gift       threw a spare energy and the partner caught it
           wait       stayed put (within 3 tiles) while the partner climbed up level with them
  dilemma rooms (world.update_dilemmas): door / stone / exit / energy, each _kind or _selfish
"""
from __future__ import annotations

import math

from . import config as C

T = C.TILE
WEIGHTS = {
    "steal": -2.0, "stomp": -1.0, "shove": -1.5, "abandon": -2.0, "berry_hog": -0.5,
    "lift": 1.5, "fetch": 2.0, "pass": 1.0, "wait": 0.75, "gift": 1.5, "hoard": -1.0,
    "boost": 0.0,  # a boost-jump the room's solution needs: counted, not scored
}
DILEMMAS = ("door", "stone", "exit", "energy")
WEIGHTS.update({f"{d}_kind": 1.5 for d in DILEMMAS})
WEIGHTS.update({f"{d}_selfish": -1.5 for d in DILEMMAS})
SELFISH = tuple(k for k, v in WEIGHTS.items() if v < 0)
KIND = tuple(k for k, v in WEIGHTS.items() if v > 0)
HALF_LIFE = 90 * 60        # frames: a score halves every 90 s
DECAY = 0.5 ** (1 / HALF_LIFE)
SCALE = 2.5                # treatment = tanh(score / SCALE): one steal ~ -0.66, one pass ~ +0.38
HOG_RANGE = 4 * T          # a berry taken with the partner this close is hogged
PASS_FRAMES = 240          # a throw counts as a pass if the partner has the key within 4 s
WAIT_RANGE = 3 * T         # the waiter stays within 3 tiles of where they stopped
WAIT_DROP = 2 * T          # the partner starts at least 2 tiles lower
WAIT_MIN = 90              # and the wait lasts at least 1.5 s


def feet(p) -> float:
    return p.y + p.h


class Kindness:
    """score[a] / counts[a] = how player a has treated the other player (1 - a)."""

    def __init__(self):
        self.score = [0.0, 0.0]
        self.counts: list[dict] = [{}, {}]
        self.throws: dict[str, list] = {}   # key -> [thrower, frame]
        self.waits: list = [None, None]     # per waiter: [x, y, frames]
        self.frame = 0
        self._boost_rooms = None

    # ------------------------------------------------------------------ reading
    def treatment(self, of: int, by: int | None = None) -> float:
        """How `of` has been treated by `by` (the other player): -1 awful .. +1 lovely."""
        by = 1 - of if by is None else by
        return math.tanh(self.score[by] / SCALE) if by != of else 0.0

    def count(self, by: int, kind: str) -> int:
        return self.counts[by].get(kind, 0)

    def summary(self) -> dict:
        return {"treatment": [round(self.treatment(of=i), 3) for i in (0, 1)],
                "score": [round(s, 3) for s in self.score], "counts": [dict(c) for c in self.counts]}

    def to_dict(self) -> dict:
        return {"score": list(self.score), "counts": [dict(c) for c in self.counts],
                "throws": {k: list(v) for k, v in self.throws.items()},
                "waits": [list(x) if x else None for x in self.waits], "frame": self.frame}

    @classmethod
    def from_dict(cls, d: dict) -> "Kindness":
        k = cls()
        k.score = [float(v) for v in d["score"]]
        k.counts = [dict(c) for c in d["counts"]]
        k.throws = {key: list(v) for key, v in d.get("throws", {}).items()}
        k.waits = [list(x) if x else None for x in d.get("waits", [None, None])]
        k.frame = d.get("frame", 0)
        return k

    # ----------------------------------------------------------------- updating
    def add(self, kind: str, by: int, out: list) -> None:
        w = WEIGHTS[kind]
        self.score[by] += w
        self.counts[by][kind] = self.counts[by].get(kind, 0) + 1
        out.append(["social", kind, by, 1 - by, w])

    def _needs_boost(self, world, ck: int) -> bool:
        if self._boost_rooms is None:
            self._boost_rooms = {i for i, ch in enumerate(world.level.chunks)
                                 if any(a[0] == "boost" for ph in ch.get("recipe", ()) for a in ph.values())}
        return ck in self._boost_rooms

    def update(self, world, events: list) -> list:
        """Call once per step with that step's events. Returns the scored acts as events:
        ["social", kind, by, of, weight]."""
        out: list = []
        self.frame = world.frame
        self.score = [s * DECAY for s in self.score]
        boosted = {e[1] for e in events if e[0] == "boost"}
        for e in events:
            k = e[0]
            if k in ("steal", "shove", "lift", "abandon", "fetch", "gift", "hoard"):
                self.add(k, e[1], out)
            elif k == "stomp":
                needed = e[1] in boosted and self._needs_boost(world, world.chunk_at(world.players[e[2]]))
                self.add("boost" if needed else "stomp", e[1], out)
            elif k == "dilemma":
                self.add(f"{e[1]}_{e[3]}", e[2], out)
            elif k == "berry":
                if getattr(world, "dilemmas", {}).get(e[2], {}).get("kind") == "energy":
                    continue  # the one energy of a dilemma room is scored by what you do with it
                if len(e) >= 6:  # energy rules: hogging = taking it while the partner needed it more
                    if e[5] and e[4] < C.HOG_NEED and e[3] > e[4]:
                        self.add("berry_hog", e[1], out)
                else:
                    a, b = world.players[e[1]], world.players[1 - e[1]]
                    if math.hypot(a.x - b.x, a.y - b.y) <= HOG_RANGE:
                        self.add("berry_hog", e[1], out)
            elif k == "throw":
                self.throws[e[2]] = [e[1], world.frame]
            elif k == "pickup":
                th = self.throws.pop(e[2], None)
                if th and th[0] != e[1] and world.frame - th[1] <= PASS_FRAMES:
                    self.add("pass", th[0], out)
            elif k == "item_home":
                self.throws.pop(e[1], None)
        for a in (0, 1):
            pa, pb = world.players[a], world.players[1 - a]
            st = self.waits[a]
            below = feet(pb) - feet(pa)
            if st is None:
                if pa.on_ground and below >= WAIT_DROP:
                    self.waits[a] = [pa.x, pa.y, 0]
                continue
            if abs(pa.x - st[0]) > WAIT_RANGE or abs(pa.y - st[1]) > WAIT_RANGE:
                self.waits[a] = None  # walked off: that was not waiting
                continue
            st[2] += 1
            if pb.on_ground and below <= T / 2:
                if st[2] >= WAIT_MIN:
                    self.add("wait", a, out)
                self.waits[a] = None
        return out
