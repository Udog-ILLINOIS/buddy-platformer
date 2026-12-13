"""Pixel art, drawn in code. Draws the world onto a small logical surface; play.py scales
it up to the window and the renderer adds the text (HUD, labels, bubbles) on top.

`Renderer` is the classic look. Other art directions (styles.py) subclass it and override
the palette and the draw_* / tile_* / ui_* pieces:  make_renderer(world, "cozy").

Juice (dust, squash and stretch, shake, hit-stop, key trail, switch sparks, the buddy's
intent flag) lives here and works in every style. It is rendering only: it reads the world,
never writes to it, and finds its events by comparing the world with the previous frame, so
play.py, the headless Recorder and replays all get the same effects with no sim changes."""
from __future__ import annotations

import math
import random

import pygame

from . import config as C
from .world import ONEWAY_H, Teleporter, World

T = C.TILE
BG = (22, 24, 38)
BG_FAR = (28, 31, 48)
OUTSIDE = (12, 13, 22)
SOLID = (88, 96, 122)
SOLID_TOP = (128, 138, 168)
THIN = (150, 160, 190)
THIN_SHADE = (92, 100, 128)
SPIKE = (210, 214, 226)
BOX = (150, 104, 62)
BOX_EDGE = (98, 64, 36)
PLATFORM = (150, 128, 210)
FLAG = (240, 240, 240)
KEY = (246, 204, 72)
KEY_DARK = (170, 128, 30)
WIRE = {"red": (222, 72, 72), "green": (84, 196, 104), "yellow": (236, 200, 70)}
PLAYER = [(72, 176, 230), (244, 146, 64)]
SKIN = [(236, 214, 190), (226, 196, 164)]
TELE = (120, 220, 230)
SPRING = (120, 230, 140)
SPRING_DARK = (60, 140, 80)
CRUMBLE = (196, 160, 120)
CRUMBLE_SHADE = (120, 92, 66)

STYLES = ("classic", "cozy", "neon", "paper")


def dim(c, k=0.45):
    return tuple(int(v * k) for v in c)


def mix(a, b, k):
    return tuple(int(a[i] + (b[i] - a[i]) * k) for i in range(3))


def h2(a: int, b: int, c: int = 0) -> int:
    """Small deterministic hash for per-tile variation (no global random state)."""
    n = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791)
    n = (n ^ (n >> 13)) * 1274126177
    return (n ^ (n >> 16)) & 0x7FFFFFFF


# ------------------------------------------------------------------ tiny pixel font
# 3x5 glyphs, 15 bits each, row by row. Used for in-world labels and the arcade UI.
_GLYPHS = {
    "A": "010101111101101", "B": "110101110101110", "C": "011100100100011", "D": "110101101101110",
    "E": "111100110100111", "F": "111100110100100", "G": "011100101101011", "H": "101101111101101",
    "I": "111010010010111", "J": "001001001101010", "K": "101101110101101", "L": "100100100100111",
    "M": "101111111101101", "N": "110101101101101", "O": "010101101101010", "P": "110101110100100",
    "Q": "010101101110011", "R": "110101110101101", "S": "011100010001110", "T": "111010010010010",
    "U": "101101101101111", "V": "101101101101010", "W": "101101101111101", "X": "101101010101101",
    "Y": "101101010010010", "Z": "111001010100111",
    "0": "111101101101111", "1": "010110010010111", "2": "110001010100111", "3": "110001010001110",
    "4": "101101111001001", "5": "111100110001110", "6": "011100111101111", "7": "111001010010010",
    "8": "111101111101111", "9": "111101111001110",
    " ": "000000000000000", ".": "000000000000010", ",": "000000000010100", ":": "000010000010000",
    "!": "010010010000010", "?": "110001010000010", "-": "000000111000000", "(": "001010010010001",
    ")": "100010010010100", "/": "001001010100100", "'": "010010000000000", "+": "000010111010000",
    "=": "000111000111000", "%": "101001010100101", ">": "100010001010100", "<": "001010100010001",
}
_pix_cache: dict = {}


def pix_width(text: str, scale: int = 1) -> int:
    return max(0, len(text) * 4 - 1) * scale


def pix_text(surf, text: str, x: int, y: int, col, scale: int = 1) -> int:
    """Draw `text` in the 3x5 pixel font (upper case only). Returns its width."""
    text = text.upper()
    key = (text, tuple(col), scale)
    img = _pix_cache.get(key)
    if img is None:
        img = pygame.Surface((max(1, pix_width(text)), 5), pygame.SRCALPHA)
        for i, ch in enumerate(text):
            bits = _GLYPHS.get(ch, _GLYPHS["?"])
            for k, b in enumerate(bits):
                if b == "1":
                    img.set_at((i * 4 + k % 3, k // 3), col)
        if scale != 1:
            img = pygame.transform.scale(img, (img.get_width() * scale, 5 * scale))
        if len(_pix_cache) > 600:
            _pix_cache.clear()
        _pix_cache[key] = img
    surf.blit(img, (x, y))
    return img.get_width()


class Renderer:
    NAME = "classic"
    ALPHA_WORLD = False  # styles that paint a full-view backdrop keep the world layer see-through

    BG, BG_FAR, OUTSIDE = BG, BG_FAR, OUTSIDE
    SOLID, SOLID_TOP, THIN, THIN_SHADE, SPIKE = SOLID, SOLID_TOP, THIN, THIN_SHADE, SPIKE
    BOX, BOX_EDGE, PLATFORM = BOX, BOX_EDGE, PLATFORM
    KEY, KEY_DARK, WIRE, PLAYER, SKIN = KEY, KEY_DARK, WIRE, PLAYER, SKIN
    TELE, SPRING, SPRING_DARK, CRUMBLE, CRUMBLE_SHADE = TELE, SPRING, SPRING_DARK, CRUMBLE, CRUMBLE_SHADE
    DOOR_DARK = (16, 18, 30)
    EYE = (25, 25, 35)
    AIM = (255, 226, 120)
    ARROW_EDGE = (240, 240, 240)
    PAL = (90, 200, 105)      # the green pal's body colour
    # juice colours
    DUST = (176, 182, 204)
    SPARK = (255, 244, 200)
    TRAIL = (255, 226, 120)
    LABEL_BG = (16, 18, 30)
    LABEL_FG = (236, 238, 246)

    def __init__(self, world: World, juice: bool = True):
        self.surf = pygame.Surface((C.VIEW_W, C.VIEW_H))
        self.world_surf = pygame.Surface((world.cols * T, C.VIEW_H), pygame.SRCALPHA if self.ALPHA_WORLD else 0)
        self.ox = (C.VIEW_W - world.cols * T) // 2  # level is centered in the view
        self.world_h = world.rows * T
        self.cam_y = 0.0
        self.tint = {}  # player id -> body colour override (the green pal)
        self.walk = [0.0, 0.0]   # distance walked, drives the leg animation
        self.last_x = [None, None]
        # juice state (render side only)
        self.juice = juice
        self.intent = None       # (player id, buddy object): whose target to flag
        self.bond = None         # 0..1: how the buddy sees you (mirror); drawn as a thread between you
        self.hitstop = 0         # frames the play loop should hold the picture (see take_hitstop)
        self.parts: list = []    # particles: [x, y, vx, vy, life, life0, colour, size, gravity, kind]
        self.shake_t = 0
        self.shake_amp = 0
        self.squash = {}         # player id -> (frames left, +1 landed / -1 jumped)
        self.mood = {}           # player id -> (mood: +1 heart / -1 cloud / 0, frame it changed)
        self._prev = None
        self._ticked = None
        self._rng = random.Random(1234)  # private: never touches the sim's randomness
        self._sprite = pygame.Surface((40, 40), pygame.SRCALPHA)
        self._fonts = None
        from .life import Life

        self.life = Life()       # emotes, idle looks, waving, high fives (life.py)

    def follow(self, world: World, pid: int, snap: bool = False) -> None:
        """Keep your character in view (centred, a bit low: the way up is above you)."""
        self.life.human = pid
        self.tick(world)
        p = world.players[pid]
        py = p.y + p.h / 2
        # you, always (a little room above you: that's where you're going)
        target = py - C.VIEW_H * 0.6
        target = max(0.0, min(target, self.world_h - C.VIEW_H))
        self.cam_y = target if snap else self.cam_y + (target - self.cam_y) * 0.2

    def to_screen(self, x: float, y: float):
        return x + self.ox, y - round(self.cam_y)

    def body_colour(self, pid: int):
        return self.tint.get(pid, self.PLAYER[pid])

    # ------------------------------------------------------------------ juice
    def take_hitstop(self) -> bool:
        """play.py: True = hold this picture for a frame (a punch just landed)."""
        if self.hitstop > 0:
            self.hitstop -= 1
            return True
        return False

    def emit(self, x, y, n, col, speed=1.0, life=16, size=1, grav=0.04, up=0.0, spread=math.pi, kind="dot"):
        r = self._rng
        if len(self.parts) > 400:
            return
        for _ in range(n):
            a = -math.pi / 2 + r.uniform(-spread, spread)
            v = speed * r.uniform(0.4, 1.0)
            self.parts.append([x + r.uniform(-1, 1), y + r.uniform(-1, 1), math.cos(a) * v, math.sin(a) * v - up,
                               life + r.randint(-3, 3), life, col, size, grav, kind])

    def ring(self, x, y, col, life=12):
        self.parts.append([x, y, 0.0, 0.0, life, life, col, 1, 0.0, "ring"])

    def shake(self, frames: int, amp: int) -> None:
        self.shake_t, self.shake_amp = max(self.shake_t, frames), max(self.shake_amp, amp)

    def _snap(self, world):
        return {
            "frame": world.frame,
            "players": [(p.x, p.y, p.vy, p.on_ground, p.punch_timer, p.kb_vx) for p in world.players],
            "boxes": {b.key: b.kb_vx for b in world.boxes},
            "items": {it.key: (it.held_by, it.on_ground, it.active) for it in world.items},
            "switches": [(s.on, s.solid) for s in world.switches],
            "locks": set(world.lock_at),
            "doors": [tp.locked for tp in world.teleporters],
            "crumble": {k for k, v in world.crumble.items() if v < 0},
        }

    def tick(self, world: World) -> None:
        """Once per simulated frame: move particles and spot what just happened."""
        self.life.tick(world, self)
        if not self.juice or self._ticked == world.frame:
            return
        q, now = self._prev, self._snap(world)
        self._prev, self._ticked = now, world.frame
        for pt in self.parts:
            pt[0] += pt[2]
            pt[1] += pt[3]
            pt[3] += pt[8]
            pt[4] -= 1
        self.parts = [pt for pt in self.parts if pt[4] > 0]
        if self.shake_t:
            self.shake_t -= 1
            if not self.shake_t:
                self.shake_amp = 0
        for k in list(self.squash):
            t, kind = self.squash[k]
            if t <= 1:
                del self.squash[k]
            else:
                self.squash[k] = (t - 1, kind)
        if q is None or now["frame"] != q["frame"] + 1 or len(q["switches"]) != len(now["switches"]):
            return  # first frame, a reset or a jump in time: nothing to compare with
        cam = self.cam_y
        for p in world.players:
            x0, y0, vy0, ground0, punch0, _ = q["players"][p.id]
            cx, feet = p.x + p.w / 2, p.y + p.h
            if abs(p.x - x0) + abs(p.y - y0) > 3 * T:  # teleported or sent back to the start
                self.emit(x0 + p.w / 2, y0 + p.h / 2, 10, self.TELE, 1.4, 18, grav=0.0)
                self.emit(cx, p.y + p.h / 2, 10, self.TELE, 1.4, 18, grav=0.0)
                self.ring(cx, p.y + p.h / 2, self.TELE)
                continue
            if p.on_ground and not ground0 and vy0 > 1.2:
                self.on_land(p, cx, feet, vy0)
            elif not p.on_ground and ground0 and p.vy < -1.5:
                self.on_jump(p, cx, feet)
            if p.vy < -4.6 and vy0 > -4.6:  # launched: a punch, a spring or spikes
                self.emit(cx, feet, 8, self.SPARK, 1.6, 16, up=0.3)
            if p.punch_timer > punch0:
                fx = cx + p.facing * (p.w / 2 + 6)
                hit = None
                for t in [world.players[1 - p.id]] + world.boxes:
                    old = q["players"][t.id][5] if t.kind == "player" else q["boxes"].get(t.key, 0.0)
                    if abs(t.kb_vx - old) > 0.8 and t.kb_vx * p.facing > 0 and abs(t.x - p.x) < 3 * T:
                        hit = t
                if hit is not None:
                    self.on_punch_hit(p, hit)
                else:
                    self.emit(fx, p.y + 7, 3, self.SPARK, 0.8, 8, grav=0.0)
        for it in world.items:
            held0, ground0, active0 = q["items"].get(it.key, (None, True, True))
            ix, iy = it.x + it.w / 2, it.y + it.h / 2
            if not it.active:
                if active0:
                    self.emit(ix, iy, 14, self.KEY, 1.8, 22)
                continue
            if it.held_by is not None and held0 is None:
                self.emit(ix, iy, 7, self.KEY, 1.2, 14, grav=0.0)
                self.ring(ix, iy, self.KEY, 9)
                if not ground0:  # caught out of the air
                    self.hitstop = max(self.hitstop, 2)
            elif it.held_by is None and held0 is not None:
                self.emit(ix, iy, 5, self.SPARK, 1.0, 10, grav=0.0)
            if it.held_by is None and not it.on_ground and abs(it.kb_vx) + abs(it.vy) > 1.0:
                self.parts.append([ix, iy, 0.0, 0.0, 14, 14, self.TRAIL, 2, 0.0, "trail"])
                if world.frame % 3 == 0:
                    self.emit(ix, iy, 1, self.KEY, 0.5, 12, grav=0.03)
        for s, (on0, solid0) in zip(world.switches, q["switches"]):
            if s.on == on0 and s.solid == solid0:
                continue
            if abs(s.ty * T - cam - C.VIEW_H / 2) > C.VIEW_H:
                continue
            col = self.WIRE[s.color]
            x, y = s.tx * T + T / 2, s.ty * T + T / 2
            if s.kind == "button":
                self.emit(x, y + 5, 6, col, 1.2, 14, up=0.6, spread=1.0)
                self.ring(x, y + 5, col, 10)
            elif s.kind == "lever":
                self.emit(x + (5 if s.on else -5), y - 4, 8, col, 1.4, 16)
                self.ring(x, y, col, 12)
                self.shake(3, 1)
            elif s.kind == "gate" and s.solid != solid0:
                for k in range(4):
                    self.emit(x, s.ty * T + 2 + k * 4, 2, col, 0.7, 14, grav=0.0)
            elif s.kind == "bridge" and s.on != on0:
                self.emit(x, s.ty * T + 2, 2, col, 0.6, 12, grav=0.02 if s.on else 0.06)
        for (c, r) in q["locks"] - now["locks"]:
            self.emit(c * T + 8, r * T + 8, 10, self.KEY, 1.8, 22)
            self.ring(c * T + 8, r * T + 8, self.KEY, 14)
            self.shake(5, 2)
        for tp, locked0 in zip(world.teleporters, q["doors"]):
            if locked0 and not tp.locked:
                for end in (tp.a, tp.b):
                    rx, ry, rw, rh = Teleporter.door_rect(end)
                    self.emit(rx + rw / 2, ry + rh / 2, 12, self.KEY, 1.8, 22)
                    self.ring(rx + rw / 2, ry + rh / 2, self.KEY, 14)
                self.shake(5, 2)
        for (r, c) in now["crumble"] - q["crumble"]:
            self.emit(c * T + 8, r * T + 2, 7, self.CRUMBLE, 0.9, 22, grav=0.12, spread=1.2)

    def on_land(self, p, cx, feet, speed) -> None:
        n = 3 if speed < 3 else 6
        for side in (-1, 1):
            for _ in range(n // 2 + 1):
                self.parts.append([cx + side * 3, feet - 1, side * self._rng.uniform(0.3, 1.0),
                                   -self._rng.uniform(0.1, 0.5), 12, 12, self.DUST, 2 if speed > 3 else 1, 0.02, "dust"])
        self.squash[p.id] = (7, 1)

    def on_jump(self, p, cx, feet) -> None:
        self.emit(cx, feet - 1, 3, self.DUST, 0.6, 10, grav=0.03, spread=1.3, kind="dust")
        self.squash[p.id] = (7, -1)

    def on_punch_hit(self, p, target) -> None:
        x, y = target.x + target.w / 2 - p.facing * target.w / 2, target.y + target.h / 2
        self.emit(x, y, 10, self.SPARK, 2.2, 14, grav=0.0)
        self.parts.append([x, y, 0.0, 0.0, 6, 6, self.SPARK, 1, 0.0, "star"])
        self.ring(x, y, self.body_colour(p.id), 10)
        self.shake(6, 3 if target.kind == "player" else 2)
        self.hitstop = max(self.hitstop, 3)

    def draw_particle(self, s, kind, x, y, k, col, size) -> None:
        """k: 1 = just born, 0 = about to vanish."""
        if kind == "ring":
            r = round(2 + (1 - k) * 9)
            pygame.draw.rect(s, mix(self.BG, col, 0.35 + 0.65 * k), (x - r, y - r, 2 * r + 1, 2 * r + 1), 1)
        elif kind == "star":
            n = round(4 + (1 - k) * 5)
            pygame.draw.line(s, col, (x - n, y), (x + n, y))
            pygame.draw.line(s, col, (x, y - n), (x, y + n))
        elif kind == "trail":
            sz = 2 if k > 0.5 else 1
            pygame.draw.rect(s, mix(self.BG, col, 0.25 + 0.6 * k), (x, y, sz, sz))
        elif kind == "confetti":  # a little paper square, flipping as it falls
            flip = (round(k * 40) + x) % 4
            s.fill(col if flip < 2 else dim(col, 0.7), (x, y, 2 if flip % 2 else 1, 1 if flip % 2 else 2))
        else:
            sz = size if k > 0.35 else 1
            pygame.draw.rect(s, col if k > 0.5 else mix(self.BG, col, 0.6), (x, y, sz, sz))

    def draw_particles(self, s, cy) -> None:
        for x, y, _, _, life, life0, col, size, _, kind in self.parts:
            sy = y - cy
            if -12 < sy < C.VIEW_H + 12:
                self.draw_particle(s, kind, round(x), round(sy), max(0.0, min(1.0, life / life0)), col, size)

    def intent_target(self, world: World):
        """(x, y, label) in world pixels: the spot the flagged buddy is heading to."""
        if not self.intent:
            return None
        pid, obj = self.intent
        try:
            o = world.players[1 - pid]
            head = (o.x + o.w / 2, o.y, "head")
            cur = getattr(obj, "cur", None)
            if cur is not None:  # SkillBuddy: (kind, col, row, ref, spec)
                label = getattr(obj, "say_text", "") or ""
                if label == "head":
                    return head
                return ((cur[1] + 0.5) * T, (cur[2] + 1) * T, label)
            tgt = getattr(obj, "target", None)
            if tgt is not None:  # GoalBuddy: (kind, col, row, ref); kind 2 = partner's head
                if tgt[0] == 2:
                    return head
                return ((tgt[1] + 0.5) * T, (tgt[2] + 1) * T, "")
            bot = getattr(obj, "bot", obj)  # ScriptedBuddy / ScriptedBot: its navigator's next waypoint
            act = (getattr(bot, "actions", None) or {}).get(pid)
            nav = getattr(act, "nav", None) or (getattr(bot, "navs", None) or {}).get(pid)
            if nav is None or nav.idx >= len(nav.targets):
                return None
            t = nav.targets[nav.idx]
            label = getattr(act, "kind", "") or ""
            if t.head_of is not None:
                return head
            if t.plat is not None:
                pl = next(pl for pl in world.platforms if pl.id == t.plat)
                return (pl.x + pl.w / 2, pl.y, label)
            return ((t.col + 0.5) * T, (t.row + 1) * T, label)
        except (TypeError, IndexError, AttributeError, StopIteration):
            return None

    def draw_flag(self, s, x, y, col, fr) -> None:
        """A small pennant planted at (x, y)."""
        pygame.draw.rect(s, self.LABEL_BG, (x - 1, y - 11, 3, 12))
        pygame.draw.rect(s, self.LABEL_FG, (x, y - 10, 1, 10))
        wave = (fr // 8) % 2
        pygame.draw.polygon(s, col, [(x + 1, y - 10), (x + 6, y - 8 + wave), (x + 1, y - 6)])

    def draw_bond(self, s, world, cy: int, fr: int) -> None:
        """A thread between the two of you when close: warm and whole when the buddy sees you as a
        friend, thin and frayed (gaps) when as a rival. It is the mirror's opinion, made visible."""
        a, b = world.players
        ax, ay = a.x + a.w / 2, a.y + a.h / 2 - 2 - cy
        bx, by = b.x + b.w / 2, b.y + b.h / 2 - 2 - cy
        d = math.hypot(bx - ax, by - ay)
        if d < 10 or d > 11 * T:
            return
        f = min(1.0, max(0.0, self.bond))
        warm, cold = (255, 206, 110), (176, 192, 226)
        col = tuple(round(c0 + (c1 - c0) * f) for c0, c1 in zip(cold, warm))
        sag = min(7.0, 2 + d * 0.04)
        n = max(6, int(d // 3))
        gap = 0 if f >= 0.6 else (1 if f >= 0.4 else 3)  # frays as it cools
        thick = 2 if f >= 0.75 else 1
        for k in range(n + 1):
            if gap and (k % (gap + 2)) >= 2:
                continue
            t = k / n
            x = ax + (bx - ax) * t
            y = ay + (by - ay) * t + sag * 4 * t * (1 - t) + (math.sin(fr / 20 + t * 6) if f < 0.4 else 0)
            s.fill(col, (round(x), round(y), thick, thick))

    def draw_intent_dot(self, s, x, y, col) -> None:
        pygame.draw.rect(s, col, (x, y, 1, 1))

    def draw_intent(self, s, world, cy, fr) -> None:
        tgt = self.intent_target(world)
        if tgt is None:
            return
        pid = self.intent[0]
        p = world.players[pid]
        col = self.body_colour(pid)
        tx, ty, label = round(tgt[0]), round(tgt[1]) - cy, tgt[2]
        px, py = p.x + p.w / 2, p.y + p.h / 2 - cy
        dist = math.hypot(tx - px, ty - 6 - py)
        if dist > 14:  # dotted line from the buddy to its flag
            n = int(dist // 6)
            for i in range(1, n):
                k = (i + (fr // 6) % 2 * 0.5) / n
                self.draw_intent_dot(s, round(px + (tx - px) * k), round(py + (ty - 6 - py) * k), col)
        here = abs(tx - px) < 9 and abs(ty - (p.y + p.h - cy)) < 12  # already standing on it
        if -4 < ty < C.VIEW_H + 12 and not here:
            self.draw_flag(s, tx, ty, col, fr)
        if label and -8 < p.y - cy < C.VIEW_H:  # a word above its head: what it is trying to do
            w = pix_width(label)
            bx = max(1, min(round(p.x + p.w / 2 - w / 2) - 2, s.get_width() - w - 5))
            by = max(1, round(p.y) - cy - (28 if p.holding else 21))  # above the name tag
            pygame.draw.rect(s, self.LABEL_BG, (bx, by, w + 4, 9))
            pygame.draw.rect(s, col, (bx, by, w + 4, 9), 1)
            pix_text(s, label, bx + 2, by + 2, self.LABEL_FG)

    # ----------------------------------------------------------------- pieces
    def draw_person(self, s, p, x: int, y: int, frame: int) -> None:
        col, skin = self.body_colour(p.id), self.SKIN[p.id]
        dark = dim(col, 0.6)
        f = p.facing
        pose, step, bob = self.pose(p, frame)

        # legs (y+11..y+15)
        if pose == "jump":
            pygame.draw.rect(s, dark, (x + 3, y + 11, 2, 3))
            pygame.draw.rect(s, dark, (x + 7, y + 12, 2, 3))
        elif pose == "walk":
            a, b = [(0, 2), (1, 1), (2, 0), (1, 1)][step]
            pygame.draw.rect(s, dark, (x + 2 + a, y + 11, 2, 5))
            pygame.draw.rect(s, dark, (x + 8 - b, y + 11, 2, 5))
        else:
            pygame.draw.rect(s, dark, (x + 3, y + 11, 2, 5))
            pygame.draw.rect(s, dark, (x + 7, y + 11, 2, 5))
        # body
        pygame.draw.rect(s, col, (x + 3, y + 5 + bob, 6, 7 - bob))
        # arms
        if p.punch_timer:
            ax = x + 9 if f > 0 else x - 3
            pygame.draw.rect(s, col, (ax, y + 6, 6, 2))
            pygame.draw.rect(s, skin, (ax + (4 if f > 0 else -1), y + 5, 3, 4))
        elif pose == "jump" or p.holding:
            pygame.draw.rect(s, col, (x + 1, y + 2, 2, 5))
            pygame.draw.rect(s, col, (x + 9, y + 2, 2, 5))
        else:
            swing = [0, 1, 0, -1][step] if pose == "walk" else 0
            pygame.draw.rect(s, col, (x + 1, y + 6 + bob + swing, 2, 4))
            pygame.draw.rect(s, col, (x + 9, y + 6 + bob - swing, 2, 4))
        # head
        pygame.draw.rect(s, skin, (x + 3, y + bob, 6, 5))
        pygame.draw.rect(s, dim(col, 0.8), (x + 3, y + bob, 6, 2))  # hair/cap
        ex = x + (7 if f > 0 else 4)
        pygame.draw.rect(s, self.EYE, (ex, y + 2 + bob, 1, 2))

    def pose(self, p, frame: int):
        """(pose, walk step 0-3, idle bob 0/1)"""
        if not p.on_ground:
            pose = "jump"
        elif abs(p.vx) > 0.1:
            pose = "walk"
        else:
            pose = "idle"
        return pose, int(self.walk[p.id] / 5) % 4, 1 if pose == "idle" and (frame // 30) % 2 else 0

    def place_person(self, s, p, cy: int, frame: int) -> None:
        """Draw a character, squashed or stretched for a few frames after landing / jumping."""
        w = getattr(self, "_world", None)
        f = self.life.facing(w, p, frame) if w is not None else None
        if f is not None and f != p.facing:  # (a copy: the simulation's player is never touched)
            import copy

            p = copy.copy(p)
            p.facing = f
        x, y = round(p.x), round(p.y) - cy
        sq = self.squash.get(p.id) if self.juice else None
        stomped = getattr(p, "stomped", 0)
        if sq is None and not stomped:
            self.draw_person(s, p, x, y, frame)
            return
        k = sq[0] / 7 * sq[1] if sq else 0.0  # +: squash (wide, short), -: stretch (thin, tall)
        if stomped:  # stomped flat by the partner (social rules), springing back at the end
            k = max(k, 1.6 * min(1.0, stomped / 8))
        sx, sy = 1 + 0.28 * k, 1 - 0.28 * k
        sp = self._sprite
        sp.fill((0, 0, 0, 0))
        self.draw_person(sp, p, 14, 18, frame)
        w, h = max(1, round(40 * sx)), max(1, round(40 * sy))
        img = pygame.transform.scale(sp, (w, h))
        s.blit(img, (round(x + 6 - 20 * sx), round(y + 16 - 34 * sy)))

    def draw_offscreen_arrow(self, s, p, pts) -> None:
        pygame.draw.polygon(s, self.body_colour(p.id), pts)
        pygame.draw.polygon(s, self.ARROW_EDGE, pts, 1)

    def draw_aim(self, s, world, it, cy, fr) -> None:
        """While carrying the key: a dotted arc shows where a punch would throw it, when
        the throw can reach your partner (otherwise a punch only drops it at your feet)."""
        if fr % 4 == 0 or not hasattr(self, "_aim"):
            self._aim = world.aim_throw(world.players[it.held_by], it)
        if self._aim is None:
            return
        vx, vy = self._aim
        x, y = it.x + it.w / 2, it.y + it.h / 2
        for f in range(1, 90):
            vy = min(vy + C.GRAVITY, C.MAX_FALL)
            x, y = x + vx, y + vy
            if f % 5 == (fr // 3) % 5:
                pygame.draw.rect(s, self.AIM, (round(x), round(y - cy), 2, 2))
            o = world.players[1 - it.held_by]
            if o.x <= x <= o.x + o.w and o.y <= y <= o.y + o.h:
                break

    def draw_key(self, s, x, y) -> None:
        x, y = round(x), round(y)
        pygame.draw.rect(s, self.KEY, (x, y + 1, 4, 4))
        pygame.draw.rect(s, self.KEY_DARK, (x + 1, y + 2, 2, 2))
        pygame.draw.rect(s, self.KEY, (x + 4, y + 2, 6, 2))
        pygame.draw.rect(s, self.KEY, (x + 7, y + 4, 1, 2))
        pygame.draw.rect(s, self.KEY, (x + 9, y + 4, 1, 2))

    def draw_berry(self, s, x: int, y: int, frame: int, bob: bool = True) -> None:
        """An energy: a glowing spark floating just above head height (x, y = its tile's corner)."""
        if bob:
            y += round(1.5 * math.sin(frame / 14 + x))
        cx, cy = x + 8, y + 7
        glow = 5 + (frame // 8) % 2
        halo = pygame.Surface((2 * glow + 1, 2 * glow + 1), pygame.SRCALPHA)
        pygame.draw.circle(halo, (255, 236, 120, 70), (glow, glow), glow)
        s.blit(halo, (cx - glow, cy - glow))
        pygame.draw.circle(s, (240, 170, 40), (cx, cy), 3)
        pygame.draw.circle(s, (255, 230, 110), (cx, cy), 2)
        # a little lightning bolt
        s.fill((255, 255, 230), (cx, cy - 2, 1, 2))
        s.fill((255, 255, 230), (cx - 1, cy, 2, 1))
        s.fill((255, 255, 230), (cx - 1, cy + 1, 1, 1))

    def draw_mood(self, s, world, p, cy: int, frame: int) -> None:
        """How this character has been treated by the other: a heart, a grumpy cloud, or nothing.
        Pops for a moment whenever it changes."""
        soc = getattr(world, "social", None)
        if soc is None:
            return
        t = soc.treatment(of=p.id, by=1 - p.id)
        mood = 1 if t >= 0.3 else -1 if t <= -0.3 else 0
        old = self.mood.get(p.id, (0, -999))
        if mood != old[0]:
            old = self.mood[p.id] = (mood, frame)
        age = frame - old[1]
        if mood == 0 or age < 0 or age > 150:
            return
        if any(e[0] == p.id and frame >= e[2] for e in self.life.emotes):
            return  # a reaction (life.py) is showing over this head right now
        pop = max(0, 8 - age) // 2  # grows out of the head for a few frames
        x = round(p.x + p.w / 2)
        y = round(p.y) - cy - 14 - (7 if p.holding else 0) - pop + round(math.sin(frame / 16 + p.id))
        if y < -8 or y > C.VIEW_H:
            return
        big = 1 if age < 8 else 0
        if mood > 0:
            col, hi = (238, 70, 104), (255, 170, 190)
            r = 2 + big
            pygame.draw.circle(s, col, (x - r + 1, y), r)
            pygame.draw.circle(s, col, (x + r - 1, y), r)
            pygame.draw.polygon(s, col, [(x - 2 * r + 1, y + 1), (x + 2 * r - 1, y + 1), (x, y + 2 * r + 2)])
            s.fill(hi, (x - r, y - 1, 1, 1))
        else:
            col, dark = (118, 122, 140), (70, 74, 92)
            pygame.draw.circle(s, col, (x - 3, y + 1), 3 + big)
            pygame.draw.circle(s, col, (x + 1, y - 1), 3 + big)
            pygame.draw.circle(s, col, (x + 4, y + 1), 2 + big)
            s.fill(col, (x - 4, y + 1, 9, 3))
            s.fill(dark, (x - 3, y, 2, 1))   # frowning brows
            s.fill(dark, (x + 1, y, 2, 1))
            if (frame // 10) % 3 == 0:        # a little rain
                s.fill((120, 170, 230), (x - 2, y + 5, 1, 2))
                s.fill((120, 170, 230), (x + 2, y + 6, 1, 2))

    def draw_energy(self, s, world, p, cy: int) -> None:
        """A small energy bar under the feet (social rules): green, amber, red when tired."""
        if not getattr(world, "social_rules", False):
            return
        x, y = round(p.x + p.w / 2) - 7, round(p.y + p.h) - cy + 2
        if y < 0 or y > C.VIEW_H:
            return
        e = max(0.0, min(1.0, p.energy / C.ENERGY_MAX))
        col = (110, 200, 90) if p.energy >= 60 else (235, 180, 60) if p.energy >= C.ENERGY_TIRED else (220, 70, 60)
        s.fill((30, 28, 36), (x - 1, y - 1, 16, 4))
        s.fill(col, (x, y, round(14 * e), 2))

    def draw_chute(self, s, ch, cy: int, frame: int) -> None:
        """A wooden trapdoor with a bobbing down-arrow: stand on it to drop back into the room below."""
        c, r = ch["at"]
        x, y = c * T, (r + 1) * T - cy
        if y < -2 * T or y > C.VIEW_H + T:
            return
        wood, dark, glow = (150, 100, 60), (90, 58, 34), (255, 222, 140)
        pygame.draw.rect(s, dark, (x + 1, y - 3, T - 2, 4))
        pygame.draw.rect(s, wood, (x + 2, y - 2, T - 4, 2))
        bob = int(2 * math.sin(frame / 12))
        ax, ay = x + T // 2, y - 12 + bob
        pygame.draw.polygon(s, glow, [(ax - 4, ay), (ax + 4, ay), (ax, ay + 5)])
        pygame.draw.rect(s, glow, (ax - 1, ay - 5, 3, 5))

    def draw_solo_mark(self, s, r, cy, charge):
        """The solo door (v5): an hourglass over it, and a bar beside it that fills while you wait."""
        x, y, w, h = r[0], r[1] - cy, r[2], r[3]
        cx, top = x + w // 2, y - 9
        col = (240, 214, 150)
        pygame.draw.polygon(s, col, [(cx - 3, top), (cx + 3, top), (cx, top + 3)])
        pygame.draw.polygon(s, col, [(cx - 3, top + 6), (cx + 3, top + 6), (cx, top + 3)])
        bx = x + w + 2
        pygame.draw.rect(s, (40, 32, 28), (bx, y + 2, 3, h - 4))
        fill = int((h - 4) * max(0.0, min(1.0, charge)))
        if fill:
            pygame.draw.rect(s, col, (bx, y + 2 + (h - 4) - fill, 3, fill))

    def draw_teleporter_end(self, s, tp, end, cy: int, frame: int, charge: float) -> None:
        rx, ry, rw, rh = Teleporter.door_rect(end)
        x, y = rx, ry - cy
        pygame.draw.rect(s, self.SOLID_TOP, (x - 1, y - 2, rw + 2, rh + 2))
        pygame.draw.rect(s, self.DOOR_DARK, (x + 1, y, rw - 2, rh))
        if tp.locked or (getattr(tp, "shut", 0) and end == tp.a):  # (a quick door that is shut for now)
            pygame.draw.rect(s, self.KEY_DARK, (x + 3, y + 13, 8, 7))
            pygame.draw.rect(s, self.KEY, (x + 4, y + 14, 6, 5))
            pygame.draw.rect(s, self.KEY_DARK, (x + 5, y + 9, 4, 5), 1)
        else:
            for k in range(4):  # gentle swirl
                yy = y + 2 + (frame // 3 + k * 8) % (rh - 4)
                pygame.draw.rect(s, dim(self.TELE, 0.5 + 0.12 * k), (x + 2, yy, rw - 4, 2))
            if charge:
                h = int((rh - 2) * charge)
                pygame.draw.rect(s, self.TELE, (x + 1, y + rh - h, rw - 2, h), 1)

    def draw_background(self, s, world, cy: int, fr: int) -> None:
        s.fill(self.BG)
        for c in range(0, world.cols, 5):  # quiet background columns for depth
            pygame.draw.rect(s, self.BG_FAR, (c * T + 6, 0, 10, C.VIEW_H))

    def tile_solid(self, s, world, r, c, x, y) -> None:
        pygame.draw.rect(s, self.SOLID, (x, y, T, T))
        if r == 0 or world.grid[r - 1][c] not in ("#", "^"):
            pygame.draw.rect(s, self.SOLID_TOP, (x, y, T, 3))

    def tile_spike(self, s, world, r, c, x, y) -> None:
        pygame.draw.rect(s, self.SOLID, (x, y + 10, T, 6))
        for k in range(4):
            pygame.draw.polygon(s, self.SPIKE, [(x + k * 4, y + 10), (x + k * 4 + 2, y + 2), (x + k * 4 + 4, y + 10)])

    def tile_thin(self, s, world, r, c, x, y) -> None:
        pygame.draw.rect(s, self.THIN_SHADE, (x, y, T, ONEWAY_H + 1))
        pygame.draw.rect(s, self.THIN, (x, y, T, 2))

    def tile_colour(self, s, world, r, c, x, y, pid) -> None:
        col = self.PLAYER[pid]
        pygame.draw.rect(s, dim(col, 0.5), (x, y, T, ONEWAY_H + 1))
        pygame.draw.rect(s, col, (x, y, T, 2))

    def tile_spring(self, s, world, r, c, x, y, fr) -> None:
        pygame.draw.rect(s, self.THIN_SHADE, (x, y, T, ONEWAY_H + 1))
        pygame.draw.rect(s, self.THIN, (x, y, T, 2))
        pygame.draw.rect(s, self.SPRING, (x + 3, y - 3, T - 6, 3))
        for k in range(3):
            pygame.draw.line(s, self.SPRING_DARK, (x + 4 + k * 3, y - 1), (x + 5 + k * 3, y), 1)

    def tile_crumble(self, s, world, r, c, x, y, v, fr) -> None:
        if v >= 0:
            jit = (fr % 4 < 2) * (1 if v > 0 else 0)
            pygame.draw.rect(s, self.CRUMBLE_SHADE, (x + jit, y, T, ONEWAY_H + 1))
            pygame.draw.rect(s, self.CRUMBLE, (x + jit, y, T, 2))
            pygame.draw.line(s, self.CRUMBLE_SHADE, (x + 5, y), (x + 7, y + 2), 1)
        else:
            k = 1 - (-v) / C.CRUMBLE_RESPAWN  # regrowing: faint outline
            if k > 0.6:
                pygame.draw.rect(s, dim(self.CRUMBLE, 0.4), (x, y, T, ONEWAY_H + 1), 1)

    def tile_rock(self, s, x, y) -> None:
        """A low rock on the floor: boxes stop at it (you can step over it)."""
        pygame.draw.ellipse(s, (96, 92, 98), (x + 2, y + 10, 12, 7))
        pygame.draw.ellipse(s, (138, 134, 140), (x + 3, y + 10, 9, 5))
        s.fill((176, 172, 178), (x + 5, y + 11, 3, 1))

    def tile_grate(self, s, world, r, c, x, y) -> None:
        pygame.draw.rect(s, dim(self.SOLID, 0.8), (x, y, T, T), 1)
        for k in range(2, T, 4):
            pygame.draw.line(s, self.SOLID, (x + k, y), (x + k, y + T - 1), 1)
            pygame.draw.line(s, self.SOLID, (x, y + k), (x + T - 1, y + k), 1)

    def draw_lock(self, s, x, y, fr) -> None:
        pygame.draw.rect(s, self.KEY_DARK, (x, y, T, T))
        pygame.draw.rect(s, self.KEY, (x, y, T, T), 1)
        pygame.draw.rect(s, (40, 30, 10), (x + 6, y + 5, 4, 4))
        pygame.draw.rect(s, (40, 30, 10), (x + 7, y + 8, 2, 4))

    def draw_gate(self, s, sw, x, y, col, fr) -> None:
        if sw.solid:
            pygame.draw.rect(s, dim(col, 0.6), (x, y, T, T))
            for k in range(2, T, 5):
                pygame.draw.line(s, col, (x + k, y), (x + k, y + T - 1), 1)
        else:
            pygame.draw.rect(s, dim(col, 0.35), (x, y, T, T), 1)

    def draw_bridge(self, s, sw, x, y, col, fr) -> None:
        if sw.on:
            pygame.draw.rect(s, dim(col, 0.7), (x, y, T, ONEWAY_H + 1))
            pygame.draw.rect(s, col, (x, y, T, 2))
        else:
            for k in range(0, T, 6):
                pygame.draw.rect(s, dim(col, 0.45), (x + k, y + 1, 3, 1))

    def draw_button(self, s, sw, x, y, col, fr) -> None:
        pygame.draw.rect(s, dim(col), (x + 1, y + 14, T - 2, 2))
        pygame.draw.rect(s, col, (x + 3, y + (13 if sw.on else 11), T - 6, 2 if sw.on else 3))

    def draw_lever(self, s, sw, x, y, col, fr) -> None:
        pygame.draw.rect(s, self.SOLID_TOP, (x + 4, y + 12, 8, 4))
        tip = (x + (13 if sw.on else 3), y + 4)
        pygame.draw.line(s, self.SPIKE, (x + 8, y + 13), tip, 2)
        pygame.draw.circle(s, col, tip, 2)

    def draw_platform(self, s, p, x, y, col, cy) -> None:
        pygame.draw.rect(s, dim(col, 0.6), (x, y, p.w, p.h))
        pygame.draw.rect(s, col, (x, y, p.w, 2))
        if p.wire is not None:  # elevator: show its track
            x0, y0 = round(p.x0), round(p.y0) - cy
            pygame.draw.line(s, dim(col, 0.35), (x0 + p.w // 2, y0), (x0 + p.w // 2 + round(p.path_dx),
                                                                     y0 + round(p.path_dy)), 1)

    def draw_box(self, s, b, x, y) -> None:
        pygame.draw.rect(s, self.BOX, (x, y, b.w, b.h))
        pygame.draw.rect(s, self.BOX_EDGE, (x, y, b.w, b.h), 1)
        pygame.draw.line(s, self.BOX_EDGE, (x + 2, y + 2), (x + b.w - 3, y + b.h - 3))
        pygame.draw.line(s, self.BOX_EDGE, (x + b.w - 3, y + 2), (x + 2, y + b.h - 3))

    def draw_quirks(self, s, world, cy: int, fr: int, r0: int, r1: int) -> None:
        """The v4 climbs' quirks, made visible: wind streaks (faint ones warn of the next gust) and,
        where gravity is light, motes drifting slowly up."""
        from . import zones

        bands: dict = {}
        for r in range(r0, r1 + 1):
            ck = world.chunk_of_row[r]
            if world.wind_of[ck] or world.grav_of[ck] != 1.0:
                lo, hi = bands.get(ck, (r, r))
                bands[ck] = (min(lo, r), max(hi, r))
        W = world.cols * T
        for ck, (lo, hi) in bands.items():
            y0, y1 = lo * T - cy, (hi + 1) * T - cy
            if world.wind_of[ck]:
                wv = zones.wind(fr, world.wind_of[ck])
                warn = zones.wind_warning(fr)
                d = (1 if wv > 0 else -1) if wv else (1 if warn > 0 else -1)
                n = round(abs(wv) / zones.WIND_MAX * 24) if wv else round(abs(warn) * 6)
                speed = 3 + 5 * abs(wv) / zones.WIND_MAX if wv else 2
                col = (236, 242, 255) if wv else (200, 210, 232)
                for i in range(n):
                    ln = (10 + h2(i, ck, 301) % 18) if wv else 5 + h2(i, ck, 301) % 6
                    x = (h2(i, ck, 302) + d * fr * speed) % (W + 40) - 20
                    y = y0 + h2(i, ck, 303) % max(1, y1 - y0)
                    s.fill(col, (round(x), y, ln, 1))
                    if i % 3 == 0:
                        s.fill(col, (round(x - d * 4), y + 2, ln // 2, 1))
            if world.grav_of[ck] != 1.0:
                for i in range(18):
                    x = (h2(i, ck, 304) % W) + 3 * math.sin(fr / 40 + i)
                    y = y1 - ((h2(i, ck, 305) + fr * 0.25) % max(1, y1 - y0))
                    if (fr // 15 + i) % 4:
                        s.fill((214, 226, 255) if i % 2 else (255, 214, 240), (round(x), round(y), 1, 1))

    def draw_backdrop(self, surf, world, cy: int, fr: int) -> None:
        """Full-view layer behind the world (the classic look is a flat colour)."""
        surf.fill(self.OUTSIDE)

    def post(self, surf, fr: int) -> None:
        """Full-view pass after everything is drawn (bloom, scanlines, grain...)."""

    # ------------------------------------------------------------------- draw
    def draw(self, world: World, human: int, debug: bool = False) -> pygame.Surface:
        self._world = world
        self.life.human = human
        self.tick(world)
        s = self.world_surf
        cy = round(self.cam_y)
        fr = world.frame
        r0, r1 = max(0, cy // T), min(world.rows - 1, (cy + C.VIEW_H) // T + 1)
        for p in world.players:
            if self.last_x[p.id] is not None and p.on_ground:
                self.walk[p.id] += abs(p.x - self.last_x[p.id])
            self.last_x[p.id] = p.x

        self.draw_background(s, world, cy, fr)

        for r in range(r0, r1 + 1):
            for c in range(world.cols):
                ch = world.grid[r][c]
                x, y = c * T, r * T - cy
                if ch == "#":
                    self.tile_solid(s, world, r, c, x, y)
                elif ch == "^":
                    self.tile_spike(s, world, r, c, x, y)
                elif ch == "-":
                    self.tile_thin(s, world, r, c, x, y)

        for r in range(r0, r1 + 1):  # tiles that have their own look
            for c in range(world.cols):
                ch = world.grid[r][c]
                if not ch:
                    continue
                x, y = c * T, r * T - cy
                if ch in "BO":
                    self.tile_colour(s, world, r, c, x, y, 0 if ch == "B" else 1)
                elif ch == "S":
                    self.tile_spring(s, world, r, c, x, y, fr)
                elif ch == "c":
                    self.tile_crumble(s, world, r, c, x, y, world.crumble.get((r, c), 0), fr)
                elif ch == "H":
                    self.tile_grate(s, world, r, c, x, y)
                elif ch == "o":
                    self.tile_rock(s, x, y)
        for (c, r) in world.lock_at:
            if r0 <= r <= r1:
                self.draw_lock(s, c * T, r * T - cy, fr)

        for sw in world.switches:
            if not (r0 <= sw.ty <= r1):
                continue
            x, y = sw.tx * T, sw.ty * T - cy
            col = self.WIRE[sw.color]
            if sw.kind == "gate":
                self.draw_gate(s, sw, x, y, col, fr)
            elif sw.kind == "bridge":
                self.draw_bridge(s, sw, x, y, col, fr)
            elif sw.kind == "button":
                self.draw_button(s, sw, x, y, col, fr)
            elif sw.kind == "lever":
                self.draw_lever(s, sw, x, y, col, fr)

        for tp in world.teleporters:
            for end in (tp.a, tp.b):
                r = Teleporter.door_rect(end)
                charge = 0.0
                for p in world.players:
                    cx, cyy = p.x + p.w / 2, p.y + p.h / 2
                    if p.tele_charge and r[0] <= cx <= r[0] + r[2] and r[1] <= cyy <= r[1] + r[3]:
                        charge = max(charge, p.tele_charge / world.door_frames(tp, end))
                self.draw_teleporter_end(s, tp, end, cy, fr, charge)
                if getattr(tp, "slow", False) and end == tp.a:
                    self.draw_solo_mark(s, r, cy, charge)

        for ch in getattr(world, "chutes", ()):
            if world.chute_open(ch):
                self.draw_chute(s, ch, cy, fr)

        taken = getattr(world, "berry_taken", {})
        for b in getattr(world, "berries", ()):
            if r0 <= b["r"] <= r1 and b["id"] not in taken:
                self.draw_berry(s, b["c"] * T, b["r"] * T - cy, fr)
        for g in getattr(world, "loose", ()):
            self.draw_berry(s, round(g["x"]) - 8, round(g["y"]) - 7 - cy, fr)
        for sp in getattr(world, "sparks", ()):
            self.draw_berry(s, round(sp["g"].x) - 4, round(sp["g"].y) - 3 - cy, fr, bob=False)
        for p in world.players:  # a carried spare floats over your head
            if getattr(p, "carry", False):
                self.draw_berry(s, round(p.x + p.w / 2) - 8, round(p.y) - 18 - cy, fr)

        for p in world.platforms:
            x, y = round(p.x), round(p.y) - cy
            if y < -T or y > C.VIEW_H + T:
                continue
            col = self.PLATFORM if p.wire is None else self.WIRE[p.wire.split(":")[1]]
            self.draw_platform(s, p, x, y, col, cy)

        for b in world.boxes:
            x, y = round(b.x), round(b.y) - cy
            if y < -T or y > C.VIEW_H + T:
                continue
            self.draw_box(s, b, x, y)

        if self.juice and self.intent:
            self.draw_intent(s, world, cy, fr)
        if self.bond is not None:
            self.draw_bond(s, world, cy, fr)

        for p in world.players:
            self.place_person(s, p, cy, fr)
            sy = p.y - cy
            if sy + p.h < 0 or sy > C.VIEW_H:  # off screen: arrow at the edge pointing at them
                ax = round(p.x + p.w / 2)
                if sy < 0:
                    pts = [(ax, 2), (ax - 5, 9), (ax + 5, 9)]
                else:
                    pts = [(ax, C.VIEW_H - 3), (ax - 5, C.VIEW_H - 10), (ax + 5, C.VIEW_H - 10)]
                self.draw_offscreen_arrow(s, p, pts)
            self.draw_mood(s, world, p, cy, fr)
        self.life.draw(s, world, cy, fr)
        for p in world.players:
            self.draw_energy(s, world, p, cy)

        for it in world.items:
            if it.active and -T < it.y - cy < C.VIEW_H + T:
                bob = round(math.sin(fr / 12)) if it.held_by is None and it.on_ground else 0
                self.draw_key(s, it.x, it.y - cy + bob)
                if it.held_by is not None:
                    self.draw_aim(s, world, it, cy, fr)

        if self.juice and self.parts:
            self.draw_particles(s, cy)
        if getattr(world, "grav_of", None) is not None:
            self.draw_quirks(s, world, cy, fr, r0, r1)

        if debug:
            for p in world.players:
                hx, hy, hw, hh = world.punch_box(p)
                pygame.draw.rect(s, (255, 0, 255), (round(hx), round(hy - cy), hw, hh), 1)
                pygame.draw.rect(s, (0, 255, 0), (round(p.x), round(p.y) - cy, p.w, p.h), 1)
        self.draw_backdrop(self.surf, world, cy, fr)
        dx = dy = 0
        if self.juice and self.shake_t:
            a = min(self.shake_amp, self.shake_t)
            dx = h2(fr, 1) % (2 * a + 1) - a
            dy = h2(fr, 2) % (2 * a + 1) - a
        self.surf.blit(s, (self.ox + dx, dy))
        self.post(self.surf, fr)
        return self.surf

    # ------------------------------------------------------- text on the window
    # play.py scales the picture up to the window, then calls these to put text on top.
    def fonts(self):
        if self._fonts is None:
            self._fonts = (pygame.font.Font(None, 30), pygame.font.Font(None, 24))
        return self._fonts

    def ui_label(self, win, text: str, cx: float, top: float, pid: int, mine: bool) -> None:
        """Name tag above a character. (cx, top) is in window pixels."""
        img = self.fonts()[1].render(text, True, self.PLAYER[pid] if mine else (200, 200, 210))
        win.blit(img, (cx - img.get_width() / 2, top))

    def ui_bubble(self, win, text: str, cx: float, top: float) -> None:
        """Speech bubble: what the pal needs from you."""
        txt = self.fonts()[1].render(text, True, (20, 24, 30))
        bx = min(max(8, cx - txt.get_width() / 2 - 8), win.get_width() - txt.get_width() - 24)
        by = max(40, top)
        pygame.draw.rect(win, (235, 250, 235), (bx, by, txt.get_width() + 16, 28), border_radius=8)
        win.blit(txt, (bx + 8, by + 6))

    def ui_hud(self, win, info: dict) -> None:
        """info: {"text": the one-line HUD, "chips": [(label, value)], "keys": help text}"""
        win.blit(self.fonts()[0].render(info["text"], True, (230, 232, 240)), (14, 10))
        self.ui_banner(win, info)

    # milestones: a banner when you climb into a new biome, and at every 100 m
    BANNER_FRAMES = 230

    def milestone(self, info: dict):
        """Spot (from the HUD info) a new highest biome or a new 100 m mark. Returns the banner to
        show now: (title, subtitle, age in frames, kind) or None."""
        from . import zones

        if "height" not in info:
            return None
        h, fr = info["height"], info["frame"]
        st = self.__dict__.setdefault("_ms", {"slot": -1, "hundred": None, "banner": None})
        k = zones.slot(h)[0]
        if st["hundred"] is None:
            st["hundred"] = int(info["best"] // 100)
        if k > st["slot"]:
            if st["slot"] >= 0 or h < 5:  # (not when a shot or a reset drops you in mid-tower)
                sub = f"climbs here: {info['quirk']}" if info.get("quirk") else ""
                if st["slot"] < 0:
                    sub = "the tower starts here: climb it together"
                st["banner"] = (info["zone"], sub, fr, "zone")
            st["slot"] = k
        hund = int(info["best"] // 100)
        if hund > st["hundred"]:
            st["hundred"] = hund
            st["banner"] = (f"{hund * 100} m!", "higher than ever", fr, "mark")
            if self.juice and info.get("pos"):  # confetti
                x, y = info["pos"]
                for col in ((255, 214, 100), (238, 90, 110), (110, 200, 240), (140, 220, 120)):
                    self.emit(x, y - 4, 7, col, 2.6, 46, grav=0.05, up=0.8, spread=1.1, kind="confetti")
                self.shake(6, 1)
        b = st["banner"]
        if b is None or fr - b[2] > self.BANNER_FRAMES or fr < b[2]:
            return None
        return b[0], b[1], fr - b[2], b[3]

    def ui_banner(self, win, info: dict) -> None:
        b = self.milestone(info)
        if b is None:
            return
        title, sub, age, _ = b
        img = self.fonts()[0].render(title, True, (255, 236, 170))
        win.blit(img, (win.get_width() / 2 - img.get_width() / 2, 110))
        if sub:
            img = self.fonts()[1].render(sub, True, (230, 232, 240))
            win.blit(img, (win.get_width() / 2 - img.get_width() / 2, 140))

    def ui_hint(self, win, text: str) -> None:
        img = self.fonts()[0].render(text, True, (150, 230, 255))
        win.blit(img, (win.get_width() / 2 - img.get_width() / 2, win.get_height() - 40))

    def ui_flash(self, win, text: str) -> None:
        img = self.fonts()[0].render(text, True, (255, 230, 120))
        win.blit(img, (win.get_width() / 2 - img.get_width() / 2, 44))


def hud_info(world: World, human: int, buddy: str, text: str = "") -> dict:
    """What the HUD shows. `text` is the classic one-line version."""
    from . import zones

    h = world.height_of(world.players[human])
    info = {
        "text": text,
        "chips": [("Height", f"{h:.0f}"), ("Best", f"{world.best_height:.0f}"),
                  ("Section", str(world.max_chunk)), ("You", "blue" if human == 0 else "orange"), ("Buddy", buddy)],
        "keys": "A/D move   W jump   S drop   J interact   R restart   Esc pause",
        # the parts the cozy HUD lays out itself
        "height": h, "best": world.best_height, "human": human, "frame": world.frame, "buddy": buddy,
        "zone": zones.title(zones.biome_at(h)), "quirk": None, "energy": None, "bond": None,
        "pos": (world.players[human].x + world.players[human].w / 2, world.players[human].y),
        "keys2": ["A/D move  W jump  S drop", "J interact: throw / punch / wave", "R restart  Esc pause"],
    }
    if getattr(world.level, "quirks", False):  # room set v4: each biome's climbs have a quirk
        ch = world.level.chunks[world.chunk_at(world.players[human])]
        info["quirk"] = zones.QUIRK_SAY.get(ch.get("quirk"))
    if getattr(world, "social_rules", False):  # each player's energy
        me, bud = world.players[human], world.players[1 - human]
        tag = lambda p: f"{p.energy:.0f}{'+1' if p.carry else ''}"
        info["chips"].append(("Energy", f"you {tag(me)}  buddy {tag(bud)}"))
        info["text"] = f"{text}   Energy: you {tag(me)}, buddy {tag(bud)}"
        info["energy"] = [(me.energy / C.ENERGY_MAX, me.carry), (bud.energy / C.ENERGY_MAX, bud.carry)]
    return info


def draw_names(r: Renderer, win, world: World, names: dict, human: int, bubble: tuple | None = None) -> None:
    """Name tags above the characters; bubble = (player id, text) adds a speech bubble."""
    k = win.get_width() / C.VIEW_W
    for p in world.players:
        sx, sy = r.to_screen(p.x + p.w / 2, p.y)
        lift = 46 if p.holding else 26
        r.ui_label(win, names[p.id], sx * k, sy * k - lift, p.id, p.id == human)
        if bubble and bubble[0] == p.id and bubble[1]:
            r.ui_bubble(win, bubble[1], sx * k, sy * k - lift - 34)


def make_renderer(world: World, style: str = "classic", juice: bool = True) -> Renderer:
    if style == "classic":
        return Renderer(world, juice=juice)
    from . import styles

    return styles.BY_NAME[style](world, juice=juice)
