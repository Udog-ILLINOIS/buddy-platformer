"""Model families for predicting a person's keys, all with one interface:

    net(x[B, T, D], h=None) -> (logits[B, T, 6], h)
    logits: move (3: left / none / right), then jump press, interact press, down (one logit each)

x is dataset.py's per-frame vector: N_SCALAR numbers (own state, partner, nearest objects), then the
tile patch as integer codes. The families differ only in what they do with it:

  prior    no input at all: the base rates (what you'd guess knowing nothing about the moment)
  logreg   linear in the standardized numbers and a one-hot of every patch cell
  mlp      patch codes embedded (4 dims a cell), 2 hidden layers of 256
  cnn      patch codes embedded, 3 convolutions over the patch, joined with the numbers
  gru      the cnn's per-frame summary fed through a GRU: it sees the last seconds, not one frame

Recurrent or not, every model is run over whole sequences at evaluation, so they're compared on
exactly the same frames.
"""
from __future__ import annotations

import torch
from torch import nn
from torch.nn import functional as F

from ..features import N_CODES, PATCH_H, PATCH_W

N_PATCH = PATCH_H * PATCH_W
OWN_MOTION = (0, 1, 2)  # features.flat_features: own vx, vy, knock-back vx
N_OUT = 6
KINDS = ("prior", "logreg", "mlp", "cnn", "gru")


class Inputs(nn.Module):
    """Standardizes the numbers; turns the patch into one-hot or embedded codes."""

    def __init__(self, d_in: int, patch: str = "embed", emb: int = 4):
        super().__init__()
        self.ns = d_in - N_PATCH
        self.register_buffer("mean", torch.zeros(self.ns))
        self.register_buffer("std", torch.ones(self.ns))
        self.patch = patch
        self.emb = nn.Embedding(N_CODES, emb) if patch == "embed" else None
        # past-motion dropout (ChauffeurNet, Bansal et al. 2018): while training, hide the player's own
        # velocity on a share of the frames, so the model reads the scene instead of copying "I'm moving /
        # I'm stopped" from its own motion (the copycat / inertia problem). Off unless set.
        self.motion_dropout = 0.0
        self.d_patch = N_PATCH * (emb if patch == "embed" else N_CODES)

    def fit(self, x_scalar: torch.Tensor) -> None:
        self.mean.copy_(x_scalar.float().mean(0))
        self.std.copy_(x_scalar.float().std(0).clamp_min(1e-3))

    def split(self, x):
        s = (x[..., :self.ns].float() - self.mean) / self.std
        if self.training and self.motion_dropout > 0:
            hide = (torch.rand(*s.shape[:-1], 1, device=s.device) < self.motion_dropout).float()
            keep = torch.ones(self.ns, device=s.device)
            keep[list(OWN_MOTION)] = 0.0
            s = s * (1 - hide * (1 - keep))  # hidden = the population's average motion
        codes = x[..., self.ns:].long().clamp(0, N_CODES - 1)
        return s, codes

    def flat(self, x):
        s, codes = self.split(x)
        p = F.one_hot(codes, N_CODES).float() if self.emb is None else self.emb(codes)
        return torch.cat([s, p.flatten(-2)], -1)

    def grid(self, x):
        """(numbers [..., ns], patch [N, emb, H, W]) with the leading dims flattened into N."""
        s, codes = self.split(x)
        p = self.emb(codes).reshape(-1, PATCH_H, PATCH_W, self.emb.embedding_dim).permute(0, 3, 1, 2)
        return s, p


class PatchCNN(nn.Module):
    def __init__(self, inp: Inputs, out: int = 128):
        super().__init__()
        e = inp.emb.embedding_dim
        self.conv = nn.Sequential(
            nn.Conv2d(e, 16, 3, padding=1), nn.ReLU(),
            nn.Conv2d(16, 32, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
            nn.Conv2d(32, 32, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2))
        n_conv = 32 * (PATCH_H // 4) * (PATCH_W // 4)
        self.mix = nn.Sequential(nn.Linear(n_conv + inp.ns, 256), nn.ReLU(), nn.Linear(256, out), nn.ReLU())
        self.inp = inp

    def forward(self, x):
        lead = x.shape[:-1]
        s, p = self.inp.grid(x)
        c = self.conv(p).flatten(1)
        return self.mix(torch.cat([s.reshape(-1, s.shape[-1]), c], -1)).reshape(*lead, -1)


class Policy(nn.Module):
    def __init__(self, kind: str, d_in: int, hidden: int = 128, dropout: float = 0.1):
        super().__init__()
        self.kind = kind
        self.inp = Inputs(d_in, "onehot" if kind == "logreg" else "embed")
        self.rnn = None
        if kind == "prior":
            self.trunk, d = None, 0
            self.bias = nn.Parameter(torch.zeros(N_OUT))
        elif kind == "logreg":
            self.trunk, d = Flat(self.inp), self.inp.ns + self.inp.d_patch
        elif kind == "mlp":
            d = 256
            self.trunk = nn.Sequential(Flat(self.inp), nn.Linear(self.inp.ns + self.inp.d_patch, 256), nn.ReLU(),
                                       nn.Dropout(dropout), nn.Linear(256, 256), nn.ReLU(), nn.Dropout(dropout))
        elif kind in ("cnn", "gru"):
            d = hidden
            self.trunk = PatchCNN(self.inp, hidden)
            if kind == "gru":
                self.rnn = nn.GRU(hidden, hidden, batch_first=True)
        else:
            raise ValueError(kind)
        self.head = nn.Linear(d, N_OUT) if d else None

    @property
    def recurrent(self) -> bool:
        return self.rnn is not None

    def features(self, x, h=None):
        """The last hidden layer (before the head), [B, T, d]."""
        z = self.trunk(x)
        if self.rnn is not None:
            z, h = self.rnn(z, h)
        return z, h

    def forward(self, x, h=None):
        if self.trunk is None:
            return self.bias.expand(*x.shape[:-1], N_OUT), h
        z, h = self.features(x, h)
        return self.head(z), h


class Flat(nn.Module):
    def __init__(self, inp: Inputs):
        super().__init__()
        self.inp = inp

    def forward(self, x):
        return self.inp.flat(x)


def frame_loss(logits, move, jump, act, down):
    """Negative log-likelihood of the pressed keys, per frame and head: [..., 4] in nats."""
    lm = F.cross_entropy(logits[..., :3].reshape(-1, 3), move.reshape(-1).long(), reduction="none")
    lm = lm.reshape(move.shape)
    bce = lambda z, y: F.binary_cross_entropy_with_logits(z, y.float(), reduction="none")
    return torch.stack([lm, bce(logits[..., 3], jump), bce(logits[..., 4], act), bce(logits[..., 5], down)], -1)


def probs(logits):
    """move probabilities [..., 3] and press probabilities [..., 3]."""
    return logits[..., :3].softmax(-1), logits[..., 3:].sigmoid()
