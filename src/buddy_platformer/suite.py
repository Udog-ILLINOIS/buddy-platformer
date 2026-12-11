"""The benchmark suite: four questions, each with a hand-coded baseline and several learned methods,
on held-out data, with 95% bootstrap CIs (resampling towers) and paired comparisons. Prints markdown.

    python -m buddy_platformer.suite task       [--run]   does it clear rooms?            (bench.py rows)
    python -m buddy_platformer.suite predict               does it know you?               (5-fold CV over towers)
    python -m buddy_platformer.suite mirror     [--run]   does it treat you as you treat it?
    python -m buddy_platformer.suite continual             frozen vs online fine-tuning (+ replay)

Task      idle and scripted (hand-coded) vs the skill GRU from demonstrations (BC) and after DAgger.
          v3 towers 200-205, every puzzle room, three seatings: the model drives both (self), or one
          side next to the scripted partner (p0 / p1). Success = both above the room within 90 s.
Predict   predicting each player's next kind/selfish choice from the history so far.
          prior (population rate) and counts (this player's rate) vs logreg / MLP on hand features,
          causal CNN and GRU on the raw sequence. 5 folds by tower: every tower is held out once.
Mirror    a buddy next to partner personas of kindness k in 0..1 (held-out towers). Slope of the
          buddy's selfish rate on the partner's: 1 = mirrors, 0 = ignores. Fixed persona = baseline.
Continual on the held-out towers of each fold, prequential: predict, see the answer, update.
          frozen (no update) vs online fine-tuning vs fine-tuning with replay of training towers.
          Adaptation = log-loss on this player; forgetting = log-loss on the other held-out players
          after adapting (lower = better on both).
"""

from __future__ import annotations

import argparse
import json
import math
import os
import pickle
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
RESULTS = ROOT / "data" / "results"
RNG = np.random.default_rng(0)
B = 2000  # bootstrap resamples


# -- statistics ---------------------------------------------------------------------------------
def boot_ci(groups: dict, stat, b: int = B):
    """groups: {tower: [items]}; stat(list of items) -> float. 95% percentile CI resampling towers."""
    keys = list(groups)
    vals = []
    for _ in range(b):
        pick = RNG.integers(0, len(keys), len(keys))
        items = [x for i in pick for x in groups[keys[i]]]
        v = stat(items)
        if v is not None and not math.isnan(v):
            vals.append(v)
    if not vals:
        return float("nan"), float("nan")
    return float(np.percentile(vals, 2.5)), float(np.percentile(vals, 97.5))


def boot_diff(groups_a: dict, groups_b: dict, stat, b: int = B):
    """Paired difference stat(a) - stat(b) on the same towers: estimate, 95% CI, two-sided p."""
    keys = sorted(set(groups_a) & set(groups_b))
    est = stat([x for k in keys for x in groups_a[k]]) - stat([x for k in keys for x in groups_b[k]])
    d = []
    for _ in range(b):
        pick = [keys[i] for i in RNG.integers(0, len(keys), len(keys))]
        d.append(stat([x for k in pick for x in groups_a[k]]) - stat([x for k in pick for x in groups_b[k]]))
    d = np.array(d)
    p = min(1.0, 2 * min((d <= 0).mean(), (d >= 0).mean()))
    return est, float(np.percentile(d, 2.5)), float(np.percentile(d, 97.5)), max(p, 1 / b)


def fmt_ci(v, lo, hi, pct=False, nd=3):
    if pct:
        return f"{100 * v:.0f}% [{100 * lo:.0f}, {100 * hi:.0f}]"
    return f"{v:.{nd}f} [{lo:.{nd}f}, {hi:.{nd}f}]"


def fmt_p(p):
    return "<0.001" if p < 0.001 else f"{p:.3f}"


def table(head, rows):
    out = ["| " + " | ".join(head) + " |", "|" + "|".join("---" for _ in head) + "|"]
    out += ["| " + " | ".join(str(c) for c in r) + " |" for r in rows]
    return "\n".join(out)


# -- 1. task ------------------------------------------------------------------------------------
TASK_MODELS = ["idle", "scripted", "skill_gru_v3", "skill_gru_v3_dag2"]
TASK_LABEL = {"idle": "idle (does nothing)", "scripted": "scripted (hand-coded)",
              "skill_gru_v3": "skill GRU, BC", "skill_gru_v3_dag2": "skill GRU, DAgger x2"}
TASK_OUT = "suite_task.jsonl"


def task_run(a):
    env = dict(os.environ, BENCH_OUT=TASK_OUT, SDL_VIDEODRIVER="dummy", PYTHONPATH=str(ROOT / "src"))
    cmd = [sys.executable, "-m", "buddy_platformer.bench", "run", "--rooms", "v3", "--models", ",".join(a.models),
           "--modes", "self,p0,p1", "--seeds", a.seeds, "--workers", str(a.workers)]
    subprocess.run(cmd, env=env, check=True)


def task_report(a):
    rows = [json.loads(l) for l in open(RESULTS / TASK_OUT)]
    last = {}
    for r in rows:  # a re-run replaces the earlier row
        last[(r["model"], r["mode"], r["seed"], r["k"])] = r
    rows = list(last.values())
    models = [m for m in a.models if any(r["model"] == m for r in rows)]
    rate = lambda xs: float(np.mean(xs)) if xs else float("nan")

    def groups(m, modes):
        g = defaultdict(list)
        for r in rows:
            if r["model"] == m and r["mode"] in modes:
                g[r["seed"]].append(r["success"])
        return g

    print("### 1. Task: does it clear rooms? (success rate, 95% CI over towers)\n")
    out = []
    for m in models:
        cells = [TASK_LABEL.get(m, m)]
        for modes in (("self",), ("p0", "p1")):
            g = groups(m, modes)
            xs = [x for v in g.values() for x in v]
            cells.append(fmt_ci(rate(xs), *boot_ci(g, rate), pct=True) + f"  (n={len(xs)})" if xs else "-")
        ok = [r["frames"] / 60 for r in rows if r["model"] == m and r["success"]]
        cells.append(f"{np.median(ok):.1f} s" if ok else "-")
        out.append(cells)
    print(table(["buddy", "drives both", "next to scripted partner", "median time to clear"], out))
    # per room, next to the partner (the seat that matters in play)
    rooms = sorted({r["puzzle"] for r in rows}, key=lambda p: min(r["k"] for r in rows if r["puzzle"] == p))
    print("\nPer room, next to the scripted partner (cleared / tried):\n")
    pr = []
    for p in rooms:
        pr.append([p] + [f"{sum(r['success'] for r in rows if r['model'] == m and r['puzzle'] == p and r['mode'] != 'self')}"
                         f"/{sum(1 for r in rows if r['model'] == m and r['puzzle'] == p and r['mode'] != 'self')}"
                         for m in models])
    print(table(["room"] + [TASK_LABEL.get(m, m) for m in models], pr))
    print("\nPaired differences (same tower, room, seat), bootstrap over towers:\n")
    pairs = [("skill_gru_v3_dag2", "skill_gru_v3"), ("skill_gru_v3_dag2", "scripted"), ("skill_gru_v3", "idle"),
             ("skill_gru_v3_dag2", "idle")]
    out = []
    for x, y in pairs:
        if x not in models or y not in models:
            continue
        for modes, lab in ((("self",), "both"), (("p0", "p1"), "w/ partner")):
            ka = {(r["seed"], r["k"], r["mode"]): r["success"] for r in rows if r["model"] == x and r["mode"] in modes}
            kb = {(r["seed"], r["k"], r["mode"]): r["success"] for r in rows if r["model"] == y and r["mode"] in modes}
            both = sorted(set(ka) & set(kb))
            if not both:
                continue
            ga, gb = defaultdict(list), defaultdict(list)
            for key in both:
                ga[key[0]].append(ka[key])
                gb[key[0]].append(kb[key])
            est, lo, hi, p = boot_diff(ga, gb, rate)
            out.append([f"{TASK_LABEL[x]} - {TASK_LABEL[y]}", lab, f"{100 * est:+.0f} pts [{100 * lo:+.0f}, {100 * hi:+.0f}]",
                        fmt_p(p), len(both)])
    print(table(["comparison", "seat", "difference", "p", "pairs"], out))


# -- 2. predict ---------------------------------------------------------------------------------
ARCHS = ("logreg", "mlp", "cnn", "gru")
PRED_LABEL = {"prior": "prior (population rate)", "counts": "counts (your rate)", "logreg": "logistic regression",
              "mlp": "MLP", "cnn": "causal CNN", "gru": "GRU"}


def folds(seqs, k=5):
    seeds = sorted({s["seed"] for s in seqs})
    for f in range(k):
        test = set(seeds[f::k])
        yield [s for s in seqs if s["seed"] not in test], [s for s in seqs if s["seed"] in test]


def predictions(seqs, prior, net=None, kind="counts"):
    """-> list of dicts, one per target decision: tower, p, y, cat, seen (target decisions before)."""
    import torch

    from .mirror import CATS, CountsPredictor

    out = []
    for s in seqs:
        if net is not None:
            with torch.no_grad():
                ps = torch.sigmoid(net(torch.as_tensor(s["X"])[None])[0]).numpy()
        pred = CountsPredictor(prior)
        seen = 0
        for i, (c, y, m) in enumerate(zip(s["cat"], s["y"], s["mask"])):
            if not m:
                continue
            p = float(ps[i, c]) if net is not None else (prior[CATS[c]] if kind == "prior" else pred.p_selfish(CATS[c]))
            out.append({"tower": s["seed"], "p": min(1 - 1e-4, max(1e-4, p)), "y": float(y), "cat": int(c), "seen": seen})
            pred.observe(CATS[c], bool(y))
            seen += 1
    return out


def logloss(items):
    if not items:
        return float("nan")
    return float(np.mean([-(d["y"] * math.log(d["p"]) + (1 - d["y"]) * math.log(1 - d["p"])) for d in items]))


def accuracy(items):
    return float(np.mean([(d["p"] > 0.5) == (d["y"] > 0.5) for d in items])) if items else float("nan")


def brier(items):
    return float(np.mean([(d["p"] - d["y"]) ** 2 for d in items])) if items else float("nan")


def ece(items, bins=10):
    if not items:
        return float("nan")
    p = np.array([d["p"] for d in items])
    y = np.array([d["y"] for d in items])
    idx = np.minimum((p * bins).astype(int), bins - 1)
    return float(sum(abs(p[idx == b].mean() - y[idx == b].mean()) * (idx == b).mean() for b in range(bins) if (idx == b).any()))


def cv_predictions(data, epochs=40, cache=None):
    """5-fold CV: {method: [prediction dicts over all towers]} (each tower predicted by the fold
    that held it out). Also returns the fold nets for the continual benchmark."""
    from .mirror_train import population_prior, to_sequences, train

    if cache and Path(cache).exists():
        return pickle.load(open(cache, "rb"))
    seqs = to_sequences(pickle.load(open(data, "rb")))
    res = defaultdict(list)
    fold_nets = []
    for fi, (tr, te) in enumerate(folds(seqs)):
        prior = population_prior(tr)
        res["prior"] += predictions(te, prior, kind="prior")
        res["counts"] += predictions(te, prior, kind="counts")
        nets = {}
        for arch in ARCHS:
            print(f"  fold {fi + 1}/5: {arch}", file=sys.stderr, flush=True)
            net = train(tr, f"suite_tmp_{arch}", epochs, arch=arch, wd=1e-4 if arch in ("mlp", "cnn") else 0.0,
                        verbose=False)
            res[arch] += predictions(te, prior, net)
            nets[arch] = {k: v.clone() for k, v in net.state_dict().items()}
        fold_nets.append({"test_seeds": sorted({s["seed"] for s in te}), "prior": prior, "nets": nets})
    out = (dict(res), fold_nets, len(seqs))
    if cache:
        pickle.dump(out, open(cache, "wb"))
    return out


def by_tower(items):
    g = defaultdict(list)
    for d in items:
        g[d["tower"]].append(d)
    return g


def predict_report(a):
    res, _, nseq = cv_predictions(a.data, cache=a.cache)
    n = len(res["prior"])
    towers = len(by_tower(res["prior"]))
    print(f"### 2. Prediction: does it know you? (5-fold CV over {towers} towers, {n} predicted choices)\n")
    rows = []
    for m in ("prior", "counts", *ARCHS):
        if m not in res:
            continue
        g = by_tower(res[m])
        rows.append([PRED_LABEL[m], fmt_ci(logloss(res[m]), *boot_ci(g, logloss)),
                     fmt_ci(accuracy(res[m]), *boot_ci(g, accuracy), pct=True), f"{brier(res[m]):.3f}", f"{ece(res[m]):.3f}"])
    print(table(["predictor", "log-loss (lower better)", "accuracy", "Brier", "calibration error"], rows))
    print("\nPaired vs the counts baseline (log-loss difference, negative = better than counts):\n")
    rows = []
    for m in ARCHS + ("prior",):
        if m not in res:
            continue
        # the same decisions in the same order: pair them by position
        ga, gb = by_tower(res[m]), by_tower(res["counts"])
        est, lo, hi, p = boot_diff(ga, gb, logloss)
        rows.append([PRED_LABEL[m], f"{est:+.3f} [{lo:+.3f}, {hi:+.3f}]", fmt_p(p)])
    print(table(["predictor", "minus counts", "p"], rows))
    print("\nLearning curve: log-loss by how many of this player's choices it has seen:\n")
    bins = [(0, 0), (1, 2), (3, 5), (6, 10), (11, 20), (21, 999)]
    rows = []
    for lo, hi in bins:
        cells = [f"{lo}" if lo == hi else (f"{lo}-{hi}" if hi < 999 else f"{lo}+")]
        for m in ("prior", "counts", *ARCHS):
            it = [d for d in res.get(m, []) if lo <= d["seen"] <= hi]
            cells.append(f"{logloss(it):.3f}")
        cells.append(len([d for d in res["prior"] if lo <= d["seen"] <= hi]))
        rows.append(cells)
    print(table(["seen", *[PRED_LABEL[m].split(" (")[0] for m in ("prior", "counts", *ARCHS)], "n"], rows))
    from .mirror import CATS

    print("\nPer category (log-loss; n):\n")
    rows = []
    for c, name in enumerate(CATS):
        it = {m: [d for d in res.get(m, []) if d["cat"] == c] for m in ("prior", "counts", *ARCHS)}
        if not it["prior"]:
            continue
        rows.append([name] + [f"{logloss(it[m]):.3f}" for m in ("prior", "counts", *ARCHS)] + [len(it["prior"])])
    print(table(["category", *[PRED_LABEL[m].split(" (")[0] for m in ("prior", "counts", *ARCHS)], "n"], rows))


# -- 3. mirror ----------------------------------------------------------------------------------
MIRROR_LABEL = {"fixed": "fixed persona k=0.5 (hand-coded)", "counts": "mirror: counts", "mirror_mlp": "mirror: MLP",
                "mirror_gru": "mirror: GRU", "mirror_logreg": "mirror: logreg", "mirror_cnn": "mirror: CNN"}


def mirror_run(a):
    env = dict(os.environ, SDL_VIDEODRIVER="dummy", PYTHONPATH=str(ROOT / "src"))
    subprocess.run([sys.executable, "-m", "buddy_platformer.mirror_train", "kindbench", "--buddies", a.buddies,
                    "--seeds", a.seeds, "--workers", str(a.workers), "--out", str(RESULTS / "kindbench.jsonl")],
                   env=env, check=True)


def mirror_report(a):
    rows = [json.loads(l) for l in open(RESULTS / "kindbench.jsonl")]
    buddies = [b for b in a.buddies.split(",") if any(r["buddy"] == b for r in rows)]
    ks = sorted({r["partner_k"] for r in rows})
    print("### 3. Mirroring: does it treat you as you treat it? (held-out towers)\n")
    print("Buddy's selfish rate (second half of each tower) by the partner's kindness k:\n")
    out = []
    for b in buddies:
        rs = [r for r in rows if r["buddy"] == b and None not in r["selfish_late"]]
        cells = [MIRROR_LABEL.get(b, b)]
        for k in ks:
            v = [r["selfish_late"][1] for r in rs if r["partner_k"] == k]
            cells.append(f"{np.mean(v):.2f}" if v else "-")
        out.append(cells)
    partner = [f"{np.mean([r['selfish_late'][0] for r in rows if r['partner_k'] == k and r['selfish_late'][0] is not None]):.2f}"
               for k in ks]
    out.append(["(the partner itself)"] + partner)
    print(table(["buddy", *[f"k={k:g}" for k in ks]], out))

    def slope(items):
        x = np.array([r["selfish_late"][0] for r in items])
        y = np.array([r["selfish_late"][1] for r in items])
        return float(np.polyfit(x, y, 1)[0]) if len(items) > 2 and x.std() > 0 else float("nan")

    def gap(items):
        return float(np.mean([abs(r["selfish_late"][0] - r["selfish_late"][1]) for r in items])) if items else float("nan")

    print("\nSlope of buddy selfishness on partner selfishness (1 = mirrors, 0 = ignores), 95% CI over towers:\n")
    out = []
    groups = {}
    for b in buddies:
        rs = [r for r in rows if r["buddy"] == b and None not in r["selfish_late"]]
        g = defaultdict(list)
        for r in rs:
            g[r["seed"]].append(r)
        groups[b] = g
        out.append([MIRROR_LABEL.get(b, b), fmt_ci(slope(rs), *boot_ci(g, slope), nd=2),
                    fmt_ci(gap(rs), *boot_ci(g, gap), nd=2), f"{np.mean([r['cleared'] for r in rows if r['buddy'] == b]):.1f}",
                    len(rs)])
    print(table(["buddy", "slope", "|partner - buddy|", "rooms cleared", "towers"], out))
    if "fixed" in groups:
        print("\nPaired vs the fixed persona (slope difference):\n")
        out = []
        for b in buddies:
            if b == "fixed":
                continue
            est, lo, hi, p = boot_diff(groups[b], groups["fixed"], slope)
            out.append([MIRROR_LABEL.get(b, b), f"{est:+.2f} [{lo:+.2f}, {hi:+.2f}]", fmt_p(p)])
        print(table(["buddy", "slope minus fixed", "p"], out))


# -- 4. continual -------------------------------------------------------------------------------
def continual_report(a):
    """Prequential on each fold's held-out towers, starting from that fold's trained net."""
    import torch

    from .mirror_train import make_net, population_prior, to_sequences

    res, fold_nets, _ = cv_predictions(a.data, cache=a.cache)
    seqs = to_sequences(pickle.load(open(a.data, "rb")))
    rng = np.random.default_rng(0)
    methods = ("frozen", "fine-tune", "fine-tune + replay")
    adapt = {(arch, m): [] for arch in a.archs.split(",") for m in methods}
    forget = {(arch, m): [] for arch in a.archs.split(",") for m in methods}

    def seq_loss(net, batch):
        from .mirror_train import _pad

        X, cat, y, msk = _pad(batch)
        lg = net(torch.as_tensor(X)).gather(2, torch.as_tensor(cat)[..., None]).squeeze(-1)
        l = torch.nn.functional.binary_cross_entropy_with_logits(lg, torch.as_tensor(y), reduction="none")
        return (l * torch.as_tensor(msk)).sum() / max(1, msk.sum())

    for fi, fd in enumerate(fold_nets):
        test = [s for s in seqs if s["seed"] in set(fd["test_seeds"])]
        train_s = [s for s in seqs if s["seed"] not in set(fd["test_seeds"])]
        for arch in a.archs.split(","):
            print(f"  fold {fi + 1}/5 {arch}", file=sys.stderr, flush=True)
            base = fd["nets"][arch]
            for si, s in enumerate(test):
                others = [t for j, t in enumerate(test) if j != si and t["seed"] != s["seed"]][:20]
                for m in methods:
                    net = make_net(32, arch)
                    net.load_state_dict(base)
                    opt = torch.optim.SGD(net.parameters(), lr=a.lr)
                    idx = np.flatnonzero(s["mask"])
                    for t in idx:
                        net.eval()
                        with torch.no_grad():
                            p = float(torch.sigmoid(net(torch.as_tensor(s["X"][None]))[0, t, s["cat"][t]]))
                        p = min(1 - 1e-4, max(1e-4, p))
                        y = s["y"][t]
                        adapt[(arch, m)].append({"tower": s["seed"], "p": p, "y": float(y)})
                        if m == "frozen":
                            continue
                        prefix = {"X": s["X"][:t + 1], "cat": s["cat"][:t + 1], "y": s["y"][:t + 1], "mask": s["mask"][:t + 1]}
                        net.train()
                        for _ in range(a.steps):
                            batch = [prefix]
                            if m.endswith("replay"):
                                batch += [train_s[i] for i in rng.integers(0, len(train_s), a.replay)]
                            loss = seq_loss(net, batch)
                            opt.zero_grad()
                            loss.backward()
                            opt.step()
                    net.eval()
                    for o in others:
                        with torch.no_grad():
                            ps = torch.sigmoid(net(torch.as_tensor(o["X"][None]))[0]).numpy()
                        for t in np.flatnonzero(o["mask"]):
                            p = min(1 - 1e-4, max(1e-4, float(ps[t, o["cat"][t]])))
                            forget[(arch, m)].append({"tower": s["seed"], "p": p, "y": float(o["y"][t])})
    print(f"### 4. Continual learning: frozen vs online fine-tuning (SGD lr {a.lr}, {a.steps} steps per choice,"
          f" replay {a.replay} training towers per step)\n")
    rows = []
    for (arch, m), it in adapt.items():
        g = by_tower(it)
        f = forget[(arch, m)]
        rows.append([PRED_LABEL[arch], m, fmt_ci(logloss(it), *boot_ci(g, logloss)), fmt_ci(accuracy(it), *boot_ci(g, accuracy), pct=True),
                     fmt_ci(logloss(f), *boot_ci(by_tower(f), logloss))])
    print(table(["model", "update", "adaptation: log-loss on you", "accuracy on you", "forgetting: log-loss on others"], rows))
    print("\nPaired vs frozen (log-loss difference on you, negative = learning helped):\n")
    rows = []
    for arch in a.archs.split(","):
        for m in methods[1:]:
            est, lo, hi, p = boot_diff(by_tower(adapt[(arch, m)]), by_tower(adapt[(arch, "frozen")]), logloss)
            e2, l2, h2, p2 = boot_diff(by_tower(forget[(arch, m)]), by_tower(forget[(arch, "frozen")]), logloss)
            rows.append([PRED_LABEL[arch], m, f"{est:+.3f} [{lo:+.3f}, {hi:+.3f}]", fmt_p(p), f"{e2:+.3f} [{l2:+.3f}, {h2:+.3f}]", fmt_p(p2)])
    print(table(["model", "update", "on you", "p", "on others (forgetting)", "p"], rows))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("task")
    t.add_argument("--run", action="store_true")
    t.add_argument("--models", type=lambda s: s.split(","), default=TASK_MODELS)
    t.add_argument("--seeds", default="200-205")
    t.add_argument("--workers", type=int, default=6)
    for name in ("predict", "continual"):
        p = sub.add_parser(name)
        p.add_argument("--data", default=str(ROOT / "data" / "mirror_decisions_it8.pkl"))
        p.add_argument("--cache", default=str(ROOT / "data" / "suite_cv.pkl"))
        if name == "continual":
            p.add_argument("--archs", default="mlp,gru")
            p.add_argument("--lr", type=float, default=0.05)
            p.add_argument("--steps", type=int, default=2)
            p.add_argument("--replay", type=int, default=4)
    m = sub.add_parser("mirror")
    m.add_argument("--run", action="store_true")
    m.add_argument("--buddies", default="fixed,counts,mirror_mlp,mirror_gru")
    m.add_argument("--seeds", default="200-205")
    m.add_argument("--workers", type=int, default=6)
    a = ap.parse_args()
    if a.cmd == "task":
        if a.run:
            task_run(a)
        task_report(a)
    elif a.cmd == "predict":
        predict_report(a)
    elif a.cmd == "mirror":
        if a.run:
            mirror_run(a)
        mirror_report(a)
    else:
        continual_report(a)


if __name__ == "__main__":
    main()
