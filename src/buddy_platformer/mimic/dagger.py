"""Style-conditioned DAgger (teacher-student), and the closed-loop evaluation of a mimic.

Behaviour cloning only ever sees states the people got into; a clone that drifts a little ends up
in states nobody showed it and compounds the error. DAgger (Ross et al. 2011) fixes that: let the
student play, ask the teacher what *they* would have pressed in every state the student visited,
add those frames to the training data, retrain, repeat. Here every synthetic person of the training
population is a teacher for their own z: the student plays with that person's z, and that person
labels the frames. (A real person can't be queried like this: for you, the student comes with the
recovery it learned from the population, and your z from your recordings.)

  python -m buddy_platformer.mimic.dagger --base cnn --iters 4

Closed-loop evaluation (held-out people on unseen towers), mimic vs the person themselves, next to
the same partner from the same start: progress, behaviour signature, event counts.
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import numpy as np
import torch

from . import dataset
from .closed import run_many, style_dict
from .dataset import labels
from .experiments import DEVICE, RESULTS, get_style, log, population_splits
from .rollout import SIG_NAMES, signature
from .style import StylePolicy, fit_style, personalize
from .train import Data
from .users import population

MODELS = dataset.CACHE.parent / "models"
DAGGER_DATA = dataset.CACHE.parent / "dagger"
TRAIN_POP, TEST_POP = 0, 1
EVAL_STARTS = (0, 12, 30, 55)   # sections the evaluation episodes start from (test towers 4-7)


def styles_of(pop_seed: int, n: int) -> dict:
    return dict(population(n, pop_seed))


def person_z(net: StylePolicy, data: Data, user: str, device, first_minutes=None):
    idx = np.concatenate([np.arange(st, st + n) for u, st, n in zip(data.users, data.starts, data.lens) if u == user])
    if first_minutes is not None:
        idx = idx[: int(first_minutes * 3600)]
    return personalize(net, data, idx, device=device)


def save_model(net, path, d_in):
    path.parent.mkdir(parents=True, exist_ok=True)
    state = {k: v.detach().cpu() for k, v in net.state_dict().items()}
    torch.save({"kind": net.kind, "d_in": d_in, "state": state, "ctx_win": getattr(net, "ctx_win", 0)}, path)


# -- DAgger -------------------------------------------------------------------------------------
def collect(model_path, net, train: Data, styles: dict, users, beta, frames, workers, rng, device):
    jobs = []
    for u in users:
        partner = styles[users[(users.index(u) + 1 + rng.integers(len(users) - 1)) % len(users)]]
        seed = int(rng.integers(0, 4))
        start = 0 if rng.random() < 1 / 3 else int(rng.integers(1, 81))
        z = person_z(net, train, u, device)[0].cpu().tolist()
        jobs.append({"who": "mimic", "model": str(model_path), "z": z, "target": style_dict(styles[u]),
                     "partner": style_dict(partner), "seed": seed, "start": start, "frames": frames,
                     "me": int(rng.integers(0, 2)), "beta": beta, "teacher": True, "run_seed": int(rng.integers(1 << 30))})
    eps = run_many(jobs, workers)
    out = {}
    for u, ep in zip(users, eps):
        lab = labels(ep["teacher"])
        seat = {"x": ep["x"], "chunk": ep["states"][:, 6].astype(np.int16), **lab}
        out[u] = seat
    prog = np.mean([ep["progress"] for ep in eps])
    agree = np.mean([(ep["keys"][:, :2] == ep["teacher"][:, :2]).all(1).mean() for ep in eps])
    return out, {"progress": float(prog), "agree_move": float(agree)}


def run_dagger(a):
    train, val, test = population_splits()
    dev = DEVICE.get(a.base, "cpu")
    net = get_style(a.base, train, val, a.steps)  # iteration 0: behaviour cloning on the recorded play
    styles = {**styles_of(TRAIN_POP, 32), **styles_of(2, 64)}  # every training person, by id
    users = sorted(set(train.users))
    rng = np.random.default_rng(a.seed)
    agg: dict = {}
    DAGGER_DATA.mkdir(parents=True, exist_ok=True)
    path0 = MODELS / f"dagger_{a.base}_it0.pt"
    save_model(net, path0, train.d_in)
    hist = []
    if a.eval:
        hist.append({"iter": 0, **evaluate_closed(path0, net, test, a, dev)})
        log(f"[it 0] {summary(hist[-1])}")
        with open(RESULTS / f"mimic_dagger_{a.base}.jsonl", "a") as f:
            f.write(json.dumps(hist[-1]) + "\n")
    for it in range(1, a.iters + 1):
        beta = a.beta0 * (0.5 ** (it - 1))
        t0 = time.time()
        model_path = MODELS / f"dagger_{a.base}_it{it - 1}.pt"
        new, info = collect(model_path, net, train, styles, users, beta, a.frames, a.workers, rng, dev)
        for u, seat in new.items():
            seat = {**seat, "user": u, "name": f"dagger{it}_{u}", "seed": -1, "seat": 0, "frame": np.arange(len(seat["x"]))}
            agg.setdefault(u, []).append(seat)
        extra = {u: Data(s) for u, s in agg.items()}
        log(f"[it {it}] beta {beta:.2f}: student progress {info['progress']:.1f} sections, keys agree with the "
            f"teacher {100 * info['agree_move']:.0f}% ({time.time() - t0:.0f}s); retraining")
        # no early stopping on recorded play here: that would pick the checkpoint that forgot the
        # teacher's corrections (DAgger trains on the aggregate, it doesn't select by the old data)
        fit_style(net, train, None, steps=a.retrain, lr=a.lr, extra=extra, share=a.share, seed=a.seed + it,
                  device=dev, log=log, fit_inputs=False, key_w=a.key_w)
        np.savez_compressed(DAGGER_DATA / f"{a.base}_it{it}.npz",
                            **{f"{u}__{k}": v for u, seat in new.items() for k, v in seat.items()})
        path = MODELS / f"dagger_{a.base}_it{it}.pt"
        save_model(net, path, train.d_in)
        row = {"iter": it, "beta": beta, **info}
        if a.eval:
            row.update(evaluate_closed(path, net, test, a, dev))
            log(f"[it {it}] {summary(row)}")
        hist.append(row)
        with open(RESULTS / f"mimic_dagger_{a.base}.jsonl", "a") as f:
            f.write(json.dumps(row) + "\n")


# -- closed-loop evaluation ------------------------------------------------------------------------
_PERSON_CACHE: dict = {}


def eval_jobs(test: Data, a, who, model_path=None, zs=None):
    styles = styles_of(TEST_POP, 8)
    users = sorted(set(test.users))
    jobs = []
    for i, u in enumerate(users):
        partner = styles[users[(i + 1) % len(users)]]
        for k, start in enumerate(EVAL_STARTS[: a.eval_eps]):
            job = {"who": who, "target": style_dict(styles[u]), "partner": style_dict(partner), "seed": 4 + k % 4,
                   "start": start, "frames": a.eval_frames, "me": 1, "run_seed": 1000 * i + k, "record_x": False}
            if who == "mimic":
                job.update(model=str(model_path), z=zs[u] if zs else None, temperature=getattr(a, "temperature", 1.0))
            jobs.append((u, job))
    return jobs


def episode_stats(eps):
    """per person: progress (sum), signature (mean over minutes), events per minute."""
    out = {}
    for u, ep in eps:
        d = out.setdefault(u, {"progress": 0, "minutes": 0.0, "sig": [], "events": {}, "eps": [], "answers": []})
        d["answers"] += ep.get("answers", [])
        d["progress"] += ep["progress"]
        d["team_progress"] = d.get("team_progress", 0) + ep.get("team_progress", ep["progress"])
        d["eps"].append({"progress": ep["progress"], "start": ep["job"]["start"], "seed": ep["job"]["seed"]})
        d["minutes"] += ep["frames"] / 3600
        d["sig"].append(signature(ep["keys"], ep["states"], window=min(1800, ep["frames"])))
        for k, v in ep["events"].items():
            d["events"][k] = d["events"].get(k, 0) + v
    for d in out.values():
        d["windows"] = np.concatenate(d["sig"]).tolist()  # one row per 30 s (for the two-sample test)
        d["sig"] = np.concatenate(d["sig"]).mean(0).tolist()
        d["events"] = {k: v / d["minutes"] for k, v in d["events"].items()}
        # answering a call: tiles closer to the partner 1.5 s after they waved (mean over their waves)
        d["answer"] = float(np.mean(d["answers"])) if d["answers"] else float("nan")
    return out


def evaluate_closed(model_path, net, test: Data, a, dev, personal=True):
    """The mimic (z from each test person's first 10 minutes) vs the person, same partner, same starts."""
    zs = {u: person_z(net, test, u, dev, first_minutes=10)[0].cpu().tolist() for u in sorted(set(test.users))} \
        if personal else None
    key = (a.eval_eps, a.eval_frames)
    if key not in _PERSON_CACHE:
        pj = eval_jobs(test, a, "person")
        _PERSON_CACHE[key] = episode_stats(list(zip([u for u, _ in pj], run_many([j for _, j in pj], a.workers))))
    mj = eval_jobs(test, a, "mimic", model_path, zs)
    mimic = episode_stats(list(zip([u for u, _ in mj], run_many([j for _, j in mj], a.workers))))
    return {"mimic": mimic, "person": _PERSON_CACHE[key]}


def summary(row) -> str:
    m, p = row["mimic"], row["person"]
    us = sorted(m)
    prog = sum(m[u]["progress"] for u in us) / max(1, sum(p[u]["progress"] for u in us))
    S = np.array([m[u]["sig"] for u in us])
    P = np.array([p[u]["sig"] for u in us])
    scale = np.maximum(P.std(0), 0.1 * np.abs(P).mean(0)) + 1e-6  # spread across people (floored)
    dist = np.abs((S - P) / scale).mean()
    return (f"progress {100 * prog:.0f}% of the people's; signature gap {dist:.2f} sd; "
            + ", ".join(f"{n} {S[:, i].mean():.2f}/{P[:, i].mean():.2f}" for i, n in enumerate(SIG_NAMES)))


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="cnn")
    ap.add_argument("--iters", type=int, default=4)
    ap.add_argument("--steps", type=int, default=6000, help="behaviour cloning steps (iteration 0)")
    ap.add_argument("--retrain", type=int, default=3000)
    ap.add_argument("--lr", type=float, default=5e-4)
    ap.add_argument("--key-w", type=float, default=1.0)
    ap.add_argument("--frames", type=int, default=7200, help="frames per DAgger episode")
    ap.add_argument("--beta0", type=float, default=0.5)
    ap.add_argument("--share", type=float, default=0.5)
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--eval", type=int, default=1)
    ap.add_argument("--eval-eps", type=int, default=3)
    ap.add_argument("--eval-frames", type=int, default=7200)
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--temperature", type=float, default=1.0)
    ap.add_argument("--eval-model", default="", help="only evaluate this model in closed loop")
    ap.add_argument("--personal", type=int, default=1, help="with --eval-model: use each person's z (0: z = 0)")
    ap.add_argument("--tag", default="")
    a = ap.parse_args(argv)
    torch.set_num_threads(a.threads)
    if a.eval_model:
        run_eval(a)
    else:
        run_dagger(a)


def run_eval(a):
    """Closed-loop evaluation of one saved model -> data/results/mimic_closed_<tag>.jsonl"""
    from .closed import _load

    _, _, test = population_splits()
    net = _load(a.eval_model)
    dev = "cpu"
    personal = bool(a.personal) and isinstance(net, StylePolicy)
    row = {"iter": 0, "model": a.eval_model, "temperature": a.temperature, "personal": personal,
           **evaluate_closed(a.eval_model, net, test, a, dev, personal=personal)}
    log(f"[eval {a.tag}] {summary(row)}")
    with open(RESULTS / f"mimic_closed_{a.tag or Path(a.eval_model).stem}.jsonl", "a") as f:
        f.write(json.dumps(row) + "\n")


if __name__ == "__main__":
    main()
