"""Skill labels from logged play: what was this character doing, judged with hindsight.

A session log has no "skill" column, only states, key presses and world events. Here every
4th frame of a human-controlled character gets the skill it was in the middle of, inferred
from what happens next:

    pickup by me                       -> grab   (catch, if the partner threw that key)
    throw by me                        -> throw  (while I hold the key at the throwing place)
    lever flipped by my punch          -> lever(side I stood on)
    my punch hits the partner          -> launch(direction);  the partner: fly(where it landed)
    I shove a box that ends on a button -> push(button)
    standing still                     -> stay
    otherwise                          -> go / plat / head (the place where I next STOP)

The label is mapped onto skills.affordances with skills.match_choice and written in exactly
the format of skills.build_dataset (X / y / group / stage / seed / segment), so the skill
models can be fine-tuned on the player.

    python -m buddy_platformer.segment build --sessions data/sessions --out data/skill_human.npz
    python -m buddy_platformer.segment validate --seeds 300-302     # against the scripted bot
"""

from __future__ import annotations

import argparse
import gzip
import json
from pathlib import Path
from types import SimpleNamespace

import numpy as np

from . import config as C
from .goals import SpotSpace, _feet_row, sync_world
from .skills import GO_KINDS, K, KINDS, affordances, match_choice, skill_features, still_update

T = C.TILE
STOP_MIN = 12     # frames standing still = a stop (as goals.STOP_MIN)
NEAR = 1.5        # tiles: stops this close on one floor, soon after each other, are one stop
MERGE_GAP = 60
CLIMB_EXIT = True  # climb frames are labelled with the climb's exit (as the bot's labels are)
REACT = 30        # standing at the spot already: this many frames before the act belong to it
MAXBACK = 600     # an act never claims more than 10 s before it happens
GO_HORIZON = 1200  # a stop further ahead than this is not "where I'm going"
PUSH_GAP = 180    # pauses shorter than this inside one push
PUSH_SETTLE = 240  # the box must be on a button within this many frames after the last shove
PUSH_ON = 10      # px between box and button centres to count as "on it" (the bot's own test is 8)
PUSH_REST = 20    # and it must still lie there this many frames later
JUMP_PX = 3 * T   # moved further than this in one frame = teleport / restart, not walking


# -- reading a session ----------------------------------------------------------------
def _open(path):
    path = Path(path)
    return gzip.open(path / "frames.jsonl.gz" if path.is_dir() else path, "rt")


def _frames(path):
    """(header, iterator over frame rows). Stops quietly at a truncated tail."""
    fh = _open(path)
    header = json.loads(fh.readline())

    def it():
        try:
            for line in fh:
                r = json.loads(line)
                if r.get("type") == "frame":
                    yield r
        except (EOFError, OSError, json.JSONDecodeError):
            pass  # a session still being written (or cut short): use what is there
        finally:
            fh.close()

    return header, it()


class Track:
    """The few numbers per frame the labeller needs (the full states are read again later)."""

    def __init__(self, path):
        self.header, rows = _frames(path)
        self.f, self.src, self.act, self.ev = [], [], [], []
        self.pl = []      # per frame: 2 x (x, y, on_ground, support, vx, holding, facing, prev_punch, punch_cd, chunk)
        self.boxes = []   # per frame: {id: (x, y, kb_vx, on_ground)}
        if self.header.get("version", 1) < 2:  # the old tower format: other state, other events
            rows.close()
            rows = ()
        for r in rows:
            s = r["state"]
            self.f.append(r["f"])
            self.src.append(tuple(r["src"]))
            self.act.append(r["act"])
            self.ev.append(r["ev"])
            self.pl.append(tuple((q["x"], q["y"], q["on_ground"], q["support"], q["vx"], q["holding"],
                                  q["facing"], q["prev_punch"], q["punch_cd"], q["chunk"]) for q in s["players"]))
            self.boxes.append({b["id"]: (b["x"], b["y"], b["kb_vx"], b["on_ground"]) for b in s["boxes"]})
        self.n = len(self.f)

    def cx(self, k, i):
        return (self.pl[k][i][0] + C.PLAYER_W / 2) / T - 0.5

    def row(self, k, i):
        return _feet_row(self.pl[k][i][1])

    def facing_after(self, k, i):
        a = self.act[k][i]
        return (int(a[1]) - int(a[0])) or self.pl[k][i][6]


# -- runs, stops ---------------------------------------------------------------------
def runs_of(tr: Track, me: int, sources):
    """[(a, b, end)]: stretches of consecutive frames with `me` under one controller of
    `sources`, no jumps in position inside. end = why it stopped: 'tele' | 'jump' | 'ctrl' | 'eof'."""
    out, a = [], None
    for k in range(tr.n):
        ok = tr.src[k][me] in sources
        if ok and a is None:
            a = k
        if a is None:
            continue
        end = None
        if k + 1 >= tr.n:
            end = "eof"
        elif tr.f[k + 1] != tr.f[k] + 1:
            end = "jump"
        elif tr.src[k + 1][me] != tr.src[k][me]:
            end = "ctrl"
        else:
            p, q = tr.pl[k][me], tr.pl[k + 1][me]
            if abs(q[0] - p[0]) > JUMP_PX or abs(q[1] - p[1]) > JUMP_PX:
                end = "tele" if any(e[0] == "teleport" and e[2] == me for e in tr.ev[k]) else "jump"
        if end:
            out.append((a, k, end))
            a = None
    return out


def find_stops(tr: Track, me: int, a: int, b: int, end: str):
    """[(k0, k1, col, row, kind, ref)] kind 0 tile / 1 platform / 2 partner's head.
    Unlike goals.stops_from_track a landing is not a stop: only standing still is
    (or stepping into a door, or onto the partner's head)."""
    def based(k):  # the partner was standing there as a base (not just in my way mid-climb)
        return all(tr.pl[j][1 - me][2] and tr.pl[j][1 - me][4] == 0 for j in range(max(a, k - STOP_MIN), k + 1))

    stops, i = [], a
    while i <= b:
        x, y, g, sup = tr.pl[i][me][:4]
        if any(e[0] == "boost" and e[1] == me for e in tr.ev[i]) and based(i):
            # jumped off the partner's head (often after a single frame on it): that was a stop
            stops.append((i, i, tr.cx(i, me), _feet_row(y), 2, 1 - me))
            i += 1
            continue
        if not g:
            i += 1
            continue
        sup = sup or ""
        kind = 1 if sup.startswith("plat") else 2 if sup.startswith("player") else 0
        j = i
        if kind:
            while j + 1 <= b and tr.pl[j + 1][me][3] == sup:
                j += 1
        else:
            r = _feet_row(y)
            while j + 1 <= b:
                q = tr.pl[j + 1][me]
                if not q[2] or abs(q[0] - x) >= 6 or _feet_row(q[1]) != r or \
                        (q[3] or "").startswith(("plat", "player")):
                    break
                j += 1
        n = j - i + 1
        last = j == b and end in ("tele", "ctrl", "eof")  # into a door / control handed over: a stop too
        if n >= STOP_MIN or (kind == 2 and n >= 2 and based(i)) or last:
            xs = [tr.pl[k][me][0] for k in range(i, j + 1)]
            col = (sum(xs) / n + C.PLAYER_W / 2) / T - 0.5
            ref = int(sup[4:]) if kind == 1 else int(sup[6:]) if kind == 2 else None
            stops.append((i, j, col, _feet_row(y), kind, ref))
            i = j + 1
        else:
            i += 1
    merged = []
    for st in stops:  # a shuffle of a tile along the floor is still the same place
        if merged:
            m = merged[-1]
            if st[4] == m[4] == 0 and st[3] == m[3] and abs(st[2] - m[2]) <= NEAR and st[0] - m[1] <= MERGE_GAP:
                merged[-1] = (m[0], st[1], st[2], st[3], 0, None)
                continue
        merged.append(st)
    return merged


# -- labels ---------------------------------------------------------------------------
def _overlap(a, b):
    return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]


def _punched(tr, k, i):
    """Did player i's punch come out on frame k (world.apply_input's test)?"""
    p = tr.pl[k][i]
    return bool(tr.act[k][i][3]) and not p[7] and p[8] <= 1


def push_episodes(tr: Track, me: int, a: int, b: int, buttons):
    """[(k_first, k_last, (tx, ty))]: I shoved a box along the floor and it ended on a button."""
    contact = {}
    for k in range(a, b):
        bx0, bx1 = tr.boxes[k], tr.boxes[k + 1]
        if not bx0:
            continue
        p = tr.pl[k][me]
        move = int(tr.act[k][me][1]) - int(tr.act[k][me][0])
        if not move or not p[2]:
            continue
        for bid, (x, y, kb, g) in bx0.items():
            if bid not in bx1:
                continue
            dx = bx1[bid][0] - x
            if abs(dx) < 0.01 or dx * move <= 0 or abs(bx1[bid][1] - y) > 0.5 or abs(kb) > 0.05:
                continue
            gap = (x + C.BOX_SIZE / 2) - (p[0] + C.PLAYER_W / 2)
            if gap * move > 0 and abs(gap) <= (C.BOX_SIZE + C.PLAYER_W) / 2 + 3 and \
                    abs((p[1] + C.PLAYER_H) - (y + C.BOX_SIZE)) < 3:
                contact.setdefault(bid, []).append(k)
    out = []

    def on_button(k, bid):
        q = tr.boxes[k].get(bid)
        if q is None:
            return None
        rect = (q[0], q[1], C.BOX_SIZE, C.BOX_SIZE)
        return next(((tx, ty) for tx, ty in buttons if _overlap(rect, (tx * T, ty * T + 12, T, 4))
                     and abs(q[0] + C.BOX_SIZE / 2 - (tx * T + T / 2)) <= PUSH_ON), None)

    def rests(k, bid):  # still there, unmoved, a moment later (not just sliding across)
        j = min(tr.n - 1, k + PUSH_REST)
        return bid in tr.boxes[j] and tr.boxes[j][bid][0] == tr.boxes[k][bid][0] and tr.boxes[k][bid][3]

    for bid, ks in contact.items():
        eps = [[ks[0], ks[0]]]
        for k in ks[1:]:
            if k - eps[-1][1] <= PUSH_GAP:
                eps[-1][1] = k
            else:
                eps.append([k, k])
        for k0, k1 in eps:
            was = on_button(k0, bid)
            for k in range(k1, min(tr.n, k1 + PUSH_SETTLE)):
                btn = on_button(k, bid)
                if btn is not None and btn != was and rests(k, bid):
                    out.append((k0, k1, btn))
                    break
    return out


def label_run(tr: Track, me: int, a: int, b: int, end: str, levers, buttons, chunks):
    """Per frame of the run: (act_label, move_label), each (kind, a, b) as skills.bot_choice
    gives it, or None. act = the deliberate act this frame leads up to, if any."""
    o = 1 - me
    stops = find_stops(tr, me, a, b, end)
    move = {}
    si = 0
    exit_j = exit_top = None
    for k in range(a, b + 1):
        while si < len(stops) and stops[si][1] < k:
            si += 1
        if si >= len(stops):
            break
        k0, k1, col, row, kind, ref = stops[si]
        if k >= k0:
            move[k] = (K["stay"], None, None)
            nxt = stops[si + 1] if kind == 1 and si + 1 < len(stops) else None
            if nxt is not None and nxt[4] == 0 and nxt[0] - k <= GO_HORIZON:
                move[k] = (K["go"], nxt[2], nxt[3])  # riding a platform: going where I get off
        elif k0 - k <= GO_HORIZON:
            top = chunks[tr.pl[k][me][9]]["top"]
            if kind == 0 and row < top - 2:
                # the stop is rooms away (nobody pauses in a climb): what I am doing in THIS
                # room is leaving it, towards where I first set foot above its top
                if not (exit_j is not None and exit_j > k and exit_top == top):
                    exit_top = top
                    exit_j = next((j for j in range(k + 1, k0 + 1)
                                   if tr.pl[j][me][2] and tr.row(j, me) < top), None)
                if exit_j is not None and tr.row(exit_j, me) >= top - 2:
                    move[k] = (K["go"], tr.cx(exit_j, me), tr.row(exit_j, me))
                continue
            move[k] = (K["go"], col, row) if kind == 0 else (K["plat"], ref, row) if kind == 1 else \
                (K["head"], None, None)

    if CLIMB_EXIT:
        # In a climb the scripted bot's label is the climb's destination (the router finds the jumps),
        # so label every human frame in a climb the same way: where I first set foot above this climb,
        # not the ledge edge I pause on before each jump (that taught the model to shuffle tile by tile).
        ej, ec = None, None
        for k in range(a, b + 1):
            ck = tr.pl[k][me][9]
            if chunks[ck]["kind"] not in ("filler", "landing"):
                continue
            top = chunks[ck]["top"]
            if ec != ck or ej is None or ej <= k:
                ec = ck
                ej = next((j for j in range(k + 1, b + 1) if tr.pl[j][me][2] and tr.row(j, me) < top), None)
            if ej is not None and tr.row(ej, me) >= top - 2:
                move[k] = (K["go"], tr.cx(ej, me), tr.row(ej, me))

    def approach(ka, lb):
        """Where the walk that ends in an act at ka began."""
        cur = next((s for s in stops if s[0] <= ka <= s[1]), None)
        if cur is not None and ka - cur[0] >= STOP_MIN:
            start = ka - REACT  # had been standing here: only the moment before counts
        else:
            prev = [s for s in stops if s[1] < ka and s is not cur]
            start = prev[-1][1] + 1 if prev else a
        ck = tr.pl[ka][me][9]  # and not before I came into the room where it happens
        room = next((j + 1 for j in range(ka, max(start, a) - 1, -1) if tr.pl[j][me][9] != ck), a)
        return max(start, room, lb, ka - MAXBACK, a)

    def in_place(ka, lb, cond):
        """Back from ka while cond holds and I stay around where I am at ka."""
        x0, r0 = tr.pl[ka][me][0], tr.row(ka, me)
        k = ka
        while k - 1 >= max(lb, a, ka - MAXBACK) and cond(k - 1):
            q = tr.pl[k - 1][me]
            if abs(q[0] - x0) > 2 * T or (q[2] and _feet_row(q[1]) != r0):
                break
            k -= 1
        return k

    # the acts, in time order: (k_end, kind, payload)
    acts = []
    last_on_key = {}  # key -> (event, pid, k), over the whole session up to now
    key_hist = []
    for k in range(tr.n):
        for e in tr.ev[k]:
            if e[0] in ("throw", "pickup"):
                key_hist.append((k, e[0], e[1], e[2]))
            elif e[0] == "item_home":
                key_hist.append((k, "home", None, e[1]))
    for k in range(a, b + 1):
        for e in tr.ev[k]:
            if e[0] == "pickup" and e[1] == me:
                prev = next((h for h in reversed(key_hist) if h[3] == e[2] and h[0] < k), None)
                if prev is not None and prev[1] == "throw" and prev[2] == o:
                    acts.append((k, "catch", prev[0]))
                else:
                    acts.append((k, "grab", None))
            elif e[0] == "throw" and e[1] == me:
                acts.append((k, "throw", None))
            elif e[0] == "lever" and _punched(tr, k, me):
                f = tr.facing_after(k, me)
                p = tr.pl[k][me]
                hb = (p[0] + C.PLAYER_W if f > 0 else p[0] - C.PUNCH_RANGE, p[1] + 2, C.PUNCH_RANGE, C.PLAYER_H - 4)
                tx, ty = levers[e[1]]
                if _overlap(hb, (tx * T, ty * T, T, T)):
                    acts.append((k, "lever", (tx - f, ty)))
            elif e[0] == "punch_hit" and e[1] == me and e[2] == f"player{o}":
                acts.append((k, "launch", tr.facing_after(k, me)))
            elif e[0] == "punch_hit" and e[1] == o and e[2] == f"player{me}":
                land = next((j for j in range(k + 2, min(b, k + 360) + 1) if tr.pl[j][me][2]), None)
                if land is not None:
                    acts.append((land, "fly", (k, tr.cx(land, me), tr.row(land, me))))
    for k0, k1, btn in push_episodes(tr, me, a, b, buttons):
        acts.append((k1, "push", (k0, btn)))
    acts.sort(key=lambda t: t[0])

    act = {}
    lb = a
    for ka, kind, arg in acts:
        if kind == "grab":
            lab, s = (K["grab"], None, None), approach(ka, lb)
        elif kind == "catch":
            lab = (K["catch"], None, None)
            kt = arg
            if ka - kt <= MAXBACK and kt >= a:
                # everything after the throw, and the wait in place while the partner held the key
                s = in_place(kt, lb, lambda j: tr.pl[j][o][5] is not None) if kt >= lb else lb
            else:
                s = approach(ka, lb)
        elif kind == "throw":
            lab = (K["throw"], None, None)
            # holding the key is not yet throwing it: the wait for the partner is a wait
            s = max(in_place(ka, lb, lambda j: tr.pl[j][me][5] is not None), ka - REACT)
        elif kind == "lever":
            lab, s = (K["lever"], arg[0], arg[1]), approach(ka, lb)
        elif kind == "launch":
            lab, s = (K["launch"], arg, None), approach(ka, lb)
        elif kind == "fly":
            kh, col, row = arg
            lab = (K["fly"], col, row)
            s = in_place(kh, max(lb, kh - REACT * 4), lambda j: True)
        else:  # push
            k0, btn = arg
            lab, s = (K["push"], btn[0], btn[1]), approach(k0, lb)
        for k in range(max(s, lb), ka + 1):
            act[k] = lab
        lb = ka + 1
    return act, move


def label_session(tr: Track, level_world, sources=("human",)):
    """{(k, me): [labels to try, best first]} for every frame of a character under `sources`."""
    levers = {s.id: (s.tx, s.ty) for s in level_world.switches if s.kind == "lever"}
    buttons = [(s.tx, s.ty) for s in level_world.switches if s.kind == "button"]
    out = {}
    for me in (0, 1):
        for a, b, end in runs_of(tr, me, sources):
            act, move = label_run(tr, me, a, b, end, levers, buttons, level_world.level.chunks)
            for k in range(a, b + 1):
                tries = []
                if k in act:
                    tries.append(act[k])
                    if act[k][0] == K["catch"]:
                        tries.append((K["grab"], None, None))  # a thrown key that has landed is grabbed
                if k in move:
                    tries.append(move[k])
                if tries:
                    out[(k, me)] = tries
    return out


# -- a World that matches a logged snapshot ---------------------------------------------
def sync_full(w, state) -> None:
    """goals.sync_world plus what affordances / skill_features / punch_extras read: speeds,
    punch state, boxes, platforms, wires, crumbling tiles, key flight, door locks."""
    sync_world(w, state)
    w.frame = state["frame"]
    w.max_chunk = state["max_chunk"]
    w.active = tuple(state["active"])
    for p, q in zip(w.players, state["players"]):
        p.vx, p.vy, p.kb_vx = q["vx"], q["vy"], q["kb_vx"]
        p.punch_cd, p.punch_timer, p.prev_punch = q["punch_cd"], q["punch_timer"], q["prev_punch"]
        p.prev_jump, p.tele_lock, p.prev_y = q["prev_jump"], q["tele_lock"], q["y"]
    for q in state["boxes"]:
        b = w.boxes[q["id"]]
        b.x, b.y, b.vy, b.kb_vx, b.on_ground = q["x"], q["y"], q["vy"], q["kb_vx"], q["on_ground"]
    for q in state["platforms"]:
        pl = w.platforms[q["id"]]
        pl.x, pl.y, pl.dx, pl.dy, pl.s = q["x"], q["y"], q["dx"], q["dy"], q["s"]
    for k, v in state["wires"].items():
        w.wires[k] = dict(v)
    w.crumble = {(r, c): v for r, c, v in state.get("crumble", ())}
    for q in state["teleporters"]:
        w.teleporters[q["id"]].locked = q["locked"]
    for q in state["items"]:
        it = w.items[q["id"]]
        it.vy, it.kb_vx, it.idle, it.no_pickup = q["vy"], q["kb_vx"], q["idle"], tuple(q["no_pickup"])
        # not in the snapshot; a key at rest has had its fall stopped by something under it
        it.on_ground = it.held_by is None and it.vy == 0 and w.find_support(it) is not None


# -- sessions -> decisions --------------------------------------------------------------
def decisions(path, sources=("human",), every: int = 4, stats=None):
    """Yields (f, me, w, space, state, cands, dyn, t, label, still, k) for every sampled frame
    with a matched label. w is one World re-synced per frame: use it before the next item."""
    from .levels import Level
    from .world import World

    tr = Track(path)
    if tr.header.get("version", 1) < 2 or not tr.n:
        return
    level = Level(**tr.header["level"])
    w = World(level, seed=tr.header.get("seed", 0))
    space = SpotSpace(level)
    labels = label_session(tr, w, sources)
    still, stills = 0, []
    for k in range(tr.n):
        if k and tr.f[k] != tr.f[k - 1] + 1:
            still = 0
        still = still_update(SimpleNamespace(players=[SimpleNamespace(on_ground=q[2], vx=q[4]) for q in tr.pl[k]]),
                             still)
        stills.append(still)
    _, rows = _frames(path)
    for k, r in enumerate(rows):
        if k >= tr.n:
            break
        if r["f"] % every:
            continue
        todo = [me for me in (0, 1) if tr.src[k][me] in sources]
        if not todo:
            continue
        state = r["state"]
        sync_full(w, state)
        for me in todo:
            tries = labels.get((k, me))
            if stats is not None:
                stats["frames"] = stats.get("frames", 0) + 1
            if not tries:
                if stats is not None:
                    stats["no_label"] = stats.get("no_label", 0) + 1
                continue
            cands, dyn = affordances(space, w, state, me)
            t = lab = None
            for lab in tries:
                t = match_choice(cands, lab)
                if t is not None:
                    break
            if t is None:
                if stats is not None:
                    stats["no_match"] = stats.get("no_match", 0) + 1
                    kk = "no_match_" + KINDS[tries[0][0]]
                    stats[kk] = stats.get(kk, 0) + 1
                continue
            yield r["f"], me, w, space, state, cands, dyn, t, lab, stills[k], k


def collect_session(path, sources=("human",), every: int = 4, negatives: int = 24, rng_seed: int = 0):
    """One session in skills.collect_bot's format: X, y, group, stage, segment, kinds, stats."""
    rng = np.random.default_rng(rng_seed)
    X, y, g, tag, seg, kinds = [], [], [], [], [], []
    stats = {}
    grp = 0
    segs, prev, last_k = [0, 0], [None, None], [None, None]
    many = GO_KINDS + (K["fly"],)
    for f, me, w, space, state, cands, dyn, t, lab, still, k in decisions(path, sources, every, stats):
        key = (lab[0], lab[1], lab[2] if lab[0] != K["go"] else None)
        if key != prev[me] or last_k[me] is None or k - last_k[me] > 4 * every:
            segs[me] += 1
            prev[me] = key
        last_k[me] = k
        idx = [i for i in range(len(cands)) if i != t and cands[i][0] not in many]
        gos = [i for i in range(len(cands)) if i != t and cands[i][0] in many]
        if len(gos) > negatives:
            gos = list(rng.choice(gos, negatives, replace=False))
        pick = [t] + idx + gos
        F = skill_features(space, w, state, me, [cands[i] for i in pick], dyn, still=still)
        X.append(F)
        y.append(np.r_[1, np.zeros(len(pick) - 1)])
        g.append(np.full(len(pick), grp))
        tag.append(np.full(len(pick), w.chunk_at(w.players[me])))
        seg.append(np.full(len(pick), me * 10**6 + segs[me]))
        kinds.append(cands[t][0])
        grp += 1
    if not X:
        return None, stats
    return (np.concatenate(X).astype(np.float32), np.concatenate(y).astype(np.int8), np.concatenate(g),
            np.concatenate(tag), np.concatenate(seg), np.asarray(kinds), _seed_of(path)), stats


def _seed_of(path):
    with _open(path) as fh:
        return int(json.loads(fh.readline()).get("seed", 0))


SESSION_BASE = 10**5  # segment ids of session i start at (SESSION_BASE + i) * 10**7: clear of the bot towers'


def build(sessions, out, sources=("human",), every: int = 4):
    """All sessions under `sessions` -> one npz like skills.build_dataset's. Returns the dict."""
    sessions = Path(sessions)
    paths = sorted(p.parent for p in sessions.glob("*/frames.jsonl.gz"))
    if (sessions / "frames.jsonl.gz").exists():
        paths = [sessions]
    parts, off = [], 0
    total = {}
    kind_n = np.zeros(len(KINDS), int)
    for i, p in enumerate(paths):
        res, stats = collect_session(p, sources, every, rng_seed=i)
        for kk, v in stats.items():
            total[kk] = total.get(kk, 0) + v
        if res is None:
            print(f"  {p.name}: nothing usable (old log format, or no frames from {'/'.join(sources)}) {stats or ''}",
                  flush=True)
            continue
        X, y, g, tag, seg, kinds, seed = res
        n = len(kinds)
        kind_n += np.bincount(kinds, minlength=len(KINDS))
        print(f"  {p.name}: {n} decisions, {stats.get('no_match', 0)} unmatched, "
              f"{stats.get('no_label', 0)} unlabelled", flush=True)
        parts.append((X, y, g + off, tag, np.full(len(y), seed), seg + (SESSION_BASE + i) * 10**7))
        off += n
    if not parts:
        print("no decisions found")
        return None
    d = {k: np.concatenate([p[j] for p in parts])
         for j, k in enumerate(["X", "y", "group", "stage", "seed", "segment"])}
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(out, **d)
    print(f"saved {out}: {off} decisions, {len(d['y'])} rows, {d['X'].shape[1]} features")
    print("labels per kind: " + "  ".join(f"{KINDS[i]} {kind_n[i]}" for i in range(len(KINDS)) if kind_n[i]))
    print("skipped: " + "  ".join(f"{k} {v}" for k, v in sorted(total.items()) if k != "frames"))
    return d


# -- validation on the scripted bot, where the truth is known ---------------------------------
def record_bot(seed: int, root: Path, stages: int = 12, every: int = 4, check_every: int = 40):
    """Bot plays both characters, logged like a session; alongside, what skills.collect_bot
    would have labelled each sampled frame (and some live features, to test sync_full)."""
    from .bot import ScriptedBot
    from .levels import load_level
    from .logger import SessionLogger
    from .skills import bot_choice
    from .world import Action, World

    lv = load_level(seed=seed)
    w = World(lv, seed=seed)
    space = SpotSpace(lv)
    log = SessionLogger(root, lv, seed, "bot", name=f"s{seed}")
    bot = ScriptedBot(w)
    truth, feats = {}, {}
    still = 0
    while bot.stage < stages and bot.stage_frames < 60 * 90:
        state = w.snapshot()
        resets = bot.resets
        acts = [x or Action() for x in bot.act()]
        still = still_update(w, still)
        if w.frame % every == 0 and bot.resets == resets:  # (a restart inside act(): the logged state is stale)
            live = w.snapshot()
            for me in (0, 1):
                ch = bot_choice(bot, w, me)
                cands, dyn = affordances(space, w, live, me)
                t = match_choice(cands, ch)
                truth[(w.frame, me)] = (ch, t)
                if w.frame % check_every == 0:
                    feats[(w.frame, me)] = skill_features(space, w, live, me, cands, dyn, still=still)
        ev = w.step(acts)
        log.frame(state, acts, ["bot", "bot"], 0, ev)
    log.close()
    return log.dir, truth, feats, bot.stage


def validate(seeds, stages: int = 12, tmp=None, every: int = 4):
    import tempfile

    n = len(KINDS)
    conf = np.zeros((n, n + 1), int)  # truth kind x inferred kind (+ none)
    same_cand = np.zeros(n, int)
    feat_ok = feat_n = cand_n_ok = 0
    with tempfile.TemporaryDirectory(dir=tmp) as td:
        for seed in seeds:
            d, truth, feats, stage = record_bot(seed, Path(td), stages, every)
            got = {}
            for f, me, w, space, state, cands, dyn, t, lab, still, k in decisions(d, ("bot",), every):
                got[(f, me)] = (cands[t][0], t)
                if (f, me) in feats:
                    feat_n += 1
                    F = skill_features(space, w, state, me, cands, dyn, still=still)
                    if F.shape == feats[(f, me)].shape:
                        cand_n_ok += 1
                        feat_ok += bool(np.allclose(F, feats[(f, me)], atol=1e-4))
            for key, (ch, t) in truth.items():
                if ch is None or t is None:
                    continue  # collect_bot drops these too
                g = got.get(key)
                conf[ch[0], g[0] if g else n] += 1
                if g and g[1] == t:
                    same_cand[ch[0]] += 1
            print(f"  tower {seed}: reached stage {stage}, {len(truth)} bot decisions", flush=True)
    tot = conf.sum()
    print(f"\nsync check: {cand_n_ok}/{feat_n} same candidate list, {feat_ok}/{feat_n} identical features")
    print("\nrows = what the bot was doing, columns = what the segmenter inferred")
    print(f"{'':>8}" + "".join(f"{k:>7}" for k in KINDS + ["none"]) + f"{'n':>8}{'kind':>7}{'cand':>7}")
    res = {}
    for i, kd in enumerate(KINDS):
        m = conf[i].sum()
        if not m:
            continue
        res[kd] = (int(m), conf[i, i] / m, same_cand[i] / m)
        print(f"{kd:>8}" + "".join(f"{v:>7}" for v in conf[i]) + f"{m:>8}{conf[i, i] / m:>7.2f}{same_cand[i] / m:>7.2f}")
    agree = np.trace(conf[:, :n]) / max(tot, 1)
    print(f"\noverall: same kind {agree:.3f}, same candidate {same_cand.sum() / max(tot, 1):.3f} ({tot} decisions)")
    acts = [K[k] for k in ("grab", "throw", "catch", "lever", "push", "launch", "fly")]
    m = conf[acts].sum()
    print(f"acts only (grab/throw/catch/lever/push/launch/fly): same kind "
          f"{sum(conf[i, i] for i in acts) / max(m, 1):.3f} ({m} decisions)")
    inferred = conf[:, :n].sum(0)
    print("precision (inferred kind was the bot's kind): " + "  ".join(
        f"{KINDS[i]} {conf[i, i] / inferred[i]:.2f}" for i in range(n) if inferred[i]))
    return conf, res


def _seeds(s):
    out = []
    for part in str(s).split(","):
        if "-" in part:
            a, b = part.split("-")
            out += list(range(int(a), int(b) + 1))
        else:
            out.append(int(part))
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="cmd", required=True)
    b = sub.add_parser("build", help="sessions -> skill-level npz (human-controlled frames)")
    b.add_argument("--sessions", default="data/sessions")
    b.add_argument("--out", default="data/skill_human.npz")
    b.add_argument("--source", default="human", help="comma-separated src values to keep")
    b.add_argument("--every", type=int, default=4)
    v = sub.add_parser("validate", help="segment bot play and compare with the bot's own labels")
    v.add_argument("--seeds", default="300-302")
    v.add_argument("--stages", type=int, default=12)
    v.add_argument("--tmp", default=None, help="where to put the temporary logs")
    a = ap.parse_args(argv)
    if a.cmd == "build":
        build(a.sessions, a.out, tuple(a.source.split(",")), a.every)
    else:
        validate(_seeds(a.seeds), a.stages, a.tmp)


if __name__ == "__main__":
    main()
