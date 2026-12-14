"""The skill buddy: a learned chooser over competent skills (options / hierarchical imitation).

    skills (the prior: they know how)      chooser (learned from play: decides what and when)
    go to X  (bot planner, anytime)        where next:  which spot the person goes to next
    stay                                   when to leave: the person's own rate of leaving a spot
    interact (punch / throw / wave)        when to press: P(the person presses here)
    get energy = go to a berry             (berries are spots like any other)

Labels come from hindsight, never from hand labelling and never from good/bad: a recording is read
twice. Pass 1 finds every player's stops (stood still >= 12 frames, landed on a new floor, or pressed
interact). Pass 2 makes examples: at a moment shortly before a stop, the true next stop vs other
candidate spots (goals.SpotSpace); in a stop, whether it ends within 20 frames; on the ground, whether
interact is pressed within 4 frames. The models are goals.GoalModel's (random forests).

Population model from the synthetic people; "you" by re-fitting with your games weighted x5.

    python -m buddy_platformer.mimic.skills --out data/mimic/models/skills_pop.pkl
    python -m buddy_platformer.mimic.skills --personal --out data/mimic/models/skills_me.pkl
"""
from __future__ import annotations

import argparse
import pickle
import time
from multiprocessing import get_context
from pathlib import Path

import numpy as np

from .. import goals as G
from ..bot import PlanPending, Planner
from ..features import flat_features
from ..world import Action
from . import session


def _track_point(w, who):
    p = w.players[who]
    return (w.frame, p.x, p.y, p.on_ground, p.support, False)


def examples(path, sources=("synth", "human"), every=3, negatives=20, seed=0):
    """Hindsight examples from one recorded game (same layout as goals.goal_dataset)."""
    rng = np.random.default_rng(seed)
    hello, msgs = session.load(path)
    human = hello.get("src") == "human"
    buddy = hello.get("buddy")
    src = ["human" if human and s != buddy else ("buddy" if human else "synth") for s in (0, 1)]
    # pass 1: tracks -> stops, for both players
    tracks = {0: [], 1: []}
    prev_i = {0: False, 1: False}
    for w, acts in session.replay(hello, msgs):
        for s in (0, 1):
            f, x, y, g, sup, _ = _track_point(w, s)
            press = bool(acts[s][3]) and not prev_i[s]
            prev_i[s] = bool(acts[s][3])
            tracks[s].append((f, x, y, g, sup, press))
    stops = {s: G.stops_from_track(tracks[s]) for s in (0, 1)}
    punch = {s: {t[0] for t in tracks[s] if t[5]} for s in (0, 1)}
    # pass 2: examples at sampled moments
    Xp, yp, gp, Xk, yk, Xl, yl = [], [], [], [], [], [], []
    gid, space = 0, None
    si = {0: 0, 1: 0}
    oi = {0: 0, 1: 0}
    for n, (w, acts) in enumerate(session.replay(hello, msgs)):
        if space is None:
            space = G.SpotSpace(w.level)
        fnum = w.frame
        state = None
        for me in (0, 1):
            if src[me] not in sources:
                continue
            p = w.players[me]
            pos = any(fnum <= q <= fnum + 4 for q in punch[me])
            if not (pos or n % every == 0):
                continue
            if state is None:
                state = w.snapshot()
            ctx = flat_features(state, space.smap, me)[:G.N_CTX]
            if p.on_ground:
                Xk.append(np.concatenate([ctx, np.asarray(G.punch_extras(w, me), np.float32)]))
                yk.append(int(pos))
            if n % every:
                continue
            st = stops[me]
            while si[me] < len(st) and st[si[me]][1] < fnum:
                si[me] += 1
            if si[me] >= len(st):
                continue
            cur = st[si[me]]
            if cur[0] <= fnum:  # in a stop
                tin = fnum - cur[0]
                if tin <= G.LEAVE_CAP:
                    Xl.append(G.leave_features(ctx, tin))
                    yl.append(int(cur[1] - fnum <= G.LEAVE_SOON))
                if cur[1] - fnum > G.LEAVE_SOON or si[me] + 1 >= len(st):
                    continue
                goal = st[si[me] + 1]
            else:
                goal = cur
            if goal[0] - fnum > G.HORIZON:
                continue
            ost = stops[1 - me]
            while oi[me] < len(ost) and ost[oi[me]][1] < fnum:
                oi[me] += 1
            pgoal = None
            if oi[me] < len(ost) and ost[oi[me]][0] - fnum <= G.HORIZON:
                og = ost[oi[me]]
                if og[0] <= fnum and og[1] - fnum <= G.LEAVE_SOON and oi[me] + 1 < len(ost):
                    og = ost[oi[me] + 1]
                pgoal = (og[2], og[3])
            cands, dyn = space.candidates(state, me)
            cands = G.drop_here(cands, state, me)
            t = G.match(cands, goal)
            if t is None:
                continue
            others = [k for k in range(len(cands)) if k != t]
            if len(others) > negatives:
                others = list(rng.choice(others, negatives, replace=False))
            pick = [t] + others
            Xp.append(space.pair_features(state, me, [cands[k] for k in pick], dyn, ctx, pgoal))
            yp += [1] + [0] * len(others)
            gp += [gid] * len(pick)
            gid += 1
    cat = lambda a, d: np.concatenate(a) if a else np.zeros((0, d), np.float32)
    return {"X": cat(Xp, 1), "y": np.asarray(yp), "group": np.asarray(gp),
            "Xk": np.stack(Xk) if Xk else np.zeros((0, G.N_CTX + 3), np.float32), "yk": np.asarray(yk),
            "Xl": np.stack(Xl) if Xl else np.zeros((0, G.N_CTX + 2), np.float32), "yl": np.asarray(yl)}


def _job(args):
    path, sources = args
    return examples(path, sources)


def merge(parts, weights=None):
    out = {}
    for k in ("X", "y", "Xk", "yk", "Xl", "yl"):
        arrs = [p[k] for p in parts if len(p[k])]
        out[k] = np.concatenate(arrs) if arrs else parts[0][k]
    if weights is not None:
        out["w"] = np.concatenate([np.full(len(p["y"]), wt) for p, wt in zip(parts, weights) if len(p["y"])])
        out["wl"] = np.concatenate([np.full(len(p["yl"]), wt) for p, wt in zip(parts, weights) if len(p["yl"])])
        out["wk"] = np.concatenate([np.full(len(p["yk"]), wt) for p, wt in zip(parts, weights) if len(p["yk"])])
    return out


class SkillAgent:
    """goals.GoalBuddy (the chooser + the planner) with anytime planning, for live play."""

    BUDGET = 0.004

    def __init__(self, model_blob, world, me, seed=0):
        space = G.SpotSpace(world.level)
        self.buddy = G.GoalBuddy(world, G.GoalModel.from_blob(space, model_blob))
        if "press_threshold" in model_blob:
            self.buddy.PUNCH_THRESHOLD = model_blob["press_threshold"]
        self.buddy.rng = np.random.default_rng(seed)
        self.w, self.me = world, me
        self.last_x = None
        self.last = (1, 0, 0, 0, 0.0)

    def act(self) -> Action:
        planner: Planner = self.buddy.planner
        planner.deadline = time.perf_counter() + self.BUDGET
        try:
            a = self.buddy.act(None, self.me)
        except PlanPending:
            a = Action()  # still searching for a jump: hold this frame (the search resumes next frame)
        finally:
            planner.deadline = None
        move = 0 if a.left else 2 if a.right else 1
        self.last = (move, int(a.jump), int(a.punch), int(a.down), 0.0)
        return a


def load(path):
    with open(path, "rb") as f:
        return pickle.load(f)


def main(argv=None):
    from . import dataset
    from .experiments import VAL_USERS

    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/mimic/models/skills_pop.pkl")
    ap.add_argument("--sessions", type=int, default=48, help="synthetic games to learn the population from")
    ap.add_argument("--personal", action="store_true", help="add your recorded games, weighted --you-weight")
    ap.add_argument("--you-weight", type=float, default=5.0)
    ap.add_argument("--jobs", type=int, default=6)
    ap.add_argument("--glob", default="", help="learn from these sessions instead (e.g. sessions/coded/*.jsonl.gz)")
    a = ap.parse_args(argv)
    t0 = time.time()
    if a.glob:
        synth = sorted(session.ROOT.glob(a.glob))
    else:
        synth = sorted((session.ROOT / "sessions" / "synth").glob("p0_*.jsonl.gz"))
        val = {u.split("_")[1] for u in VAL_USERS}  # u0_28 -> "28": the validation people stay out
        synth = [p for p in synth if p.name.split("_")[1] not in val]
    rng = np.random.default_rng(0)
    synth = [synth[i] for i in sorted(rng.choice(len(synth), min(a.sessions, len(synth)), replace=False))]
    jobs = [(str(p), ("synth",)) for p in synth]
    human = sorted((session.ROOT / "sessions" / "human").glob("*.jsonl.gz")) if a.personal else []
    jobs += [(str(p), ("human",)) for p in human]
    with get_context("spawn").Pool(a.jobs) as pool:
        parts = pool.map(_job, jobs)
    weights = [1.0] * len(synth) + [a.you_weight] * len(human)
    data = merge(parts, weights)
    print(f"examples: where-next {int(data['y'].sum())} decisions, leave {len(data['yl'])}, "
          f"press {len(data['yk'])} ({int(data['yk'].sum())} presses); {len(synth)} synthetic games"
          + (f" + {len(human)} of yours x{a.you_weight:g}" if human else "") + f" ({time.time() - t0:.0f}s)")
    model = G.GoalModel(None, "forest").fit(data, {k: data[k] for k in ("w", "wl", "wk")})
    blob = model.blob()
    # press threshold: the one at which the model presses as often as the people did (weighted like the
    # training data), not a fixed 0.6 (presses are rare, so the forest is seldom that sure: it never pressed)
    pk = model.puncher.predict_proba(data["Xk"])[:, 1] if model.puncher is not None else np.zeros(len(data["yk"]))
    rate = float(np.average(data["yk"], weights=data["wk"]))
    order = np.argsort(-pk)
    cw = np.cumsum(data["wk"][order]) / data["wk"].sum()
    # the buddy only considers a press every DECIDE_EVERY frames, once arrived: per check it must press
    # DECIDE_EVERY times as often as per frame
    share = min(0.9, rate * G.GoalBuddy.DECIDE_EVERY)
    blob["press_threshold"] = float(pk[order][min(len(order) - 1, np.searchsorted(cw, share))])
    print(f"press threshold {blob['press_threshold']:.3f} (matches the press rate {100 * rate:.1f}% of ground frames)")
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    with open(a.out, "wb") as f:
        pickle.dump({"kind": "skills", "blob": blob, "games": len(synth) + len(human)}, f)
    print(f"-> {a.out}")


if __name__ == "__main__":
    main()
