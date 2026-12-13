"""How well does the buddy match *you*? From your recorded games (data/mimic/sessions/human/):

- **climb**: the buddy's highest section / yours, in the same games
- **match**: can a classifier tell 30 s clips of the buddy from 30 s clips of you, in your recent games?
  100% = it can't (indistinguishable), 0% = always told apart
- **coverage**: of the kinds of action you do (carry, throw, punch, wave, drop, ...), the share the buddy
  also does at >= 1/4 of your rate
- **retention**: kinds of action you did in older games that the buddy still does in the recent ones
- the behaviour numbers side by side

    python -m buddy_platformer.mimic.me [--recent 3]
"""
from __future__ import annotations

import argparse

import numpy as np

from . import session
from .closed import PLAYER_EVENTS
from .personal import HUMAN
from .rollout import SIG_NAMES, signature
from .valloop import c2st, coverage

CLIP = 1800  # 30 s


def game_stats(path):
    hello, msgs = session.load(path)
    buddy = hello.get("buddy", 1)
    me = 1 - buddy
    keys, st, best, ev = [], {0: [], 1: []}, {0: 0, 1: 0}, {0: {}, 1: {}}
    w = None
    for w, acts in session.replay(hello, msgs):
        keys.append(acts)
        for s in (0, 1):
            p, o = w.players[s], w.players[1 - s]
            st[s].append((p.x, p.y, p.vx, float(p.on_ground), o.x, o.y, w.chunk_at(p)))
            best[s] = max(best[s], w.chunk_at(p))
    # events: replay once more through the world to collect them (replay() yields before each step)
    from ..world import Action

    w2 = session.make_world(hello)
    for m in msgs:
        if "reset" in m:
            w2.reset_chunk(m["reset"])
            continue
        from ..ports import list_to_action

        for e in w2.step([list_to_action(a) or Action() for a in m["a"]]):
            if e[0] in PLAYER_EVENTS and len(e) > 1 and e[1] in (0, 1):
                ev[e[1]][e[0]] = ev[e[1]].get(e[0], 0) + 1
    keys = np.asarray(keys, np.int8)
    mins = len(keys) / 3600
    out = {}
    for s, who in ((me, "you"), (buddy, "buddy")):
        out[who] = {"best": best[s], "clips": signature(keys[:, s], np.asarray(st[s], np.float32), CLIP),
                    "events": {k: v / max(mins, 1e-6) for k, v in ev[s].items()}}
    out["minutes"] = mins
    out["kind"] = hello.get("buddy_kind", "?")   # games before 2026-12-13 14:00 didn't record it
    return out


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--recent", type=int, default=3, help="the newest games count as 'recent'")
    a = ap.parse_args(argv)
    paths = sorted(HUMAN.glob("*.jsonl.gz"))
    if not paths:
        print("no recorded games yet")
        return
    games = [game_stats(p) for p in paths]
    games = [g for g in games if g["kind"] in ("mimic", "?")]  # only games where a mimic was the buddy
    if not games:
        print("no games with a mimic buddy yet")
        return
    recent, older = games[-a.recent:], games[:-a.recent]
    climb = sum(g["buddy"]["best"] for g in recent) / max(1, sum(g["you"]["best"] for g in recent))
    acc = c2st(np.concatenate([g["buddy"]["clips"] for g in recent]), np.concatenate([g["you"]["clips"] for g in recent]))
    match = float(np.clip(1 - (acc - 0.5) / 0.5, 0, 1)) if not np.isnan(acc) else float("nan")

    def rates(gs, who):
        mins = sum(g["minutes"] for g in gs)
        tot = {}
        for g in gs:
            for k, v in g[who]["events"].items():
                tot[k] = tot.get(k, 0) + v * g["minutes"]
        return {k: v / max(mins, 1e-6) for k, v in tot.items()}

    cov, missing = coverage(rates(recent, "buddy"), rates(recent, "you"))
    old_kinds = {k for k, v in rates(older, "you").items() if v >= 0.5} if older else set()
    kept = [k for k in old_kinds if rates(recent, "buddy").get(k, 0) > 0]
    unknown = sum(g["kind"] == "?" for g in games)
    print(f"{len(games)} games ({sum(g['minutes'] for g in games):.1f} min); recent = last {len(recent)}"
          + (f"; {unknown} older game(s) didn't record which buddy played" if unknown else ""))
    print(f"climb     {100 * climb:.0f}% of yours (buddy {sum(g['buddy']['best'] for g in recent)} vs you "
          f"{sum(g['you']['best'] for g in recent)} sections)")
    print(f"match     {100 * match:.0f}%   (a classifier tells 30 s clips apart {100 * acc:.0f}% of the time; "
          f"{sum(len(g['you']['clips']) for g in recent)} clips each)" if not np.isnan(match)
          else "match     - (need at least 5 clips of 30 s each: play a few more minutes)")
    print(f"coverage  {100 * cov:.0f}%" + (f"   missing: {', '.join(missing)}" if missing else "") if not np.isnan(cov)
          else "coverage  -")
    if old_kinds:
        print(f"retention {len(kept)}/{len(old_kinds)} kinds of action from older games still done: "
              f"{', '.join(sorted(kept)) or '-'}")
    Y = np.concatenate([g["you"]["clips"] for g in recent])
    B = np.concatenate([g["buddy"]["clips"] for g in recent])
    if len(Y) and len(B):
        print("\n" + "\n".join(f"  {n:<20} you {y:7.2f}   buddy {b:7.2f}" for n, y, b in zip(SIG_NAMES, Y.mean(0), B.mean(0))))


if __name__ == "__main__":
    main()
