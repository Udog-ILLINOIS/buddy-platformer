"""Adversarial imitation (GAIL, Ho & Ermon 2016) with an actor-critic learner (PPO), per person.

  discriminator  D(what it sees, keys, z) -> "this is the person's own play" vs "the mimic's"
                 trained on the person's recorded frames against the frames the mimic produced
  reward         r = log D - log(1 - D): the only reward is looking like the person to D. No task
                 reward and nothing about good or bad: matching the person's (state, keys) is all
  actor          the style policy (starts from behaviour cloning / DAgger), PPO with a clipped ratio
  critic         V(what it sees, z), generalized advantage estimation
  anchor         + a behaviour-cloning term on the recorded play, so the policy can't wander off
                 into states the discriminator happens to like

  python -m buddy_platformer.mimic.gail --init data/mimic/models/dagger_cnn_it4.pt --iters 20
"""
from __future__ import annotations

import argparse
import copy
import json
import time

import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from .closed import _load, run_many, style_dict
from .dagger import MODELS, TRAIN_POP, evaluate_closed, person_z, save_model, styles_of, summary
from .experiments import RESULTS, log, population_splits
from .models import Inputs, frame_loss
from .style import P_EMPTY, People, key_onehot
from .train import Data


class Head(nn.Module):
    """inputs (+ keys) + z -> one number. Used for the discriminator and the critic."""

    def __init__(self, src: Inputs, d_in: int, z_dim: int, with_keys: bool, hidden: int = 256):
        super().__init__()
        self.inp = Inputs(d_in, "embed")
        self.inp.load_state_dict(src.state_dict(), strict=False)
        d = self.inp.ns + self.inp.d_patch + z_dim + (6 if with_keys else 0)
        self.net = nn.Sequential(nn.Linear(d, hidden), nn.ReLU(), nn.Linear(hidden, hidden), nn.ReLU(), nn.Linear(hidden, 1))
        self.with_keys = with_keys

    def forward(self, x, z, keys=None):
        parts = [self.inp.flat(x), z]
        if self.with_keys:
            parts.append(keys)
        return self.net(torch.cat(parts, -1)).squeeze(-1)


def dec_onehot(dec: torch.Tensor) -> torch.Tensor:
    """sampled decisions [N, >=4] (move, jump, act, down) -> [N, 6]"""
    return torch.cat([F.one_hot(dec[:, 0].long(), 3).float(), dec[:, 1:4].float()], -1)


def dec_logp(logits: torch.Tensor, dec: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
    """log-probability of the sampled decisions and the policy's entropy, per frame."""
    lm = logits[:, :3].log_softmax(-1)
    lp = lm.gather(1, dec[:, :1].long()).squeeze(1)
    zb = logits[:, 3:6]
    bits = dec[:, 1:4].float()
    lp = lp - F.binary_cross_entropy_with_logits(zb, bits, reduction="none").sum(-1)
    pb = zb.sigmoid()
    ent = -(lm.exp() * lm).sum(-1) + F.binary_cross_entropy_with_logits(zb, pb, reduction="none").sum(-1)
    return lp, ent


WIN, BURN = 128, 32


def windows_of(lengths, win=WIN, burn=BURN):
    """Index windows over the concatenated episodes: [n, win] frame indices and a mask of the frames
    each window learns on (all of the first window of an episode; after the warm-up for the rest).
    Consecutive windows overlap by `burn`, so every frame is learned on once (a short tail is left out)."""
    W, M, off = [], [], 0
    for T in lengths:
        lo = 0
        while lo + win <= T:
            W.append(off + np.arange(lo, lo + win))
            M.append(np.ones(win, bool) if lo == 0 else np.arange(win) >= burn)
            lo += win - burn
        off += T
    return torch.from_numpy(np.stack(W)), torch.from_numpy(np.stack(M))


def window_logp(net, X, Z, Dc, Wb, dev):
    x = X[Wb].to(dev)                      # [n, win, D]
    z = Z[Wb[:, 0]].to(dev)                # one z per window (one person per episode)
    logits, _ = net(x, z=z)
    lp, ent = dec_logp(logits.reshape(-1, logits.shape[-1]), Dc[Wb].reshape(-1, Dc.shape[-1]).to(dev))
    return lp.reshape(Wb.shape), ent.reshape(Wb.shape)


def bc_anchor(net, train, P, rng, dev, people=8):
    """Behaviour cloning on recorded play, z from another session of the same person."""
    rec = net.recurrent
    cs, ts = zip(*(P.sample(rng, u, 256, 2 if rec else 32, WIN if rec else 0) for u in rng.choice(P.users, people)))
    ci, ti = torch.from_numpy(np.stack(cs)), torch.from_numpy(np.stack(ts))
    cy = {k: v[ci].to(dev) for k, v in train.y.items()}
    keep = torch.from_numpy(rng.random(people) > P_EMPTY).to(dev)
    zc = net.encode(train.x[ci].to(dev), key_onehot(cy), cy["watch"], 1.0, keep[:, None].expand(people, 256))
    ty = {k: v[ti].to(dev) for k, v in train.y.items()}
    if rec:
        n = ti.shape[1]
        tl, _ = net(train.x[ti].reshape(people * n, WIN, -1).to(dev), z=zc[:, None].expand(people, n, -1).reshape(people * n, -1))
        tl = tl[:, BURN:]
        ty = {k: v.reshape(people * n, WIN)[:, BURN:] for k, v in ty.items()}
    else:
        tl, _ = net(train.x[ti].to(dev), z=zc)
    return frame_loss(tl, ty["move"], ty["jump"], ty["act"], ty["down"]).sum(-1).mean()


def gae(r, v, v_last, gamma, lam):
    adv = np.zeros_like(r)
    last = 0.0
    for t in range(len(r) - 1, -1, -1):
        nv = v[t + 1] if t + 1 < len(r) else v_last
        delta = r[t] + gamma * nv - v[t]
        last = delta + gamma * lam * last
        adv[t] = last
    return adv, adv + v


def run(a):
    train, val, test = population_splits()
    dev = a.device
    net = _load(a.init).to(dev)
    zd = net.z_dim
    disc = Head(net.inp, train.d_in, zd, True).to(dev)
    critic = Head(net.inp, train.d_in, zd, False).to(dev)
    opt_pi = torch.optim.Adam(net.parameters(), lr=a.lr)
    opt_v = torch.optim.Adam(critic.parameters(), lr=1e-3)
    opt_d = torch.optim.Adam(disc.parameters(), lr=3e-4)
    styles = {**styles_of(TRAIN_POP, 32), **styles_of(2, 64)}
    users = sorted(set(train.users))
    P = People(train)
    rng = np.random.default_rng(a.seed)
    tag = a.tag
    out = RESULTS / f"mimic_gail_{tag}.jsonl"
    for it in range(1, a.iters + 1):
        t0 = time.time()
        net.eval()
        # style vectors on the CPU: on the Apple GPU, 92 people x 8192 frames ran out of memory
        cpu_net = copy.deepcopy(net).to("cpu")
        zs = {u: person_z(cpu_net, train, u, "cpu") for u in users}
        del cpu_net
        if dev == "mps":
            torch.mps.empty_cache()
        cur = MODELS / f"gail_{tag}_cur.pt"
        save_model(net, cur, train.d_in)
        jobs = []
        for i, u in enumerate(users):
            partner = styles[users[(i + 1 + int(rng.integers(len(users) - 1))) % len(users)]]
            jobs.append({"who": "mimic", "model": str(cur), "z": zs[u][0].cpu().tolist(), "target": style_dict(styles[u]),
                         "partner": style_dict(partner), "seed": int(rng.integers(0, 4)),
                         "start": 0 if rng.random() < 1 / 3 else int(rng.integers(1, 81)), "frames": a.frames,
                         "me": int(rng.integers(0, 2)), "run_seed": int(rng.integers(1 << 30))})
        eps = run_many(jobs, a.workers)
        prog = float(np.mean([e["progress"] for e in eps]))
        # --- the discriminator: the person's recorded frames vs the mimic's
        X = torch.from_numpy(np.concatenate([e["x"] for e in eps]))
        Dc = torch.from_numpy(np.concatenate([e["dec"] for e in eps])).float()
        Z = torch.cat([zs[u].cpu().expand(len(e["x"]), -1) for u, e in zip(users, eps)])
        owner = np.concatenate([[i] * len(e["x"]) for i, e in enumerate(eps)])
        disc.train()
        for _ in range(a.d_steps):
            pi = torch.from_numpy(rng.integers(0, len(X), a.batch))
            ub = rng.choice(users, a.batch)
            ei = torch.from_numpy(np.array([rng.choice(P.by[u][rng.integers(len(P.by[u]))]) for u in ub]))
            ex, ey = train.x[ei].to(dev), {k: v[ei].to(dev) for k, v in train.y.items()}
            ez = torch.cat([zs[u] for u in ub]).to(dev)
            le = disc(ex, ez, key_onehot(ey))
            lpi = disc(X[pi].to(dev), Z[pi].to(dev), dec_onehot(Dc[pi]).to(dev))
            ld = F.binary_cross_entropy_with_logits(le, torch.ones_like(le)) + \
                F.binary_cross_entropy_with_logits(lpi, torch.zeros_like(lpi))
            opt_d.zero_grad()
            ld.backward()
            opt_d.step()
        # --- rewards, values, advantages (per episode)
        disc.eval()
        critic.eval()
        R, ADV, RET = [], [], []
        with torch.no_grad():
            d_acc = []
            for i, e in enumerate(eps):
                sl = owner == i
                x, dc, z = X[sl].to(dev), Dc[sl].to(dev), Z[sl].to(dev)
                logit = disc(x, z, dec_onehot(dc))
                d_acc.append(float((logit < 0).float().mean()))
                r = logit.clamp(-a.rclip, a.rclip).cpu().numpy() * a.rscale
                v = critic(x, z).cpu().numpy()
                adv, ret = gae(r, v, v[-1], a.gamma, a.lam)
                R.append(r)
                ADV.append(adv)
                RET.append(ret)
        r_all, adv = np.concatenate(R), np.concatenate(ADV)
        ret = torch.from_numpy(np.concatenate(RET)).float()
        adv = torch.from_numpy((adv - adv.mean()) / (adv.std() + 1e-8)).float()
        # --- PPO on windows of consecutive frames (a recurrent policy needs its history: each window
        # warms the GRU up on its first BURN frames and learns on the rest). The "old" log-probs are
        # recomputed on the same windows before the update, so the ratio starts at exactly 1.
        W, M = windows_of([len(e["x"]) for e in eps], WIN, BURN)
        with torch.no_grad():
            net.eval()
            old = torch.cat([window_logp(net, X, Z, Dc, W[s:s + 32], dev)[0].cpu() for s in range(0, len(W), 32)])
        net.train()
        critic.train()
        nb = max(1, a.batch // (WIN - BURN))
        stats = []
        for _ in range(a.epochs):
            perm = torch.randperm(len(W))
            for s in range(0, len(W), nb):
                b = perm[s:s + nb]
                lp, ent = window_logp(net, X, Z, Dc, W[b], dev)
                m = M[b].to(dev)
                ratio = (lp - old[b].to(dev)).exp()
                A = adv[W[b]].to(dev)
                surr = torch.min(ratio * A, ratio.clamp(1 - a.clip, 1 + a.clip) * A)
                l_pi = -(surr * m).sum() / m.sum() - a.ent * (ent * m).sum() / m.sum()
                l_bc = bc_anchor(net, train, P, rng, dev)
                loss = l_pi + a.bc * l_bc
                opt_pi.zero_grad()
                loss.backward()
                torch.nn.utils.clip_grad_norm_(net.parameters(), 0.5)
                opt_pi.step()
                fi = W[b][M[b]]
                lv = F.mse_loss(critic(X[fi].to(dev), Z[fi].to(dev)), ret[fi].to(dev))
                opt_v.zero_grad()
                lv.backward()
                opt_v.step()
                clipped = (((ratio - 1).abs() > a.clip).float() * m).sum() / m.sum()
                stats.append((l_pi.item(), l_bc.item(), lv.item(), clipped.item()))
        st = np.mean(stats, 0)
        row = {"iter": it, "progress": prog, "reward": float(r_all.mean()), "d_fooled": 1 - float(np.mean(d_acc)),
               "l_pi": st[0], "l_bc": st[1], "l_v": st[2], "clipfrac": st[3], "secs": round(time.time() - t0)}
        log(f"[gail {it}] progress {prog:.1f}  reward {row['reward']:+.3f}  D fooled {100 * row['d_fooled']:.0f}%  "
            f"bc {st[1]:.3f}  clip {100 * st[3]:.0f}%  ({row['secs']}s)")
        if a.eval_every and it % a.eval_every == 0:
            path = MODELS / f"gail_{tag}_it{it}.pt"
            save_model(net, path, train.d_in)
            # scored on the validation people and towers (valloop), never on the test people: model
            # selection must not peek at the final test
            from . import valloop

            v = valloop.score(str(path), f"gail_{tag}_it{it}", workers=a.workers,
                              note=f"GAIL iter {it} from {a.init.split('/')[-1]}")
            row.update({k: v[k] for k in ("ratio", "match", "coverage", "gap")})
        with open(out, "a") as f:
            f.write(json.dumps(row) + "\n")
    save_model(net, MODELS / f"gail_{tag}_final.pt", train.d_in)


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--init", required=True)
    ap.add_argument("--tag", default="cnn")
    ap.add_argument("--iters", type=int, default=20)
    ap.add_argument("--frames", type=int, default=3600)
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--device", default="mps")
    ap.add_argument("--lr", type=float, default=1e-4)
    ap.add_argument("--batch", type=int, default=1024)
    ap.add_argument("--epochs", type=int, default=2)
    ap.add_argument("--d-steps", type=int, default=200)
    ap.add_argument("--clip", type=float, default=0.2)
    ap.add_argument("--ent", type=float, default=0.0)
    ap.add_argument("--bc", type=float, default=0.5)
    ap.add_argument("--gamma", type=float, default=0.99)
    ap.add_argument("--lam", type=float, default=0.95)
    ap.add_argument("--rclip", type=float, default=5.0)
    ap.add_argument("--rscale", type=float, default=0.1)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--eval-every", type=int, default=5)
    ap.add_argument("--eval-eps", type=int, default=3)
    ap.add_argument("--eval-frames", type=int, default=7200)
    ap.add_argument("--threads", type=int, default=4)
    a = ap.parse_args(argv)
    torch.set_num_threads(a.threads)
    run(a)


if __name__ == "__main__":
    main()
