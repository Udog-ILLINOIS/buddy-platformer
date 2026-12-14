"""The mimic experiments. Each writes data/results/mimic_<name>.jsonl and prints a report.

  python -m buddy_platformer.mimic.experiments scratch      # 1. model families from scratch
  python -m buddy_platformer.mimic.experiments style        # 2. style encoder: z from m minutes of you
  python -m buddy_platformer.mimic.experiments watch        # 3. "watch me" weighting
  python -m buddy_platformer.mimic.experiments continual    # 4. learning one person as they play
  python -m buddy_platformer.mimic.experiments report scratch|style|watch|continual

Data: synthetic population 0 (32 people, towers 0-3) for training, its last 4 people held out for
validation (early stopping); population 1 (8 other people, towers 4-7) for testing. Every number on
the test set is over people and towers the models never saw. Confidence intervals resample people.
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
import torch

from ..suite import RESULTS, boot_ci, boot_diff, fmt_ci, fmt_p, holm, table
from . import dataset
from .models import KINDS, Policy
from .train import STATS, Data, by_user, evaluate, fit

VAL_USERS = {f"u0_{i:02d}" for i in range(28, 32)}
def _accel():
    if torch.backends.mps.is_available():
        return "mps"
    return "cuda" if torch.cuda.is_available() else "cpu"


DEVICE = {"cnn": _accel(), "gru": _accel()}  # Apple GPU here, CUDA or CPU on a cloud machine


def log(*a):
    print(*a, flush=True)


def load_split(prefix: str) -> list[dict]:
    return dataset.load_seats(sorted(dataset.CACHE.glob(f"{prefix}_*.npz")))


def population_splits():
    t0 = time.time()
    import os

    if os.environ.get("MIMIC_TRAIN_SPLIT"):  # e.g. "c0": train on the coded bot's play instead
        seats = load_split(os.environ["MIMIC_TRAIN_SPLIT"])
        names = sorted({s["name"] for s in seats})
        held = set(names[-4:])  # the last 4 games: validation
        train = Data([s for s in seats if s["name"] not in held])
        val = Data([s for s in seats if s["name"] in held])
        test = Data(load_split("p1"))
        log(f"data ({os.environ['MIMIC_TRAIN_SPLIT']}): train {len(train):,} frames, val {len(val):,}")
        return train, val, test
    pop = load_split("p0")

    extra = [p for p in os.environ.get("MIMIC_EXTRA_POPS", "").split(",") if p]  # e.g. "p2": more people
    more = [s for p in extra for s in load_split(p)]
    train = Data([s for s in pop if s["user"] not in VAL_USERS] + more)
    val = Data([s for s in pop if s["user"] in VAL_USERS])
    test = Data(load_split("p1"))
    log(f"data: train {len(train):,} frames ({len(train.seats)} seqs), val {len(val):,}, test {len(test):,}"
        f"  ({time.time() - t0:.0f}s)")
    return train, val, test


def train_cfg(kind: str, steps: int) -> dict:
    if kind == "prior":
        return {"steps": min(steps, 1500), "lr": 1e-2}
    if kind == "gru":
        return {"steps": steps, "batch": 16 * 96, "seq_len": 96, "burn": 32}
    return {"steps": steps}


def out_path(name):
    return RESULTS / f"mimic_{name}.jsonl"


def append(name, row):
    RESULTS.mkdir(parents=True, exist_ok=True)
    with open(out_path(name), "a") as f:
        f.write(json.dumps(row) + "\n")


def read(name):
    p = out_path(name)
    return [json.loads(ln) for ln in open(p)] if p.exists() else []


# -- 1. model families from scratch ---------------------------------------------------------------
def run_scratch(a):
    train, val, test = population_splits()
    done = {(r["kind"], r["seed"]) for r in read("scratch")}
    for seed in range(a.seeds):
        for kind in a.kinds.split(","):
            if (kind, seed) in done:
                continue
            log(f"[{kind} seed {seed}]")
            t0 = time.time()
            net = Policy(kind, train.d_in)
            dev = DEVICE.get(kind, "cpu")
            fit(net, train, val, seed=seed, device=dev, log=log, **train_cfg(kind, a.steps))
            m = evaluate(net, test, device=dev, per_seat=True)
            row = {"kind": kind, "seed": seed, "secs": round(time.time() - t0), **m}
            append("scratch", row)
            log(f"  test: " + "  ".join(f"{k} {v:.4f}" for k, v in m.items() if isinstance(v, float)))
            if seed == 0:
                path = dataset.CACHE.parent / "models" / f"scratch_{kind}.pt"
                path.parent.mkdir(parents=True, exist_ok=True)
                torch.save({"kind": kind, "d_in": train.d_in, "state": net.to("cpu").state_dict()}, path)


def report_scratch():
    rows = read("scratch")
    kinds = [k for k in KINDS if any(r["kind"] == k for r in rows)]
    lines = ["### 1. Model families from scratch (held-out people, unseen towers)", ""]
    head = ["model", "seeds", "NLL (nats/frame)", "move acc", "move acc at changes", "AP jump", "AP interact"]
    body = []
    groups = {}
    for k in kinds:
        rs = [r for r in rows if r["kind"] == k]
        seats = [s for r in rs for s in r["seats"]]  # pooled over training seeds
        g = by_user(seats)
        groups[k] = g
        cells = [k, len(rs)]
        for st in ("nll", "move_acc", "switch_acc"):
            v = STATS[st](seats)
            lo, hi = boot_ci(g, STATS[st], b=1000)
            cells.append(fmt_ci(v, lo, hi, pct=st != "nll"))
        cells += [f"{np.mean([r['ap_jump'] for r in rs]):.3f}", f"{np.mean([r['ap_act'] for r in rs]):.3f}"]
        body.append(cells)
    lines.append(table(head, body))
    if "prior" in groups and len(kinds) > 1:
        lines += ["", "Paired NLL differences against the prior (negative = better), Holm-adjusted:", ""]
        diffs = [(k, *boot_diff(groups[k], groups["prior"], STATS["nll"], b=1000)) for k in kinds if k != "prior"]
        adj = holm([d[4] for d in diffs])
        lines.append(table(["model", "NLL - prior", "p (Holm)"],
                           [[k, fmt_ci(e, lo, hi), fmt_p(p)] for (k, e, lo, hi, _), p in zip(diffs, adj)]))
    return "\n".join(lines)


# -- 2. style encoder ---------------------------------------------------------------------------
STYLE_MINUTES = (0, 1, 2, 5, 10)


def style_path(base, watch_w=1.0, seed=0, contrast=0.0, ctx_win=0):
    tag = ("" if watch_w == 1.0 else f"_w{watch_w:g}") + ("" if not contrast else f"_c{contrast:g}") + \
        ("" if not ctx_win else f"_cw{ctx_win}")
    return dataset.CACHE.parent / "models" / f"style_{base}{tag}_s{seed}.pt"


def get_style(base, train, val, steps, watch_w=1.0, seed=0, contrast=0.0, ctx_win=0):
    from .style import StylePolicy, fit_style

    path = style_path(base, watch_w, seed, contrast, ctx_win)
    net = StylePolicy(base, train.d_in, ctx_win=ctx_win)
    dev = DEVICE.get(base, "cpu")
    if path.exists():
        net.load_state_dict(torch.load(path)["state"])
        return net.to(dev)
    fit_style(net, train, val, steps=steps, watch_w=watch_w, seed=seed, device=dev, log=log, contrast=contrast)
    path.parent.mkdir(parents=True, exist_ok=True)
    torch.save({"kind": net.kind, "d_in": train.d_in, "state": net.to("cpu").state_dict(), "ctx_win": ctx_win}, path)
    return net.to(dev)


def run_style(a):
    from .style import eval_personal

    train, val, test = population_splits()
    done = {(r["base"], r["seed"], r.get("contrast", 0.0), r.get("ctx_win", 0)) for r in read("style")}
    for seed in range(a.seeds):
        for base in a.kinds.split(","):
            if (base, seed, a.contrast, a.ctx_win) in done:
                continue
            log(f"[style-{base} seed {seed} contrast {a.contrast:g} ctx_win {a.ctx_win}]")
            net = get_style(base, train, val, a.steps, seed=seed, contrast=a.contrast, ctx_win=a.ctx_win)
            res = eval_personal(net, test, STYLE_MINUTES, device=DEVICE.get(base, "cpu"))
            append("style", {"base": base, "seed": seed, "contrast": a.contrast, "ctx_win": a.ctx_win,
                             "identify": identify(net, test, DEVICE.get(base, "cpu")),
                             "by_minutes": {str(m): r for m, r in res.items()}})
            log("  " + "  ".join(f"{m} min: {r['nll']:.4f}" for m, r in res.items()))


def identify(net, data, dev):
    """Behavioural stylometry check: z from one session of a held-out person, matched to the nearest
    centroid of everyone's other sessions. Returns the share identified correctly (chance = 1 / people)."""
    from .style import personalize

    Z, U = [], []
    for s in data.seats:
        d = Data([s])
        Z.append(personalize(net, d, np.arange(len(d)), device=dev, max_frames=4096)[0].cpu().numpy())
        U.append(s["user"])
    Z, U = np.array(Z), np.array(U)
    ok = 0
    for i in range(len(Z)):
        others = np.arange(len(Z)) != i
        cents = {u: Z[(U == u) & others].mean(0) for u in set(U)}
        ok += min(cents, key=lambda u: np.linalg.norm(Z[i] - cents[u])) == U[i]
    return {"acc": ok / len(Z), "chance": 1 / len(set(U))}


def report_style():
    rows = read("style")
    lines = ["### 2. Style encoder: NLL on a person's later sessions, given z from their first m minutes", ""]
    head = ["model"] + [f"{m} min" for m in STYLE_MINUTES] + ["10 min - 0 min"]
    body = []
    for base, c, cw in sorted({(r["base"], r.get("contrast", 0.0), r.get("ctx_win", 0)) for r in rows}):
        rs = [r for r in rows if r["base"] == base and r.get("contrast", 0.0) == c and r.get("ctx_win", 0) == cw]
        seats = {m: [s for r in rs for s in r["by_minutes"][str(m)]["seats"]] for m in STYLE_MINUTES}
        ids = [r["identify"]["acc"] for r in rs if "identify" in r]
        cells = [f"style-{base}{' + identity loss' if c else ''}{' + sequence encoder' if cw else ''} ({len(rs)} seeds"
                 + (f"; identifies {100 * np.mean(ids):.0f}% of people" if ids else "") + ")"]
        for m in STYLE_MINUTES:
            g = by_user(seats[m])
            lo, hi = boot_ci(g, STATS["nll"], b=1000)
            cells.append(fmt_ci(STATS["nll"](seats[m]), lo, hi))
        e, lo, hi, p = boot_diff(by_user(seats[10]), by_user(seats[0]), STATS["nll"], b=1000)
        cells.append(f"{fmt_ci(e, lo, hi)} p={fmt_p(p)}")
        body.append(cells)
    lines.append(table(head, body))
    return "\n".join(lines)


# -- 3. "watch me" weighting -----------------------------------------------------------------------
WATCH_WS = (1.0, 3.0, 10.0)


def run_watch(a):
    train, val, test = population_splits()
    kind = a.kinds.split(",")[0]
    done = {(r["kind"], r["w"], r["seed"]) for r in read("watch")}
    held = Data([s for s in test.seats if s["watch"].any()])  # people who ever said "watch me"
    w_only = Data([{**s, **{k: s[k][s["watch"] == 1] for k in ("x", "chunk", "move", "jump", "act", "down", "watch")}}
                   for s in held.seats])
    rest = Data([{**s, **{k: s[k][s["watch"] == 0] for k in ("x", "chunk", "move", "jump", "act", "down", "watch")}}
                 for s in held.seats])
    for seed in range(a.seeds):
        for w in WATCH_WS:
            if (kind, w, seed) in done:
                continue
            log(f"[{kind} watch x{w:g} seed {seed}]")
            net = Policy(kind, train.d_in)
            dev = DEVICE.get(kind, "cpu")
            fit(net, train, val, seed=seed, device=dev, log=log, watch_w=w, **train_cfg(kind, a.steps))
            mw = evaluate(net, w_only, device=dev, per_seat=True)
            mr = evaluate(net, rest, device=dev, per_seat=True)
            append("watch", {"kind": kind, "w": w, "seed": seed, "watched": mw, "rest": mr})
            log(f"  watched frames {mw['nll']:.4f}   other frames {mr['nll']:.4f}")


def report_watch():
    rows = read("watch")
    lines = ["### 3. \"Watch me\" weighting (held-out people who held interact to teach)", ""]
    head = ["model", "weight", "NLL on watched frames", "NLL on other frames", "watched: vs x1"]
    body = []
    for kind in sorted({r["kind"] for r in rows}):
        base = [s for r in rows if r["kind"] == kind and r["w"] == 1.0 for s in r["watched"]["seats"]]
        for w in WATCH_WS:
            rs = [r for r in rows if r["kind"] == kind and r["w"] == w]
            if not rs:
                continue
            sw = [s for r in rs for s in r["watched"]["seats"]]
            so = [s for r in rs for s in r["rest"]["seats"]]
            c = [kind, f"x{w:g}"]
            for ss in (sw, so):
                lo, hi = boot_ci(by_user(ss), STATS["nll"], b=1000)
                c.append(fmt_ci(STATS["nll"](ss), lo, hi))
            if w != 1.0 and base:
                e, lo, hi, p = boot_diff(by_user(sw), by_user(base), STATS["nll"], b=1000)
                c.append(f"{fmt_ci(e, lo, hi)} p={fmt_p(p)}")
            else:
                c.append("")
            body.append(c)
    lines.append(table(head, body))
    return "\n".join(lines)


# -- 3b. keyframe-focused weighting (the copycat problem) ------------------------------------------
KEY_WS = (1.0, 5.0, 20.0)


def run_key(a):
    train, val, test = population_splits()
    done = {(r["kind"], r["key_w"], r["seed"]) for r in read("keyframe")}
    for seed in range(a.seeds):
        for kind in a.kinds.split(","):
            for kw in KEY_WS:
                if (kind, kw, seed) in done:
                    continue
                log(f"[{kind} keyframes x{kw:g} seed {seed}]")
                net = Policy(kind, train.d_in)
                dev = DEVICE.get(kind, "cpu")
                fit(net, train, val, seed=seed, device=dev, log=log, key_w=kw, **train_cfg(kind, a.steps))
                m = evaluate(net, test, device=dev, per_seat=True)
                append("keyframe", {"kind": kind, "key_w": kw, "seed": seed, **m})
                log("  test: " + "  ".join(f"{k} {v:.4f}" for k, v in m.items() if isinstance(v, float)))
                path = dataset.CACHE.parent / "models" / f"keyframe_{kind}_k{kw:g}_s{seed}.pt"
                torch.save({"kind": kind, "d_in": train.d_in, "state": net.to("cpu").state_dict()}, path)


def report_key():
    rows = read("keyframe")
    lines = ["### 3b. Keyframe-focused weighting (frames where the person changes move count k times)", ""]
    head = ["model", "k", "NLL", "move acc", "move acc at changes", "AP jump"]
    body = []
    for kind in sorted({r["kind"] for r in rows}):
        for kw in KEY_WS:
            rs = [r for r in rows if r["kind"] == kind and r["key_w"] == kw]
            if not rs:
                continue
            seats = [x for r in rs for x in r["seats"]]
            c = [kind, f"x{kw:g}"]
            for st in ("nll", "move_acc", "switch_acc"):
                lo, hi = boot_ci(by_user(seats), STATS[st], b=1000)
                c.append(fmt_ci(STATS[st](seats), lo, hi, pct=st != "nll"))
            c.append(f"{np.mean([r['ap_jump'] for r in rs]):.3f}")
            body.append(c)
    lines.append(table(head, body))
    return "\n".join(lines)


# -- 3c. past-motion dropout (the inertia problem) -------------------------------------------------
MDS = (0.25, 0.5)


def run_inertia(a):
    train, val, test = population_splits()
    done = {(r["kind"], r["md"], r["seed"]) for r in read("inertia")}
    for seed in range(a.seeds):
        for kind in a.kinds.split(","):
            for md in MDS:
                if (kind, md, seed) in done:
                    continue
                log(f"[{kind} motion dropout {md} seed {seed}]")
                net = Policy(kind, train.d_in)
                net.inp.motion_dropout = md
                dev = DEVICE.get(kind, "cpu")
                fit(net, train, val, seed=seed, device=dev, log=log, **train_cfg(kind, a.steps))
                m = evaluate(net, test, device=dev, per_seat=True)
                append("inertia", {"kind": kind, "md": md, "seed": seed, **m})
                log("  test: " + "  ".join(f"{k} {v:.4f}" for k, v in m.items() if isinstance(v, float)))
                path = dataset.CACHE.parent / "models" / f"inertia_{kind}_md{md:g}_s{seed}.pt"
                torch.save({"kind": kind, "d_in": train.d_in, "state": net.to("cpu").state_dict()}, path)


def report_inertia():
    rows = read("inertia") + [{**r, "md": 0.0} for r in read("scratch") if r["kind"] == "gru"]
    lines = ["### 3c. Past-motion dropout (own velocity hidden on a share of training frames)", ""]
    body = []
    for kind in sorted({r["kind"] for r in rows}):
        for md in (0.0, *MDS):
            rs = [r for r in rows if r["kind"] == kind and r["md"] == md]
            if not rs:
                continue
            seats = [x for r in rs for x in r["seats"]]
            c = [kind, f"{md:g}", len(rs)]
            for st in ("nll", "move_acc", "switch_acc"):
                lo, hi = boot_ci(by_user(seats), STATS[st], b=1000)
                c.append(fmt_ci(STATS[st](seats), lo, hi, pct=st != "nll"))
            body.append(c)
    lines.append(table(["model", "dropout", "seeds", "NLL", "move acc", "move acc at changes"], body))
    return "\n".join(lines)


# -- 4. continual learning -------------------------------------------------------------------------
def run_continual(a):
    from .continual import METHODS, run_person

    train, val, test = population_splits()
    kind = a.kinds.split(",")[0]
    dev = DEVICE.get(kind, "cpu")
    path = dataset.CACHE.parent / "models" / f"scratch_{kind}.pt"
    base = Policy(kind, train.d_in)
    base.load_state_dict(torch.load(path)["state"])
    style_base = get_style(kind, train, val, a.steps)
    methods = a.methods.split(",") if a.methods else METHODS
    done = {(r["method"], r["user"], r["seed"]) for r in read("continual")}
    users = sorted(set(test.users))
    for seed in range(a.seeds):
        for u in users:
            seats = [s for s in test.seats if s["user"] == u]
            for m in methods:
                if (m, u, seed) in done:
                    continue
                r = run_person(m, base, style_base, train, val, seats, a.minutes, a.k, a.lr, 1.0, dev, seed,
                               ewc_lambda=a.ewc, fresh=lambda: Policy(kind, train.d_in))
                append("continual", {"method": m, "user": u, "seed": seed, "kind": kind, **r})
                pre = STATS["nll"](r["curve"])
                fin = STATS["nll"](r["final"]) if r["final"] else float("nan")
                log(f"  {u} {m:9s} prequential {pre:.4f}  later sessions {fin:.4f}  others {r['forget_nll']:.4f}")


def report_continual():
    from .continual import METHODS

    rows = read("continual")
    if not rows:
        return ""
    frozen_forget = np.mean([r["forget_nll"] for r in rows if r["method"] == "frozen"])
    lines = ["### 4. Continual learning: one person, one minute at a time", "",
             "prequential = each minute scored before the model learned from it (mean over the stream); "
             "later = their later sessions after the stream; forgetting = NLL on other people minus the "
             "population model's", ""]
    head = ["method", "prequential NLL", "later sessions NLL", "later: vs frozen", "forgetting"]
    body = []
    fz = by_user([s for r in rows if r["method"] == "frozen" for s in r["final"]])
    for m in METHODS:
        rs = [r for r in rows if r["method"] == m]
        if not rs:
            continue
        cur = [s for r in rs for s in r["curve"]]
        fin = [s for r in rs for s in r["final"]]
        c = [m]
        for ss in (cur, fin):
            lo, hi = boot_ci(by_user(ss), STATS["nll"], b=1000)
            c.append(fmt_ci(STATS["nll"](ss), lo, hi))
        if m != "frozen":
            e, lo, hi, p = boot_diff(by_user(fin), fz, STATS["nll"], b=1000)
            c.append(f"{fmt_ci(e, lo, hi)} p={fmt_p(p)}")
        else:
            c.append("")
        c.append(f"{np.mean([r['forget_nll'] for r in rs]) - frozen_forget:+.4f}")
        body.append(c)
    lines.append(table(head, body))
    # the learning curve: prequential NLL by minute
    lines += ["", "Prequential NLL by minute of the person's play:", ""]
    n = max(len(r["curve"]) for r in rows)
    head = ["method"] + [str(i + 1) for i in range(n)]
    body = []
    for m in METHODS:
        rs = [r for r in rows if r["method"] == m]
        if rs:
            body.append([m] + [f"{STATS['nll']([r['curve'][i] for r in rs if len(r['curve']) > i]):.3f}"
                               for i in range(n)])
    lines.append(table(head, body))
    return "\n".join(lines)


def report_closed():
    """The closed-loop rows of DAgger and GAIL runs: the last evaluated iteration of each, plus it 0."""
    lines = ["### 5. Closed loop: the mimic plays next to a partner (held-out people, unseen towers)", ""]
    for path in (sorted(RESULTS.glob("mimic_closed_*.jsonl")) + sorted(RESULTS.glob("mimic_dagger_*.jsonl"))
                 + sorted(RESULTS.glob("mimic_gail_*.jsonl"))):
        rows = [json.loads(ln) for ln in open(path)]
        ev = [r for r in rows if "mimic" in r]
        if not ev:
            continue
        name = path.stem.replace("mimic_", "")
        picks = [ev[0]] + ([ev[-1]] if len(ev) > 1 else [])
        for r in picks:
            lines += [closed_table(f"{name}, iteration {r['iter']}", closed_analysis(r)), ""]
    return "\n".join(lines)


REPORTS = {"scratch": report_scratch, "style": report_style, "watch": report_watch, "keyframe": report_key,
           "inertia": report_inertia,
           "continual": report_continual,
           "closed": report_closed}


def write_all():
    from datetime import date

    parts = [f"# Mimic results ({date.today()})", "",
             "Generated by `python -m buddy_platformer.mimic.experiments report all`. Method: docs/results/MIMIC_METHOD.md.", ""]
    for k, f in REPORTS.items():
        try:
            txt = f()
        except Exception as e:  # a section whose experiment hasn't run yet
            txt = f"(section {k}: not run yet: {type(e).__name__})"
        parts += [txt, ""]
    out = Path("docs/results/MIMIC.md")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("\n".join(parts))
    print(f"-> {out}")


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["scratch", "style", "watch", "keyframe", "inertia", "continual", "report"])
    ap.add_argument("name", nargs="?", default="scratch")
    ap.add_argument("--methods", default="")
    ap.add_argument("--minutes", type=int, default=10)
    ap.add_argument("--k", type=int, default=100, help="gradient steps per minute of play")
    ap.add_argument("--lr", type=float, default=3e-4)
    ap.add_argument("--ewc", type=float, default=100.0)
    ap.add_argument("--contrast", type=float, default=0.0, help="style: identity (InfoNCE) loss weight")
    ap.add_argument("--ctx-win", type=int, default=0, help="style: encoder reads runs of this many frames")
    ap.add_argument("--kinds", default=",".join(KINDS))
    ap.add_argument("--seeds", type=int, default=3)
    ap.add_argument("--steps", type=int, default=6000)
    ap.add_argument("--threads", type=int, default=6)
    a = ap.parse_args(argv)
    torch.set_num_threads(a.threads)
    if a.what == "report":
        if a.name == "all":
            write_all()
        else:
            print(REPORTS[a.name]())
        return
    {"scratch": run_scratch, "style": run_style, "watch": run_watch, "keyframe": run_key, "inertia": run_inertia,
     "continual": run_continual}[a.what](a)
    print(REPORTS[a.what]())


if __name__ == "__main__":
    main()


# -- 5. closed loop: can it, does it mimic, is it skewed ---------------------------------------------
def closed_analysis(row: dict, b: int = 2000, seed: int = 0) -> dict:
    """row = {"mimic": per-person stats, "person": per-person stats} from dagger.evaluate_closed."""
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import cross_val_score

    from .rollout import SIG_NAMES

    rng = np.random.default_rng(seed)
    m, p = row["mimic"], row["person"]
    us = sorted(set(m) & set(p))
    n = len(us)
    out = {"people": n}
    # can it: progress relative to the person, resampling people
    pm = np.array([m[u]["progress"] for u in us], float)
    pp = np.array([p[u]["progress"] for u in us], float)
    ratios = []
    for _ in range(b):
        i = rng.integers(0, n, n)
        ratios.append(pm[i].sum() / max(1.0, pp[i].sum()))
    out["progress"] = {"mimic": float(pm.sum()), "person": float(pp.sum()), "ratio": float(pm.sum() / max(1, pp.sum())),
                       "ci": [float(np.percentile(ratios, 2.5)), float(np.percentile(ratios, 97.5))]}
    # does it mimic / is it skewed: per stat, bias (mean mimic - person) and tracking (corr across people)
    S = np.array([m[u]["sig"] for u in us])
    P = np.array([p[u]["sig"] for u in us])
    names = list(SIG_NAMES)
    evs = sorted({k for u in us for k in list(m[u]["events"]) + list(p[u]["events"])})
    S = np.hstack([S, np.array([[m[u]["events"].get(k, 0.0) for k in evs] for u in us])])
    P = np.hstack([P, np.array([[p[u]["events"].get(k, 0.0) for k in evs] for u in us])])
    names += [f"{k}/min" for k in evs]
    stats = {}
    for j, nm in enumerate(names):
        d = S[:, j] - P[:, j]
        boots = [d[rng.integers(0, n, n)].mean() for _ in range(b)]
        ok = S[:, j].std() > 0 and P[:, j].std() > 0
        corr = float(np.corrcoef(S[:, j], P[:, j])[0, 1]) if ok else float("nan")
        # amplification (the Drivatar problem): slope of mimic on person across people; 1 = faithful,
        # > 1 = exaggerates people's habits, < 1 = flattens everyone towards the average
        slope = float(np.polyfit(P[:, j], S[:, j], 1)[0]) if P[:, j].std() > 0 else float("nan")
        stats[nm] = {"mimic": float(S[:, j].mean()), "person": float(P[:, j].mean()), "bias": float(d.mean()),
                     "ci": [float(np.percentile(boots, 2.5)), float(np.percentile(boots, 97.5))], "corr": corr,
                     "slope": slope}
    am = np.array([m[u].get("answer", np.nan) for u in us])
    ap_ = np.array([p[u].get("answer", np.nan) for u in us])
    ok = ~np.isnan(am) & ~np.isnan(ap_)
    if ok.any():
        d = am[ok] - ap_[ok]
        boots = [d[rng.integers(0, len(d), len(d))].mean() for _ in range(b)]
        stats["comes over when waved at (tiles)"] = {
            "mimic": float(am[ok].mean()), "person": float(ap_[ok].mean()), "bias": float(d.mean()),
            "ci": [float(np.percentile(boots, 2.5)), float(np.percentile(boots, 97.5))],
            "corr": float(np.corrcoef(am[ok], ap_[ok])[0, 1]) if ok.sum() > 2 and am[ok].std() > 0 and ap_[ok].std() > 0 else float("nan"),
            "slope": float(np.polyfit(ap_[ok], am[ok], 1)[0]) if ok.sum() > 2 and ap_[ok].std() > 0 else float("nan")}
    out["stats"] = stats
    # two-sample test on 30 s windows: can a classifier tell the mimic from the person?
    Wm = np.array([w for u in us for w in m[u]["windows"]])
    Wp = np.array([w for u in us for w in p[u]["windows"]])
    if len(Wm) >= 10 and len(Wp) >= 10:
        X = np.vstack([Wm, Wp])
        y = np.r_[np.ones(len(Wm)), np.zeros(len(Wp))]
        X = (X - X.mean(0)) / (X.std(0) + 1e-6)
        acc = cross_val_score(LogisticRegression(max_iter=2000), X, y, cv=5, scoring="balanced_accuracy")
        out["c2st"] = {"acc": float(acc.mean()), "sd": float(acc.std()), "windows": [len(Wm), len(Wp)]}
    return out


def closed_table(name: str, an: dict) -> str:
    pr = an["progress"]
    lines = [f"**{name}** ({an['people']} held-out people, unseen towers): climbed "
             f"{pr['mimic']:.0f} sections vs the people's own {pr['person']:.0f} "
             f"= {100 * pr['ratio']:.0f}% [{100 * pr['ci'][0]:.0f}, {100 * pr['ci'][1]:.0f}]"]
    if "c2st" in an:
        c = an["c2st"]
        lines.append(f"two-sample test (30 s clips, mimic vs person): balanced accuracy {100 * c['acc']:.0f}% "
                     f"(50% = can't tell them apart)")
    lines.append("")
    rows = []
    for nm, st in an["stats"].items():
        if abs(st["person"]) < 1e-9 and abs(st["mimic"]) < 1e-9:
            continue
        rows.append([nm, f"{st['person']:.2f}", f"{st['mimic']:.2f}",
                     f"{st['bias']:+.2f} [{st['ci'][0]:+.2f}, {st['ci'][1]:+.2f}]",
                     "" if np.isnan(st["corr"]) else f"{st['corr']:.2f}",
                     "" if np.isnan(st.get("slope", float("nan"))) else f"{st['slope']:.2f}"])
    lines.append(table(["behaviour", "people", "their mimics", "mimic - person [95% CI]", "tracks the person (r)",
                        "amplification (slope, 1 = faithful)"], rows))
    return "\n".join(lines)
