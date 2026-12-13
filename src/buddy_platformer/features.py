"""Turn a game state into model inputs, always from one character's point of view ("me").

Two views:
  flat_features(...)  -> 1-D float vector: my state, partner, nearby objects, and a
                         tile patch around me (one small int code per tile). For
                         logistic regression / random forest / MLP / GRU.
  tile_patch(...)     -> 2-D int code grid (the same patch), for a CNN.

Everything is relative to "me" so one model can drive either character, and data
from the human playing blue teaches the buddy playing orange.
"""
from __future__ import annotations

import numpy as np

from . import config as C

T = C.TILE
PATCH_UP, PATCH_DOWN, PATCH_SIDE = 8, 4, 9          # rows above / below, cols each side
PATCH_H, PATCH_W = PATCH_UP + PATCH_DOWN + 1, 2 * PATCH_SIDE + 1

# tile codes
EMPTY, SOLID, THIN, MINE, THEIRS, SPIKE, SPRING = 0, 1, 2, 3, 4, 5, 6
BUTTON, BUTTON_ON, LEVER, LEVER_ON, DOOR_LOCKED, DOOR, BRIDGE_OFF, GATE_OPEN = 7, 8, 9, 10, 11, 12, 13, 14
BOX, KEY, PARTNER, MOVER, ME = 15, 16, 17, 18, 19
N_CODES = 20

STATIC = {"#": SOLID, "H": SOLID, "^": SPIKE, "-": THIN, "S": SPRING, "c": THIN}


class StaticMap:
    """Per-level static tile codes, for both points of view (blue and orange)."""

    def __init__(self, level):
        rows, cols = level.rows, level.cols
        base = np.zeros((rows, cols), np.int8)
        blue = np.zeros((rows, cols), np.int8)  # B tiles
        orange = np.zeros((rows, cols), np.int8)
        for r, row in enumerate(level.map):
            for c, ch in enumerate(row):
                if ch in STATIC:
                    base[r, c] = STATIC[ch]
                elif ch == "B":
                    blue[r, c] = 1
                elif ch == "O":
                    orange[r, c] = 1
        self.views = []
        for me in (0, 1):
            g = base.copy()
            g[blue == 1] = MINE if me == 0 else THEIRS
            g[orange == 1] = MINE if me == 1 else THEIRS
            self.views.append(g)
        self.rows, self.cols = rows, cols
        self.chunks = level.chunks


def _box_of(x, y, w, h):
    return int((x + w / 2) // T), int((y + h - 1) // T)


def tile_patch(state: dict, smap: StaticMap, me: int) -> np.ndarray:
    p = state["players"][me]
    pc, pr = _box_of(p["x"], p["y"], C.PLAYER_W, C.PLAYER_H)
    r0, c0 = pr - PATCH_UP, pc - PATCH_SIDE
    out = np.full((PATCH_H, PATCH_W), SOLID, np.int8)  # outside the tower = wall
    g = smap.views[me]
    rr0, rr1 = max(0, r0), min(smap.rows, r0 + PATCH_H)
    cc0, cc1 = max(0, c0), min(smap.cols, c0 + PATCH_W)
    out[rr0 - r0:rr1 - r0, cc0 - c0:cc1 - c0] = g[rr0:rr1, cc0:cc1]

    def put(c, r, code):
        if 0 <= r - r0 < PATCH_H and 0 <= c - c0 < PATCH_W:
            out[r - r0, c - c0] = code

    for r, c, v in state.get("crumble", ()):
        if v < 0:
            put(c, r, EMPTY)
    for s in state["switches"]:
        k = s["kind"]
        if k == "gate":
            put(s["tx"], s["ty"], SOLID if s["solid"] else GATE_OPEN)
        elif k == "bridge":
            put(s["tx"], s["ty"], THIN if s["on"] else BRIDGE_OFF)
        elif k == "button":
            put(s["tx"], s["ty"], BUTTON_ON if s["on"] else BUTTON)
        elif k == "lever":
            put(s["tx"], s["ty"], LEVER_ON if s["on"] else LEVER)
    for tiles in state["locks"].values():
        for c, r in tiles:
            put(c, r, SOLID)
    for t in state["teleporters"]:
        put(t["a"][0], t["a"][1], DOOR_LOCKED if t["locked"] else DOOR)
        put(t["b"][0], t["b"][1], DOOR)
    for pl in state["platforms"]:
        r = int(pl["y"] // T)
        for c in range(int(pl["x"] // T), int((pl["x"] + pl["w"] - 1) // T) + 1):
            put(c, r, MOVER)
    for b in state["boxes"]:
        put(*_box_of(b["x"], b["y"], C.BOX_SIZE, C.BOX_SIZE), BOX)
    for it in state["items"]:
        if it["active"] and it["held_by"] is None:
            put(*_box_of(it["x"], it["y"], C.KEY_W, C.KEY_H), KEY)
    o = state["players"][1 - me]
    put(*_box_of(o["x"], o["y"], C.PLAYER_W, C.PLAYER_H), PARTNER)
    return out


SUPPORTS = ("none", "ground", "partner", "plat", "box")


def _support_kind(s, me):
    if s is None:
        return 0
    if s.startswith("player"):
        return 2
    if s.startswith("plat"):
        return 3
    if s.startswith("box"):
        return 4
    return 1


def _nearest(px, py, pts, k=1):
    """(dx, dy, present) for the k nearest points, scaled to tiles/10."""
    pts = sorted(pts, key=lambda q: (q[0] - px) ** 2 + (q[1] - py) ** 2)[:k]
    out = []
    for q in pts:
        out += [(q[0] - px) / (10 * T), (q[1] - py) / (10 * T), 1.0]
    out += [0.0, 0.0, 0.0] * (k - len(pts))
    return out


def flat_features(state: dict, smap: StaticMap, me: int, prev_action=None) -> np.ndarray:
    """prev_action is accepted but unused on purpose: feeding the last action back in
    makes behaviour cloning copy itself ("keep running right") instead of the situation."""
    p, o = state["players"][me], state["players"][1 - me]
    px, py = p["x"] + C.PLAYER_W / 2, p["y"] + C.PLAYER_H / 2
    ox, oy = o["x"] + C.PLAYER_W / 2, o["y"] + C.PLAYER_H / 2
    sup = [0.0] * len(SUPPORTS)
    sup[_support_kind(p["support"], me)] = 1.0
    me_on_o = 1.0 if p["support"] == f"player{1 - me}" else 0.0
    o_on_me = 1.0 if o["support"] == f"player{me}" else 0.0
    ck = smap.chunks[p["chunk"]]
    span = max(1, ck["bottom"] - ck["top"] + 1)
    progress = (ck["bottom"] + 1 - (p["y"] + C.PLAYER_H) / T) / span
    f = [
        p["vx"] / 2, p["vy"] / 5, p["kb_vx"] / 3, float(p["on_ground"]), float(p["facing"]),
        1.0 if p["holding"] else 0.0, 1.0 if p["punch_cd"] else 0.0, float(p["jump_rising"]),
        1.0 if p["coyote"] else 0.0, min(1.0, p["tele_charge"] / C.TELEPORT_FRAMES), float(p["tele_lock"]),
        *sup,
        (ox - px) / (10 * T), (oy - py) / (10 * T), o["vx"] / 2, o["vy"] / 5, float(o["on_ground"]),
        1.0 if o["holding"] else 0.0, me_on_o, o_on_me, float(o["facing"]),
        progress, 1.0 if ck["kind"] == "puzzle" else 0.0,
    ]
    keys = [(it["x"] + C.KEY_W / 2, it["y"] + C.KEY_H / 2) for it in state["items"]
            if it["active"] and it["held_by"] is None]
    boxes = [(b["x"] + 8, b["y"] + 8) for b in state["boxes"]]
    buttons = [(s["tx"] * T + 8, s["ty"] * T + 14) for s in state["switches"] if s["kind"] == "button"]
    levers = [(s["tx"] * T + 8, s["ty"] * T + 8) for s in state["switches"] if s["kind"] == "lever"]
    doors = [(t["a"][0] * T + 8, t["a"][1] * T) for t in state["teleporters"]]
    locks = [(c * T + 8, r * T + 8) for tiles in state["locks"].values() for c, r in tiles]
    gates = [(s["tx"] * T + 8, s["ty"] * T + 8) for s in state["switches"] if s["kind"] == "gate"]
    f += _nearest(px, py, keys) + _nearest(px, py, boxes) + _nearest(px, py, buttons, 2)
    f += _nearest(px, py, levers) + _nearest(px, py, doors) + _nearest(px, py, locks) + _nearest(px, py, gates)
    plats = sorted(state["platforms"], key=lambda q: abs(q["y"] - py) + abs(q["x"] - px))[:2]
    for q in plats:
        f += [(q["x"] + q["w"] / 2 - px) / (10 * T), (q["y"] - py) / (10 * T), q["dx"], q["dy"], 1.0]
    f += [0.0] * 5 * (2 - len(plats))
    # a wave is how the two talk: how recently each one waved (1 = this frame, fading over ~1 s)
    f += [float(np.exp(-o.get("wave_t", 10 ** 6) / 60)), float(np.exp(-p.get("wave_t", 10 ** 6) / 60))]
    patch = tile_patch(state, smap, me)
    return np.concatenate([np.asarray(f, np.float32), patch.reshape(-1).astype(np.float32)])


def action_targets(a) -> tuple[int, int, int]:
    """Action list [left, right, jump, punch] -> (move in {0:left,1:none,2:right}, jump, punch)."""
    left, right, jump, punch = a
    move = 1 + int(right and not left) - int(left and not right)
    return move, int(jump), int(punch)


def targets_to_action(move: int, jump: int, punch: int):
    from .world import Action

    return Action(left=move == 0, right=move == 2, jump=bool(jump), punch=bool(punch))
