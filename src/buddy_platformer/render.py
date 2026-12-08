"""Placeholder pixel art. Draws the world onto a small logical surface;
play.py scales it up to the window and adds text on top."""
from __future__ import annotations

import math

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


def dim(c, k=0.45):
    return tuple(int(v * k) for v in c)


class Renderer:
    def __init__(self, world: World):
        self.surf = pygame.Surface((C.VIEW_W, C.VIEW_H))
        self.world_surf = pygame.Surface((world.cols * T, C.VIEW_H))
        self.ox = (C.VIEW_W - world.cols * T) // 2  # level is centered in the view
        self.world_h = world.rows * T
        self.cam_y = 0.0
        self.tint = {}  # player id -> body colour override (the green pal)
        self.walk = [0.0, 0.0]   # distance walked, drives the leg animation
        self.last_x = [None, None]

    def follow(self, world: World, pid: int, snap: bool = False) -> None:
        """Keep your character in view; frame both characters when they're close."""
        p, o = world.players[pid], world.players[1 - pid]
        py, oy = p.y + p.h / 2, o.y + o.h / 2
        ck = world.chunk_at(p)
        meta = world.level.chunks[ck]
        if meta["kind"] == "puzzle" and world.chunk_at(o) == ck:
            # both inside a puzzle: frame the whole puzzle (exit at the top included)
            focus = (meta["top"] * T + (meta["bottom"] + 1) * T) / 2 + 0.05 * C.VIEW_H
        elif abs(py - oy) < C.VIEW_H * 0.6:
            focus = (py + oy) / 2 * 0.5 + py * 0.5
        else:
            focus = py
        target = focus - C.VIEW_H * 0.55
        target = max(0.0, min(target, self.world_h - C.VIEW_H))
        self.cam_y = target if snap else self.cam_y + (target - self.cam_y) * 0.12

    def to_screen(self, x: float, y: float):
        return x + self.ox, y - round(self.cam_y)

    # ----------------------------------------------------------------- pieces
    def draw_person(self, s, p, cy: int, frame: int) -> None:
        x, y = round(p.x), round(p.y) - cy
        col, skin = self.tint.get(p.id, PLAYER[p.id]), SKIN[p.id]
        dark = dim(col, 0.6)
        f = p.facing
        if not p.on_ground:
            pose = "jump"
        elif abs(p.vx) > 0.1:
            pose = "walk"
        else:
            pose = "idle"
        step = int(self.walk[p.id] / 5) % 4
        bob = 1 if pose == "idle" and (frame // 30) % 2 else 0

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
        pygame.draw.rect(s, (25, 25, 35), (ex, y + 2 + bob, 1, 2))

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
                pygame.draw.rect(s, (255, 226, 120), (round(x), round(y - cy), 2, 2))
            o = world.players[1 - it.held_by]
            if o.x <= x <= o.x + o.w and o.y <= y <= o.y + o.h:
                break

    def draw_key(self, s, x, y) -> None:
        x, y = round(x), round(y)
        pygame.draw.rect(s, KEY, (x, y + 1, 4, 4))
        pygame.draw.rect(s, KEY_DARK, (x + 1, y + 2, 2, 2))
        pygame.draw.rect(s, KEY, (x + 4, y + 2, 6, 2))
        pygame.draw.rect(s, KEY, (x + 7, y + 4, 1, 2))
        pygame.draw.rect(s, KEY, (x + 9, y + 4, 1, 2))

    def draw_teleporter_end(self, s, tp, end, cy: int, frame: int, charge: float) -> None:
        rx, ry, rw, rh = Teleporter.door_rect(end)
        x, y = rx, ry - cy
        pygame.draw.rect(s, SOLID_TOP, (x - 1, y - 2, rw + 2, rh + 2))
        pygame.draw.rect(s, (16, 18, 30), (x + 1, y, rw - 2, rh))
        if tp.locked:
            pygame.draw.rect(s, KEY_DARK, (x + 3, y + 13, 8, 7))
            pygame.draw.rect(s, KEY, (x + 4, y + 14, 6, 5))
            pygame.draw.rect(s, KEY_DARK, (x + 5, y + 9, 4, 5), 1)
        else:
            for k in range(4):  # gentle swirl
                yy = y + 2 + (frame // 3 + k * 8) % (rh - 4)
                pygame.draw.rect(s, dim(TELE, 0.5 + 0.12 * k), (x + 2, yy, rw - 4, 2))
            if charge:
                h = int((rh - 2) * charge)
                pygame.draw.rect(s, TELE, (x + 1, y + rh - h, rw - 2, h), 1)

    # ------------------------------------------------------------------- draw
    def draw(self, world: World, human: int, debug: bool = False) -> pygame.Surface:
        s = self.world_surf
        s.fill(BG)
        cy = round(self.cam_y)
        fr = world.frame
        r0, r1 = max(0, cy // T), min(world.rows - 1, (cy + C.VIEW_H) // T + 1)
        for p in world.players:
            if self.last_x[p.id] is not None and p.on_ground:
                self.walk[p.id] += abs(p.x - self.last_x[p.id])
            self.last_x[p.id] = p.x

        for c in range(0, world.cols, 5):  # quiet background columns for depth
            pygame.draw.rect(s, BG_FAR, (c * T + 6, 0, 10, C.VIEW_H))

        for r in range(r0, r1 + 1):
            for c in range(world.cols):
                ch = world.grid[r][c]
                x, y = c * T, r * T - cy
                if ch == "#":
                    pygame.draw.rect(s, SOLID, (x, y, T, T))
                    if r == 0 or world.grid[r - 1][c] not in ("#", "^"):
                        pygame.draw.rect(s, SOLID_TOP, (x, y, T, 3))
                elif ch == "^":
                    pygame.draw.rect(s, SOLID, (x, y + 10, T, 6))
                    for k in range(4):
                        pygame.draw.polygon(s, SPIKE, [(x + k * 4, y + 10), (x + k * 4 + 2, y + 2), (x + k * 4 + 4, y + 10)])
                elif ch == "-":
                    pygame.draw.rect(s, THIN_SHADE, (x, y, T, ONEWAY_H + 1))
                    pygame.draw.rect(s, THIN, (x, y, T, 2))

        for r in range(r0, r1 + 1):  # tiles that have their own look
            for c in range(world.cols):
                ch = world.grid[r][c]
                if not ch:
                    continue
                x, y = c * T, r * T - cy
                if ch in "BO":
                    col = PLAYER[0 if ch == "B" else 1]
                    pygame.draw.rect(s, dim(col, 0.5), (x, y, T, ONEWAY_H + 1))
                    pygame.draw.rect(s, col, (x, y, T, 2))
                elif ch == "S":
                    pygame.draw.rect(s, THIN_SHADE, (x, y, T, ONEWAY_H + 1))
                    pygame.draw.rect(s, THIN, (x, y, T, 2))
                    pygame.draw.rect(s, SPRING, (x + 3, y - 3, T - 6, 3))
                    for k in range(3):
                        pygame.draw.line(s, SPRING_DARK, (x + 4 + k * 3, y - 1), (x + 5 + k * 3, y), 1)
                elif ch == "c":
                    v = world.crumble.get((r, c), 0)
                    if v >= 0:
                        jit = (fr % 4 < 2) * (1 if v > 0 else 0)
                        pygame.draw.rect(s, CRUMBLE_SHADE, (x + jit, y, T, ONEWAY_H + 1))
                        pygame.draw.rect(s, CRUMBLE, (x + jit, y, T, 2))
                        pygame.draw.line(s, CRUMBLE_SHADE, (x + 5, y), (x + 7, y + 2), 1)
                    else:
                        k = 1 - (-v) / C.CRUMBLE_RESPAWN  # regrowing: faint outline
                        if k > 0.6:
                            pygame.draw.rect(s, dim(CRUMBLE, 0.4), (x, y, T, ONEWAY_H + 1), 1)
                elif ch == "H":
                    pygame.draw.rect(s, dim(SOLID, 0.8), (x, y, T, T), 1)
                    for k in range(2, T, 4):
                        pygame.draw.line(s, SOLID, (x + k, y), (x + k, y + T - 1), 1)
                        pygame.draw.line(s, SOLID, (x, y + k), (x + T - 1, y + k), 1)
        for (c, r) in world.lock_at:
            if r0 <= r <= r1:
                x, y = c * T, r * T - cy
                pygame.draw.rect(s, KEY_DARK, (x, y, T, T))
                pygame.draw.rect(s, KEY, (x, y, T, T), 1)
                pygame.draw.rect(s, (40, 30, 10), (x + 6, y + 5, 4, 4))
                pygame.draw.rect(s, (40, 30, 10), (x + 7, y + 8, 2, 4))

        for sw in world.switches:
            if not (r0 <= sw.ty <= r1):
                continue
            x, y = sw.tx * T, sw.ty * T - cy
            col = WIRE[sw.color]
            if sw.kind == "gate":
                if sw.solid:
                    pygame.draw.rect(s, dim(col, 0.6), (x, y, T, T))
                    for k in range(2, T, 5):
                        pygame.draw.line(s, col, (x + k, y), (x + k, y + T - 1), 1)
                else:
                    pygame.draw.rect(s, dim(col, 0.35), (x, y, T, T), 1)
            elif sw.kind == "bridge":
                if sw.on:
                    pygame.draw.rect(s, dim(col, 0.7), (x, y, T, ONEWAY_H + 1))
                    pygame.draw.rect(s, col, (x, y, T, 2))
                else:
                    for k in range(0, T, 6):
                        pygame.draw.rect(s, dim(col, 0.45), (x + k, y + 1, 3, 1))
            elif sw.kind == "button":
                pygame.draw.rect(s, dim(col), (x + 1, y + 14, T - 2, 2))
                pygame.draw.rect(s, col, (x + 3, y + (13 if sw.on else 11), T - 6, 2 if sw.on else 3))
            elif sw.kind == "lever":
                pygame.draw.rect(s, SOLID_TOP, (x + 4, y + 12, 8, 4))
                tip = (x + (13 if sw.on else 3), y + 4)
                pygame.draw.line(s, SPIKE, (x + 8, y + 13), tip, 2)
                pygame.draw.circle(s, col, tip, 2)

        for tp in world.teleporters:
            for end in (tp.a, tp.b):
                r = Teleporter.door_rect(end)
                charge = 0.0
                for p in world.players:
                    cx, cyy = p.x + p.w / 2, p.y + p.h / 2
                    if p.tele_charge and r[0] <= cx <= r[0] + r[2] and r[1] <= cyy <= r[1] + r[3]:
                        charge = max(charge, p.tele_charge / C.TELEPORT_FRAMES)
                self.draw_teleporter_end(s, tp, end, cy, fr, charge)

        for p in world.platforms:
            x, y = round(p.x), round(p.y) - cy
            if y < -T or y > C.VIEW_H + T:
                continue
            col = PLATFORM if p.wire is None else WIRE[p.wire.split(":")[1]]
            pygame.draw.rect(s, dim(col, 0.6), (x, y, p.w, p.h))
            pygame.draw.rect(s, col, (x, y, p.w, 2))
            if p.wire is not None:  # elevator: show its track
                x0, y0 = round(p.x0), round(p.y0) - cy
                pygame.draw.line(s, dim(col, 0.35), (x0 + p.w // 2, y0), (x0 + p.w // 2 + round(p.path_dx),
                                                                         y0 + round(p.path_dy)), 1)

        for b in world.boxes:
            x, y = round(b.x), round(b.y) - cy
            if y < -T or y > C.VIEW_H + T:
                continue
            pygame.draw.rect(s, BOX, (x, y, b.w, b.h))
            pygame.draw.rect(s, BOX_EDGE, (x, y, b.w, b.h), 1)
            pygame.draw.line(s, BOX_EDGE, (x + 2, y + 2), (x + b.w - 3, y + b.h - 3))
            pygame.draw.line(s, BOX_EDGE, (x + b.w - 3, y + 2), (x + 2, y + b.h - 3))

        for p in world.players:
            self.draw_person(s, p, cy, fr)
            sy = p.y - cy
            if sy + p.h < 0 or sy > C.VIEW_H:  # off screen: arrow at the edge pointing at them
                ax = round(p.x + p.w / 2)
                if sy < 0:
                    pts = [(ax, 2), (ax - 5, 9), (ax + 5, 9)]
                else:
                    pts = [(ax, C.VIEW_H - 3), (ax - 5, C.VIEW_H - 10), (ax + 5, C.VIEW_H - 10)]
                pygame.draw.polygon(s, self.tint.get(p.id, PLAYER[p.id]), pts)
                pygame.draw.polygon(s, (240, 240, 240), pts, 1)

        for it in world.items:
            if it.active and -T < it.y - cy < C.VIEW_H + T:
                bob = round(math.sin(fr / 12)) if it.held_by is None and it.on_ground else 0
                self.draw_key(s, it.x, it.y - cy + bob)
                if it.held_by is not None:
                    self.draw_aim(s, world, it, cy, fr)

        if debug:
            for p in world.players:
                hx, hy, hw, hh = world.punch_box(p)
                pygame.draw.rect(s, (255, 0, 255), (round(hx), round(hy - cy), hw, hh), 1)
                pygame.draw.rect(s, (0, 255, 0), (round(p.x), round(p.y) - cy, p.w, p.h), 1)
        self.surf.fill(OUTSIDE)
        self.surf.blit(s, (self.ox, 0))
        return self.surf
