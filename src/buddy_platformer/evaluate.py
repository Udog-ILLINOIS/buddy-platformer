"""Train buddy models on your logged play, then let each model play BOTH characters.

  uv run python -m buddy_platformer.evaluate train   [--sessions data/sessions/*]
  uv run python -m buddy_platformer.evaluate selfplay --model goal_boost --seeds 0-7 --minutes 4
  uv run python -m buddy_platformer.evaluate all      (train + every model + report)
  uv run python -m buddy_platformer.evaluate report

Models (all trained only on frames where a human was in control):
  frame_logreg / frame_forest / frame_mlp   per-frame key presses (behaviour cloning)
  goal_logreg / goal_forest / goal_boost    "go to the spot you'd go to" + navigator
  idle (floor), scripted (the hand-written bot: ceiling)
Self-play: one copy of the model drives each character. Score = sections cleared and
best height in N minutes, per tower seed (seed 0 is the tower you played; others are
towers it never saw). Models are compared pairwise across seeds (Wilcoxon signed-rank).
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import pickle
import time
from pathlib import Path

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / "data" / "models"
RESULTS = ROOT / "data" / "results"
FRAME_KINDS = ["frame_logreg", "frame_forest", "frame_mlp"]
GOAL_KINDS = ["goal_logreg", "goal_forest", "goal_boost"]
PRIOR_KINDS = ["prior", "prior_you"]   # prior = Claude's demos only; prior_you = prior fine-tuned on yours
ALL = ["idle"] + FRAME_KINDS + GOAL_KINDS + PRIOR_KINDS + ["scripted"]
YOU_WEIGHT = 5.0  # in prior_you each of your examples counts this many demo examples


def sessions(arg):
    paths = sorted(glob.glob(str(ROOT / "data" / "sessions" / "*"))) if not arg else arg
    return [p for p in paths if Path(p, "frames.jsonl.gz").exists()]


def make_frame_model(kind):
    from sklearn.linear_model import LogisticRegression
    from sklearn.multioutput import MultiOutputClassifier
    from sklearn.neural_network import MLPClassifier
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    from .learn import make_forest

    if kind == "frame_forest":
        return make_forest()
    if kind == "frame_logreg":
        return MultiOutputClassifier(make_pipeline(StandardScaler(), LogisticRegression(max_iter=500, class_weight="balanced")))
    if kind == "frame_mlp":
        return MultiOutputClassifier(make_pipeline(StandardScaler(), MLPClassifier((128, 64), max_iter=60, early_stopping=True,
                                                                                    random_state=0)))
    raise ValueError(kind)


def cmd_train(a):
    from .goals import GoalModel, goal_dataset
    from .learn import dataset_from_sessions
    from .levels import load_level

    MODELS.mkdir(parents=True, exist_ok=True)
    paths = sessions(a.sessions)
    print("sessions:", [Path(p).name for p in paths])
    t = time.time()
    X, Y, _ = dataset_from_sessions(paths)
    print(f"frame data {X.shape} ({time.time() - t:.0f}s)")
    for kind in FRAME_KINDS:
        t = time.time()
        m = make_frame_model(kind).fit(X, Y)
        if hasattr(m, "n_jobs"):
            m.n_jobs = 1
        pickle.dump(m, open(MODELS / f"{kind}.pkl", "wb"))
        print(f"  {kind} fitted in {time.time() - t:.0f}s")
    t = time.time()
    d = goal_dataset(paths)
    print(f"goal data {d['X'].shape}, {int(d['y'].sum())} choices, leave {d['Xl'].shape} ({int(d['yl'].sum())} leaving), "
          f"{int(d['yk'].sum())} punch frames ({time.time() - t:.0f}s)")
    for kind in GOAL_KINDS:
        t = time.time()
        gm = GoalModel(None, kind.split("_")[1]).fit(d)
        pickle.dump(gm.blob(), open(MODELS / f"{kind}.pkl", "wb"))
        print(f"  {kind} fitted in {time.time() - t:.0f}s")
    train_prior(d)


def prior_paths():
    return sorted(str(p.parent) for p in (ROOT / "data" / "prior").glob("*/training_log.json"))


def train_prior(you=None):
    """The prior (bot demos on towers 100+) and the prior fine-tuned on your play."""
    from .goals import GoalModel, cached_goal_dataset

    t = time.time()
    pr = cached_goal_dataset(prior_paths(), sources=("bot",))
    print(f"prior data {pr['X'].shape}, {int(pr['y'].sum())} choices, {int(pr['yk'].sum())} punch frames "
          f"from {len(prior_paths())} demo towers ({time.time() - t:.0f}s)")
    gm = GoalModel(None, "boost").fit(pr)
    pickle.dump(gm.blob(), open(MODELS / "prior.pkl", "wb"))
    if you is None or not len(you["y"]):
        return
    both, w = merge_weighted(pr, you, YOU_WEIGHT)
    gm = GoalModel(None, "boost").fit(both, w)
    pickle.dump(gm.blob(), open(MODELS / "prior_you.pkl", "wb"))
    print(f"  prior + you fitted ({time.time() - t:.0f}s)")


def merge_weighted(prior, you, weight):
    out, w = {}, {}
    for k in prior:
        out[k] = np.concatenate([prior[k], you[k]]) if len(you[k]) else prior[k]
    for key, ref in (("w", "y"), ("wl", "yl"), ("wk", "yk")):
        w[key] = np.concatenate([np.ones(len(prior[ref])), np.full(len(you[ref]), weight)])
    out["group"] = np.concatenate([prior["group"], you["group"] + prior["group"].max() + 1])
    return out, w


class FrameBuddy:
    """Per-frame behaviour cloning with an offline-trained model."""

    def __init__(self, model, level):
        from .learn import LearnedBuddy

        class Fixed:
            def __init__(self, m, level):
                from .features import StaticMap
                self.smap = StaticMap(level)
                self.m = m

            def predict(self, x):
                probs = self.m.predict_proba(x[None, :])
                from sklearn.multioutput import MultiOutputClassifier
                if isinstance(self.m, MultiOutputClassifier):
                    classes = [list(e.classes_) for e in self.m.estimators_]
                else:
                    classes = [list(c) for c in self.m.classes_]
                return [p[0] for p in probs], classes

        self.inner = LearnedBuddy(Fixed(model, level))

    def act(self, state, me):
        return self.inner.act(state, me)


def make_players(name, world):
    from .agents import IdleBuddy, ScriptedBuddy

    if name == "idle":
        return [IdleBuddy(), IdleBuddy()]
    if name == "scripted":
        from .bot import ScriptedBot

        bot = ScriptedBot(world)

        class Both:
            def __init__(self):
                self.cache = (None, None)

            def act(self, state, me):
                if self.cache[0] != world.frame:
                    self.cache = (world.frame, bot.act())
                return self.cache[1][me] or __import__("buddy_platformer.world", fromlist=["Action"]).Action()

        b = Both()
        return [b, b]
    noturn = name.endswith("_noturn")  # ablation: the spot buddy without turning to punch
    blob = pickle.load(open(MODELS / f"{name.removesuffix('_noturn')}.pkl", "rb"))
    if isinstance(blob, dict) and blob.get("type") == "seq":
        from .seqmodel import SeqScorer
        from .skills import SkillBuddy

        return [SkillBuddy(world, SeqScorer(blob)), SkillBuddy(world, SeqScorer(blob))]
    if isinstance(blob, dict) and blob.get("type") == "skill":
        from .skills import SkillBuddy

        return [SkillBuddy(world, blob["model"]), SkillBuddy(world, blob["model"])]
    if name.startswith("frame_"):
        return [FrameBuddy(blob, world.level), FrameBuddy(blob, world.level)]
    from .goals import GoalBuddy, GoalModel, SpotSpace

    space = SpotSpace(world.level)
    out = []
    for _ in (0, 1):
        out.append(GoalBuddy(world, GoalModel.from_blob(space, blob)))
    out[0].partner, out[1].partner = out[1], out[0]  # each knows where the other is heading
    for b in out:
        b.TURN = not noturn
    return out


def selfplay(name, seed, minutes, gif=None, with_bot=False):
    """with_bot: the model plays only orange; the scripted bot plays blue (a stand-in for a
    competent human), measuring whether the model can carry its half of the co-op."""
    from .levels import load_level
    from .world import Action, World

    from threadpoolctl import threadpool_limits

    threadpool_limits(1)  # per-decision predictions are tiny: threads only add overhead
    w = World(load_level(seed=seed), seed=seed)
    players = make_players(name, w)
    if with_bot and name != "scripted":
        from .bot import ScriptedBot

        lead = ScriptedBot(w, control=(0,))

        class Lead:
            def act(self, state, me):
                return lead.act()[0] or Action()

        players[0] = Lead()
    frames = int(minutes * 3600)
    rec = None
    if gif:
        from .harness import Recorder
        rec = Recorder(w, every=4)
        rec.caption = name
    t = time.time()
    first = {}
    for f in range(frames):
        state = w.snapshot() if not name.startswith(("idle", "scripted")) or with_bot else None
        acts = [players[i].act(state, i) or Action() for i in (0, 1)]
        w.step(acts)
        if w.max_chunk not in first:
            first[w.max_chunk] = f
        if rec:
            rec(w)
    puzzles = sum(1 for c in range(w.max_chunk) if w.level.chunks[c]["kind"] == "puzzle")
    if rec:
        from .harness import frames_to_gif
        frames_to_gif(rec.frames, gif, fps=15)
    return {"model": name + ("+bot" if with_bot else ""), "seed": seed, "minutes": minutes, "max_chunk": w.max_chunk,
            "best_height": round(w.best_height, 1), "puzzles_cleared": puzzles,
            "first_frame_at_chunk": first, "wall_s": round(time.time() - t, 1)}


def cmd_selfplay(a):
    RESULTS.mkdir(parents=True, exist_ok=True)
    lo, hi = (int(v) for v in a.seeds.split("-")) if "-" in a.seeds else (int(a.seeds),) * 2
    for seed in range(lo, hi + 1):
        r = selfplay(a.model, seed, a.minutes, a.gif, a.with_bot)
        print(json.dumps({k: v for k, v in r.items() if k != "first_frame_at_chunk"}), flush=True)
        with open(RESULTS / "selfplay.jsonl", "a") as f:
            f.write(json.dumps(r) + "\n")


def cmd_report(a):
    from scipy.stats import wilcoxon

    rows = [json.loads(l) for l in open(RESULTS / "selfplay.jsonl")]
    if a.minutes:
        rows = [r for r in rows if r["minutes"] == a.minutes]
    by = {}
    for r in rows:
        by.setdefault(r["model"], {})[r["seed"]] = r  # the latest run per (model, seed) wins
    names = [n for n in ALL if n in by] + sorted(n for n in by if n not in ALL)
    print(f"{'model':14s} {'seeds':>5s} {'sections':>9s} {'puzzles':>8s} {'height':>8s}   (seed 0 = the tower you played)")
    for n in names:
        rs = list(by[n].values())
        sec = np.array([r["max_chunk"] for r in rs])
        pz = np.array([r["puzzles_cleared"] for r in rs])
        h = np.array([r["best_height"] for r in rs])
        s0 = by[n].get(0)
        print(f"{n:14s} {len(rs):5d} {sec.mean():6.1f}±{sec.std():.1f} {pz.mean():6.1f}   {h.mean():7.0f}"
              + (f"   seed0: {s0['max_chunk']} sections" if s0 else ""))
    print("\nPaired Wilcoxon signed-rank on best height across shared seeds (p < 0.05 = significant):")
    for i, x in enumerate(names):
        for y in names[i + 1:]:
            seeds = sorted(set(by[x]) & set(by[y]))
            if len(seeds) < 5:
                continue
            hx = [by[x][s]["best_height"] for s in seeds]
            hy = [by[y][s]["best_height"] for s in seeds]
            if np.allclose(hx, hy):
                continue
            p = wilcoxon(hx, hy).pvalue
            print(f"  {x:14s} vs {y:14s}  mean {np.mean(hx):6.0f} vs {np.mean(hy):6.0f}  p={p:.3f}{'  *' if p < 0.05 else ''}")


def main(argv=None):
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("train")
    p.add_argument("--sessions", nargs="*")
    p = sub.add_parser("selfplay")
    p.add_argument("--model", required=True)
    p.add_argument("--seeds", default="0-7")
    p.add_argument("--minutes", type=float, default=4)
    p.add_argument("--gif")
    p.add_argument("--with-bot", action="store_true", help="model plays orange only, scripted bot plays blue")
    p = sub.add_parser("report")
    p.add_argument("--minutes", type=float)
    a = ap.parse_args(argv)
    {"train": cmd_train, "selfplay": cmd_selfplay, "report": cmd_report}[a.cmd](a)


if __name__ == "__main__":
    main()
