"""A buddy with a movement prior: decisions learned from play, movement from the planner.

    where to go      the plan model's goal head (where people like you are a moment from now), learned
                     from play only; the sampled goal is snapped to the nearest spot one can stand on
    how to get there the scripted bot's jump planner (bot.Nav + bot.Planner): the prior. It knows how to
                     run, jump and land, so the buddy never freezes, dithers or misses a ledge
    when to act      waves and interacts from the mimic (style policy with your z), thinned to *your*
                     measured rate of presses (a buddy that waves 33 times a minute for a player who
                     waves 5 times is not playing like that player)

The prior only executes: it never chooses where to go or what to do. That stays learned.

    checkpoint: {"kind": "prior", "plan": <plan model>, "mimic": <style model>, "act_rate": presses/frame}
"""
from __future__ import annotations

import numpy as np
import torch
from torch.nn import functional as F

from .. import config as C
import time

from ..bot import Nav, PlanPending, Planner, Target, at_target, feet_row, standable
from ..features import StaticMap, flat_features
from ..world import Action, World
from .plan import bin_offset
from .rollout import MimicAgent

T = C.TILE


class PriorBundle:
    kind = "prior"

    def __init__(self, plan, mimic, act_rate=None):
        self.plan, self.mimic, self.act_rate = plan, mimic, act_rate
        self.z = None

    def eval(self):
        return self


def load_bundle(ck):
    from .closed import _load

    return PriorBundle(_load(ck["plan"]), _load(ck["mimic"]), ck.get("act_rate"))


class PriorAgent:
    REPLAN = 60          # re-choose a goal at least this often (frames)
    BUDGET = 0.004       # seconds of planning per frame (the game waits 8 ms for the buddy's move)
    SNAP = 3             # look this many tiles around the sampled goal for a spot to stand on

    def __init__(self, bundle: PriorBundle, world: World, me: int, seed: int = 0, temperature: float = 1.0):
        self.b, self.w, self.me = bundle, world, me
        self.smap = StaticMap(world.level)
        self.rng = np.random.default_rng(seed)
        self.temp = temperature
        self.planner = Planner(allow_push=True)
        self.h = None
        self.nav = None
        self.goal_frame = -10 ** 9
        self.mimic = MimicAgent(bundle.mimic, world, me, seed=seed + 1)
        self.pred_rate = None     # running mean of the mimic's interact presses (per frame)
        self.n = 0
        self.last_x = None
        self.last = (1, 0, 0, 0, 0.0)
        self.fallback = Action()

    def _snap(self, gx, gy):
        """The standable spot nearest the sampled goal (column, standing row), or None."""
        p = self.w.players[self.me]
        c0, r0 = int(gx // T), int((gy + p.h / 2 - 1) // T)
        best, bd = None, 1e9
        for r in range(r0 - self.SNAP, r0 + self.SNAP + 1):
            for c in range(c0 - self.SNAP, c0 + self.SNAP + 1):
                if 0 < c < len(self.w.level.map[0]) - 1 and 0 <= r < len(self.w.level.map) and standable(self.w, self.me, r, c):
                    d = abs(c - c0) + 1.5 * abs(r - r0)
                    if d < bd:
                        best, bd = (c, r), d
        return best

    @torch.no_grad()
    def _choose(self, feat):
        p = self.w.players[self.me]
        gp = F.softmax(self.b.plan.goal_logits(feat) / self.temp, -1).numpy().astype(np.float64)
        for _ in range(6):  # a few tries: a goal in thin air snaps to nothing
            gi = int(self.rng.choice(len(gp), p=gp / gp.sum()))
            d = bin_offset(torch.tensor(gi)).numpy() * T
            spot = self._snap(p.x + p.w / 2 + d[0], p.y + p.h / 2 + d[1])
            if spot is not None:
                self.nav = Nav([Target(col=spot[0], row=spot[1])])
                self.goal_frame = self.w.frame
                return
        self.nav = None

    def act(self) -> Action:
        w, p = self.w, self.w.players[self.me]
        x = flat_features(w.snapshot(), self.smap, self.me)
        self.last_x = x
        with torch.no_grad():
            feat, self.h = self.b.plan.features(torch.from_numpy(x)[None, None], self.h)
        feat = feat[0, 0]
        arrived = self.nav is not None and p.on_ground and at_target(w, p, self.nav.targets[0], tol=4)
        if (self.nav is None or arrived or self.nav.failures > 6 or self.nav.done(w, p)
                or w.frame - self.goal_frame >= self.REPLAN):
            self._choose(feat)
        a = Action()
        if self.nav is not None and not self.nav.done(w, p):
            # anytime planning: never more than BUDGET of this frame; the search resumes next frame
            self.planner.deadline = time.perf_counter() + self.BUDGET
            try:
                a = self.nav.step(w, p, self.planner)
            except PlanPending:
                a = self.fallback  # still thinking: keep doing what the mimic does
            finally:
                self.planner.deadline = None
        # waves / interacts: the mimic's choice, thinned to the player's own rate
        m = self.mimic.act()
        self.fallback = Action(left=m.left, right=m.right, jump=m.jump)
        self.n += 1
        if m.punch:
            self.pred_rate = (self.pred_rate or 0.0) + (1.0 - (self.pred_rate or 0.0)) / self.n
        elif self.pred_rate is not None:
            self.pred_rate -= self.pred_rate / self.n
        keep = 1.0
        if self.b.act_rate is not None and self.pred_rate and self.n > 120:
            keep = min(1.0, self.b.act_rate / self.pred_rate)
        if m.punch and not p.prev_punch and self.rng.random() < keep:
            a = Action(left=a.left, right=a.right, jump=a.jump, punch=True, down=a.down)
        move = 0 if a.left else 2 if a.right else 1
        self.last = (move, int(a.jump), int(a.punch), int(a.down), 0.0)
        return a


def main(argv=None):
    """Write a prior-buddy checkpoint. --personal: the interact rate is the player's own (from their
    recorded games); otherwise the population's."""
    import argparse

    from . import dataset
    from .personal import HUMAN, my_seats

    ap = argparse.ArgumentParser()
    ap.add_argument("--plan", default="data/mimic/models/plan_v2.pt")
    ap.add_argument("--mimic", default="data/mimic/models/gail_gru2_it10.pt")
    ap.add_argument("--out", default="data/mimic/models/prior.pt")
    ap.add_argument("--personal", action="store_true")
    a = ap.parse_args(argv)
    if a.personal:
        seats = my_seats(sorted(HUMAN.glob("*.jsonl.gz")))
        rate = float(np.concatenate([s["act"] for s in seats]).mean())
        src = f"yours ({len(seats)} games)"
    else:
        seats = dataset.load_seats(sorted(dataset.CACHE.glob("p0_*.npz"))[:24])
        rate = float(np.concatenate([s["act"] for s in seats]).mean())
        src = "the population's"
    torch.save({"kind": "prior", "plan": a.plan, "mimic": a.mimic, "act_rate": rate}, a.out)
    print(f"-> {a.out}  (interact rate {60 * rate:.2f}/s, {src})")


if __name__ == "__main__":
    main()
