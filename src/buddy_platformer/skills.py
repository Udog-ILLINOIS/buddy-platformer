"""The skill buddy: learn WHAT to do; the bot's routines do HOW.

The spot buddy (goals.py) could only choose "stand at tile X", which can't express
grab / throw / catch / push / launch, and it never turned around to throw. Here every few
frames the buddy lists what it could do right now (affordances, built from the objects in
the room, never from the puzzle's solution):

    go(spot)  stay  boost(partner's head)  grab(key)  throw(to partner)  catch
    lever(spot, facing)  push(box -> button)  launch(partner, direction)  fly(spot)

and a learned scorer picks one. Execution reuses the scripted bot's RoleAction / Nav.

Labels: the scripted bot playing both characters; at every sampled frame its current
RoleAction (or route waypoint) is mapped onto the affordance list -> the chosen candidate.
"""

from __future__ import annotations

import pickle
import time
from pathlib import Path

import numpy as np

from . import config as C
from .goals import N_CTX, SpotSpace, _feet_row, punch_extras
from .features import flat_features
from .world import Action

T = C.TILE
import os

ROOMS = os.environ.get("BUDDY_ROOMS", "v1")  # room set for data collection / DAgger (v1, v3)
KINDS = ["go", "plat", "head", "stay", "grab", "throw", "catch", "lever", "push", "launch", "fly"]
# (an explicit "door" kind was tried and dropped: no gain, and DAgger learned doors anyway)
K = {k: i for i, k in enumerate(KINDS)}
GO_KINDS = (K["go"], K["plat"], K["head"])
MAX_GO = 40  # go candidates kept per decision (nearest first)


def cx_of(b) -> float:
    return (b.x + b.w / 2) / T


def my_chunk(w, p) -> int:
    return w.chunk_at(p)


# -- affordances -----------------------------------------------------------------
def affordances(space: SpotSpace, w, state, me):
    """[(kind, col, row, ref, spec)]: col/row = where the action happens (for features);
    spec = what to execute (a RoleAction spec, or None for go/stay)."""
    p, o = w.players[me], w.players[1 - me]
    ck = my_chunk(w, p)
    px, pr = cx_of(p) - 0.5, _feet_row(p.y)
    ox, orow = cx_of(o) - 0.5, _feet_row(o.y)
    cands, dyn = space.candidates(state, me)
    top0, bot0 = w.level.chunks[ck]["top"], w.level.chunks[ck]["bottom"]
    lo = _feet_row(p.y) - 11  # SpotSpace looks 11 rows up: add the rest of the room and its exit
    for r in range(max(0, top0 - 2), max(0, lo)):
        for c in range(1, space.cols - 1):
            if space.free(dyn, r, c) and space.standable(dyn, me, r + 1, c):
                cands.append((0, c, r, None))
    have = {ref for kind, c, r, ref in cands if kind == 1}
    for pl in w.platforms:  # every moving platform of this room, however far away it is now
        if pl.id not in have and pl.chunk == ck:
            cands.append((1, (pl.x + pl.w / 2) / T - 0.5, int(pl.y // T) - 1, pl.id))
    out = []
    gos = []
    for kind, c, r, ref in cands:
        gos.append((abs(c - px) + 2 * abs(r - pr), (kind, c, r, ref, None)))
    gos.sort(key=lambda t: t[0])
    # nearest MAX_GO, plus anything above the section top (the exit) so leaving is always an option
    top = w.level.chunks[ck]["top"]
    bottom = w.level.chunks[ck]["bottom"]
    keep = [g for _, g in gos if top - 2 <= g[2] <= bottom or g[0] == 1] or [g for _, g in gos[:MAX_GO]]
    out += keep
    out.append((K["stay"], px, pr, None, ("hold",)))
    keys = [it for it in w.items if it.active and it.chunk == ck]
    if p.holding:
        out.append((K["throw"], ox, orow, None, ("throw",)))
    else:
        for it in keys:
            if it.held_by is None:
                out.append((K["grab"], cx_of(it) - 0.5, _feet_row(it.y, it.h), None, ("grab",)))
        if keys and (o.holding or any(it.held_by is None and not it.on_ground for it in keys)):
            out.append((K["catch"], px, pr, None, ("catch",)))
    for s in w.switches:
        if s.kind == "lever" and s.wire.startswith(f"{ck}:"):
            for f in (1, -1):
                c = s.tx - f
                if space.free(dyn, s.ty, c) and space.standable(dyn, me, s.ty + 1, c):
                    out.append((K["lever"], c, s.ty, None, ("lever", (c, s.ty), f)))
    boxes = [b for b in w.boxes if b.chunk == ck]
    for s in w.switches:
        if s.kind == "button" and s.wire.startswith(f"{ck}:") and not s.on:
            if boxes:  # (the box may have to go off a ledge to get there)
                out.append((K["push"], s.tx, s.ty, None, ("push", (s.tx, s.ty), 1)))
    if o.on_ground and p.on_ground and orow == pr and abs(ox - px) < 4:
        for d in (1, -1):
            out.append((K["launch"], ox + 3 * d, pr, None, ("launch", d)))
        for d in (1, -1):  # be launched: steer to a landing over there
            far = [g for g in keep if g[0] == 0 and (g[1] - px) * d >= 3 and -8 <= g[2] - pr <= 3]
            for g in far:
                out.append((K["fly"], g[1], g[2], None, ("fly", (g[1], g[2]))))
    return out, dyn


# -- routing: chain single hops to a far destination ---------------------------------------
RISE, REACH_UP, REACH_DOWN = 2, 4, 7  # one jump: up to 2 rows up, 3 empty tiles across (gap counted edge to edge)


def route(space, dyn, me, spots, start, goal):
    """Waypoints [(col,row), ...] ending at goal, through floors one hop apart.
    spots: standable (col,row) in the room. None if no route."""
    from collections import deque

    rows = {}
    for c, r in spots:
        rows.setdefault(r, set()).add(int(c))
    spans = []  # (row, c0, c1)
    for r, cs in rows.items():
        cs = sorted(cs)
        a = cs[0]
        for x, y in zip(cs, cs[1:] + [None]):
            if y != x + 1:
                spans.append((r, a, x))
                a = y
    def span_of(c, r):
        for i, (rr, a, b) in enumerate(spans):
            if rr == r and a - 0.5 <= c <= b + 0.5:
                return i
        best = min(range(len(spans)), key=lambda i: abs(spans[i][0] - r) * 3 + max(0, spans[i][1] - c, c - spans[i][2]))
        return best

    def gap(s1, s2):
        return max(0, s2[1] - s1[2], s1[1] - s2[2])

    def clear(c, r_lo, r_hi):  # nothing solid in column c between rows (jumping up through)
        return all(space.free(dyn, rr, c) for rr in range(r_lo, r_hi + 1))

    def hop(i, j):
        (r1, a1, b1), (r2, a2, b2) = spans[i], spans[j]
        if r2 == r1:
            return False
        if r2 < r1:  # up
            if r1 - r2 > RISE or gap(spans[i], spans[j]) > REACH_UP:
                return False
            # rise through some column near both floors (a hole in a ceiling next to the landing counts)
            cols = range(max(a2 - 2, a1 - REACH_UP), min(b2 + 2, b1 + REACH_UP) + 1)
            return any(clear(c, r2, r1) for c in cols)
        return gap(spans[i], spans[j]) <= REACH_DOWN and r2 - r1 <= 12
    s0, g0 = span_of(*start), span_of(*goal)
    prev = {s0: None}
    q = deque([s0])
    while q:
        i = q.popleft()
        if i == g0:
            break
        for j in range(len(spans)):
            if j not in prev and hop(i, j):
                prev[j] = i
                q.append(j)
    if g0 not in prev:
        return None
    chain = []
    i = g0
    while i is not None:
        chain.append(i)
        i = prev[i]
    chain.reverse()
    pts = []
    x = start[0]
    for i in chain[1:-1]:
        r, a, b = spans[i]
        x = min(max(x, a), b)  # the nearest point of the next floor
        pts.append((x, r))
    pts.append(goal)
    return pts


# -- features -----------------------------------------------------------------------
def still_update(w, n: int) -> int:
    """Frames that nobody has been moving (both on the ground, not walking)."""
    still = all(p.on_ground and abs(p.vx) < 0.1 for p in w.players)
    return n + 1 if still else 0


def skill_features(space: SpotSpace, w, state, me, cands, dyn, ctx=None, still=0):
    base = space.pair_features(state, me, [c[:4] if c[0] in GO_KINDS else (0, c[1], c[2], None) for c in cands],
                               dyn, ctx)
    p, o = w.players[me], w.players[1 - me]
    ck = my_chunk(w, p)
    keys = [it for it in w.items if it.active and it.chunk == ck]
    if keys:
        k = keys[0]
        dme = abs(cx_of(k) - cx_of(p)) + abs(_feet_row(k.y, k.h) - _feet_row(p.y))
        dot = abs(cx_of(k) - cx_of(o)) + abs(_feet_row(k.y, k.h) - _feet_row(o.y))
        key_f = [1.0, (dot - dme) / 10, float(p.holding is not None), float(o.holding is not None),
                 float(k.held_by is None and not k.on_ground)]
    else:
        key_f = [0.0, 0.0, 0.0, 0.0, 0.0]
    on_btn = any(s.kind == "button" and s.on and abs(s.tx + 0.5 - cx_of(o)) < 0.8 and s.ty == _feet_row(o.y)
                 for s in w.switches)
    levers_on = sum(s.on for s in w.switches if s.kind == "lever" and s.wire.startswith(f"{ck}:"))
    ctx2 = key_f + [float(on_btn), float(o.on_ground), levers_on, (w.level.chunks[ck]["top"] - _feet_row(o.y)) / 10,
                    float(w.level.chunks[ck]["kind"] == "puzzle"),
                    min(still, 300) / 60, still > 30] + punch_extras(w, me)
    extra = []
    for kind, c, r, ref, spec in cands:
        oh = [0.0] * len(KINDS)
        oh[kind] = 1.0
        extra.append(oh + ctx2)
    return np.concatenate([base, np.asarray(extra, np.float32)], 1)


# -- the bot's choice as a label ----------------------------------------------------------
def bot_choice(bot, w, pid, final=True):
    """(kind, col, row) the scripted bot is doing for pid right now, or None.
    final: a route's destination, not its next waypoint (the planner does the routing)."""
    from .bot import Target, feet_row

    def tgt(nav):
        if nav is None or not nav.targets:
            return None
        t = nav.targets[-1] if final else nav.targets[min(nav.idx, len(nav.targets) - 1)]
        if t.head_of is not None:
            return (K["head"], None, None)
        if t.plat is not None:
            return (K["plat"], t.plat, t.row)
        return (K["go"], t.col, t.row)

    ck = w.level.chunks[bot.stage]
    if ck["kind"] != "puzzle" or bot.gathering or not bot.actions:
        nav = bot.navs.get(pid)
        if nav is None or nav.done(w, w.players[pid]):
            return (K["stay"], None, None)
        return tgt(nav)
    ra = bot.actions.get(pid)
    if ra is None or ra.finished:
        return (K["stay"], None, None)
    k = ra.kind
    if k == "hold":
        return (K["stay"], None, None)
    if k in ("go", "enter", "base"):
        if ra.nav.done(w, w.players[pid]):
            return (K["stay"], None, None)
        return tgt(ra.nav)
    if k == "boost":
        return (K["head"], None, None) if ra.stage == 0 else tgt(ra.nav)
    if k in ("grab", "throw", "catch"):
        return (K[k], None, None)
    if k == "lever":
        return (K["lever"], ra.args[0][0], ra.args[0][1])
    if k == "push":
        return (K["push"], ra.args[0][0], ra.args[0][1])
    if k == "launch":
        return (K["launch"], ra.args[0], None)
    if k == "fly":
        return (K["fly"], ra.args[0][0], ra.args[0][1])
    return None


def match_choice(cands, choice):
    if choice is None:
        return None
    kind, a, b = choice
    best, bd = None, 9.0
    for i, (ck, c, r, ref, spec) in enumerate(cands):
        if ck != kind:
            continue
        if kind in (K["stay"], K["grab"], K["throw"], K["catch"], K["head"]):
            return i
        if kind == K["plat"]:
            if ref == a:
                return i
            continue
        if kind == K["launch"]:
            if spec[1] == a:
                return i
            continue
        d = abs(c - a) + 3 * abs(r - b)
        if d < bd:
            best, bd = i, d
    if kind == K["go"] and bd > 2.5:
        return None
    return best if bd <= (8 if kind == K["fly"] else 4) else None


# -- data from the scripted bot ----------------------------------------------------------
def collect_bot(seed: int, stages: int = 30, every: int = 4, negatives: int = 24, rng_seed: int = 0,
                max_frames: int = 60 * 60 * 12):
    """Bot plays both characters on tower `seed`; returns X, y, group, chunk-kind tags."""
    from .bot import ScriptedBot
    from .levels import load_level
    from .world import World

    rng = np.random.default_rng(rng_seed + seed)
    lv = load_level(seed=seed, rooms=ROOMS)
    w = World(lv, seed=seed)
    space = SpotSpace(lv)
    bot = ScriptedBot(w)
    X, y, g, tag, seg = [], [], [], [], []
    grp = 0
    miss = 0
    still = 0
    segs = [0, 0]  # segment counter per player: a segment = one continuous choice
    prev = [None, None]
    while bot.stage < stages and bot.stage_frames < 60 * 90 and w.frame < max_frames:
        acts = [a or Action() for a in bot.act()]
        still = still_update(w, still)
        if w.frame % every == 0:
            state = w.snapshot()
            for me in (0, 1):
                choice = bot_choice(bot, w, me)
                key = None if choice is None else (choice[0], choice[1], choice[2] if choice[0] != K["go"] else None)
                if key != prev[me]:
                    segs[me] += 1
                    prev[me] = key
                cands, dyn = affordances(space, w, state, me)
                t = match_choice(cands, choice)
                if t is None:
                    miss += 1
                    continue
                # keep the label, every non-go candidate, and a sample of go candidates
                many = GO_KINDS + (K["fly"],)  # numerous kinds: sample their negatives
                idx = [i for i in range(len(cands)) if i != t and cands[i][0] not in many]
                gos = [i for i in range(len(cands)) if i != t and cands[i][0] in many]
                if len(gos) > negatives:
                    gos = list(rng.choice(gos, negatives, replace=False))
                pick = [t] + idx + gos
                F = skill_features(space, w, state, me, [cands[i] for i in pick], dyn, still=still)
                X.append(F)
                y.append(np.r_[1, np.zeros(len(pick) - 1)])
                g.append(np.full(len(pick), grp))
                tag.append(np.full(len(pick), bot.stage))
                seg.append(np.full(len(pick), me * 10**6 + segs[me]))
                grp += 1
        w.step(acts)
    return (np.concatenate(X).astype(np.float32), np.concatenate(y).astype(np.int8),
            np.concatenate(g), np.concatenate(tag), np.concatenate(seg), miss, grp)


def _collect_job(seed):
    X, y, g, tag, seg, miss, n = collect_bot(seed)
    return seed, X, y, g, tag, seg, miss, n


def build_dataset(seeds, out: Path, workers: int = 8):
    from concurrent.futures import ProcessPoolExecutor

    parts = []
    off = 0
    with ProcessPoolExecutor(workers) as ex:
        for seed, X, y, g, tag, seg, miss, n in ex.map(_collect_job, seeds):
            print(f"  tower {seed}: {n} decisions, {miss} unmatched", flush=True)
            parts.append((X, y, g + off, tag, np.full(len(y), seed), seg + seed * 10**7))
            off += n
    d = {k: np.concatenate([p[i] for p in parts])
         for i, k in enumerate(["X", "y", "group", "stage", "seed", "segment"])}
    np.savez_compressed(out, **d)
    return d


# -- model ---------------------------------------------------------------------------
class SkillModel:
    def __init__(self, kind: str = "boost"):
        self.kind = kind
        self.scorer = None

    def fit(self, d, weights=None):
        from .goals import make_scorer

        if weights is None and "segment" in d:
            weights = segment_weights(d)
        self.scorer = make_scorer(self.kind)
        if weights is not None:
            self.scorer.fit(d["X"], d["y"], **({"sample_weight": weights}))
        else:
            self.scorer.fit(d["X"], d["y"])
        return self

    def score(self, F):
        from threadpoolctl import threadpool_limits

        with threadpool_limits(1):  # tiny batches: thread start-up per tree costs 100x the work
            return self.scorer.predict_proba(F)[:, 1]


def segment_weights(d):
    """Each decision group weighted 1/sqrt(frames in its segment): a long wait counts
    about as much as a quick grab, instead of hundreds of times more."""
    seg = d["segment"]
    first = np.r_[True, d["group"][1:] != d["group"][:-1]]
    gseg = seg[first]
    u, inv, cnt = np.unique(gseg, return_inverse=True, return_counts=True)
    gw = 1.0 / np.sqrt(cnt[inv])
    gw *= len(gw) / gw.sum()
    gidx = np.cumsum(first) - 1
    return gw[gidx].astype(np.float32)


def group_top1(model, d, mask):
    s = model.score(d["X"][mask])
    y, g = d["y"][mask], d["group"][mask]
    order = np.lexsort((-s, g))
    first = np.r_[True, g[order][1:] != g[order][:-1]]
    return float(y[order][first].mean())


# -- the buddy ------------------------------------------------------------------------
SEQ_MARGIN = 0.15


class SkillBuddy:
    DECIDE_EVERY = 10
    MARGIN = 0.15  # hysteresis: switch only if something else scores clearly better

    def __init__(self, world, model: SkillModel, partner_human: bool = False):
        from .bot import Planner

        self.w, self.model = world, model
        self.space = SpotSpace(world.level)
        self.planner = Planner(max_frames=170, allow_push=True)
        self.partner_human = partner_human
        self.cur = None  # (kind, col, row, ref, spec)
        self.exec = None
        self.next_decide = 0
        self.me = None
        self.say_text = ""
        self.still = 0
        self.still_frame = -1
        self.seq = hasattr(model, "reset")  # a memory model: one step every STRIDE frames, reset per room
        self.room = None
        if self.seq:
            from .seqmodel import STRIDE

            self.DECIDE_EVERY = STRIDE
            self.MARGIN = SEQ_MARGIN  # scores are logits here: commit unless clearly beaten

    def _start(self, cand, me):
        from .bot import Nav, RoleAction, Target

        kind, c, r, ref, spec = cand
        self.cur = cand
        if kind == K["go"]:
            w, p = self.w, self.w.players[me]
            state = w.snapshot()
            dyn = self.space._dyn(state)
            ck = w.chunk_at(p)
            top, bot = w.level.chunks[ck]["top"], w.level.chunks[ck]["bottom"]
            spots = [(cc, rr) for rr in range(max(0, top - 2), bot + 1) for cc in range(1, self.space.cols - 1)
                     if self.space.free(dyn, rr, cc) and self.space.standable(dyn, me, rr + 1, cc)]
            pts = route(self.space, dyn, me, spots, (cx_of(p) - 0.5, _feet_row(p.y)), (c, r)) if spots else None
            self.exec = Nav([Target(col=x, row=y) for x, y in (pts or [(c, r)])])
        elif kind == K["plat"]:
            self.exec = Nav([Target(row=r, plat=ref)])
        elif kind == K["head"]:
            self.exec = Nav([Target(head_of=1 - me)])
        elif kind == K["stay"]:
            self.exec = None
        else:
            self.exec = RoleAction(spec, me, 1 - me, partner_human=self.partner_human)
        self.say_text = KINDS[kind]

    def _same(self, a, b):
        if a is None or b is None or a[0] != b[0]:
            return False
        if a[0] == K["plat"]:
            return a[3] == b[3]
        if a[0] == K["launch"]:
            return a[4][1] == b[4][1]
        return abs(a[1] - b[1]) < 0.5 and a[2] == b[2]

    def decide(self, state, me):
        w = self.w
        cands, dyn = affordances(self.space, w, state, me)
        ctx = flat_features(state, self.space.smap, me)[:N_CTX]
        s = self.model.score(skill_features(self.space, w, state, me, cands, dyn, ctx, self.still))
        # stuck watchdog: heading somewhere but not moving for 2.5 s -> that area is off the menu for 10 s
        # (otherwise the model can pick an unreachable decoy ledge, or its neighbour tiles, forever)
        p = w.players[me]
        x, y = cx_of(p), _feet_row(p.y)
        an = getattr(self, "anchor", None)
        if an is None or abs(x - an[0]) > 1.5 or y != an[1]:
            self.anchor = an = (x, y, w.frame)
        if self.cur is not None and self.cur[0] == K["go"] and w.frame - an[2] >= 150 \
                and (abs(self.cur[1] - x) > 1.5 or self.cur[2] != y):
            self.unreach = {t: e for t, e in getattr(self, "unreach", {}).items() if e > w.frame}
            for dc in range(-3, 4):
                for dr in (-1, 0, 1):
                    self.unreach[(int(self.cur[1]) + dc, self.cur[2] + dr)] = w.frame + 600
            self.anchor = (x, y, w.frame)
            self.cur = None
        bad = {t for t, e in getattr(self, "unreach", {}).items() if e > w.frame}
        if bad:
            s = np.array(s, float)
            for i, c in enumerate(cands):
                if c[0] == K["go"] and (int(c[1]), c[2]) in bad:
                    s[i] = -1e9
        j = int(np.argmax(s))
        if self.cur is not None and self.cur[0] in (K["go"], K["plat"], K["head"]) \
                and not w.players[me].on_ground:
            return  # never change where I'm going mid-jump: it cuts the jump short and I fall back
        if self.cur is not None:
            for i, c in enumerate(cands):
                if self._same(c, self.cur):
                    if s[i] >= s[j] - self.MARGIN:
                        return  # keep doing what I'm doing
                    break
        self._start(cands[j], me)

    def act(self, state, me):
        w = self.w
        if self.me != me:
            self.cur = self.exec = None
            self.me = me
        if getattr(self.model, "scorer", True) is None:
            return Action()
        if state is None:
            state = w.snapshot()
        p = w.players[me]
        if self.still_frame != w.frame:
            self.still_frame = w.frame
            self.still = still_update(w, self.still)
        done = False
        if self.exec is not None:
            if hasattr(self.exec, "finished"):
                done = self.exec.finished or self.exec.failed
            else:
                done = self.exec.done(w, p) or self.exec.failures > 6
        if self.seq and w.chunk_at(p) != self.room:
            self.room = w.chunk_at(p)
            self.model.reset()
        if self.seq and w.frame < self.next_decide:
            done = False  # the memory model steps at a fixed rate (as in training)
        if w.frame >= self.next_decide or done or (self.cur is None and not self.seq):
            self.next_decide = w.frame + self.DECIDE_EVERY
            if done:
                self.cur = None
            self.decide(state, me)
        if self.exec is None:
            return Action()
        if hasattr(self.exec, "finished"):
            return self.exec.step(w, self.planner, {"chunk": w.chunk_at(p)})
        if self.exec.done(w, p):
            return Action()
        return self.exec.step(w, p, self.planner)


# -- DAgger: the learner plays, the bot labels the learner's own states ----------------------
def load_chooser(path):
    blob = pickle.load(open(path, "rb"))
    if blob.get("type") == "seq":
        from .seqmodel import SeqScorer

        return lambda: SeqScorer(blob)
    return lambda: blob["model"]


def dagger_room(model_path, seed, k, beta=0.3, T=3600, every=4, negatives=24, tag_seed=None):
    """One room: learner drives (with prob beta per ~2 s the bot's choices drive instead, so
    the episode keeps moving); every `every` frames both characters' states are labeled with
    what the bot would do now. Returns (X, y, group, stage, segment, n, success)."""
    from .bench import puzzle_start
    from .bot import feet_row

    rng = np.random.default_rng(seed * 100 + k)
    w, ck = puzzle_start(seed, k, ROOMS)
    make = load_chooser(model_path)
    learner = [SkillBuddy(w, make()), SkillBuddy(w, make())]
    oracle = OracleBuddy(w, ck)
    space = oracle.space
    ch = w.level.chunks[ck]
    X, y, g, seg = [], [], [], []
    grp, still, up = 0, 0, 0
    segs, prev = [0, 0], [None, None]
    expert_on = [False, False]
    for f in range(T):
        state = w.snapshot()
        if f % 120 == 0:
            expert_on = [bool(rng.random() < beta) for _ in (0, 1)]
        oa = [oracle.act(state, i) for i in (0, 1)]
        la = [learner[i].act(state, i) for i in (0, 1)]
        still = still_update(w, still)
        if f % every == 0:
            for me in (0, 1):
                choice = bot_choice(oracle.bot, w, me)
                key = None if choice is None else (choice[0], choice[1], choice[2] if choice[0] != K["go"] else None)
                if key != prev[me]:
                    segs[me] += 1
                    prev[me] = key
                cands, dyn = affordances(space, w, state, me)
                t = match_choice(cands, choice)
                if t is None:
                    continue
                many = GO_KINDS + (K["fly"],)
                idx = [i for i in range(len(cands)) if i != t and cands[i][0] not in many]
                gos = [i for i in range(len(cands)) if i != t and cands[i][0] in many]
                if len(gos) > negatives:
                    gos = list(rng.choice(gos, negatives, replace=False))
                pick = [t] + idx + gos
                X.append(skill_features(space, w, state, me, [cands[i] for i in pick], dyn, still=still))
                y.append(np.r_[1, np.zeros(len(pick) - 1)])
                g.append(np.full(len(pick), grp))
                seg.append(np.full(len(pick), me * 10**6 + segs[me]))
                grp += 1
        w.step([(oa[i] if expert_on[i] else la[i]) or Action() for i in (0, 1)])
        if any(w.chunk_at(p) < ck for p in w.players):
            w.reset_chunk(ck)
        above = all(feet_row(p) <= ch["top"] and p.on_ground for p in w.players)
        up = up + 1 if above else 0
        if up >= 30:
            break
    if not X:
        return None
    n = np.concatenate(y)
    return (np.concatenate(X).astype(np.float32), n.astype(np.int8), np.concatenate(g),
            np.full(len(n), ck), np.concatenate(seg), grp, up >= 30)


def _dagger_job(args):
    from threadpoolctl import threadpool_limits

    threadpool_limits(1)
    model_path, seed, k, beta = args
    return seed, k, dagger_room(model_path, seed, k, beta)


def dagger_round(model_path, seeds, rnd, out: Path, beta=0.3, workers=8, puzzles=range(10), skip=("lanes",)):
    from concurrent.futures import ProcessPoolExecutor

    from .levels import load_level

    jobs = []
    for seed in seeds:
        lv = load_level(seed=seed, rooms=ROOMS)
        for k in puzzles:
            if lv.chunks[2 * k + 2]["name"] not in skip:
                jobs.append((str(model_path), seed, k, beta))
    parts, off, wins = [], 0, 0
    with ProcessPoolExecutor(workers) as ex:
        for seed, k, r in ex.map(_dagger_job, jobs):
            if r is None:
                continue
            X, y, g, st, sg, n, ok = r
            wins += ok
            # unique "tower" id per (round, seed, room) so sequences never mix
            uid = 10000 + rnd * 1000 + (seed % 100) * 10 + k
            parts.append((X, y, g + off, st, np.full(len(y), uid), sg + uid * 10**7))
            off += n
    d = {key: np.concatenate([p[i] for p in parts]) for i, key in enumerate(["X", "y", "group", "stage", "seed", "segment"])}
    np.savez_compressed(out, **d)
    print(f"  dagger round {rnd}: {len(jobs)} rooms, learner(+{beta:.0%} bot) cleared {wins}, "
          f"{off} labeled states", flush=True)
    return d


def merge_data(paths):
    ds = [dict(np.load(p)) for p in paths]
    off = 0
    out = []
    for d in ds:
        d = dict(d)
        d["group"] = d["group"] + off
        off = int(d["group"].max()) + 1
        out.append(d)
    return {k: np.concatenate([d[k] for d in out]) for k in out[0]}


# -- CLI ------------------------------------------------------------------------------
def _seeds(s):
    lo, hi = (int(v) for v in s.split("-")) if "-" in s else (int(s),) * 2
    return list(range(lo, hi + 1))


def main():
    import argparse

    from .evaluate import MODELS

    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("build")
    p.add_argument("--seeds", default="100-115")
    p.add_argument("--workers", type=int, default=6)
    p = sub.add_parser("train")
    p.add_argument("--kind", default="boost")
    p.add_argument("--name", default="skill_prior")
    p = sub.add_parser("dagger")
    p.add_argument("--model", default="skill_prior")
    p.add_argument("--rounds", type=int, default=3)
    p.add_argument("--seeds", default="100-111")
    p.add_argument("--beta", type=float, default=0.3)
    p.add_argument("--kind", default="boost")
    p.add_argument("--start", type=int, default=1, help="first round number (continue a run)")
    p.add_argument("--prev", default="", help="earlier rounds' data to keep, e.g. skill_dagger_skill_gru_r*.npz")
    a = ap.parse_args()
    data = Path(__file__).resolve().parents[2] / "data" / ("skill_bot.npz" if ROOMS == "v1" else f"skill_bot_{ROOMS}.npz")
    if a.cmd == "dagger":
        from buddy_platformer.skills import SkillModel as SM

        root = data.parent
        paths = [data] + (sorted(root.glob(a.prev)) if a.prev else [])
        name = a.model
        base = a.model.split("_dag")[0]
        for rnd in range(a.start, a.start + a.rounds):
            out = root / f"skill_dagger_{base}_r{rnd}.npz"
            dagger_round(MODELS / f"{name}.pkl", _seeds(a.seeds), rnd, out, a.beta)
            paths.append(out)
            d = merge_data(paths)
            name = f"{base}_dag{rnd}"
            if base.startswith("skill_") and base.split("_")[1] in ("gru", "transformer", "none"):
                from .seqmodel import train as seq_train

                merged = root / ("skill_merged.npz" if ROOMS == "v1" else f"skill_merged_{base}.npz")
                np.savez_compressed(merged, **d)
                b = seq_train(base.split("_")[1], 40, data_path=merged, out=MODELS / f"{name}.pkl")
                print(f"  round {rnd}: {name} held-out top-1 {b['test_top1']:.3f}", flush=True)
            else:
                m = SM(a.kind).fit(d)
                pickle.dump({"type": "skill", "model": m}, open(MODELS / f"{name}.pkl", "wb"))
                print(f"  round {rnd}: saved {name}", flush=True)
        return
    if a.cmd == "build":
        t = time.time()
        d = build_dataset(_seeds(a.seeds), data, a.workers)
        print(f"skill data {d['X'].shape}, {len(np.unique(d['group']))} decisions ({time.time() - t:.0f}s)")
    else:
        d = dict(np.load(data))
        seeds = np.unique(d["seed"])
        test = d["seed"] >= seeds[-3]  # last 3 towers held out for the accuracy check
        t = time.time()
        from buddy_platformer.skills import SkillModel as SM  # pickled under the real module name

        m = SM(a.kind).fit({k: v[~test] for k, v in d.items()})
        print(f"held-out top-1 {group_top1(m, d, test):.3f} (train {group_top1(m, d, ~test):.3f}), "
              f"{time.time() - t:.0f}s")
        m = SM(a.kind).fit(d)  # final model on everything
        MODELS.mkdir(parents=True, exist_ok=True)
        pickle.dump({"type": "skill", "model": m}, open(MODELS / f"{a.name}.pkl", "wb"))


if __name__ == "__main__":
    main()


class OracleBuddy:
    """The gate: the scripted bot decides, the skill executors act. If this can't clear a
    room, no learned chooser can (the fault is in the affordances or executors)."""

    def __init__(self, world, ck):
        from .bot import ScriptedBot

        self.bot = ScriptedBot(world)
        self.bot.stage = ck
        self.w = world
        self.space = SpotSpace(world.level)
        self.sk = [SkillBuddy(world, None), SkillBuddy(world, None)]
        self.frame = -1

    def _sync_navs(self):
        """We route our own way: reaching a route's destination completes it for the bot too
        (its Nav otherwise waits for every hand-written waypoint in order)."""
        from .bot import at_target

        w, bot = self.w, self.bot
        navs = dict(bot.navs or {})
        for pid, ra in (bot.actions or {}).items():
            if ra.nav is not None:
                navs[("ra", pid)] = ra.nav
        for key, nav in navs.items():
            pid = key[1] if isinstance(key, tuple) else key
            if nav.targets and nav.idx < len(nav.targets) - 1 and \
                    at_target(w, w.players[pid], nav.targets[-1], exact=nav.exact_last):
                nav.idx = len(nav.targets) - 1  # let its own step confirm the last one

    def act(self, state, me):
        w = self.w
        if self.frame != w.frame:
            self.frame = w.frame
            self._sync_navs()
            self.bot.act()  # advance the bot's bookkeeping; its own key presses are ignored
            st = w.snapshot()
            for i in (0, 1):
                b = self.sk[i]
                ch = bot_choice(self.bot, w, i)
                cands, _ = affordances(self.space, w, st, i)
                t = match_choice(cands, ch)
                if t is not None and not b._same(cands[t], b.cur):
                    b._start(cands[t], i)
        b = self.sk[me]
        p = w.players[me]
        if b.exec is None:
            return Action()
        if hasattr(b.exec, "finished"):
            return b.exec.step(w, b.planner, {"chunk": w.chunk_at(p)})
        if b.exec.done(w, p):
            return Action()
        return b.exec.step(w, p, b.planner)
