"""Sequence (memory) models for the skill buddy: GRU and a small causal transformer.

The memoryless scorer sees one frame. The bot it imitates follows a recipe with hidden
phases ("grabbed -> throw -> wait for the door"), and two moments can look alike but need
different actions. These models read the history of what happened in this room (one step
every STRIDE frames, from the room's start) and carry a "where are we in the plan" state.

Inputs per step: the step context (situation features, NOT the model's own past choices:
feeding those back teaches "keep doing what you did"). Per candidate: its features.
Output: a score per candidate; trained with softmax cross-entropy over each step's candidates.

    uv run python -m buddy_platformer.seqmodel train --arch gru
    uv run python -m buddy_platformer.seqmodel train --arch transformer
"""

from __future__ import annotations

import argparse
import pickle
import time
from pathlib import Path

import numpy as np

from .goals import N_CTX
from .skills import KINDS

ROOT = Path(__file__).resolve().parents[2]
STRIDE = 8          # frames per step (the data has a decision every 4 frames: keep every other)
N_CTX2 = 14         # step-level extras at the end of each skill_features row
MAX_CANDS = 48
MAX_LEN = 400       # steps per room (400 x 8 frames = 53 s)


def split_cols(n_cols):
    ctx_idx = np.r_[0:N_CTX, n_cols - N_CTX2:n_cols]
    cand_idx = np.arange(N_CTX, n_cols - N_CTX2)
    return ctx_idx, cand_idx


# -- data: per (tower, player, room) sequences --------------------------------------------
def build_sequences(d, every=2):
    """-> list of dicts {ctx [L, Dc], cand [L, M, Dk], mask [L, M], label [L], w [L], seed}"""
    from .skills import segment_weights

    X, y, g = d["X"], d["y"], d["group"]
    ctx_idx, cand_idx = split_cols(X.shape[1])
    gw_rows = segment_weights(d)
    starts = np.r_[0, np.nonzero(g[1:] != g[:-1])[0] + 1]
    ends = np.r_[starts[1:], len(g)]
    me = (d["segment"][starts] % 10**7) // 10**6
    seeds, stages = d["seed"][starts], d["stage"][starts]
    seqs = {}
    for k in range(len(starts)):
        seqs.setdefault((int(seeds[k]), int(me[k]), int(stages[k])), []).append(k)
    out = []
    for (seed, m, st), ks in seqs.items():
        ks = ks[::every][:MAX_LEN]
        L = len(ks)
        if L < 2:
            continue
        ctx = np.zeros((L, len(ctx_idx)), np.float32)
        cand = np.zeros((L, MAX_CANDS, len(cand_idx)), np.float32)
        mask = np.zeros((L, MAX_CANDS), bool)
        label = np.zeros(L, np.int64)
        w = np.zeros(L, np.float32)
        for t, k in enumerate(ks):
            rows = slice(starts[k], ends[k])
            Xr, yr = X[rows], y[rows]
            n = min(len(yr), MAX_CANDS)  # the label is always row 0 of its group
            ctx[t] = Xr[0, ctx_idx]
            cand[t, :n] = Xr[:n][:, cand_idx]
            mask[t, :n] = True
            label[t] = int(np.argmax(yr[:n]))
            w[t] = gw_rows[starts[k]]
        out.append({"ctx": ctx, "cand": cand, "mask": mask, "label": label, "w": w, "seed": seed})
    return out


# -- models ----------------------------------------------------------------------------
def make_net(arch, d_ctx, d_cand, h=96):
    import torch
    import torch.nn as nn

    class Net(nn.Module):
        def __init__(self):
            super().__init__()
            self.arch = arch
            self.inp = nn.Sequential(nn.Linear(d_ctx, h), nn.ReLU())
            if arch == "gru":
                self.core = nn.GRU(h, h, batch_first=True)
            elif arch == "transformer":
                self.pos = nn.Embedding(MAX_LEN, h)
                layer = nn.TransformerEncoderLayer(h, 4, 2 * h, dropout=0.1, batch_first=True)
                self.core = nn.TransformerEncoder(layer, 2)
            elif arch == "none":  # same network, no memory: the ablation
                self.core = None
            self.cand = nn.Sequential(nn.Linear(d_cand, h), nn.ReLU())
            self.head = nn.Sequential(nn.Linear(3 * h, h), nn.ReLU(), nn.Linear(h, 1))

        def encode(self, ctx):  # [B, L, d_ctx] -> [B, L, h]
            e = self.inp(ctx)
            if self.arch == "gru":
                z, _ = self.core(e)
            elif self.arch == "transformer":
                L = e.shape[1]
                e = e + self.pos(torch.arange(L, device=e.device))[None]
                causal = torch.triu(torch.full((L, L), float("-inf"), device=e.device), 1)
                z = self.core(e, mask=causal)
            else:
                z = torch.zeros_like(e)
            return torch.cat([z, e], -1)

        def forward(self, ctx, cand, mask):
            z = self.encode(ctx)                       # [B, L, 2h]
            c = self.cand(cand)                        # [B, L, M, h]
            zz = z[:, :, None, :].expand(-1, -1, c.shape[2], -1)
            s = self.head(torch.cat([zz, c], -1)).squeeze(-1)
            return s.masked_fill(~mask, -1e9)

    return Net()


def _batch(seqs, idx, torch, device):
    L = max(len(seqs[i]["label"]) for i in idx)
    B = len(idx)
    s0 = seqs[idx[0]]
    ctx = np.zeros((B, L, s0["ctx"].shape[1]), np.float32)
    cand = np.zeros((B, L, MAX_CANDS, s0["cand"].shape[2]), np.float32)
    mask = np.zeros((B, L, MAX_CANDS), bool)
    mask[:, :, 0] = True  # padding steps: a dummy candidate (weight 0)
    label = np.zeros((B, L), np.int64)
    w = np.zeros((B, L), np.float32)
    for b, i in enumerate(idx):
        s = seqs[i]
        n = len(s["label"])
        ctx[b, :n], cand[b, :n], mask[b, :n], label[b, :n], w[b, :n] = s["ctx"], s["cand"], s["mask"], s["label"], s["w"]
    t = lambda a: torch.as_tensor(a, device=device)
    return t(ctx), t(cand), t(mask), t(label), t(w)


def top1(net, seqs, torch, device, bs=16):
    net.eval()
    hit = tot = 0.0
    with torch.no_grad():
        for i in range(0, len(seqs), bs):
            idx = list(range(i, min(i + bs, len(seqs))))
            ctx, cand, mask, label, w = _batch(seqs, idx, torch, device)
            pred = net(ctx, cand, mask).argmax(-1)
            valid = w > 0
            hit += float(((pred == label) & valid).sum())
            tot += float(valid.sum())
    net.train()
    return hit / max(tot, 1)


def train(arch, epochs=12, seed=0, data_path=None, out=None):
    import torch

    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    d = dict(np.load(data_path or ROOT / "data" / "skill_bot.npz"))
    t0 = time.time()
    seqs = build_sequences(d)
    towers = sorted({s["seed"] for s in seqs if s["seed"] < 10000})  # DAgger rooms (ids >= 10000) only train
    test_t = set(towers[-3:])  # same held-out towers as the memoryless scorer
    tr = [s for s in seqs if s["seed"] not in test_t]
    te = [s for s in seqs if s["seed"] in test_t]
    # normalise inputs with training statistics
    cm = np.concatenate([s["ctx"] for s in tr]).mean(0)
    cs = np.concatenate([s["ctx"] for s in tr]).std(0) + 1e-3
    allc = np.concatenate([s["cand"][s["mask"]] for s in tr])
    km, ks = allc.mean(0), allc.std(0) + 1e-3
    for s in seqs:
        s["ctx"] = (s["ctx"] - cm) / cs
        s["cand"] = np.where(s["mask"][..., None], (s["cand"] - km) / ks, 0).astype(np.float32)
    print(f"{len(tr)} train / {len(te)} test room-sequences ({time.time() - t0:.0f}s prep), device {device}", flush=True)
    net = make_net(arch, tr[0]["ctx"].shape[1], tr[0]["cand"].shape[2]).to(device)
    opt = torch.optim.AdamW(net.parameters(), lr=2e-3, weight_decay=1e-4)
    order = np.argsort([len(s["label"]) for s in tr])  # bucket by length: less padding
    bs = 16
    batches = [order[i:i + bs] for i in range(0, len(order), bs)]
    for ep in range(epochs):
        t1 = time.time()
        rng.shuffle(batches)
        tot = 0.0
        for idx in batches:
            ctx, cand, mask, label, w = _batch(tr, list(idx), torch, device)
            s = net(ctx, cand, mask)
            loss = torch.nn.functional.cross_entropy(s.reshape(-1, s.shape[-1]), label.reshape(-1), reduction="none")
            loss = (loss * w.reshape(-1)).sum() / w.sum()
            opt.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            opt.step()
            tot += float(loss)
        print(f"  epoch {ep + 1}: loss {tot / len(batches):.3f}, held-out top-1 {top1(net, te, torch, device):.3f} "
              f"({time.time() - t1:.0f}s)", flush=True)
    net = net.to("cpu").eval()
    blob = {"type": "seq", "arch": arch, "state": net.state_dict(), "norm": (cm, cs, km, ks),
            "dims": (tr[0]["ctx"].shape[1], tr[0]["cand"].shape[2]),
            "test_top1": top1(net, te, torch, "cpu")}
    if out:
        pickle.dump(blob, open(out, "wb"))
    return blob


def finetune(base, new_path, replay_path, out, freeze="none", epochs=8, lr=3e-4, replay=1.0, seed=0):
    """Fine-tune a trained sequence model on new data (e.g. a player's own sessions).
    freeze: "none" = every weight moves; "encoder" = the observation encoder and memory are frozen and
    only the decoder (candidate encoder + scoring head) is retrained.
    replay: per epoch, this many replayed old sequences per new one, so old skills are not forgotten.
    The base model's input normalisation is kept, so the new model reads inputs exactly like the old one."""
    import torch

    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    device = "mps" if torch.backends.mps.is_available() else "cpu"
    blob = pickle.load(open(base, "rb"))
    cm, cs, km, ks = blob["norm"]

    def prep(path):
        seqs = build_sequences(dict(np.load(path)))
        for q in seqs:
            q["ctx"] = (q["ctx"] - cm) / cs
            q["cand"] = np.where(q["mask"][..., None], (q["cand"] - km) / ks, 0).astype(np.float32)
        return seqs

    new = prep(new_path)
    old = prep(replay_path)
    rng.shuffle(new)
    n_val = max(1, len(new) // 7)
    new_val, new_tr = new[:n_val], new[n_val:]
    towers = sorted({q["seed"] for q in old if q["seed"] < 10000})
    old_val = [q for q in old if q["seed"] in set(towers[-3:])]
    old_tr = [q for q in old if q["seed"] not in set(towers[-3:])]
    net = make_net(blob["arch"], *blob["dims"])
    net.load_state_dict(blob["state"])
    net = net.to(device)
    if freeze == "encoder":
        for mod in (net.inp, net.core):
            if mod is not None:
                for prm in mod.parameters():
                    prm.requires_grad = False
    params = [prm for prm in net.parameters() if prm.requires_grad]
    opt = torch.optim.AdamW(params, lr=lr, weight_decay=1e-4)

    def report(tag):
        print(f"  {tag}: new-data top-1 {top1(net, new_val, torch, device):.3f}, "
              f"old held-out top-1 {top1(net, old_val, torch, device):.3f}", flush=True)

    report("before")
    for ep in range(epochs):
        k = min(len(old_tr), int(replay * len(new_tr)))
        mix = new_tr + [old_tr[i] for i in rng.choice(len(old_tr), k, replace=False)]
        order = rng.permutation(len(mix))
        for i in range(0, len(order), 16):
            idx = list(order[i:i + 16])
            ctx, cand, mask, label, w = _batch(mix, idx, torch, device)
            sc = net(ctx, cand, mask)
            loss = torch.nn.functional.cross_entropy(sc.reshape(-1, sc.shape[-1]), label.reshape(-1), reduction="none")
            loss = (loss * w.reshape(-1)).sum() / w.sum()
            opt.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(params, 1.0)
            opt.step()
        report(f"epoch {ep + 1}")
    net = net.to("cpu").eval()
    out_blob = dict(blob, state=net.state_dict(), test_top1=top1(net, old_val, torch, "cpu"),
                    finetuned_on=str(new_path), freeze=freeze)
    pickle.dump(out_blob, open(out, "wb"))
    return out_blob


# -- runtime ---------------------------------------------------------------------------
class SeqScorer:
    """Keeps this room's history; scores candidates given everything seen so far."""

    def __init__(self, blob):
        import torch

        self.torch = torch
        self.arch = blob["arch"]
        self.net = make_net(blob["arch"], *blob["dims"])
        self.net.load_state_dict(blob["state"])
        self.net.eval()
        self.cm, self.cs, self.km, self.ks = blob["norm"]
        self.reset()

    def reset(self):
        self.hist = []
        self.h = None

    def score(self, F):
        """F: skill_features rows for this step (one per candidate). Appends the step."""
        torch = self.torch
        ctx_idx, cand_idx = split_cols(F.shape[1])
        c = ((F[0, ctx_idx] - self.cm) / self.cs).astype(np.float32)
        k = ((F[:, cand_idx] - self.km) / self.ks).astype(np.float32)
        self.hist.append(c)
        if len(self.hist) > MAX_LEN:
            self.hist = self.hist[-MAX_LEN:]
        with torch.no_grad():
            net = self.net
            if self.arch == "gru":  # incremental: one GRU step
                e = net.inp(torch.as_tensor(c)[None, None])
                z, self.h = net.core(e, self.h)
                zc = torch.cat([z, e], -1)[0, 0]
            else:
                ctx = torch.as_tensor(np.stack(self.hist))[None]
                zc = net.encode(ctx)[0, -1]
            ce = net.cand(torch.as_tensor(k))
            s = net.head(torch.cat([zc[None].expand(len(k), -1), ce], -1)).squeeze(-1)
        return s.numpy()


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("train")
    p.add_argument("--arch", default="gru", choices=["gru", "transformer", "none"])
    p.add_argument("--epochs", type=int, default=12)
    p.add_argument("--seed", type=int, default=0)
    p.add_argument("--name", default=None)
    p.add_argument("--data", default=None, help="training npz (default data/skill_bot.npz)")
    f = sub.add_parser("finetune")
    f.add_argument("--base", default="skill_gru_dag4")
    f.add_argument("--new", default="data/skill_solo.npz")
    f.add_argument("--replay-data", default="data/skill_merged.npz")
    f.add_argument("--freeze", choices=["none", "encoder"], default="none")
    f.add_argument("--epochs", type=int, default=8)
    f.add_argument("--lr", type=float, default=3e-4)
    f.add_argument("--replay", type=float, default=1.0)
    f.add_argument("--name", required=True)
    a = ap.parse_args()
    from .evaluate import MODELS

    if a.cmd == "finetune":
        finetune(MODELS / f"{a.base}.pkl", a.new, a.replay_data, MODELS / f"{a.name}.pkl",
                 a.freeze, a.epochs, a.lr, a.replay)
        print(f"saved {a.name}.pkl")
        return

    out = MODELS / f"{a.name or 'skill_' + a.arch}.pkl"
    b = train(a.arch, a.epochs, seed=a.seed, data_path=a.data, out=out)
    print(f"saved {out.name}: held-out top-1 {b['test_top1']:.3f}")


if __name__ == "__main__":
    main()
