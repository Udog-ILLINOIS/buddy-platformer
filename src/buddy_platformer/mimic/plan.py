"""Plan + chunk: a two-level mimic, learned from play alone (no reward anywhere).

Behaviour cloning of single key presses fails in closed loop here: the mimic freezes or dithers, because
the person's next key depends on a plan it never sees (where they're heading in the next second). Two
reward-free fixes from the imitation literature, together:

- **Hindsight subgoals** (Learning Latent Plans from Play, Lynch et al. 2019; C-BeT, Cui et al. 2022;
  MimicPlay, Wang et al. 2023): a high level predicts where *this person* will be H frames from now (a
  categorical over tile offsets, so several plans can be likely at once); a low level presses keys
  towards a given goal. Goal labels come free from the person's own future positions, so nothing says
  which goals are good: the high level only learns where people like this one tend to go next.
- **Action chunking** (ACT, Zhao et al. 2023): the low level predicts the next K frames of keys, and the
  player averages the overlapping predictions for the current frame (temporal ensembling), which cuts
  compounding error and the frame-to-frame dithering of independent samples.

Both levels share a recurrent core (CNN over the tile patch + GRU), the best frame model in experiment 1.
"""
from __future__ import annotations

import argparse
import copy
import json
import time
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from .. import config as C
from ..features import StaticMap, flat_features
from ..world import Action, World
from .models import N_OUT, Policy, frame_loss, probs
from .train import Data

T = C.TILE
H = 60          # subgoal horizon (frames): where will I be in a second?
R = 10          # goal offsets are binned to whole tiles in [-R, R] on each axis
NB = 2 * R + 1
K = 8           # action chunk (frames)


class PlanPolicy(nn.Module):
    kind = "plan"

    def __init__(self, d_in: int, hidden: int = 192, goal_dim: int = 32, horizon: int = H, chunk: int = K):
        super().__init__()
        self.H, self.K = horizon, chunk
        self.core = Policy("gru", d_in, hidden)     # trunk + GRU; its own head is unused
        self.core.head = None
        self.goal_head = nn.Sequential(nn.Linear(hidden, hidden), nn.ReLU(), nn.Linear(hidden, NB * NB))
        self.goal_enc = nn.Sequential(nn.Linear(3, goal_dim), nn.ReLU(), nn.Linear(goal_dim, goal_dim))
        self.act_head = nn.Sequential(nn.Linear(hidden + goal_dim, hidden), nn.ReLU(), nn.Linear(hidden, chunk * N_OUT))
        self.hidden = hidden
        self.z = None   # (interface parity with the style models)

    @property
    def inp(self):
        return self.core.inp

    @property
    def recurrent(self) -> bool:
        return True

    def features(self, x, h=None):
        return self.core.features(x, h)

    def goal_logits(self, feat):
        return self.goal_head(feat)                             # [..., NB*NB]

    def act_logits(self, feat, goal):
        """goal [..., 3] = (dx, dy) to the goal in units of R tiles, and the share of H left."""
        g = self.goal_enc(goal)
        out = self.act_head(torch.cat([feat, g], -1))
        return out.reshape(*out.shape[:-1], self.K, N_OUT)      # [..., K, 6]

    def forward(self, x, h=None, goal=None):
        """Frame-model interface (offline NLL): with no goal, the goal is 'stay where you are'."""
        feat, h = self.features(x, h)
        if goal is None:
            goal = torch.zeros(*feat.shape[:-1], 3, device=feat.device)
        return self.act_logits(feat, goal)[..., 0, :], h


def goal_bins(d_tiles):
    """[..., 2] offsets in tiles -> bin index in [0, NB*NB)."""
    b = d_tiles.round().clamp(-R, R).long() + R
    return b[..., 0] * NB + b[..., 1]


def bin_offset(idx):
    """bin index -> (dx, dy) in tiles."""
    return torch.stack([idx // NB - R, idx % NB - R], -1).float()


def windows(data: Data, pos, rng, n, length):
    ok = np.where(data.lens >= length)[0]
    si = rng.choice(ok, n)
    st = data.starts[si] + rng.integers(0, data.lens[si] - length + 1)
    idx = torch.from_numpy(st[:, None] + np.arange(length)[None])
    return data.x[idx], {k: v[idx] for k, v in data.y.items()}, pos[idx]


def plan_loss(net, x, y, pos, burn, rng, device, key_w=1.0):
    """x [B, L, D]. Learn on frames t in [burn, L-H-K): goal head on the true offset at t+H, action
    chunk on keys t..t+K-1 given a goal relabelled from the person's own future (u ~ U[1, H] frames)."""
    B, L = x.shape[:2]
    H, K = net.H, net.K
    feat, _ = net.features(x.to(device))
    pos = pos.to(device)
    lo, hi = burn, L - H - K
    t = torch.arange(lo, hi, device=device)
    f = feat[:, lo:hi]                                                    # [B, n, d]
    # high level: where will I be in H frames?
    d_true = (pos[:, t + H] - pos[:, t]) / T
    l_goal = F.cross_entropy(net.goal_logits(f).reshape(-1, NB * NB), goal_bins(d_true).reshape(-1))
    # low level: keys towards a goal u frames ahead (hindsight relabelling)
    u = torch.from_numpy(rng.integers(1, H + 1, (B, hi - lo))).to(device)
    gi = t[None] + u
    gpos = torch.gather(pos, 1, gi[..., None].expand(-1, -1, 2))
    goal = torch.cat([(gpos - pos[:, t]) / (R * T), (u.float() / H)[..., None]], -1)
    lg = net.act_logits(f, goal)                                          # [B, n, K, 6]
    yy = {k: v.to(device) for k, v in y.items()}
    idx = t[:, None] + torch.arange(K, device=device)[None]               # [n, K]
    tgt = {k: yy[k][:, idx] for k in ("move", "jump", "act", "down", "key")}
    per = frame_loss(lg, tgt["move"], tgt["jump"], tgt["act"], tgt["down"]).sum(-1)   # [B, n, K]
    w = 1.0 + (key_w - 1.0) * tgt["key"].float()
    l_act = (per * w).sum() / w.sum()
    return l_goal, l_act


@torch.no_grad()
def val_loss(net, data, pos, device, n=64, length=256, seed=0):
    rng = np.random.default_rng(seed)
    net.eval()
    x, y, p = windows(data, pos, rng, n, length)
    lg, la = plan_loss(net, x, y, p, 32, rng, device)
    return float(lg), float(la)


def fit_plan(net, train: Data, val: Data | None, steps=8000, lr=1e-3, batch=24, length=192, burn=32, seed=0,
             device="cpu", log=print, eval_every=500, goal_w=0.3, key_w=1.0, max_minutes=0.0):
    """max_minutes > 0: stop early when the time is up (keeping the best checkpoint so far)."""
    rng = np.random.default_rng(seed)
    torch.manual_seed(seed)
    tpos = torch.from_numpy(np.concatenate([s["pos"] for s in train.seats]))
    vpos = torch.from_numpy(np.concatenate([s["pos"] for s in val.seats])) if val is not None else None
    sample = train.x[torch.from_numpy(rng.integers(0, len(train), min(len(train), 200_000)))]
    net.inp.fit(sample[:, :net.inp.ns])
    net.to(device)
    opt = torch.optim.AdamW(net.parameters(), lr=lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=lr, total_steps=steps, pct_start=0.05)
    length = max(length, burn + net.H + net.K + 64)   # room to learn on, after warm-up, before the horizon
    best, best_state, t0 = float("inf"), None, time.time()
    for step in range(1, steps + 1):
        net.train()
        x, y, p = windows(train, tpos, rng, batch, length)
        lg, la = plan_loss(net, x, y, p, burn, rng, device, key_w)
        loss = la + goal_w * lg
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
        opt.step()
        sched.step()
        out_of_time = max_minutes and time.time() - t0 > 60 * max_minutes
        if val is not None and (step % eval_every == 0 or step == steps or out_of_time):
            vg, va = val_loss(net, val, vpos, device)
            v = va + goal_w * vg
            if v < best:
                best, best_state = v, copy.deepcopy(net.state_dict())
            log(f"  step {step:5d}  train goal {lg.item():.3f} keys {la.item():.4f}  "
                f"val goal {vg:.3f} keys {va:.4f}  ({time.time() - t0:.0f}s)")
        if out_of_time:
            log(f"  time budget ({max_minutes:g} min) reached at step {step}")
            break
    if best_state is not None:
        net.load_state_dict(best_state)
    return net


class PlanAgent:
    """Plays a PlanPolicy: samples a goal (where to be in H frames), presses keys towards it with
    temporally ensembled action chunks, re-plans every `replan` frames or when the goal is reached."""

    def __init__(self, net: PlanPolicy, world: World, me: int, seed: int = 0, temperature: float = 1.0,
                 replan: int = 30, ens: float = 0.25, hold: int = 0, device="cpu"):
        """hold > 0: common random numbers. The uniform draws that pick the keys are kept for `hold`
        frames, so consecutive frames with similar probabilities press the same keys and a change happens
        only where the model's probabilities move. Each frame's distribution is unchanged (exactly the
        model's): it only couples neighbouring frames, which removes the dithering of independent draws."""
        self.net, self.w, self.me = net.eval(), world, me
        self.smap = StaticMap(world.level)
        self.h = None
        self.rng = np.random.default_rng(seed)
        self.temp, self.replan, self.ens, self.device = temperature, replan, ens, device
        self.goal = None        # absolute target (px, py) and the frame it was set
        self.hold = hold
        self.u = None
        self.u_frame = -10 ** 9
        self.buf = []           # recent chunks: (frame they start at, logits [K, 6])
        self.last_x = None
        self.last = None

    def _pos(self):
        p = self.w.players[self.me]
        return np.array([p.x + C.PLAYER_W / 2, p.y + C.PLAYER_H / 2], np.float32)

    @torch.no_grad()
    def act(self) -> Action:
        p = self.w.players[self.me]
        f = self.w.frame
        x = flat_features(self.w.snapshot(), self.smap, self.me)
        self.last_x = x
        feat, self.h = self.net.features(torch.from_numpy(x)[None, None].to(self.device), self.h)
        feat = feat[0, 0]
        pos = self._pos()
        H, K = self.net.H, self.net.K
        if (self.goal is None or f - self.goal[1] >= self.replan
                or np.abs(self.goal[0] - pos).max() < T / 2):
            gp = F.softmax(self.net.goal_logits(feat) / self.temp, -1).cpu().numpy().astype(np.float64)
            gi = int(self.rng.choice(len(gp), p=gp / gp.sum()))
            d = bin_offset(torch.tensor(gi)).numpy() * T
            self.goal = (pos + d, f)
        left = max(1, H - (f - self.goal[1]))
        goal = torch.tensor([*((self.goal[0] - pos) / (R * T)), left / H], dtype=torch.float32, device=self.device)
        chunk = self.net.act_logits(feat, goal).cpu()                    # [K, 6]
        self.buf = [(s, c) for s, c in self.buf if f - s < K] + [(f, chunk)]
        # temporal ensembling (ACT): average the probabilities each chunk gives this frame, older chunks
        # weighted exp(-ens * age) less, as in Zhao et al.
        pm_sum, pp_sum, wsum = 0.0, 0.0, 0.0
        for s, c in self.buf:
            wt = float(np.exp(-self.ens * (f - s)))
            pm, pp = probs(c[f - s] / self.temp)
            pm_sum, pp_sum, wsum = pm_sum + wt * pm, pp_sum + wt * pp, wsum + wt
        pm = (pm_sum / wsum).numpy().astype(np.float64)
        pp = (pp_sum / wsum).numpy().astype(np.float64)
        if self.hold and f - self.u_frame < self.hold:
            u = self.u
        else:
            u = self.rng.random(4)
            self.u, self.u_frame = u, f
        pm = pm / pm.sum()
        move = int(np.searchsorted(np.cumsum(pm), u[0] * 0.999999))
        # presses are short events: a held draw would repeat one for `hold` frames, so they stay independent
        jump, act, down = (self.rng.random(3) < pp)
        bits = np.array([jump, act, down], np.float64)
        logp = np.log(pm[move] + 1e-12) + float(np.sum(np.log(np.where(bits > 0, pp, 1 - pp) + 1e-12)))
        self.last = (move, int(jump), int(act), int(down), logp)
        a = Action(left=move == 0, right=move == 2, jump=bool(jump), punch=bool(act), down=bool(down))
        if p.jump_rising:
            a.jump = True
        if p.prev_punch and a.punch:
            a.punch = False
        return a


def save(net, path, d_in, extra=None):
    torch.save({"kind": "plan", "d_in": d_in, "hidden": net.hidden, "H": net.H, "K": net.K,
                "state": net.to("cpu").state_dict(),
                **(extra or {})}, path)


def load(ck) -> PlanPolicy:
    net = PlanPolicy(ck["d_in"], ck.get("hidden", 192), horizon=ck.get("H", H), chunk=ck.get("K", K))
    net.load_state_dict(ck["state"])
    return net.eval()


def main(argv=None):
    from . import valloop
    from .experiments import DEVICE, log, population_splits

    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", default="plan")
    ap.add_argument("--steps", type=int, default=8000)
    ap.add_argument("--hidden", type=int, default=192)
    ap.add_argument("--horizon", type=int, default=H, help="subgoal horizon (frames)")
    ap.add_argument("--chunk", type=int, default=K, help="action chunk length (frames)")
    ap.add_argument("--goal-w", type=float, default=0.3)
    ap.add_argument("--device", default="")
    ap.add_argument("--max-minutes", type=float, default=0.0)
    ap.add_argument("--no-score", action="store_true")
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--key-w", type=float, default=1.0)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--threads", type=int, default=3)
    ap.add_argument("--workers", type=int, default=6)
    a = ap.parse_args(argv)
    torch.set_num_threads(a.threads)
    train, val, _ = population_splits()
    net = PlanPolicy(train.d_in, a.hidden, horizon=a.horizon, chunk=a.chunk)
    dev = a.device or ("cuda" if torch.cuda.is_available() else DEVICE.get("gru", "cpu"))
    log(f"[{a.tag}] training on {len(train) / 3600 / 60:.1f} h of play, {len(set(train.users))} people")
    fit_plan(net, train, val, steps=a.steps, lr=a.lr, seed=a.seed, device=dev, log=log, key_w=a.key_w, goal_w=a.goal_w,
             max_minutes=a.max_minutes)
    path = valloop.MODELS / f"{a.tag}.pt"
    path.parent.mkdir(parents=True, exist_ok=True)
    save(net, path, train.d_in, {"args": vars(a)})
    if not a.no_score:
        valloop.score(str(path), a.tag, workers=a.workers, agent={"hold": 8}, note=json.dumps(vars(a)))


if __name__ == "__main__":
    main()
