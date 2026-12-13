"""Synthetic people: stand-ins for human players, so the learning pipeline can be measured with a
ground truth before (and besides) real recordings.

A synthetic person is a persona bot driven through a "motor" layer of personal habits. Their
disposition `coop` in [0, 1] (drawn uniformly: no lean either way) sets how often they play for
themselves (take the key, push past, go on alone) versus for the team (wait, lift, come back): just
behaviour, never scored, and fixed (they don't react to any score: there is none). The habits a
mimic should pick up:

  lag        frames between deciding and pressing (0..6)
  hop        while waiting, little hops (chance per frame)
  wave       while waiting, waves at the partner (chance per frame)
  fidget     while waiting, steps a little left/right and back
  answer     when the partner waves ("hey, over here" / "let's go"): chance to come over to them
             (sometimes waving back first) for 1-2.5 s. Waves are how the two talk: people wave
             while they wait (habit `wave`), and partners who answer come to them
  spam       extra jump taps while running
  clumsy     the persona's own slips: hesitates, mistimes jumps, wanders (personas.fumble)
  teach      share of the time they hold interact to say "watch me" (see below)
  sloppy     extra clumsiness when NOT teaching

"Watch me": holding interact (>= HOLD frames) marks frames the person wants copied. A synthetic
person plays carefully then (clumsy only) and sloppily otherwise (clumsy + sloppy), so a learner
that weights the held frames up should end up closer to how they play when they mean it.
Habits never fire while the person is "on duty" (holding a key, standing on a button, carrying a
spare energy), so the team still finishes rooms.
"""
from __future__ import annotations

import random
from collections import deque
from dataclasses import asdict, dataclass

from .. import config as C
from ..personas import PersonaBot
from ..world import Action

T = C.TILE
HOLD = 12         # interact held this many frames = "watch me"
WAIT_FRAMES = 20  # the script has had me standing still this long = waiting


@dataclass
class Style:
    coop: float = 1.0   # the persona's disposition (personas.PersonaBot "kindness"), fixed
    lag: int = 0
    hop: float = 0.0
    wave: float = 0.0
    fidget: float = 0.0
    answer: float = 0.0
    spam: float = 0.0
    clumsy: float = 0.0
    teach: float = 0.0
    sloppy: float = 0.0

    def meta(self, uid: str) -> dict:
        return {"user": uid, **{k: round(v, 3) if isinstance(v, float) else v for k, v in asdict(self).items()}}


def sample_style(rng: random.Random) -> Style:
    """One person from the population. Each habit is absent for some people, strong for others."""
    def habit(p_has, lo, hi):
        return rng.uniform(lo, hi) if rng.random() < p_has else 0.0

    return Style(
        coop=rng.random(),
        lag=rng.choice((0, 0, 2, 4, 6)),
        hop=habit(0.5, 0.01, 0.05), wave=habit(0.5, 0.004, 0.02), fidget=habit(0.5, 0.01, 0.04), answer=habit(0.75, 0.3, 0.9),
        spam=habit(0.4, 0.005, 0.02), clumsy=rng.uniform(0.0, 0.5),
        teach=habit(0.7, 0.15, 0.45), sloppy=habit(0.8, 0.2, 0.5),
    )


def population(n: int, seed: int = 0) -> list[tuple[str, Style]]:
    rng = random.Random(f"population:{seed}")
    return [(f"u{seed}_{i:02d}", sample_style(rng)) for i in range(n)]


def on_duty(w, p) -> bool:
    if p.holding or getattr(p, "carry", 0):
        return True
    cx, feet = p.x + p.w / 2, p.y + p.h
    for s in w.switches:
        if s.kind in ("button", "lever") and abs(cx - (s.tx * T + T / 2)) < T * 1.5 and abs(feet - (s.ty + 1) * T) < T:
            return True
    return False


class SynthUser:
    """Drives one character like a particular (synthetic) person. act() -> Action."""

    def __init__(self, bot: PersonaBot, style: Style, seed: int = 0):
        self.bot, self.s = bot, style
        self.w, self.pid = bot.w, bot.pid
        self.rng = random.Random(f"user:{seed}:{bot.pid}")
        self.queue: deque = deque([Action()] * style.lag)
        self.still = 0               # frames the script has had me idle
        self.habit_until, self.habit_action = 0, Action()
        self.answer_until, self.wave_back = 0, False
        self.teaching = False
        self.teach_until = 0
        self.prev = Action()

    def _teach_switch(self) -> None:
        """Teaching comes in spells of 3..10 s, so that a share `teach` of the time is held."""
        s, f = self.s, self.w.frame
        if f < self.teach_until or s.teach <= 0:
            return
        on = self.rng.random() < s.teach
        self.teaching = on
        self.teach_until = f + self.rng.randint(180, 600)

    @staticmethod
    def free_hands(w, p) -> bool:
        o = w.players[1 - p.id]
        return not p.holding and not getattr(p, "carry", 0) and abs(o.x - p.x) > 3 * T and not on_duty(w, p)

    @staticmethod
    def safe_hop(w, p) -> bool:
        """Solid ground under the next two tiles ahead: a hop there lands where it started."""
        r = int((p.y + p.h) // T)
        c = int((p.x + p.w / 2) // T)
        d = 1 if p.facing >= 0 else -1
        try:
            return all(w.grid[r][c + d * k] in ("#", "-") for k in (0, 1, 2))
        except IndexError:
            return False

    def act(self) -> Action:
        s, w, p, f = self.s, self.w, self.w.players[self.pid], self.w.frame
        self._teach_switch()
        self.bot.clumsy = s.clumsy + (0.0 if self.teaching else s.sloppy)
        a = self.bot.act()
        self.queue.append(a)
        a = self.queue.popleft() if s.lag else a
        a = Action(a.left, a.right, a.jump, a.punch, a.down)
        idle = not (a.left or a.right or a.jump or a.punch or a.down)
        self.still = self.still + 1 if idle and p.on_ground else 0
        o = w.players[1 - self.pid]
        if o.wave_t == 0 and s.answer > 0 and not on_duty(w, p) and self.rng.random() < s.answer:
            self.answer_until = f + self.rng.randint(60, 150)  # "over here": go to them
            self.wave_back = self.rng.random() < 0.3
        if f < self.answer_until and not on_duty(w, p):
            dx = (o.x + o.w / 2) - (p.x + p.w / 2)
            if self.wave_back and not p.prev_punch:
                self.wave_back = False
                a = Action(punch=True)
            elif abs(dx) > 1.5 * T:
                a = Action(left=dx < 0, right=dx > 0, jump=a.jump)
            else:
                a = Action()
                self.answer_until = f  # arrived
            idle = False
        elif f < self.habit_until:
            a = Action(**vars(self.habit_action)) if idle else a
            if not idle:
                self.habit_until = 0
        elif self.still >= WAIT_FRAMES and not on_duty(w, p):
            r = self.rng.random()
            if r < s.hop:
                self.habit_until, self.habit_action = f + 6, Action(jump=True)
            elif r < s.hop + s.wave:
                self.habit_until, self.habit_action = f + 1, Action(punch=True)
            elif r < s.hop + s.wave + s.fidget:
                d = self.rng.choice((-1, 1))
                self.habit_until, self.habit_action = f + self.rng.randint(4, 10), Action(left=d < 0, right=d > 0)
            if f < self.habit_until:
                a = Action(**vars(self.habit_action))
        if (a.left or a.right) and p.on_ground and not a.jump and not p.holding and self.rng.random() < s.spam \
                and self.safe_hop(w, p):
            a.jump = True
        if p.jump_rising:  # the game's rule for people: a tap is a full jump
            a.jump = True
        if self.teaching:
            # hold interact. Starting a hold is a press, so only start one when the press does nothing but
            # wave (not holding or carrying anything, partner not close); when the plan itself needs to
            # press (throw, punch, lever) let go for a frame first.
            if a.punch:
                a.punch = not self.prev.punch
            elif self.prev.punch or self.free_hands(w, p):
                a.punch = True
        self.prev = a
        return a
