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
from .train import Data, evaluate, frame_weights

P_EMPTY = 0.15


def key_onehot(y: dict) -> torch.Tensor:
    return torch.cat([F.one_hot(y["move"].long(), 3).float(), y["jump"][..., None].float(),
                      y["act"][..., None].float(), y["down"][..., None].float()], -1)


class StylePolicy(nn.Module):
    def __init__(self, base: str, d_in: int, z_dim: int = 16, hidden: int = 128, ctx_win: int = 0):
        """base mlp / cnn: a frame policy. base gru: the cnn's per-frame summary and z go through a GRU,
        so the person's style can shape their timing too (reaction lag, rhythm).
        ctx_win > 0: the encoder reads the context as runs of ctx_win consecutive frames (a small GRU
        per run), so z can capture timing (reaction lag, hops while waiting, answering a wave), as
        sequence-based stylometry does; 0: each context frame on its own."""
        super().__init__()
        self.ctx_win = ctx_win
        assert base in ("mlp", "cnn", "gru")
        self.pol = Policy("cnn" if base == "gru" else base, d_in, hidden)  # its trunk sees one frame
        d = self.pol.head.in_features
        self.rnn = nn.GRU(d + z_dim, hidden, batch_first=True) if base == "gru" else None
        self.base = base
        self.kind = f"style-{base}"
        self.enc = nn.Sequential(nn.Linear(d + N_OUT, hidden), nn.ReLU(), nn.Linear(hidden, hidden), nn.ReLU())
        self.enc_rnn = nn.GRU(hidden, hidden, batch_first=True) if ctx_win else None
        self.att = nn.Linear(hidden, 1)
        self.to_z = nn.Linear(hidden, z_dim)
        self.head = nn.Sequential(nn.Linear(d + z_dim, hidden), nn.ReLU(), nn.Linear(hidden, N_OUT))
        self.z_dim = z_dim
        self.z = None  # the z used by forward() when none is given (set by personalize())

    def param_groups(self):
        enc = [p for n, p in self.named_parameters() if n.split(".")[0] in ("enc", "enc_rnn", "att", "to_z")]
        ids = {id(p) for p in enc}
        return [enc, [p for p in self.parameters() if id(p) not in ids]]

    @property
    def inp(self):
        return self.pol.inp

    @property
    def recurrent(self) -> bool:
        return self.rnn is not None

    def encode(self, cx, ckeys, cwatch=None, watch_w: float = 1.0, mask=None):
        """cx [B, N, D], ckeys [B, N, 6], cwatch [B, N] -> z [B, z_dim]. mask [B, N]: frames that count.
        With ctx_win, N is a whole number of runs of ctx_win consecutive frames."""
        h = self.pol.trunk(cx)  # each context frame on its own
        e = self.enc(torch.cat([h, ckeys], -1))
        if self.ctx_win:
            B, N = e.shape[:2]
            W = self.ctx_win
            out, _ = self.enc_rnn(e.reshape(B * (N // W), W, -1))
            e = out[:, -1].reshape(B, N // W, -1)  # one vector per run
            if cwatch is not None:
                cwatch = cwatch.float().reshape(B, N // W, W).mean(-1)
            if mask is not None:
                mask = mask.reshape(B, N // W, W).any(-1)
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
        feat = self.pol.trunk(x)
        if z is None:
            z = torch.zeros(*x.shape[:-2], self.z_dim, device=x.device)
        z = z.to(feat.device)
        zz = z[:, None].expand(*feat.shape[:-1], self.z_dim) if z.dim() == 2 else z.expand(*feat.shape[:-1], -1)
        if self.rnn is not None:
            feat, h = self.rnn(torch.cat([feat, zz], -1), h)
        return self.head(torch.cat([feat, zz], -1)), h


class People:
    """Frame indices of each person, by session, in a Data."""

    def __init__(self, data: Data):
        self.data = data
        self.by: dict = {}
        for i, (u, st, n) in enumerate(zip(data.users, data.starts, data.lens)):
            self.by.setdefault(u, []).append(np.arange(st, st + n))
        self.users = sorted(u for u, s in self.by.items() if len(s) >= 2)

    def sample(self, rng, user, n_ctx, n_tgt, win: int = 0, ctx_win: int = 0):
        """Context frames from one session, targets from the person's other sessions: n_tgt frames,
        or (win > 0) n_tgt windows of win consecutive frames (for a recurrent policy). With ctx_win the
        context is n_ctx // ctx_win runs of ctx_win consecutive frames."""
        sess = self.by[user]
        i = rng.integers(len(sess))
        if ctx_win:
            s0 = sess[i]
            st = rng.integers(0, len(s0) - ctx_win + 1, n_ctx // ctx_win)
            ctx = (s0[st][:, None] + np.arange(ctx_win)[None]).reshape(-1)
        else:
            ctx = rng.choice(sess[i], n_ctx)
        others = [s for j, s in enumerate(sess) if j != i]
        if win:
            ok = [s for s in others if len(s) >= win] or [s for s in sess if len(s) >= win]
            tg = []
            for _ in range(n_tgt):
                s = ok[rng.integers(len(ok))]
                st = rng.integers(0, len(s) - win + 1)
                tg.append(s[st:st + win])
            return ctx, np.stack(tg)
        return ctx, rng.choice(np.concatenate(others), n_tgt)


def fit_style(net: StylePolicy, train: Data, val: Data | None, steps=6000, lr=1e-3, people=16, n_ctx=512,
              n_tgt=64, watch_w=1.0, seed=0, device="cpu", log=print, eval_every=500, extra=None, share=0.5,
              fit_inputs=True, key_w=1.0, win=96, burn=32, n_win=2, contrast=0.0, tau=0.1, share_end=None):
    """share_end: anneal the share of `extra` targets linearly from `share` (first step) to share_end
    (last step): e.g. curated demonstrations phased out as training goes on."""
    """contrast > 0 adds an identity loss on z (InfoNCE, as in behavioural stylometry): z from one
    stretch of a person's play must match z from another stretch of theirs better than anyone else's."""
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
        us = rng.choice(P.users, people, replace=len(P.users) < people)
        rec = net.recurrent
        L = win + burn
        cs, ts = zip(*(P.sample(rng, u, n_ctx, n_win if rec else n_tgt, L if rec else 0, net.ctx_win) for u in us))
        ci, ti = torch.from_numpy(np.stack(cs)), torch.from_numpy(np.stack(ts))
        cx = train.x[ci].to(device)
        cy = {k: v[ci].to(device) for k, v in train.y.items()}
        tx = train.x[ti]                       # [people, n_tgt, D] or [people, n_win, L, D]
        ty = {k: v[ti] for k, v in train.y.items()}
        if extra:
            sh = share if share_end is None else share + (share_end - share) * (step - 1) / max(1, steps - 1)
            n_ex = int(round((n_win if rec else n_tgt) * sh))
            for b, u in enumerate(us):
                d = extra.get(u)
                if d is None or n_ex == 0:
                    continue
                if rec:
                    ex, ey = d.windows(rng, n_ex, L)
                else:
                    jj = torch.from_numpy(rng.integers(0, len(d), n_ex))
                    ex, ey = d.x[jj], {k: v[jj] for k, v in d.y.items()}
                tx[b, :n_ex] = ex
                for k in ty:
                    ty[k][b, :n_ex] = ey[k]
        tx = tx.to(device)
        ty = {k: v.to(device) for k, v in ty.items()}
        keep = torch.from_numpy(rng.random(people) > P_EMPTY).to(device)
        z_all = net.encode(cx, key_onehot(cy), cy["watch"], watch_w)
        z = z_all * keep[:, None].float()
        l_id = torch.zeros((), device=device)
        if contrast > 0:
            c2 = torch.from_numpy(np.stack([P.sample(rng, u, n_ctx, 1, 0, net.ctx_win)[0] for u in us]))
            y2 = {k: v[c2].to(device) for k, v in train.y.items()}
            z2 = net.encode(train.x[c2].to(device), key_onehot(y2), y2["watch"], watch_w)
            sim = F.normalize(z_all, dim=-1) @ F.normalize(z2, dim=-1).T / tau
            lab = torch.arange(people, device=device)
            l_id = 0.5 * (F.cross_entropy(sim, lab) + F.cross_entropy(sim.T, lab))
        if rec:  # every window is a sequence of its own, with its person's z
            zz = z[:, None].expand(people, n_win, -1).reshape(people * n_win, -1)
            logits, _ = net(tx.reshape(people * n_win, L, -1), z=zz)
            ty = {k: v.reshape(people * n_win, L)[:, burn:] for k, v in ty.items()}
            logits = logits[:, burn:]
        else:
            logits, _ = net(tx, z=z)  # the targets are separate moments (a frame model: no state between them)
        per = frame_loss(logits, ty["move"], ty["jump"], ty["act"], ty["down"]).sum(-1)
        w = frame_weights(ty, watch_w, key_w)
        loss = (per * w).sum() / w.sum() + contrast * l_id
        opt.zero_grad()
        loss.backward()
        for group in net.param_groups():  # clipped apart: the encoder's gradients can't drown the policy's
            torch.nn.utils.clip_grad_norm_(group, 1.0)
        opt.step()
        if val is not None and (step % eval_every == 0 or step == steps):
            v = eval_personal(net, val, minutes=(2,), device=device, quick=True)[2]["nll"]
            if v < best:
                best, best_state = v, copy.deepcopy(net.state_dict())
            log(f"  step {step:5d}  train {loss.item():.4f}  val(2 min of you) {v:.4f}  ({time.time() - t0:.0f}s)")
    if best_state is not None:
        net.load_state_dict(best_state)
    return net


def recency_frames(data: Data, seat_w, n, rng=None):
    """Up to n frame indices drawn from the seats in proportion to seat_w x length (in play order within
    each seat, evenly spaced): how much of each game goes into the style vector."""
    w = np.asarray(seat_w, float) * data.lens
    share = np.floor(n * w / w.sum()).astype(int)
    out = [st + np.linspace(0, ln - 1, min(k, ln)).astype(int)
           for st, ln, k in zip(data.starts, data.lens, share) if k > 0]
    return np.concatenate(out) if out else np.zeros(0, int)


def weighted_windows(data: Data, rng, n, length, seat_w):
    """n windows of `length` consecutive frames, seats chosen in proportion to seat_w x length."""
    ok = np.where(data.lens >= length)[0]
    w = np.asarray(seat_w, float)[ok] * data.lens[ok]
    si = ok[rng.choice(len(ok), n, p=w / w.sum())]
    st = data.starts[si] + rng.integers(0, data.lens[si] - length + 1)
    idx = torch.from_numpy(st[:, None] + np.arange(length)[None])
    return data.x[idx], {k: v[idx] for k, v in data.y.items()}


@torch.no_grad()
def personalize(net: StylePolicy, data: Data, idx, watch_w=1.0, device="cpu", max_frames=8192):
    """z from the given frames of one person (subsampled evenly if there are many)."""
    net.eval()
    idx = np.asarray(idx)
    if len(idx) == 0:
        return torch.zeros(1, net.z_dim, device=device)
    W = net.ctx_win
    if W:  # runs of W consecutive frames (idx is in play order), spread evenly
        n_runs = len(idx) // W
        if n_runs == 0:
            return torch.zeros(1, net.z_dim, device=device)
        pick = np.linspace(0, n_runs - 1, min(n_runs, max_frames // W)).astype(int)
        idx = (idx[pick * W][:, None] + np.arange(W)[None]).reshape(-1)
    elif len(idx) > max_frames:
        idx = idx[np.linspace(0, len(idx) - 1, max_frames).astype(int)]
    ii = torch.from_numpy(idx)
    y = {k: v[ii][None].to(device) for k, v in data.y.items()}
    return net.encode(data.x[ii][None].to(device), key_onehot(y), y["watch"], watch_w)


def fit_z(net: StylePolicy, data: Data, idx, z0=None, steps=150, lr=0.05, watch_w=1.0, device="cpu", seed=0,
          batch=512, seat_w=None):
    """seat_w: a weight per seat of `data` (e.g. recency: newer games count more); None = equal."""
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
            if net.recurrent:  # windows of consecutive frames (the data here is one person's)
                L = min(128, int(data.lens.max()))
                x, y = (weighted_windows(data, rng, max(1, batch // 128), L, seat_w) if seat_w is not None
                        else data.windows(rng, max(1, batch // 128), L))
                x, y = x.to(device), {k: v.to(device) for k, v in y.items()}
                logits, _ = net(x, z=z.expand(len(x), -1))
            else:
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
