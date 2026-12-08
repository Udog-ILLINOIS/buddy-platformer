"""Learn WHERE to go, not which keys to press ("go to the spot" imitation).

Per-frame key prediction needs far more data than minutes of play give (it learned
"stand still" plus random runs). Here the human's play is cut into *stops*: places
they stood still for a moment, or where they punched/threw/flipped a lever. At every
frame the label is the stop they were heading to next. The model scores every spot a
character could stand on nearby (plus moving platforms and the partner's head) and
learns which one the human would pick. A navigator (the scripted bot's jump planner)
walks/jumps there. So the *choices* are learned from you; only the motor control is
built in. A small second model learns when you punch (throw the key / flip a lever /
shove your partner).

  SpotSpace(level)            candidate spots + their features from a game snapshot
  stops_from_track(track)     cut one character's trajectory into stops
  goal_dataset(sessions)      (X pairs, y, group ids) + punch dataset from session logs
  GoalModel                   fitted scorer + punch head
  GoalBuddy(world, model)     a Buddy that plays with it (needs the live World)
"""
from __future__ import annotations

import gzip
import json
from pathlib import Path

import numpy as np

from . import config as C
from .agents import Buddy
from .features import StaticMap, flat_features
from .world import Action

T = C.TILE
UP, DOWN = 11, 6          # candidate rows above / below my feet row
N_CTX = 65                # scalar part of flat_features (no tile patch)
STOP_MIN = 12             # frames standing still to count as a stop
HORIZON = 360             # a stop more than 6 s ahead is not "where I'm going"
NEAR = 2.0                # tiles: closer than this on the same floor = the same place
LEAVE_SOON = 20           # "leaving now" = the stop ends within this many frames
LEAVE_CAP = 1200          # waits longer than 20 s are probably away-from-keyboard
SOLID_CH = "#H"
STAND_CH = "#-SH^"


def _feet_row(y, h=C.PLAYER_H) -> int:
    return int((y + h - 1) // T)


class SpotSpace:
    """Which tiles can be stood on in a snapshot, and features for each candidate."""

    def __init__(self, level):
        self.map = level.map
        self.rows, self.cols = level.rows, level.cols
        self.chunks = level.chunks
        self.smap = StaticMap(level)

    # -- geometry from a snapshot ------------------------------------------
    def _dyn(self, state):
        solid, stand = set(), set()
        for s in state["switches"]:
            if s["kind"] == "gate" and s["solid"]:
                solid.add((s["ty"], s["tx"]))
                stand.add((s["ty"], s["tx"]))
            elif s["kind"] == "bridge" and s["on"]:
                stand.add((s["ty"], s["tx"]))
        for tiles in state["locks"].values():
            for c, r in tiles:
                solid.add((r, c))
                stand.add((r, c))
        broken = {(r, c) for r, c, v in state.get("crumble", ()) if v < 0}
        return solid, stand, broken

    def standable(self, dyn, me, r, c) -> bool:
        if not (0 <= r < self.rows and 0 <= c < self.cols):
            return False
        solid, stand, broken = dyn
        if (r, c) in stand:
            return True
        ch = self.map[r][c]
        if ch in STAND_CH:
            return True
        if ch == "c":
            return (r, c) not in broken
        return (ch == "B" and me == 0) or (ch == "O" and me == 1)

    def free(self, dyn, r, c) -> bool:
        if not (0 <= r < self.rows and 0 <= c < self.cols):
            return False
        return self.map[r][c] not in SOLID_CH and (r, c) not in dyn[0]

    def candidates(self, state, me):
        """[(kind, col, row, ref)] kind: 0 tile, 1 platform, 2 partner's head."""
        p, o = state["players"][me], state["players"][1 - me]
        fr = _feet_row(p["y"])
        dyn = self._dyn(state)
        out = []
        for r in range(max(0, fr - UP), min(self.rows - 1, fr + DOWN + 1)):
            for c in range(1, self.cols - 1):
                if self.free(dyn, r, c) and self.standable(dyn, me, r + 1, c):
                    out.append((0, c, r, None))
        for pl in state["platforms"]:
            r = int(pl["y"] // T) - 1
            if fr - UP <= r <= fr + DOWN:
                out.append((1, (pl["x"] + pl["w"] / 2) / T - 0.5, r, pl["id"]))
        out.append((2, (o["x"] + C.PLAYER_W / 2) / T - 0.5, _feet_row(o["y"]) - 1, 1 - me))
        return out, dyn

    # -- features ------------------------------------------------------------
    def objects(self, state):
        keys = [((it["x"] + C.KEY_W / 2) / T, (it["y"] + C.KEY_H) / T) for it in state["items"]
                if it["active"] and it["held_by"] is None]
        held = [it for it in state["items"] if it["active"] and it["held_by"] is not None]
        sw = state["switches"]
        return {
            "key": keys,
            "button": [(s["tx"] + 0.5, s["ty"] + 1, s["on"]) for s in sw if s["kind"] == "button"],
            "lever": [(s["tx"] + 0.5, s["ty"] + 1) for s in sw if s["kind"] == "lever"],
            "gate": [(s["tx"] + 0.5, s["ty"] + 1, s["solid"]) for s in sw if s["kind"] == "gate"],
            "door": [(t["a"][0] + 0.5, t["a"][1] + 1, t["locked"]) for t in state["teleporters"]],
            "lock": [(c + 0.5, r + 1) for tiles in state["locks"].values() for c, r in tiles],
            "box": [((b["x"] + 8) / T, (b["y"] + 16) / T) for b in state["boxes"]],
            "held": len(held),
        }

    def pair_features(self, state, me, cands, dyn, ctx=None, pgoal=None):
        """One row per candidate: [context..., candidate...]. pgoal = (col, row) the partner
        is heading for (or standing at), if known: so the two can split the work."""
        p, o = state["players"][me], state["players"][1 - me]
        px, pr = (p["x"] + C.PLAYER_W / 2) / T, _feet_row(p["y"])
        ox, orow = (o["x"] + C.PLAYER_W / 2) / T, _feet_row(o["y"])
        if ctx is None:
            ctx = flat_features(state, self.smap, me)[:N_CTX]
        ob = self.objects(state)
        ck = self.chunks[p["chunk"]]
        rows = []

        def near(pts, cx, cy, k=2):
            if not pts:
                return [9.0, 9.0, 0.0]
            d = sorted(pts, key=lambda q: abs(q[0] - cx) + abs(q[1] - cy))[0]
            return [min(9.0, abs(d[0] - cx)), max(-9.0, min(9.0, d[1] - cy)), 1.0]

        for kind, c, r, ref in cands:
            cx, cy = c + 0.5, r + 1  # feet point of the spot
            on_btn = [b for b in ob["button"] if abs(b[0] - cx) < 0.8 and abs(b[1] - cy) < 0.6]
            lever_by = [lv for lv in ob["lever"] if abs(lv[0] - cx) < 1.6 and abs(lv[1] - cy) < 0.6]
            under = self.map[r + 1][int(c)] if 0 <= r + 1 < self.rows and 0 <= int(c) < self.cols else "#"
            f = [
                kind == 0, kind == 1, kind == 2,
                (cx - px) / 10, (pr - r) / 10, abs(cx - px) / 10,
                (cx - ox) / 10, (orow - r) / 10, abs(cx - ox) < 1 and orow == r,
                abs(cx - px) < 0.75 and pr == r,                     # where I stand now
                (ck["top"] - r) / 10, r < ck["top"],                  # above this section = its exit
                bool(on_btn), bool(on_btn) and not on_btn[0][2], bool(lever_by),
                under == "-", under in "BO", under == "S", under == "^", under == "c",
                *near(ob["key"], cx, cy), *near([(b[0], b[1]) for b in ob["button"] if not b[2]], cx, cy),
                *near(ob["lever"], cx, cy), *near([(g[0], g[1]) for g in ob["gate"] if g[2]], cx, cy),
                *near([(d[0], d[1]) for d in ob["door"]], cx, cy), *near(ob["lock"], cx, cy),
                *near(ob["box"], cx, cy),
            ]
            if pgoal is not None:
                gc, gr = pgoal
                f += [1.0, (gc + 0.5 - px) / 10, (pr - gr) / 10, (cx - gc - 0.5) / 10, (r - gr) / 10,
                      abs(cx - gc - 0.5) <= NEAR and r == gr]
            else:
                f += [0.0, 0.0, 0.0, 0.9, 0.9, 0.0]
            rows.append(f)
        cand = np.asarray(rows, np.float32)
        return np.concatenate([np.repeat(ctx[None, :], len(cands), 0), cand], 1)


# -- labels from play ------------------------------------------------------------
def stops_from_track(track):
    """track: list of (f, x, y, on_ground, support, interact). Returns
    [(f_start, f_end, col, row, kind, ref)] in time order."""
    stops, i, n = [], 0, len(track)
    while i < n:
        f, x, y, g, sup, act = track[i]
        if g:
            j = i
            while j + 1 < n and track[j + 1][3] and abs(track[j + 1][1] - x) < 6 and \
                    _feet_row(track[j + 1][2]) == _feet_row(y) and track[j + 1][0] == track[j][0] + 1:
                j += 1
            hit = any(t[5] for t in track[i:j + 1])
            # a landing on a different floor than the last stop is a step too (people hop
            # platform to platform without pausing)
            new_floor = i > 0 and not track[i - 1][3] and (not stops or stops[-1][3] != _feet_row(y))
            if j - i + 1 >= STOP_MIN or hit or new_floor:
                xs = [t[1] for t in track[i:j + 1]]
                cx = (sum(xs) / len(xs) + C.PLAYER_W / 2) / T
                kind, ref = 0, None
                if sup and sup.startswith("plat"):
                    kind, ref = 1, int(sup[4:])
                elif sup and sup.startswith("player"):
                    kind, ref = 2, int(sup[6:])
                stops.append((f, track[j][0], cx - 0.5, _feet_row(y), kind, ref))
                i = j + 1
                continue
        i += 1
    # shuffling a tile or two along the same floor is still "the same place"
    merged = []
    for st in stops:
        if merged:
            m = merged[-1]
            if st[4] == m[4] == 0 and st[3] == m[3] and abs(st[2] - m[2]) <= NEAR and st[0] - m[1] <= 90:
                merged[-1] = (m[0], st[1], st[2], st[3], 0, None)
                continue
        merged.append(st)
    return merged


def sync_world(w, state) -> None:
    """Make a World (built from the same level) match a logged snapshot, closely enough
    for punch/throw questions (where everyone is, what is open)."""
    for p, q in zip(w.players, state["players"]):
        p.x, p.y, p.facing, p.holding = q["x"], q["y"], q["facing"], None
        p.on_ground, p.support = q["on_ground"], q["support"]
    for q in state["items"]:
        it = w.items[q["id"]]
        it.x, it.y, it.held_by, it.active = q["x"], q["y"], q["held_by"], q["active"]
        if it.held_by is not None:
            w.players[it.held_by].holding = it.key
    for q in state["switches"]:
        sw = w.switches[q["id"]]
        sw.on, sw.solid = q["on"], q["solid"]
    locks = {int(k): [tuple(t) for t in v] for k, v in state["locks"].items()}
    lo, hi = state["active"]
    for ck in range(lo, hi + 1):
        if ck in locks:
            w.locks[ck] = locks[ck]
        else:
            w.locks.pop(ck, None)
    w.lock_at = {t: ck for ck, ts in w.locks.items() for t in ts}


def punch_extras(w, me) -> list:
    """What a punch would do right now: throw that reaches the partner / flip a lever /
    hit the partner."""
    from .world import overlap

    p, o = w.players[me], w.players[1 - me]
    hb = w.punch_box(p)
    aim = p.holding is not None and w.aim_throw(p, w.item(p.holding)) is not None
    lever = any(s.kind == "lever" and overlap(hb, s.rect()) for s in w.switches)
    return [float(aim), float(lever), float(overlap(hb, o.rect()))]


def leave_features(ctx, frames_here):
    return np.concatenate([ctx, np.asarray([min(frames_here, 1200) / 60, frames_here < 30], np.float32)])


def drop_here(cands, state, me):
    """Candidates other than the spot I'm standing on (choosing 'where next')."""
    p = state["players"][me]
    if not p["on_ground"]:
        return cands
    cx, r = (p["x"] + C.PLAYER_W / 2) / T - 0.5, _feet_row(p["y"])
    sup = p["support"] or ""
    out = []
    for c in cands:
        if c[0] == 0 and c[2] == r and abs(c[1] - cx) <= NEAR and not sup.startswith(("plat", "player")):
            continue
        if c[0] == 1 and sup == f"plat{c[3]}":
            continue
        if c[0] == 2 and sup.startswith("player"):
            continue
        out.append(c)
    return out


def match(cands, stop):
    """Index of the candidate that is this stop, or None."""
    _, _, c, r, kind, ref = stop
    best, bd = None, 9.0
    for k, (ck, cc, cr, cref) in enumerate(cands):
        if ck != kind:
            continue
        if kind == 0:
            d = abs(cc - c) + 3 * abs(cr - r)
        else:
            d = 0 if cref == ref else 9
        if d < bd:
            best, bd = k, d
    return best if bd <= 1.0 else None


def goal_dataset(paths, every: int = 3, negatives: int = 20, seed: int = 0, sources=("human",)):
    """Pairs (context+candidate -> is_target) and punch examples from session logs,
    human-controlled frames only. Returns dict of arrays; 'group' = example id,
    'chunk' = section (for held-out splits)."""
    from .levels import Level

    rng = np.random.default_rng(seed)
    Xp, yp, gp, cp, Xk, yk, ck_, Xl, yl, cl = [], [], [], [], [], [], [], [], [], []
    gid = 0
    for path in paths:
        path = Path(path)
        f = path / "frames.jsonl.gz" if path.is_dir() else path
        rows = []
        try:
            with gzip.open(f, "rt") as fh:
                header = json.loads(fh.readline())
                if header.get("version", 1) < 2:
                    continue
                for line in fh:
                    r = json.loads(line)
                    if r.get("type") == "frame":
                        rows.append(r)
        except (EOFError, OSError):
            pass  # a session still being written: use what is there
        if not rows:
            continue
        level = Level(**header["level"])
        space = SpotSpace(level)
        from .world import World
        sim = World(level)
        all_stops = []
        for who in (0, 1):  # every character's stops, whoever controlled it (partner intentions)
            tr = []
            for r in rows:
                q = r["state"]["players"][who]
                tr.append((r["f"], q["x"], q["y"], q["on_ground"], q["support"],
                           bool(r["act"][who][3] and not q["prev_punch"])))
            all_stops.append(stops_from_track(tr))
        for me in (0, 1):
            idx = [k for k, r in enumerate(rows) if r["src"][me] in sources]
            if not idx:
                continue
            ostops, oi = all_stops[1 - me], 0
            track = []
            for k in idx:
                r = rows[k]
                p = r["state"]["players"][me]
                interact = r["act"][me][3] and not p["prev_punch"]
                track.append((r["f"], p["x"], p["y"], p["on_ground"], p["support"], bool(interact)))
            stops = stops_from_track(track)
            si = 0
            punch_frames = {t[0] for t in track if t[5]}
            for n, k in enumerate(idx):
                r = rows[k]
                fnum = r["f"]
                state = r["state"]
                # punch head: every human frame on the ground, sampled; positives = a press within 4 frames
                p = state["players"][me]
                ctx = None
                pos = any(fnum <= q <= fnum + 4 for q in punch_frames)
                if p["on_ground"] and (pos or n % every == 0):
                    ctx = flat_features(state, space.smap, me)[:N_CTX]
                    sync_world(sim, state)
                    Xk.append(np.concatenate([ctx, np.asarray(punch_extras(sim, me), np.float32)]))
                    yk.append(int(pos))
                    ck_.append(p["chunk"])
                if n % every:
                    continue
                while si < len(stops) and stops[si][1] < fnum:
                    si += 1
                if si >= len(stops):
                    continue
                in_stop = stops[si][0] <= fnum
                if in_stop:
                    # "when do I leave?": in a stop, does it end within LEAVE_SOON frames?
                    tin = fnum - stops[si][0]
                    if tin <= LEAVE_CAP:
                        if ctx is None:
                            ctx = flat_features(state, space.smap, me)[:N_CTX]
                        Xl.append(leave_features(ctx, tin))
                        yl.append(int(stops[si][1] - fnum <= LEAVE_SOON))
                        cl.append(p["chunk"])
                    # "where to next?": only around the moment of leaving
                    if stops[si][1] - fnum > LEAVE_SOON or si + 1 >= len(stops):
                        continue
                    goal = stops[si + 1]
                else:
                    goal = stops[si]
                if goal[0] - fnum > HORIZON:
                    continue
                while oi < len(ostops) and ostops[oi][1] < fnum:
                    oi += 1
                pgoal = None
                if oi < len(ostops) and ostops[oi][0] - fnum <= HORIZON:
                    og = ostops[oi]
                    if og[0] <= fnum and og[1] - fnum <= LEAVE_SOON and oi + 1 < len(ostops):
                        og = ostops[oi + 1]  # about to leave: heading for the next one
                    pgoal = (og[2], og[3])
                cands, dyn = space.candidates(state, me)
                cands = drop_here(cands, state, me)
                t = match(cands, goal)
                if t is None:
                    continue  # (e.g. the next stop is the same spot again)
                if ctx is None:
                    ctx = flat_features(state, space.smap, me)[:N_CTX]
                others = [k2 for k2 in range(len(cands)) if k2 != t]
                if len(others) > negatives:
                    others = list(rng.choice(others, negatives, replace=False))
                pick = [t] + others
                X = space.pair_features(state, me, [cands[k2] for k2 in pick], dyn, ctx, pgoal)
                Xp.append(X)
                yp += [1] + [0] * len(others)
                gp += [gid] * len(pick)
                cp += [p["chunk"]] * len(pick)
                gid += 1
    cat = lambda a: np.concatenate(a) if a else np.zeros((0, 1), np.float32)
    return {"X": cat(Xp), "y": np.asarray(yp), "group": np.asarray(gp), "chunk": np.asarray(cp),
            "Xk": np.stack(Xk) if Xk else np.zeros((0, N_CTX + 3), np.float32), "yk": np.asarray(yk),
            "chunk_k": np.asarray(ck_),
            "Xl": np.stack(Xl) if Xl else np.zeros((0, N_CTX + 2), np.float32), "yl": np.asarray(yl),
            "chunk_l": np.asarray(cl)}


# -- models ------------------------------------------------------------------------
def make_scorer(kind: str = "forest"):
    from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler

    if kind == "forest":
        return RandomForestClassifier(n_estimators=60, max_depth=16, min_samples_leaf=3, n_jobs=-1,
                                      class_weight="balanced_subsample", random_state=0)
    if kind == "boost":
        return HistGradientBoostingClassifier(max_iter=200, learning_rate=0.08, class_weight="balanced",
                                              random_state=0)
    if kind == "logreg":
        return make_pipeline(StandardScaler(), LogisticRegression(max_iter=600, class_weight="balanced"))
    raise ValueError(kind)


class GoalModel:
    """Three learned pieces: where next (spot scorer), when to leave, when to punch."""

    def __init__(self, space: SpotSpace, kind: str = "forest"):
        self.space, self.kind = space, kind
        self.scorer = self.leaver = self.puncher = None

    def fit(self, data, weights=None) -> "GoalModel":
        """weights: optional dict of per-example weights {"w", "wl", "wk"} (fine-tuning:
        your own play counts more than the prior)."""
        from sklearn.ensemble import RandomForestClassifier

        small = lambda: RandomForestClassifier(n_estimators=40, max_depth=12, min_samples_leaf=3,
                                               class_weight="balanced_subsample", random_state=0, n_jobs=-1)
        wt = weights or {}
        sw = {}
        if "w" in wt:  # (logreg is a scaler+model pipeline: name the step)
            sw = {("logisticregression__" if self.kind == "logreg" else "") + "sample_weight": wt["w"]}
        self.scorer = make_scorer(self.kind).fit(data["X"], data["y"], **sw)
        if hasattr(self.scorer, "n_jobs"):
            self.scorer.n_jobs = 1
        if len(set(data["yl"].tolist())) == 2:
            self.leaver = small().fit(data["Xl"], data["yl"], sample_weight=wt.get("wl"))
            self.leaver.n_jobs = 1
        if data["yk"].sum() >= 3:
            self.puncher = small().fit(data["Xk"], data["yk"], sample_weight=wt.get("wk"))
            self.puncher.n_jobs = 1
        return self

    def blob(self) -> dict:
        return {"kind": self.kind, "scorer": self.scorer, "leaver": self.leaver, "puncher": self.puncher}

    @classmethod
    def from_blob(cls, space, blob) -> "GoalModel":
        m = cls(space, blob["kind"])
        m.scorer, m.leaver, m.puncher = blob["scorer"], blob.get("leaver"), blob.get("puncher")
        return m

    def score(self, X):
        return self.scorer.predict_proba(X)[:, 1]

    def leave_prob(self, ctx, frames_here) -> float:
        if self.leaver is None:
            return 1.0
        return float(self.leaver.predict_proba(leave_features(ctx, frames_here)[None, :])[0, 1])

    def punch_prob(self, ctx, extras) -> float:
        if self.puncher is None:
            return 0.0
        x = np.concatenate([ctx, np.asarray(extras, np.float32)])
        return float(self.puncher.predict_proba(x[None, :])[0, 1])


class GoalBuddy(Buddy):
    """Stands at a spot until the model says you'd leave, then picks the next spot and
    lets the navigator get there."""

    name = "goal"
    DECIDE_EVERY = 12
    TURN = True  # consider turning around to punch (False = the original buddy)
    LEAVE_THRESHOLD = 0.5
    PUNCH_THRESHOLD = 0.6

    def __init__(self, world, model: GoalModel):
        from .bot import Planner

        self.w, self.model = world, model
        self.planner = Planner(allow_push=True)
        self.nav = None
        self.target = None      # (kind, col, row, ref)
        self.score = 0.0
        self.arrived = None     # frame we reached the target
        self.next_decide = 0
        self.banned = {}        # unreachable candidates -> frame until which they are skipped
        self.last_punch = -100
        self.debug = []
        self.rng = np.random.default_rng(getattr(world, "seed", 0) * 7 + 1)
        self.partner = None  # the GoalBuddy driving the other character, if any

    def _to_target(self, cand):
        from .bot import Target

        kind, c, r, ref = cand
        if kind == 1:
            return Target(row=r, plat=ref)
        if kind == 2:
            return Target(head_of=ref)
        return Target(col=c, row=r)

    def _choose(self, state, me, ctx):
        from .bot import Nav

        cands, dyn = self.model.space.candidates(state, me)
        cands = [c for c in drop_here(cands, state, me)
                 if self.banned.get((c[0], round(c[1]), c[2]), -1) < self.w.frame]
        if not cands:
            return
        pgoal = self.partner_goal(state, me)
        s = self.model.score(self.model.space.pair_features(state, me, cands, dyn, ctx, pgoal))
        j = int(np.argmax(s))
        self.target, self.score = cands[j], float(s[j])
        self.nav = Nav([self._to_target(cands[j])])
        self.arrived = None

    def partner_goal(self, state, me):
        """Where is my partner going? Another GoalBuddy just tells us; a person standing
        still is where they want to be; a moving person: ask the model from their side."""
        if self.partner is not None and self.partner.target is not None:
            return self.partner.target[1], self.partner.target[2]
        o = state["players"][1 - me]
        if o["on_ground"] and abs(o["vx"]) < 0.1:
            return (o["x"] + C.PLAYER_W / 2) / T - 0.5, _feet_row(o["y"])
        cands, dyn = self.model.space.candidates(state, 1 - me)
        cands = drop_here(cands, state, 1 - me)
        if not cands:
            return None
        mine = (self.target[1], self.target[2]) if self.target is not None else None
        s = self.model.score(self.model.space.pair_features(state, 1 - me, cands, dyn, None, mine))
        c = cands[int(np.argmax(s))]
        return c[1], c[2]

    def act(self, state, me: int) -> Action:
        from .bot import at_target

        if getattr(self, "me", me) != me:  # Tab: now driving the other character, start fresh
            self.nav = self.target = self.arrived = None
        self.me = me
        w, p = self.w, self.w.players[me]
        if self.model.scorer is None:
            return Action()
        if state is None:
            state = w.snapshot()
        decide = w.frame >= self.next_decide
        if decide:
            self.next_decide = w.frame + self.DECIDE_EVERY
        ctx = None
        if self.nav is None:
            ctx = flat_features(state, self.model.space.smap, me)[:N_CTX]
            self._choose(state, me, ctx)
            if self.nav is None:
                return Action()
        t = self.nav.targets[0]
        here = p.on_ground and at_target(w, p, t, exact=t.plat is None and t.head_of is None, tol=4)
        if here:
            if self.arrived is None:
                self.arrived = w.frame
            if not decide and p.punch_cd == 0:
                return Action()
            ctx = ctx if ctx is not None else flat_features(state, self.model.space.smap, me)[:N_CTX]
            if w.frame - self.last_punch > 30 and p.punch_cd == 0 and not p.prev_punch:
                # consider punching either way: turning and punching happen in one frame
                best, face = -1.0, p.facing
                for f in ((p.facing, -p.facing) if self.TURN else (p.facing,)):
                    p.facing, keep = f, p.facing
                    pr = self.model.punch_prob(ctx, punch_extras(w, me))
                    p.facing = keep
                    if pr > best:
                        best, face = pr, f
                if best > self.PUNCH_THRESHOLD:
                    self.last_punch = w.frame
                    return Action(left=face < 0 and face != p.facing, right=face > 0 and face != p.facing,
                                  punch=True)
            if decide:
                # leave at the learned rate: p = P(leave within LEAVE_SOON frames), so per
                # check (every DECIDE_EVERY frames) the chance is 1-(1-p)^(DECIDE_EVERY/LEAVE_SOON)
                pr = self.model.leave_prob(ctx, w.frame - self.arrived)
                if self.rng.random() < 1 - (1 - pr) ** (self.DECIDE_EVERY / LEAVE_SOON):
                    self._choose(state, me, ctx)
            return Action()
        if self.nav.failures > 6:  # can't get there: skip it for a while, pick again
            self.banned[(self.target[0], round(self.target[1]), self.target[2])] = w.frame + 240
            ctx = flat_features(state, self.model.space.smap, me)[:N_CTX]
            self._choose(state, me, ctx)
            if self.nav is None:
                return Action()
        return self.nav.step(w, p, self.planner)


# -- training in a separate process (so the game never stutters) ---------------------
def _code_version() -> str:
    import hashlib

    src = Path(__file__).read_bytes() + Path(__file__).with_name("features.py").read_bytes()
    return hashlib.sha1(src).hexdigest()[:12]


def cached_goal_dataset(paths, sources=("human",)):
    """goal_dataset over many sessions, caching finished ones (goal_data.npz next to the log)."""
    ver = _code_version()
    parts = []
    for path in paths:
        path = Path(path)
        done = (path / "training_log.json").exists()  # written when the session closed
        cache = path / f"goal_data_{'_'.join(sources)}.npz"
        if done and cache.exists():
            try:
                z = np.load(cache)
                if str(z["version"]) == ver:
                    parts.append({k: z[k] for k in z.files if k != "version"})
                    continue
            except Exception:  # a cache half-written by an interrupted run: rebuild it
                cache.unlink(missing_ok=True)
        d = goal_dataset([path], sources=sources)
        if done and len(d["y"]):
            tmp = cache.with_name(cache.stem + ".tmp.npz")
            np.savez_compressed(tmp, version=ver, **d)
            tmp.replace(cache)  # atomic: never leave a half-written cache behind
        parts.append(d)
    parts = [d for d in parts if len(d["y"])]
    if not parts:
        return goal_dataset([], sources=sources)
    out = {}
    off = 0
    for d in parts:  # keep example ids unique across sessions
        d = dict(d)
        d["group"] = d["group"] + off
        off = int(d["group"].max()) + 1 if len(d["group"]) else off
        for k, v in d.items():
            out.setdefault(k, []).append(v)
    return {k: np.concatenate(v) for k, v in out.items()}


def _train_job(paths, out, kind, prior_paths=(), you_weight=5.0):
    """Fit on your sessions; with prior_paths, fine-tune the prior: Claude's demos +
    corrections plus your play, each of your examples weighted you_weight."""
    import os
    import pickle

    d = cached_goal_dataset(paths)
    if prior_paths:
        from .evaluate import merge_weighted

        pr = cached_goal_dataset(prior_paths, sources=("bot",))
        if len(d["y"]):
            d, w = merge_weighted(pr, d, you_weight)
        else:
            d, w = pr, None
        m = GoalModel(None, kind).fit(d, w)
    elif len(d["y"]) == 0 or d["y"].sum() < 20:
        return
    else:
        m = GoalModel(None, kind).fit(d)
    blob = m.blob()
    blob["choices"] = int(d["y"].sum())
    tmp = out + ".tmp"
    with open(tmp, "wb") as f:
        pickle.dump(blob, f)
    os.replace(tmp, out)


class GoalTrainer:
    """Retrains the goal model from session logs in a child process; poll() hands back
    each new model once it is ready."""

    def __init__(self, level, out_path, kind: str = "boost", prior_paths=()):
        self.space = SpotSpace(level)
        self.out, self.kind = str(out_path), kind
        self.prior_paths = [str(p) for p in prior_paths]
        self.proc = None
        self.version = 0
        self.choices = 0
        self.mtime = 0.0

    def start(self, paths) -> bool:
        import multiprocessing as mp

        if self.proc is not None and self.proc.is_alive():
            return False
        ctx = mp.get_context("spawn")
        self.proc = ctx.Process(target=_train_job, args=([str(p) for p in paths], self.out, self.kind,
                                                          self.prior_paths), daemon=True)
        self.proc.start()
        return True

    def busy(self) -> bool:
        return self.proc is not None and self.proc.is_alive()

    def poll(self):
        import os
        import pickle

        try:
            mt = os.path.getmtime(self.out)
        except OSError:
            return None
        if mt <= self.mtime:
            return None
        self.mtime = mt
        with open(self.out, "rb") as f:
            blob = pickle.load(f)
        self.version += 1
        self.choices = blob.get("choices", 0)
        return GoalModel.from_blob(self.space, blob)
