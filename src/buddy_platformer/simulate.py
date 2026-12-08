"""Headless experiments with a *simulated* player (the scripted bot stands in for you).

  # 1) bot plays both characters -> demonstration data
  uv run python -m buddy_platformer.simulate demos --seeds 0-3 --stages 30 --out data/sim/demos.npz
  # 2) train a buddy on it, pair it with the bot on unseen towers, measure progress
  uv run python -m buddy_platformer.simulate pair --data data/sim/demos.npz --seeds 10-12

Useful to check the learning pipeline end-to-end without a human, and as a sanity
benchmark. The real experiments use human sessions from data/sessions/.
"""
from __future__ import annotations

import argparse
import os
import time

import numpy as np

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")


def _seeds(spec):
    if "-" in spec:
        lo, hi = spec.split("-")
        return list(range(int(lo), int(hi) + 1))
    return [int(x) for x in spec.split(",")]


def cmd_demos(a):
    from .bot import ScriptedBot
    from .features import StaticMap, action_targets, flat_features
    from .levels import load_level
    from .world import Action, World

    X, Y, G = [], [], []
    for seed in _seeds(a.seeds):
        lv = load_level(seed=seed)
        w, smap = World(lv), StaticMap(lv)
        bot = ScriptedBot(w)
        prev = [(0, 0, 0, 0)] * 2
        t = time.time()
        while bot.stage < a.stages and bot.stage_frames < 60 * 90:
            state = w.snapshot()
            acts = [x or Action() for x in bot.act()]
            for i in (0, 1):
                X.append(flat_features(state, smap, i, prev[i]))
                Y.append(action_targets(acts[i].to_list()))
                G.append((seed, state["players"][i]["chunk"]))
                prev[i] = tuple(acts[i].to_list())
            w.step(acts)
        print(f"seed {seed}: stage {bot.stage}, {w.frame} frames, {time.time() - t:.0f}s", flush=True)
    os.makedirs(os.path.dirname(a.out) or ".", exist_ok=True)
    np.savez_compressed(a.out, X=np.stack(X), Y=np.asarray(Y), G=np.asarray(G))
    print("saved", a.out, len(X), "examples")


def cmd_prior(a):
    """Claude's play for the buddy's prior: the scripted bot plays both characters on
    towers the evaluation never uses, logged exactly like a human session (src "bot")."""
    import json
    from pathlib import Path

    from .bot import ScriptedBot
    from .levels import load_level
    from .logger import SessionLogger
    from .world import Action, World

    root = Path(__file__).resolve().parents[2] / "data" / "prior"
    for seed in _seeds(a.seeds):
        if (root / f"s{seed}" / "training_log.json").exists():
            print(f"seed {seed}: already recorded", flush=True)
            continue
        lv = load_level(seed=seed)
        w = World(lv, seed=seed)
        log = SessionLogger(root, lv, seed, "bot", name=f"s{seed}")
        bot = ScriptedBot(w)
        t = time.time()
        while bot.stage < a.stages and bot.stage_frames < 60 * 90:
            state = w.snapshot()
            acts = [x or Action() for x in bot.act()]
            ev = w.step(acts)
            log.frame(state, acts, ["bot", "bot"], 0, ev)
        log.close()
        (root / f"s{seed}" / "training_log.json").write_text(json.dumps({"stage": bot.stage, "frames": w.frame}))
        print(f"seed {seed}: stage {bot.stage}, {w.frame} frames, {time.time() - t:.0f}s", flush=True)


def dagger_run(seed, minutes, model_path, out_dir, stuck_frames=900):
    """One DAgger episode, played the way a person would with Tab: the learned buddy drives
    both characters; when nobody has made progress for stuck_frames, the scripted bot
    (the expert) takes over both from that exact spot until the section is cleared.
    Logged like a session: learner frames src "goal" (ignored), expert frames src "bot"."""
    import json
    import pickle

    from .bot import ScriptedBot
    from .goals import GoalBuddy, GoalModel, SpotSpace
    from .levels import load_level
    from .logger import SessionLogger
    from .world import Action, World

    lv = load_level(seed=seed)
    w = World(lv, seed=seed)
    space = SpotSpace(lv)
    blob = pickle.load(open(model_path, "rb"))
    buddies = [GoalBuddy(w, GoalModel.from_blob(space, blob)) for _ in (0, 1)]
    buddies[0].partner, buddies[1].partner = buddies[1], buddies[0]
    log = SessionLogger(out_dir.parent, lv, seed, "dagger", name=out_dir.name)
    expert, best, best_f, takeovers, expert_frames = None, 0.0, 0, 0, 0
    for f in range(int(minutes * 3600)):
        state = w.snapshot()
        if expert is None and f - best_f > stuck_frames:
            expert = ScriptedBot(w)
            expert.stage = max(1, min(w.chunk_at(p) for p in w.players))
            goal_chunk = expert.stage + 1
            takeovers += 1
        if expert is not None:
            acts = [a or Action() for a in expert.act()]
            src = ["bot", "bot"]
            expert_frames += 1
            if expert.stage >= goal_chunk or expert.stage_frames > 60 * 90:
                expert = None
                best_f = f
                buddies = [GoalBuddy(w, b.model) for b in buddies]  # fresh plans after the takeover
                buddies[0].partner, buddies[1].partner = buddies[1], buddies[0]
        else:
            acts = [buddies[i].act(state, i) or Action() for i in (0, 1)]
            src = ["goal", "goal"]
        ev = w.step(acts)
        log.frame(state, acts, src, 0, ev)
        if w.best_height > best + 0.5:
            best, best_f = w.best_height, f
    log.close()
    info = {"seed": seed, "max_chunk": w.max_chunk, "takeovers": takeovers, "expert_frames": expert_frames}
    (out_dir / "training_log.json").write_text(json.dumps(info))
    return info


def cmd_dagger_auto(a):
    """Rounds of: learner plays the practice towers, expert corrects when stuck, retrain."""
    from concurrent.futures import ProcessPoolExecutor
    from pathlib import Path

    from . import evaluate as E

    root = Path(__file__).resolve().parents[2] / "data" / "prior"
    for rnd in range(a.start, a.start + a.rounds):
        model = E.MODELS / "prior.pkl"
        jobs = []
        with ProcessPoolExecutor(a.workers) as ex:
            for seed in _seeds(a.seeds):
                out = root / f"dagger_r{rnd}_s{seed}"
                if (out / "training_log.json").exists():
                    continue
                jobs.append(ex.submit(dagger_run, seed, a.minutes, model, out))
            res = [j.result() for j in jobs]
        tk = sum(r["takeovers"] for r in res)
        mc = np.mean([r["max_chunk"] for r in res]) if res else 0
        print(f"round {rnd}: {len(res)} towers, mean section {mc:.1f}, {tk} expert takeovers", flush=True)
        E.train_prior(None)  # prior now = demos + every round's corrections


def pair_run(world, buddy, stop_stage, frames, buddy_id=1):
    """Bot plays character 1-buddy_id, the buddy plays buddy_id. Returns chunks reached."""
    from .bot import ScriptedBot
    from .world import Action

    bot = ScriptedBot(world, control=(1 - buddy_id,))
    for _ in range(frames):
        state = world.snapshot()
        acts = bot.act()
        acts[buddy_id] = buddy.act(state, buddy_id)
        world.step([x or Action() for x in acts])
        if bot.stage >= stop_stage:
            break
    return bot.stage, world.max_chunk


def cmd_pair(a):
    from .agents import IdleBuddy
    from .learn import LearnedBuddy, LiveLearner, make_forest
    from .levels import load_level
    from .world import World

    d = np.load(a.data)
    X, Y = d["X"], d["Y"]
    print("training on", len(X))
    t = time.time()
    model = make_forest()
    model.fit(X, Y)
    print(f"trained in {time.time() - t:.1f}s")
    for seed in _seeds(a.seeds):
        lv = load_level(seed=seed)
        res = {}
        for name in ("idle", "forest"):
            w = World(lv)
            if name == "idle":
                buddy = IdleBuddy()
            else:
                learner = LiveLearner(lv, background=False)
                learner.model = model
                buddy = LearnedBuddy(learner)
            t = time.time()
            res[name] = pair_run(w, buddy, a.stages, a.frames)
            res[name] = (*res[name], round(time.time() - t))
        print(f"seed {seed}: (bot stage, max chunk reached, wall s) {res}", flush=True)


def cmd_dagger(a):
    """Simulated play session with the live learner: the bot plays "you". You start on
    blue; the buddy (learning) drives orange. When the buddy's character makes no
    progress for a while, "you" press Tab and take it over (those frames are the DAgger
    corrections). Prints how much of the play the buddy carried, per minute."""
    from .bot import ScriptedBot
    from .learn import LearnedBuddy, LiveLearner
    from .levels import load_level
    from .world import Action, World

    lv = load_level(seed=a.seed)
    w = World(lv)
    learner = LiveLearner(lv, background=False)
    buddy = LearnedBuddy(learner)
    bot = ScriptedBot(w)
    human, best, last_gain, swaps = 0, [0.0, 0.0], [0, 0], 0
    minute = {"buddy_moving": 0, "frames": 0, "swaps": 0}
    for f in range(a.minutes * 3600):
        state = w.snapshot()
        expert = [x or Action() for x in bot.act()]
        acts = list(expert)
        b = 1 - human
        acts[b] = buddy.act(state, b)
        src = ["human", "human"]
        src[b] = "buddy"
        learner.observe(state, acts, src)
        w.step(acts)
        for i in (0, 1):
            h = w.height_of(w.players[i])
            if h > best[i] + 0.5:
                best[i], last_gain[i] = h, f
        minute["frames"] += 1
        minute["buddy_moving"] += any(acts[b].to_list())
        # "you" take over the buddy's character when it has been stuck for 4 s
        if f - last_gain[b] > 240 and any(expert[b].to_list()):
            human = b
            last_gain[b] = f
            swaps += 1
            minute["swaps"] += 1
        if f % 900 == 899:
            learner.maybe_retrain(force=True)
        if f % 3600 == 3599:
            print(f"min {f // 3600 + 1}: stage {bot.stage}, swaps {minute['swaps']}, "
                  f"model v{learner.version} on {learner.trained_on} frames", flush=True)
            minute = {"buddy_moving": 0, "frames": 0, "swaps": 0}
    print("total swaps", swaps, "stage", bot.stage)


def main(argv=None):
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("demos")
    p.add_argument("--seeds", default="0-3")
    p.add_argument("--stages", type=int, default=30)
    p.add_argument("--out", default="data/sim/demos.npz")
    p = sub.add_parser("pair")
    p.add_argument("--data", default="data/sim/demos.npz")
    p.add_argument("--seeds", default="10-11")
    p.add_argument("--stages", type=int, default=12)
    p.add_argument("--frames", type=int, default=60 * 60 * 3)
    p = sub.add_parser("dagger_auto")
    p.add_argument("--seeds", default="100-115")
    p.add_argument("--rounds", type=int, default=3)
    p.add_argument("--start", type=int, default=1)
    p.add_argument("--minutes", type=float, default=4)
    p.add_argument("--workers", type=int, default=8)
    p = sub.add_parser("prior")
    p.add_argument("--seeds", default="100-115")
    p.add_argument("--stages", type=int, default=30)
    p = sub.add_parser("dagger")
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--minutes", type=int, default=6)
    a = ap.parse_args(argv)
    {"demos": cmd_demos, "pair": cmd_pair, "dagger": cmd_dagger, "prior": cmd_prior,
     "dagger_auto": cmd_dagger_auto}[a.cmd](a)


if __name__ == "__main__":
    main()
