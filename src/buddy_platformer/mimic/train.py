"""Training and evaluation for the mimic models.

  Data(seats)                    every (session, seat) as one sequence; frames stay in order
  fit(net, train, val, ...)      Adam on the keys' log-likelihood, each frame weighted
                                 1 + (watch_w - 1) * watch; early stopping on the validation loss
  evaluate(net, data)            runs every sequence through whole and scores every frame

Metrics (per frame, averaged over frames):
  nll        negative log-likelihood of the keys pressed, nats (sum of the 4 heads; lower is better)
  move_acc   the most likely move (left / none / right) is the one pressed
  switch_acc the same, only on frames where the person changed move: the hard part, since
             "keep doing what you did" gets every other frame right
  ap_jump, ap_act   average precision of the press probabilities (a press is rare: 1-3 % of frames;
             a model that knows nothing scores the base rate)
"""
from __future__ import annotations

import copy
import time

import numpy as np
import torch
from sklearn.metrics import average_precision_score

from .models import Policy, frame_loss, probs

HEAD_NAMES = ("move", "jump", "act", "down")


class Data:
    def __init__(self, seats: list[dict]):
        self.seats = seats
        self.x = torch.from_numpy(np.concatenate([s["x"] for s in seats]))
        cat = lambda k: torch.from_numpy(np.concatenate([s[k] for s in seats]).astype(np.int64))
        self.y = {k: cat(k) for k in (*HEAD_NAMES, "watch")}
        # keyframes: the person changed move this frame (the moments a copycat model gets wrong)
        key = torch.zeros(len(self.y["move"]), dtype=torch.int64)
        key[1:] = (self.y["move"][1:] != self.y["move"][:-1]).long()
        st = np.concatenate([[0], np.cumsum([len(s["x"]) for s in seats])[:-1]]).astype(np.int64)
        key[torch.from_numpy(st)] = 0
        self.y["key"] = key
        self.lens = np.array([len(s["x"]) for s in seats])
        self.starts = np.concatenate([[0], np.cumsum(self.lens)[:-1]])
        self.users = [s["user"] for s in seats]

    def __len__(self):
        return int(self.lens.sum())

    @property
    def d_in(self) -> int:
        return self.x.shape[1]

    def subset(self, keep) -> "Data":
        return Data([s for s, k in zip(self.seats, keep) if k])

    def frames(self, rng, n):
        idx = torch.from_numpy(rng.integers(0, len(self), n))
        return self.x[idx][:, None], {k: v[idx][:, None] for k, v in self.y.items()}

    def windows(self, rng, n, length):
        ok = np.where(self.lens >= length)[0]
        si = rng.choice(ok, n)
        st = self.starts[si] + rng.integers(0, self.lens[si] - length + 1)
        idx = torch.from_numpy(st[:, None] + np.arange(length)[None])
        return self.x[idx], {k: v[idx] for k, v in self.y.items()}


def frame_weights(y, watch_w=1.0, key_w=1.0):
    """1, times watch_w inside a "watch me" hold, times key_w on a keyframe (keyframe-focused
    imitation, Wen et al. 2021: up-weight the frames where the action changes)."""
    return (1.0 + (watch_w - 1.0) * y["watch"].float()) * (1.0 + (key_w - 1.0) * y["key"].float())


def batch_loss(net, x, y, watch_w=1.0, burn=0, device="cpu", key_w=1.0):
    logits, _ = net(x.to(device))
    y = {k: v.to(device) for k, v in y.items()}
    per = frame_loss(logits, y["move"], y["jump"], y["act"], y["down"]).sum(-1)
    w = frame_weights(y, watch_w, key_w)
    if burn:
        per, w = per[:, burn:], w[:, burn:]
    return (per * w).sum() / w.sum()


def fit(net: Policy, train: Data, val: Data | None, steps=4000, lr=1e-3, batch=512, seq_len=96, burn=32,
        watch_w=1.0, eval_every=500, seed=0, device="cpu", wd=1e-5, log=print, fit_inputs=True,
        extra_loss=None, key_w=1.0):
    """Returns the net at its best validation loss (or the last one without validation)."""
    if net.kind == "prior":
        return fit_prior(net, train, watch_w)
    rng = np.random.default_rng(seed)
    torch.manual_seed(seed)
    if fit_inputs:
        sample = train.x[torch.from_numpy(rng.integers(0, len(train), min(len(train), 200_000)))]
        net.inp.fit(sample[:, :net.inp.ns])
    net.to(device)
    opt = torch.optim.Adam(net.parameters(), lr=lr, weight_decay=wd)
    best, best_state, t0 = float("inf"), None, time.time()
    seqs = max(1, batch // seq_len)
    for step in range(1, steps + 1):
        net.train()
        if net.recurrent:
            x, y = train.windows(rng, seqs, seq_len + burn)
            loss = batch_loss(net, x, y, watch_w, burn, device, key_w)
        else:
            x, y = train.frames(rng, batch)
            loss = batch_loss(net, x, y, watch_w, 0, device, key_w)
        if extra_loss is not None:
            loss = loss + extra_loss(net)
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
        opt.step()
        if val is not None and (step % eval_every == 0 or step == steps):
            v = evaluate(net, val, device=device, quick=True)["nll"]
            if v < best:
                best, best_state = v, copy.deepcopy(net.state_dict())
            log(f"  step {step:5d}  train {loss.item():.4f}  val {v:.4f}  ({time.time() - t0:.0f}s)")
    if best_state is not None:
        net.load_state_dict(best_state)
    return net


@torch.no_grad()
def fit_prior(net: Policy, train: Data, watch_w=1.0):
    """The base rates, in closed form (weighted like the other models' training frames)."""
    w = 1.0 + (watch_w - 1.0) * train.y["watch"].double()
    W = w.sum()
    pm = torch.stack([(w * (train.y["move"] == k)).sum() / W for k in range(3)]).clamp_min(1e-6)
    lm = pm.log() - pm.log().mean()
    rate = lambda k: ((w * train.y[k]).sum() / W).clamp(1e-6, 1 - 1e-6)
    lb = [torch.log(rate(k) / (1 - rate(k))) for k in ("jump", "act", "down")]
    net.bias.copy_(torch.cat([lm, torch.stack(lb)]).float())
    return net


@torch.no_grad()
def predict(net: Policy, x: torch.Tensor, device="cpu", chunk=4096):
    """Runs one whole sequence; returns logits [T, 6] (carrying the GRU state across chunks)."""
    net.eval()
    out, h = [], None
    for i in range(0, len(x), chunk):
        lg, h = net(x[i:i + chunk][None].to(device), h)
        out.append(lg[0].cpu())
    return torch.cat(out)


@torch.no_grad()
def evaluate(net: Policy, data: Data, device="cpu", quick=False, per_seat=False):
    """quick: only the first 6000 frames of each sequence (validation during training)."""
    per_head, moves, mlab, switch, pj, pa, yj, ya, rows = [], [], [], [], [], [], [], [], []
    for s, (st, n) in enumerate(zip(data.starts, data.lens)):
        n = min(n, 6000) if quick else n
        sl = slice(int(st), int(st + n))
        lg = predict(net, data.x[sl], device)
        y = {k: v[sl] for k, v in data.y.items()}
        nll = frame_loss(lg, y["move"], y["jump"], y["act"], y["down"])
        per_head.append(nll)
        pm, pp = probs(lg)
        moves.append(pm.argmax(-1))
        mlab.append(y["move"])
        sw = torch.zeros(n, dtype=torch.bool)
        sw[1:] = y["move"][1:] != y["move"][:-1]
        switch.append(sw)
        ok = moves[-1] == y["move"]
        rows.append({"user": data.users[s], "n": int(n), "nll": float(nll.sum()), "move_ok": int(ok.sum()),
                     "sw_ok": int(ok[sw].sum()), "sw_n": int(sw.sum())})
        pj.append(pp[:, 0])
        pa.append(pp[:, 1])
        yj.append(y["jump"])
        ya.append(y["act"])
    if quick:
        return {"nll": float(torch.cat(per_head).sum(-1).mean())}
    ph = torch.cat(per_head)
    mv, ml, sw = torch.cat(moves), torch.cat(mlab), torch.cat(switch)
    yj, ya = torch.cat(yj).numpy(), torch.cat(ya).numpy()
    out = {"nll": float(ph.sum(-1).mean()), **{f"nll_{h}": float(ph[:, i].mean()) for i, h in enumerate(HEAD_NAMES)},
           "move_acc": float((mv == ml).float().mean()), "switch_acc": float((mv[sw] == ml[sw]).float().mean()),
           "ap_jump": float(average_precision_score(yj, torch.cat(pj).numpy())) if yj.any() else float("nan"),
           "ap_act": float(average_precision_score(ya, torch.cat(pa).numpy())) if ya.any() else float("nan"),
           "frames": int(len(ph))}
    if per_seat:
        out["seats"] = rows
    return out


# statistics over per-seat rows (for the bootstrap, which resamples people)
STATS = {
    "nll": lambda rows: sum(r["nll"] for r in rows) / sum(r["n"] for r in rows),
    "move_acc": lambda rows: sum(r["move_ok"] for r in rows) / sum(r["n"] for r in rows),
    "switch_acc": lambda rows: sum(r["sw_ok"] for r in rows) / max(1, sum(r["sw_n"] for r in rows)),
}


def by_user(rows) -> dict:
    out: dict = {}
    for r in rows:
        out.setdefault(r["user"], []).append(r)
    return out
