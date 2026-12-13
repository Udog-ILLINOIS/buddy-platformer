"""Your mimic: the trained style policy with *your* z, from your recorded games.

  python -m buddy_platformer.mimic.personal                       # after playing a few games
  python -m buddy_platformer.play --buddy mimic                   # the buddy now plays like you

Every game you play is recorded (data/mimic/sessions/human/, never committed). This reads them all,
encodes your z (the style encoder, then z alone fitted to your frames: the network is not changed,
so nothing it learned from everyone else is forgotten), and writes data/mimic/models/mimic.pt with
your z built in. Run it again after more games and your z moves with you: that's the continual part.
Frames where you held interact ("watch me") count --watch times as much.

With no recordings yet, the mimic is the population's (z = 0): an average player.
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import torch

from . import dataset, session
from .closed import _load
from .style import fit_z, personalize
from .train import Data

MODELS = dataset.CACHE.parent / "models"


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default=str(MODELS / "best.pt"), help="the trained style policy")
    ap.add_argument("--out", default=str(MODELS / "mimic.pt"))
    ap.add_argument("--watch", type=float, default=3.0)
    ap.add_argument("--fit-steps", type=int, default=200)
    a = ap.parse_args(argv)
    net = _load(a.model)
    paths = sorted((session.ROOT / "sessions" / "human").glob("*.jsonl.gz"))
    z = None
    if paths:
        seats = dataset.load_seats([dataset.build(p) for p in paths])
        d = Data(seats)
        idx = np.arange(len(d))
        z = personalize(net, d, idx, watch_w=a.watch)
        z = fit_z(net, d, idx, z, steps=a.fit_steps, watch_w=a.watch)
        print(f"your z from {len(paths)} games, {len(d) / 3600:.1f} minutes of play "
              f"({int(d.y['watch'].sum()) / 60:.0f} s of 'watch me')")
    else:
        print("no recorded games yet: the mimic plays like an average player (z = 0)")
    ck = torch.load(a.model, map_location="cpu")
    if z is not None:
        ck["z"] = z.cpu()
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    torch.save(ck, a.out)
    print(f"-> {a.out}")


if __name__ == "__main__":
    main()
