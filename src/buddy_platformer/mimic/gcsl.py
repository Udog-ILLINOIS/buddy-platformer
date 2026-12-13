"""Reward-free self-improvement of the plan model's low level: goal-conditioned supervised learning
(GCSL, Ghosh et al. 2019, "Learning to Reach Goals via Iterated Supervised Learning").

The mimic plays (training towers, training people as partners). Every moment of its own play is then
relabelled with where it actually got to u frames later, and the low level learns "to get there from
here, press what you pressed". Nothing scores the play: no goal is better than another, and the goals
it is asked to reach at play time still come from the high level, which is trained on people only and
left untouched. Each batch mixes in recorded human play (the anchor), so the key presses keep the
people's style while the mimic gets better at reaching the places people go.

    python -m buddy_platformer.mimic.gcsl --init data/mimic/models/plan_v1.pt --tag plan_v1_gcsl
"""
from __future__ import annotations

import argparse
import copy
import time

import numpy as np
import torch

from .. import config as C
from . import valloop
from .closed import _load, run_many, style_dict
from .dataset import labels
from .plan import PlanPolicy, plan_loss, save, windows
from .train import Data
from .users import population


def collect(model, n_eps, frames, workers, rng, agent):
    """The mimic's own play on the training towers (0-3), each next to a training person."""
    pop = dict(population(32, 0))
    from .experiments import VAL_USERS

    us = [u for u in sorted(pop) if u not in VAL_USERS]
    jobs = []
    for i in range(n_eps):
        partner = pop[us[rng.integers(len(us))]]
        jobs.append({"who": "mimic", "model": model, "z": None, "target": style_dict(partner),
                     "partner": style_dict(partner), "seed": int(rng.integers(0, 4)),
                     "start": int(0 if rng.random() < 0.3 else rng.integers(1, 80)), "frames": frames, "me": 1,
                     "run_seed": int(rng.integers(1 << 30)), "record_x": True, "agent": agent})
    eps = run_many(jobs, workers)
    seats = []
    for ep in eps:
        lab = labels(ep["keys"])
        st = ep["states"]
        pos = np.stack([st[:, 0] + C.PLAYER_W / 2, st[:, 1] + C.PLAYER_H / 2], 1).astype(np.float32)
        seats.append({"x": ep["x"], "pos": pos, "user": "self", **lab})
    return seats, float(np.mean([e["progress"] for e in eps]))


def fit_mix(net: PlanPolicy, human: Data, own: Data, steps, lr, device, rng, share=0.5, batch=24, length=192,
            log=print):
    """The low level learns from both: relabelled own play (share of each batch) and human play. The
    high level (goal head) learns from human play only."""
    hpos = torch.from_numpy(np.concatenate([s["pos"] for s in human.seats]))
    opos = torch.from_numpy(np.concatenate([s["pos"] for s in own.seats]))
    opt = torch.optim.AdamW([p for n, p in net.named_parameters() if not n.startswith("goal_head")],
                            lr=lr, weight_decay=1e-4)
    nb_own = max(1, int(round(batch * share)))
    t0 = time.time()
    for step in range(1, steps + 1):
        net.train()
        x, y, p = windows(human, hpos, rng, batch - nb_own, length)
        _, la_h = plan_loss(net, x, y, p, 32, rng, device)
        x, y, p = windows(own, opos, rng, nb_own, length)
        _, la_o = plan_loss(net, x, y, p, 32, rng, device)
        loss = (1 - share) * la_h + share * la_o
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
        opt.step()
        if step % 500 == 0 or step == steps:
            log(f"  step {step:5d}  keys: human {la_h.item():.4f}  own {la_o.item():.4f}  ({time.time() - t0:.0f}s)")
    return net


def main(argv=None):
    from .experiments import DEVICE, log, population_splits

    ap = argparse.ArgumentParser()
    ap.add_argument("--init", required=True)
    ap.add_argument("--tag", required=True)
    ap.add_argument("--iters", type=int, default=4)
    ap.add_argument("--eps", type=int, default=48)
    ap.add_argument("--frames", type=int, default=3600)
    ap.add_argument("--steps", type=int, default=2000)
    ap.add_argument("--lr", type=float, default=3e-4)
    ap.add_argument("--share", type=float, default=0.5)
    ap.add_argument("--keep", type=int, default=3, help="iterations of own play kept (the newest)")
    ap.add_argument("--agent", default='{"hold": 8}')
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--threads", type=int, default=3)
    ap.add_argument("--seed", type=int, default=0)
    a = ap.parse_args(argv)
    import json

    torch.set_num_threads(a.threads)
    agent = json.loads(a.agent)
    rng = np.random.default_rng(a.seed)
    human, _, _ = population_splits()
    net = _load(a.init)
    dev = DEVICE.get("gru", "cpu")
    model = a.init
    pool = []
    for it in range(1, a.iters + 1):
        t0 = time.time()
        seats, prog = collect(model, a.eps, a.frames, a.workers, rng, agent)
        pool = (pool + [seats])[-a.keep:]
        own = Data([s for ss in pool for s in ss])
        log(f"[gcsl {it}] own play: {len(seats)} episodes, {prog:.2f} sections each ({time.time() - t0:.0f}s); "
            f"pool {len(own) / 3600:.0f} min")
        net.to(dev)
        fit_mix(net, human, own, a.steps, a.lr, dev, rng, a.share, log=log)
        model = str(valloop.MODELS / f"{a.tag}_it{it}.pt")
        save(copy.deepcopy(net), model, human.d_in, {"init": a.init, "iter": it})
        net.to(dev)
        valloop.score(model, f"{a.tag}_it{it}", workers=a.workers, agent=agent, quick=True,
                      note=f"GCSL iter {it} from {a.init.split('/')[-1]}")


if __name__ == "__main__":
    main()
