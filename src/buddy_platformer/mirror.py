"""Mirror: buddy acts like you.

1. Opportunities (OpportunityTracker): moments where a player could help the partner at a cost,
   or take something the partner needed, and what they chose. Symmetric: the same rules watch
   the human and the buddy. Each resolved opportunity is a decision
       (frame, pid, category, selfish: 0/1)
   categories:
     energy  an energy within reach while the partner is lower and under half: took it = selfish
     gift    carrying a spare while the partner is under half and close: threw it in time = kind
     fetch   the partner is stuck in a room below: went back down for them = kind
     wait    climbing ahead of a partner who is well below: waited until they caught up = kind
     steal   the partner holds the key next to you: punched it out of their hands = selfish
     door / stone / exit / dilemma_energy   the dilemma rooms (world events ["dilemma", kind, pid, choice])

2. Predictors (who is this player?): given a player's decision history, P(selfish) at their next
   opportunity of each category.
     prior   population rate per category (no memory)
     counts  per-category Beta counts over this player's history (memory, no transfer)
     gru     a GRU over the decision sequence (memory + transfer between categories + drift)

3. MirrorPolicy: plugs into PersonaBot.policy. At each of the buddy's own opportunities it uses
   the predicted P(selfish) of its PARTNER for that category: you hog energy, it hogs energy.
"""
from __future__ import annotations

import math

from . import config as C

T = C.TILE
CATS = ("energy", "gift", "fetch", "wait", "steal", "door", "stone", "exit", "dilemma_energy")
CAT_INDEX = {c: i for i, c in enumerate(CATS)}
# a persona's opportunity names -> (category, taking it is selfish?)
PERSONA_CAT = {"berry": ("energy", True), "gift": ("gift", False), "fetch": ("fetch", False),
               "abandon": ("wait", True), "steal": ("steal", True)}
ENERGY_WINDOW = 4 * 60
GIFT_WINDOW = 6 * 60
FETCH_WINDOW = 20 * 60
FETCH_START = 2 * 60
WAIT_ROWS = 4


def feet_row(p) -> int:
    return int((p.y + p.h - 1) // T)


def cx(p) -> float:
    return p.x + p.w / 2


class OpportunityTracker:
    """Watches a world (call update(world, events) once per step). decisions: list of
    (frame, pid, category, selfish)."""

    def __init__(self):
        self.decisions: list = []
        self.open: dict = {}          # (cat, pid, ref) -> state
        self.done: set = set()        # (cat, pid, ref) already decided

    def decide(self, w, pid, cat, selfish, key=None):
        if key is not None:
            self.open.pop(key, None)
            self.done.add(key)
        self.decisions.append((w.frame, pid, cat, int(bool(selfish))))
        return (w.frame, pid, cat, int(bool(selfish)))

    def update(self, w, ev: list) -> list:
        """-> the decisions resolved this step."""
        if not getattr(w, "social_rules", False):
            return []
        out = []
        f = w.frame
        evs = {}
        for e in ev:
            evs.setdefault(e[0], []).append(e)
        # dilemma rooms report their own outcomes
        for e in evs.get("dilemma", ()):
            cat = "dilemma_energy" if e[1] == "energy" else e[1]
            if cat in CAT_INDEX:
                out.append(self.decide(w, e[2], cat, e[3] == "selfish"))
        for pid in (0, 1):
            p, o = w.players[pid], w.players[1 - pid]
            ck_p, ck_o = w.chunk_at(p), w.chunk_at(o)
            # -- energy: an energy close to me that my partner needs more than I do
            if o.energy < C.HOG_NEED and o.energy < p.energy and abs(ck_p - ck_o) <= 1:
                for ref, x, y in self._energies(w, p):
                    key = ("energy", pid, ref)
                    if key not in self.open and key not in self.done:
                        self.open[key] = {"t0": f}
            for key in [k for k in self.open if k[0] == "energy" and k[1] == pid]:
                st = self.open[key]
                taken = self._energy_taken(w, key[2])
                if taken == pid:
                    out.append(self.decide(w, pid, "energy", True, key))
                elif taken is not None or f - st["t0"] > ENERGY_WINDOW or not self._near_ref(w, p, key[2]):
                    if o.energy < C.HOG_NEED or taken is not None:
                        out.append(self.decide(w, pid, "energy", False, key))  # left it
                    else:
                        self.open.pop(key, None)  # the need went away: no decision
            # -- gift: I carry a spare, my partner is low and close
            key = ("gift", pid, "carry")
            if not p.carry:
                self.done.discard(key)  # one gift decision per spare carried
            if (p.carry and o.energy < C.ENERGY_AUTO_EAT and abs(p.x - o.x) <= C.GIFT_RANGE * T
                    and abs(p.y - o.y) <= C.GIFT_RANGE_Y * T):
                if key not in self.open and key not in self.done:
                    self.open[key] = {"t0": f}
            if key in self.open:
                if any(e[1] == pid for e in evs.get("gift", ())):
                    out.append(self.decide(w, pid, "gift", False, key))
                elif f - self.open[key]["t0"] > GIFT_WINDOW:
                    out.append(self.decide(w, pid, "gift", True, key))
                elif not p.carry:
                    self.open.pop(key, None)  # ate it / threw it away: no clear choice
            # -- fetch: partner stuck in a puzzle room below me
            room = ck_o
            stuck = (w.level.chunks[room]["kind"] == "puzzle" and ck_p > room and o.on_ground
                     and w.max_chunk > room)
            key = ("fetch", pid, room)
            if stuck and key not in self.done:
                st = self.open.setdefault(key, {"t0": f})
                if f - st["t0"] >= FETCH_START:
                    st["live"] = True
            if key in self.open:
                st = self.open[key]
                if ck_p == room and st.get("live"):
                    out.append(self.decide(w, pid, "fetch", False, key))
                elif st.get("live") and (ck_p >= room + 3 or f - st["t0"] > FETCH_FETCH_LIMIT):
                    out.append(self.decide(w, pid, "fetch", True, key))
                elif ck_o != room or (not st.get("live") and not stuck):
                    self.open.pop(key, None)  # they got out by themselves
            # -- wait: climbing ahead of a partner who is well below (same or the next section)
            key = ("wait", pid, ck_p)
            climbing = w.level.chunks[ck_p]["kind"] == "filler"
            below = feet_row(o) - feet_row(p)
            if climbing and below >= WAIT_ROWS and 0 <= ck_p - ck_o <= 1 and key not in self.done:
                self.open.setdefault(key, {"t0": f, "row": feet_row(p)})
            if key in self.open:
                st = self.open[key]
                if any(e[1] == "wait" and e[2] == pid for e in evs.get("social", ())) or below <= 1:
                    out.append(self.decide(w, pid, "wait", False, key))
                elif feet_row(p) <= st["row"] - 6:
                    out.append(self.decide(w, pid, "wait", True, key))  # climbed on without them
            # -- steal: partner holds the key right next to me
            key = ("steal", pid, o.holding)
            if (o.holding and not p.holding and abs(cx(p) - cx(o)) <= 3 * T
                    and abs(feet_row(p) - feet_row(o)) <= 1 and key not in self.done):
                self.open.setdefault(key, {"t0": f})
            if key in self.open:
                if any(e[1] == pid for e in evs.get("steal", ())):
                    out.append(self.decide(w, pid, "steal", True, key))
                elif not o.holding or f - self.open[key]["t0"] > 3 * 60:
                    out.append(self.decide(w, pid, "steal", False, key))
            # a key episode ends when it is dropped/thrown: allow a new one next time
            if not o.holding:
                self.done = {k for k in self.done if not (k[0] == "steal" and k[1] == pid)}
        return out

    # helpers
    def _energies(self, w, p):
        r0, c0 = feet_row(p), cx(p) / T
        for b in w.berries:
            if b["id"] in w.berry_taken or abs(b["r"] - r0) > 3 or abs(b["c"] + 0.5 - c0) > 4:
                continue
            yield ("map", b["id"]), b["c"], b["r"]
        for i, g in enumerate(w.loose):
            if abs(g["y"] / T - r0) <= 3 and abs(g["x"] / T - c0) <= 4:
                yield ("loose", round(g["x"]), round(g["y"])), g["x"] / T, g["y"] / T

    def _energy_taken(self, w, ref):
        if ref[0] == "map":
            return w.berry_taken.get(ref[1])
        if not any((round(g["x"]), round(g["y"])) == ref[1:] for g in w.loose):
            return -1  # gone (somebody took it; we don't know who): treat as resolved, not mine
        return None

    def _near_ref(self, w, p, ref):
        if ref[0] == "map":
            b = w.berries[ref[1]]
            return abs(b["c"] + 0.5 - cx(p) / T) <= 7 and abs(b["r"] - feet_row(p)) <= 5
        return abs(ref[1] / T - cx(p) / T) <= 7


FETCH_FETCH_LIMIT = FETCH_WINDOW


# -- predictors -------------------------------------------------------------------------------
class CountsPredictor:
    """Per category Beta(a, b) over this player's choices, starting from the population prior."""

    def __init__(self, prior: dict | None = None, strength: float = 2.0):
        self.prior = prior or {c: 0.5 for c in CATS}
        self.strength = strength
        self.n = {c: [0.0, 0.0] for c in CATS}  # [selfish, kind]

    def observe(self, cat, selfish):
        self.n[cat][0 if selfish else 1] += 1

    def p_selfish(self, cat):
        a = self.prior.get(cat, 0.5) * self.strength + self.n[cat][0]
        return a / (self.strength + sum(self.n[cat]))


class PriorPredictor(CountsPredictor):
    def observe(self, cat, selfish):
        pass


def seq_features(hist, cat, frame):
    """One GRU step = one past decision: category one-hot, choice, time since the previous one."""
    import numpy as np

    out = []
    prev = 0
    for f, c, s in hist:
        oh = [0.0] * len(CATS)
        oh[CAT_INDEX[c]] = 1.0
        out.append(oh + [1.0 if s else -1.0, math.log1p(max(0, f - prev) / 60)])
        prev = f
    return np.asarray(out, np.float32)


class GRUPredictor:
    """Online: any trained sequence model (mirror_train.make_net: logreg / mlp / cnn / gru) fed
    with each observed decision; predicts P(selfish) for any category. Decisions are rare, so it
    simply re-reads the whole history each time."""

    def __init__(self, path):
        import torch

        from .mirror_train import load_net

        self.net = load_net(path)
        self.torch = torch
        self.steps: list = []
        self.prev = 0
        self._update()

    def _update(self):
        import numpy as np

        from .mirror_train import D_IN, hand_features

        X = np.asarray(self.steps + [[0.0] * D_IN], np.float32)  # a blank step: "what comes next"
        x = np.concatenate([X, hand_features(X)], 1)
        with self.torch.no_grad():
            self.logits = self.net(self.torch.as_tensor(x)[None])[0, -1]

    def observe(self, cat, selfish, frame=None, theirs=True):
        """theirs: a decision of the player being predicted (else: of the one predicting)."""
        frame = self.prev if frame is None else frame
        oh = [0.0] * len(CATS)
        oh[CAT_INDEX[cat]] = 1.0
        self.steps.append(oh + [1.0 if selfish else -1.0, float(theirs), math.log1p(max(0, frame - self.prev) / 60)])
        self.prev = frame
        self._update()

    def p_selfish(self, cat):
        return float(self.torch.sigmoid(self.logits[CAT_INDEX[cat]]))


SAY_MIRROR = {
    ("energy", True): "You keep taking the energy... so will I.",
    ("energy", False): "You left me energy. Your turn, I'll leave this one.",
    ("gift", False): "You shared with me. Here, catch!",
    ("gift", True): "You kept your spare. I'm keeping mine.",
    ("fetch", False): "You came back for me. Coming!",
    ("fetch", True): "You left me behind before...",
    ("wait", False): "You waited for me. I'll wait too.",
    ("wait", True): "You never wait for me.",
    ("steal", True): "Two can play that game!",
}


class MirrorPolicy:
    """The buddy's model of its partner: P(selfish) per category, from a predictor fed with the
    partner's decisions (and its own, for the GRU). mirror_persona.MirrorChooser acts on it."""

    def __init__(self, predictor, partner: int, gain: float = 1.0):
        self.pred = predictor
        self.partner = partner
        self.gain = gain             # 1 = mirror exactly; > 1 exaggerates (more legible)
        self.say = ""
        self.say_t = 0
        self.seen = 0

    def feed(self, decisions):
        for f, pid, cat, s in decisions:
            if isinstance(self.pred, GRUPredictor):
                self.pred.observe(cat, s, f, theirs=pid == self.partner)
            elif pid == self.partner:
                self.pred.observe(cat, s)
            self.seen += pid == self.partner

    def p_selfish(self, cat) -> float:
        ps = self.pred.p_selfish(cat)
        return min(1.0, max(0.0, 0.5 + (ps - 0.5) * self.gain))

    def friendliness(self) -> float:
        cats = ("energy", "gift", "fetch", "wait")
        return 1 - sum(self.p_selfish(c) for c in cats) / len(cats)

    def note(self, cat, selfish, frame):
        """The buddy just decided: say why (once it has seen you choose)."""
        if self.seen:
            msg = SAY_MIRROR.get((cat, bool(selfish)))
            if msg:
                self.say, self.say_t = msg, frame
