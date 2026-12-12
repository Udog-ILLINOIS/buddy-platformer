"""Screenshots for docs/screens/ (the v4 tower, cozy style), headless:

    PYTHONPATH=src python scripts/make_screens.py
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")
os.environ.setdefault("PYGAME_HIDE_SUPPORT_PROMPT", "1")
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

import pygame  # noqa: E402
from PIL import Image, ImageDraw  # noqa: E402

from buddy_platformer import config as C  # noqa: E402
from buddy_platformer import zones  # noqa: E402
from buddy_platformer.levels import load_level  # noqa: E402
from buddy_platformer.render import draw_names, hud_info, make_renderer  # noqa: E402
from buddy_platformer.world import Action, World  # noqa: E402

OUT = ROOT / "docs" / "screens"


def img(surf) -> Image.Image:
    return Image.frombytes("RGB", surf.get_size(), pygame.image.tobytes(surf, "RGB"))


def view(w, r, ck, settle=40):
    w.reset_chunk(ck)
    for _ in range(settle):
        w.step([Action(), Action()])
        r.follow(w, 0, snap=True)
    return img(r.draw(w, 0))


def window(w, r, flash=""):
    win = pygame.Surface((C.VIEW_W * C.SCALE, C.VIEW_H * C.SCALE))
    pygame.transform.scale(r.draw(w, 0), win.get_size(), win)
    draw_names(r, win, w, {0: "YOU", 1: "BUDDY"}, 0)
    info = hud_info(w, 0, "kind")
    info["bond"] = 0.72
    r.ui_hud(win, info)
    if flash:
        r.ui_flash(win, flash)
    return img(win).resize((C.VIEW_W * 2, C.VIEW_H * 2), Image.LANCZOS)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    pygame.init()
    w = World(load_level(seed=0, rooms="v4"), seed=0)
    r = make_renderer(w, "cozy")
    # 1. the start, with the HUD and the first banner
    r.follow(w, 0, snap=True)
    window(w, r)  # the HUD sees the start: the first banner goes up
    for _ in range(30):
        w.step([Action(), Action()])
        r.follow(w, 0)
    window(w, r).save(OUT / "start_hud.png")
    # 2. a biome per tile: the first pass, then seasons
    chs = w.level.chunks
    rows = w.rows
    want, seen = [], set()
    for i, c in enumerate(chs):
        if c["kind"] != "filler":
            continue
        b = zones.biome_at(rows - 1 - c["bottom"] + 6)
        if b not in seen and zones.zone(rows - 1 - c["bottom"] + 6)[2] == 0:
            seen.add(b)
            want.append((i, zones.title(b)))
        if len(want) >= 12:
            break
    tiles = []
    for ck, title in want:
        im = view(w, r, ck)
        d = ImageDraw.Draw(im)
        d.rectangle((0, 0, 8 + 6 * len(title), 13), fill=(40, 26, 34))
        d.text((4, 1), title, fill=(255, 240, 214))
        tiles.append(im)
    cols = 4
    W, H = tiles[0].size
    m = Image.new("RGB", (cols * W, ((len(tiles) + cols - 1) // cols) * H))
    for k, t in enumerate(tiles):
        m.paste(t, ((k % cols) * W, (k // cols) * H))
    m.save(OUT / "biomes.png")
    # 3. quirks: a gusty climb mid-gust, a light-gravity climb
    for q, name in (("wind", "quirk_wind.png"), ("lowgrav", "quirk_lowgrav.png"), ("drift", "quirk_drift.png")):
        ck = next(i for i, c in enumerate(chs) if c.get("quirk") == q)
        w.reset_chunk(ck)
        w.frame = 300  # a gust is blowing (zones.wind)
        for _ in range(40):
            w.step([Action(), Action()])
        w.players[0].y -= 5 * 16  # up in the climb, to see it
        r.follow(w, 0, snap=True)
        window(w, r).save(OUT / name)
    # 4. the new room
    ck = next(i for i, c in enumerate(chs) if c["name"] == "spring_gate")
    view(w, r, ck)
    window(w, r).save(OUT / "spring_gate.png")
    print("wrote", sorted(p.name for p in OUT.glob("*.png")))


if __name__ == "__main__":
    main()
