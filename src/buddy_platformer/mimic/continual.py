"""Continual learning: a model that keeps learning one person as they play.

For each held-out person, their play arrives one minute at a time (BLOCK frames). Prequential
protocol: each new minute is first *predicted* (scored before the model has trained on it), then
learned from. Afterwards: the score on their later sessions, and on everyone else (forgetting).

Methods (all but scratch start from the population model):
  frozen       the population model, never updated
  scratch      a fresh model, trained only on this person's minutes so far
  finetune     gradient steps on this person's minutes so far
  replay       the same, half of every batch drawn from the population data
  ewc          finetune + elastic weight consolidation (stay close to the population weights,
               weighted by how much each mattered to the population: diagonal Fisher)
  head         finetune only the last layer
  style        the style encoder: z re-encoded from this person's minutes so far, no weight changes
  zfit         the encoder's z, then z alone fitted by gradient descent (network frozen)
  style+ft     style z, then finetune
"""
from __future__ import annotations

import copy

import numpy as np
import torch

from .models import frame_loss
from .style import StylePolicy, fit_z, personalize
from .train import Data, evaluate

BLOCK = 3600
METHODS = ("frozen", "scratch", "finetune", "replay", "ewc", "head", "style", "zfit", "style+ft")


def blocks_of(seats: list[dict], minutes: int):
    """The person's first `minutes` minutes of play as BLOCK-frame Data blocks, and the rest of their
    sessions (untouched, for the final test)."""
    seats = sorted(seats, key=lambda s: s["name"])
    blocks, rest, left = [], [], minutes
    for s in seats:
        n = len(s["x"])
        if left <= 0:
            rest.append(s)
            continue
        for b in range(0, n - BLOCK + 1, BLOCK):
            if left <= 0:
                break
            blocks.append({**s, **{k: s[k][b:b + BLOCK] for k in ("x", "chunk", "move", "jump", "act", "down", "watch")}})
            left -= 1
    return blocks, rest


def train_steps(net, sources, k, lr, watch_w, device, rng, params=None, extra=None, batch=256, z=None):
    """k Adam steps; sources = [(Data, share of each batch)]."""
    if k <= 0:
        return
    params = list(net.parameters()) if params is None else params
    opt = torch.optim.Adam(params, lr=lr)
    net.train()
    rec = net.recurrent
    L, burn = 128, 32
    for _ in range(k):
        xs, ys = [], {}
        for d, share in sources:
            if rec:  # windows of consecutive frames, the first `burn` only warm the GRU up
                x, y = d.windows(rng, max(1, int(round(batch * share / (L - burn)))), min(L, int(d.lens.max())))
            else:
                x, y = d.frames(rng, max(1, int(round(batch * share))))
            xs.append(x)
            for kk, v in y.items():
                ys.setdefault(kk, []).append(v)
        if rec:  # windows of different sources may differ in length: cut to the shortest
            m = min(x.shape[1] for x in xs)
            xs = [x[:, :m] for x in xs]
            ys = {kk: [v[:, :m] for v in vs] for kk, vs in ys.items()}
        x = torch.cat(xs).to(device)
        y = {kk: torch.cat(v).to(device) for kk, v in ys.items()}
        if isinstance(net, StylePolicy):
            logits, _ = net(x, z=None if z is None else z.expand(len(x), -1))
        else:
            logits, _ = net(x)
        if rec and x.shape[1] > burn:
            logits, y = logits[:, burn:], {kk: v[:, burn:] for kk, v in y.items()}
        per = frame_loss(logits, y["move"], y["jump"], y["act"], y["down"]).sum(-1)
        w = 1.0 + (watch_w - 1.0) * y["watch"].float()
        loss = (per * w).sum() / w.sum()
        if extra is not None:
            loss = loss + extra(net)
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(params, 1.0)
        opt.step()
    net.eval()


def fisher(net, data: Data, device, rng, batches=40, batch=256):
    """Diagonal empirical Fisher of the population loss."""
    f = {n: torch.zeros_like(p) for n, p in net.named_parameters()}
    net.eval()
    for _ in range(batches):
        x, y = data.windows(rng, max(1, batch // 128), 128) if net.recurrent else data.frames(rng, batch)
        x, y = x.to(device), {k: v.to(device) for k, v in y.items()}
        logits, _ = net(x)
        loss = frame_loss(logits, y["move"], y["jump"], y["act"], y["down"]).sum(-1).mean()
        net.zero_grad()
        loss.backward()
        for n, p in net.named_parameters():
            if p.grad is not None:
                f[n] += p.grad.detach() ** 2 / batches
    return f


def run_person(method, base, style_base, pop: Data, pop_val: Data, seats, minutes, k, lr, watch_w, device,
               seed, ewc_lambda=None, fresh=None):
    """One person, one method -> dict with the prequential curve and the final scores."""
    rng = np.random.default_rng(seed)
    torch.manual_seed(seed)
    blocks, rest = blocks_of(seats, minutes)
    if method.startswith("style") or method == "zfit":
        net = copy.deepcopy(style_base).to(device)
    elif method == "scratch":
        net = fresh().to(device)
        net.inp.load_state_dict(base.inp.state_dict())  # same input standardization
    else:
        net = copy.deepcopy(base).to(device)
    net.eval()
    params, extra = None, None
    if method == "head":
        params = list(net.head.parameters())
    if method == "ewc":
        F_ = fisher(net, pop, device, rng)
        anchor = {n: p.detach().clone() for n, p in net.named_parameters()}
        lam = ewc_lambda

        def extra(m):
            return lam * sum((F_[n] * (p - anchor[n]) ** 2).sum() for n, p in m.named_parameters())
    curve = []
    seen: list[dict] = []
    for b in blocks:
        bd = Data([b])
        curve.append(evaluate(net, bd, device=device, per_seat=True)["seats"][0])  # predicted before learning it
        seen.append(b)
        sd = Data(seen)
        if method.startswith("style") or method == "zfit":
            net.z = personalize(net, sd, np.arange(len(sd)), watch_w, device)
        if method == "zfit":
            net.z = fit_z(net, sd, np.arange(len(sd)), net.z, watch_w=watch_w, device=device, seed=seed)
        if method in ("finetune", "head", "ewc", "scratch", "style+ft"):
            train_steps(net, [(sd, 1.0)], k, lr if method != "scratch" else 1e-3, watch_w, device, rng, params, extra,
                        z=net.z if method == "style+ft" else None)
        elif method == "replay":
            train_steps(net, [(sd, 0.5), (pop, 0.5)], k, lr, watch_w, device, rng)
    final = evaluate(net, Data(rest), device=device, per_seat=True) if rest else None
    if isinstance(net, StylePolicy):
        net.z = None  # everyone else is scored as the population model would score them
    forget = evaluate(net, pop_val, device=device, quick=True)["nll"]
    return {"curve": curve, "final": final["seats"] if final else [], "forget_nll": forget}
