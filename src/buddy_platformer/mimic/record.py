"""Saves your games: a listener on the data port that writes the session format
(data/mimic/sessions/human/<time>.jsonl.gz). The game starts one unless you pass --no-record.

    python -m buddy_platformer.mimic.record          # or run it next to a game yourself
"""
from __future__ import annotations

import argparse
import gzip
import json
import time

from ..ports import DATA_PORT, Client
from . import session

OUT = session.ROOT / "sessions" / "human"
MIN_FRAMES = 600  # games shorter than 10 s are not kept


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-port", type=int, default=DATA_PORT)
    ap.add_argument("--connect-timeout", type=float, default=20)
    a = ap.parse_args(argv)
    t0 = time.time()
    while True:
        try:
            cl = Client(control=False, data_port=a.data_port)
            break
        except OSError:
            if time.time() - t0 > a.connect_timeout:
                raise SystemExit("record: no game on the data port")
            time.sleep(0.2)
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / time.strftime("%Y%m%d-%H%M%S.jsonl.gz")
    tmp = path.with_suffix(".part")
    frames = 0
    with gzip.open(tmp, "wt") as f:
        f.write(json.dumps({"hello": {**cl.hello, "src": "human"}}) + "\n")
        while not cl.closed:
            for m in cl.poll(0.5):
                if "reset" in m:
                    f.write(json.dumps({"f": m["f"], "reset": m["reset"]}) + "\n")
                elif "a" in m:
                    f.write(json.dumps({"f": m["f"], "a": m["a"]}, separators=(",", ":")) + "\n")
                    frames += 1
    if frames >= MIN_FRAMES:
        tmp.replace(path)
        print(f"record: {frames} frames -> {path}")
    else:
        tmp.unlink()


if __name__ == "__main__":
    main()
