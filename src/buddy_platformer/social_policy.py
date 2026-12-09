"""Learned social policy: when does the buddy take a social opportunity (steal, shove, stomp,
berry, abandon, lift, fetch)?

The persona bot finds the opportunities and carries the act out (personas.py). At every
opportunity it asks chance(act) -> probability. The hand-written persona answers from its kindness
and reciprocity; this model answers from what it has seen. Each opportunity is one step of a
sequence (one sequence per character per tower). A step's input:

    which act (one-hot), the situation (holding, partner holding, room kind, height, distance),
    the partner's social acts since my last step (counts per kind), my own acts since then,
    and the time since my last step.

The GRU carries the history (how have I been treated, over the whole tower). The baseline is
the same network with no memory: it only sees what happened since its last opportunity.

Teacher: a reciprocal persona (r = 1) mirrors its treatment by the partner (social.py). Labels
are the teacher's probabilities (soft targets), so the model learns the reciprocity rule from
behaviour, not from the tracker's score (which is never an input).

    python -m buddy_platformer.social_policy collect --seeds 100-139 --out data/social_teacher.npz
    python -m buddy_platformer.social_policy train --arch gru  --name social_gru
    python -m buddy_platformer.social_policy train --arch none --name social_none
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

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "data" / "models"
ACTS = ("steal", "abandon", "shove", "stomp", "berry", "lift", "fetch", "gift")
SELFISH = ("steal", "abandon", "shove", "stomp", "berry")
TRACK = ("steal", "stomp", "shove", "abandon", "berry_hog", "hoard", "lift", "fetch", "pass", "wait", "gift")
D_IN = len(ACTS) + 6 + 2 * len(TRACK) + 2


class History:
    """Per character: the tracker's counts at my last opportunity (to diff against)."""

    def __init__(self):
        self.last = None
        self.frame = 0


def step_features(bot, act: str, hist: History) -> np.ndarray:
    w, p, o = bot.w, bot.me, bot.other
    soc = w.social
    cur = [[soc.count(by, k) for k in TRACK] for by in (0, 1)] if soc is not None else [[0] * len(TRACK)] * 2
    prev = hist.last or [[0] * len(TRACK), [0] * len(TRACK)]
    them = [cur[o.id][i] - prev[o.id][i] for i in range(len(TRACK))]
    mine = [cur[p.id][i] - prev[p.id][i] for i in range(len(TRACK))]
    dt = (w.frame - hist.frame) / 60 if hist.last is not None else 0.0
    hist.last, hist.frame = [list(c) for c in cur], w.frame
    d = bot.dir
    n = max(1, len(w.level.chunks))
    sit = [float(p.holding is not None), float(o.holding is not None), float(d.kind(d.bot.stage) == "puzzle"),
           d.bot.stage / n, min(abs(p.x - o.x) + abs(p.y - o.y), 400) / 400, min(d.stage_t, 3600) / 3600]
    oh = [float(a == act) for a in ACTS]
    return np.asarray(oh + sit + them + mine + [math.log1p(dt), min(dt, 600) / 600], np.float32)


# -- the model ------------------------------------------------------------------------------
def make_net(arch, h=64):
    import torch.nn as nn

    class Net(nn.Module):
        def __init__(self):
            super().__init__()
            self.arch = arch
            self.inp = nn.Sequential(nn.Linear(D_IN, h), nn.ReLU())
            self.core = nn.GRU(h, h, batch_first=True) if arch == "gru" else None
            self.head = nn.Sequential(nn.Linear(2 * h, h), nn.ReLU(), nn.Linear(h, 1))

        def forward(self, x, h0=None):  # [B, L, D] -> logits [B, L], hidden
            e = self.inp(x)
            if self.core is not None:
                z, hn = self.core(e, h0)
            else:
                import torch
                z, hn = torch.zeros_like(e), None
            return self.head(__import__("torch").cat([z, e], -1)).squeeze(-1), hn

    return Net()


class SocialPolicy:
    """Plugs into PersonaBot.policy: chance(bot, act, teacher_p) -> p."""

    acts = ACTS  # the opportunities it was trained on (anything else keeps the persona's own chance)

    def __init__(self, path):
        import torch

        blob = pickle.load(open(path, "rb"))
        self.arch, self.mu, self.sd = blob["arch"], blob["mu"], blob["sd"]
        self.net = make_net(self.arch, blob.get("h", 64))
        self.net.load_state_dict(blob["state"])
        self.net.eval()
        self.torch = torch
        self.bias = 0.0           # logit shift: < 0 kinder, > 0 meaner (a strength knob for play)
        self.state: dict = {}     # id(bot) -> (History, hidden)

    def chance(self, bot, act, teacher_p):
        torch = self.torch
        hist, h = self.state.get(id(bot), (History(), None))
        x = (step_features(bot, act, hist) - self.mu) / self.sd
        with torch.no_grad():
            s, hn = self.net(torch.as_tensor(x)[None, None], h)
        self.state[id(bot)] = (hist, hn)
        z = float(s[0, 0]) + (self.bias if act in SELFISH else -self.bias)
        return 1 / (1 + math.exp(-z))


# -- data -----------------------------------------------------------------------------------
class Recorder:
    """Plugs into PersonaBot.record: logs (features, teacher p) at each opportunity."""

    def __init__(self):
        self.steps: dict = {}

    def __call__(self, bot, act, p):
        hist, rows = self.steps.setdefault(bot.pid, (History(), []))
        rows.append((step_features(bot, act, hist), p, bot.w.frame, act))


def collect_tower(seed: int, rooms: int = 10, rng_seed: int = 0) -> list:
    """A reciprocal persona (r=1) next to a partner whose kindness changes now and then.
    -> [{X [L, D], p [L], partner_k [L], seed, seat}]"""
    from .levels import load_level
    from .personas import persona_pair
    from .world import World

    rng = random.Random(f"social:{seed}:{rng_seed}")
    seat = rng.randrange(2)
    k = rng.choice([0.0, 0.25, 0.5, 0.75, 1.0])
    specs = [None, None]
    specs[seat] = (0.5, 1.0)
    specs[1 - seat] = (k, 0.0)
    w = World(load_level(seed=seed, rooms="v3"), seed=seed)
    bots = persona_pair(w, specs[0], specs[1], seed=seed + 1000 * rng_seed)
    rec = Recorder()
    bots[seat].record = rec
    partner, d = bots[1 - seat], bots[0].dir
    ks = []
    cleared = 0
    t0 = time.process_time()
    for f in range(rooms * 150 * 60):
        w.step([b.act() for b in bots])
        while d.bot.stage >= 2 * cleared + 3:
            cleared += 1
            if rng.random() < 0.3:  # the partner changes: the buddy should notice
                partner.kindness = rng.choice([0.0, 0.25, 0.5, 0.75, 1.0])
        n = len(rec.steps.get(seat, (None, []))[1])
        ks += [partner.kindness] * (n - len(ks))
        if cleared >= rooms or time.process_time() - t0 > 900:
            break
    rows = rec.steps.get(seat, (None, []))[1]
    if not rows:
        return []
    return [{"X": np.stack([r[0] for r in rows]), "p": np.asarray([r[1] for r in rows], np.float32),
             "partner_k": np.asarray(ks[:len(rows)], np.float32), "frame": np.asarray([r[2] for r in rows]),
             "seed": seed, "rng_seed": rng_seed, "cleared": cleared}]


def _job(a):
    return collect_tower(*a)


def cmd_collect(a):
    from concurrent.futures import ProcessPoolExecutor, as_completed

    lo, hi = (int(v) for v in a.seeds.split("-"))
    jobs = [(s, a.rooms, r) for s in range(lo, hi + 1) for r in range(a.reps)]
    seqs = []
    with ProcessPoolExecutor(a.workers) as ex:
        for i, fut in enumerate(as_completed([ex.submit(_job, j) for j in jobs])):
            out = fut.result()
            seqs += out
            if out:
                print(f"  {i + 1}/{len(jobs)} seed {out[0]['seed']}: {len(out[0]['p'])} opportunities, "
                      f"{out[0]['cleared']} rooms", file=sys.stderr, flush=True)
    pickle.dump(seqs, open(a.out, "wb"))
    print(f"{len(seqs)} sequences, {sum(len(s['p']) for s in seqs)} opportunities -> {a.out}")


# -- training -------------------------------------------------------------------------------
def _pad(seqs, mu, sd):
    L = max(len(s["p"]) for s in seqs)
    X = np.zeros((len(seqs), L, D_IN), np.float32)
    Y = np.zeros((len(seqs), L), np.float32)
    M = np.zeros((len(seqs), L), bool)
    for i, s in enumerate(seqs):
        n = len(s["p"])
        X[i, :n] = (s["X"] - mu) / sd
        Y[i, :n], M[i, :n] = s["p"], True
    return X, Y, M


def evaluate(net, seqs, mu, sd):
    """-> mean |p - teacher p|, binary log-loss vs teacher, and per selfish/kind act."""
    import torch

    X, Y, M = _pad(seqs, mu, sd)
    with torch.no_grad():
        s, _ = net(torch.as_tensor(X))
        q = torch.sigmoid(s).numpy()
    q = np.clip(q, 1e-4, 1 - 1e-4)
    ll = -(Y * np.log(q) + (1 - Y) * np.log(1 - q))
    return {"mae": float(np.abs(q - Y)[M].mean()), "logloss": float(ll[M].mean()), "q": q, "M": M}


def train(arch, data, name, epochs=60, seed=0, h=64, init=None, lr=2e-3, replay=None, verbose=True):
    import torch

    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    seqs = pickle.load(open(data, "rb")) if isinstance(data, (str, Path)) else data
    seeds = sorted({s["seed"] for s in seqs})
    test_seeds = set(seeds[::5])  # every 5th tower seed held out
    tr = [s for s in seqs if s["seed"] not in test_seeds]
    te = [s for s in seqs if s["seed"] in test_seeds]
    if init is not None:
        blob = pickle.load(open(init, "rb"))
        mu, sd = blob["mu"], blob["sd"]
        net = make_net(blob["arch"], blob.get("h", h))
        net.load_state_dict(blob["state"])
        arch = blob["arch"]
    else:
        allx = np.concatenate([s["X"] for s in tr])
        mu, sd = allx.mean(0), allx.std(0) + 1e-3
        net = make_net(arch, h)
    pool = tr + (replay or [])
    opt = torch.optim.Adam(net.parameters(), lr=lr)
    bce = torch.nn.BCEWithLogitsLoss(reduction="none")
    for ep in range(epochs):
        net.train()
        idx = rng.permutation(len(pool))
        for b in range(0, len(idx), 16):
            X, Y, M = _pad([pool[i] for i in idx[b:b + 16]], mu, sd)
            s, _ = net(torch.as_tensor(X))
            loss = (bce(s, torch.as_tensor(Y)) * torch.as_tensor(M)).sum() / M.sum()
            opt.zero_grad()
            loss.backward()
            opt.step()
        if verbose and (ep % 10 == 9 or ep == epochs - 1):
            net.eval()
            r = evaluate(net, te, mu, sd) if te else {"mae": float("nan"), "logloss": float("nan")}
            print(f"  {name} ep {ep + 1}: held-out |p - teacher| {r['mae']:.3f}, log-loss {r['logloss']:.3f}",
                  file=sys.stderr, flush=True)
    net.eval()
    out = MODELS / f"{name}.pkl"
    pickle.dump({"arch": arch, "h": h, "mu": mu, "sd": sd, "state": net.state_dict(),
                 "test_seeds": sorted(test_seeds)}, open(out, "wb"))
    return net, (evaluate(net, te, mu, sd) if te else None)


# -- kindness benchmark -----------------------------------------------------------------------
BUDDIES = {
    "fixed": (0.5, 0.0, None),       # middling and deaf to treatment: the no-reciprocity baseline
    "teacher": (0.5, 1.0, None),     # the hand-written reciprocal persona
}
SOC_KINDS = ("steal", "stomp", "shove", "abandon", "berry_hog", "hoard", "lift", "fetch", "pass", "wait", "gift")


def bench_tower(buddy: str, partner_k: float, seed: int, rooms: int = 12, buddy_seat: int = 1) -> dict:
    """The buddy (seat buddy_seat) next to a fixed persona partner. Per room: seconds; plus how each
    treated the other."""
    from .levels import load_level
    from .personas import persona_pair
    from .world import World

    w = World(load_level(seed=seed, rooms="v3"), seed=seed)
    k, r, _ = BUDDIES.get(buddy, (0.5, 1.0, None))
    specs = [None, None]
    specs[buddy_seat], specs[1 - buddy_seat] = (k, r), (partner_k, 0.0)
    bots = persona_pair(w, specs[0], specs[1], seed=seed)
    if buddy not in BUDDIES:
        bots[buddy_seat].policy = SocialPolicy(MODELS / f"{buddy}.pkl")
    opp = {"n": 0, "selfish_p": 0.0}
    inner = bots[buddy_seat].chance

    def counted(name, prob, _inner=inner):
        q = _inner(name, prob)
        if name in SELFISH:
            opp["n"] += 1
            opp["selfish_p"] += q
        return q
    bots[buddy_seat].chance = counted
    d = bots[0].dir
    cleared, t0 = [], time.process_time()
    for f in range(rooms * 150 * 60):
        w.step([b.act() for b in bots])
        while len(cleared) < rooms and d.bot.stage >= 2 * len(cleared) + 3:
            cleared.append(w.frame)
        if len(cleared) >= rooms or time.process_time() - t0 > 900:
            break
    soc = w.social
    b, o = buddy_seat, 1 - buddy_seat
    return {"buddy": buddy, "partner_k": partner_k, "seed": seed, "rooms": rooms, "cleared": len(cleared),
            "room_s": [round((y - x) / 60, 1) for x, y in zip([0] + cleared, cleared)],
            "restarts": d.resets + d.bot.resets,
            "buddy_acts": {k_: soc.count(b, k_) for k_ in SOC_KINDS},
            "partner_acts": {k_: soc.count(o, k_) for k_ in SOC_KINDS},
            "buddy_treated": round(soc.treatment(of=b), 3), "partner_treated": round(soc.treatment(of=o), 3),
            "buddy_opps": opp["n"], "buddy_mean_selfish_p": round(opp["selfish_p"] / max(1, opp["n"]), 3)}


def _bench_job(a):
    return bench_tower(*a)


def cmd_bench(a):
    import json
    from concurrent.futures import ProcessPoolExecutor, as_completed

    lo, hi = (int(v) for v in a.seeds.split("-"))
    ks = [float(x) for x in a.ks.split(",")]
    jobs = [(bd, k, s, a.rooms) for bd in a.buddies.split(",") for k in ks for s in range(lo, hi + 1)]
    out = Path(a.out)
    with ProcessPoolExecutor(a.workers) as ex, open(out, "a") as fh:
        for i, fut in enumerate(as_completed([ex.submit(_bench_job, j) for j in jobs])):
            r = fut.result()
            fh.write(json.dumps(r) + "\n")
            fh.flush()
            print(f"  {i + 1}/{len(jobs)} {r['buddy']} vs k={r['partner_k']} seed {r['seed']}: "
                  f"{r['cleared']} rooms, selfish p {r['buddy_mean_selfish_p']}", file=sys.stderr, flush=True)
    report(out)


def report(path):
    import json

    rows = [json.loads(l) for l in open(path)]
    buddies = sorted({r["buddy"] for r in rows})
    ks = sorted({r["partner_k"] for r in rows})
    print("buddy's mean P(selfish | opportunity), by partner kindness  (reciprocity = it should fall as k rises)")
    print(f"{'buddy':<16}" + "".join(f"{f'k={k:g}':>9}" for k in ks) + f"{'corr':>8}")
    for bd in buddies:
        rs = [r for r in rows if r["buddy"] == bd and r["buddy_opps"]]
        cells = [np.mean([r["buddy_mean_selfish_p"] for r in rs if r["partner_k"] == k] or [np.nan]) for k in ks]
        c = np.corrcoef([r["partner_k"] for r in rs], [r["buddy_mean_selfish_p"] for r in rs])[0, 1] if len(rs) > 2 else np.nan
        print(f"{bd:<16}" + "".join(f"{x:>9.2f}" for x in cells) + f"{c:>8.2f}")
    print("seconds per room, rooms 1-4 / 5-8 / 9-12, by partner kindness")
    for bd in buddies:
        line = f"{bd:<16}"
        for k in ks:
            rs = [r for r in rows if r["buddy"] == bd and r["partner_k"] == k]
            parts = []
            for lo_, hi_ in ((0, 4), (4, 8), (8, 12)):
                v = [x for r in rs for x in r["room_s"][lo_:hi_]]
                parts.append(f"{np.mean(v):.0f}" if v else "-")
            line += f"  k={k:g}: " + "/".join(parts)
        print(line)
    print("rooms cleared / attempted")
    for bd in buddies:
        rs = [r for r in rows if r["buddy"] == bd]
        print(f"{bd:<16}" + "".join(
            f"  k={k:g}: {sum(r['cleared'] for r in rs if r['partner_k'] == k)}/{sum(r['rooms'] for r in rs if r['partner_k'] == k)}"
            for k in ks))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("collect")
    c.add_argument("--seeds", default="100-139")
    c.add_argument("--reps", type=int, default=2)
    c.add_argument("--rooms", type=int, default=10)
    c.add_argument("--workers", type=int, default=8)
    c.add_argument("--out", default=str(ROOT / "data" / "social_teacher.pkl"))
    t = sub.add_parser("train")
    t.add_argument("--arch", choices=["gru", "none"], default="gru")
    t.add_argument("--data", default=str(ROOT / "data" / "social_teacher.pkl"))
    t.add_argument("--name", default=None)
    t.add_argument("--epochs", type=int, default=60)
    t.add_argument("--seed", type=int, default=0)
    b = sub.add_parser("bench")
    b.add_argument("--buddies", default="fixed,teacher,social_none,social_gru")
    b.add_argument("--ks", default="0,0.25,0.5,0.75,1")
    b.add_argument("--seeds", default="300-311")
    b.add_argument("--rooms", type=int, default=12)
    b.add_argument("--workers", type=int, default=8)
    b.add_argument("--out", default=str(ROOT / "data" / "results" / "kindness_bench.jsonl"))
    rp = sub.add_parser("report")
    rp.add_argument("--out", default=str(ROOT / "data" / "results" / "kindness_bench.jsonl"))
    a = ap.parse_args()
    if a.cmd == "bench":
        cmd_bench(a)
    elif a.cmd == "report":
        report(a.out)
    elif a.cmd == "collect":
        cmd_collect(a)
    else:
        _, r = train(a.arch, a.data, a.name or f"social_{a.arch}", a.epochs, a.seed)
        print(f"held-out |p - teacher| {r['mae']:.3f}, log-loss {r['logloss']:.3f}")


if __name__ == "__main__":
    main()
