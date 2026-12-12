"""Headless tools: watch the game without a window.

  uv run python -m buddy_platformer.harness autoplay --seed 0 --stages 12 --gif out.gif
  uv run python -m buddy_platformer.harness validate --seeds 0-4 --stages 30
  uv run python -m buddy_platformer.harness ascii --seed 0 --chunk 4
  uv run python -m buddy_platformer.harness validate --rooms v2 --seeds 0-7   (the v2 rooms)
  uv run python -m buddy_platformer.harness replay data/sessions/<ts> --gif out.gif
  uv run python -m buddy_platformer.harness shot --style cozy --frame 2700 --out docs/styles/cozy.png
  (autoplay, clips, replay and shot take --style classic|cozy|neon|paper)
  uv run python -m buddy_platformer.harness shot --style cozy --rooms v3 --frame 0 --chunk 9 --out cliffs.png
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

    def __init__(self, world, every: int = 3, follow: int = 0, hud: bool = True, style: str = "classic"):
        import pygame

        from .render import make_renderer

        pygame.init()
        self.pg = pygame
        self.r = make_renderer(world, style)
        self.every, self.pid, self.hud = every, follow, hud
        self.frames = []
        self.font = pygame.font.Font(None, 14)
        self.r.follow(world, follow, snap=True)
        self.caption = ""

    def __call__(self, world, bot=None) -> None:
        if bot is not None and self.r.intent is None:
            self.r.intent = (1 - self.pid, bot)  # flag where the partner is heading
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
            ink = (40, 44, 66) if self.r.NAME == "paper" else (255, 255, 255)
            surf.blit(self.font.render(text, True, ink), (3, 3))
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
    rec = Recorder(w, every=a.every, style=a.style) if a.gif else None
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
    rec = Recorder(w, every=a.every, style=a.style)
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
    rec = Recorder(w, every=a.every, follow=0, style=a.style)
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


def cmd_shot(a) -> None:
    """One PNG of the game as play.py shows it (picture scaled up + HUD and name tags),
    taken at a given frame of the bot playing both characters."""
    import pygame

    from . import config as C
    from .bot import ScriptedBot
    from .levels import load_level
    from .render import draw_names, hud_info, make_renderer
    from .world import Action, World

    pygame.init()
    w = World(load_level(seed=a.seed, rooms=a.rooms))
    bot = ScriptedBot(w)
    r = make_renderer(w, a.style, juice=not a.no_juice)
    r.intent = (1, bot)
    r.follow(w, 0, snap=True)
    hint, seen = "", set()
    for _ in range(a.frame):
        w.step([x or Action() for x in bot.act()])
        r.follow(w, 0)
        idx = w.chunk_at(w.players[0])
        if idx not in seen:
            seen.add(idx)
            hint = w.level.chunks[idx].get("hint") or ""
    if a.chunk is not None:  # jump both characters to a chunk's start (to look at the art up there)
        w.reset_chunk(a.chunk)
        for _ in range(a.settle):
            w.step([Action(), Action()])
        r.follow(w, 0, snap=True)
        hint = ""
    win = pygame.Surface((C.VIEW_W * C.SCALE, C.VIEW_H * C.SCALE))
    pygame.transform.scale(r.draw(w, 0), win.get_size(), win)
    draw_names(r, win, w, {0: "YOU", 1: "BUDDY"}, 0)
    text = (f"Height {w.height_of(w.players[0]):.0f}  (best {w.best_height:.0f})   Section {w.max_chunk}   "
            f"You: blue (Tab swaps)   Buddy: scripted (B changes)   R: restart")
    r.ui_hud(win, hud_info(w, 0, "scripted", text))
    if hint:
        r.ui_hint(win, hint)
    if a.flash:
        r.ui_flash(win, a.flash)
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    pygame.image.save(win, a.out)
    print("wrote", a.out, "frame", w.frame, "chunk", w.level.chunks[w.chunk_at(w.players[0])]["name"])


def main(argv=None) -> None:
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("autoplay")
    p.add_argument("--rooms", choices=["v1", "v2", "v3", "v4"], default="v1", help="tower variant (v2 = the shorter rooms)")
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--stages", type=int, default=12)
    p.add_argument("--timeout", type=int, default=90, help="seconds of game time per stage")
    p.add_argument("--max-frames", type=int, default=60 * 60 * 30)
    p.add_argument("--gif")
    p.add_argument("--every", type=int, default=3)
    p.add_argument("--max-gif", type=int, default=0)
    p = sub.add_parser("clips")
    p.add_argument("--rooms", choices=["v1", "v2", "v3", "v4"], default="v1", help="tower variant (v2 = the shorter rooms)")
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--stages", type=int, default=21)
    p.add_argument("--timeout", type=int, default=90)
    p.add_argument("--every", type=int, default=3)
    p.add_argument("--out", default="data/review/clips")
    p = sub.add_parser("validate")
    p.add_argument("--rooms", choices=["v1", "v2", "v3", "v4"], default="v1", help="tower variant (v2 = the shorter rooms)")
    p.add_argument("--seeds", default="0-4")
    p.add_argument("--stages", type=int, default=30)
    p.add_argument("--timeout", type=int, default=90)
    p = sub.add_parser("ascii")
    p.add_argument("--rooms", choices=["v1", "v2", "v3", "v4"], default="v1", help="tower variant (v2 = the shorter rooms)")
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--chunk", type=int, default=2)
    p = sub.add_parser("replay")
    p.add_argument("session")
    p.add_argument("--gif", default="replay.gif")
    p.add_argument("--every", type=int, default=3)
    p = sub.add_parser("shot")
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--frame", type=int, default=2700)
    p.add_argument("--out", default="shot.png")
    p.add_argument("--rooms", choices=["v1", "v2", "v3", "v4", "solo"], default="v1")
    p.add_argument("--chunk", type=int, help="after --frame frames, teleport to this chunk's start and shoot there")
    p.add_argument("--settle", type=int, default=30, help="idle frames after the teleport")
    p.add_argument("--flash", default="")
    p.add_argument("--no-juice", action="store_true")
    from .render import STYLES

    for p in sub.choices.values():
        if p.prog.split()[-1] in ("autoplay", "clips", "replay", "shot"):
            p.add_argument("--style", choices=STYLES, default="classic")
    a = ap.parse_args(argv)
    {"shot": cmd_shot, "autoplay": cmd_autoplay, "clips": cmd_clips, "validate": cmd_validate, "ascii": cmd_ascii, "replay": cmd_replay}[a.cmd](a)


if __name__ == "__main__":
    main()
