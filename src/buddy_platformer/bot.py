"""Scripted bot. Plays one or both characters through the tower using each chunk's
metadata: climbing paths for procedural chunks, solution recipes for puzzle chunks.

It is used three ways:
  1. autoplay: proves every generated chunk can actually be solved (tests, GIFs);
  2. the "scripted bot" baseline buddy (it controls only the buddy's character);
  3. a demo partner while there is no trained model yet.

Jumps are planned by simulation: candidate input sequences are tried in a cloned
world and the first one that lands on the target surface is executed.
"""
from __future__ import annotations

import time

from dataclasses import dataclass, field

from . import config as C
from .world import NOOP, Action, Player, World

T = C.TILE


def feet_row(p) -> int:
    """The row a body is standing IN (its feet are on the top edge of row+1)."""
    return int((p.y + p.h - 1) // T)


def center_x(p) -> float:
    return p.x + p.w / 2


def standable(w: World, pid: int, r: int, c: int) -> bool:
    if not (0 <= r < w.rows and 0 <= c < w.cols):
        return False
    ch = w.grid[r][c]
    if ch and ch in "#-SH^" or (ch == "c" and w.crumble.get((r, c), 0) >= 0):
        return True
    if (ch == "B" and pid == 0) or (ch == "O" and pid == 1):
        return True
    for s in w.switches:
        if s.tx == c and s.ty == r and ((s.kind == "bridge" and s.on) or (s.kind == "gate" and s.solid)):
            return True
    return any((c, r) in tiles for tiles in w.locks.values())


def surface_span(w: World, pid: int, row: int, col: int):
    """Pixel x-range of the surface a player standing at (col,row) stands on."""
    r = row + 1
    if not standable(w, pid, r, col):
        return col * T, (col + 1) * T
    c0 = c1 = col
    while standable(w, pid, r, c0 - 1) and not standable(w, pid, r - 1, c0 - 1):
        c0 -= 1
    while standable(w, pid, r, c1 + 1) and not standable(w, pid, r - 1, c1 + 1):
        c1 += 1
    return c0 * T, (c1 + 1) * T


@dataclass
class Target:
    col: float = 0.0
    row: int = 0
    plat: int | None = None   # a moving platform id
    head_of: int | None = None  # land on this player's head

    @staticmethod
    def of(spot) -> "Target":
        if spot[0] == "plat":
            return Target(row=spot[2], plat=spot[1])
        return Target(col=spot[0], row=spot[1])


def at_target(w: World, p: Player, t: Target, exact: bool = False, tol: float = 3) -> bool:
    if not p.on_ground:
        return False
    # (support is only refreshed at the start of a step, so check the geometry directly)
    if t.head_of is not None:
        o = w.players[t.head_of]
        return abs(p.y + p.h - o.y) < 0.6 and p.x < o.x + o.w and o.x < p.x + p.w
    if t.plat is not None:
        pl = w.platforms[t.plat]
        return abs(p.y + p.h - pl.y) < 0.6 and p.x < pl.x + pl.w and pl.x < p.x + p.w
    if feet_row(p) != t.row:
        return False
    tx = target_x(w, t, p.id)
    if exact and not standable(w, p.id, t.row + 1, int(t.col)):
        # the spot opened up (an unlocked lock, an open gate): anywhere close on this row will do
        return abs(center_x(p) - tx) <= 3 * T
    if exact:
        return abs(center_x(p) - tx) <= tol
    x0, x1 = surface_span(w, p.id, t.row, int(t.col))
    return x0 - 2 <= center_x(p) <= x1 + 2


def target_x(w: World, t: Target, me: int | None = None) -> float:
    if t.head_of is not None:
        o = w.players[t.head_of]
        return center_x(o)
    if t.plat is not None:
        pl = w.platforms[t.plat]
        return pl.x + pl.w / 2
    x = t.col * T + T / 2
    if me is not None:  # partner standing on the spot: aim for the free side of that surface
        o = w.players[1 - me]
        if o.on_ground and feet_row(o) == t.row and abs(center_x(o) - x) < 14:
            x0, x1 = surface_span(w, me, t.row, int(t.col))
            ox = center_x(o)
            left, right = ox - 14, ox + 14
            if left - x0 >= 8 or x1 - right >= 8:
                x = (x0 + left) / 2 if left - x0 > x1 - right else (right + x1) / 2
    return x


class PlanPending(Exception):
    """An anytime planner ran out of this frame's time: it carries on from there next frame."""


class Planner:
    """Finds an input sequence that takes player `pid` onto a target surface.

    Anytime mode (live play): set `deadline` (a time.perf_counter() value) before each frame's work. A
    search that runs past it stops with PlanPending and resumes from the same candidate next frame, so
    planning never stalls the game. With deadline None (bots, benchmarks) nothing changes."""

    def __init__(self, max_frames: int = 170, allow_push: bool = False):
        self.max_frames = max_frames
        self.allow_push = allow_push  # the learned buddy may shove boxes on purpose
        self.deadline = None
        self._resume: dict = {}
        self._failed: dict = {}  # anytime mode: searches that already failed (key -> frame)

    def _check(self, key, i):
        if self.deadline is not None and time.perf_counter() > self.deadline:
            self._resume[key] = (i, None)
            raise PlanPending()

    def _run(self, key, i, gen):
        """Run one candidate's simulation; in anytime mode, pause it (kept for next frame) at the deadline."""
        if self.deadline is None:
            try:
                while True:
                    next(gen)
            except StopIteration as e:
                return e.value
        n = 0
        try:
            while True:
                next(gen)
                n += 1
                if n % 8 == 0 and time.perf_counter() > self.deadline:
                    self._resume[key] = (i, gen)
                    raise PlanPending()
        except StopIteration as e:
            return e.value

    def candidates(self, w: World, p: Player, t: Target):
        tx = target_x(w, t, p.id)
        toward = 1 if tx > center_x(p) else -1
        dynamic = t.plat is not None or any(
            abs(pl.y - p.y) < 6 * T and abs(pl.x - p.x) < 10 * T for pl in w.platforms)
        if dynamic:  # timing matters more than run-up: fewer shapes, more start times
            for wait in (0, 12, 24, 36, 50, 65, 80, 100, 120):
                yield ("walk", wait, toward, 0, 0)
                for pre in (0, 8, 16, 26):
                    for d in (toward, -toward):
                        if pre == 0 and d == -toward:
                            continue
                        yield ("jump", wait, d, pre, 24)
            return
        yield ("walk", 0, toward, 0, 0)
        for pre in range(0, 44, 4):
            for d in (toward, -toward):
                if pre == 0 and d == -toward:
                    continue
                for hold in (24, 9):
                    yield ("jump", 0, d, pre, hold)
        # straight up first (through a hole in a ceiling), then steer
        for pre in range(0, 20, 4):
            for d in (toward, -toward):
                for vert in (14, 22):
                    yield ("jump", 0, d, pre, 24, vert)

    def simulate(self, w: World, pid: int, t: Target, cand, partner_action=NOOP, climb=False):
        g = self._sim(w, pid, t, cand, partner_action, climb)
        try:
            while True:
                next(g)
        except StopIteration as e:
            return e.value

    def _sim(self, w: World, pid: int, t: Target, cand, partner_action=NOOP, climb=False):
        """The simulation as a generator: it yields after every simulated frame, so an anytime search can
        pause in the middle of one and carry on next frame; its return value is the plan or None."""
        kind, wait, d, pre, hold = cand[:5]
        vert = cand[5] if len(cand) > 5 else 0
        sim = w.clone()
        p = sim.players[pid]
        box_start = [(b.x, b.y) for b in sim.boxes]
        seq: list[Action] = []
        airborne = False
        started_on = p.support
        floor_row = max(feet_row(p), t.row) + 2
        for f in range(self.max_frames):
            tx = target_x(sim, t, pid)
            if f < wait:
                a = Action()
            elif kind == "walk":
                dx = tx - center_x(p)
                a = Action(left=dx < -1, right=dx > 1)
            else:
                k = f - wait
                if k < pre:
                    a = Action(left=d < 0, right=d > 0)
                else:
                    j = k - pre
                    dx = tx - center_x(p)
                    steer = 0 if abs(dx) < 3 or j < vert else (1 if dx > 0 else -1)
                    a = Action(left=steer < 0, right=steer > 0, jump=j < hold)
            acts = [partner_action, partner_action]
            acts[pid] = a
            sim.step(acts)
            seq.append(a)
            yield None
            if not self.allow_push and any(abs(b.x - x0) > 1.5 for b, (x0, _) in zip(sim.boxes, box_start)):
                return None  # don't shove boxes around by accident
            if not p.on_ground:
                airborne = True
            if at_target(sim, p, t):
                if kind == "walk" or airborne or p.support != started_on:
                    return seq
            if kind == "jump" and airborne and p.on_ground and f > wait + pre + 4:
                if climb and feet_row(p) < t.row and p.support not in (None, f"player{1 - pid}"):
                    return seq  # overshot upward: fine when climbing
                return None  # landed somewhere else
            if p.vy > 0 and feet_row(p) > floor_row:
                return None  # falling well below both start and target
        return None

    def plan_air(self, w: World, pid: int, t: Target, partner_action=NOOP, climb=False):
        """Already in the air (bounced, launched, fell): steer, or drift first and then steer."""
        p = w.players[pid]
        toward = 1 if target_x(w, t, pid) > center_x(p) else -1
        cands = [("walk", 0, toward, 0, 0)] + [("jump", 0, d, pre, 0) for pre in (6, 14, 24, 36)
                                               for d in (toward, -toward)]
        key = ("air", pid, t.col, t.row, t.plat, t.head_of)
        start, gen = self._resume.pop(key, (0, None))
        for i, cand in enumerate(cands):
            if i < start:
                continue
            if gen is None:
                self._check(key, i)
                gen = self._sim(w, pid, t, cand, partner_action, climb)
            seq = self._run(key, i, gen)
            gen = None
            if seq is not None:
                return seq
        return None

    def plan(self, w: World, pid: int, t: Target, partner_action=NOOP, climb=False):
        key = ("plan", pid, t.col, t.row, t.plat, t.head_of)
        if self.deadline is not None and w.frame - self._failed.get(key, -10 ** 9) < 30:
            return None  # searched in full a moment ago: don't spend frames on it again yet
        start, gen = self._resume.pop(key, (0, None))
        for i, cand in enumerate(self.candidates(w, w.players[pid], t)):
            if i < start:
                continue
            if gen is None:
                self._check(key, i)
                gen = self._sim(w, pid, t, cand, partner_action, climb)
            seq = self._run(key, i, gen)
            gen = None
            if seq is not None:
                return seq
        if self.deadline is not None:
            self._failed[key] = w.frame
        return None


# live play only (play.py sets it): a human's "go" counts anywhere on the target's ledge. Off in the
# benchmarks, whose numbers were measured with the exact spot.
HUMAN_SURFACE_GO = False


@dataclass
class Nav:
    """Goes through a list of targets; re-plans after every landing."""
    targets: list
    exact_last: bool = True
    climb: bool = False  # climbing: any landing higher than a target counts as reaching it
    seq: list = field(default_factory=list)
    failures: int = 0
    idx: int = 0
    air_plan_frame: int = -100
    tol: float = 3  # how close counts as "on the spot" (looser when judging a human)
    breath: bool = False  # climbing tired: resting until there is energy for a few good jumps

    def done(self, w: World, p: Player) -> bool:
        return self.idx >= len(self.targets)

    def detour(self, w: World, p: Player, t: Target, planner: Planner, partner_action=NOOP):
        """Target out of reach: hop to a nearby surface that is closer to it."""
        row, col = feet_row(p), int(center_x(p) // T)
        here = surface_span(w, p.id, row, col)
        tx = target_x(w, t, p.id) / T
        dist0 = abs(col - tx) + 2.5 * abs(row - t.row)
        spots = []
        for r in range(row - 3, row + 4):
            for c in range(max(1, col - 8), min(w.cols - 1, col + 9)):
                if standable(w, p.id, r + 1, c) and not standable(w, p.id, r, c) and not standable(w, p.id, r - 1, c):
                    if r == row and here[0] <= c * T < here[1]:
                        continue
                    d = abs(c - tx) + 2.5 * abs(r - t.row)
                    if d < dist0:
                        spots.append((d, c, r))
        spots.sort()
        seen = set()
        for d, c, r in spots:
            span = surface_span(w, p.id, r, c)
            if (r, span) in seen:
                continue
            seen.add((r, span))
            if len(seen) > 6:
                break
            seq = planner.plan(w, p.id, Target(col=c, row=r), partner_action)
            if seq is not None:
                return seq
        return None

    def step(self, w: World, p: Player, planner: Planner, partner_action=NOOP) -> Action:
        if self.climb and p.on_ground and not self.seq:
            # after a fall, aim again for the lowest waypoint above us
            row = feet_row(p)
            for i, t in enumerate(self.targets):
                if t.row < row or (t.row == row and at_target(w, p, t)):
                    if i < self.idx:
                        self.idx = i
                    break
        while self.idx < len(self.targets):
            t = self.targets[self.idx]
            last = self.idx == len(self.targets) - 1
            reached = at_target(w, p, t, exact=last and self.exact_last and t.plat is None and t.head_of is None,
                                tol=self.tol)
            if self.climb and p.on_ground and feet_row(p) < t.row:
                reached = True
            if reached:
                self.idx += 1
                self.seq = []
                continue
            break
        else:
            return Action()
        t = self.targets[self.idx]
        if self.seq:
            return self.seq.pop(0)
        if not p.on_ground:
            if w.frame - self.air_plan_frame >= 8:  # steer toward the target mid-air
                self.air_plan_frame = w.frame
                seq = planner.plan_air(w, p.id, t, partner_action, self.climb)
                if seq is not None:
                    self.seq = list(seq)
                    return self.seq.pop(0)
            return Action()
        if getattr(w, "social_rules", False) and (
                self.climb or not w.level.chunks[w.chunk_at(p)].get("dilemma")):  # dilemmas rest their own way
            # one hop at a time when tired lands you tired on the next ledge, which may crumble under
            # you while you rest: rest once, long enough for a few good jumps in a row
            # (and never on crumbling stone: it gives way under you)
            r, c = feet_row(p) + 1, int(center_x(p) // T)
            crumbly = 0 <= r < len(w.level.map) and w.level.map[r][c] == "c"
            if p.energy < C.ENERGY_TIRED + C.ENERGY_JUMP:
                self.breath = True
            if self.breath and not crumbly:
                if p.energy < C.ENERGY_TIRED + 5 * C.ENERGY_JUMP:
                    return Action()
                self.breath = False
        if at_target(w, p, t):  # right surface, walk to the exact spot (unless a box is in the way)
            dx = target_x(w, t, p.id) - center_x(p)
            d = (dx > 1) - (dx < -1)
            blocked = not planner.allow_push and any(
                abs((b.y + b.h) - (p.y + p.h)) < 3 and 0 < (center_x(b) - center_x(p)) * d < abs(dx) + 8
                for b in w.boxes)
            if not blocked:
                return Action(left=d < 0, right=d > 0)
            if p.on_ground and any(abs((b.y + b.h) - (p.y + p.h)) < 3
                                   and 0 < (center_x(b) - center_x(p)) * d < (b.w + p.w) / 2 + T
                                   for b in w.boxes):
                # a box right in the way on this floor: hop over it (as a person would), don't shove it
                self.seq = [Action(jump=True, left=d < 0, right=d > 0)] * 24 + [Action(left=d < 0, right=d > 0)] * 6
                return self.seq.pop(0)
        seq = planner.plan(w, p.id, t, partner_action, self.climb)
        if seq is None and t.head_of is None and self.failures % 3 == 0:
            seq = self.detour(w, p, t, planner, partner_action)
        if seq is None:
            self.failures += 1
            # skip ahead if a later target is directly reachable, else wiggle toward it
            if self.idx + 1 < len(self.targets) and self.failures % 3 == 0:
                seq = planner.plan(w, p.id, self.targets[self.idx + 1], partner_action)
                if seq is not None:
                    self.idx += 1
            if seq is None:  # no plan: shuffle toward the target for a bit, then try again
                dx = target_x(w, t, p.id) - center_x(p)
                d = (dx > 0) - (dx < 0)
                if getattr(w, "social_rules", False) and p.energy < C.ENERGY_TIRED + C.ENERGY_JUMP:
                    seq = [Action()] * 120  # too tired for that jump: stand still, it comes back
                elif self.failures % 3:
                    seq = [Action()] * 15  # probably the partner is in the way: wait
                else:  # shuffle a few pixels, staying on this surface
                    x0, x1 = surface_span(w, p.id, feet_row(p), int(center_x(p) // T))
                    if not (x0 + 8 < center_x(p) + 6 * d < x1 - 8):
                        d = -d
                    seq = [Action(left=d < 0, right=d > 0)] * 4
        self.seq = list(seq)
        return self.seq.pop(0)


# what the pal says, by the role the human has in the current step / the pal's own role
SAY_YOURS = {
    "grab": "Grab the key!",
    "throw": "Throw it to me! (punch when the dots reach me)",
    "catch": "Get up there and catch, I'll throw it to you!",
    "go": "Your turn: head up!",
    "enter": "Go through the door!",
    "lever": "Punch the lever!",
    "push": "Push the box onto the button!",
    "base": "Stand still, I'll jump off your head!",
    "boost": "Jump off my head!",
    "launch": "Punch me across the gap!",
    "fly": "Hold still, I'll punch you across!",
    "rest": "Stand still and get your breath back.",
    "gift": "Throw me the energy! (punch)",
    "hold": "",
}
SAY_MINE = {
    "go": "Wait for me, I'm coming!",
    "push": "I've got the box, hold that button!",
    "throw": "Get in place, I'll throw it to you!",
    "lever": "Hang on, I'll get the lever!",
    "enter": "Right behind you!",
}


class RoleAction:
    """One recipe action for one player."""

    PASSIVE = ("hold", "base")

    def __init__(self, spec, pid: int, partner: int, lenient: bool = False, partner_human: bool = False):
        """lenient: this character is played by a human; judge only the outcome."""
        self.lenient = lenient
        self.partner_human = partner_human
        self.kind = spec[0]
        self.args = spec[1:]
        self.pid, self.partner = pid, partner
        self.nav: Nav | None = None
        self.stage = 0
        self.timer = 0
        self.finished = False
        self.failed = False
        if self.kind in ("go",):
            self.nav = Nav([Target.of(s) for s in self.args[0]])
        elif self.kind in ("base", "lever", "enter"):
            self.nav = Nav([Target.of(self.args[0])])
        elif self.kind == "boost":
            self.nav = Nav([Target(head_of=partner)])
        elif self.kind == "push":
            self.nav = None
        if lenient and self.nav is not None:
            if self.kind == "go":
                self.nav.targets = self.nav.targets[-1:]  # people take their own route
                if HUMAN_SURFACE_GO:  # a person on the right ledge is there (not 10 px from one tile)
                    self.nav.exact_last = False
            self.nav.tol = 10
        self.levers0 = None

    def passive(self) -> bool:
        return self.kind in self.PASSIVE

    def step(self, w: World, planner: Planner, ctx: dict) -> Action:
        p = w.players[self.pid]
        o = w.players[self.partner]
        self.timer += 1
        k = self.kind
        if k == "hold":
            return Action()
        if k == "rest":  # stand still until there is enough energy for what comes next
            if p.energy >= self.args[0] or not w.social_rules:
                self.finished = True
            return Action()
        if k == "gift":  # throw the spare energy I carry to the partner (a punch with nothing in reach)
            if not p.carry:
                self.finished = True  # thrown (or eaten: too late)
                return Action()
            dx = center_x(o) - center_x(p)
            if abs(dx) < 2.5 * T and p.on_ground:  # too close: that would be a punch
                x0, x1 = surface_span(w, p.id, feet_row(p), int(center_x(p) // T))
                away = -1 if dx > 0 else 1
                if x0 + 8 < center_x(p) + 4 * away < x1 - 8:
                    return Action(left=away < 0, right=away > 0)
                return Action()
            want = 1 if dx > 0 else -1
            if p.facing != want:
                return Action(left=want < 0, right=want > 0)
            if p.punch_cd == 0 and not p.prev_punch and p.on_ground and o.on_ground:
                return Action(punch=True)
            return Action()
        if k == "base":
            if not self.nav.done(w, p):
                return self.nav.step(w, p, planner)
            return Action()
        if k == "go":
            a = self.nav.step(w, p, planner)
            if self.nav.done(w, p):
                self.finished = True
            return a
        if k == "enter":
            if not self.nav.done(w, p):
                return self.nav.step(w, p, planner)
            if p.tele_lock:
                self.finished = True
            elif (p.on_ground and p.tele_charge == 0
                  and not at_target(w, p, self.nav.targets[-1], exact=True, tol=6)):
                self.nav = Nav([Target.of(self.args[0])])  # wandered off the door (a detour): go back in
            return Action()
        if k == "lever":
            levers = {s.id: s.on for s in w.switches if s.kind == "lever" and s.wire.startswith(f"{ctx['chunk']}:")}
            if self.levers0 is None:
                self.levers0 = levers
                # solving the room a second time (after a restart, or fetching a partner who fell
                # back in): the lever is still flipped from the first time, so leave it alone
                spot, facing = self.args[0], self.args[1]
                if spot[0] != "plat" and any(s.kind == "lever" and s.on and s.ty == spot[1]
                                             and s.tx == spot[0] + facing for s in w.switches):
                    self.finished = True
                    return Action()
            if levers != self.levers0:  # judged by what happened, not by what we pressed
                self.finished = True
                return Action()
            if not self.nav.done(w, p):
                return self.nav.step(w, p, planner)
            facing = self.args[1]
            if p.facing != facing:
                return Action(left=facing < 0, right=facing > 0)
            if p.punch_cd == 0 and not p.prev_punch:
                return Action(punch=True)
            return Action()
        if k == "boost":
            if self.stage == 0:
                if self.nav.done(w, p) or p.support == f"player{self.partner}":
                    self.stage = 1
                    self.nav = Nav([Target.of(self.args[0])], exact_last=False)
                else:
                    return self.nav.step(w, p, planner)
            a = self.nav.step(w, p, planner)
            if self.nav.done(w, p):
                self.finished = True
            elif p.on_ground and p.support != f"player{self.partner}" and feet_row(p) > self.args[0][1] + 1:
                self.failed = True  # fell off: retry from the previous phase
            return a
        if k == "throw":
            if not p.holding:
                key_left = any(it.active and it.chunk == ctx["chunk"] for it in w.items)
                if self.stage >= 1 or o.holding or not key_left:
                    self.finished = True  # thrown (by me, or by a human I'm only watching)
                return Action()
            want = 1 if center_x(o) > center_x(p) else -1
            if p.facing != want:
                return Action(left=want < 0, right=want > 0)
            if p.punch_cd == 0 and p.on_ground and o.on_ground:
                # wait for a clear shot at the partner (a bot partner: only a while, then throw
                # anyway; a human partner: as long as it takes, they need to get into place)
                patient = self.partner_human or self.timer < 150
                if patient and w.aim_throw(p, w.item(p.holding)) is None:
                    # no clear shot: shuffle toward the edge nearest the partner
                    x0, x1 = surface_span(w, p.id, feet_row(p), int(center_x(p) // T))
                    edge = x1 - p.w / 2 - 1 if want > 0 else x0 + p.w / 2 + 1
                    if abs(edge - center_x(p)) > 2 and p.support in ("oneway", "tile"):
                        return Action(left=want < 0, right=want > 0)
                    return Action()
                self.stage = 1
                return Action(punch=True)
            return Action()
        if k == "grab":
            if p.holding:
                self.finished = True
                return Action()
            key = next((it for it in w.items if it.active and it.chunk == ctx["chunk"] and it.held_by is None), None)
            if key is None:
                if not any(it.active and it.chunk == ctx["chunk"] for it in w.items):
                    self.finished = True  # the key was used up the first time this room was solved
                return Action()
            col, row = (key.x + key.w / 2) // T, feet_row(key)
            if self.nav is None or self.nav.done(w, p) or self.nav.targets[-1].col != col:
                self.nav = Nav([Target(col=col, row=row)], exact_last=True)
            return self.nav.step(w, p, planner)
        if k == "catch":
            if p.holding or not any(it.active and it.chunk == ctx["chunk"] for it in w.items):
                self.finished = True
                return Action()
            if self.args and self.nav is None:
                self.nav = Nav([Target.of(self.args[0])])
            if self.args and self.stage == 0:
                if not self.nav.done(w, p):
                    return self.nav.step(w, p, planner)
                self.stage = 1
                self.nav = None
            key = next((it for it in w.items if it.active and it.chunk == ctx["chunk"]), None)
            if key and key.held_by is None and key.on_ground and key.idle > 20:
                if self.nav is None or self.nav.done(w, p):
                    col, row = (key.x + key.w / 2) // T, feet_row(key)
                    self.nav = Nav([Target(col=col, row=row)], exact_last=True)
                return self.nav.step(w, p, planner)
            return Action()
        if k == "push":
            (tc, tr), _ = self.args
            if self.timer > 900:
                self.failed = True
            boxes = [b for b in w.boxes if b.chunk == ctx["chunk"]]
            if not boxes:
                return Action()
            box = min(boxes, key=lambda b: abs(center_x(b) - (tc * T + T / 2)) + abs(b.y - tr * T))
            if abs(center_x(box) - (tc * T + T / 2)) < 8 and feet_row(box) == tr:
                self.finished = True  # sitting on the target button
                return Action()
            d = 1 if tc * T + T / 2 > center_x(box) else -1
            if self.nav is not None and not self.nav.done(w, p):
                return self.nav.step(w, p, planner)
            behind = (center_x(p) - center_x(box)) * d < 0
            same_level = abs((p.y + p.h) - (box.y + box.h)) < 3
            if not (behind and same_level):  # get behind the box first
                c = (center_x(box) - d * (box.w / 2 + p.w / 2 + 3)) / T - 0.5
                self.nav = Nav([Target(col=c, row=feet_row(box))])
                return self.nav.step(w, p, planner)
            self.nav = None
            return Action(left=d < 0, right=d > 0)
        if k == "launch":
            d = self.args[0]
            if abs(o.kb_vx) > 0.5 and not o.on_ground:
                self.finished = True  # the partner is flying
                return Action()
            if self.stage == 0:
                gap = (center_x(o) - center_x(p)) * d  # partner should be just ahead of me
                if p.on_ground and not (6 <= gap <= p.w / 2 + C.PUNCH_RANGE + 2):
                    want = center_x(o) - d * 11
                    dx = want - center_x(p)
                    return Action(left=dx < -1, right=dx > 1)
                if p.facing != d:
                    return Action(left=d < 0, right=d > 0)
                if p.punch_cd == 0 and o.on_ground:
                    self.stage = 1
                    return Action(punch=True)
                return Action()
            if self.timer % 40 == 0:
                self.stage = 0  # the punch missed: line up again
            return Action()
        if k == "fly":
            t = Target.of(self.args[0])
            if self.stage == 0:
                if not o.punch_timer and p.on_ground:
                    return Action()
                self.stage = 1
            if self.stage == 1:
                if not p.on_ground:
                    self.stage = 2
                return Action()
            if p.on_ground:
                if at_target(w, p, t):
                    self.finished = True
                else:
                    self.failed = True
                return Action()
            dx = target_x(w, t) - center_x(p)
            return Action(left=dx < -3, right=dx > 3)
        return Action()


class ScriptedBot:
    """Drives `control` players (0, 1 or both) through the tower."""

    def __init__(self, world: World, control=(0, 1), verbose: bool = False):
        self.w = world
        self.control = set(control)
        self.planner = Planner()
        self.verbose = verbose
        self.stage = 1  # chunk index being worked on
        self.phase = 0
        self.actions: dict[int, RoleAction] | None = None
        self.navs: dict[int, Nav] = {}
        self.stage_frames = 0
        self.retries = 0
        self.resets = 0
        self.spike_resets = getattr(world, "spike_resets", 0)
        self.log: list = []
        self.alt: dict[int, list] = {}  # dilemma rooms: stage -> the recipe in use once somebody went selfish
        self.fuel: dict[int, dict] = {}     # pid -> a detour to eat an energy (tired, social rules)
        self.fuel_cd: dict[int, int] = {}

    FUEL_BUSY = ("base", "catch", "fly", "lever", "enter", "push", "throw", "rest", "gift", "hold")

    def refuel(self, pid: int, a):
        """Tired (and energy only comes back slowly): step off the plan to eat a nearby energy,
        the way a person would. Not in the middle of a step the partner is counting on."""
        w, p = self.w, self.w.players[pid]
        if not getattr(w, "social_rules", False) or a is None:
            return a
        ra = self.actions.get(pid) if self.actions else None
        dl = w.level.chunks[w.chunk_at(p)].get("dilemma")
        if (dl and dl.get("kind") == "door" and p.on_ground and p.energy < C.ENERGY_TIRED
                and not (ra is not None and ra.kind == "hold" and not ra.finished)):
            # tired and resting on the door's button, where nobody gets their breath back: step off
            bx, by = dl["button"]
            dx = center_x(p) - (bx + 0.5) * T
            if abs(dx) < T and feet_row(p) == by:
                return Action(left=dx < 0, right=dx >= 0)
        st = self.fuel.get(pid)
        if st is not None and st.get("breath"):
            if p.energy >= 20 or w.frame - st["t0"] > 1800:
                del self.fuel[pid]
                return a
            return Action()  # spent, nothing to eat in reach: stand and get some breath back
        if st is None:
            ra = self.actions.get(pid) if self.actions else None
            o = w.players[1 - pid]
            if (p.energy >= C.ENERGY_TIRED or not p.on_ground or (o.energy < C.HOG_NEED and o.energy < p.energy) or p.holding or w.frame < self.fuel_cd.get(pid, 0)
                    or (ra is not None and ra.kind in self.FUEL_BUSY and not ra.finished)):
                return a
            b = self._berry_near(p)
            if b is None:
                if p.energy < 8:
                    self.fuel[pid] = {"breath": True, "t0": w.frame}
                    return Action()
                self.fuel_cd[pid] = w.frame + 180
                return a
            st = self.fuel[pid] = {"b": b, "nav": Nav([Target(col=b["c"], row=self._berry_stand(b, pid))]), "t": 0, "j": 0}
        st["t"] += 1
        nav = st["nav"]
        if st["b"]["id"] in w.berry_taken or st["t"] > 420 or nav.failures >= 3:
            del self.fuel[pid]
            if st["b"]["id"] not in w.berry_taken:
                self.fuel_cd[pid] = w.frame + 240
            return a
        if not nav.done(w, p):
            return nav.step(w, p, self.planner)
        st["j"] += 1
        return Action(jump=st["j"] % 40 < 14)

    def _berry_near(self, p):
        w = self.w
        row, col, ck = feet_row(p), center_x(p) / T, w.chunk_at(p)
        best = None
        down_ok = w.level.chunks[ck]["kind"] == "puzzle"  # a room has a floor; a climb drops you a section
        for r in range(row - 5, row + (3 if down_ok else 0)):
            for i in w.berry_rows.get(r, ()):
                b = w.berries[i]
                # in a climb: never down (a fall), and tired, no higher than a tired hop (1 tile): else it
                # walks off its ledge after an energy it can't reach, falls, rests, hops, and so on for ever
                if (i in w.berry_taken or abs(b["c"] + 0.5 - col) > 8 or b["chunk"] != ck
                        or (not down_ok and self._berry_stand(b, p.id) > row)
                        or (not down_ok and p.energy < C.ENERGY_TIRED and self._berry_stand(b, p.id) < row - 1)):
                    continue
                d = abs(b["c"] + 0.5 - col) + 2 * abs(b["r"] - row)
                if best is None or d < best[0]:
                    best = (d, b)
        return best[1] if best else None

    def _berry_stand(self, b, pid) -> int:
        for r in (b["r"] + 1, b["r"] + 2):
            if standable(self.w, pid, r + 1, b["c"]):
                return r
        return b["r"] + 2

    def recipe(self) -> list:
        return self.alt.get(self.stage) or self.w.level.chunks[self.stage]["recipe"]

    # roles -------------------------------------------------------------
    def assign_roles(self, recipe) -> dict[str, int]:
        roles = set().union(*[ph.keys() for ph in recipe])
        if "blue" in roles:
            return {"blue": 0, "orange": 1}
        first = recipe[0].get("A")
        if first and first[0] == "grab":
            key = next((it for it in self.w.items if it.active and it.chunk == self.stage), None)
            if key is not None:
                d0 = abs(center_x(self.w.players[0]) - center_x(key))
                d1 = abs(center_x(self.w.players[1]) - center_x(key))
                return {"A": 0, "B": 1} if d0 <= d1 else {"A": 1, "B": 0}
        if first and first[0] in ("go", "base", "enter", "lever"):
            spot = first[1][0] if first[0] == "go" else first[1]
            if spot[0] != "plat":
                tx = spot[0] * T
                d0 = abs(center_x(self.w.players[0]) - tx)
                d1 = abs(center_x(self.w.players[1]) - tx)
                return {"A": 0, "B": 1} if d0 <= d1 else {"A": 1, "B": 0}
        return {"A": 0, "B": 1}

    def start_phase(self) -> None:
        ph = self.recipe()[self.phase]
        self.phase_t = self.w.frame
        self.actions = {}
        for role, spec in ph.items():
            pid = self.roles[role]
            self.actions[pid] = RoleAction(spec, pid, 1 - pid, lenient=pid not in self.control,
                                           partner_human=(1 - pid) not in self.control)
        for pid in (0, 1):
            if pid not in self.actions:
                self.actions[pid] = RoleAction(("hold",), pid, 1 - pid)

    def begin_stage(self) -> None:
        self.stage_frames = 0
        self.up_frames = 0
        self.recipe_done = False
        self.phase = 0
        self.alt.pop(self.stage, None)
        ck = self.w.level.chunks[self.stage]
        if self.verbose:
            import time
            print(f"  stage {self.stage}: {ck['name']}{' (mirrored)' if ck.get('mirror') else ''} "
                  f"(frame {self.w.frame}, wall {time.time() % 1000:.0f})", flush=True)
        self.log.append((self.stage, ck["name"], self.w.frame))
        if ck["kind"] == "puzzle":
            # first gather both on the landing at the spawn spots
            spots = sorted(ck["spawn"])  # left player takes the left spot: nobody has to pass anybody
            order = sorted((0, 1), key=lambda i: center_x(self.w.players[i]))
            # with a box on the floor, any spot on the floor will do (walking to an exact
            # spot can shove the box out of place)
            has_box = any(bx.chunk == self.stage for bx in self.w.boxes)
            self.navs = {pid: Nav([Target(col=spots[k][0], row=spots[k][1])], exact_last=not has_box)
                         for k, pid in enumerate(order)}
            self.gathering = True
            self.actions = None
        else:
            self.gathering = False
            self.navs = {}
            for pid in (0, 1):
                path = [Target.of(s) for s in ck["paths"][str(pid)]]
                p = self.w.players[pid]
                path = [t for t in path if t.row < feet_row(p)] or path[-1:]
                self.navs[pid] = Nav(path, exact_last=False, climb=True)

    def stage_done(self) -> bool:
        ck = self.w.level.chunks[self.stage]
        if ck["kind"] == "puzzle":
            # out on solid ground (not still riding a platform that may go back down), and
            # either the recipe is through or both have stayed up there for a moment
            above = all(feet_row(p) <= ck["top"] for p in self.w.players)
            self.up_frames = self.up_frames + 1 if above else 0
            landed = all(p.on_ground and not str(p.support).startswith("plat") for p in self.w.players)
            # and the elevators are back home (a shaft opening under you is no way to start a climb)
            landed = landed and all(pl.s == 0 for pl in self.w.platforms if pl.wire and pl.chunk == self.stage)
            return above and landed and (self.recipe_done or self.up_frames > 90)
        return all(n.done(self.w, self.w.players[pid]) for pid, n in self.navs.items())

    # main ----------------------------------------------------------------
    def act(self) -> list[Action]:
        w = self.w
        if self.stage_frames == 0 and self.phase == 0 and not self.navs and self.actions is None:
            self.begin_stage()
        self.stage_frames += 1
        if getattr(w, "spike_resets", 0) != self.spike_resets:  # the room restarted under us: start it over
            self.spike_resets = w.spike_resets
            if w.level.chunks[self.stage]["kind"] == "puzzle":
                self.actions = None
                self.navs = {}
                self.begin_stage()
        if self.stage_done():
            self.stage += 1
            self.retries = 0
            self.actions = None
            self.navs = {}
            self.begin_stage()
        ck = w.level.chunks[self.stage]
        out = [Action(), Action()]
        if ck["kind"] != "puzzle" or self.gathering:
            for pid, nav in self.navs.items():
                p, o = w.players[pid], w.players[1 - pid]
                if p.holding and p.punch_cd == 0 and w.item(p.holding).chunk != self.stage:
                    out[pid] = Action(punch=not p.prev_punch)  # picked up a key by accident: toss it
                elif nav.done(w, p) and not self.navs[1 - pid].done(w, o) and p.on_ground:
                    out[pid] = self.make_room(p, o)  # step aside so the partner can land
                else:
                    out[pid] = nav.step(w, p, self.planner)
            gathered = all(n.done(w, w.players[pid]) if pid in self.control else
                           (w.chunk_at(w.players[pid]) >= self.stage and w.players[pid].on_ground)
                           for pid, n in self.navs.items())
            if ck["kind"] == "puzzle" and gathered:
                self.gathering = False
                self.roles = self.assign_roles(ck["recipe"])
                self.start_phase()
            return self._only_controlled(out)
        ctx = {"chunk": self.stage}
        self.follow_lead(ck)
        self.follow_selfish(ck)
        for pid, ra in self.actions.items():
            out[pid] = ra.step(w, self.planner, ctx)
        acts = list(self.actions.values())
        if any(a.failed for a in acts):
            self.retries += 1
            if self.retries % 3 == 0 and len(self.control) == 2:  # what a person would do: press R and start the chunk over
                w.reset_chunk(self.stage)
                self.resets += 1
                if self.verbose:
                    print(f"    reset {ck['name']}")
                self.actions = None
                self.navs = {}
                self.begin_stage()
                return self._only_controlled(out)
            self.phase = max(0, self.phase - 1)
            if self.verbose:
                print(f"    retry phase {self.phase} of {ck['name']}")
            self.start_phase()
        elif all(a.finished or a.passive() for a in acts) and any(a.finished for a in acts):
            if self.phase + 1 < len(self.recipe()):
                self.phase += 1
                self.start_phase()
            else:
                self.recipe_done = True
        return self._only_controlled(out)

    def follow_lead(self, ck) -> None:
        """Playing with a human: adapt to what they actually do instead of insisting on
        the recipe's casting."""
        humans = [pid for pid in (0, 1) if pid not in self.control]
        if len(humans) != 1:
            return
        h = humans[0]
        hp = self.w.players[h]
        # nothing has moved on for a while: we're probably both waiting for the same part (both at
        # the door, nobody on the button). Take the other part. Not in dilemma rooms: there, who
        # takes which part is the choice. (Staggered by seat so two bots don't swap in lockstep.)
        me = self.w.players[1 - h]
        if ("A" in self.roles and "B" in self.roles and not ck.get("dilemma")
                and self.phase + 1 < len(self.recipe())  # the last step is just the way out
                and hp.on_ground and abs(hp.vx) < 0.1 and me.on_ground and me.energy >= C.ENERGY_TIRED
                and self.w.frame - getattr(self, "phase_t", self.w.frame) > 600 + 420 * (1 - h)):
            self.roles = {"A": self.roles["B"], "B": self.roles["A"]}
            self.start_phase()
            return
        # whoever holds the key is the thrower/grabber
        if "A" in self.roles and hp.holding and self.w.item(hp.holding).chunk == self.stage:
            mine = self.actions[1 - h]
            if mine.kind in ("grab", "throw") and not mine.finished:
                self.roles = {"A": self.roles["B"], "B": self.roles["A"]}
                self.start_phase()
                return
        # a human already out of the puzzle has done their part
        if feet_row(hp) <= ck["top"]:
            for pid, ra in self.actions.items():
                if pid == h and not ra.passive():
                    ra.finished = True

    def follow_selfish(self, ck) -> None:
        """A dilemma room where somebody took the selfish way (the world saw it): finish the room
        the slow way (the room's alternative ending for that role)."""
        st = getattr(self.w, "dil", {}).get(self.stage)
        if not st or st.get("selfish") is None or self.stage in self.alt:
            return
        role = next((r for r, i in self.roles.items() if i == st["selfish"]), None)
        alt = next((a for a in ck.get("alts", ()) if a["role"] == role), None)
        if alt is None:
            return
        self.alt[self.stage] = alt["recipe"]
        self.phase = min(max(self.phase, alt["at"]), len(alt["recipe"]) - 1)
        self.recipe_done = False
        self.start_phase()

    def say(self) -> str:
        """What the pal would tell you right now (your part of the current step)."""
        if not self.actions or self.gathering or len(self.control) != 1:
            return ""
        h = 1 - next(iter(self.control))
        mine, yours = self.actions.get(1 - h), self.actions.get(h)
        if yours is None or yours.finished:
            if mine is not None and not mine.finished:
                return SAY_MINE.get(mine.kind, "")
            return ""
        return SAY_YOURS.get(yours.kind, "")

    def make_room(self, p, o) -> Action:
        x0, x1 = surface_span(self.w, p.id, feet_row(p), int(center_x(p) // T))
        goal = x1 - 8 if center_x(o) < (x0 + x1) / 2 else x0 + 8
        dx = goal - center_x(p)
        d = (dx > 2) - (dx < -2)
        for b in self.w.boxes:  # never shove a box while making room
            if abs((b.y + b.h) - (p.y + p.h)) < 3 and 0 <= (center_x(b) - center_x(p)) * d <= (b.w + p.w) / 2 + 3:
                d = 0
        return Action(left=d < 0, right=d > 0)

    def _only_controlled(self, out):
        return [self.refuel(pid, a) if pid in self.control else None for pid, a in enumerate(out)]


def autoplay(world: World, max_frames: int = 60 * 60 * 10, stop_stage: int | None = None,
             stage_timeout: int = 60 * 90, verbose: bool = False, on_frame=None):
    """Bot plays both characters. Returns (reached_stage, frames, stuck_info)."""
    bot = ScriptedBot(world, verbose=verbose)
    stuck = None
    for _ in range(max_frames):
        acts = bot.act()
        world.step([a or Action() for a in acts])
        if on_frame:
            on_frame(world, bot)
        if stop_stage is not None and bot.stage >= stop_stage:
            break
        if bot.stage_frames > stage_timeout:
            ck = world.level.chunks[bot.stage]
            stuck = {"stage": bot.stage, "name": ck["name"], "phase": bot.phase, "frame": world.frame,
                     "mirror": ck.get("mirror")}
            break
    return bot.stage, world.frame, stuck


class SoloBot:
    """The selfish rule-based player: assumes no partner, ever. Climbs with the jump planner; in a
    puzzle room it goes straight to the room's slow solo door (room sets v5/v6) and waits it out. It
    never runs a co-op recipe and never waits for anyone, so how far it gets doesn't depend on who it
    plays with: a strong, partner-free baseline (it can only use rooms that have a solo door)."""

    def __init__(self, world: World, me: int):
        self.w, self.me = world, me
        self.planner = Planner()
        self.stage = world.chunk_at(world.players[me])
        self.nav = None
        self._begin()

    def _begin(self):
        w, p = self.w, self.w.players[self.me]
        ck = w.level.chunks[self.stage]
        self.nav = None
        if ck["kind"] == "puzzle":
            door = next((t for t in w.teleporters if t.slow and t.chunk == self.stage), None)
            if door is not None:
                self.nav = Nav([Target(col=door.a[0], row=door.a[1])], exact_last=True)
        elif "paths" in ck:
            path = [Target.of(s) for s in ck["paths"][str(self.me)]]
            path = [t for t in path if t.row < feet_row(p)] or path[-1:]
            self.nav = Nav(path, exact_last=False, climb=True)

    def _done(self) -> bool:
        w, p = self.w, self.w.players[self.me]
        ck = w.level.chunks[self.stage]
        if ck["kind"] == "puzzle":
            return feet_row(p) <= ck["top"] and p.on_ground
        return self.nav is None or self.nav.done(w, p)

    def act(self) -> Action:
        w, p = self.w, self.w.players[self.me]
        here = w.chunk_at(p)
        if here > self.stage + 1 or here < self.stage - 1:  # fell, or was carried: start from where we are
            self.stage = here
            self._begin()
        if self._done() and self.stage + 1 < len(w.level.chunks):
            self.stage += 1
            self._begin()
        if self.nav is None:
            return Action()
        if p.holding and p.punch_cd == 0:
            return Action(punch=not p.prev_punch)  # never carry a key: it only weighs a jump down
        if self.nav.done(w, p):
            return Action()  # in the solo door: stand still until it takes us up
        return self.nav.step(w, p, self.planner)
