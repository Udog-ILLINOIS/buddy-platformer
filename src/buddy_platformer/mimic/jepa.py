"""JEPA pretraining of the mimic's encoder (Joint-Embedding Predictive Architecture: LeCun 2022; I-JEPA,
Assran et al. 2023; V-JEPA 2, Assran et al. 2025), then the usual style policy on top: an A/B against the
same policy trained without it.

Self-supervised and reward-free: from a moment of play and the keys pressed next, predict the
*representation* of the moment k frames later (k = 4, 16, 32), as given by a slowly-moving copy of the
encoder (an exponential moving average: the target never takes gradients). Predicting in representation
space, not raw features, lets the encoder keep what is predictable about the game (where you can get to,
what your keys do) and drop what isn't. A variance term (VICReg, Bardes et al. 2022) keeps the
representation from collapsing to a constant. No labels and nothing about good or bad: only play.

    python -m buddy_platformer.mimic.jepa --tag jepa_v1        # pretrain, fine-tune, score
"""
from __future__ import annotations

import argparse
import copy
import time

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from .models import Policy
from .style import StylePolicy, fit_style, key_onehot

KS = (4, 16, 32)
KMAX = max(KS)


class JEPA(nn.Module):
    def __init__(self, d_in: int, hidden: int = 128):
        super().__init__()
        self.pol = Policy("cnn", d_in, hidden)      # the encoder: the same trunk the style policy uses
        self.target = None
        self.pred = nn.Sequential(nn.Linear(hidden + KMAX * 6 + len(KS), 256), nn.ReLU(),
                                  nn.Linear(256, 256), nn.ReLU(), nn.Linear(256, hidden))

    @property
    def enc(self):
        return self.pol.trunk

    def make_target(self):
        self.target = copy.deepcopy(self.pol.trunk)
        for p in self.target.parameters():
            p.requires_grad_(False)

    @torch.no_grad()
    def ema(self, tau=0.996):
        for pt, po in zip(self.target.parameters(), self.pol.trunk.parameters()):
            pt.mul_(tau).add_(po.detach(), alpha=1 - tau)

    def loss(self, x, keys):
        """x [B, KMAX+1, D], keys [B, KMAX+1, 6] (the player's own keys)."""
        s = self.enc(x[:, 0])
        losses = []
        with torch.no_grad():
            tg = {k: self.target(x[:, k]) for k in KS}
        for i, k in enumerate(KS):
            a = keys[:, :KMAX].clone()
            a[:, k:] = 0                                   # only the keys pressed before the target
            onek = F.one_hot(torch.full((len(x),), i, device=x.device), len(KS)).float()
            p = self.pred(torch.cat([s, a.flatten(1), onek], -1))
            losses.append((1 - F.cosine_similarity(p, tg[k], dim=-1)).mean())
        std = torch.sqrt(s.var(0) + 1e-4)
        var = F.relu(1 - std).mean()                       # VICReg: every dimension keeps some spread
        return sum(losses) / len(losses), var


def pretrain(train, steps=6000, lr=3e-4, batch=256, device="cpu", seed=0, log=print, var_w=1.0):
    rng = np.random.default_rng(seed)
    torch.manual_seed(seed)
    m = JEPA(train.d_in)
    sample = train.x[torch.from_numpy(rng.integers(0, len(train), min(len(train), 200_000)))]
    m.pol.inp.fit(sample[:, :m.pol.inp.ns])
    m.make_target()
    m.to(device)
    opt = torch.optim.AdamW([p for n, p in m.named_parameters() if not n.startswith("target")], lr=lr,
                            weight_decay=1e-4)
    t0 = time.time()
    for step in range(1, steps + 1):
        x, y = train.windows(rng, batch, KMAX + 1)
        x = x.to(device)
        keys = key_onehot({k: v.to(device) for k, v in y.items()})
        lp, lv = m.loss(x, keys)
        loss = lp + var_w * lv
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(m.parameters(), 1.0)
        opt.step()
        m.ema()
        if step % 500 == 0 or step == steps:
            log(f"  jepa step {step:5d}  predict {lp.item():.4f}  variance {lv.item():.4f}  ({time.time() - t0:.0f}s)")
    return m.to("cpu")


def main(argv=None):
    from . import valloop
    from .dagger import save_model
    from .experiments import DEVICE, log, population_splits
    from .style import eval_personal

    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="jepa_v1")
    ap.add_argument("--jepa-steps", type=int, default=6000)
    ap.add_argument("--style-steps", type=int, default=6000)
    ap.add_argument("--threads", type=int, default=2)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--no-score", action="store_true")
    a = ap.parse_args(argv)
    torch.set_num_threads(a.threads)
    dev = DEVICE.get("gru", "cpu")
    train, val, _ = population_splits()
    log(f"[{a.tag}] JEPA pretraining on {len(train) / 3600 / 60:.1f} h of play")
    m = pretrain(train, a.jepa_steps, device=dev, seed=a.seed, log=log)
    torch.save({"state": m.state_dict(), "d_in": train.d_in}, valloop.MODELS / f"{a.tag}_encoder.pt")
    # the style policy, its trunk (and input normalisation) starting from the JEPA encoder
    net = StylePolicy("gru", train.d_in)
    net.pol.load_state_dict(m.pol.state_dict(), strict=False)
    log(f"[{a.tag}] style policy on the pretrained encoder")
    fit_style(net, train, val, steps=a.style_steps, seed=a.seed, device=dev, log=log, fit_inputs=False)
    path = valloop.MODELS / f"{a.tag}_style.pt"
    save_model(net.to("cpu"), path, train.d_in)
    if a.no_score:
        return
    res = eval_personal(net, val, minutes=(0, 2), device="cpu", quick=True)
    log(f"[{a.tag}] offline NLL on validation people: no z {res[0]['nll']:.4f}  z from 2 min {res[2]['nll']:.4f}")
    valloop.score(str(path), f"{a.tag}_style", workers=a.workers, note="style BC on a JEPA-pretrained encoder")


if __name__ == "__main__":
    main()
