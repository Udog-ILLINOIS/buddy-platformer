"""Session logging: one folder per play session.

  data/sessions/<timestamp>/frames.jsonl.gz   header line, then one line per frame/event
  data/sessions/<timestamp>/png/<frame>.png   backup screenshots (10 per second)

Each frame row = the state BEFORE the step, both characters' actions, who
controlled each one, and the events the step produced. Together with the
header (level map, config, seed) this replays the session exactly.
"""
from __future__ import annotations

import gzip
import json
import time
from dataclasses import asdict
from pathlib import Path

from . import config as C


class SessionLogger:
    def __init__(self, root: Path, level, seed: int, buddy_name: str, name: str | None = None):
        self.dir = Path(root) / (name or time.strftime("%Y%m%d-%H%M%S"))
        self.png_dir = self.dir / "png"
        self.png_dir.mkdir(parents=True, exist_ok=True)
        self.f = gzip.open(self.dir / "frames.jsonl.gz", "wt", encoding="utf-8")
        self.frames = 0
        cfg = {k: getattr(C, k) for k in dir(C) if k.isupper()}
        self._write({
            "type": "header", "version": 2, "created": time.time(), "seed": seed,
            "buddy": buddy_name, "level": asdict(level), "config": cfg,
        })

    def _write(self, row: dict) -> None:
        self.f.write(json.dumps(row, separators=(",", ":")) + "\n")

    def frame(self, state: dict, actions: list, sources: list[str], human: int, events: list) -> None:
        self._write({
            "type": "frame", "f": state["frame"], "t": round(time.time(), 4), "human": human,
            "act": [a.to_list() + ([1] if getattr(a, "down", False) else []) for a in actions], "src": sources, "state": state, "ev": events,
        })
        self.frames += 1

    def event(self, frame: int, name: str, **data) -> None:
        self._write({"type": "event", "f": frame, "t": round(time.time(), 4), "name": name, **data})

    def png_path(self, frame: int) -> Path:
        return self.png_dir / f"{frame:07d}.png"

    def close(self) -> None:
        self.f.close()
