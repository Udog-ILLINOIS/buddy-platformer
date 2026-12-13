"""Per-puzzle benchmark: start a fresh world at the beginning of puzzle k (exactly what R does
in play), let the players try for up to T frames, record success.

Whole-tower self-play was censored by the first puzzle (key_door): a model that can't clear it
scores the same as one standing still. Here every puzzle gets its own paired trial.

    uv run python -m buddy_platformer.bench run --models scripted,goal_boost,prior --seeds 200-229
    uv run python -m buddy_platformer.bench report
    uv run python -m buddy_platformer.bench run --rooms v2 --models scripted   (the v2 rooms)

Modes: self = the model drives both characters; p0 / p1 = the model drives that character and
the scripted bot (a stand-in for a competent partner) drives the other.

Persona partners (personas.py, room sets with the social rules, i.e. --rooms v3):
    persona:k=0.2,r=0.5                  kindness 0.2, reciprocity 0.5 (self = both seats, p0/p1 = one
                                         seat next to the scripted bot)
    prior+persona:k=0,r=1                seat 0 (blue) + seat 1 (orange): any of a model name,
    persona:k=1+persona:k=0              "scripted" or a persona, e.g. a model next to a persona
Rows of persona runs also carry the social event counts, the final treatment scores and berries.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RESULTS = ROOT / "data" / "results"
N_PUZZLES = 10  # the teaching order: one of each kind


def n_puzzles(rooms: str = "v1") -> int:
    from .chunks import ROOM_SETS

    return N_PUZZLES if rooms == "v1" else len(ROOM_SETS[rooms])


def results_file(rooms: str = "v1") -> Path:
    import os

    if os.environ.get("BENCH_OUT"):  # e.g. a validation run kept apart from the test results
        return RESULTS / os.environ["BENCH_OUT"]
    return RESULTS / ("bench.jsonl" if rooms == "v1" else f"bench_{rooms}.jsonl")


def puzzle_chunk(k: int) -> int:
    return 2 * k + 2  # start, climb, puzzle 0, climb, puzzle 1, ...


def puzzle_start(seed: int, k: int, rooms: str = "v1"):
    from .levels import load_level
    from .world import World

    w = World(load_level(seed=seed, rooms=rooms), seed=seed)
    ck = puzzle_chunk(k)
    w.reset_chunk(ck)
    w.max_chunk = max(w.max_chunk, ck)
    return w, ck


def _bot_side(w, ck, pid):
    from .bot import ScriptedBot
    from .world import Action

    bot = ScriptedBot(w, control=(pid,))
    bot.stage = ck

    class Side:
        def act(self, state, me):
            return bot.act()[me] or Action()

    return Side()


def is_persona_run(name: str) -> bool:
    return "+" in name or name.startswith("persona")


def split_models(s: str) -> list[str]:
    """"scripted,persona:k=0.2,r=0.5,prior" -> ["scripted", "persona:k=0.2,r=0.5", "prior"]"""
    out: list[str] = []
    for tok in s.split(","):
        if out and "=" in tok and "persona" not in tok and "persona" in out[-1]:
            out[-1] += "," + tok  # a persona's next parameter, not a new model
        else:
            out.append(tok)
    return out


def _seats(name, w, ck, mode):
    """One player per seat: a persona, the scripted bot, or a model."""
    from .personas import PersonaBot, parse_persona, persona_pair

    if "+" in name:
        seats = name.split("+", 1)
    elif mode in ("p0", "p1"):
        seats = [name, "scripted"] if mode == "p0" else ["scripted", name]
    else:
        seats = [name, name]
    scripted = [s == "scripted" or s.startswith("persona") for s in seats]
    if all(scripted):  # both follow the script: they share it (scripted = kindness 1, reciprocity 0)
        return persona_pair(w, seats[0], seats[1], seed=w.seed, stage=ck)
    from .evaluate import make_players

    out = [None, None]
    for i, s in enumerate(seats):
        if s.startswith("persona"):
            out[i] = PersonaBot(w, i, seed=w.seed, **parse_persona(s))
            out[i].stage = ck
        elif s == "scripted":
            out[i] = _bot_side(w, ck, i)
        else:
            out[i] = make_players(s, w)[i]
            if hasattr(out[i], "partner"):
                out[i].partner = None
    return out


def _players(name, w, ck, mode):
    if is_persona_run(name):
        return _seats(name, w, ck, mode)
    from .evaluate import make_players

    if name == "scripted":
        from .bot import ScriptedBot
        from .world import Action

        bot = ScriptedBot(w)
        bot.stage = ck
        cache = [None, None]

        class Both:
            def act(self, state, me):
                if cache[0] != w.frame:
                    cache[:] = [w.frame, bot.act()]
                return cache[1][me] or Action()

        b = Both()
        return [b, b]
    if name == "oracle":
        from .skills import OracleBuddy

        o = OracleBuddy(w, ck)
        return [o, o]
    pl = make_players(name, w)
    if mode in ("p0", "p1"):
        other = 1 if mode == "p0" else 0
        pl[other] = _bot_side(w, ck, other)
        if hasattr(pl[1 - other], "partner"):
            pl[1 - other].partner = None
    return pl


def run_puzzle(name: str, seed: int, k: int, mode: str = "self", T: int = 5400, rooms: str = "v1") -> dict:
    from .bot import feet_row
    from .world import Action

    from threadpoolctl import threadpool_limits

    threadpool_limits(1)  # per-decision predictions are tiny: threads only add overhead
    t0 = time.time()
    w, ck = puzzle_start(seed, k, rooms)
    ch = w.level.chunks[ck]
    players = _players(name, w, ck, mode)
    need_state = name not in ("idle", "scripted") or mode != "self"
    if is_persona_run(name) and all(s == "scripted" or s.startswith("persona") for s in name.split("+")):
        need_state = False  # personas read the world directly
    up = 0
    resets = throws = aimed = 0
    start_row = [feet_row(p) for p in w.players]
    best_row = list(start_row)  # highest row (smallest) each player reached in this attempt
    for f in range(T):
        state = w.snapshot() if need_state else None
        acts = [players[i].act(state, i) or Action() for i in (0, 1)]
        ev = w.step(acts) or []
        for e in ev:
            if e and e[0] == "throw":
                throws += 1
                aimed += bool(e[-1])
            elif e and e[0] == "spike_reset":
                resets += 1
        for i, p in enumerate(w.players):
            best_row[i] = min(best_row[i], feet_row(p))
        if any(w.chunk_at(p) < ck for p in w.players):  # fell out the bottom: what R does
            w.reset_chunk(ck)
            resets += 1
        # (v1/v2: standing up there; social rooms: up there, landed or already climbing on,
        # since tired players set off again at once)
        each = [feet_row(p) <= ch["top"] and (p.on_ground or rooms in ("v3", "v4", "solo"))
                and not str(p.support).startswith("plat") for p in w.players]
        above = all(each)
        up = up + 1 if above else 0
        if up >= 30:
            break
    row = {"model": name, "mode": mode, "seed": seed, "k": k, "puzzle": ch["name"],
           "mirror": bool(ch.get("mirror")), "success": up >= 30, "frames": f + 1,
           "resets": resets, "throws": throws, "aimed": aimed, "wall_s": round(time.time() - t0, 1),
           # for failure reasons: who was up there at the end, how many rows each climbed at best
           "up_each": [bool(e) for e in each], "rose": [s - b for s, b in zip(start_row, best_row)],
           "room_rows": ch["bottom"] - ch["top"]}
    if is_persona_run(name) and w.social is not None:
        row.update(social=w.social.summary()["counts"], treatment=w.social.summary()["treatment"],
                   berries=[p.berries for p in w.players])
    return row


def run_climb(name: str, seed: int, task: str = "solo", T: int = 7200) -> dict:
    """Movement check outside the puzzle rooms (the benchmark above never leaves them).
    task "opening": both characters from the tower start; success = both reach the first puzzle room.
    task "solo": the model drives blue alone up an endless solo tower (orange idle); score = climbs cleared."""
    from .agents import IdleBuddy
    from .levels import load_level
    from .world import Action, World

    from threadpoolctl import threadpool_limits

    threadpool_limits(1)
    t0 = time.time()
    rooms = "solo" if task == "solo" else "v1"
    w = World(load_level(seed=seed, rooms=rooms), seed=seed)
    players = list(_players(name, w, 1, "self"))  # stage 1 = the first climb (the start has no route)
    if task == "solo":
        players[1] = IdleBuddy()
    best = [0, 0]
    drops = 0
    low = [p.y for p in w.players]
    f = 0
    for f in range(T):
        state = w.snapshot()
        w.step([players[i].act(state, i) or Action() for i in (0, 1)])
        for i, p in enumerate(w.players):
            best[i] = max(best[i], w.chunk_at(p))
            low[i] = min(low[i], p.y)
            if p.y - low[i] > 16 * 6:
                drops += i == 0 or task == "opening"
                low[i] = p.y
        if task == "opening" and min(best) >= 2:
            break
    climbs = best[0] // 2 if task == "solo" else None
    return {"model": name, "task": task, "seed": seed, "success": task == "opening" and min(best) >= 2,
            "climbs": climbs, "frames": f + 1, "falls": drops, "wall_s": round(time.time() - t0, 1)}


def _climb_job(args):
    return run_climb(*args)


def cmd_climb(a):
    from concurrent.futures import ProcessPoolExecutor

    jobs = [(m, s, t, a.T) for m in a.models.split(",") for t in a.tasks.split(",") for s in _seeds(a.seeds)]
    out = RESULTS / "climb.jsonl"
    rows = []
    with ProcessPoolExecutor(a.workers) as ex, open(out, "a") as fh:
        for r in ex.map(_climb_job, jobs):
            r["hash"] = model_hash(r["model"])
            fh.write(json.dumps(r) + "\n")
            fh.flush()
            rows.append(r)
    for m in a.models.split(","):
        for t in a.tasks.split(","):
            rs = [r for r in rows if r["model"] == m and r["task"] == t]
            if t == "opening":
                print(f"{m:22s} opening  {sum(r['success'] for r in rs)}/{len(rs)} reach the first puzzle,"
                      f" mean {sum(r['frames'] for r in rs) / len(rs) / 60:.0f}s")
            else:
                c = sum(r["climbs"] for r in rs)
                print(f"{m:22s} solo     {c / len(rs):.1f} climbs per {a.T / 3600:.0f} min,"
                      f" {sum(r['falls'] for r in rs) / max(1, c):.2f} falls per climb")


def model_hash(name: str) -> str:
    from .evaluate import MODELS

    if is_persona_run(name):  # a seat pairing: the model's hash, if one of the seats is a model
        hs = [model_hash(s) for s in name.split("+") if not s.startswith("persona") and "+" in name]
        return next((h for h in hs if h != "-"), "-")
    p = MODELS / f"{name.removesuffix('_noturn')}.pkl"
    return hashlib.md5(p.read_bytes()).hexdigest()[:8] if p.exists() else "-"


def _seeds(s):
    lo, hi = (int(v) for v in s.split("-")) if "-" in s else (int(s),) * 2
    return range(lo, hi + 1)


def cmd_run(a):
    from concurrent.futures import ProcessPoolExecutor, as_completed

    RESULTS.mkdir(parents=True, exist_ok=True)
    out = results_file(a.rooms)
    jobs = []
    done = set()
    if getattr(a, "resume", False) and out.exists():  # skip trials already in the file (same model file)
        done = {(r["model"], r["mode"], r["seed"], r["k"], r.get("hash")) for r in map(json.loads, open(out))}
    with ProcessPoolExecutor(a.workers) as ex:
        for name in split_models(a.models):
            h = model_hash(name)
            for mode in (["self"] if name == "scripted" or "+" in name else a.modes.split(",")):
                for seed in _seeds(a.seeds):
                    for k in range(n_puzzles(a.rooms)):
                        if (name, mode, seed, k, h) not in done:
                            jobs.append((h, ex.submit(run_puzzle, name, seed, k, mode, a.T, a.rooms)))
        n = 0
        futs = {f: h for h, f in jobs}
        with open(out, "a") as fh:
            for fut in as_completed(futs):
                r = fut.result()
                r["hash"] = futs[fut]
                fh.write(json.dumps(r) + "\n")
                n += 1
                if n % 50 == 0:
                    print(f"  {n}/{len(jobs)}", flush=True)
    cmd_report(a)


def load(latest_only=True, rooms: str = "v1"):
    rows = [json.loads(l) for l in open(results_file(rooms))]
    if latest_only:  # the newest model file wins; older rows of a retrained model are dropped
        last = {}
        for r in rows:
            last[r["model"]] = r["hash"]
        rows = [r for r in rows if r["hash"] == last[r["model"]]]
    dedup = {}
    for r in rows:
        dedup[(r["model"], r["mode"], r["seed"], r["k"])] = r
    return list(dedup.values())


def cmd_report(a):
    import collections

    rows = load(rooms=getattr(a, "rooms", "v1"))
    by = collections.defaultdict(list)
    for r in rows:
        by[(r["model"], r["mode"])].append(r)
    puzzles = sorted({(r["k"], r["puzzle"]) for r in rows})
    wd = max([16] + [len(m) + 1 for m, _ in by])
    head = f"{'model':<{wd}}{'mode':<6}{'all':>6}" + "".join(f"{p[:9]:>10}" for _, p in puzzles)
    print(head)
    for (m, mode), rs in sorted(by.items()):
        line = f"{m:<{wd}}{mode:<6}{100 * sum(r['success'] for r in rs) / len(rs):>5.0f}%"
        for k, _ in puzzles:
            sub = [r for r in rs if r["k"] == k]
            line += f"{100 * sum(r['success'] for r in sub) / max(1, len(sub)):>9.0f}%"
        print(line)


def main():
    from .world import legacy_social

    legacy_social()  # the kindness benchmark scores social acts (the game does not)
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("run")
    p.add_argument("--models", default="scripted")
    p.add_argument("--modes", default="self,p0,p1")
    p.add_argument("--seeds", default="200-229")
    p.add_argument("--T", type=int, default=5400)
    p.add_argument("--workers", type=int, default=8)
    p.add_argument("--resume", action="store_true", help="skip trials already in the results file")
    p.add_argument("--rooms", choices=["v1", "v2", "v3", "v4"], default="v1",
                   help="tower variant; v2 results go to data/results/bench_v2.jsonl")
    p = sub.add_parser("climb")
    p.add_argument("--models", default="scripted")
    p.add_argument("--tasks", default="opening,solo")
    p.add_argument("--seeds", default="200-205")
    p.add_argument("--T", type=int, default=7200)
    p.add_argument("--workers", type=int, default=8)
    p = sub.add_parser("report")
    p.add_argument("--rooms", choices=["v1", "v2", "v3", "v4"], default="v1")
    a = ap.parse_args()
    {"run": cmd_run, "report": cmd_report, "climb": cmd_climb}[a.cmd](a)


if __name__ == "__main__":
    main()
