"""The slow half of learning a person: skills that are kept, not faded.

The style vector z follows how someone plays *now* (recency-weighted, see personal.py). This module is the
other half (complementary learning systems: a fast learner on top of a slow one, McClelland et al. 1995):
the network's skills. A skill you haven't shown for a while must not be forgotten, so the memory samples
your play balanced by *kind of moment*, regardless of when it happened:

    jump presses, interact presses, drops, "watch me" holds, changes of direction, standing still,
    moving, in puzzle rooms, in climbing sections

Each kind gets an equal share of every batch, so a rare action seen once, weeks ago, keeps the same weight
as what you did today. The update is small and anchored: half of each batch is general play from the
population (what everyone does), the learning rate is low, and the style vector is held fixed.
"""
from __future__ import annotations

import numpy as np
import torch

from .models import frame_loss
from .train import Data

from ..features import SUPPORTS

PUZZLE = 11 + len(SUPPORTS) + 9 + 1   # index of the puzzle-room flag in features.flat_features
KINDS = ("jump", "interact", "drop", "watch", "turn", "still", "moving", "puzzle", "climb")


def moments(data: Data, puzzle_seats=None) -> dict:
    """kind -> frame indices of that kind of moment in data."""
    y = data.y
    move = y["move"].numpy()
    key = y["key"].numpy().astype(bool)
    out = {
        "jump": np.where(y["jump"].numpy() > 0)[0],
        "interact": np.where(y["act"].numpy() > 0)[0],
        "drop": np.where(y["down"].numpy() > 0)[0],
        "watch": np.where(y["watch"].numpy() > 0)[0],
        "turn": np.where(key)[0],
        "still": np.where(move == 1)[0],
        "moving": np.where(move != 1)[0],
    }
    puzzle = data.x[:, PUZZLE].numpy() > 0.5  # features.flat_features: "in a puzzle room"
    out["puzzle"] = np.where(puzzle)[0]
    out["climb"] = np.where(~puzzle)[0]
    return {k: v for k, v in out.items() if len(v)}


def balanced_windows(data: Data, mom: dict, rng, n, length, burn):
    """n windows, kinds in equal shares, each window placed so its moment falls after the warm-up."""
    kinds = list(mom)
    ends = data.starts + data.lens
    seat_of = np.searchsorted(data.starts, np.arange(len(data)), side="right") - 1
    idx = []
    for i in range(n):
        f = int(rng.choice(mom[kinds[i % len(kinds)]]))
        s = seat_of[f]
        lo, hi = data.starts[s], ends[s] - length
        if hi < lo:
            continue
        st = int(np.clip(f - burn - rng.integers(0, max(1, length - burn)), lo, hi))
        idx.append(np.arange(st, st + length))
    idx = torch.from_numpy(np.stack(idx))
    return data.x[idx], {k: v[idx] for k, v in data.y.items()}


def update_skills(net, mine: Data, population: Data, z, steps=200, lr=1e-4, device="cpu", seed=0,
                  batch=16, length=128, burn=32, log=print):
    """A small, anchored update of the network on your kept skills (balanced memory) + general play."""
    rng = np.random.default_rng(seed)
    mom = moments(mine)
    net.to(device).train()
    opt = torch.optim.Adam([p for n, p in net.named_parameters() if not n.startswith(("enc", "att", "to_z"))], lr=lr)
    z = z.to(device)
    for step in range(1, steps + 1):
        xa, ya = balanced_windows(mine, mom, rng, batch // 2, length, burn)
        xb, yb = population.windows(rng, batch // 2, length)
        x = torch.cat([xa, xb]).to(device)
        y = {k: torch.cat([ya[k], yb[k]]).to(device) for k in ya}
        zz = torch.cat([z.expand(len(xa), -1), torch.zeros(len(xb), z.shape[-1], device=device)])
        logits, _ = net(x, z=zz)
        lg, yy = logits[:, burn:], {k: v[:, burn:] for k, v in y.items()}
        loss = frame_loss(lg, yy["move"], yy["jump"], yy["act"], yy["down"]).sum(-1).mean()
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 0.5)
        opt.step()
        if step % 100 == 0 or step == steps:
            log(f"  skills step {step}: loss {loss.item():.4f}")
    return net.eval()
