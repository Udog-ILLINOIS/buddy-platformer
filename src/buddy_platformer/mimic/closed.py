"""Closed-loop episodes, run in worker processes: someone plays one seat of a tower next to a
synthetic partner.

  who = "mimic"   a model plays (a StylePolicy with the target person's z, or a plain Policy)
  who = "person"  the target person themselves plays (the reference the mimic is compared with)

With a teacher (the target person) the episode also records what they would have pressed in every
state the mimic visited (DAgger). Every episode reports, for the seat being studied:
  progress   sections climbed (max section reached - start section)
  keys       the keys pressed, and a per-minute behaviour signature (rollout.signature)
  events     a count of every event type the world reports for that player: no event is good or
             bad here, they are only counted so that a mimic can be compared with its person
"""
from __future__ import annotations

import os
from dataclasses import asdict
from multiprocessing import get_context

import numpy as np

from .. import config as C

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")

# the world's events whose second field is the player who did it (counted per player, never scored)
PLAYER_EVENTS = {"abandon", "berry", "carry", "drop", "eat", "fell_out", "fetch", "hoard", "pickup", "punch_hit",
                 "punch", "shove", "lift", "spike", "steal", "stomp", "throw_energy", "throw", "wave"}


def _load(model_path):
    import torch

    from .models import Policy
    from .style import StylePolicy

    if str(model_path).endswith(".pkl"):  # the skill buddy (random forests over hindsight skills)
        from .skills import load as load_skills

        sk = load_skills(model_path)

        class _Skills:
            kind = "skills"
            blob = sk["blob"]
            z = None

            def eval(self):
                return self
        return _Skills()
    ck = torch.load(model_path, map_location="cpu")
    kind = ck["kind"]
    if kind == "plan":
        from .plan import load

        return load(ck)
    if kind == "prior":
        from .prior import load_bundle

        return load_bundle(ck)
    if kind.startswith("style-"):
        net = StylePolicy(kind.split("-", 1)[1], ck["d_in"], ctx_win=ck.get("ctx_win", 0))
    else:
        net = Policy(kind, ck["d_in"])
    net.load_state_dict(ck["state"])
    if "z" in ck:
        net.z = ck["z"]
    return net.eval()


_NET_CACHE: dict = {}
ANSWER_FRAMES = 90


def _gap(w, me) -> float:
    p, o = w.players[me], w.players[1 - me]
    return float(((p.x - o.x) ** 2 + (p.y - o.y) ** 2) ** 0.5)


def episode(job: dict) -> dict:
    """job: who, model (path, for a mimic), z (list or None), target (Style dict), partner (Style dict),
    seed, start, frames, me, beta (DAgger mixture), teacher (bool), run_seed, record_x (bool)."""
    import torch

    torch.set_num_threads(1)
    from ..levels import load_level
    from ..ports import action_to_list
    from ..world import Action, World
    from .rollout import MimicAgent, make_person
    from .users import Style

    w = World(load_level(seed=job["seed"], rooms=job.get("rooms", "v4")), seed=job["seed"])
    if job["start"]:
        w.reset_chunk(job["start"])
    me = job["me"]
    target, partner = Style(**job["target"]), Style(**job["partner"])
    rs = job["run_seed"]
    other = make_person(w, 1 - me, partner, seed=rs * 7 + 1)
    if job["start"]:
        other.bot.stage = job["start"]
    agent = person = None
    if job["who"] == "mimic" and job["model"] == "solo":  # the selfish rule-based buddy (a baseline)
        from ..bot import SoloBot

        class _Solo:
            def __init__(self):
                self.bot = SoloBot(w, me)
                self.last_x, self.last = None, (1, 0, 0, 0, 0.0)

            def act(self):
                a = self.bot.act()
                self.last = (0 if a.left else 2 if a.right else 1, int(a.jump), int(a.punch), int(a.down), 0.0)
                return a
        agent = _Solo()
    elif job["who"] == "mimic" and job["model"] == "scripted":  # the hand-coded buddy (a baseline)
        from ..bot import ScriptedBot

        class _Scripted:
            def __init__(self):
                self.bot = ScriptedBot(w, control=(me,))
                self.last_x, self.last = None, (1, 0, 0, 0, 0.0)

            def act(self):
                a = self.bot.act()[me] or Action()
                self.last = (0 if a.left else 2 if a.right else 1, int(a.jump), int(a.punch), int(a.down), 0.0)
                return a
        agent = _Scripted()
        if job["start"]:
            agent.bot.stage = job["start"]
    elif job["who"] == "mimic":
        key = job["model"]
        if key not in _NET_CACHE:
            _NET_CACHE.clear()
            _NET_CACHE[key] = _load(key)
        net = _NET_CACHE[key]
        if job.get("z") is not None:
            net.z = torch.tensor(job["z"], dtype=torch.float32)[None]
        if getattr(net, "kind", "") == "skills":
            from .skills import SkillAgent

            agent = SkillAgent(net.blob, w, me, seed=rs)
        elif getattr(net, "kind", "") == "prior":
            from .prior import PriorAgent

            agent = PriorAgent(net, w, me, seed=rs, temperature=job.get("temperature", 1.0))
        elif getattr(net, "kind", "") == "plan":
            from .plan import PlanAgent

            agent = PlanAgent(net, w, me, seed=rs, temperature=job.get("temperature", 1.0), **job.get("agent", {}))
        else:
            agent = MimicAgent(net, w, me, seed=rs, temperature=job.get("temperature", 1.0), **job.get("agent", {}))
    if job["who"] == "person" or job.get("teacher"):
        person = make_person(w, me, target, seed=rs * 7 + 2)
        if job["start"]:
            person.bot.stage = job["start"]
    rng = np.random.default_rng(rs + 12345)
    xs, keys, tkeys, states, dec = [], [], [], [], []
    events: dict = {}
    waves, answers = [], []  # frames the partner waved; how much closer I got in the next 1.5 s (tiles)
    for _ in range(job["frames"]):
        acts = [None, None]
        acts[1 - me] = other.act()
        t = person.act() if person is not None else None
        if agent is not None:
            mine = agent.act()
            if job.get("record_x", True):
                xs.append(agent.last_x.astype(np.float16))
            dec.append(agent.last)
            if t is not None and job.get("beta", 0) > 0 and rng.random() < job["beta"]:
                mine = t
        else:
            mine = t
        if t is not None:
            tkeys.append(action_to_list(t))
        acts[me] = mine
        keys.append(action_to_list(mine))
        p, o = w.players[me], w.players[1 - me]
        states.append((p.x, p.y, p.vx, float(p.on_ground), o.x, o.y, w.chunk_at(p)))
        if waves and w.frame - waves[0][0] >= ANSWER_FRAMES:
            f0, d0 = waves.pop(0)
            answers.append((d0 - _gap(w, me)) / C.TILE)
        for ev in w.step([a or Action() for a in acts]):
            if ev[0] == "wave" and len(ev) > 1 and ev[1] == 1 - me:
                waves.append((w.frame, _gap(w, me)))
            if ev[0] not in PLAYER_EVENTS or len(ev) < 2 or ev[1] != me:
                continue
            events[ev[0]] = events.get(ev[0], 0) + 1
    st = np.asarray(states, np.float32)
    own = int(st[:, 6].max()) if len(st) else job["start"]
    own = max(own, int(w.chunk_at(w.players[me])))
    # "progress": the highest section this player reached (its own climb). "team_progress": the highest
    # either player reached (what the world's max_chunk counts: the partner's climb is in it too)
    out = {"progress": own - int(job["start"]), "team_progress": int(w.max_chunk - job["start"]),
           "own_max": own, "max_chunk": int(w.max_chunk), "answers": answers,
           "keys": np.asarray(keys, np.int8), "states": np.asarray(states, np.float32), "events": events,
           "frames": job["frames"], "job": {k: v for k, v in job.items() if k not in ("z",)}}
    if xs:
        out["x"] = np.stack(xs)
    if tkeys:
        out["teacher"] = np.asarray(tkeys, np.int8)
    if dec:
        out["dec"] = np.asarray(dec, np.float64)
    return out


def run_many(jobs: list, workers: int = 6) -> list:
    if workers <= 1:
        return [episode(j) for j in jobs]
    with get_context("spawn").Pool(workers) as pool:
        return pool.map(episode, jobs, chunksize=1)


def style_dict(st) -> dict:
    return asdict(st)
