import sys, random
from rooms import *
from buddy_platformer.world import World
from buddy_platformer.bot import autoplay
from buddy_platformer import bot as botmod

def build(room, seed, mirror):
    chunks.TEACH_ORDER = [room, room]
    chunks.ALL_PUZZLES = chunks.TEACH_ORDER
    # force mirror choice
    orig = CB.mirrored
    lv = None
    for s in range(seed, seed + 400):
        lv = chunks.build_tower(s, n_puzzles=2)
        if bool(lv.chunks[2].get("mirror")) == mirror:
            return lv, s
    raise SystemExit("no seed")

names = sys.argv[1:] or [r.__name__ for r in ROOMS]
for room in ROOMS:
    if room.__name__ not in names: continue
    if "-p" not in sys.argv:
        b = room()
        print(room.__name__); print("".join(b.above)); print("\n".join(b.rows()))
    for mirror in (False, True):
        ok = 0; info = []
        base = 0
        for k in range(4):
            lv, s = build(room, base, mirror); base = s + 1
            w = World(lv, seed=s)
            st, fr, stuck = autoplay(w, max_frames=60*120, stop_stage=3, stage_timeout=60*45)
            # frames spent in puzzle
            ok += st >= 3
            info.append((s, st, fr, stuck and stuck["phase"]))
        print(flush=True, end=""); print(f"  {room.__name__} mirror={mirror}: {ok}/4", info)
