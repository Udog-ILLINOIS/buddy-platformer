"""Closed loop: a mimic model plays a character in the game.

  MimicAgent(net, world, me)   model -> keys each frame (samples from the model's probabilities)
  pair_run(...)                the mimic in one seat, a synthetic person in the other, on a tower;
                               optionally a *shadow teacher* (the person being mimicked) who says what
                               they would have pressed in every state the mimic visits (DAgger)
  signature(keys, states)      a person's behaviour, in numbers (per minute of play)

Presses: the model predicts a jump *press*; like the game does for people, a press is held while
the jump rises (a tap is a full jump). Interact is pressed for one frame. Down is held.
"""
from __future__ import annotations

import numpy as np
import torch

from .. import config as C
from ..features import StaticMap, flat_features
from ..levels import load_level
from ..personas import Director, PersonaBot
from ..ports import action_to_list
from ..world import Action, World
from .models import probs
from .users import Style, SynthUser

T = C.TILE


class MimicAgent:
    def __init__(self, net, world: World, me: int, temperature: float = 1.0, seed: int = 0, device="cpu", hold: int = 0):
        """hold > 0: common random numbers for the move key (see plan.PlanAgent): the draw is kept for
        `hold` frames, so the move changes only where the model's probabilities do. Each frame's
        distribution is exactly the model's; only the frame-to-frame dithering of independent draws goes."""
        self.hold, self.u, self.u_frame = hold, None, -10 ** 9
        self.net, self.w, self.me = net.eval(), world, me
        self.smap = StaticMap(world.level)
        self.h = None
        self.rng = np.random.default_rng(seed)
        self.temp = temperature
        self.device = device
        self.last_x = None
        self.last = None  # the sampled decision (move, jump, act, down) and its log-probability

    @torch.no_grad()
    def act(self) -> Action:
        p = self.w.players[self.me]
        x = flat_features(self.w.snapshot(), self.smap, self.me)
        self.last_x = x
        lg, self.h = self.net(torch.from_numpy(x)[None, None].to(self.device), self.h)
        pm, pp = probs(lg[0, 0].cpu() / self.temp)
        pmn = pm.numpy().astype(np.float64)
        pmn = pmn / pmn.sum()
        f = self.w.frame
        if not (self.hold and f - self.u_frame < self.hold):
            self.u, self.u_frame = self.rng.random(), f
        move = int(np.searchsorted(np.cumsum(pmn), self.u * 0.999999))
        ppn = pp.numpy().astype(np.float64)
        jump, act, down = (self.rng.random(3) < ppn)
        bits = np.array([jump, act, down], np.float64)
        logp = np.log(pmn[move] + 1e-12) + float(np.sum(np.log(np.where(bits > 0, ppn, 1 - ppn) + 1e-12)))
        self.last = (move, int(jump), int(act), int(down), logp)
        a = Action(left=move == 0, right=move == 2, jump=bool(jump), punch=bool(act), down=bool(down))
        if p.jump_rising:
            a.jump = True
        if p.prev_punch and a.punch:
            a.punch = False  # a press is one frame
        return a


def make_person(world, pid: int, style: Style, seed: int):
    bot = PersonaBot(world, pid, kindness=style.coop, reciprocity=0.0, seed=seed,
                     director=Director(world, control=(pid,)))
    return SynthUser(bot, style, seed=seed)


def pair_run(net, seed: int, partner: Style, frames: int, me: int = 1, teacher: Style | None = None,
             beta: float = 0.0, rooms: str = "v4", device="cpu", run_seed: int = 0):
    """The mimic plays seat `me`. With a teacher, every frame also records what the teacher would press
    (DAgger labels); beta = chance the teacher's keys are the ones played (DAgger's mixture)."""
    w = World(load_level(seed=seed, rooms=rooms), seed=seed)
    other = make_person(w, 1 - me, partner, seed=run_seed * 7 + 1)
    shadow = make_person(w, me, teacher, seed=run_seed * 7 + 2) if teacher is not None else None
    agent = MimicAgent(net, w, me, seed=run_seed, device=device)
    rng = np.random.default_rng(run_seed + 99)
    xs, keys, tkeys, states = [], [], [], []
    for _ in range(frames):
        acts = [None, None]
        acts[1 - me] = other.act()
        mine = agent.act()
        if shadow is not None:
            t = shadow.act()
            tkeys.append(action_to_list(t))
            if beta > 0 and rng.random() < beta:
                mine = t
        acts[me] = mine
        xs.append(agent.last_x.astype(np.float16))
        keys.append(action_to_list(mine))
        p, o = w.players[me], w.players[1 - me]
        states.append((p.x, p.y, p.vx, float(p.on_ground), o.x, o.y, w.chunk_at(p)))
        w.step(acts)
    return {"x": np.stack(xs), "keys": np.asarray(keys, np.int8),
            "teacher": np.asarray(tkeys, np.int8) if tkeys else None,
            "states": np.asarray(states, np.float32), "max_chunk": w.max_chunk, "seed": seed}


SIG_NAMES = ("moving", "turns/min", "jumps/min", "interacts/min", "airborne", "speed", "dist to partner",
             "longest still (s)")


def signature(keys: np.ndarray, states: np.ndarray, window: int = 3600) -> np.ndarray:
    """One row per `window` frames: how this player behaves, in numbers anyone would recognise."""
    out = []
    for s in range(0, len(keys) - window + 1, window):
        k, st = keys[s:s + window].astype(bool), states[s:s + window]
        mv = 1 + (k[:, 1] & ~k[:, 0]).astype(int) - (k[:, 0] & ~k[:, 1]).astype(int)
        moving = mv != 1
        dirs = mv[moving]
        turns = int((dirs[1:] != dirs[:-1]).sum()) if len(dirs) > 1 else 0
        jp = int((k[1:, 2] & ~k[:-1, 2]).sum())
        ip = int((k[1:, 3] & ~k[:-1, 3]).sum())
        mins = window / 3600
        still, best = 0, 0
        for m in moving:
            still = 0 if m else still + 1
            best = max(best, still)
        dist = np.hypot(st[:, 0] - st[:, 4], st[:, 1] - st[:, 5]) / T
        out.append([moving.mean(), turns / mins, jp / mins, ip / mins, 1 - st[:, 3].mean(),
                    np.abs(st[:, 2]).mean(), np.median(dist), best / 60])
    return np.asarray(out, np.float32).reshape(-1, len(SIG_NAMES))


def person_signature(seats: list[dict], window: int = 3600) -> np.ndarray:
    """The same numbers from a recorded person's dataset rows (keys rebuilt from the labels)."""
    rows = []
    for s in seats:
        mv, j, a = s["move"], s["jump"], s["act"]
        keys = np.zeros((len(mv), 5), np.int8)
        keys[:, 0], keys[:, 1] = mv == 0, mv == 2
        keys[:, 2], keys[:, 3] = j, a  # presses as one-frame keys: edges count the same
        x = s["x"].astype(np.float32)
        # own vx is feature 0 (scaled /2); partner offset features 16, 17 (scaled /10 tiles); ground 3
        st = np.zeros((len(mv), 7), np.float32)
        st[:, 2] = x[:, 0] * 2
        st[:, 3] = x[:, 3]
        st[:, 4], st[:, 5] = x[:, 16] * 10 * T, x[:, 17] * 10 * T
        rows.append(signature(keys, st, window))
    return np.concatenate(rows) if rows else np.zeros((0, len(SIG_NAMES)), np.float32)
