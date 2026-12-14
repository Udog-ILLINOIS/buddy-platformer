"""The coded-bot benchmark: how far does a model get in 2 minutes, playing alongside the coded bot?

The coded bot (bot.SoloBot: selfish, never waits for anyone) plays seat 1; the model plays seat 2. Test
towers 4-7 (no model trained on them), room set v5 (every room has a slow solo door, so no tower can
block a player who keeps going), from the bottom, 2 minutes each. The score is the highest section the
model reached (and the coded bot's, for reference). The tower-4 run is saved as an MP4.

    python -m buddy_platformer.mimic.bench <model|solo|scripted> --tag T [--video docs/videos/x.mp4]
Results are appended to data/results/bench_coded.jsonl.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import time
from multiprocessing import get_context
from pathlib import Path

import numpy as np

OUT = Path("data/results/bench_coded.jsonl")
TOWERS = (4, 5, 6, 7)
SECONDS = 120
ROOMS = "v5"


def make_agent(model, w, me, seed=0):
    from ..bot import ScriptedBot, SoloBot
    from ..world import Action

    if model == "solo":
        return SoloBot(w, me).act
    if model == "people":  # a simulated test player (population 1): one per tower, the human-pace reference
        from .rollout import make_person
        from .users import population

        pop = population(8, 1)
        person = make_person(w, me, pop[seed % len(pop)][1], seed=seed)
        return lambda: person.act() or Action()
    if model == "scripted":
        bot = ScriptedBot(w, control=(me,))
        return lambda: bot.act()[me] or Action()
    from .closed import _load
    from .rollout import MimicAgent

    net = _load(model)
    kind = getattr(net, "kind", "")
    if kind == "skills":
        from .skills import SkillAgent
        return SkillAgent(net.blob, w, me, seed=seed).act
    if kind == "prior":
        from .prior import PriorAgent
        return PriorAgent(net, w, me, seed=seed).act
    if kind == "plan":
        from .plan import PlanAgent
        return PlanAgent(net, w, me, seed=seed, hold=8).act
    return MimicAgent(net, w, me, seed=seed).act


def run(model, seed, video=None, seconds=SECONDS, rooms=ROOMS, alone=False, partner="solo"):
    import torch

    torch.set_num_threads(1)
    from ..bot import SoloBot
    from ..levels import load_level
    from ..world import World

    from ..world import Action

    w = World(load_level(seed=seed, rooms=rooms), seed=seed)
    if alone or partner == "none":
        coded = lambda: Action()  # alone: the partner stands still
    elif partner == "people":  # another simulated player (a different one from the test population)
        from .rollout import make_person
        from .users import population

        pop = population(8, 1)
        mate = make_person(w, 0, pop[(seed + 4) % len(pop)][1], seed=seed + 99)
        coded = lambda: mate.act() or Action()
    else:
        coded = SoloBot(w, 0).act
    buddy = make_agent(model, w, 1, seed)
    ff = r = None
    if video:
        import pygame

        from ..render import make_renderer

        pygame.init()
        pygame.display.set_mode((1, 1))
        r = make_renderer(w, "cozy")
        first = r.draw(w, 1, False)
        W, H = first.get_width() * 3, first.get_height() * 3
        W, H = W - W % 2, H - H % 2
        Path(video).parent.mkdir(parents=True, exist_ok=True)
        ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
                               "-s", f"{W}x{H}", "-r", "60", "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                               "-crf", "20", str(video)], stdin=subprocess.PIPE)
    best = [0, 0]
    h0 = [w.height_of(p) for p in w.players]
    high = [0.0, 0.0]
    for _ in range(seconds * 60):
        w.step([coded(), buddy()])
        for i in (0, 1):
            best[i] = max(best[i], w.chunk_at(w.players[i]))
            high[i] = max(high[i], w.height_of(w.players[i]) - h0[i])
        if ff is not None:
            import pygame

            r.follow(w, 1)
            ff.stdin.write(pygame.image.tobytes(pygame.transform.scale(r.draw(w, 1, False), (W, H)), "RGB"))
    if ff is not None:
        ff.stdin.close()
        ff.wait()
    return {"seed": seed, "model_section": best[1], "coded_section": best[0],
            "model_height": round(high[1], 1), "coded_height": round(high[0], 1)}


def _job(args):
    return run(*args)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("model")
    ap.add_argument("--tag", required=True)
    ap.add_argument("--video", default="")
    ap.add_argument("--training", default="", help="what the model was trained on (for the table)")
    ap.add_argument("--alone", action="store_true", help="no partner: the other player stands still")
    ap.add_argument("--partner", default="solo", choices=["solo", "people", "none"])
    a = ap.parse_args(argv)
    t0 = time.time()
    jobs = [(a.model, s, a.video if (a.video and s == TOWERS[0]) else None, SECONDS, ROOMS, a.alone, a.partner)
            for s in TOWERS]
    with get_context("spawn").Pool(len(jobs)) as pool:
        res = pool.map(_job, jobs)
    m = [x["model_section"] for x in res]
    c = [x["coded_section"] for x in res]
    mh = [x["model_height"] for x in res]
    row = {"tag": a.tag, "model": a.model, "training": a.training, "rooms": ROOMS, "seconds": SECONDS,
           "towers": list(TOWERS), "model_sections": m, "coded_sections": c,
           "mean_model": float(np.mean(m)), "mean_coded": float(np.mean(c)), "video": a.video,
           "model_heights": mh, "mean_height": float(np.mean(mh)), "alone": a.alone, "partner": a.partner,
           "time": time.strftime("%Y-%m-%d %H:%M")}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT, "a") as f:
        f.write(json.dumps(row) + "\n")
    print(f"[bench {a.tag}] reached sections {m} (mean {np.mean(m):.1f}), height {mh} tiles (mean {np.mean(mh):.1f}); "
          f"coded bot alongside {c} "
          f"(mean {np.mean(c):.1f})  ({time.time() - t0:.0f}s)", flush=True)


if __name__ == "__main__":
    main()


# -- (b) training data from the coded bot ---------------------------------------------------------
def coded_game(args):
    """Two coded bots (SoloBot) play a training tower (0-3) for `minutes`, from a random section; saved
    in the session format as c0_<k>.jsonl.gz (both seats are the coded bot's play)."""
    k, seed, start, minutes = args
    from ..bot import SoloBot
    from ..levels import load_level
    from ..ports import action_to_list
    from ..world import World
    from . import session

    hello = {"seed": seed, "rooms": ROOMS, "buddy": None, "src": "coded", "users": [{"user": "coded"}, {"user": "coded"}]}
    w = World(load_level(seed=seed, rooms=ROOMS), seed=seed)
    msgs = []
    if start:
        w.reset_chunk(start)
        msgs.append({"f": w.frame, "reset": start})
    bots = [SoloBot(w, 0), SoloBot(w, 1)]
    for _ in range(int(minutes * 3600)):
        acts = [b.act() for b in bots]
        msgs.append({"f": w.frame, "a": [action_to_list(a) for a in acts]})
        w.step(acts)
    path = session.ROOT / "sessions" / "coded" / f"c0_{k:03d}.jsonl.gz"
    session.save(path, hello, msgs)
    return str(path)


def make_coded_data(n=32, minutes=6, jobs=6):
    rng = np.random.default_rng(0)
    args = [(k, int(rng.integers(0, 4)), 0 if k % 3 == 0 else int(rng.integers(1, 60)), minutes) for k in range(n)]
    with get_context("spawn").Pool(jobs) as pool:
        return pool.map(coded_game, args)
