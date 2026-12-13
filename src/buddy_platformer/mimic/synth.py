"""Synthetic sessions: two synthetic people play a tower together; saved in the session format.

  python -m buddy_platformer.mimic.synth --users 32 --seeds 0-3 --minutes 6 --jobs 6

Every person plays with several partners, on several towers. Output: data/mimic/sessions/synth/.
"""
from __future__ import annotations

import argparse
import os
import time
import zlib
from multiprocessing import get_context

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")

from ..levels import load_level  # noqa: E402
from ..personas import persona_pair  # noqa: E402
from ..ports import action_to_list  # noqa: E402
from ..world import World  # noqa: E402
from . import session  # noqa: E402
from .users import Style, SynthUser, population  # noqa: E402

OUT = session.ROOT / "sessions" / "synth"
MAX_START = 80


def section_start(rooms: str, seed: int, ck: int) -> int:
    """ck, kept inside the tower (every section has a spawn point to start from)."""
    return max(0, min(ck, len(load_level(seed=seed, rooms=rooms).chunks) - 2))


def play(seed: int, rooms: str, users: list, frames: int, tag: str, start: int = 0) -> dict:
    """users: [(uid, Style), (uid, Style)] for blue and orange; start = the section they start in.
    Returns a summary."""
    w = World(load_level(seed=seed, rooms=rooms), seed=seed)
    msgs: list = []
    real_reset = w.reset_chunk

    def reset_chunk(ck):  # the bots' R presses become reset lines, like the game's
        msgs.append({"f": w.frame, "reset": ck})
        real_reset(ck)

    w.reset_chunk = reset_chunk
    styles = [st for _, st in users]
    if start:
        w.reset_chunk(start)  # recorded like an R press, so a replay starts there too
    bots = persona_pair(w, *[(st.coop, 0.0) for st in styles], seed=seed, stage=start or None)
    people = [SynthUser(b, st, seed=zlib.crc32(tag.encode()) & 0xFFFF) for b, st in zip(bots, styles)]
    n_chunks = len(w.level.chunks)
    for _ in range(frames):
        acts = [u.act() for u in people]
        msgs.append({"f": w.frame, "a": [action_to_list(a) for a in acts]})
        w.step(acts)
        if w.max_chunk >= n_chunks - 1:
            break
    hello = {"seed": seed, "rooms": rooms, "buddy": None, "src": "synth",
             "users": [st.meta(uid) for uid, st in users]}
    session.save(OUT / f"{tag}.jsonl.gz", hello, msgs)
    return {"tag": tag, "frames": w.frame, "start": start, "max_chunk": w.max_chunk, "chunks": n_chunks}


def _job(args):
    return play(*args)


def plan(n_users: int, seeds: list[int], pop_seed: int, rooms: str, frames: int, partners: int = 3) -> list:
    """Each person plays with `partners` different people, on towers in turn, in both seats. A third of
    the games start at the bottom, the rest at a random section up to MAX_START (so every kind of
    section is seen, not only the first few)."""
    import random

    pop = population(n_users, pop_seed)
    rng = random.Random(f"starts:{pop_seed}")
    jobs = []
    for i, (uid, st) in enumerate(pop):
        for k in range(partners):
            j = (i + 1 + k * 7) % n_users
            seed = seeds[(i + k) % len(seeds)]
            pair = [(uid, st), pop[j]] if k % 2 == 0 else [pop[j], (uid, st)]
            start = 0 if rng.random() < 1 / 3 else section_start(rooms, seed, rng.randint(1, MAX_START))
            jobs.append((seed, rooms, pair, frames, f"p{pop_seed}_{i:02d}_{k}_s{seed}", start))
    return jobs


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--users", type=int, default=32)
    ap.add_argument("--pop-seed", type=int, default=0)
    ap.add_argument("--seeds", default="0-3")
    ap.add_argument("--rooms", default="v4")
    ap.add_argument("--minutes", type=float, default=6.0)
    ap.add_argument("--partners", type=int, default=3)
    ap.add_argument("--jobs", type=int, default=6)
    a = ap.parse_args(argv)
    lo, _, hi = a.seeds.partition("-")
    seeds = list(range(int(lo), int(hi or lo) + 1))
    jobs = plan(a.users, seeds, a.pop_seed, a.rooms, int(a.minutes * 3600), a.partners)
    t0 = time.time()
    with get_context("spawn").Pool(a.jobs) as pool:
        for r in pool.imap_unordered(_job, jobs):
            print(f"{r['tag']:>20}  frames {r['frames']:6d}  reached {r['max_chunk']:2d}/{r['chunks']}"
                  f"  ({time.time() - t0:.0f}s)", flush=True)


if __name__ == "__main__":
    main()
