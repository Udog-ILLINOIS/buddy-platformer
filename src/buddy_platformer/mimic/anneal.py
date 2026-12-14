"""Curated demonstrations, phased out: so the mimic learns how to do things first, then whose way.

Curated = the stretches of play that led somewhere: the 20 s before each time a player reached a section
they hadn't reached before (in the recorded play of the synthetic people, i.e. the coded agent moving
with that person's habits). Each person's training targets start mostly curated (their own curated
stretches) and the share falls to 0 by the end, so the final model is fitted to all of their play.
The style vector z always comes from the person's whole play.

Note on bias: choosing stretches that led to progress is a mild "this was good" signal. It is annealed
away (share 0 at the end), and the comparison below shows what it does to climb and to match.

    python -m buddy_platformer.mimic.anneal --tag anneal_v1 --share 0.8 --share-end 0.0
"""
from __future__ import annotations

import argparse

import numpy as np
import torch

from .train import Data

LEAD = 1200  # frames before a new section is reached


def curated(data: Data, lead=LEAD) -> dict:
    """person -> Data of their progress stretches."""
    out: dict = {}
    for s in data.seats:
        ch = s["chunk"].astype(int)
        best = np.maximum.accumulate(ch)
        new = np.where(best[1:] > best[:-1])[0] + 1
        if not len(new):
            continue
        keep = np.zeros(len(ch), bool)
        for f in new:
            keep[max(0, f - lead):f + 1] = True
        # contiguous runs of kept frames become their own (shorter) seats
        edges = np.flatnonzero(np.diff(np.r_[0, keep.astype(int), 0]))
        for a, b in zip(edges[::2], edges[1::2]):
            if b - a < 160:
                continue
            seg = {k: (v[a:b] if isinstance(v, np.ndarray) and len(v) == len(ch) else v) for k, v in s.items()}
            out.setdefault(s["user"], []).append(seg)
    return {u: Data(segs) for u, segs in out.items()}


def main(argv=None):
    from . import valloop
    from .dagger import save_model
    from .experiments import DEVICE, log, population_splits
    from .style import StylePolicy, fit_style

    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="anneal_v1")
    ap.add_argument("--share", type=float, default=0.8)
    ap.add_argument("--share-end", type=float, default=0.0)
    ap.add_argument("--steps", type=int, default=6000)
    ap.add_argument("--threads", type=int, default=2)
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--seed", type=int, default=0)
    a = ap.parse_args(argv)
    torch.set_num_threads(a.threads)
    dev = DEVICE.get("gru", "cpu")
    train, val, _ = population_splits()
    cur = curated(train)
    n = sum(len(d) for d in cur.values())
    log(f"[{a.tag}] curated: {n / 3600:.1f} min of progress stretches for {len(cur)} people "
        f"({100 * n / len(train):.0f}% of the play); share {a.share} -> {a.share_end}")
    net = StylePolicy("gru", train.d_in)
    fit_style(net, train, val, steps=a.steps, seed=a.seed, device=dev, log=log, extra=cur, share=a.share,
              share_end=a.share_end)
    path = valloop.MODELS / f"{a.tag}.pt"
    save_model(net.to("cpu"), path, train.d_in)
    valloop.score(str(path), a.tag, workers=a.workers,
                  note=f"style BC, curated progress stretches annealed {a.share}->{a.share_end}")


if __name__ == "__main__":
    main()
