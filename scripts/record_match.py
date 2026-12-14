"""Record a buddy model playing next to the hand-coded bot, as an MP4 (for the project video).

The hand-coded bot (ScriptedBot) plays seat 1 (blue); the model plays seat 2 (orange). Same tower, same
start, same length for every model, so the clips are directly comparable. Wordless, like the game.

    PYTHONPATH=src SDL_VIDEODRIVER=dummy python scripts/record_match.py <model|scripted> <out.mp4> \
        [--seed 0] [--seconds 90] [--rooms v6] [--start 0]
"""
import argparse
import subprocess
import sys

import numpy as np
import pygame

sys.path.insert(0, "src")
from buddy_platformer import config as C  # noqa: E402
from buddy_platformer.bot import ScriptedBot  # noqa: E402
from buddy_platformer.levels import load_level  # noqa: E402
from buddy_platformer.render import make_renderer  # noqa: E402
from buddy_platformer.world import Action, World  # noqa: E402


def make_agent(model, w, me, seed):
    if model == "scripted":
        bot = ScriptedBot(w, control=(me,))
        return lambda: bot.act()[me] or Action()
    from buddy_platformer.mimic.closed import _load
    from buddy_platformer.mimic.rollout import MimicAgent

    net = _load(model)
    kind = getattr(net, "kind", "")
    if kind == "skills":
        from buddy_platformer.mimic.skills import SkillAgent
        return SkillAgent(net.blob, w, me, seed=seed).act
    if kind == "prior":
        from buddy_platformer.mimic.prior import PriorAgent
        return PriorAgent(net, w, me, seed=seed).act
    if kind == "plan":
        from buddy_platformer.mimic.plan import PlanAgent
        return PlanAgent(net, w, me, seed=seed, hold=8).act
    return MimicAgent(net, w, me, seed=seed).act


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("model")
    ap.add_argument("out")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--seconds", type=int, default=90)
    ap.add_argument("--rooms", default="v6")
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--scale", type=int, default=3)
    ap.add_argument("--style", default="cozy")
    a = ap.parse_args()
    import torch

    torch.set_num_threads(1)
    pygame.init()
    pygame.display.set_mode((1, 1))
    w = World(load_level(seed=a.seed, rooms=a.rooms), seed=a.seed)
    if a.start:
        w.reset_chunk(a.start)
    coded = ScriptedBot(w, control=(0,))
    if a.start:
        coded.stage = a.start
    buddy = make_agent(a.model, w, 1, a.seed)
    r = make_renderer(w, a.style)
    first = r.draw(w, 1, False)
    W, H = first.get_width() * a.scale, first.get_height() * a.scale
    W, H = W - W % 2, H - H % 2
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
                           "-s", f"{W}x{H}", "-r", "60", "-i", "-", "-c:v", "libx264", "-pix_fmt", "yuv420p",
                           "-crf", "20", a.out], stdin=subprocess.PIPE)
    best = [0, 0]
    for _ in range(a.seconds * 60):
        acts = [coded.act()[0] or Action(), buddy()]
        w.step(acts)
        for i in (0, 1):
            best[i] = max(best[i], w.chunk_at(w.players[i]))
        r.follow(w, 1)
        frame = pygame.transform.scale(r.draw(w, 1, False), (W, H))
        ff.stdin.write(pygame.image.tobytes(frame, "RGB"))
    ff.stdin.close()
    ff.wait()
    print(f"{a.out}: hand-coded bot reached section {best[0]}, {a.model} reached section {best[1]}")


if __name__ == "__main__":
    main()
