"""Kindness self-check: persona pairs climb a few v3 towers, headless.

    uv run python scripts/kindness_demo.py                       (k = 0, 0.5, 1 against each other)
    uv run python scripts/kindness_demo.py --seeds 200-205 --rooms 10 --ks 0,0.25,0.5,0.75,1
    uv run python scripts/kindness_demo.py --pairs "persona:k=1,r=1+persona:k=0"

Each pair plays a tower from the start until `--rooms` puzzle rooms are cleared (or the time runs
out: that would be a deadlock). Per pair it reports rooms cleared, seconds per room (climbs
included), restarts (R presses by the bots' watchdog), social acts by each character, berries, and
the final treatment scores. What to look for: (a) selfish acts happen, (b) every pair clears every
room, (c) the more selfish the pair, the slower. Rows are appended to data/results/kindness_demo.jsonl.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from pathlib import Path

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")
os.environ.setdefault("PYGAME_HIDE_SUPPORT_PROMPT", "1")
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

ACTS = ["steal", "shove", "stomp", "abandon", "berry_hog", "lift", "fetch", "pass", "wait"]
DILEMMAS = ["door", "stone", "exit", "energy"]  # the dilemma rooms: choices counted as kind:selfish


def run_tower(spec0: str, spec1: str, seed: int, rooms: int, room_budget: int, wall_limit: float = 900) -> dict:
    from buddy_platformer.levels import load_level
    from buddy_platformer.personas import persona_pair
    from buddy_platformer.world import World

    t0 = time.process_time()
    w = World(load_level(seed=seed, rooms="v3"), seed=seed)
    bots = persona_pair(w, spec0, spec1, seed=seed)
    d = bots[0].dir
    # chunks: start, climb, room 0, climb, room 1, ...: room k is cleared once the script is at stage 2k + 3
    cleared_at: list[int] = []
    events: dict[str, int] = {}
    intents = [{}, {}]
    worst = 0  # longest time spent on one room (frames)
    last = 0
    for f in range(rooms * room_budget):
        ev = w.step([b.act() for b in bots])
        for e in ev:
            if e[0] in ("steal", "stomp", "lift", "shove", "berry", "abandon", "fetch", "spike_reset"):
                events[e[0]] = events.get(e[0], 0) + 1
        for i, b in enumerate(bots):
            if b.social_act != "none":
                intents[i][b.social_act] = intents[i].get(b.social_act, 0) + 1
        while len(cleared_at) < rooms and d.bot.stage >= 2 * len(cleared_at) + 3:
            cleared_at.append(w.frame)
            worst, last = max(worst, w.frame - last), w.frame
        if len(cleared_at) >= rooms:
            break
        if f % 600 == 0 and time.process_time() - t0 > wall_limit:
            break  # (planning around a stall is slow: give up after --wall CPU seconds, report where)
    soc = w.social.summary()
    return {"pair": f"{spec0}+{spec1}", "seed": seed, "rooms": rooms, "cleared": len(cleared_at),
            "frames": w.frame, "room_frames": [b - a for a, b in zip([0] + cleared_at, cleared_at)],
            "worst_room_s": round(worst / 60, 1), "restarts": d.resets + d.bot.resets,
            "events": events, "counts": soc["counts"], "treatment": soc["treatment"],
            "berries": [p.berries for p in w.players], "intent_frames": intents,
            "stopped_at": None if len(cleared_at) >= rooms else {
                "stage": d.bot.stage, "name": w.level.chunks[d.bot.stage]["name"], "phase": d.bot.phase,
                "stage_s": round(d.stage_t / 60), "acts": [b.social_act for b in bots],
                "roles": [(a.kind, a.finished) for a in (d.bot.actions or {}).values()],
                "pos": [[round(p.x / 16, 1), int((p.y + p.h - 1) // 16), w.chunk_at(p)] for p in w.players]},
            "cpu_s": round(time.process_time() - t0, 1)}


def dil(rs, kind: str, seat: int) -> str:
    n = [sum(r["counts"][seat].get(f"{kind}_{c}", 0) for r in rs) for c in ("kind", "selfish")]
    return f"{n[0]}:{n[1]}"


def _job(a):
    return run_tower(*a)


def main() -> None:
    from buddy_platformer.world import legacy_social

    legacy_social()  # the kindness benchmark scores social acts (the game does not)
    ap = argparse.ArgumentParser()
    ap.add_argument("--seeds", default="200-202")
    ap.add_argument("--rooms", type=int, default=10, help="puzzle rooms per tower (the first 10 = one of each kind)")
    ap.add_argument("--ks", default="0,0.5,1", help="kindness levels played against each other (reciprocity --r)")
    ap.add_argument("--r", type=float, default=0.0)
    ap.add_argument("--pairs", default="persona:k=1,r=1+persona:k=0;persona:k=1,r=1+persona:k=1;persona:k=0,r=1+persona:k=0,r=1",
                    help="extra seat0+seat1 pairs, separated by ;")
    ap.add_argument("--budget", type=int, default=150, help="seconds allowed per room before calling it a deadlock")
    ap.add_argument("--wall", type=float, default=900, help="give up on a tower after this many CPU seconds")
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--out", default=str(ROOT / "data" / "results" / "kindness_demo.jsonl"))
    a = ap.parse_args()
    lo, hi = (int(v) for v in a.seeds.split("-")) if "-" in a.seeds else (int(a.seeds),) * 2
    ks = [float(k) for k in a.ks.split(",") if k]
    name = lambda k: f"persona:k={k:g},r={a.r:g}"
    pairs = [(name(k0), name(k1)) for i, k0 in enumerate(ks) for k1 in ks[i:]]
    pairs += [tuple(p.split("+", 1)) for p in a.pairs.split(";") if p]
    jobs = [(p0, p1, s, a.rooms, a.budget * 60, a.wall) for p0, p1 in pairs for s in range(lo, hi + 1)]

    from concurrent.futures import ProcessPoolExecutor

    from concurrent.futures import as_completed

    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    rows = []
    with ProcessPoolExecutor(a.workers) as ex, open(a.out, "a") as fh:
        for fut in as_completed([ex.submit(_job, j) for j in jobs]):
            r = fut.result()
            rows.append(r)
            fh.write(json.dumps(r) + "\n")
            fh.flush()
            print(f"  {len(rows)}/{len(jobs)}  {r['pair']} seed {r['seed']}: {r['cleared']}/{r['rooms']} rooms, "
                  f"{r['frames'] / 60:.0f} s of play ({r['cpu_s']:.0f} s cpu)", file=sys.stderr, flush=True)

    print(f"{hi - lo + 1} v3 towers x {a.rooms} rooms per pair   (seat 0 = blue, seat 1 = orange)")
    head = (f"{'pair (blue + orange)':<38}{'cleared':>9}{'s/room':>8}{'worst':>7}{'R':>4}  "
            + " ".join(f"{k[:6]:>7}" for k in ACTS) + f"{'berries':>10}{'treated: blue, orange':>24}"
            + "   " + " ".join(f"{k:>11}" for k in DILEMMAS))
    print(head)
    for p0, p1 in pairs:
        rs = [r for r in rows if r["pair"] == f"{p0}+{p1}"]
        cleared, total = sum(r["cleared"] for r in rs), sum(r["rooms"] for r in rs)
        secs = sum(sum(r["room_frames"]) for r in rs) / max(1, cleared) / 60
        cells = []
        for k in ACTS:
            n = [sum(r["counts"][i].get(k, 0) for r in rs) for i in (0, 1)]
            cells.append(f"{n[0]}/{n[1]}")
        berries = [sum(r["berries"][i] for r in rs) for i in (0, 1)]
        treat = [sum(r["treatment"][i] for r in rs) / len(rs) for i in (0, 1)]
        label = f"{p0.replace('persona:', '')} + {p1.replace('persona:', '')}"
        print(f"{label:<38}{f'{cleared}/{total}':>9}{secs:>8.1f}{max(r['worst_room_s'] for r in rs):>7.0f}"
              f"{sum(r['restarts'] for r in rs):>4}  " + " ".join(f"{c:>7}" for c in cells)
              + f"{f'{berries[0]}/{berries[1]}':>10}{f'{treat[0]:+.2f}, {treat[1]:+.2f}':>24}" + "   "
              + " ".join(f"{'/'.join(dil(rs, k, i) for i in (0, 1)):>11}" for k in DILEMMAS))
    print("acts are blue's/orange's counts (how each treated the other); treated = final treatment of that "
          "character by the other, mean over towers, in [-1, 1]")
    print("door / stone / exit / energy: the dilemma rooms, blue's/orange's choices as kind:selfish")
    dead = [r for r in rows if r["cleared"] < r["rooms"]]
    print("towers not finished:", len(dead))
    for r in dead:
        print("  ", r["pair"], "seed", r["seed"], "cleared", r["cleared"], r["stopped_at"])


if __name__ == "__main__":
    main()
