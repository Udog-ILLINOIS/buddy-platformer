"""The model-search loop's yardstick: closed-loop play by held-out validation people on towers no
model trains on (8 and 9), next to a partner, compared with those people themselves. Test people
(population 1, towers 4-7) are kept for the very end, so choosing models never peeks at them.

    python -m buddy_platformer.mimic.valloop data/mimic/models/x.pt --tag x
Every score is appended to data/results/mimic_leaderboard.jsonl.
"""
from __future__ import annotations

import argparse
import json
import time

import numpy as np

from . import dataset
from .closed import run_many, style_dict
from .dagger import episode_stats
from .rollout import SIG_NAMES
from .users import population

MODELS = dataset.CACHE.parent / "models"
BOARD = dataset.CACHE.parent.parent / "results" / "mimic_leaderboard.jsonl"
VAL_SEEDS = (8, 9)
VAL_STARTS = (0, 12, 30, 55, 20, 40, 70, 85)  # 8 per person, alternating towers 8 and 9
VAL_FRAMES = 3600
_PERSON: dict = {}


ROOMS = "v4"  # --rooms v5: towers with a slow solo door in every room (needed by the solo bot)
TEST = False  # --test: the held-out test people (population 1) on the test towers (4-7), scored once at the end


def val_people():
    if TEST:
        return dict(population(8, 1))
    from .experiments import VAL_USERS

    pop = dict(population(32, 0))
    return {u: pop[u] for u in sorted(VAL_USERS)}


def jobs(who, model=None, frames=VAL_FRAMES, temperature=1.0, agent=None, starts=VAL_STARTS):
    people = val_people()
    us = sorted(people)
    out = []
    for i, u in enumerate(us):
        partner = people[us[(i + 1) % len(us)]]
        for k, start in enumerate(starts):
            j = {"who": who, "target": style_dict(people[u]), "partner": style_dict(partner),
                 "seed": (4 + k % 4) if TEST else VAL_SEEDS[k % 2], "start": start, "frames": frames, "me": 1,
                 "run_seed": 7000 + 100 * i + k, "record_x": False, "rooms": ROOMS}
            if who == "mimic":
                j.update(model=model, z=None, temperature=temperature, agent=agent or {})
            out.append((u, j))
    return out


def run(who, model=None, workers=6, frames=VAL_FRAMES, temperature=1.0, agent=None, starts=VAL_STARTS):
    js = jobs(who, model, frames, temperature, agent, starts)
    return episode_stats(list(zip([u for u, _ in js], run_many([j for _, j in js], workers))))


def c2st(wm, wp, seed=0):
    """Two-sample test: balanced accuracy of a classifier telling mimic clips from person clips (30 s
    behaviour signatures), 5-fold. 50% = indistinguishable, 100% = always told apart."""
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import StratifiedKFold, cross_val_score

    wm, wp = np.asarray(wm, float), np.asarray(wp, float)
    if len(wm) < 5 or len(wp) < 5:
        return float("nan")
    X = np.vstack([wm, wp])
    y = np.r_[np.ones(len(wm)), np.zeros(len(wp))]
    X = (X - X.mean(0)) / (X.std(0) + 1e-6)
    cv = StratifiedKFold(5, shuffle=True, random_state=seed)
    return float(cross_val_score(LogisticRegression(max_iter=2000), X, y, cv=cv, scoring="balanced_accuracy").mean())


def coverage(m_events: dict, p_events: dict, floor=0.5, share=0.25):
    """Of the kinds of action this person does (>= floor per minute), the fraction the mimic also does at
    >= share of the person's rate: does it keep every skill, not just the common ones?"""
    kinds = [k for k, v in p_events.items() if v >= floor]
    if not kinds:
        return float("nan"), []
    missing = [k for k in kinds if m_events.get(k, 0.0) < share * p_events[k]]
    return 1 - len(missing) / len(kinds), missing


def ratio_ci(m, p, us, b=4000, seed=0):
    """95% bootstrap interval of (mimic climb / person climb), resampling matched episodes (same person,
    same start, same tower)."""
    pairs = []
    for u in us:
        pe = {(e["start"], e["seed"]): e["progress"] for e in p[u]["eps"]}
        pairs += [(e["progress"], pe[(e["start"], e["seed"])]) for e in m[u]["eps"] if (e["start"], e["seed"]) in pe]
    if not pairs:
        return [float("nan"), float("nan")]
    a = np.array(pairs, float)
    rng = np.random.default_rng(seed)
    i = rng.integers(0, len(a), (b, len(a)))
    r = a[i, 0].sum(1) / np.maximum(1, a[i, 1].sum(1))
    return [float(np.percentile(r, 2.5)), float(np.percentile(r, 97.5))]


def compare(m, p):
    us = sorted(set(m) & set(p))
    pm = sum(m[u]["progress"] for u in us)
    pp = sum(p[u]["progress"] for u in us)
    S = np.array([m[u]["sig"] for u in us])
    P = np.array([p[u]["sig"] for u in us])
    scale = np.maximum(P.std(0), 0.1 * np.abs(P.mean(0)) + 1e-6)
    gap = float(np.mean(np.abs(S.mean(0) - P.mean(0)) / scale))
    sig = {n: [round(float(a), 3), round(float(b), 3)] for n, a, b in zip(SIG_NAMES, S.mean(0), P.mean(0))}
    ev = sorted({k for u in us for k in list(m[u]["events"]) + list(p[u]["events"])})
    events = {k: [round(float(np.mean([m[u]["events"].get(k, 0) for u in us])), 2),
                  round(float(np.mean([p[u]["events"].get(k, 0) for u in us])), 2)] for k in ev}
    acc = c2st([w for u in us for w in m[u]["windows"]], [w for u in us for w in p[u]["windows"]])
    match = float(np.clip(1 - (acc - 0.5) / 0.5, 0, 1))  # 100% = a classifier can't tell them apart
    covs = [coverage(m[u]["events"], p[u]["events"]) for u in us]
    cov = float(np.nanmean([c for c, _ in covs])) if covs else float("nan")
    missing = sorted({k for _, ks in covs for k in ks})
    tm = sum(m[u].get("team_progress", 0) for u in us)
    tp = sum(p[u].get("team_progress", 0) for u in us)
    return {"ratio": pm / max(1, pp), "mimic_progress": pm, "person_progress": pp, "gap": gap,
            "team_ratio": tm / max(1, tp), "metric": "own",
            "match": match, "coverage": cov, "missing": missing, "ratio_ci": ratio_ci(m, p, us),
            "sig": sig, "events": events}


def score(model, tag, workers=6, frames=VAL_FRAMES, temperature=1.0, note="", agent=None, quick=False):
    """quick: the first 4 starts only (16 episodes), for sweeps; the full set (32) for claims."""
    t0 = time.time()
    starts = VAL_STARTS[:4] if quick else VAL_STARTS
    key = (frames, starts, ROOMS, TEST)
    if key not in _PERSON:
        _PERSON[key] = run("person", workers=workers, frames=frames, starts=starts)
    m = run("mimic", model, workers, frames, temperature, agent, starts)
    row = {"tag": tag, "split": "test" if TEST else "val", "rooms": ROOMS, "model": model, "temperature": temperature, "frames": frames, "note": note,
           "agent": agent or {}, "episodes": 4 * len(starts),
           "time": time.strftime("%Y-%m-%d %H:%M"), **compare(m, _PERSON[key])}
    BOARD.parent.mkdir(parents=True, exist_ok=True)
    with open(BOARD, "a") as f:
        f.write(json.dumps(row) + "\n")
    s = row["sig"]
    lo, hi = row["ratio_ci"]
    print(f"[val {tag}] own climb {100 * row['ratio']:.0f}% [{100 * lo:.0f}, {100 * hi:.0f}] of the people's "
          f"({row['mimic_progress']}/{row['person_progress']}),"
          f" team {100 * row['team_ratio']:.0f}%"
          f"  style gap {row['gap']:.2f}  moving {s['moving'][0]:.2f}/{s['moving'][1]:.2f}"
          f"  turns/min {s['turns/min'][0]:.0f}/{s['turns/min'][1]:.0f}  jumps/min {s['jumps/min'][0]:.0f}/{s['jumps/min'][1]:.0f}"
          f"  interacts/min {s['interacts/min'][0]:.1f}/{s['interacts/min'][1]:.1f}"
          f"  | match {100 * row['match']:.0f}%  coverage {100 * row['coverage']:.0f}%"
          f"{' missing ' + ','.join(row['missing']) if row['missing'] else ''}  ({time.time() - t0:.0f}s)", flush=True)
    return row


def board():
    rows = [json.loads(ln) for ln in open(BOARD)] if BOARD.exists() else []
    rows = [r for r in rows if r.get("metric") == "own"]  # older rows counted the team's climb
    for r in rows:
        r["tag"] = ("TEST " if r.get("split") == "test" else "") + r["tag"]
    for r in sorted(rows, key=lambda r: -r["ratio"]):
        mt = f"{100 * r['match']:4.0f}%" if "match" in r else "   - "
        cv = f"{100 * r['coverage']:4.0f}%" if "coverage" in r else "   - "
        ci = r.get("ratio_ci")
        ci = f"[{100 * ci[0]:3.0f},{100 * ci[1]:3.0f}]" if ci else "         "
        print(f"climb {100 * r['ratio']:4.0f}% {ci}  match {mt}  coverage {cv}  gap {r['gap']:5.2f}  eps {r.get('episodes', 16):3d}  {r['tag']:<34} {r['note'][:40]}")


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("model", nargs="?")
    ap.add_argument("--tag", default="")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--temperature", type=float, default=1.0)
    ap.add_argument("--note", default="")
    ap.add_argument("--agent", default="{}", help='agent options as JSON, e.g. {"hold": 8}')
    ap.add_argument("--sweep", default="", help="JSON list of agent option dicts to score in turn")
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--test", action="store_true", help="the final test: test people on test towers")
    ap.add_argument("--rooms", default="v4")
    a = ap.parse_args(argv)
    global TEST, ROOMS
    TEST = a.test
    ROOMS = a.rooms
    if not a.model:
        board()
        return
    tag = a.tag or a.model.split("/")[-1]
    for ag in (json.loads(a.sweep) if a.sweep else [json.loads(a.agent)]):
        suffix = "".join(f"_{k}{v}" for k, v in ag.items())
        score(a.model, tag + suffix, a.workers, temperature=a.temperature, note=a.note, agent=ag, quick=a.quick)


if __name__ == "__main__":
    main()
