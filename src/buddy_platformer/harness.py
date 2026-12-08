"""Headless tools: watch the game without a window.

  uv run python -m buddy_platformer.harness autoplay --seed 0 --stages 12 --gif out.gif
  uv run python -m buddy_platformer.harness validate --seeds 0-4 --stages 30
  uv run python -m buddy_platformer.harness ascii --seed 0 --chunk 4
  uv run python -m buddy_platformer.harness validate --rooms v2 --seeds 0-7   (the v2 rooms)
  uv run python -m buddy_platformer.harness replay data/sessions/<ts> --gif out.gif
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import sys
import time

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")
os.environ.setdefault("PYGAME_HIDE_SUPPORT_PROMPT", "1")


def frames_to_gif(frames, path: str, fps: int = 20, scale: int = 2) -> None:
    from PIL import Image

    imgs = [Image.frombytes("RGB", f[1], f[0]).resize((f[1][0] * scale, f[1][1] * scale), Image.NEAREST)
            for f in frames]
    imgs[0].save(path, save_all=True, append_images=imgs[1:], duration=int(1000 / fps), loop=0, optimize=True)


class Recorder:
    """Renders every n-th frame of a world into memory (for GIFs/PNGs)."""

    def __init__(self, world, every: int = 3, follow: int = 0, hud: bool = True):
        import pygame

        from .render import Renderer

        pygame.init()
        self.pg = pygame
        self.r = Renderer(world)
        self.every, self.pid, self.hud = every, follow, hud
        self.frames = []
        self.font = pygame.font.Font(None, 14)
        self.r.follow(world, follow, snap=True)
        self.caption = ""

    def __call__(self, world, bot=None) -> None:
        self.r.follow(world, self.pid)
        if world.frame % self.every:
            return
        surf = self.r.draw(world, self.pid).copy()
        if self.hud:
            ck = world.level.chunks[world.chunk_at(world.players[self.pid])]
            text = f"f{world.frame}  {ck['name']}  h{world.best_height:.0f}"
            if bot is not None and bot.actions:
                text += "  " + " ".join(f"p{k}:{a.kind}" for k, a in sorted(bot.actions.items()))
            if self.caption:
                text += "  " + self.caption
            surf.blit(self.font.render(text, True, (255, 255, 255)), (3, 3))
        self.frames.append((self.pg.image.tostring(surf, "RGB"), surf.get_size()))

    def png(self, path: str, idx: int = -1) -> None:
        from PIL import Image

        data, size = self.frames[idx]
        Image.frombytes("RGB", size, data).resize((size[0] * 3, size[1] * 3), Image.NEAREST).save(path)


def cmd_autoplay(a) -> None:
    from .bot import autoplay
    from .levels import load_level
    from .world import World

    w = World(load_level(seed=a.seed, rooms=a.rooms))
    rec = Recorder(w, every=a.every) if a.gif else None
    t = time.time()
    res = autoplay(w, stop_stage=a.stages, stage_timeout=a.timeout * 60, verbose=True,
                   on_frame=rec, max_frames=a.max_frames)
    print("result:", res, f"{time.time() - t:.1f}s")
    if rec:
        frames = rec.frames[-a.max_gif:] if a.max_gif else rec.frames
        frames_to_gif(frames, a.gif, fps=60 // a.every)
        print("wrote", a.gif, len(frames), "frames")


def cmd_clips(a) -> None:
    """One GIF per puzzle chunk (first time each puzzle type appears)."""
    from .bot import autoplay
    from .levels import load_level
    from .world import World

    w = World(load_level(seed=a.seed, rooms=a.rooms))
    rec = Recorder(w, every=a.every)
    marks = []

    def on_frame(world, bot):
        if not marks or marks[-1][0] != bot.stage:
            marks.append((bot.stage, len(rec.frames)))
        rec(world, bot)

    res = autoplay(w, stop_stage=a.stages, stage_timeout=a.timeout * 60, on_frame=on_frame)
    print("result:", res)
    os.makedirs(a.out, exist_ok=True)
    seen = set()
    marks.append((None, len(rec.frames)))
    for (stage, i0), (_, i1) in zip(marks, marks[1:]):
        ck = w.level.chunks[stage]
        if ck["kind"] != "puzzle" or ck["name"] in seen:
            continue
        seen.add(ck["name"])
        path = os.path.join(a.out, f"{stage:02d}_{ck['name']}.gif")
        frames_to_gif(rec.frames[i0:i1], path, fps=60 // a.every)
        print("wrote", path, i1 - i0, "frames")


def _seeds(spec: str):
    if "-" in spec:
        lo, hi = spec.split("-")
        return range(int(lo), int(hi) + 1)
    return [int(x) for x in spec.split(",")]


def cmd_validate(a) -> None:
    """Bot plays many seeds; reports chunks where it got stuck."""
    from .bot import ScriptedBot, autoplay
    from .levels import load_level
    from .world import World

    total_ok, fails = 0, []
    for seed in _seeds(a.seeds):
        w = World(load_level(seed=seed, rooms=a.rooms))
        t = time.time()
        stage, frames, stuck = autoplay(w, stop_stage=a.stages, stage_timeout=a.timeout * 60)
        dt = time.time() - t
        print(f"seed {seed}: reached stage {stage} in {frames / 60:.0f}s game time ({dt:.0f}s wall)"
              + (f"  STUCK {stuck}" if stuck else ""), flush=True)
        total_ok += stuck is None
        if stuck:
            fails.append((seed, stuck))
    print(f"{total_ok}/{len(_seeds(a.seeds))} seeds cleared {a.stages} stages")


def cmd_ascii(a) -> None:
    from .levels import load_level

    lv = load_level(seed=a.seed, rooms=a.rooms)
    ck = lv.chunks[a.chunk]
    print(ck["name"], "mirror" if ck.get("mirror") else "", ck["top"], ck["bottom"])
    for i in range(ck["top"] - 1, ck["bottom"] + 2):
        print(f"{i - ck['top']:3d} {lv.map[i]}")
    if ck.get("recipe"):
        for ph in ck["recipe"]:
            print("  ", ph)


def cmd_replay(a) -> None:
    """Re-simulate a logged session from its actions and render it."""
    from .levels import Level
    from .world import Action, World

    path = os.path.join(a.session, "frames.jsonl.gz")
    with gzip.open(path, "rt") as f:
        header = json.loads(f.readline())
        rows = [json.loads(l) for l in f]
    lv = Level(**header["level"])
    w = World(lv, seed=header["seed"])
    rec = Recorder(w, every=a.every, follow=0)
    n = 0
    for row in rows:
        if row.get("type") == "event":
            if row["name"] == "reset_chunk":
                w.reset_chunk(row["chunk"])
            continue
        acts = [Action.from_list(v) for v in row["act"]]
        w.step(acts)
        rec(w)
        n += 1
    frames_to_gif(rec.frames, a.gif, fps=60 // a.every)
    print("replayed", n, "frames ->", a.gif)


def main(argv=None) -> None:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("autoplay")
    p.add_argument("--rooms", choices=["v1", "v2"], default="v1", help="tower variant (v2 = the shorter rooms)")
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--stages", type=int, default=12)
    p.add_argument("--timeout", type=int, default=90, help="seconds of game time per stage")
    p.add_argument("--max-frames", type=int, default=60 * 60 * 30)
    p.add_argument("--gif")
    p.add_argument("--every", type=int, default=3)
    p.add_argument("--max-gif", type=int, default=0)
    p = sub.add_parser("clips")
    p.add_argument("--rooms", choices=["v1", "v2"], default="v1", help="tower variant (v2 = the shorter rooms)")
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--stages", type=int, default=21)
    p.add_argument("--timeout", type=int, default=90)
    p.add_argument("--every", type=int, default=3)
    p.add_argument("--out", default="data/review/clips")
    p = sub.add_parser("validate")
    p.add_argument("--rooms", choices=["v1", "v2"], default="v1", help="tower variant (v2 = the shorter rooms)")
    p.add_argument("--seeds", default="0-4")
    p.add_argument("--stages", type=int, default=30)
    p.add_argument("--timeout", type=int, default=90)
    p = sub.add_parser("ascii")
    p.add_argument("--rooms", choices=["v1", "v2"], default="v1", help="tower variant (v2 = the shorter rooms)")
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--chunk", type=int, default=2)
    p = sub.add_parser("replay")
    p.add_argument("session")
    p.add_argument("--gif", default="replay.gif")
    p.add_argument("--every", type=int, default=3)
    a = ap.parse_args(argv)
    {"autoplay": cmd_autoplay, "clips": cmd_clips, "validate": cmd_validate, "ascii": cmd_ascii, "replay": cmd_replay}[a.cmd](a)


if __name__ == "__main__":
    main()
