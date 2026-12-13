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
           "--modes", "self,p0,p1", "--seeds", a.seeds, "--workers", str(a.workers), "--resume"]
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
    failure_report(rows, models)


FAIL_REASONS = ("never left the floor", "climbed partway", "model's side up, partner's not",
                "partner's side up, model's not", "one up, one not (drives both)", "both up, not settled")


def failure_reason(r):
    """Why a failed trial failed, from the model's seat(s): how far it climbed and who was up at the end."""
    if "up_each" not in r:
        return None
    seats = (0, 1) if r["mode"] == "self" else ((0,) if r["mode"] == "p0" else (1,))
    other = [i for i in (0, 1) if i not in seats]
    up = r["up_each"]
    if all(up):
        return FAIL_REASONS[5]
    if other:
        if up[seats[0]]:
            return FAIL_REASONS[2]
        if up[other[0]]:
            return FAIL_REASONS[3]
    elif any(up):
        return FAIL_REASONS[4]
    if max(r["rose"][i] for i in seats) < 3:
        return FAIL_REASONS[0]
    return FAIL_REASONS[1]


def failure_report(rows, models):
    fails = [r for r in rows if not r["success"] and failure_reason(r)]
    if not fails:
        return
    print("\nWhy failed trials failed (the model's seat; 'up' = above the room at the 90 s limit;"
          " resets = falls out of the room or spike hits, mean per failed trial):\n")
    out = []
    for m in models:
        for seat, modes in (("both", ("self",)), ("w/ partner", ("p0", "p1"))):
            fs = [r for r in fails if r["model"] == m and r["mode"] in modes]
            n = sum(1 for r in rows if r["model"] == m and r["mode"] in modes)
            if not n:
                continue
            cnt = defaultdict(int)
            for r in fs:
                cnt[failure_reason(r)] += 1
            out.append([TASK_LABEL.get(m, m), seat, f"{len(fs)}/{n}"] + [cnt[c] for c in FAIL_REASONS]
                       + [f"{np.mean([r['resets'] for r in fs]):.1f}" if fs else "-"])
    print(table(["buddy", "seat", "failed", *FAIL_REASONS, "resets"], out))


# -- 2. predict ---------------------------------------------------------------------------------
ARCHS = ("logreg", "mlp", "cnn", "gru")
PRED_LABEL = {"oracle": "k-oracle (knows the persona's kindness k; reference)", "prior": "prior (population rate)", "counts": "counts (your rate)", "logreg": "logistic regression",
              "mlp": "MLP", "cnn": "causal CNN", "gru": "GRU"}


def folds(seqs, k=5):
    seeds = sorted({s["seed"] for s in seqs})
    for f in range(k):
        test = set(seeds[f::k])
        yield [s for s in seqs if s["seed"] not in test], [s for s in seqs if s["seed"] in test]


def decision_meta(s):
    """Per step of a sequence (only the target's steps matter): the persona's kindness at that moment,
    and for a persona that changed kindness, how many of its own decisions since the change
    (-1 = before it; None = never changed). Reciprocal personas also drift with treatment."""
    ks = s.get("k") or [None]
    cf = s.get("change_frame")
    out, since = [], 0
    for i, m in enumerate(s["mask"]):
        after = cf is not None and s["frame"][i] >= cf
        k = ks[-1] if after else ks[0]
        sc = None if cf is None else (since if after else -1)
        out.append({"k": k, "sc": sc, "dk": abs(ks[-1] - ks[0]) if len(ks) > 1 else 0.0, "recip": s.get("reciprocal")})
        if m and after:
            since += 1
    return out


def fit_oracle(seqs):
    """The k-oracle: per category, a logistic regression of the choice on the persona's current
    kindness k (and reciprocity), fit on the training towers. It knows who you are; nothing can
    beat it much without seeing the per-category noise."""
    from sklearn.linear_model import LogisticRegression

    X, Y = [], []
    for s in seqs:
        meta = decision_meta(s)
        for i, m in enumerate(s["mask"]):
            if m and meta[i]["k"] is not None:
                X.append(_oracle_x(meta[i], s["cat"][i]))
                Y.append(int(s["y"][i]))
    return LogisticRegression(C=1.0, max_iter=2000).fit(np.array(X), np.array(Y))


def _oracle_x(meta, c):
    from .mirror import CATS

    oh = np.zeros(len(CATS))
    oh[c] = 1.0
    r = float(meta["recip"] or 0.0)
    return np.concatenate([oh, oh * meta["k"], [r, r * meta["k"]]])


def predictions(seqs, prior, net=None, kind="counts", oracle=None):
    """-> list of dicts, one per target decision: tower, p, y, cat, seen (target decisions before),
    plus the persona's kindness then (k), decisions since a change of kindness (sc), its size (dk)."""
    import torch

    from .mirror import CATS, CountsPredictor

    out = []
    for s in seqs:
        if net is not None:
            with torch.no_grad():
                ps = torch.sigmoid(net(torch.as_tensor(s["X"])[None])[0]).numpy()
        pred = CountsPredictor(prior)
        meta = decision_meta(s)
        seen = 0
        for i, (c, y, m) in enumerate(zip(s["cat"], s["y"], s["mask"])):
            if not m:
                continue
            if kind == "oracle":  # knows the persona's current kindness (a reference, not a method)
                p = float(oracle.predict_proba(_oracle_x(meta[i], c)[None])[0, 1])
            else:
                p = float(ps[i, c]) if net is not None else (prior[CATS[c]] if kind == "prior" else pred.p_selfish(CATS[c]))
            out.append({"tower": s["seed"], "p": min(1 - 1e-4, max(1e-4, p)), "y": float(y), "cat": int(c), "seen": seen,
                        **meta[i]})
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
    from .mirror_train import population_prior, to_sequences, train_early

    cache = cache or str(ROOT / "data" / f"suite_cv_{Path(data).stem}.pkl")
    if Path(cache).exists() and Path(cache).stat().st_mtime > Path(data).stat().st_mtime:
        return pickle.load(open(cache, "rb"))  # (a cache older than its data is stale: recomputed)
    seqs = to_sequences(pickle.load(open(data, "rb")))
    res = defaultdict(list)
    fold_nets = []
    for fi, (tr, te) in enumerate(folds(seqs)):
        prior = population_prior(tr)
        res["oracle"] += predictions(te, prior, kind="oracle", oracle=fit_oracle(tr))
        res["prior"] += predictions(te, prior, kind="prior")
        res["counts"] += predictions(te, prior, kind="counts")
        nets = {}
        for arch in ARCHS:
            print(f"  fold {fi + 1}/5: {arch}", file=sys.stderr, flush=True)
            net = train_early(tr, f"suite_tmp_{arch}", epochs, arch=arch, wd=1e-4 if arch in ("mlp", "cnn") else 0.0)
            res.setdefault("epochs", {}).setdefault(arch, []).append(net.best_epochs)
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
    ep = res.get("epochs", {})
    towers = len(by_tower(res["prior"]))
    print(f"### 2. Prediction: does it know you? (5-fold CV over {towers} towers, {n} predicted choices)\n")
    if ep:
        print("Training: Adam lr 3e-3, up to 40 epochs; the number of epochs is chosen per fold by early stopping on"
              " every 5th training tower (never the test fold), then retrained on all training towers. Chosen epochs per"
              " fold: " + "; ".join(f"{a} {v}" for a, v in ep.items()) + "\n")
    data_sanity(res["prior"])
    rows = []
    for m in ("prior", "counts", *ARCHS, "oracle"):
        if m not in res:
            continue
        g = by_tower(res[m])
        rows.append([PRED_LABEL[m], fmt_ci(logloss(res[m]), *boot_ci(g, logloss)),
                     fmt_ci(accuracy(res[m]), *boot_ci(g, accuracy), pct=True), f"{brier(res[m]):.3f}", f"{ece(res[m]):.3f}"])
    print(table(["predictor", "log-loss (lower better)", "accuracy", "Brier", "calibration error"], rows))
    print("\nPaired log-loss differences (negative = the first is better), bootstrap over towers;"
          " p adjusted for the number of comparisons in this table (Holm):\n")
    rows, ps = [], []
    pairs = [(m, "counts") for m in ARCHS + ("prior",)] + [("mlp", "logreg"), ("gru", "mlp"), ("cnn", "mlp"), ("gru", "logreg")]
    for x, y in pairs:
        if x not in res or y not in res:
            continue
        est, lo, hi, p = boot_diff(by_tower(res[x]), by_tower(res[y]), logloss)
        rows.append([f"{PRED_LABEL[x]} - {PRED_LABEL[y]}", f"{est:+.3f} [{lo:+.3f}, {hi:+.3f}]", fmt_p(p)])
        ps.append(p)
    for r, q in zip(rows, holm(ps)):
        r.append(fmt_p(q))
    print(table(["comparison", "difference", "p", "p (Holm)"], rows))
    catch_report(res, ("prior", "counts", *ARCHS, "oracle"),
                 "Catch speed: personas whose kindness changed midway (by at least 0.3)")
    print("\nLearning curve: log-loss by how many of this player's choices it has seen:\n")
    bins = [(0, 0), (1, 2), (3, 5), (6, 10), (11, 20), (21, 999)]
    rows = []
    for lo, hi in bins:
        cells = [f"{lo}" if lo == hi else (f"{lo}-{hi}" if hi < 999 else f"{lo}+")]
        for m in ("prior", "counts", *ARCHS):
            it = [d for d in res.get(m, []) if lo <= d["seen"] <= hi]
            cells.append(f"{logloss(it):.3f}" if it else "-")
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


def holm(ps):
    """Holm-Bonferroni adjusted p-values (same order)."""
    order = sorted(range(len(ps)), key=lambda i: ps[i])
    out, run = [0.0] * len(ps), 0.0
    for r, i in enumerate(order):
        run = max(run, min(1.0, (len(ps) - r) * ps[i]))
        out[i] = run
    return out


def data_sanity(items):
    """The labels against the personas' latent kindness: k=0 must be mostly selfish, k=1 mostly kind."""
    print("Data check: the personas' selfish rate by their kindness k at the time (target decisions;"
          " P(selfish) = 1 - k + per-category noise, reciprocal personas drift with treatment):\n")
    rows = []
    for lo, hi in ((0, .2), (.2, .4), (.4, .6), (.6, .8), (.8, 1.01)):
        cells = [f"{lo:.1f}-{min(hi, 1):.1f}"]
        for rec in (False, True):
            it = [d for d in items if d["k"] is not None and lo <= d["k"] < hi and bool(d["recip"]) == rec]
            cells.append(f"{np.mean([d['y'] for d in it]):.2f} (n={len(it)})" if it else "-")
        rows.append(cells)
    print(table(["k", "selfish rate, not reciprocal", "selfish rate, reciprocal"], rows))
    print()


def catch_report(res, methods, title, min_dk=0.3):
    print(f"\n{title}: log-loss by the persona's own decisions since the change"
          " (fresh personas = the same people before any change):\n")
    bins = [(-1, -1, "before"), (0, 2, "0-2 after"), (3, 5, "3-5 after"), (6, 10, "6-10 after"), (11, 999, "11+ after")]
    rows = []
    for lo, hi, lab in bins:
        cells = [lab]
        n = 0
        for m in methods:
            it = [d for d in res.get(m, []) if d.get("sc") is not None and d["dk"] >= min_dk and lo <= d["sc"] <= hi]
            cells.append(f"{logloss(it):.3f}" if it else "-")
            n = max(n, len(it))
        rows.append(cells + [n])
    print(table(["decisions", *[PRED_LABEL.get(m, m).split(" (")[0] for m in methods], "n"], rows))


# -- 3. mirror ----------------------------------------------------------------------------------
MIRROR_LABEL = {"fixed": "fixed persona k=0.5 (hand-coded)", "counts": "mirror: counts", "mirror_mlp": "mirror: MLP",
                "mirror_gru": "mirror: GRU", "mirror_logreg": "mirror: logreg", "mirror_cnn": "mirror: CNN"}


MIRROR_OUT = "suite_mirror.jsonl"
SWITCH_OUT = "suite_mirror_switch.jsonl"


def mirror_run(a):
    env = dict(os.environ, SDL_VIDEODRIVER="dummy", PYTHONPATH=str(ROOT / "src"))
    base = [sys.executable, "-m", "buddy_platformer.mirror_train", "kindbench", "--buddies", a.buddies,
            "--workers", str(a.workers), "--rooms", str(a.rooms)]
    if not a.switch_only:
        subprocess.run(base + ["--seeds", a.seeds, "--ks", a.ks, "--out", str(RESULTS / MIRROR_OUT)], env=env, check=True)
    if a.switch:
        subprocess.run(base + ["--seeds", a.switch_seeds or a.seeds, "--switch", a.switch, "--switch-after",
                               str(a.switch_after), "--out", str(RESULTS / SWITCH_OUT)], env=env, check=True)


def _latest(path, key):
    if not path.exists():
        return []
    last = {}
    for l in open(path):
        r = json.loads(l)
        last[key(r)] = r  # a re-run replaces the earlier row
    return list(last.values())


def mirror_report(a):
    seeds_ok = set(range(*(lambda lo, hi: (lo, hi + 1))(*map(int, a.seeds.split("-")))))
    ks_ok = {float(k) for k in a.ks.split(",")}
    rows = [r for r in _latest(RESULTS / MIRROR_OUT, lambda r: (r["buddy"], r["partner_k"], r["seed"]))
            if r.get("switch_to") is None and r["seed"] in seeds_ok and r["partner_k"] in ks_ok]
    buddies = [b for b in a.buddies.split(",") if any(r["buddy"] == b for r in rows)]
    ks = sorted({r["partner_k"] for r in rows})
    seeds = sorted({r["seed"] for r in rows})
    print(f"### 3. Mirroring: does it treat you as you treat it? (towers {seeds[0]}-{seeds[-1]}, outside the"
          f" predictors' training seeds; up to {a.rooms} rooms per tower)\n")
    print("Buddy's selfish rate (second half of its decisions in each tower) by the partner's kindness k:\n")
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
    nd = [r["n"] for r in rows]
    print(f"\nDecisions per tower: partner median {np.median([n[0] for n in nd]):.0f}, buddy median"
          f" {np.median([n[1] for n in nd]):.0f}; runs with no late decision on either side are left out.")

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
    print(table(["buddy", "slope", "|partner - buddy|", "rooms cleared", "runs (tower x k)"], out))
    if "fixed" in groups:
        print("\nPaired differences (same towers and partners), bootstrap over towers; p Holm-adjusted over the table:\n")
        out, ps = [], []
        pairs = [(b, "fixed") for b in buddies if b != "fixed"] + [(b, "counts") for b in buddies if b not in ("fixed", "counts")]
        for x, y in pairs:
            if y not in groups:
                continue
            est, lo, hi, p = boot_diff(groups[x], groups[y], slope)
            e2, l2, h2, p2 = boot_diff(groups[x], groups[y], gap)
            out.append([f"{MIRROR_LABEL.get(x, x)} - {MIRROR_LABEL.get(y, y)}", f"{est:+.2f} [{lo:+.2f}, {hi:+.2f}]", p,
                        f"{e2:+.2f} [{l2:+.2f}, {h2:+.2f}]", p2])
            ps += [p, p2]
        adj = holm(ps)
        for i, r in enumerate(out):
            r[2], r[4] = f"{fmt_p(r[2])} ({fmt_p(adj[2 * i])})", f"{fmt_p(r[4])} ({fmt_p(adj[2 * i + 1])})"
        print(table(["comparison", "slope difference", "p (Holm)", "|gap| difference (negative = closer)", "p (Holm)"], out))
    switch_report(a)


def switch_report(a):
    """The partner changes kindness after its switch_after-th decision: the buddy's selfish rate over
    its own decisions, by how many partner decisions it has seen since the change."""
    rows = [r for r in _latest(RESULTS / SWITCH_OUT, lambda r: (r["buddy"], r["partner_k"], r.get("switch_to"), r["seed"]))
            if r.get("switch_to") is not None and "decisions" in r]
    if not rows:
        return
    buddies = [b for b in a.buddies.split(",") if any(r["buddy"] == b for r in rows)]
    sa = rows[0]["switch_after"]
    print(f"\n#### 3b. Catch speed: the partner turns from k to k' after its {sa}th decision"
          f" ({len({r['seed'] for r in rows})} towers per condition)\n")
    bins = [(-99, -1, "before"), (0, 2, "0-2"), (3, 5, "3-5"), (6, 10, "6-10"), (11, 99, "11+")]
    for k0, k1 in sorted({(r["partner_k"], r["switch_to"]) for r in rows}):
        print(f"Partner k={k0:g} -> k={k1:g}. Buddy's selfish rate (n decisions) by partner decisions seen since the change:\n")
        out = []
        trows = []
        for b in buddies + ["partner"]:
            cells = [MIRROR_LABEL.get(b, "(the partner itself)" if b == "partner" else b)]
            src = [r for r in rows if r["partner_k"] == k0 and r["switch_to"] == k1
                   and (r["buddy"] == b or (b == "partner" and r["buddy"] == buddies[0]))]
            per = defaultdict(list)
            for r in src:
                seen = 0
                for pid, _, s in r["decisions"]:
                    if pid == 0:
                        seen += 1
                    who = 0 if b == "partner" else 1
                    if pid == who:
                        rel = seen - sa if who == 1 else seen - 1 - sa
                        per[next(lab for lo, hi, lab in bins if lo <= rel <= hi)].append((r["seed"], s))
            for _, _, lab in bins:
                v = [s for _, s in per[lab]]
                cells.append(f"{np.mean(v):.2f} ({len(v)})" if v else "-")
            out.append(cells)
            if b != "partner":  # one number per buddy: the late selfish rate after the change, CI over towers
                g = defaultdict(list)
                for sd, s in per["6-10"] + per["11+"]:
                    g[sd].append(s)
                xs = [s for v in g.values() for s in v]
                if xs:
                    trows.append([cells[0], fmt_ci(float(np.mean(xs)), *boot_ci(g, lambda v: float(np.mean(v)) if v else float("nan")), nd=2), len(xs)])
        print(table(["", *[lab for _, _, lab in bins]], out))
        if trows:
            print(f"\nBuddy's selfish rate 6+ partner decisions after the change (target: the partner's new rate,"
                  f" about {1 - k1:.2f}), 95% CI over towers:\n")
            print(table(["buddy", "selfish rate", "n decisions"], trows))
        print()


# -- 4. continual -------------------------------------------------------------------------------
CONT_METHODS = ("frozen", "fine-tune", "fine-tune + replay")
LR_GRID = (0.01, 0.03, 0.1, 0.3)
STEPS_GRID = (1, 3)


def continual_run(seqs, fold_nets, fold_ids, archs, cfg, replay, methods=CONT_METHODS, n_others=20):
    """Prequential on the held-out towers of the given folds, from each fold's trained net:
    predict the target's next choice, see it, update (cfg[(arch, method)] = (lr, steps)).
    -> adapt, forget: {(arch, method): [prediction dicts]}."""
    import torch

    from .mirror_train import _pad, make_net

    adapt = {(arch, m): [] for arch in archs for m in methods}
    forget = {(arch, m): [] for arch in archs for m in methods}

    def seq_loss(net, batch):
        X, cat, y, msk = _pad(batch)
        lg = net(torch.as_tensor(X)).gather(2, torch.as_tensor(cat)[..., None]).squeeze(-1)
        l = torch.nn.functional.binary_cross_entropy_with_logits(lg, torch.as_tensor(y), reduction="none")
        return (l * torch.as_tensor(msk)).sum() / max(1, msk.sum())

    for fi in fold_ids:
        fd = fold_nets[fi]
        rng = np.random.default_rng(fi)
        test = [s for s in seqs if s["seed"] in set(fd["test_seeds"])]
        train_s = [s for s in seqs if s["seed"] not in set(fd["test_seeds"])]
        for arch in archs:
            print(f"  fold {fi + 1}/5 {arch}", file=sys.stderr, flush=True)
            base = fd["nets"][arch]
            for si, s in enumerate(test):
                others = [t for t in test if t["seed"] != s["seed"]][:n_others]
                meta = decision_meta(s)
                for m in methods:
                    lr, steps = cfg.get((arch, m), (0.0, 0))
                    net = make_net(32, arch)
                    net.load_state_dict(base)
                    opt = torch.optim.SGD(net.parameters(), lr=lr) if m != "frozen" else None
                    for t in np.flatnonzero(s["mask"]):
                        net.eval()
                        with torch.no_grad():
                            p = float(torch.sigmoid(net(torch.as_tensor(s["X"][None]))[0, t, s["cat"][t]]))
                        adapt[(arch, m)].append({"tower": s["seed"], "p": min(1 - 1e-4, max(1e-4, p)),
                                                 "y": float(s["y"][t]), **meta[t]})
                        if m == "frozen":
                            continue
                        prefix = {"X": s["X"][:t + 1], "cat": s["cat"][:t + 1], "y": s["y"][:t + 1], "mask": s["mask"][:t + 1]}
                        net.train()
                        for _ in range(steps):
                            batch = [prefix]
                            if m.endswith("replay"):
                                batch += [train_s[i] for i in rng.integers(0, len(train_s), replay)]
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
    return adapt, forget


def continual_report(a):
    """Tune lr/steps on the validation fold (fold 1's held-out towers), then test on folds 2-5."""
    from .mirror_train import to_sequences

    _, fold_nets, _ = cv_predictions(a.data, cache=a.cache)
    seqs = to_sequences(pickle.load(open(a.data, "rb")))
    archs = a.archs.split(",")
    val, test = [0], [1, 2, 3, 4]
    if a.lr is not None:  # fixed by hand: no tuning, test on every fold
        cfg = {(arch, m): (a.lr, a.steps) for arch in archs for m in CONT_METHODS[1:]}
        test = [0, 1, 2, 3, 4]
    else:
        print("### 4a. Continual learning: choosing the learning rate and steps on the validation fold"
              f" (fold 1, {len(fold_nets[0]['test_seeds'])} towers; never used for the test numbers)\n")
        print("Validation log-loss on the persona being adapted to:\n")
        rows, cfg = [], {}
        grid = [(lr, st) for lr in LR_GRID for st in STEPS_GRID]
        res = {}
        for lr, st in grid:
            c = {(arch, m): (lr, st) for arch in archs for m in CONT_METHODS[1:]}
            res[(lr, st)] = continual_run(seqs, fold_nets, val, archs, c, a.replay, methods=CONT_METHODS[1:])
        fz, _ = continual_run(seqs, fold_nets, val, archs, {}, a.replay, methods=("frozen",))
        for arch in archs:
            for m in CONT_METHODS[1:]:
                f0 = logloss(fz[(arch, "frozen")])
                scores = {g: logloss(res[g][0][(arch, m)]) for g in grid}
                best = min(grid, key=lambda g: scores[g])
                cfg[(arch, m)] = best
                rows.append([PRED_LABEL[arch], m, f"{f0:.3f}"] + [f"{scores[g]:.3f}" for g in grid]
                            + [f"lr {best[0]:g}, {best[1]} step(s)"])
        print(table(["model", "update", "frozen", *[f"lr {lr:g} x{st}" for lr, st in grid], "chosen (lowest log-loss)"], rows))
        print()
    adapt, forget = continual_run(seqs, fold_nets, test, archs, cfg, a.replay)
    n_t = sum(len(fold_nets[i]["test_seeds"]) for i in test)
    print(f"### 4. Continual learning: frozen vs online fine-tuning (SGD; replay {a.replay} training towers per step;"
          f" test folds {', '.join(str(i + 1) for i in test)}: {n_t} towers)\n")
    rows = []
    for (arch, m), it in adapt.items():
        g = by_tower(it)
        f = forget[(arch, m)]
        c = "-" if m == "frozen" else f"lr {cfg[(arch, m)][0]:g}, {cfg[(arch, m)][1]}"
        rows.append([PRED_LABEL[arch], m, c, fmt_ci(logloss(it), *boot_ci(g, logloss)),
                     fmt_ci(accuracy(it), *boot_ci(g, accuracy), pct=True),
                     fmt_ci(logloss(f), *boot_ci(by_tower(f), logloss)), len(it)])
    print(table(["model", "update", "lr, steps", "adaptation: log-loss on you", "accuracy on you",
                 "forgetting: log-loss on others", "n"], rows))
    print("\nPaired vs frozen (log-loss difference, negative = updating helped); p (Holm-adjusted over the table):\n")
    rows, ps = [], []
    for arch in archs:
        for m in CONT_METHODS[1:]:
            est, lo, hi, p = boot_diff(by_tower(adapt[(arch, m)]), by_tower(adapt[(arch, "frozen")]), logloss)
            e2, l2, h2, p2 = boot_diff(by_tower(forget[(arch, m)]), by_tower(forget[(arch, "frozen")]), logloss)
            rows.append([PRED_LABEL[arch], m, f"{est:+.3f} [{lo:+.3f}, {hi:+.3f}]", p, f"{e2:+.3f} [{l2:+.3f}, {h2:+.3f}]", p2])
            ps += [p, p2]
    adj = holm(ps)
    for i, r in enumerate(rows):
        r[3], r[5] = f"{fmt_p(r[3])} ({fmt_p(adj[2 * i])})", f"{fmt_p(r[5])} ({fmt_p(adj[2 * i + 1])})"
    print(table(["model", "update", "on you", "p (Holm)", "on others (forgetting)", "p (Holm)"], rows))
    for arch in archs:
        catch_report({m: adapt[(arch, m)] for m in CONT_METHODS}, CONT_METHODS,
                     f"Catch speed, {PRED_LABEL[arch]}: personas whose kindness changed midway (by at least 0.3)")


def main():
    from .world import legacy_social

    legacy_social()  # the kindness benchmark scores social acts (the game does not)
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    t = sub.add_parser("task")
    t.add_argument("--run", action="store_true")
    t.add_argument("--models", type=lambda s: s.split(","), default=TASK_MODELS)
    t.add_argument("--seeds", default="200-205")
    t.add_argument("--workers", type=int, default=4)
    for name in ("predict", "continual"):
        p = sub.add_parser(name)
        p.add_argument("--data", default=str(ROOT / "data" / "mirror_decisions_it8.pkl"))
        p.add_argument("--cache", default=None, help="CV predictions cache (default data/suite_cv_<data>.pkl)")
        if name == "continual":
            p.add_argument("--archs", default="mlp,gru")
            p.add_argument("--lr", type=float, default=None, help="fix the learning rate (default: tune on fold 1)")
            p.add_argument("--steps", type=int, default=2)
            p.add_argument("--replay", type=int, default=4)
    m = sub.add_parser("mirror")
    m.add_argument("--run", action="store_true")
    m.add_argument("--buddies", default="fixed,counts,mirror_logreg,mirror_mlp,mirror_cnn,mirror_gru")
    m.add_argument("--seeds", default="280-291", help="towers outside the predictors' training seeds (100-189)")
    m.add_argument("--rooms", type=int, default=6)
    m.add_argument("--workers", type=int, default=4)
    m.add_argument("--switch", default="0:1,1:0", help="catch-speed runs: partner k -> k' midway ('' = none)")
    m.add_argument("--switch-after", type=int, default=8)
    m.add_argument("--switch-only", action="store_true")
    m.add_argument("--ks", default="0,0.25,0.5,0.75,1", help="partner kindness levels")
    m.add_argument("--switch-seeds", default="", help="towers for the catch-speed runs (default: --seeds)")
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
