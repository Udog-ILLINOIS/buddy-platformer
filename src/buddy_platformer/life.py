"""Little bits of life for the two climbers: rendering only (it reads the world, never changes it).

  no judging  nothing here scores what the two do to each other: no hearts or anger marks for
             "kind" or "selfish" acts. How the buddy treats you is up to whoever drives it.
  tired      a sweat drop now and then while your energy is low.
  idle       standing still: blinks, looks at the other one (or looks around), sits down after a
             while, nods off (Zz) after a long while.
  waiting    up ahead and waiting for you: it waves.
  attention  you wave: the buddy turns to look at you (a "!" over its head).
  high-five  out of a puzzle room together: arms up, a clap and a burst of sparks.

The renderer calls tick() once per simulated frame and asks gesture() / facing() when drawing a
character; draw() paints the emotes. All timing comes from world.frame (deterministic)."""
from __future__ import annotations

import math

import pygame

from . import config as C

T = C.TILE
EMOTE_FRAMES = 70


class Life:
    def __init__(self):
        self.human = 0
        self.still = [0, 0]          # frames standing still on the ground
        self.last = [None, None]     # (x, y) last frame
        self.emotes: list = []       # [pid, kind, start frame]
        self.gest: dict = {}         # pid -> (kind, start, end)
        self.fived: set = set()      # puzzle rooms already celebrated
        self.tired_t = [-999, -999]
        self.frame = -1

    # ------------------------------------------------------------------ helpers
    def emote(self, pid: int, kind: str, fr: int) -> None:
        self.emotes = [e for e in self.emotes if e[0] != pid or fr - e[2] > 20] + [[pid, kind, fr]]

    def gesture(self, pid: int, fr: int):
        g = self.gest.get(pid)
        if g and g[1] <= fr < g[2]:
            return g[0], fr - g[1]
        if self.still[pid] > 420:
            return "sit", self.still[pid] - 420
        return None

    def facing(self, world, p, fr: int):
        """None = as the simulation has it. Idle: look at the other one, or look around."""
        g = self.gesture(p.id, fr)
        if g and g[0] in ("five", "look"):
            o = world.players[1 - p.id]
            return 1 if o.x > p.x else -1
        if self.still[p.id] < 90:
            return None
        o = world.players[1 - p.id]
        if abs(o.x - p.x) < 9 * T and abs(o.y - p.y) < 6 * T:
            return 1 if o.x > p.x else -1
        return p.facing if (self.still[p.id] // 110) % 2 == 0 else -p.facing

    def wave(self, world) -> None:
        """You wave: the buddy notices (turns to look at you, a "!" over its head). What it then
        does about it is up to whoever drives it."""
        fr = world.frame
        you, bud = self.human, 1 - self.human
        self.gest[you] = ("wave", fr, fr + 70)
        self.gest[bud] = ("look", fr + 8, fr + 60)
        self.emote(bud, "alert", fr + 8)

    @staticmethod
    def room_cleared(world):
        """The puzzle room both players have just come out of (standing on its roof, or in the climb
        right above it), or None."""
        a, b = world.players
        ck = world.chunk_at(a)
        if ck != world.chunk_at(b):
            return None
        chs = world.level.chunks
        ch = chs[ck]
        if ch["kind"] == "puzzle":
            feet = max(int((p.y + p.h - 1) // T) for p in world.players)
            return ck if feet <= ch["top"] else None
        return ck - 1 if ck > 0 and chs[ck - 1]["kind"] == "puzzle" else None

    def blink(self, pid: int, fr: int) -> bool:
        return (fr + 37 * pid) % 200 < 6

    # --------------------------------------------------------------------- tick
    def tick(self, world, r) -> None:
        fr = world.frame
        if fr == self.frame:
            return
        jump = fr != self.frame + 1
        self.frame = fr
        a, b = world.players
        for p in world.players:
            pos = (round(p.x, 1), round(p.y, 1))
            moved = self.last[p.id] is None or abs(pos[0] - self.last[p.id][0]) + abs(pos[1] - self.last[p.id][1]) > 0.3
            self.last[p.id] = pos
            self.still[p.id] = 0 if (moved or not p.on_ground or p.punch_timer or jump) else self.still[p.id] + 1
            g = self.gest.get(p.id)
            if g and (g[2] <= fr or (self.still[p.id] == 0 and g[0] in ("wave", "hum") and g[2] > fr + 10 ** 8)):
                self.gest.pop(p.id)  # over, or the waiting is over (it moved)
            # tired: a sweat drop every ~2 s
            if getattr(world, "social_rules", False) and p.energy < C.ENERGY_TIRED and fr - self.tired_t[p.id] > 130:
                self.tired_t[p.id] = fr
                self.emote(p.id, "sweat", fr)
        bud = world.players[1 - self.human]
        you = world.players[self.human]
        # waiting up ahead: wave
        if self.still[bud.id] > 75 and bud.id not in self.gest:
            if you.y - bud.y > 4 * T or world.chunk_at(you) < world.chunk_at(bud):
                self.gest[bud.id] = ("wave", fr, fr + 10 ** 9)
        if bud.id in self.gest and self.gest[bud.id][0] == "wave" and you.y - bud.y < 2 * T \
                and world.chunk_at(you) >= world.chunk_at(bud):
            self.gest.pop(bud.id)  # you made it up: no more waving
        # out of a puzzle room together: a high five
        room = self.room_cleared(world)
        if (room is not None and room not in self.fived
                and abs((a.x + a.w / 2) - (b.x + b.w / 2)) < 22 and abs((a.y + a.h) - (b.y + b.h)) < 6):
            self.fived.add(room)
            for p in world.players:
                self.gest[p.id] = ("five", fr, fr + 40)
            if r.juice:
                mx, my = (a.x + b.x + a.w) / 2, min(a.y, b.y) - 3
                r.parts.append([mx, my, 0.0, 0.0, 10, 10, (255, 244, 200), 1, 0.0, "star"])
                r.emit(mx, my, 12, (255, 226, 120), 1.8, 20, grav=0.03, up=0.4)
                r.ring(mx, my, (255, 226, 120), 12)
        self.emotes = [e for e in self.emotes if fr - e[2] < EMOTE_FRAMES]

    # --------------------------------------------------------------------- draw
    def draw(self, s, world, cy: int, fr: int) -> None:
        for pid, kind, t0 in self.emotes:
            age = fr - t0
            if age < 0:
                continue
            p = world.players[pid]
            x = round(p.x + p.w / 2)
            y = round(p.y) - cy - 10 - (7 if p.holding else 0) - min(6, age // 4)
            if not (-10 < y < C.VIEW_H + 10):
                continue
            fade = age > EMOTE_FRAMES - 12 and (age // 2) % 2  # flicker out
            if fade:
                continue
            side = x + (8 if kind in ("sweat", "anger") else 0)
            if kind == "heart":
                draw_heart(s, x, y - (age // 6) % 2, 2 if age > 6 else 3)
            elif kind == "anger":  # the anime anger mark
                col = (230, 60, 60)
                for dx, dy in ((-2, -2), (2, -2), (-2, 2), (2, 2)):
                    s.fill(col, (side + dx - (1 if dx < 0 else 0), y + dy - 1, 2, 1))
                    s.fill(col, (side + dx - (0 if dx < 0 else -1) - 1, y + dy - (1 if dy < 0 else 0) - 1, 1, 2))
                if age < 10:
                    pygame.draw.circle(s, (255, 120, 110), (side, y - 1), 5, 1)
            elif kind == "sweat":
                yy = y + 6 + age // 6
                pygame.draw.circle(s, (150, 210, 255), (side, yy), 2)
                s.fill((150, 210, 255), (side, yy - 3, 1, 2))
                s.fill((240, 250, 255), (side - 1, yy - 1, 1, 1))
            elif kind == "note":  # a little music note drifting up
                nx = x + 5 + round(2 * math.sin(age / 6))
                ny = y - age // 3
                col = (255, 236, 160)
                s.fill(col, (nx, ny - 5, 1, 6))
                s.fill(col, (nx + 1, ny - 5, 2, 1))
                pygame.draw.circle(s, col, (nx - 1, ny + 1), 2)
            elif kind == "alert":  # an exclamation mark: it noticed you
                col = (255, 236, 160)
                s.fill(col, (x - 1, y - 7, 2, 6))
                s.fill(col, (x - 1, y + 1, 2, 2))
            elif kind == "unsure":  # a question mark
                col = (236, 230, 200)
                qx, qy = x - 1, y - 2
                s.fill(col, (qx - 1, qy - 4, 4, 1))
                s.fill(col, (qx + 2, qy - 3, 1, 2))
                s.fill(col, (qx + 1, qy - 1, 1, 1))
                s.fill(col, (qx, qy, 1, 2))
                s.fill(col, (qx, qy + 3, 1, 1))
            elif kind == "hmph":  # a puff of steam from the side
                for k in range(3):
                    pygame.draw.circle(s, (200, 200, 214), (x - 9 - k * 3 - age // 8, y + 6 - k), 2 + k // 2)
        # Zz for a long nap
        for p in world.players:
            if self.still[p.id] > 900 and not self.gest.get(p.id):
                k = (fr // 20) % 3
                x, y = round(p.x + p.w) + 1, round(p.y) - cy - 2
                for i in range(k + 1):
                    zx, zy, n = x + 3 * i, y - 5 * i, 2 + i
                    s.fill((220, 226, 255), (zx, zy, n + 1, 1))
                    s.fill((220, 226, 255), (zx, zy + n, n + 1, 1))
                    for q in range(n):
                        s.fill((220, 226, 255), (zx + n - q, zy + q, 1, 1))


def draw_heart(s, x, y, r) -> None:
    col, hi = (238, 70, 104), (255, 170, 190)
    pygame.draw.circle(s, col, (x - r + 1, y), r)
    pygame.draw.circle(s, col, (x + r - 1, y), r)
    pygame.draw.polygon(s, col, [(x - 2 * r + 1, y + 1), (x + 2 * r - 1, y + 1), (x, y + 2 * r + 2)])
    s.fill(hi, (x - r, y - 1, 1, 1))
