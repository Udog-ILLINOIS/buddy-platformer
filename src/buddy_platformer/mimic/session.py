"""One format for every play log: the data port's replay lines, gzipped JSON lines.

  {"hello": {"seed", "rooms", "buddy", "src": "human" | "synth", "users": [meta0, meta1]}}
  {"f": frame, "a": [[l, r, j, i, d], [l, r, j, i, d]]}      the keys applied this frame
  {"f": frame, "reset": chunk}                               a room restart (R)

Replaying the lines on World(load_level(seed, rooms), seed=seed) rebuilds the game exactly.
"""
from __future__ import annotations

import gzip
import json
from pathlib import Path

from ..levels import load_level
from ..ports import list_to_action
from ..world import World

ROOT = Path("data/mimic")


def save(path, hello: dict, msgs: list) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    with gzip.open(tmp, "wt") as f:
        f.write(json.dumps({"hello": hello}) + "\n")
        for m in msgs:
            f.write(json.dumps(m, separators=(",", ":")) + "\n")
    tmp.replace(path)


def load(path) -> tuple[dict, list]:
    with gzip.open(path, "rt") as f:
        lines = [json.loads(ln) for ln in f if ln.strip()]
    hello = lines[0]["hello"]
    msgs = [m for m in lines[1:] if "reset" in m or "a" in m]
    return hello, msgs


def make_world(hello: dict) -> World:
    return World(load_level(seed=hello["seed"], rooms=hello["rooms"]), seed=hello["seed"])


def replay(hello: dict, msgs: list):
    """Yields (world, actions-as-lists) with the world *before* that frame's step, then steps it."""
    w = make_world(hello)
    for m in msgs:
        if "reset" in m:
            w.reset_chunk(m["reset"])
            continue
        if m["f"] != w.frame:
            raise ValueError(f"session out of order at frame {w.frame} (line says {m['f']})")
        yield w, m["a"]
        w.step([list_to_action(v) for v in m["a"]])
