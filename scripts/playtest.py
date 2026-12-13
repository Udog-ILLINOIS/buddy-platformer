"""Headless playtest: whole towers, many seeds, looking for stuck states, slow rooms and falls.

    PYTHONPATH=src python scripts/playtest.py --rooms v4 --seeds 0-7 --rooms-high 30 --pair bot
    PYTHONPATH=src python scripts/playtest.py --pair persona --k 0.9   (a kind "you" + the play buddy)
    PYTHONPATH=src python scripts/playtest.py --pair persona --k 0.1   (a selfish "you")

pair bot: the scripted bot plays both. pair persona: "you" (blue) is a persona of kindness k with its
own script (like a person: nobody resets rooms for you), the buddy (orange) is exactly play.py's
--buddy kind (persona + mirror model + clumsiness). A section with no new progress for --stall
seconds of game time is a stall: it is logged with a picture (data/review/playtest/).
"""
from __future__ import annotations

import argparse
import json
import os
import random
import sys
import time
from collections import Counter
from pathlib import Path

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")
os.environ.setdefault("PYGAME_HIDE_SUPPORT_PROMPT", "1")
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))


def make_pair(w, pair, k, seed):
    from buddy_platformer.mirror import CountsPredictor, GRUPredictor, MirrorPolicy, OpportunityTracker
    from buddy_platformer.world import Action

    tracker = OpportunityTracker()
    if pair == "bot":
        from buddy_platformer.bot import ScriptedBot

        bot = ScriptedBot(w)

        def act():
            return [a or Action() for a in bot.act()]

        return act, tracker, None, bot
    from buddy_platformer.mirror_persona import MirrorChooser, TraitChooser, attach
    from buddy_platformer.personas import Director, PersonaBot

    rng = random.Random(f"playtest:{seed}:{k}")
    if pair == "human":  # a stand-in for a person: the scripted bot drives blue alone (play.py --sim-human)
        from buddy_platformer.bot import ScriptedBot

        you = ScriptedBot(w, control=(0,))
    else:
        you = PersonaBot(w, 0, kindness=k, seed=seed, director=Director(w, control=(0,)))
        attach(you, tracker, TraitChooser(k, rng), random.Random(f"opp:{seed}:0"))
    buddy = PersonaBot(w, 1, kindness=0.5, seed=seed, director=Director(w, control=(1,)))
    mfile = ROOT / "data" / "models" / "mirror_mlp.pkl"
    pred = GRUPredictor(mfile) if mfile.exists() else CountsPredictor()
    mp = MirrorPolicy(pred, partner=0, gain=1.5)
    attach(buddy, tracker, MirrorChooser(mp), random.Random(f"opp:{seed}:1"))
    buddy.mirror = mp
    buddy.clumsy = 0.6

    def act():
        a0 = you.act()[0] if pair == "human" else you.act(None, 0)
        return [a0 or Action(), buddy.act(None, 1) or Action()]

    return act, tracker, buddy, (you if pair == "human" else you.dir.bot)


def press_r(w, ck, bots):
    """R in play.py: the section of the one who presses it restarts for both. The scripts start it over."""
    w.reset_chunk(ck)
    for b in bots:
        b.stage = ck
        b.actions = None
        b.navs = {}
        b.fuel = {}
        b.begin_stage()


def run(seed, rooms, pair, k, rooms_high, stall_s, shots, restart=True):
    from buddy_platformer.levels import load_level
    from buddy_platformer.world import World

    w = World(load_level(seed=seed, rooms=rooms), seed=seed)
    act, tracker, buddy, script = make_pair(w, pair, k, seed)
    bots = [script] + ([buddy.dir.bot] if buddy is not None else [])
    puzzles = [i for i, c in enumerate(w.level.chunks) if c["kind"] == "puzzle"]
    goal = puzzles[min(rooms_high, len(puzzles)) - 1] + 1  # the climb above the last room
    t0 = time.time()
    last_gain, best = 0, 0
    entered = {}
    stalls, falls, ev_count = [], 0, Counter()
    low = [p.y for p in w.players]
    dec = Counter()
    max_frames = rooms_high * 60 * 150
    while w.frame < max_frames:
        ev = w.step(act())
        for e in ev:
            if e and e[0] in ("spike_reset", "fell_out", "reset_chunk", "box_home", "item_home", "shove", "stomp",
                              "steal", "gift", "lift", "abandon", "fetch", "wait"):
                ev_count[e[0]] += 1
        ds = tracker.update(w, ev)
        if ds:
            for d in ds:
                dec[(d[1], d[2], d[3])] += 1
            if buddy is not None:
                buddy.mirror.feed(ds)
        for i, p in enumerate(w.players):
            low[i] = min(low[i], p.y)
            if p.y - low[i] > 16 * 7:  # a fall of 7+ tiles
                falls += 1
                low[i] = p.y
            if p.on_ground:
                low[i] = p.y
        m = min(w.chunk_at(p) for p in w.players)
        if m > best:
            best, last_gain = m, w.frame
            entered.setdefault(m, w.frame)
        if best >= goal:
            break
        if w.frame - last_gain > stall_s * 60:
            ck = w.level.chunks[m]
            info = {"chunk": m, "name": ck["name"], "kind": ck["kind"], "quirk": ck.get("quirk"),
                    "frame": w.frame, "players": [(round(p.x / 16, 1), round(p.y / 16, 1), w.chunk_at(p),
                                                   round(p.energy)) for p in w.players],
                    "stage": script.stage, "phase": getattr(script, "phase", None)}
            if shots:
                info["png"] = snap(w, seed, pair, k, m)
            stalls.append(info)
            last_gain = w.frame
            if len(stalls) >= 6:
                break
            if restart:  # what a person does when stuck: press R (the section restarts for both)
                press_r(w, m, [b for b in {id(x): x for x in bots}.values()])
                ev_count["R"] += 1
    durations = {}
    keys = sorted(entered)
    for a, b in zip(keys, keys[1:]):
        durations[a] = (entered[b] - entered[a]) / 60
    by_name = {}
    for ck, s in durations.items():
        c = w.level.chunks[ck]
        name = c["name"] if c["kind"] == "puzzle" else f"climb:{c.get('quirk')}"
        by_name.setdefault(name, []).append(round(s, 1))
    soc = w.social.summary() if w.social is not None else {}
    return {"seed": seed, "rooms": rooms, "pair": pair, "k": k, "reached": best, "goal": goal,
            "cleared": sum(1 for i in puzzles if i < best), "game_min": round(w.frame / 3600, 1),
            "wall_s": round(time.time() - t0), "stalls": stalls, "falls": falls, "events": dict(ev_count),
            "times": by_name, "decisions": {f"{a}:{c}:{'selfish' if s else 'kind'}": n for (a, c, s), n in dec.items()},
            "treatment": soc.get("treatment"), "bond": buddy.mirror.friendliness() if buddy is not None else None}


def snap(w, seed, pair, k, ck):
    import pygame

    from buddy_platformer.render import make_renderer

    pygame.init()
    r = make_renderer(w, "cozy")
    r.follow(w, 0, snap=True)
    out = ROOT / "data" / "review" / "playtest"
    out.mkdir(parents=True, exist_ok=True)
    path = out / f"stall_s{seed}_{pair}_k{k}_c{ck}_f{w.frame}.png"
    pygame.image.save(pygame.transform.scale(r.draw(w, 0), (426 * 2, 272 * 2)), str(path))
    return str(path.relative_to(ROOT))


def _job(a):
    try:
        return run(*a)
    except Exception as e:  # a crash is a finding too
        import traceback

        return {"seed": a[0], "pair": a[2], "k": a[3], "error": repr(e), "tb": traceback.format_exc()[-1500:]}


def main():
    from buddy_platformer.world import legacy_social

    legacy_social()  # the kindness benchmark scores social acts (the game does not)
    ap = argparse.ArgumentParser()
    ap.add_argument("--rooms", default="v4")
    ap.add_argument("--seeds", default="0-3")
    ap.add_argument("--pair", default="bot", choices=["bot", "persona", "human"])
    ap.add_argument("--k", default="0.9", help="persona kindness (comma list)")
    ap.add_argument("--rooms-high", type=int, default=30, help="puzzle rooms to climb")
    ap.add_argument("--stall", type=int, default=150, help="seconds of game time without progress = stall")
    ap.add_argument("--workers", type=int, default=2)
    ap.add_argument("--shots", action="store_true")
    ap.add_argument("--no-restart", action="store_true", help="never press R on a stall")
    ap.add_argument("--out", default="")
    a = ap.parse_args()
    lo, hi = (int(v) for v in a.seeds.split("-")) if "-" in a.seeds else (int(a.seeds), int(a.seeds))
    jobs = [(s, a.rooms, a.pair, float(k), a.rooms_high, a.stall, a.shots, not a.no_restart) for k in a.k.split(",")
            for s in range(lo, hi + 1)]
    from concurrent.futures import ProcessPoolExecutor

    rows = []
    with ProcessPoolExecutor(a.workers) as ex:
        for r in ex.map(_job, jobs):
            rows.append(r)
            if "error" in r:
                print(f"seed {r['seed']} {r['pair']} k={r['k']}: CRASH {r['error']}\n{r['tb']}", flush=True)
                continue
            st = "; ".join(f"{s['name']}@{s['chunk']}" for s in r["stalls"]) or "-"
            print(f"seed {r['seed']} {r['pair']} k={r['k']}: {r['cleared']}/{a.rooms_high} rooms, "
                  f"{r['game_min']} game-min, {r['wall_s']} s wall, falls {r['falls']}, stalls: {st}, "
                  f"events {r['events']}, bond {r['bond']}", flush=True)
    if a.out:
        with open(a.out, "w") as fh:
            for r in rows:
                fh.write(json.dumps(r) + "\n")
    agg = {}
    for r in rows:
        for n, ts in r.get("times", {}).items():
            agg.setdefault(n, []).extend(ts)
    print("\nseconds per section (median / max, n):")
    for n, ts in sorted(agg.items()):
        ts = sorted(ts)
        print(f"  {n:18s} {ts[len(ts) // 2]:6.1f} {ts[-1]:6.1f}  n={len(ts)}")


if __name__ == "__main__":
    main()
