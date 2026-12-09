"""Data and training for the mirror model (mirror.py): predict a player's next social choice.

Data: persona pairs climb v3 towers. Each persona has a personality: a latent kindness k and,
per category, P(selfish) = clip(1 - k + noise); half of them change k part-way up (people
change), and some are reciprocal (they drift toward how they are treated). The opportunity
tracker logs every decision of both players.

A sequence = one tower seen from one player (the target): every decision of either player, in
order, as one step [category one-hot, choice (+1 selfish / -1 kind), whose (1 target / 0 other),
log time gap]. Loss: at each of the target's decisions, BCE of the prediction made from the
steps before it.

    python -m buddy_platformer.mirror_train collect --seeds 100-259 --rooms 10
    python -m buddy_platformer.mirror_train train
    python -m buddy_platformer.mirror_train eval            (prior vs counts vs gru, held-out)
"""
from __future__ import annotations

import argparse
import math
import pickle
import random
import sys
import time
from pathlib import Path

import numpy as np

from .mirror import CAT_INDEX, CATS, CountsPredictor, OpportunityTracker

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "data" / "models"
DATA = ROOT / "data" / "mirror_decisions.pkl"
D_IN = len(CATS) + 3
SELFISH_ACTS = ("berry", "steal", "abandon", "shove", "stomp")
KIND_ACTS = ("gift", "fetch", "lift")
ACT_CAT = {"berry": "energy", "steal": "steal", "abandon": "wait", "gift": "gift", "fetch": "fetch"}


class TraitPolicy:
    """A persona's personality: P(take) per opportunity name, from P(selfish) per category."""

    def __init__(self, k: float, rng: random.Random, reciprocal: float = 0.0):
        self.k, self.rng, self.reciprocal = k, rng, reciprocal
        self.noise = {c: rng.gauss(0, 0.15) for c in CATS}

    def p_selfish(self, cat, bot=None):
        k = self.k
        if self.reciprocal and bot is not None and bot.w.social is not None:
            t = bot.w.social.treatment(of=bot.pid)
            k = (1 - self.reciprocal) * k + self.reciprocal * (t + 1) / 2
        return min(0.97, max(0.03, 1 - k + self.noise[cat]))

    def chance(self, bot, act, teacher_p):
        if act in ACT_CAT:
            ps = self.p_selfish(ACT_CAT[act], bot)
            return ps if act in SELFISH_ACTS else 1 - ps
        if act in SELFISH_ACTS:  # shove, stomp: rough play follows the same kindness
            return 0.6 * (1 - self.k)
        return self.k            # lift


def collect_tower(seed: int, rooms: int = 10, rep: int = 0) -> dict:
    from .levels import load_level
    from .personas import persona_pair
    from .world import World

    rng = random.Random(f"mirror:{seed}:{rep}")
    w = World(load_level(seed=seed, rooms="v3"), seed=seed)
    from .mirror_persona import TraitChooser, attach

    bots = persona_pair(w, (0.5, 0.0), (0.5, 0.0), seed=seed + 7919 * rep)
    tr = OpportunityTracker()
    pols = []
    for b in bots:
        pol = TraitChooser(rng.random(), rng, reciprocal=rng.choice([0.0, 0.0, 0.5, 1.0]))
        attach(b, tr, pol, random.Random(f"opp:{seed}:{rep}:{b.pid}"))
        pols.append(pol)
    change = [rng.randrange(3, rooms) if rng.random() < 0.5 else None for _ in bots]
    d = bots[0].dir
    cleared, t0 = 0, time.process_time()
    ks = [[p.k] for p in pols]
    for f in range(rooms * 150 * 60):
        ev = w.step([b.act() for b in bots])
        tr.update(w, ev)
        while d.bot.stage >= 2 * cleared + 3:
            cleared += 1
            for i, pol in enumerate(pols):
                if change[i] == cleared:
                    pol.k = rng.random()
                    ks[i].append(pol.k)
        if cleared >= rooms or time.process_time() - t0 > 1200:
            break
    return {"seed": seed, "rep": rep, "decisions": tr.decisions, "k": ks,
            "reciprocal": [p.reciprocal for p in pols], "cleared": cleared, "frames": w.frame}


def _job(a):
    return collect_tower(*a)


def cmd_collect(a):
    from concurrent.futures import ProcessPoolExecutor, as_completed

    lo, hi = (int(v) for v in a.seeds.split("-"))
    jobs = [(s, a.rooms, r) for s in range(lo, hi + 1) for r in range(a.reps)]
    out = []
    with ProcessPoolExecutor(a.workers) as ex:
        for i, fut in enumerate(as_completed([ex.submit(_job, j) for j in jobs])):
            r = fut.result()
            out.append(r)
            print(f"  {i + 1}/{len(jobs)} seed {r['seed']}: {len(r['decisions'])} decisions, {r['cleared']} rooms",
                  file=sys.stderr, flush=True)
            if (i + 1) % 20 == 0:
                pickle.dump(out, open(a.out, "wb"))
    pickle.dump(out, open(a.out, "wb"))
    n = sum(len(r["decisions"]) for r in out)
    print(f"{len(out)} towers, {n} decisions -> {a.out}")


# -- sequences ----------------------------------------------------------------------------------
def to_sequences(towers):
    """-> list of {X [L, D], cat [L], y [L], mask [L], seed}: one per (tower, target player)."""
    seqs = []
    for tw in towers:
        dec = sorted(tw["decisions"])
        if not dec:
            continue
        for target in (0, 1):
            X, cat, y, m = [], [], [], []
            prev = 0
            for f, pid, c, s in dec:
                oh = [0.0] * len(CATS)
                oh[CAT_INDEX[c]] = 1.0
                X.append(oh + [1.0 if s else -1.0, float(pid == target), math.log1p(max(0, f - prev) / 60)])
                cat.append(CAT_INDEX[c])
                y.append(float(s))
                m.append(pid == target)
                prev = f
            if sum(m) >= 2:
                seqs.append({"X": np.asarray(X, np.float32), "cat": np.asarray(cat), "y": np.asarray(y, np.float32),
                             "mask": np.asarray(m), "seed": tw["seed"]})
    return seqs


def make_net(h=32):
    import torch
    import torch.nn as nn

    class Net(nn.Module):
        def __init__(self):
            super().__init__()
            self.h = h
            self.inp = nn.Sequential(nn.Linear(D_IN, h), nn.Tanh())
            self.core = nn.GRU(h, h, batch_first=True)
            self.head = nn.Linear(h, len(CATS))

        def forward(self, x):  # [B, L, D] -> logits BEFORE each step [B, L, C]
            z, _ = self.core(self.inp(x))
            z0 = torch.zeros(z.shape[0], 1, z.shape[2])
            zz = torch.cat([z0, z[:, :-1]], 1)
            return self.head(zz)

    return Net()


def _pad(seqs):
    L = max(len(s["y"]) for s in seqs)
    B = len(seqs)
    X = np.zeros((B, L, D_IN), np.float32)
    cat = np.zeros((B, L), np.int64)
    y = np.zeros((B, L), np.float32)
    m = np.zeros((B, L), bool)
    for i, s in enumerate(seqs):
        n = len(s["y"])
        X[i, :n], cat[i, :n], y[i, :n], m[i, :n] = s["X"], s["cat"], s["y"], s["mask"]
    return X, cat, y, m


def split(seqs):
    seeds = sorted({s["seed"] for s in seqs})
    test = set(seeds[::5])
    return [s for s in seqs if s["seed"] not in test], [s for s in seqs if s["seed"] in test]


def train(seqs, name="mirror_gru", epochs=40, h=32, seed=0, init=None, lr=3e-3, verbose=True):
    import torch

    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    net = make_net(h)
    if init is not None:
        net.load_state_dict(pickle.load(open(init, "rb"))["state"])
    opt = torch.optim.Adam(net.parameters(), lr=lr)
    for ep in range(epochs):
        net.train()
        for b in range(0, len(seqs), 32):
            idx = rng.permutation(len(seqs))[b:b + 32] if False else None
            batch = [seqs[i] for i in rng.permutation(len(seqs))[:32]]
            X, cat, y, m = _pad(batch)
            lg = net(torch.as_tensor(X)).gather(2, torch.as_tensor(cat)[..., None]).squeeze(-1)
            loss = torch.nn.functional.binary_cross_entropy_with_logits(lg, torch.as_tensor(y), reduction="none")
            loss = (loss * torch.as_tensor(m)).sum() / max(1, m.sum())
            opt.zero_grad()
            loss.backward()
            opt.step()
        if verbose and (ep % 10 == 9):
            print(f"  ep {ep + 1}: train loss {loss.item():.3f}", file=sys.stderr, flush=True)
    net.eval()
    pickle.dump({"h": h, "state": net.state_dict()}, open(MODELS / f"{name}.pkl", "wb"))
    return net


def population_prior(seqs):
    n = np.zeros((len(CATS), 2))
    for s in seqs:
        for c, y, m in zip(s["cat"], s["y"], s["mask"]):
            if m:
                n[c, int(y)] += 1
    return {c: (n[i, 1] + 1) / (n[i].sum() + 2) for i, c in enumerate(CATS)}


def evaluate(seqs, prior, net=None):
    """Held-out: mean log-loss and accuracy of each predictor at the target's decisions."""
    import torch

    res = {}
    for name in ("prior", "counts", "gru"):
        ll, acc, n = 0.0, 0, 0
        for s in seqs:
            if name == "gru":
                if net is None:
                    continue
                with torch.no_grad():
                    lg = net(torch.as_tensor(s["X"])[None])[0]
                ps = torch.sigmoid(lg).numpy()
            pred = CountsPredictor(prior)
            for i, (c, y, m) in enumerate(zip(s["cat"], s["y"], s["mask"])):
                if m:
                    if name == "gru":
                        p = float(ps[i, c])
                    elif name == "prior":
                        p = prior[CATS[c]]
                    else:
                        p = pred.p_selfish(CATS[c])
                    p = min(1 - 1e-4, max(1e-4, p))
                    ll += -(y * math.log(p) + (1 - y) * math.log(1 - p))
                    acc += int((p > 0.5) == bool(y))
                    n += 1
                    pred.observe(CATS[c], bool(y))
                # (the counts model only learns from the target's own choices)
        if n:
            res[name] = {"logloss": ll / n, "acc": acc / n, "n": n}
    return res


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("collect")
    c.add_argument("--seeds", default="100-259")
    c.add_argument("--reps", type=int, default=1)
    c.add_argument("--rooms", type=int, default=10)
    c.add_argument("--workers", type=int, default=8)
    c.add_argument("--out", default=str(DATA))
    t = sub.add_parser("train")
    t.add_argument("--data", default=str(DATA))
    t.add_argument("--name", default="mirror_gru")
    t.add_argument("--epochs", type=int, default=40)
    e = sub.add_parser("eval")
    e.add_argument("--data", default=str(DATA))
    e.add_argument("--name", default="mirror_gru")
    a = ap.parse_args()
    if a.cmd == "collect":
        cmd_collect(a)
        return
    seqs = to_sequences(pickle.load(open(a.data, "rb")))
    tr, te = split(seqs)
    prior = population_prior(tr)
    if a.cmd == "train":
        net = train(tr, a.name, a.epochs)
    else:
        import torch

        net = make_net(pickle.load(open(MODELS / f"{a.name}.pkl", "rb"))["h"])
        net.load_state_dict(pickle.load(open(MODELS / f"{a.name}.pkl", "rb"))["state"])
        net.eval()
    for k, v in evaluate(te, prior, net).items():
        print(f"{k:<8} held-out log-loss {v['logloss']:.3f}  acc {v['acc']:.3f}  (n={v['n']})")


if __name__ == "__main__":
    main()
