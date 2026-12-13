"""The slow half of learning a person: skills that are kept, not faded.

The style vector z follows how someone plays *now* (recency-weighted, see personal.py). This module is the
other half (complementary learning systems: a fast learner on top of a slow one, McClelland et al. 1995):
the network's skills. A skill you haven't shown for a while must not be forgotten, so the memory samples
all of your play evenly in time, however old: nothing fades, so a game from weeks ago keeps its share.

It is NOT balanced by kind of action: giving rare actions (interact presses, drops) an equal share of each
batch teaches the network to do them far more often than you do (it did: 44 interacts a minute for a
player who does 3). Only the situation is balanced (puzzle rooms vs climbing), which changes how much of
each situation is practised, not how often any key is pressed in it. update_skills checks that: it
reports the predicted rate of every key against your actual rate, before and after.

The update is small and anchored: half of each batch is general play from the population (what
everyone does), the learning rate is low, and the style vector is held fixed.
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


def situation_windows(data: Data, rng, n, length):
    """n windows, half from puzzle rooms and half from climbing (when you have both), uniform in time
    within each: no action is over-sampled."""
    puzzle = data.x[:, PUZZLE].numpy() > 0.5
    ends = data.starts + data.lens
    seat_of = np.searchsorted(data.starts, np.arange(len(data)), side="right") - 1
    pools = [np.where(puzzle)[0], np.where(~puzzle)[0]]
    pools = [p for p in pools if len(p)]
    idx = []
    while len(idx) < n:
        f = int(rng.choice(pools[len(idx) % len(pools)]))
        s = seat_of[f]
        lo, hi = data.starts[s], ends[s] - length
        if hi < lo:
            continue
        st = int(np.clip(f - rng.integers(0, length), lo, hi))
        idx.append(np.arange(st, st + length))
    idx = torch.from_numpy(np.stack(idx))
    return data.x[idx], {k: v[idx] for k, v in data.y.items()}


@torch.no_grad()
def key_rates(net, data: Data, z, device="cpu", n=48, length=256, seed=1):
    """Predicted vs actual rate of each key on your play (per frame): move, jump, interact, down."""
    from .models import probs

    rng = np.random.default_rng(seed)
    net.eval()
    x, y = data.windows(rng, n, min(length, int(data.lens.min())))
    lg, _ = net(x.to(device), z=z.to(device).expand(len(x), -1))
    pm, pp = probs(lg[:, 32:].reshape(-1, lg.shape[-1]).cpu())
    yy = {k: v[:, 32:].reshape(-1) for k, v in y.items()}
    return {"moving": (float((1 - pm[:, 1]).mean()), float((yy["move"] != 1).float().mean())),
            "jump": (float(pp[:, 0].mean()), float(yy["jump"].float().mean())),
            "interact": (float(pp[:, 1].mean()), float(yy["act"].float().mean())),
            "down": (float(pp[:, 2].mean()), float(yy["down"].float().mean()))}


def balanced_windows(data: Data, mom: dict, rng, n, length, burn):
    """(Kept for reference, not used: action-balanced sampling amplifies rare actions.)"""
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
    import copy

    rng = np.random.default_rng(seed)
    before = key_rates(net, mine, z, device)
    saved = copy.deepcopy(net.state_dict())
    net.to(device).train()
    opt = torch.optim.Adam([p for n, p in net.named_parameters() if not n.startswith(("enc", "att", "to_z"))], lr=lr)
    z = z.to(device)
    for step in range(1, steps + 1):
        xa, ya = situation_windows(mine, rng, batch // 2, length)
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
    after = key_rates(net, mine, z, device)

    def err(r):  # how far the predicted key rates are from yours (relative, summed over keys)
        return sum(abs(p - a) / max(a, 1e-3) for p, a in r.values())

    kept = err(after) <= err(before)
    if not kept:  # do no harm: an update that moves the buddy away from how you play is undone
        net.load_state_dict(saved)
    log(f"  skill update {'kept' if kept else 'reverted'} (key-rate error {err(before):.2f} -> {err(after):.2f})")
    log("  key rate per second, predicted before -> after (yours):  " + "   ".join(
        f"{k} {60 * before[k][0]:.2f} -> {60 * after[k][0]:.2f} ({60 * after[k][1]:.2f})" if k != "moving" else
        f"moving {before[k][0]:.2f} -> {after[k][0]:.2f} ({after[k][1]:.2f})" for k in after))
    return net.eval()
