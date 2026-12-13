"""Style encoder: one shared policy, plus a small vector z that says who is playing.

    z = encode(some of a person's frames, with the keys they pressed)
    keys ~ policy(what they see now, z)

The encoder embeds every context frame (the policy trunk's view of the moment + the keys pressed),
scores it with a learned attention logit and pools: z is "how this person acts in the moments they
were in". "Watch me" frames get log(watch_w) added to their attention logit, so a person can point
the encoder at the frames that matter.

Training (meta-learning style): for a batch of people, z comes from frames of one session of theirs
and the loss is on frames of their *other* sessions, so z has to capture the person, not the
moment. With chance P_EMPTY the context is empty (z = 0): the same network is then the population
model, used before it has seen anything of you.

Personalizing a new person = encoding their frames (no gradient steps, nothing forgotten); it can
be combined with fine-tuning.
"""
from __future__ import annotations

import copy
import math
import time

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from .models import N_OUT, Policy, frame_loss
from .train import Data, evaluate

P_EMPTY = 0.15


def key_onehot(y: dict) -> torch.Tensor:
    return torch.cat([F.one_hot(y["move"].long(), 3).float(), y["jump"][..., None].float(),
                      y["act"][..., None].float(), y["down"][..., None].float()], -1)


class StylePolicy(nn.Module):
    def __init__(self, base: str, d_in: int, z_dim: int = 16, hidden: int = 128):
        super().__init__()
        assert base in ("mlp", "cnn"), "the style policy uses a frame model as its trunk"
        self.pol = Policy(base, d_in)
        d = self.pol.head.in_features
        self.kind = f"style-{base}"
        self.enc = nn.Sequential(nn.Linear(d + N_OUT, hidden), nn.ReLU(), nn.Linear(hidden, hidden), nn.ReLU())
        self.att = nn.Linear(hidden, 1)
        self.to_z = nn.Linear(hidden, z_dim)
        self.head = nn.Sequential(nn.Linear(d + z_dim, hidden), nn.ReLU(), nn.Linear(hidden, N_OUT))
        self.z_dim = z_dim
        self.z = None  # the z used by forward() when none is given (set by personalize())

    @property
    def inp(self):
        return self.pol.inp

    @property
    def recurrent(self) -> bool:
        return self.pol.recurrent

    def encode(self, cx, ckeys, cwatch=None, watch_w: float = 1.0, mask=None):
        """cx [B, N, D], ckeys [B, N, 6], cwatch [B, N] -> z [B, z_dim]. mask [B, N]: frames that count."""
        h, _ = self.pol.features(cx)
        e = self.enc(torch.cat([h, ckeys], -1))
        logit = self.att(e).squeeze(-1)
        if cwatch is not None and watch_w != 1.0:
            logit = logit + math.log(watch_w) * cwatch.float()
        if mask is not None:
            logit = logit.masked_fill(~mask, -1e9)
        a = logit.softmax(-1)
        z = self.to_z((a[..., None] * e).sum(-2))
        if mask is not None:
            z = z * mask.any(-1, keepdim=True).float()
        return z

    def forward(self, x, h=None, z=None):
        z = self.z if z is None else z
        feat, h = self.pol.features(x, h)
        if z is None:
            z = torch.zeros(*x.shape[:-2], self.z_dim, device=x.device)
        zz = z[:, None].expand(*feat.shape[:-1], self.z_dim) if z.dim() == 2 else z.expand(*feat.shape[:-1], -1)
        return self.head(torch.cat([feat, zz], -1)), h


class People:
    """Frame indices of each person, by session, in a Data."""

    def __init__(self, data: Data):
        self.data = data
        self.by: dict = {}
        for i, (u, st, n) in enumerate(zip(data.users, data.starts, data.lens)):
            self.by.setdefault(u, []).append(np.arange(st, st + n))
        self.users = sorted(u for u, s in self.by.items() if len(s) >= 2)

    def sample(self, rng, user, n_ctx, n_tgt):
        sess = self.by[user]
        i = rng.integers(len(sess))
        ctx = rng.choice(sess[i], n_ctx)
        others = np.concatenate([s for j, s in enumerate(sess) if j != i])
        return ctx, rng.choice(others, n_tgt)


def fit_style(net: StylePolicy, train: Data, val: Data | None, steps=6000, lr=1e-3, people=16, n_ctx=512,
              n_tgt=64, watch_w=1.0, seed=0, device="cpu", log=print, eval_every=500, extra=None, share=0.5,
              fit_inputs=True):
    """extra = {person: Data} of more target frames for that person (DAgger: states the student
    visited, labelled by the person); `share` of each person's targets come from there. The context
    (what z is computed from) is always the person's own recorded play."""
    rng = np.random.default_rng(seed)
    torch.manual_seed(seed)
    if fit_inputs:
        sample = train.x[torch.from_numpy(rng.integers(0, len(train), min(len(train), 200_000)))]
        net.inp.fit(sample[:, :net.inp.ns])
    net.to(device)
    P = People(train)
    opt = torch.optim.Adam(net.parameters(), lr=lr, weight_decay=1e-5)
    best, best_state, t0 = float("inf"), None, time.time()
    for step in range(1, steps + 1):
        net.train()
        us = rng.choice(P.users, people)
        cs, ts = zip(*(P.sample(rng, u, n_ctx, n_tgt) for u in us))
        ci, ti = torch.from_numpy(np.stack(cs)), torch.from_numpy(np.stack(ts))
        cx = train.x[ci].to(device)
        cy = {k: v[ci].to(device) for k, v in train.y.items()}
        tx = train.x[ti]
        ty = {k: v[ti] for k, v in train.y.items()}
        if extra:
            n_ex = int(round(n_tgt * share))
            for b, u in enumerate(us):
                d = extra.get(u)
                if d is None or n_ex == 0:
                    continue
                jj = torch.from_numpy(rng.integers(0, len(d), n_ex))
                tx[b, :n_ex] = d.x[jj]
                for k in ty:
                    ty[k][b, :n_ex] = d.y[k][jj]
        tx = tx.to(device)
        ty = {k: v.to(device) for k, v in ty.items()}
        keep = torch.from_numpy(rng.random(people) > P_EMPTY).to(device)
        mask = keep[:, None].expand(people, n_ctx)
        z = net.encode(cx, key_onehot(cy), cy["watch"], watch_w, mask)
        logits, _ = net(tx, z=z)  # the targets are separate moments (a frame model: no state between them)
        per = frame_loss(logits, ty["move"], ty["jump"], ty["act"], ty["down"]).sum(-1)
        w = 1.0 + (watch_w - 1.0) * ty["watch"].float()
        loss = (per * w).sum() / w.sum()
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
        opt.step()
        if val is not None and (step % eval_every == 0 or step == steps):
            v = eval_personal(net, val, minutes=(2,), device=device, quick=True)[2]["nll"]
            if v < best:
                best, best_state = v, copy.deepcopy(net.state_dict())
            log(f"  step {step:5d}  train {loss.item():.4f}  val(2 min of you) {v:.4f}  ({time.time() - t0:.0f}s)")
    if best_state is not None:
        net.load_state_dict(best_state)
    return net


@torch.no_grad()
def personalize(net: StylePolicy, data: Data, idx, watch_w=1.0, device="cpu", max_frames=8192):
    """z from the given frames of one person (subsampled evenly if there are many)."""
    net.eval()
    idx = np.asarray(idx)
    if len(idx) == 0:
        return torch.zeros(1, net.z_dim, device=device)
    if len(idx) > max_frames:
        idx = idx[np.linspace(0, len(idx) - 1, max_frames).astype(int)]
    ii = torch.from_numpy(idx)
    y = {k: v[ii][None].to(device) for k, v in data.y.items()}
    return net.encode(data.x[ii][None].to(device), key_onehot(y), y["watch"], watch_w)


def fit_z(net: StylePolicy, data: Data, idx, z0=None, steps=150, lr=0.05, watch_w=1.0, device="cpu", seed=0,
          batch=512):
    """Fit only the style vector to a person's frames, the network frozen (a style vector found by
    gradient descent, as in the individual-behaviour work on chess / Rocket League). Starts from the
    encoder's z (z0), or 0. A small pull towards z0 keeps it from running off on little data."""
    rng = np.random.default_rng(seed)
    idx = np.asarray(idx)
    z0 = (z0 if z0 is not None else torch.zeros(1, net.z_dim, device=device)).detach()
    z = z0.clone().requires_grad_(True)
    opt = torch.optim.Adam([z], lr=lr)
    net.eval()
    for p in net.parameters():
        p.requires_grad_(False)
    try:
        for _ in range(steps):
            ii = torch.from_numpy(rng.choice(idx, min(batch, len(idx))))
            x = data.x[ii][None].to(device)
            y = {k: v[ii][None].to(device) for k, v in data.y.items()}
            logits, _ = net(x, z=z)
            per = frame_loss(logits, y["move"], y["jump"], y["act"], y["down"]).sum(-1)
            w = 1.0 + (watch_w - 1.0) * y["watch"].float()
            loss = (per * w).sum() / w.sum() + 1e-3 * ((z - z0) ** 2).sum()
            opt.zero_grad()
            loss.backward()
            opt.step()
    finally:
        for p in net.parameters():
            p.requires_grad_(True)
    return z.detach()


def split_person(data: Data, user: str, first_minutes: float):
    """A person's sessions in order: the first `first_minutes` of play (to learn from) and their
    later sessions (to test on), as Data views."""
    seats = [s for s in data.seats if s["user"] == user]
    seats.sort(key=lambda s: s["name"])
    budget = int(first_minutes * 3600)
    learn, test = [], []
    for s in seats:
        if budget > 0:
            learn.append({**s, **{k: s[k][:budget] for k in ("x", "chunk", "move", "jump", "act", "down", "watch")}})
            budget -= len(s["x"])
        else:
            test.append(s)
    return learn, test


@torch.no_grad()
def eval_personal(net: StylePolicy, data: Data, minutes=(0, 1, 2, 5, 10), watch_w=1.0, device="cpu",
                  quick=False):
    """For every person in data: z from their first m minutes, scored on their later sessions."""
    out = {}
    users = sorted(set(data.users))
    for m in minutes:
        rows = []
        for u in users:
            learn, test = split_person(data, u, m)
            if not test:
                continue
            ld = Data(learn) if learn else None
            idx = np.arange(len(ld)) if ld is not None else []
            net.z = personalize(net, ld, idx, watch_w, device) if ld is not None else None
            r = evaluate(net, Data(test), device=device, quick=quick, per_seat=not quick)
            rows.append(r)
        net.z = None
        if quick:
            out[m] = {"nll": float(np.mean([r["nll"] for r in rows]))}
        else:
            out[m] = {"seats": [s for r in rows for s in r["seats"]],
                      **{k: float(np.mean([r[k] for r in rows])) for k in rows[0] if isinstance(rows[0][k], float)}}
    return out
