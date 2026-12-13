"""Your mimic: the trained style policy, adapted to *you* from your recorded games, in two halves that
learn at different speeds (complementary learning systems; see memory.py):

- **style, fast and recency-weighted**: your style vector z, from the encoder and then fitted, with each
  game weighted 0.5 ** (games played since / half_life). How you play now outweighs how you played
  before, so when your play changes the buddy follows.
- **skills, slow and never faded**: a small anchored update of the network on a memory of your play that
  is balanced by kind of moment (jumps, interacts, drops, turns, standing, puzzles, climbs...), mixed
  half and half with general play. A skill you showed once, long ago, keeps its weight.

    python -m buddy_platformer.mimic.personal                     # after playing a few games
    python -m buddy_platformer.play --buddy mimic                 # the buddy now plays like you

Only your seat of each game is used (the buddy's own play is never learned from).
"""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np
import torch

from . import dataset, session
from .closed import _load
from .memory import update_skills
from .style import fit_z, personalize, recency_frames
from .train import Data

MODELS = dataset.CACHE.parent / "models"
HUMAN = session.ROOT / "sessions" / "human"


def my_seats(paths):
    """Your seat of each recorded game, oldest first (seat = the one the buddy didn't play)."""
    out = []
    for p in sorted(paths):
        hello, _ = session.load(p)
        buddy = hello.get("buddy")
        for s in dataset.load_seats([dataset.build(p)]):
            if buddy is None or s["seat"] != buddy:
                out.append(s)
    return out


def recency(n_games: int, half_life: float) -> np.ndarray:
    age = np.arange(n_games)[::-1]          # 0 = the newest game
    return 0.5 ** (age / max(half_life, 1e-6))


def adapt(net, seats, half_life=3.0, watch=3.0, fit_steps=200, skill_steps=200, population=None, log=print,
          device="cpu"):
    d = Data(seats)
    w = recency(len(seats), half_life)
    z = personalize(net, d, recency_frames(d, w, 8192), watch_w=watch, device=device)
    z = fit_z(net, d, np.arange(len(d)), z, steps=fit_steps, watch_w=watch, seat_w=w, device=device)
    log(f"style: {len(seats)} games, {len(d) / 3600:.1f} min; newest game weight 1.00, oldest {w[0]:.2f}")
    if skill_steps and population is not None:
        update_skills(net, d, population, z, steps=skill_steps, device=device, log=log)
    return z.detach().cpu()


def population_sample(n_files=24, seed=0):
    files = sorted(dataset.CACHE.glob("p0_*.npz"))
    rng = np.random.default_rng(seed)
    pick = [files[i] for i in rng.choice(len(files), min(n_files, len(files)), replace=False)]
    return Data(dataset.load_seats(pick))


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default=str(MODELS / "best.pt"), help="the trained style policy")
    ap.add_argument("--out", default=str(MODELS / "mimic.pt"))
    ap.add_argument("--half-life", type=float, default=3.0, help="games until a game's style weight halves")
    ap.add_argument("--watch", type=float, default=3.0)
    ap.add_argument("--fit-steps", type=int, default=200)
    ap.add_argument("--skill-steps", type=int, default=200, help="0 = keep the network as trained")
    a = ap.parse_args(argv)
    net = _load(a.model)
    paths = sorted(HUMAN.glob("*.jsonl.gz"))
    ck = torch.load(a.model, map_location="cpu")
    if paths:
        seats = my_seats(paths)
        pop = population_sample() if a.skill_steps else None
        z = adapt(net, seats, a.half_life, a.watch, a.fit_steps, a.skill_steps, pop)
        ck["z"] = z
        ck["state"] = {k: v.cpu() for k, v in net.state_dict().items()}
        ck["personal"] = {"games": len(seats), "half_life": a.half_life, "skill_steps": a.skill_steps}
    else:
        print("no recorded games yet: the mimic plays like an average player (z = 0)")
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    torch.save(ck, a.out)
    print(f"-> {a.out}")


if __name__ == "__main__":
    main()
