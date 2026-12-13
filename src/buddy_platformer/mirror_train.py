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
F_DIM = 3 * len(CATS) + 6   # hand-made history features (logreg / mlp), see hand_features
ARCHS = ("logreg", "mlp", "cnn", "gru")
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
    change_frame = [None, None]  # the frame each player's kindness changed (None: never)
    for f in range(rooms * 150 * 60):
        ev = w.step([b.act() for b in bots])
        tr.update(w, ev)
        while d.bot.stage >= 2 * cleared + 3:
            cleared += 1
            for i, pol in enumerate(pols):
                if change[i] == cleared:
                    pol.k = rng.random()
                    ks[i].append(pol.k)
                    change_frame[i] = w.frame
        if cleared >= rooms or time.process_time() - t0 > 1200:
            break
    return {"seed": seed, "rep": rep, "decisions": tr.decisions, "k": ks, "change_frame": change_frame,
            "reciprocal": [p.reciprocal for p in pols], "cleared": cleared, "frames": w.frame}


def _job(a):
    return collect_tower(*a)


def cmd_collect(a):
    from concurrent.futures import ProcessPoolExecutor, as_completed

    lo, hi = (int(v) for v in a.seeds.split("-"))
    out = pickle.load(open(a.out, "rb")) if Path(a.out).exists() else []  # resume: keep finished towers
    done = {(r["seed"], r["rep"]) for r in out}
    jobs = [(s, a.rooms, r) for s in range(lo, hi + 1) for r in range(a.reps) if (s, r) not in done]
    with ProcessPoolExecutor(a.workers) as ex:
        for i, fut in enumerate(as_completed([ex.submit(_job, j) for j in jobs])):
            r = fut.result()
            out.append(r)
            print(f"  {i + 1}/{len(jobs)} seed {r['seed']}: {len(r['decisions'])} decisions, {r['cleared']} rooms",
                  file=sys.stderr, flush=True)
            pickle.dump(out, open(a.out, "wb"))  # after every tower: an interrupted run resumes
    pickle.dump(out, open(a.out, "wb"))
    n = sum(len(r["decisions"]) for r in out)
    print(f"{len(out)} towers, {n} decisions -> {a.out}")


def kind_tower(seed: int, partner_k: float, buddy: str, rooms: int = 6, switch_to: float | None = None,
               switch_after: int = 12) -> dict:
    """The kindness benchmark: a persona partner of kindness k (blue) plays a held-out tower with the
    buddy (orange). buddy = "fixed" (a k=0.5 persona: does not mirror), "counts", or a model name.
    A mirroring buddy should be as kind as its partner; the fixed one is 0.5 whatever the partner.
    switch_to: the partner's kindness becomes this after its switch_after-th decision (people
    change: how fast does the buddy catch up?)."""
    from .levels import load_level
    from .mirror import CountsPredictor, GRUPredictor, MirrorPolicy
    from .mirror_persona import MirrorChooser, TraitChooser, attach
    from .personas import persona_pair
    from .world import World

    rng = random.Random(f"kind:{seed}:{partner_k}")
    w = World(load_level(seed=seed, rooms="v3"), seed=seed)
    bots = persona_pair(w, (0.5, 0.0), (0.5, 0.0), seed=seed)
    tr = OpportunityTracker()
    partner = TraitChooser(partner_k, rng)
    attach(bots[0], tr, partner, random.Random(f"opp:{seed}:0"))
    mp = None
    if buddy == "fixed":
        attach(bots[1], tr, TraitChooser(0.5, random.Random(f"fixed:{seed}")), random.Random(f"opp:{seed}:1"))
    else:
        pred = CountsPredictor() if buddy == "counts" else GRUPredictor(MODELS / f"{buddy}.pkl")
        mp = MirrorPolicy(pred, partner=0)
        attach(bots[1], tr, MirrorChooser(mp), random.Random(f"opp:{seed}:1"))
    d = bots[0].dir
    cleared, t0, seen = 0, time.process_time(), 0
    for f in range(rooms * 150 * 60):
        ev = w.step([b.act() for b in bots])
        tr.update(w, ev)
        dec, seen = tr.decisions[seen:], len(tr.decisions)  # all of them: bots decide through tracker.decide
        if mp is not None and dec:
            mp.feed(dec)
        if switch_to is not None and partner.k != switch_to and sum(x[1] == 0 for x in tr.decisions) >= switch_after:
            partner.k = switch_to
        while d.bot.stage >= 2 * cleared + 3:
            cleared += 1
        if cleared >= rooms or time.process_time() - t0 > 900:
            break
    sel = [[s for _, pid, _, s in tr.decisions if pid == i] for i in (0, 1)]
    late = [x[len(x) // 2:] for x in sel]  # the second half: after the buddy has seen some of you
    rate = lambda x: sum(x) / len(x) if x else None
    return {"seed": seed, "partner_k": partner_k, "buddy": buddy, "cleared": cleared, "frames": w.frame,
            "n": [len(x) for x in sel], "selfish": [rate(x) for x in sel], "selfish_late": [rate(x) for x in late],
            "switch_to": switch_to, "switch_after": switch_after if switch_to is not None else None,
            "decisions": [[pid, c, s] for _, pid, c, s in sorted(tr.decisions)]}


def _kjob(a):
    return kind_tower(*a)


def cmd_kindbench(a):
    """Partner kindness k x buddy, held-out towers; one JSON line per tower; then the summary:
    the slope of the buddy's selfish rate on the partner's (1 = mirrors, 0 = ignores)."""
    import json
    from concurrent.futures import ProcessPoolExecutor, as_completed

    lo, hi = (int(v) for v in a.seeds.split("-"))
    ks = [float(k) for k in a.ks.split(",")]
    if a.switch:  # "0:1,1:0": the partner starts at k and turns into k2 after --switch-after decisions
        jobs = [(s, float(k), b, a.rooms, float(k2), a.switch_after) for b in a.buddies.split(",")
                for k, k2 in (p.split(":") for p in a.switch.split(",")) for s in range(lo, hi + 1)]
    else:
        jobs = [(s, k, b, a.rooms) for b in a.buddies.split(",") for k in ks for s in range(lo, hi + 1)]
    out = []
    with ProcessPoolExecutor(a.workers) as ex, open(a.out, "a") as fh:
        for i, fut in enumerate(as_completed([ex.submit(_kjob, j) for j in jobs])):
            r = fut.result()
            out.append(r)
            fh.write(json.dumps(r) + "\n")
            fh.flush()
            print(f"  {i + 1}/{len(jobs)} {r['buddy']} k={r['partner_k']} seed {r['seed']}: "
                  f"selfish {r['selfish']} rooms {r['cleared']}", file=sys.stderr, flush=True)
    summarize_kind(out)


def summarize_kind(rows):
    for b in sorted({r["buddy"] for r in rows}):
        rs = [r for r in rows if r["buddy"] == b and None not in r["selfish_late"]]
        x = np.array([r["selfish_late"][0] for r in rs])
        y = np.array([r["selfish_late"][1] for r in rs])
        slope = np.polyfit(x, y, 1)[0] if len(rs) > 2 and x.std() > 0 else float("nan")
        corr = np.corrcoef(x, y)[0, 1] if len(rs) > 2 and x.std() > 0 and y.std() > 0 else float("nan")
        gap = np.abs(x - y).mean() if len(rs) else float("nan")
        by_k = {k: np.mean([r["selfish_late"][1] for r in rs if r["partner_k"] == k])
                for k in sorted({r["partner_k"] for r in rs})}
        rooms = np.mean([r["cleared"] for r in rows if r["buddy"] == b])
        print(f"{b:<12} slope {slope:+.2f}  corr {corr:+.2f}  |partner-buddy| {gap:.2f}  rooms {rooms:.1f}  "
              "buddy selfish by k: " + " ".join(f"{k:g}:{v:.2f}" for k, v in by_k.items()))


def hand_features(X: np.ndarray) -> np.ndarray:
    """[L, D_IN] steps -> [L, F_DIM] features of everything BEFORE each step (causal): per
    category the target's smoothed selfish rate and count and the partner's rate; overall rates;
    recency-weighted averages of each player's choices; each player's last choice."""
    C = len(CATS)
    L = len(X)
    F = np.zeros((L, F_DIM), np.float32)
    n = np.zeros((2, C))      # [whose: 0 partner / 1 target, cat]
    k = np.zeros((2, C))      # selfish counts
    ema = np.zeros(2)
    last = np.zeros(2)
    for t in range(L):
        rate = (k + 1) / (n + 2) - 0.5
        F[t, :C] = rate[1]
        F[t, C:2 * C] = np.log1p(n[1])
        F[t, 2 * C:3 * C] = rate[0]
        tot = (k.sum(1) + 1) / (n.sum(1) + 2) - 0.5
        F[t, 3 * C:3 * C + 2] = tot[::-1]
        F[t, 3 * C + 2:3 * C + 4] = ema[::-1]
        F[t, 3 * C + 4:3 * C + 6] = last[::-1]
        c = int(np.argmax(X[t, :C]))
        s = X[t, C] > 0
        wh = int(X[t, C + 1] > 0.5)
        n[wh, c] += 1
        k[wh, c] += s
        ema[wh] = 0.7 * ema[wh] + 0.3 * (1.0 if s else -1.0)
        last[wh] = 1.0 if s else -1.0
    return F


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
                X = np.asarray(X, np.float32)
                cf = tw.get("change_frame", [None, None])[target]
                seqs.append({"X": np.concatenate([X, hand_features(X)], 1), "cat": np.asarray(cat), "y": np.asarray(y, np.float32),
                             "mask": np.asarray(m), "seed": tw["seed"], "target": target,
                             "k": tw.get("k", [[None], [None]])[target], "reciprocal": tw.get("reciprocal", [None, None])[target],
                             "frame": np.asarray([f for f, _, _, _ in dec]), "change_frame": cf})
    return seqs


def make_net(h=32, arch="gru"):
    """Predict P(selfish) per category BEFORE each step. Input x = [steps D_IN | hand features].
    logreg: linear on the hand features (the simple baseline); mlp: one hidden layer on them;
    cnn: causal 1D convolutions over the last ~10 steps; gru: the whole history."""
    import torch
    import torch.nn as nn

    C = len(CATS)

    def shift(z):  # the state after step t predicts step t+1
        return torch.cat([torch.zeros(z.shape[0], 1, z.shape[2]), z[:, :-1]], 1)

    class GRUNet(nn.Module):
        def __init__(self):
            super().__init__()
            self.h = h
            self.inp = nn.Sequential(nn.Linear(D_IN, h), nn.Tanh())
            self.core = nn.GRU(h, h, batch_first=True)
            self.head = nn.Linear(h, C)

        def forward(self, x):
            z, _ = self.core(self.inp(x[..., :D_IN]))
            return self.head(shift(z))

    class CNNNet(nn.Module):
        def __init__(self):
            super().__init__()
            self.inp = nn.Sequential(nn.Linear(D_IN, h), nn.Tanh())
            self.c1 = nn.Conv1d(h, h, 3, dilation=1)
            self.c2 = nn.Conv1d(h, h, 3, dilation=2)
            self.c3 = nn.Conv1d(h, h, 3, dilation=4)  # receptive field 15 steps
            self.head = nn.Linear(h, C)

        def forward(self, x):
            z = self.inp(x[..., :D_IN]).transpose(1, 2)  # [B, h, L]
            for conv in (self.c1, self.c2, self.c3):
                pad = (conv.kernel_size[0] - 1) * conv.dilation[0]
                z = z + torch.relu(conv(nn.functional.pad(z, (pad, 0))))  # causal, residual
            return self.head(shift(z.transpose(1, 2)))

    class FeatNet(nn.Module):
        def __init__(self, hidden):
            super().__init__()
            self.f = nn.Linear(F_DIM, C) if not hidden else nn.Sequential(
                nn.Linear(F_DIM, h), nn.ReLU(), nn.Linear(h, C))

        def forward(self, x):  # the features are already of the past only: no shift
            return self.f(x[..., D_IN:])

    if arch == "gru":
        return GRUNet()
    if arch == "cnn":
        return CNNNet()
    return FeatNet(hidden=arch == "mlp")


def _pad(seqs):
    L = max(len(s["y"]) for s in seqs)
    B = len(seqs)
    X = np.zeros((B, L, D_IN + F_DIM), np.float32)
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


def seq_logloss(net, seqs):
    """Mean BCE at the target's decisions (for early stopping)."""
    import torch

    with torch.no_grad():
        X, cat, y, m = _pad(seqs)
        lg = net(torch.as_tensor(X)).gather(2, torch.as_tensor(cat)[..., None]).squeeze(-1)
        l = torch.nn.functional.binary_cross_entropy_with_logits(lg, torch.as_tensor(y), reduction="none")
        return float((l * torch.as_tensor(m)).sum() / max(1, m.sum()))


def train_early(seqs, name, epochs=40, arch="gru", wd=0.0, verbose=False):
    """Early stopping without touching any test data: hold out every 5th training tower, keep the
    epoch with the lowest log-loss on it, then retrain on all the training towers for that many epochs."""
    seeds = sorted({s["seed"] for s in seqs})
    inner_val = set(seeds[2::5])
    fit = [s for s in seqs if s["seed"] not in inner_val]
    val = [s for s in seqs if s["seed"] in inner_val]
    curve = []
    train(fit, name, epochs, arch=arch, wd=wd, verbose=verbose, curve=(val, curve))
    best = 1 + int(np.argmin(curve))
    net = train(seqs, name, best, arch=arch, wd=wd, verbose=verbose)
    net.best_epochs = best
    return net


def train(seqs, name="mirror_gru", epochs=40, h=32, seed=0, init=None, lr=3e-3, verbose=True, arch="gru",
          wd=0.0, curve=None):
    """curve = (val seqs, list): appends the validation log-loss after every epoch."""
    import torch

    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    net = make_net(h, arch)
    if init is not None:
        net.load_state_dict(pickle.load(open(init, "rb"))["state"])
    opt = torch.optim.Adam(net.parameters(), lr=lr, weight_decay=wd)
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
        if curve is not None:
            net.eval()
            curve[1].append(seq_logloss(net, curve[0]))
        if verbose and (ep % 10 == 9):
            print(f"  ep {ep + 1}: train loss {loss.item():.3f}", file=sys.stderr, flush=True)
    net.eval()
    pickle.dump({"h": h, "arch": arch, "state": net.state_dict()}, open(MODELS / f"{name}.pkl", "wb"))
    return net


def load_net(path):
    d = pickle.load(open(path, "rb"))
    net = make_net(d["h"], d.get("arch", "gru"))
    net.load_state_dict(d["state"])
    net.eval()
    return net


def population_prior(seqs):
    n = np.zeros((len(CATS), 2))
    for s in seqs:
        for c, y, m in zip(s["cat"], s["y"], s["mask"]):
            if m:
                n[c, int(y)] += 1
    return {c: (n[i, 1] + 1) / (n[i].sum() + 2) for i, c in enumerate(CATS)}


def evaluate(seqs, prior, nets=None):
    """Held-out: mean log-loss and accuracy of each predictor at the target's decisions.
    nets: {name: trained net} (logreg / mlp / cnn / gru)."""
    import torch

    nets = nets or {}
    res = {}
    for name in ("prior", "counts", *nets):
        ll, acc, n = 0.0, 0, 0
        net = nets.get(name)
        for s in seqs:
            if net is not None:
                with torch.no_grad():
                    lg = net(torch.as_tensor(s["X"])[None])[0]
                ps = torch.sigmoid(lg).numpy()
            pred = CountsPredictor(prior)
            for i, (c, y, m) in enumerate(zip(s["cat"], s["y"], s["mask"])):
                if m:
                    if net is not None:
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
    from .world import legacy_social

    legacy_social()  # the kindness benchmark scores social acts (the game does not)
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
    t.add_argument("--archs", default="gru", help="comma list of logreg,mlp,cnn,gru (saved as mirror_<arch>)")
    kb = sub.add_parser("kindbench", help="does the buddy's kindness follow its partner's?")
    kb.add_argument("--seeds", default="200-205")
    kb.add_argument("--ks", default="0,0.25,0.5,0.75,1")
    kb.add_argument("--buddies", default="fixed,counts,mirror_mlp")
    kb.add_argument("--rooms", type=int, default=6)
    kb.add_argument("--workers", type=int, default=3)
    kb.add_argument("--out", default="data/results/kindbench.jsonl")
    kb.add_argument("--switch", default="", help='e.g. "0:1,1:0": the partner changes kindness midway')
    kb.add_argument("--switch-after", type=int, default=12, help="partner decisions before the change")
    e = sub.add_parser("eval")
    e.add_argument("--data", default=str(DATA))
    e.add_argument("--archs", default="logreg,mlp,cnn,gru")
    e.add_argument("--name", default="mirror_gru", help="the GRU's model name (others: mirror_<arch>)")
    a = ap.parse_args()
    if a.cmd == "collect":
        cmd_collect(a)
        return
    if a.cmd == "kindbench":
        cmd_kindbench(a)
        return
    seqs = to_sequences(pickle.load(open(a.data, "rb")))
    tr, te = split(seqs)
    prior = population_prior(tr)
    nets = {}
    if a.cmd == "train":
        for arch in a.archs.split(","):
            name = a.name if arch == "gru" else f"mirror_{arch}"
            nets[arch] = train_early(tr, name, a.epochs, arch=arch, wd=1e-4 if arch in ("mlp", "cnn") else 0.0)
            print(f"{arch}: {nets[arch].best_epochs} epochs (early stopping on held-out training towers)")
    else:
        for arch in a.archs.split(","):
            f = MODELS / f"{a.name if arch == 'gru' else 'mirror_' + arch}.pkl"
            if f.exists():
                nets[arch] = load_net(f)
    for k, v in evaluate(te, prior, nets).items():
        print(f"{k:<8} held-out log-loss {v['logloss']:.3f}  acc {v['acc']:.3f}  (n={v['n']})")


if __name__ == "__main__":
    main()
