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
DEVICE = {"cnn": "mps", "gru": "mps"}  # the rest train faster on the CPU


def log(*a):
    print(*a, flush=True)


def load_split(prefix: str) -> list[dict]:
    return dataset.load_seats(sorted(dataset.CACHE.glob(f"{prefix}_*.npz")))


def population_splits():
    t0 = time.time()
    pop = load_split("p0")
    train = Data([s for s in pop if s["user"] not in VAL_USERS])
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


def style_path(base, watch_w=1.0, seed=0):
    tag = "" if watch_w == 1.0 else f"_w{watch_w:g}"
    return dataset.CACHE.parent / "models" / f"style_{base}{tag}_s{seed}.pt"


def get_style(base, train, val, steps, watch_w=1.0, seed=0):
    from .style import StylePolicy, fit_style

    path = style_path(base, watch_w, seed)
    net = StylePolicy(base, train.d_in)
    dev = DEVICE.get(base, "cpu")
    if path.exists():
        net.load_state_dict(torch.load(path)["state"])
        return net.to(dev)
    fit_style(net, train, val, steps=steps, watch_w=watch_w, seed=seed, device=dev, log=log)
    path.parent.mkdir(parents=True, exist_ok=True)
    torch.save({"kind": net.kind, "d_in": train.d_in, "state": net.to("cpu").state_dict()}, path)
    return net.to(dev)


def run_style(a):
    from .style import eval_personal

    train, val, test = population_splits()
    done = {(r["base"], r["seed"]) for r in read("style")}
    for seed in range(a.seeds):
        for base in a.kinds.split(","):
            if (base, seed) in done:
                continue
            log(f"[style-{base} seed {seed}]")
            net = get_style(base, train, val, a.steps, seed=seed)
            res = eval_personal(net, test, STYLE_MINUTES, device=DEVICE.get(base, "cpu"))
            append("style", {"base": base, "seed": seed, "by_minutes": {str(m): r for m, r in res.items()}})
            log("  " + "  ".join(f"{m} min: {r['nll']:.4f}" for m, r in res.items()))


def report_style():
    rows = read("style")
    lines = ["### 2. Style encoder: NLL on a person's later sessions, given z from their first m minutes", ""]
    head = ["model"] + [f"{m} min" for m in STYLE_MINUTES] + ["10 min - 0 min"]
    body = []
    for base in sorted({r["base"] for r in rows}):
        rs = [r for r in rows if r["base"] == base]
        seats = {m: [s for r in rs for s in r["by_minutes"][str(m)]["seats"]] for m in STYLE_MINUTES}
        cells = [f"style-{base} ({len(rs)} seeds)"]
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


REPORTS = {"scratch": report_scratch, "style": report_style, "watch": report_watch, "continual": report_continual}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["scratch", "style", "watch", "continual", "report"])
    ap.add_argument("name", nargs="?", default="scratch")
    ap.add_argument("--methods", default="")
    ap.add_argument("--minutes", type=int, default=10)
    ap.add_argument("--k", type=int, default=100, help="gradient steps per minute of play")
    ap.add_argument("--lr", type=float, default=3e-4)
    ap.add_argument("--ewc", type=float, default=100.0)
    ap.add_argument("--kinds", default=",".join(KINDS))
    ap.add_argument("--seeds", type=int, default=3)
    ap.add_argument("--steps", type=int, default=6000)
    ap.add_argument("--threads", type=int, default=6)
    a = ap.parse_args(argv)
    torch.set_num_threads(a.threads)
    if a.what == "report":
        print(REPORTS[a.name]())
        return
    {"scratch": run_scratch, "style": run_style, "watch": run_watch, "continual": run_continual}[a.what](a)
    print(REPORTS[a.what]())


if __name__ == "__main__":
    main()
