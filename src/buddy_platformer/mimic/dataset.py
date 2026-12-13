"""Sessions -> per-frame examples, from one player's point of view.

For each frame and each seat played by a person (both seats in synthetic sessions, the human's in
recorded ones):

  x      what that player sees: features.flat_features (own state, partner, nearest objects, a
         13 x 19 tile patch around them), float16
  move   0 left, 1 none, 2 right
  jump   1 on the frame jump is pressed (not held: holding is the game's "tap = full jump")
  act    1 on the frame interact is pressed
  down   1 while down is held
  watch  1 inside a "watch me" hold (interact held >= HOLD frames)

Cached per session as data/mimic/cache/<name>.npz. Seats are stored separately (key prefix s0_, s1_).
"""
from __future__ import annotations

import argparse
import os
from multiprocessing import get_context
from pathlib import Path

import numpy as np

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")

from .. import config as C  # noqa: E402
from ..features import StaticMap, flat_features  # noqa: E402
from . import session  # noqa: E402
from .users import HOLD  # noqa: E402

CACHE = session.ROOT / "cache"
HEADS = ("move", "jump", "act", "down")


def labels(keys: np.ndarray) -> dict:
    """keys: [N, 5] (l, r, j, i, d) as applied -> label arrays."""
    k = keys.astype(bool)
    left, right, jump, act, down = (k[:, i] for i in range(5))
    prev = np.vstack([np.zeros((1, 5), bool), k[:-1]])
    move = 1 + (right & ~left).astype(np.int8) - (left & ~right).astype(np.int8)
    return {"move": move.astype(np.int8), "jump": (jump & ~prev[:, 2]).astype(np.int8),
            "act": (act & ~prev[:, 3]).astype(np.int8), "down": down.astype(np.int8),
            "watch": watch_spans(act)}


def watch_spans(held: np.ndarray, hold: int = HOLD) -> np.ndarray:
    """1 on every frame of an interact hold lasting >= hold frames."""
    out = np.zeros(len(held), np.int8)
    i, n = 0, len(held)
    while i < n:
        if held[i]:
            j = i
            while j < n and held[j]:
                j += 1
            if j - i >= hold:
                out[i:j] = 1
            i = j
        else:
            i += 1
    return out


def seats_of(hello: dict) -> list[int]:
    if hello.get("src") == "synth":
        return [0, 1]
    return [1 - hello["buddy"]] if hello.get("buddy") is not None else [0]


def build(path) -> Path:
    path = Path(path)
    out = CACHE / (path.name.split(".")[0] + ".npz")
    if out.exists() and out.stat().st_mtime > path.stat().st_mtime:
        with np.load(out, allow_pickle=False) as z:
            if "s0_pos" in z.files or "s1_pos" in z.files:
                return out
    hello, msgs = session.load(path)
    seats = seats_of(hello)
    smap = None
    xs = {s: [] for s in seats}
    pos = {s: [] for s in seats}  # player centre in pixels: labels only (subgoals), never a model input
    keys, chunks, frames = [], {s: [] for s in seats}, []
    for w, acts in session.replay(hello, msgs):
        if smap is None:
            smap = StaticMap(w.level)
        snap = w.snapshot()
        for s in seats:
            xs[s].append(flat_features(snap, smap, s).astype(np.float16))
            chunks[s].append(w.chunk_at(w.players[s]))
            pl = w.players[s]
            pos[s].append((pl.x + C.PLAYER_W / 2, pl.y + C.PLAYER_H / 2))
        keys.append(acts)
        frames.append(w.frame)
    keys = np.asarray(keys, np.int8)
    arrays = {"frame": np.asarray(frames, np.int32)}
    users = []
    for s in seats:
        arrays[f"s{s}_x"] = np.stack(xs[s])
        arrays[f"s{s}_chunk"] = np.asarray(chunks[s], np.int16)
        arrays[f"s{s}_pos"] = np.asarray(pos[s], np.float32)
        for k, v in labels(keys[:, s]).items():
            arrays[f"s{s}_{k}"] = v
        meta = (hello.get("users") or [{}, {}])[s] if hello.get("users") else {}
        users.append(meta.get("user", f"human:{path.name.split('.')[0]}"))
    arrays["seats"] = np.asarray(seats, np.int8)
    arrays["users"] = np.asarray(users)
    arrays["seed"] = np.asarray(hello["seed"])
    CACHE.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(out.stem + ".tmp.npz")
    np.savez_compressed(tmp, **arrays)
    tmp.replace(out)
    return out


def load_seats(paths) -> list[dict]:
    """One dict per (session, seat): x, the label arrays, chunk, frame, user, seed, name."""
    out = []
    for p in paths:
        z = np.load(p, allow_pickle=False)
        for s, u in zip(z["seats"].tolist(), z["users"].tolist()):
            d = {k: z[f"s{s}_{k}"] for k in ("x", "chunk", *HEADS, "watch")}
            if f"s{s}_pos" in z.files:
                d["pos"] = z[f"s{s}_pos"]
            d.update(frame=z["frame"], user=str(u), seed=int(z["seed"]), name=Path(p).stem, seat=s)
            out.append(d)
    return out


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--glob", default="sessions/**/*.jsonl.gz")
    ap.add_argument("--jobs", type=int, default=6)
    a = ap.parse_args(argv)
    paths = sorted(session.ROOT.glob(a.glob))
    with get_context("spawn").Pool(a.jobs) as pool:
        for i, out in enumerate(pool.imap_unordered(build, paths)):
            print(f"{i + 1}/{len(paths)} {out.name}", flush=True)


if __name__ == "__main__":
    main()
