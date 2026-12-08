"""Art directions for the game. Each one is a Renderer subclass that repaints every piece
(palette, tiles, characters, backdrop and parallax, particles, HUD), all drawn in code.

  cozy   dusk in the treetops: grassy soil, planks, lanterns, hooded little climbers
  neon   arcade night: dark blocks with glowing edges, robots, bloom and scanlines
  paper  a notebook page: ink outlines, pencil hatching, marker colours

Rendering only. Nothing here touches the simulation."""
from __future__ import annotations

import math

import pygame

from . import config as C
from .render import Renderer, dim, h2, mix, pix_text, pix_width
from .world import ONEWAY_H, Teleporter

T = C.TILE
VW, VH = C.VIEW_W, C.VIEW_H
WHITE = (255, 255, 255)


def is_solid(world, r: int, c: int) -> bool:
    if r < 0 or r >= world.rows or c < 0 or c >= world.cols:
        return True
    return world.grid[r][c] == "#"


def edge_mask(world, r: int, c: int) -> int:
    """bit 1: open above, 2: open below, 4: open left, 8: open right."""
    top = not (r == 0 or world.grid[r - 1][c] in ("#", "^"))
    return (top * 1) | ((not is_solid(world, r + 1, c)) * 2) | ((not is_solid(world, r, c - 1)) * 4) | (
        (not is_solid(world, r, c + 1)) * 8)


def blit_tiled_y(dst, layer, off_y: float, off_x: float = 0.0) -> None:
    """Blit a layer that repeats vertically (and horizontally if it is shifted)."""
    h, w = layer.get_height(), layer.get_width()
    y = -(int(off_y) % h)
    x0 = -(int(off_x) % w) if off_x else 0
    while y < dst.get_height():
        x = x0
        while x < dst.get_width():
            dst.blit(layer, (x, y))
            x += w
        y += h


class StyledRenderer(Renderer):
    """Shared bits of the non-classic styles: tile cache and the chip HUD layout."""
    ALPHA_WORLD = True
    FONT_SIZES = (28, 22)

    def __init__(self, world, juice: bool = True):
        super().__init__(world, juice)
        self._tiles: dict = {}

    def draw_background(self, s, world, cy, fr) -> None:
        s.fill((0, 0, 0, 0))

    def fonts(self):
        if self._fonts is None:
            self._fonts = (pygame.font.Font(None, self.FONT_SIZES[0]), pygame.font.Font(None, self.FONT_SIZES[1]))
        return self._fonts

    def cached(self, key, w, h, paint):
        img = self._tiles.get(key)
        if img is None:
            img = pygame.Surface((w, h), pygame.SRCALPHA)
            paint(img)
            self._tiles[key] = img
        return img


# ====================================================================== cozy
class CozyRenderer(StyledRenderer):
    NAME = "cozy"
    PLAYER = [(96, 170, 212), (242, 146, 78)]
    SKIN = [(252, 230, 200), (246, 216, 182)]
    WIRE = {"red": (220, 88, 76), "green": (126, 188, 96), "yellow": (244, 202, 92)}
    KEY, KEY_DARK = (252, 214, 100), (176, 120, 44)
    TELE = (255, 216, 144)
    PLATFORM = (238, 216, 172)
    CRUMBLE, CRUMBLE_SHADE = (226, 194, 142), (168, 126, 92)
    BG = (66, 44, 64)
    DUST, SPARK, TRAIL = (236, 214, 178), (255, 242, 204), (255, 220, 130)
    LABEL_BG, LABEL_FG = (58, 38, 44), (255, 240, 214)
    PAL = (132, 196, 104)
    SOIL, SOIL_D, SOIL_L = (120, 80, 64), (84, 54, 52), (146, 102, 78)
    GRASS, GRASS_L, GRASS_D = (122, 172, 88), (174, 210, 108), (82, 126, 78)
    WOOD, WOOD_L, WOOD_D = (192, 140, 90), (228, 182, 122), (126, 84, 60)
    INK = (58, 38, 44)
    CREAM = (255, 240, 214)

    def __init__(self, world, juice: bool = True):
        super().__init__(world, juice)
        self.sky = self._make_sky()
        self.clouds_far = self._make_clouds(1, 7, (255, 176, 150, 34), 420)
        self.clouds_near = self._make_clouds(2, 6, (255, 206, 168, 46), 360)
        self.branches = self._make_branches()

    # -- backdrop
    def _make_sky(self):
        s = pygame.Surface((VW, VH))
        stops = [(0.0, (38, 30, 62)), (0.4, (70, 44, 76)), (0.75, (112, 62, 84)), (1.0, (156, 88, 86))]
        bands = 14

        def at(t):
            for (t0, c0), (t1, c1) in zip(stops, stops[1:]):
                if t <= t1:
                    return mix(c0, c1, (t - t0) / (t1 - t0))
            return stops[-1][1]

        for y in range(VH):
            b = y / VH * bands
            col = at(int(b) / bands)
            pygame.draw.line(s, col, (0, y), (VW, y))
            if b - int(b) > 0.8:  # dithered step into the next band
                nxt = at(min(bands, int(b) + 1) / bands)
                for x in range((y % 2) * 2, VW, 4):
                    s.set_at((x, y), nxt)
        pygame.draw.circle(s, (150, 84, 88), (330, 250), 50)  # a low sun behind the haze
        pygame.draw.circle(s, (166, 94, 90), (330, 250), 38)
        pygame.draw.circle(s, (186, 108, 94), (330, 250), 26)
        return s

    def _make_clouds(self, seed, n, col, period):
        s = pygame.Surface((VW, period), pygame.SRCALPHA)
        for i in range(n):
            x, y = h2(i, seed, 1) % VW, h2(i, seed, 2) % period
            w = 40 + h2(i, seed, 3) % 60
            for dx in (0, -VW, VW):  # wrap sideways so the layer can drift
                for k in range(5):
                    r = 6 + h2(i, k, seed) % 8
                    pygame.draw.circle(s, col, (x + dx + k * w // 5, y - r // 2), r)
                pygame.draw.rect(s, col, (x + dx - 8, y - 2, w + 12, 7), border_radius=3)
        return s

    def _make_branches(self):
        """Dark boughs reaching in from both sides, with a paper lantern here and there."""
        s = pygame.Surface((VW, 544), pygame.SRCALPHA)
        bark, leaf = (34, 24, 48), (48, 34, 60)
        for i in range(6):
            side = i % 2
            y = 40 + i * 88 + h2(i, 7) % 30
            length = 70 + h2(i, 8) % 70
            x0 = 0 if side == 0 else VW
            d = 1 if side == 0 else -1
            pts = [(x0, y), (x0 + d * length * 0.5, y - 8), (x0 + d * length, y - 4 - h2(i, 9) % 10)]
            pygame.draw.lines(s, bark, False, pts, 4)
            pygame.draw.line(s, bark, pts[1], (pts[1][0] + d * 22, pts[1][1] - 16), 2)
            for k in range(7):
                lx = x0 + d * (length * (0.3 + 0.1 * k)) + h2(i, k, 3) % 9 - 4
                ly = y - 8 - h2(i, k, 4) % 12
                pygame.draw.circle(s, leaf, (int(lx), int(ly)), 5 + h2(i, k, 5) % 4)
            if i % 3 != 2:
                lx, ly = int(x0 + d * length * 0.8), int(y - 4)
                pygame.draw.line(s, bark, (lx, ly), (lx, ly + 10))
                pygame.draw.circle(s, (255, 170, 96, 30), (lx, ly + 13), 10)
                pygame.draw.circle(s, (255, 180, 104, 60), (lx, ly + 13), 6)
                pygame.draw.rect(s, (236, 132, 84), (lx - 2, ly + 10, 5, 6), border_radius=2)
                pygame.draw.rect(s, (255, 214, 140), (lx - 1, ly + 12, 3, 2))
        return s

    def draw_backdrop(self, surf, world, cy, fr) -> None:
        surf.blit(self.sky, (0, 0))
        blit_tiled_y(surf, self.clouds_far, cy * 0.08, -fr / 50)
        blit_tiled_y(surf, self.clouds_near, cy * 0.2, -fr / 24)
        blit_tiled_y(surf, self.branches, cy * 0.45)
        for i in range(9):  # fireflies
            if (fr // 24 + i) % 4 == 0:
                continue
            x = h2(i, 11) % VW + 18 * math.sin(fr / 53 + i * 1.7)
            y = (h2(i, 12) % 330 - cy * 0.6 + 12 * math.sin(fr / 37 + i * 2.3)) % 300 - 14
            surf.set_at((int(x) % VW, int(max(0, min(VH - 1, y)))), (255, 238, 156))
        for i in range(6):  # drifting leaves
            x = (h2(i, 21) % VW + fr * 0.25 + 10 * math.sin(fr / 30 + i)) % VW
            y = (h2(i, 22) % 300 + fr * 0.35 - cy * 0.8) % 290 - 8
            col = ((226, 128, 76), (236, 176, 92), (196, 96, 72))[i % 3]
            pygame.draw.rect(surf, col, (int(x), int(y), 2, 1))
            pygame.draw.rect(surf, col, (int(x) + (fr // 12 + i) % 2, int(y) + 1, 1, 1))

    # -- tiles
    def tile_solid(self, s, world, r, c, x, y) -> None:
        mask, var = edge_mask(world, r, c), h2(r, c) % 4

        def paint(t):
            t.fill(self.SOIL)
            for k in range(7):
                px, py = h2(var, k, 1) % 15, 3 + h2(var, k, 2) % 12
                t.fill(self.SOIL_L if k % 2 else self.SOIL_D, (px, py, 2 if k % 3 == 0 else 1, 1))
            if mask & 4:
                t.fill(self.SOIL_D, (0, 0, 1, T))
            if mask & 8:
                t.fill(self.SOIL_D, (T - 1, 0, 1, T))
            if mask & 2:
                t.fill(self.SOIL_D, (0, T - 2, T, 2))
                for k in range(0, T, 3):
                    t.fill(self.SOIL_D, (k + h2(var, k, 3) % 2, T - 3, 1, 1))
            if mask & 1:
                t.fill(self.GRASS, (0, 0, T, 3))
                t.fill(self.GRASS_L, (0, 0, T, 1))
                for k in range(T):
                    t.fill(self.GRASS_D, (k, 3, 1, 1 + h2(var, k, 4) % 2))
                    if h2(var, k, 5) % 4 == 0:
                        t.fill(self.GRASS, (k, 3, 1, 1))

        s.blit(self.cached(("solid", mask, var), T, T, paint), (x, y))
        if mask & 1 and r > 0 and not world.grid[r - 1][c]:  # tufts, and now and then a flower
            hv = h2(r, c, 9)
            tx = x + 2 + hv % 11
            s.fill(self.GRASS_L, (tx, y - 2, 1, 2))
            s.fill(self.GRASS, (tx + 2, y - 1, 1, 1))
            if hv % 6 == 0:
                fx = x + 3 + (hv // 7) % 10
                s.fill(self.GRASS, (fx, y - 3, 1, 3))
                s.fill(((255, 236, 200), (244, 160, 170), (250, 210, 110))[hv % 3], (fx - 1, y - 5, 3, 2))

    def tile_spike(self, s, world, r, c, x, y) -> None:
        s.fill(self.SOIL_D, (x, y + 11, T, 5))
        for k in range(4):  # thorns: cream with a red tip
            bx = x + k * 4
            pygame.draw.polygon(s, (240, 224, 198), [(bx, y + 11), (bx + 2, y + 2), (bx + 4, y + 11)])
            pygame.draw.line(s, (188, 156, 140), (bx + 3, y + 6), (bx + 3, y + 10))
            s.fill(self.WIRE["red"], (bx + 2, y + 2, 1, 2))

    def _plank(self, s, x, y, top, mid, low, seam=True) -> None:
        s.fill(mid, (x, y, T, ONEWAY_H + 1))
        s.fill(top, (x, y, T, 1))
        s.fill(low, (x, y + ONEWAY_H, T, 1))
        if seam:
            s.fill(low, (x, y + 1, 1, ONEWAY_H - 1))
            s.fill(low, (x + 3, y + 2, 1, 1))
            s.fill(low, (x + 12, y + 2, 1, 1))

    def tile_thin(self, s, world, r, c, x, y) -> None:
        self._plank(s, x, y, self.WOOD_L, self.WOOD, self.WOOD_D)

    def tile_colour(self, s, world, r, c, x, y, pid) -> None:
        col = self.PLAYER[pid]
        self._plank(s, x, y, mix(col, WHITE, 0.4), col, dim(col, 0.6))

    def tile_spring(self, s, world, r, c, x, y, fr) -> None:
        self._plank(s, x, y, self.WOOD_L, self.WOOD, self.WOOD_D)
        red = self.WIRE["red"]  # a bouncy mushroom
        pygame.draw.ellipse(s, red, (x + 2, y - 7, 12, 9))
        s.fill(dim(red, 0.7), (x + 3, y - 1, 10, 1))
        s.fill(self.CREAM, (x + 6, y, 4, 1))
        s.fill(self.CREAM, (x + 5, y - 5, 2, 1))
        s.fill(self.CREAM, (x + 9, y - 4, 2, 1))
        s.fill(mix(red, WHITE, 0.4), (x + 5, y - 7, 4, 1))

    def tile_crumble(self, s, world, r, c, x, y, v, fr) -> None:
        if v >= 0:
            jit = (fr % 4 < 2) * (1 if v > 0 else 0)
            self._plank(s, x + jit, y, mix(self.CRUMBLE, WHITE, 0.3), self.CRUMBLE, self.CRUMBLE_SHADE, seam=False)
            pygame.draw.line(s, self.CRUMBLE_SHADE, (x + jit + 4, y), (x + jit + 6, y + 3))
            pygame.draw.line(s, self.CRUMBLE_SHADE, (x + jit + 11, y + 1), (x + jit + 10, y + 4))
        elif 1 - (-v) / C.CRUMBLE_RESPAWN > 0.6:
            for k in range(0, T, 4):
                s.fill(self.CRUMBLE_SHADE, (x + k, y, 2, 1))
                s.fill(self.CRUMBLE_SHADE, (x + k + 2, y + ONEWAY_H, 2, 1))

    def tile_grate(self, s, world, r, c, x, y) -> None:
        def paint(t):  # wicker lattice
            for k in range(-T, T, 5):
                pygame.draw.line(t, self.WOOD_D, (k, 0), (k + T, T))
                pygame.draw.line(t, self.WOOD, (k + T, 0), (k, T))
            pygame.draw.rect(t, self.WOOD_D, (0, 0, T, T), 1)

        s.blit(self.cached("grate", T, T, paint), (x, y))

    def draw_lock(self, s, x, y, fr) -> None:
        s.fill(self.WOOD, (x, y, T, T))
        pygame.draw.rect(s, self.WOOD_D, (x, y, T, T), 1)
        s.fill(self.WOOD_D, (x, y + 3, T, 1))
        s.fill(self.WOOD_D, (x, y + 12, T, 1))
        pygame.draw.rect(s, self.KEY, (x + 4, y + 4, 8, 8), border_radius=2)
        s.fill(self.INK, (x + 7, y + 6, 2, 2))
        s.fill(self.INK, (x + 7, y + 8, 1, 2))

    def draw_gate(self, s, sw, x, y, col, fr) -> None:
        if sw.solid:  # fence slats
            s.fill(dim(col, 0.5), (x, y, T, T))
            for k in (1, 6, 11):
                s.fill(col, (x + k, y, 4, T))
                s.fill(mix(col, WHITE, 0.35), (x + k, y, 1, T))
            s.fill(dim(col, 0.72), (x, y + 7, T, 2))
        else:
            for k in range(0, T, 4):
                s.fill(dim(col, 0.7), (x, y + k, 1, 2))
                s.fill(dim(col, 0.7), (x + T - 1, y + k + 2, 1, 2))

    def draw_bridge(self, s, sw, x, y, col, fr) -> None:
        if sw.on:
            self._plank(s, x, y, mix(col, WHITE, 0.4), col, dim(col, 0.6))
        else:
            for k in range(1, T, 5):
                s.fill(dim(col, 0.75), (x + k, y + 1, 2, 1))

    def draw_button(self, s, sw, x, y, col, fr) -> None:
        s.fill(self.WOOD_D, (x + 1, y + 14, T - 2, 2))
        if sw.on:
            s.fill(col, (x + 3, y + 13, T - 6, 1))
            s.fill(mix(col, WHITE, 0.5), (x + 4, y + 13, T - 8, 1))
        else:
            pygame.draw.rect(s, col, (x + 3, y + 10, T - 6, 4), border_radius=2)
            s.fill(mix(col, WHITE, 0.45), (x + 5, y + 10, T - 10, 1))

    def draw_lever(self, s, sw, x, y, col, fr) -> None:
        pygame.draw.rect(s, self.WOOD, (x + 4, y + 12, 8, 4), border_radius=1)
        s.fill(self.WOOD_D, (x + 4, y + 15, 8, 1))
        tip = (x + (13 if sw.on else 3), y + 4)
        pygame.draw.line(s, self.WOOD_L, (x + 8, y + 13), tip, 2)
        pygame.draw.circle(s, col, tip, 3)
        s.set_at((tip[0] - 1, tip[1] - 1), mix(col, WHITE, 0.6))

    def draw_teleporter_end(self, s, tp, end, cy, frame, charge) -> None:
        rx, ry, rw, rh = Teleporter.door_rect(end)
        x, y = rx, ry - cy
        pygame.draw.rect(s, self.WOOD_D, (x - 1, y - 2, rw + 2, rh + 2), border_top_left_radius=6,
                         border_top_right_radius=6)
        pygame.draw.rect(s, self.WOOD, (x, y - 1, rw, rh + 1), 1, border_top_left_radius=5, border_top_right_radius=5)
        inner = (x + 1, y, rw - 2, rh)
        if tp.locked:
            pygame.draw.rect(s, self.WOOD, inner, border_top_left_radius=4, border_top_right_radius=4)
            for k in (4, 8):
                s.fill(self.WOOD_D, (x + k, y + 1, 1, rh - 1))
            s.fill(self.WOOD_D, (x + 1, y + 8, rw - 2, 2))
            s.fill(self.WOOD_D, (x + 1, y + 24, rw - 2, 2))
            pygame.draw.rect(s, self.KEY_DARK, (x + 5, y + 11, 4, 4), 1)
            pygame.draw.rect(s, self.KEY, (x + 3, y + 14, 8, 6), border_radius=1)
            s.fill(self.INK, (x + 6, y + 16, 2, 2))
        else:
            pygame.draw.rect(s, (70, 40, 44), inner, border_top_left_radius=4, border_top_right_radius=4)
            for k in range(6):  # lamplight pooling at the bottom
                s.fill(mix((70, 40, 44), self.TELE, 0.15 + 0.14 * k), (x + 1, y + rh - 12 + k * 2, rw - 2, 2))
            for k in range(4):  # motes rising
                yy = y + rh - 3 - (frame // 3 + k * 8) % (rh - 6)
                s.fill(self.TELE, (x + 3 + (k * 3 + frame // 20) % (rw - 6), yy, 1, 1))
            if charge:
                h = int((rh - 2) * charge)
                pygame.draw.rect(s, WHITE, (x + 1, y + rh - h, rw - 2, h), 1)

    def draw_platform(self, s, p, x, y, col, cy) -> None:
        if p.wire is not None:  # elevator: rope track
            x0, y0 = round(p.x0), round(p.y0) - cy
            ax, ay = x0 + p.w // 2, y0
            bx, by = ax + round(p.path_dx), ay + round(p.path_dy)
            n = max(1, int(math.hypot(bx - ax, by - ay) // 5))
            for k in range(n + 1):
                s.fill(dim(col, 0.7), (round(ax + (bx - ax) * k / n), round(ay + (by - ay) * k / n), 1, 2))
        pygame.draw.rect(s, dim(col, 0.62), (x, y, p.w, p.h), border_radius=2)
        pygame.draw.rect(s, col, (x, y, p.w, p.h - 2), border_radius=2)
        s.fill(mix(col, WHITE, 0.45), (x + 2, y, p.w - 4, 1))
        for k in range(8, p.w - 4, 12):
            s.fill(dim(col, 0.62), (x + k, y + 1, 1, p.h - 3))

    def draw_box(self, s, b, x, y) -> None:
        s.fill(self.WOOD, (x, y, b.w, b.h))
        s.fill(self.WOOD_L, (x + 1, y + 1, b.w - 2, 1))
        for k in (5, 10):
            s.fill(self.WOOD_D, (x + 1, y + k, b.w - 2, 1))
        pygame.draw.line(s, self.WOOD_L, (x + 3, y + b.h - 4), (x + b.w - 4, y + 3), 2)
        pygame.draw.rect(s, self.WOOD_D, (x, y, b.w, b.h), 1)
        pygame.draw.rect(s, self.SOIL_D, (x, y, 3, 3))
        pygame.draw.rect(s, self.SOIL_D, (x + b.w - 3, y, 3, 3))
        pygame.draw.rect(s, self.SOIL_D, (x, y + b.h - 3, 3, 3))
        pygame.draw.rect(s, self.SOIL_D, (x + b.w - 3, y + b.h - 3, 3, 3))

    def draw_key(self, s, x, y) -> None:
        x, y = round(x), round(y)
        pygame.draw.rect(s, self.INK, (x - 1, y, 6, 6), border_radius=2)
        s.fill(self.INK, (x + 4, y + 1, 7, 4))
        s.fill(self.INK, (x + 6, y + 4, 5, 3))
        pygame.draw.rect(s, self.KEY, (x, y + 1, 4, 4), border_radius=1)
        s.fill(self.KEY_DARK, (x + 1, y + 2, 2, 2))
        s.fill(self.KEY, (x + 4, y + 2, 6, 2))
        s.fill(self.KEY, (x + 7, y + 4, 1, 2))
        s.fill(self.KEY, (x + 9, y + 4, 1, 2))
        s.fill(WHITE, (x, y + 1, 2, 1))

    def draw_person(self, s, p, x, y, frame) -> None:
        col, skin = self.body_colour(p.id), self.SKIN[p.id]
        dark, boot = dim(col, 0.72), self.SOIL_D
        f = p.facing
        pose, step, bob = self.pose(p, frame)
        scarf = (255, 232, 150) if p.id == 0 else (255, 246, 226)
        # boots
        if pose == "jump":
            s.fill(boot, (x + 3, y + 12, 2, 3))
            s.fill(boot, (x + 7, y + 13, 2, 3))
        elif pose == "walk":
            a, b = [(0, 2), (1, 1), (2, 0), (1, 1)][step]
            s.fill(boot, (x + 2 + a, y + 12, 2, 4))
            s.fill(boot, (x + 8 - b, y + 12, 2, 4))
        else:
            s.fill(boot, (x + 3, y + 13, 2, 3))
            s.fill(boot, (x + 7, y + 13, 2, 3))
        # tunic
        pygame.draw.rect(s, dark, (x + 2, y + 7 + bob, 8, 6 - bob), border_radius=1)
        # arms and mittens
        if p.punch_timer:
            ax = x + 9 if f > 0 else x - 3
            s.fill(dark, (ax, y + 8, 6, 2))
            s.fill(skin, (ax + (4 if f > 0 else -1), y + 7, 3, 4))
        elif pose == "jump" or p.holding:
            s.fill(dark, (x + 1, y + 4, 2, 5))
            s.fill(dark, (x + 9, y + 4, 2, 5))
            s.fill(skin, (x + 1, y + 3, 2, 2))
            s.fill(skin, (x + 9, y + 3, 2, 2))
        else:
            swing = [0, 1, 0, -1][step] if pose == "walk" else 0
            s.fill(dark, (x + 1, y + 8 + bob + swing, 2, 3))
            s.fill(dark, (x + 9, y + 8 + bob - swing, 2, 3))
        # hood with a little point, face tucked inside
        pygame.draw.rect(s, col, (x + 1, y + bob, 10, 8), border_radius=3)
        s.fill(col, (x + 5 - f, y - 1 + bob, 2, 1))
        s.fill(mix(col, WHITE, 0.35), (x + 3, y + bob, 5, 1))
        fx = x + (4 if f > 0 else 2)
        pygame.draw.rect(s, skin, (fx, y + 3 + bob, 6, 4), border_radius=1)
        s.fill(self.INK, (fx + (2 if f > 0 else 1), y + 4 + bob, 1, 2))
        s.fill(self.INK, (fx + (4 if f > 0 else 3), y + 4 + bob, 1, 2))
        s.fill((244, 160, 150), (fx + (4 if f > 0 else 0), y + 6 + bob, 2, 1))
        # scarf, tail streaming behind
        s.fill(scarf, (x + 2, y + 7 + bob, 8, 1))
        flap = (frame // 6) % 2 if pose != "idle" else 0
        tx = x + 1 if f > 0 else x + 9
        s.fill(scarf, (tx - (f if pose != "idle" else 0), y + 8 + bob - flap, 2, 2))

    def draw_particle(self, s, kind, x, y, k, col, size) -> None:
        if kind == "dust":  # soft round puffs
            r = 1 if k < 0.4 else 2
            pygame.draw.circle(s, col if k > 0.5 else mix(self.BG, col, 0.6), (x, y), r)
        elif kind == "ring":
            pygame.draw.circle(s, mix(self.BG, col, 0.3 + 0.7 * k), (x, y), round(2 + (1 - k) * 9), 1)
        else:
            super().draw_particle(s, kind, x, y, k, col, size)

    def draw_flag(self, s, x, y, col, fr) -> None:
        s.fill(self.INK, (x - 1, y - 12, 3, 13))
        s.fill(self.WOOD_L, (x, y - 11, 1, 11))
        wave = (fr // 8) % 2
        pygame.draw.polygon(s, self.INK, [(x + 1, y - 12), (x + 8, y - 8 + wave), (x + 1, y - 5)])
        pygame.draw.polygon(s, col, [(x + 1, y - 11), (x + 6, y - 8 + wave), (x + 1, y - 6)])

    # -- text
    def _panel(self, win, rect, fill=None, edge=None) -> None:
        x, y, w, h = rect
        pygame.draw.rect(win, (40, 26, 34), (x + 2, y + 3, w, h), border_radius=9)
        pygame.draw.rect(win, fill or (74, 48, 50), rect, border_radius=9)
        pygame.draw.rect(win, edge or (168, 118, 82), rect, 2, border_radius=9)

    def ui_label(self, win, text, cx, top, pid, mine) -> None:
        f = self.fonts()[1]
        img = f.render(text, True, self.CREAM)
        w = img.get_width() + 14
        col = self.body_colour(pid) if mine else (112, 84, 84)
        pygame.draw.rect(win, self.INK, (cx - w / 2, top - 3, w, 22), border_radius=10)
        pygame.draw.rect(win, dim(col, 0.8), (cx - w / 2 + 2, top - 1, w - 4, 18), border_radius=8)
        win.blit(img, (cx - img.get_width() / 2, top + 1))

    def ui_bubble(self, win, text, cx, top) -> None:
        txt = self.fonts()[1].render(text, True, self.INK)
        w = txt.get_width() + 20
        bx = min(max(8, cx - w / 2), win.get_width() - w - 8)
        by = max(48, top - 4)
        pygame.draw.rect(win, self.INK, (bx - 2, by - 2, w + 4, 34), border_radius=12)
        pygame.draw.rect(win, self.CREAM, (bx, by, w, 30), border_radius=10)
        pygame.draw.polygon(win, self.CREAM, [(cx - 6, by + 28), (cx + 6, by + 28), (cx, by + 38)])
        win.blit(txt, (bx + 10, by + 7))

    def ui_hud(self, win, info) -> None:
        big, small = self.fonts()
        x = 12
        for label, value in info["chips"]:
            a = small.render(label, True, (226, 180, 136))
            b = big.render(value, True, self.CREAM)
            w = a.get_width() + b.get_width() + 26
            self._panel(win, (x, 8, w, 32))
            win.blit(a, (x + 10, 17))
            win.blit(b, (x + 16 + a.get_width(), 14))
            x += w + 8
        k = small.render(info["keys"], True, (226, 190, 160))
        win.blit(small.render(info["keys"], True, self.INK), (win.get_width() - k.get_width() - 13, 19))
        win.blit(k, (win.get_width() - k.get_width() - 14, 17))

    def ui_hint(self, win, text) -> None:
        img = self.fonts()[0].render(text, True, self.CREAM)
        w = img.get_width() + 32
        self._panel(win, (win.get_width() / 2 - w / 2, win.get_height() - 48, w, 36))
        win.blit(img, (win.get_width() / 2 - img.get_width() / 2, win.get_height() - 40))

    def ui_flash(self, win, text) -> None:
        img = self.fonts()[0].render(text, True, self.INK)
        w = img.get_width() + 32
        self._panel(win, (win.get_width() / 2 - w / 2, 50, w, 34), fill=(250, 206, 110), edge=(255, 238, 190))
        win.blit(img, (win.get_width() / 2 - img.get_width() / 2, 57))


# ====================================================================== neon
class NeonRenderer(StyledRenderer):
    NAME = "neon"
    PLAYER = [(40, 220, 255), (255, 150, 40)]
    SKIN = [(220, 250, 255), (255, 236, 200)]
    WIRE = {"red": (255, 64, 96), "green": (64, 255, 136), "yellow": (255, 232, 64)}
    KEY, KEY_DARK = (255, 240, 96), (150, 120, 20)
    TELE = (96, 236, 255)
    PLATFORM = (196, 124, 255)
    CRUMBLE, CRUMBLE_SHADE = (255, 184, 96), (120, 70, 30)
    BG = (8, 6, 20)
    FILL = (18, 14, 42)
    EDGE_TOP, EDGE_SIDE, EDGE_LOW = (255, 72, 204), (136, 84, 255), (84, 52, 184)
    THIN = (96, 255, 222)
    SPIKE = (255, 64, 104)
    DUST, SPARK, TRAIL = (150, 130, 255), (255, 255, 255), (255, 240, 96)
    LABEL_BG, LABEL_FG = (10, 8, 26), (236, 250, 255)
    PAL = (64, 255, 136)

    def __init__(self, world, juice: bool = True):
        super().__init__(world, juice)
        self.scan = pygame.Surface((VW, VH), pygame.SRCALPHA)
        for y in range(0, VH, 2):
            self.scan.fill((0, 0, 0, 44), (0, y + 1, VW, 1))
        self.grid_far = self._make_grid(48, (20, 14, 46))
        self.grid_near = self._make_grid(32, (36, 20, 72))
        self.stars = pygame.Surface((VW, 384), pygame.SRCALPHA)
        for i in range(70):
            c = ((120, 110, 200), (200, 120, 255), (120, 220, 255))[i % 3]
            self.stars.set_at((h2(i, 1) % VW, h2(i, 2) % 384), c)

    def _make_grid(self, step, col):
        s = pygame.Surface((VW, step * 4), pygame.SRCALPHA)
        for x in range(step // 2 + (VW % step) // 2, VW, step):
            s.fill(col, (x, 0, 1, s.get_height()))
        for y in range(0, s.get_height(), step):
            s.fill(col, (0, y, VW, 1))
        return s

    def draw_backdrop(self, surf, world, cy, fr) -> None:
        surf.fill(self.BG)
        blit_tiled_y(surf, self.stars, cy * 0.08)
        blit_tiled_y(surf, self.grid_far, cy * 0.2)
        blit_tiled_y(surf, self.grid_near, cy * 0.45)
        for i in range(5):  # data streaks falling down the far grid
            x = 16 + (VW % 32) // 2 + (h2(i, 31) % 13) * 32
            y = (h2(i, 32) % 400 + fr * (1.2 + 0.3 * i) - cy * 0.45) % 360 - 40
            for k in range(6):
                surf.fill(mix(self.BG, self.EDGE_SIDE, 0.9 - 0.14 * k), (x, int(y) - k * 3, 1, 3))
        pulse = (fr // 4) % 12  # rails of light climbing the side walls
        for y in range(-12, VH, 12):
            yy = y + 12 - pulse - cy % 12
            surf.fill(self.EDGE_TOP, (1, yy, 2, 5))
            surf.fill(self.TELE, (VW - 3, yy, 2, 5))

    def post(self, surf, fr) -> None:
        small = pygame.transform.smoothscale(surf, (VW // 4, VH // 4))
        small.fill((120, 120, 120), special_flags=pygame.BLEND_RGB_MULT)
        surf.blit(pygame.transform.smoothscale(small, (VW, VH)), (0, 0), special_flags=pygame.BLEND_RGB_ADD)
        surf.blit(self.scan, (0, 0))

    # -- tiles
    def tile_solid(self, s, world, r, c, x, y) -> None:
        mask, var = edge_mask(world, r, c), h2(r, c) % 4

        def paint(t):
            t.fill(self.FILL)
            if var == 0:  # a bit of circuit trace
                t.fill((34, 26, 72), (4, 7, 7, 1))
                t.fill((34, 26, 72), (10, 7, 1, 5))
                t.fill((60, 44, 120), (10, 12, 1, 1))
            elif var == 1:
                t.fill((34, 26, 72), (6, 4, 1, 1))
                t.fill((34, 26, 72), (11, 10, 1, 1))
            if mask & 2:
                t.fill(self.EDGE_LOW, (0, T - 1, T, 1))
            if mask & 4:
                t.fill(self.EDGE_SIDE, (0, 0, 1, T))
            if mask & 8:
                t.fill(self.EDGE_SIDE, (T - 1, 0, 1, T))
            if mask & 1:
                t.fill(self.EDGE_TOP, (0, 0, T, 2))
                t.fill(dim(self.EDGE_TOP, 0.35), (0, 2, T, 1))

        s.blit(self.cached(("solid", mask, var), T, T, paint), (x, y))

    def tile_spike(self, s, world, r, c, x, y) -> None:
        s.fill(self.FILL, (x, y + 11, T, 5))
        flick = mix(self.SPIKE, WHITE, 0.5) if (world.frame // 10 + c) % 6 == 0 else self.SPIKE
        for k in range(4):
            pts = [(x + k * 4, y + 11), (x + k * 4 + 2, y + 2), (x + k * 4 + 4, y + 11)]
            pygame.draw.polygon(s, (60, 10, 34), pts)
            pygame.draw.lines(s, flick, False, pts)
        s.fill(self.SPIKE, (x, y + 11, T, 1))

    def _beam(self, s, x, y, col) -> None:
        s.fill(col, (x, y, T, 2))
        s.fill(dim(col, 0.3), (x, y + 2, T, 2))
        s.fill(dim(col, 0.6), (x + 2, y + 3, 2, 1))
        s.fill(dim(col, 0.6), (x + 10, y + 3, 2, 1))

    def tile_thin(self, s, world, r, c, x, y) -> None:
        self._beam(s, x, y, self.THIN)

    def tile_colour(self, s, world, r, c, x, y, pid) -> None:
        col = self.PLAYER[pid]
        s.fill(col, (x, y, T, 2))
        for k in range(0, T, 4):
            s.fill(dim(col, 0.55), (x + k, y + 2, 2, 3))

    def tile_spring(self, s, world, r, c, x, y, fr) -> None:
        self._beam(s, x, y, self.THIN)
        g = self.WIRE["green"]
        up = (fr // 6) % 3
        for k in range(2):  # chevrons pumping upward
            yy = y - 3 - k * 3 - up
            pygame.draw.lines(s, g if k == 0 else dim(g, 0.6), False, [(x + 3, yy + 2), (x + 8, yy), (x + 12, yy + 2)])

    def tile_crumble(self, s, world, r, c, x, y, v, fr) -> None:
        if v >= 0:
            jit = (fr % 4 < 2) * (1 if v > 0 else 0)
            col = self.CRUMBLE if not (v > 0 and fr % 6 < 3) else WHITE
            for k in range(0, T, 4):
                s.fill(col, (x + jit + k, y, 3, 2))
                s.fill(self.CRUMBLE_SHADE, (x + jit + k + 1, y + 2, 2, 2))
        elif 1 - (-v) / C.CRUMBLE_RESPAWN > 0.6:
            for k in range(0, T, 4):
                s.fill(self.CRUMBLE_SHADE, (x + k, y, 2, 1))

    def tile_grate(self, s, world, r, c, x, y) -> None:
        def paint(t):
            for a in range(1, T, 4):
                for b in range(1, T, 4):
                    t.fill((104, 80, 190), (a, b, 2, 2))
            pygame.draw.rect(t, (60, 44, 130), (0, 0, T, T), 1)

        s.blit(self.cached("grate", T, T, paint), (x, y))

    def draw_lock(self, s, x, y, fr) -> None:
        s.fill((40, 32, 8), (x, y, T, T))
        pygame.draw.rect(s, self.KEY, (x, y, T, T), 1)
        pygame.draw.rect(s, self.KEY if (fr // 20) % 2 else self.KEY_DARK, (x + 3, y + 3, T - 6, T - 6), 1)
        s.fill(self.KEY, (x + 7, y + 6, 2, 2))
        s.fill(self.KEY, (x + 7, y + 8, 1, 3))

    def draw_gate(self, s, sw, x, y, col, fr) -> None:
        if sw.solid:  # laser bars
            s.fill(dim(col, 0.18), (x, y, T, T))
            for i, k in enumerate((3, 8, 13)):
                hot = (fr // 3 + i + sw.ty) % 5 == 0
                s.fill(WHITE if hot else col, (x + k - 1, y, 1, T))
                s.fill(dim(col, 0.5), (x + k, y, 1, T))
        else:
            for k in range(0, T, 4):
                s.fill(dim(col, 0.5), (x + 3, y + k, 1, 1))
                s.fill(dim(col, 0.5), (x + 12, y + k + 2, 1, 1))

    def draw_bridge(self, s, sw, x, y, col, fr) -> None:
        if sw.on:
            self._beam(s, x, y, col)
        else:
            for k in range(1, T, 5):
                s.fill(dim(col, 0.55), (x + k, y + 1, 1, 1))

    def draw_button(self, s, sw, x, y, col, fr) -> None:
        s.fill(dim(col, 0.5), (x + 1, y + 15, T - 2, 1))
        if sw.on:
            s.fill(WHITE, (x + 3, y + 13, T - 6, 2))
            s.fill(col, (x + 2, y + 12, T - 4, 1))
        else:
            pygame.draw.rect(s, dim(col, 0.25), (x + 3, y + 10, T - 6, 5))
            pygame.draw.rect(s, col, (x + 3, y + 10, T - 6, 5), 1)

    def draw_lever(self, s, sw, x, y, col, fr) -> None:
        pygame.draw.rect(s, self.FILL, (x + 4, y + 12, 8, 4))
        pygame.draw.rect(s, self.EDGE_SIDE, (x + 4, y + 12, 8, 4), 1)
        tip = (x + (13 if sw.on else 3), y + 4)
        pygame.draw.line(s, WHITE, (x + 8, y + 12), tip)
        pygame.draw.circle(s, col, tip, 3)
        pygame.draw.circle(s, WHITE, tip, 1)

    def draw_teleporter_end(self, s, tp, end, cy, frame, charge) -> None:
        rx, ry, rw, rh = Teleporter.door_rect(end)
        x, y = rx, ry - cy
        col = self.KEY if tp.locked else self.TELE
        pygame.draw.rect(s, (6, 8, 22), (x - 1, y - 2, rw + 2, rh + 2))
        pygame.draw.rect(s, col, (x - 1, y - 2, rw + 2, rh + 2), 1)
        s.fill(WHITE, (x - 1, y - 2, 2, 1))
        s.fill(WHITE, (x + rw - 1, y - 2, 2, 1))
        if tp.locked:
            pygame.draw.line(s, self.KEY_DARK, (x + 1, y), (x + rw - 2, y + rh - 2))
            pygame.draw.line(s, self.KEY_DARK, (x + rw - 2, y), (x + 1, y + rh - 2))
            pygame.draw.rect(s, (6, 8, 22), (x + 3, y + 12, 8, 8))
            pygame.draw.rect(s, self.KEY, (x + 3, y + 12, 8, 8), 1)
            s.fill(self.KEY, (x + 6, y + 15, 2, 3))
        else:
            for k in range(5):  # bars scanning upward
                yy = y + rh - 3 - (frame // 2 + k * 6) % (rh - 3)
                s.fill(dim(self.TELE, 0.35 + 0.13 * k), (x + 2, yy, rw - 4, 1))
            if charge:
                h = int((rh - 2) * charge)
                s.fill(WHITE, (x + 1, y + rh - h, rw - 2, 1))
                pygame.draw.rect(s, self.TELE, (x + 1, y + rh - h, rw - 2, h), 1)

    def draw_platform(self, s, p, x, y, col, cy) -> None:
        if p.wire is not None:
            x0, y0 = round(p.x0), round(p.y0) - cy
            pygame.draw.line(s, dim(col, 0.3), (x0 + p.w // 2, y0), (x0 + p.w // 2 + round(p.path_dx),
                                                                    y0 + round(p.path_dy)))
        pygame.draw.rect(s, dim(col, 0.22), (x, y, p.w, p.h))
        pygame.draw.rect(s, col, (x, y, p.w, p.h), 1)
        s.fill(WHITE, (x + 2, y, p.w - 4, 1))
        s.fill(col, (x + p.w // 2 - 2, y + p.h, 4, 2))  # thruster

    def draw_box(self, s, b, x, y) -> None:
        amber = (255, 176, 56)
        s.fill((34, 22, 10), (x, y, b.w, b.h))
        pygame.draw.rect(s, amber, (x, y, b.w, b.h), 1)
        pygame.draw.rect(s, dim(amber, 0.5), (x + 4, y + 4, b.w - 8, b.h - 8), 1)
        for dx, dy in ((2, 2), (b.w - 3, 2), (2, b.h - 3), (b.w - 3, b.h - 3)):
            s.fill(WHITE, (x + dx, y + dy, 1, 1))

    def draw_key(self, s, x, y) -> None:
        x, y = round(x), round(y)
        pygame.draw.rect(s, self.KEY, (x, y + 1, 4, 4), 1)
        s.fill(WHITE, (x + 1, y + 2, 2, 2))
        s.fill(self.KEY, (x + 4, y + 2, 6, 2))
        s.fill(WHITE, (x + 4, y + 2, 6, 1))
        s.fill(self.KEY, (x + 7, y + 4, 1, 2))
        s.fill(self.KEY, (x + 9, y + 4, 1, 2))

    def draw_person(self, s, p, x, y, frame) -> None:
        col = self.body_colour(p.id)
        fill, lite = dim(col, 0.2), mix(col, WHITE, 0.7)
        f = p.facing
        pose, step, bob = self.pose(p, frame)
        # legs: two bright struts
        if pose == "jump":
            s.fill(col, (x + 3, y + 12, 2, 2))
            s.fill(col, (x + 7, y + 12, 2, 2))
            flame = (255, 240, 120) if frame % 4 < 2 else WHITE  # thrusters
            s.fill(flame, (x + 3, y + 14, 2, 1 + frame % 2))
            s.fill(flame, (x + 7, y + 14, 2, 2 - frame % 2))
        elif pose == "walk":
            a, b = [(0, 2), (1, 1), (2, 0), (1, 1)][step]
            s.fill(col, (x + 2 + a, y + 12, 2, 4))
            s.fill(col, (x + 8 - b, y + 12, 2, 4))
        else:
            s.fill(col, (x + 3, y + 12, 2, 4))
            s.fill(col, (x + 7, y + 12, 2, 4))
        # chassis
        pygame.draw.rect(s, fill, (x + 2, y + 6 + bob, 8, 6 - bob))
        pygame.draw.rect(s, col, (x + 2, y + 6 + bob, 8, 6 - bob), 1)
        s.fill(lite if (frame // 20) % 2 else col, (x + 5, y + 8 + bob, 2, 2))  # core light
        # arms
        if p.punch_timer:
            ax = x + 10 if f > 0 else x - 4
            s.fill(col, (ax, y + 7, 6, 1))
            fx = ax + (4 if f > 0 else -1)
            s.fill(WHITE, (fx, y + 5, 3, 4))
            pygame.draw.rect(s, col, (fx, y + 5, 3, 4), 1)
        elif pose == "jump" or p.holding:
            s.fill(col, (x, y + 2, 1, 6))
            s.fill(col, (x + 11, y + 2, 1, 6))
            s.fill(lite, (x, y + 1, 2, 2))
            s.fill(lite, (x + 10, y + 1, 2, 2))
        else:
            swing = [0, 1, 0, -1][step] if pose == "walk" else 0
            s.fill(col, (x, y + 7 + bob + swing, 1, 4))
            s.fill(col, (x + 11, y + 7 + bob - swing, 1, 4))
        # head: box, visor, antenna
        pygame.draw.rect(s, fill, (x + 2, y + bob, 8, 6))
        pygame.draw.rect(s, col, (x + 2, y + bob, 8, 6), 1)
        vx = x + (5 if f > 0 else 3)
        s.fill(lite, (vx, y + 2 + bob, 4, 2))
        s.fill(WHITE, (vx + (2 if f > 0 else 0), y + 2 + bob, 2, 1))
        s.fill(col, (x + 6 - f, y - 2 + bob, 1, 2))
        if (frame // 15 + p.id) % 2:
            s.fill(WHITE, (x + 6 - f, y - 3 + bob, 1, 1))

    def draw_particle(self, s, kind, x, y, k, col, size) -> None:
        if kind == "ring":
            r = round(2 + (1 - k) * 10)
            pts = [(x, y - r), (x + r, y), (x, y + r), (x - r, y)]
            pygame.draw.polygon(s, mix(self.BG, col, 0.3 + 0.7 * k), pts, 1)
        elif kind in ("dot", "dust"):
            c = WHITE if k > 0.75 else (col if k > 0.35 else dim(col, 0.5))
            if kind == "dust":
                s.fill(c, (x, y, 2 if k > 0.5 else 1, 1))
            else:
                s.fill(c, (x, y, 1, size + 1 if k > 0.5 else 1))
        elif kind == "trail":
            s.fill(mix(self.BG, col, k), (x - 1, y, 3 if k > 0.5 else 1, 1))
            s.fill(mix(self.BG, self.EDGE_TOP, k * 0.8), (x, y + 1, 1, 1))
        else:
            super().draw_particle(s, kind, x, y, k, col, size)

    def draw_flag(self, s, x, y, col, fr) -> None:
        s.fill(WHITE, (x, y - 11, 1, 11))
        blink = (fr // 10) % 2
        # a marker diamond over a beam
        pygame.draw.polygon(s, col if blink else WHITE, [(x, y - 18), (x + 3, y - 14), (x, y - 10), (x - 3, y - 14)], 1)
        s.fill(col, (x - 3, y - 1, 7, 1))

    def draw_intent_dot(self, s, x, y, col) -> None:
        s.fill(col, (x, y, 2, 1))

    # -- text: the 3x5 pixel font, big
    def _glow_text(self, win, text, x, y, col, scale=3) -> int:
        return pix_text(win, text, x, y, col, scale)

    def _frame(self, win, rect, col) -> None:
        x, y, w, h = [int(v) for v in rect]
        n = 6
        pts = [(x + n, y), (x + w, y), (x + w, y + h - n), (x + w - n, y + h), (x, y + h), (x, y + n)]
        pygame.draw.polygon(win, (10, 8, 28), pts)
        pygame.draw.polygon(win, col, pts, 2)

    def ui_label(self, win, text, cx, top, pid, mine) -> None:
        col = self.body_colour(pid) if mine else (190, 170, 255)
        w = pix_width(text, 2)
        x, y = int(cx - w / 2), int(top + 4)
        pygame.draw.rect(win, (10, 8, 28), (x - 4, y - 3, w + 8, 16))
        pix_text(win, text, x, y, col, 2)
        win.fill(col, (x - 4, y + 13, w + 8, 2))

    def ui_bubble(self, win, text, cx, top) -> None:
        w = pix_width(text, 2) + 20
        bx = int(min(max(8, cx - w / 2), win.get_width() - w - 8))
        by = int(max(48, top - 2))
        self._frame(win, (bx, by, w, 26), self.WIRE["green"])
        pix_text(win, text, bx + 10, by + 8, WHITE, 2)

    def ui_hud(self, win, info) -> None:
        x = 12
        for i, (label, value) in enumerate(info["chips"]):
            col = (self.EDGE_TOP, self.TELE, self.EDGE_SIDE)[i % 3]
            w = pix_width(label, 2) + pix_width(value, 3) + 30
            self._frame(win, (x, 8, w, 30), col)
            pix_text(win, label, x + 10, 19, col, 2)
            self._glow_text(win, value, x + 20 + pix_width(label, 2), 15, WHITE)
            x += w + 8
        w = pix_width(info["keys"], 2)
        pix_text(win, info["keys"], win.get_width() - w - 14, 18, (150, 120, 255), 2)

    def ui_hint(self, win, text) -> None:
        w = pix_width(text, 3)
        scale = 3 if w < win.get_width() - 60 else 2
        w = pix_width(text, scale)
        x = int(win.get_width() / 2 - w / 2)
        self._frame(win, (x - 14, win.get_height() - 46, w + 28, 14 + 5 * scale + 6), self.TELE)
        self._glow_text(win, text, x, win.get_height() - 36, self.TELE, scale)

    def ui_flash(self, win, text) -> None:
        scale = 3 if pix_width(text, 3) < win.get_width() - 60 else 2
        w = pix_width(text, scale)
        x = int(win.get_width() / 2 - w / 2)
        self._frame(win, (x - 14, 48, w + 28, 14 + 5 * scale + 6), self.KEY)
        self._glow_text(win, text, x, 58, self.KEY, scale)


# ====================================================================== paper
class PaperRenderer(StyledRenderer):
    NAME = "paper"
    PAPER = (245, 241, 230)
    INK = (44, 48, 72)
    PENCIL = (166, 164, 166)
    HATCH = (190, 186, 178)
    FILL = (234, 229, 215)
    BLANK = (253, 251, 244)
    PLAYER = [(64, 124, 214), (238, 126, 54)]
    SKIN = [(253, 251, 244), (253, 251, 244)]
    WIRE = {"red": (220, 70, 70), "green": (62, 160, 98), "yellow": (232, 176, 32)}
    KEY, KEY_DARK = (250, 216, 70), (44, 48, 72)
    TELE = (120, 190, 240)
    PLATFORM = (150, 120, 200)
    CRUMBLE, CRUMBLE_SHADE = (120, 116, 120), (166, 164, 166)
    BG = PAPER
    DUST, SPARK, TRAIL = (120, 120, 132), (44, 48, 72), (232, 176, 32)
    LABEL_BG, LABEL_FG = (253, 251, 244), (44, 48, 72)
    PAL = (62, 160, 98)
    AIM = (44, 48, 72)
    FONT_SIZES = (28, 22)

    def __init__(self, world, juice: bool = True):
        super().__init__(world, juice)
        self.page = pygame.Surface((VW, VH))
        self.page.fill(self.PAPER)
        for i in range(2600):  # paper grain
            v = h2(i, 5) % 3
            c = (238, 233, 220) if v == 0 else (250, 247, 238)
            self.page.fill(c, (h2(i, 1) % VW, h2(i, 2) % VH, 1 + v % 2, 1))
        self.rules = pygame.Surface((VW, T * 4), pygame.SRCALPHA)  # squared paper, one square per tile
        ox = self.ox % T
        for x in range(ox, VW, T):
            self.rules.fill((214, 226, 236), (x, 0, 1, T * 4))
        for y in range(0, T * 4, T):
            self.rules.fill((214, 226, 236), (0, y, VW, 1))
        self.doodles = self._make_doodles()

    def _make_doodles(self):
        """Faint pencil sketches in the margin of the world: clouds, peaks, stars, birds."""
        s = pygame.Surface((VW, 520), pygame.SRCALPHA)
        col = (204, 202, 198)
        for i in range(13):
            x, y = 24 + h2(i, 41) % (VW - 70), 20 + i * 38 + h2(i, 42) % 16
            kind = i % 5
            if kind == 0:  # cloud
                for k in range(3):
                    pygame.draw.arc(s, col, (x + k * 11, y - (5 if k == 1 else 0), 16, 14), 0, math.pi, 1)
                pygame.draw.line(s, col, (x, y + 7), (x + 38, y + 7))
            elif kind == 1:  # peaks
                pygame.draw.lines(s, col, False, [(x, y + 16), (x + 12, y), (x + 20, y + 9), (x + 30, y - 6), (x + 46, y + 16)])
                pygame.draw.lines(s, col, False, [(x + 26, y), (x + 30, y + 3), (x + 34, y)])
            elif kind == 2:  # star
                pts = []
                for k in range(10):
                    a, rr = -math.pi / 2 + k * math.pi / 5, 9 if k % 2 == 0 else 4
                    pts.append((x + 10 + math.cos(a) * rr, y + 8 + math.sin(a) * rr))
                pygame.draw.polygon(s, col, pts, 1)
            elif kind == 3:  # birds
                for k in range(3):
                    bx, by = x + k * 14, y + (k % 2) * 6
                    pygame.draw.lines(s, col, False, [(bx, by), (bx + 3, by + 3), (bx + 6, by)])
            else:  # spiral
                pts = [(x + 10 + math.cos(a / 3) * a * 0.45, y + 8 + math.sin(a / 3) * a * 0.45) for a in range(0, 30)]
                pygame.draw.lines(s, col, False, pts)
        return s

    def draw_backdrop(self, surf, world, cy, fr) -> None:
        surf.blit(self.page, (0, 0))
        blit_tiled_y(surf, self.doodles, cy * 0.35)
        blit_tiled_y(surf, self.rules, cy)
        surf.fill((230, 150, 150), (2, 0, 1, VH))  # margin line
        r0 = cy // T
        for r in range(r0, r0 + VH // T + 2):  # ruler ticks up the right edge, numbered by height
            y = r * T - cy
            up = world.rows - r
            surf.fill(self.PENCIL, (VW - (5 if up % 5 == 0 else 3), y, 5, 1))

    # -- tiles
    def tile_solid(self, s, world, r, c, x, y) -> None:
        mask, var = edge_mask(world, r, c), h2(r, c) % 3

        def paint(t):
            t.fill(self.FILL)
            for a in range(T):
                for b in range(T):
                    if (a + b) % 8 == 0:
                        t.set_at((a, b), self.HATCH)
            if mask & 2:
                t.fill(self.INK, (0, T - 1, T, 1))
            if mask & 4:
                t.fill(self.INK, (0, 0, 1, T))
            if mask & 8:
                t.fill(self.INK, (T - 1, 0, 1, T))
            if mask & 1:
                t.fill(self.INK, (0, 0, T, 2))
                k = 2 + h2(var, 3) % 10  # the pen wobbles
                t.fill(self.INK, (k, 2, 3, 1))
                t.fill(self.FILL, (h2(var, 4) % 13, 1, 2, 1))

        s.blit(self.cached(("solid", mask, var), T, T, paint), (x, y))

    def tile_spike(self, s, world, r, c, x, y) -> None:
        s.fill(self.FILL, (x, y + 11, T, 5))
        for k in range(4):
            pts = [(x + k * 4, y + 11), (x + k * 4 + 2, y + 2), (x + k * 4 + 4, y + 11)]
            pygame.draw.polygon(s, self.BLANK, pts)
            pygame.draw.lines(s, self.INK, False, pts)
            s.fill(self.WIRE["red"], (x + k * 4 + 2, y + 2, 1, 2))
        s.fill(self.INK, (x, y + 11, T, 1))

    def _stroke(self, s, x, y, col=None) -> None:
        """A ruled line with pencil ticks hanging under it; `col` adds a marker stripe."""
        if col is not None:
            s.fill(mix(col, self.PAPER, 0.25), (x, y, T, 4))
            s.fill(col, (x, y, T, 2))
            s.fill(self.INK, (x, y + 4, T, 1))
        else:
            s.fill(self.INK, (x, y, T, 2))
            for k in range(1, T, 3):
                s.fill(self.PENCIL, (x + k, y + 2, 1, 2 + (k % 2)))

    def tile_thin(self, s, world, r, c, x, y) -> None:
        self._stroke(s, x, y)

    def tile_colour(self, s, world, r, c, x, y, pid) -> None:
        self._stroke(s, x, y, self.PLAYER[pid])

    def tile_spring(self, s, world, r, c, x, y, fr) -> None:
        self._stroke(s, x, y)
        g = self.WIRE["green"]
        pygame.draw.lines(s, self.INK, False, [(x + 4, y - 1), (x + 11, y - 2), (x + 4, y - 3), (x + 11, y - 4)])
        s.fill(g, (x + 3, y - 6, 10, 2))
        s.fill(self.INK, (x + 3, y - 4, 10, 1))

    def tile_crumble(self, s, world, r, c, x, y, v, fr) -> None:
        if v >= 0:
            jit = (fr % 4 < 2) * (1 if v > 0 else 0)
            for k in range(0, T, 4):  # a dashed, unsure line
                s.fill(self.INK, (x + jit + k, y, 3, 2))
            pygame.draw.line(s, self.PENCIL, (x + jit + 5, y + 2), (x + jit + 7, y + 4))
            pygame.draw.line(s, self.PENCIL, (x + jit + 11, y + 2), (x + jit + 10, y + 4))
        elif 1 - (-v) / C.CRUMBLE_RESPAWN > 0.6:
            for k in range(0, T, 4):
                s.fill(self.PENCIL, (x + k, y, 2, 1))

    def tile_grate(self, s, world, r, c, x, y) -> None:
        def paint(t):
            for k in range(3, T, 5):
                t.fill(self.PENCIL, (k, 0, 1, T))
                t.fill(self.PENCIL, (0, k, T, 1))
            for k in range(0, T, 4):
                t.fill(self.INK, (k, 0, 2, 1))
                t.fill(self.INK, (k, T - 1, 2, 1))
                t.fill(self.INK, (0, k, 1, 2))
                t.fill(self.INK, (T - 1, k, 1, 2))

        s.blit(self.cached("grate", T, T, paint), (x, y))

    def draw_lock(self, s, x, y, fr) -> None:
        s.fill(self.KEY, (x + 1, y + 1, T - 1, T - 1))
        pygame.draw.rect(s, self.INK, (x, y, T, T), 1)
        pygame.draw.circle(s, self.INK, (x + 8, y + 6), 2)
        s.fill(self.INK, (x + 7, y + 7, 2, 5))

    def draw_gate(self, s, sw, x, y, col, fr) -> None:
        if sw.solid:  # coloured in with a marker, not quite inside the lines
            s.fill(mix(col, self.PAPER, 0.3), (x + 2, y, T - 3, T))
            for k in range(-T, T, 4):
                pygame.draw.line(s, col, (x + 2 + max(0, k), y + max(0, -k)), (x + min(T - 2, k + T), y + min(T, T - k) - 1))
            s.fill(self.INK, (x + 1, y, 1, T))
            s.fill(self.INK, (x + T - 2, y, 1, T))
        else:
            for k in range(0, T, 4):
                s.fill(mix(col, self.PAPER, 0.3), (x + 1, y + k, 1, 2))
                s.fill(mix(col, self.PAPER, 0.3), (x + T - 2, y + k + 2, 1, 2))

    def draw_bridge(self, s, sw, x, y, col, fr) -> None:
        if sw.on:
            self._stroke(s, x, y, col)
        else:
            for k in range(1, T, 5):
                s.fill(mix(col, self.PAPER, 0.3), (x + k, y + 1, 2, 1))

    def draw_button(self, s, sw, x, y, col, fr) -> None:
        s.fill(self.INK, (x + 1, y + 15, T - 2, 1))
        if sw.on:
            s.fill(col, (x + 3, y + 13, T - 6, 2))
            s.fill(self.INK, (x + 3, y + 12, T - 6, 1))
        else:
            s.fill(col, (x + 4, y + 11, T - 7, 4))
            pygame.draw.rect(s, self.INK, (x + 3, y + 10, T - 6, 5), 1)

    def draw_lever(self, s, sw, x, y, col, fr) -> None:
        s.fill(self.BLANK, (x + 4, y + 12, 8, 4))
        pygame.draw.rect(s, self.INK, (x + 4, y + 12, 8, 4), 1)
        tip = (x + (13 if sw.on else 3), y + 4)
        pygame.draw.line(s, self.INK, (x + 8, y + 12), tip)
        pygame.draw.circle(s, col, tip, 3)
        pygame.draw.circle(s, self.INK, tip, 3, 1)

    def draw_teleporter_end(self, s, tp, end, cy, frame, charge) -> None:
        rx, ry, rw, rh = Teleporter.door_rect(end)
        x, y = rx, ry - cy
        body = (x - 1, y - 2, rw + 2, rh + 2)
        pygame.draw.rect(s, self.BLANK, body, border_top_left_radius=6, border_top_right_radius=6)
        if tp.locked:
            for k in range(-rh, rw, 4):
                pygame.draw.line(s, self.HATCH, (x + max(0, k), y + max(0, -k)), (x + min(rw, k + rh) - 1, y + min(rh, rw - k) - 1))
            s.fill(self.KEY, (x + 3, y + 14, 8, 6))
            pygame.draw.rect(s, self.INK, (x + 3, y + 14, 8, 6), 1)
            pygame.draw.rect(s, self.INK, (x + 5, y + 10, 4, 5), 1)
        else:
            boil = (frame // 10) % 3  # a scribbled swirl that redraws itself
            pts = []
            for a in range(0, 26):
                rr = 0.5 + a * 0.2
                pts.append((x + rw / 2 + math.cos(a / 2.2 + boil * 2.1) * rr, y + rh / 2 + math.sin(a / 2.2 + boil * 2.1) * rr * 1.9))
            pygame.draw.lines(s, self.TELE, False, pts, 2)
            if charge:
                h = int((rh - 2) * charge)
                s.fill(self.TELE, (x + 1, y + rh - h, rw - 2, h))
        pygame.draw.rect(s, self.INK, body, 1, border_top_left_radius=6, border_top_right_radius=6)
        s.fill(self.INK, (x + rw - 4, y + rh // 2 + 2, 2, 2))

    def draw_platform(self, s, p, x, y, col, cy) -> None:
        if p.wire is not None:
            x0, y0 = round(p.x0), round(p.y0) - cy
            ax, ay = x0 + p.w // 2, y0
            bx, by = ax + round(p.path_dx), ay + round(p.path_dy)
            n = max(1, int(math.hypot(bx - ax, by - ay) // 6))
            for k in range(n + 1):
                s.fill(self.PENCIL, (round(ax + (bx - ax) * k / n), round(ay + (by - ay) * k / n), 1, 3))
        s.fill(self.BLANK, (x, y, p.w, p.h))
        s.fill(col, (x + 2, y + 1, p.w - 3, 2))
        pygame.draw.rect(s, self.INK, (x, y, p.w, p.h), 1)

    def draw_box(self, s, b, x, y) -> None:
        s.fill(self.BLANK, (x, y, b.w, b.h))
        for k in range(-b.h, b.w, 4):
            pygame.draw.line(s, self.HATCH, (x + max(0, k), y + max(0, -k)), (x + min(b.w, k + b.h) - 1, y + min(b.h, b.w - k) - 1))
        pygame.draw.rect(s, self.INK, (x, y, b.w, b.h), 1)
        pygame.draw.rect(s, self.INK, (x + 3, y + 3, b.w - 6, b.h - 6), 1)

    def draw_key(self, s, x, y) -> None:
        x, y = round(x), round(y)
        s.fill(self.KEY, (x - 1, y, 12, 6))  # highlighter swipe
        pygame.draw.rect(s, self.INK, (x, y + 1, 4, 4), 1)
        s.fill(self.INK, (x + 4, y + 2, 6, 1))
        s.fill(self.INK, (x + 7, y + 3, 1, 2))
        s.fill(self.INK, (x + 9, y + 3, 1, 2))

    def draw_person(self, s, p, x, y, frame) -> None:
        col, ink = self.body_colour(p.id), self.INK
        f = p.facing
        pose, step, bob = self.pose(p, frame)
        boil = (frame // 12 + p.id) % 2  # the line "boils" like a flip-book
        # legs: single pen strokes
        if pose == "jump":
            pygame.draw.line(s, ink, (x + 4, y + 11), (x + 2, y + 14))
            pygame.draw.line(s, ink, (x + 7, y + 11), (x + 9, y + 14))
        elif pose == "walk":
            a, b = [(0, 2), (1, 1), (2, 0), (1, 1)][step]
            pygame.draw.line(s, ink, (x + 4, y + 11), (x + 2 + a, y + 15))
            pygame.draw.line(s, ink, (x + 7, y + 11), (x + 9 - b, y + 15))
        else:
            pygame.draw.line(s, ink, (x + 4, y + 11), (x + 3, y + 15))
            pygame.draw.line(s, ink, (x + 7, y + 11), (x + 8, y + 15))
        if pose != "jump":
            s.fill(ink, (x + 2 + (1 if pose == "idle" else 0), y + 15, 2, 1))
            s.fill(ink, (x + 8, y + 15, 2, 1))
        # body: marker fill that misses the outline a little
        s.fill(col, (x + 3 + boil, y + 6 + bob, 6, 6 - bob))
        pygame.draw.rect(s, ink, (x + 3, y + 6 + bob, 6, 6 - bob), 1)
        # arms
        if p.punch_timer:
            ax = x + 9 if f > 0 else x - 3
            s.fill(ink, (ax, y + 7, 6, 1))
            fx = ax + (4 if f > 0 else -1)
            s.fill(self.BLANK, (fx, y + 5, 3, 4))
            pygame.draw.rect(s, ink, (fx, y + 5, 3, 4), 1)
        elif pose == "jump" or p.holding:
            pygame.draw.line(s, ink, (x + 3, y + 7), (x + 1, y + 2))
            pygame.draw.line(s, ink, (x + 8, y + 7), (x + 10, y + 2))
        else:
            swing = [0, 1, 0, -1][step] if pose == "walk" else 0
            pygame.draw.line(s, ink, (x + 3, y + 7 + bob), (x + 1, y + 10 + bob + swing))
            pygame.draw.line(s, ink, (x + 8, y + 7 + bob), (x + 10, y + 10 + bob - swing))
        # head: a round face, a tuft of marker hair
        pygame.draw.rect(s, self.BLANK, (x + 2, y + bob, 8, 7), border_radius=3)
        pygame.draw.rect(s, ink, (x + 2, y + bob, 8, 7), 1, border_radius=3)
        s.fill(col, (x + 3 + boil, y - 1 + bob, 5, 2))
        ex = x + (6 if f > 0 else 3)
        s.fill(ink, (ex, y + 3 + bob, 1, 2))
        s.fill(ink, (ex + 2, y + 3 + bob, 1, 2))

    def draw_offscreen_arrow(self, s, p, pts) -> None:
        pygame.draw.polygon(s, self.body_colour(p.id), pts)
        pygame.draw.polygon(s, self.INK, pts, 1)

    def draw_particle(self, s, kind, x, y, k, col, size) -> None:
        if kind == "dust":  # little pencilled puffs
            pygame.draw.circle(s, col, (x, y), 2 if k > 0.4 else 1, 1)
        elif kind == "ring":
            r = round(2 + (1 - k) * 9)
            n = 8
            for i in range(n):  # a dashed circle
                a0 = i * 2 * math.pi / n + (1 - k)
                pygame.draw.line(s, col, (x + math.cos(a0) * r, y + math.sin(a0) * r),
                                 (x + math.cos(a0 + 0.4) * r, y + math.sin(a0 + 0.4) * r))
        elif kind == "star":
            n = round(4 + (1 - k) * 5)
            for a in range(4):
                dx, dy = math.cos(a * math.pi / 4), math.sin(a * math.pi / 4)
                pygame.draw.line(s, self.INK, (x - dx * n, y - dy * n), (x - dx * 2, y - dy * 2))
                pygame.draw.line(s, self.INK, (x + dx * 2, y + dy * 2), (x + dx * n, y + dy * n))
        elif kind == "trail":
            if k > 0.2:
                s.fill(col, (x - 1, y, 3, 2 if k > 0.6 else 1))
        else:  # short pen dashes
            s.fill(col, (x, y, 2 if k > 0.4 else 1, 1))

    def draw_flag(self, s, x, y, col, fr) -> None:
        s.fill(self.INK, (x, y - 11, 1, 11))
        wave = (fr // 8) % 2
        pygame.draw.polygon(s, col, [(x + 1, y - 12), (x + 8, y - 9 + wave), (x + 1, y - 6)])
        s.fill(self.INK, (x - 2, y - 1, 5, 1))

    # -- text
    def _note(self, win, rect, fill=(252, 236, 150)) -> None:
        x, y, w, h = [int(v) for v in rect]
        win.fill((206, 200, 184), (x + 3, y + 4, w, h))
        win.fill(fill, (x, y, w, h))
        win.fill(mix(fill, (0, 0, 0), 0.08), (x, y + h - 4, w, 4))

    def ui_label(self, win, text, cx, top, pid, mine) -> None:
        f = self.fonts()[1]
        img = f.render(text, True, self.INK)
        w = img.get_width()
        win.fill(self.BLANK, (cx - w / 2 - 4, top - 1, w + 8, 20))
        win.blit(img, (cx - w / 2, top + 1))
        col = self.body_colour(pid) if mine else self.PENCIL
        win.fill(col, (cx - w / 2 - 4, top + 17, w + 8, 3))

    def ui_bubble(self, win, text, cx, top) -> None:
        txt = self.fonts()[1].render(text, True, self.INK)
        w = txt.get_width() + 20
        bx = min(max(8, cx - w / 2), win.get_width() - w - 8)
        by = max(48, top - 4)
        pygame.draw.rect(win, self.BLANK, (bx, by, w, 30), border_radius=12)
        pygame.draw.rect(win, self.INK, (bx, by, w, 30), 2, border_radius=12)
        pygame.draw.polygon(win, self.BLANK, [(cx - 6, by + 27), (cx + 6, by + 27), (cx, by + 38)])
        pygame.draw.lines(win, self.INK, False, [(cx - 6, by + 28), (cx, by + 38), (cx + 6, by + 28)], 2)
        win.blit(txt, (bx + 10, by + 7))

    def ui_hud(self, win, info) -> None:
        big, small = self.fonts()
        x = 14
        notes = [(252, 236, 150), (190, 226, 250), (252, 206, 190), (206, 236, 190), (236, 214, 248)]
        for i, (label, value) in enumerate(info["chips"]):
            a = small.render(label, True, (110, 108, 116))
            b = big.render(value, True, self.INK)
            w = a.get_width() + b.get_width() + 24
            self._note(win, (x, 8 + (i % 2) * 2, w, 30), notes[i % len(notes)])
            win.blit(a, (x + 8, 17 + (i % 2) * 2))
            win.blit(b, (x + 15 + a.get_width(), 13 + (i % 2) * 2))
            x += w + 10
        k = small.render(info["keys"], True, (110, 108, 116))
        win.blit(k, (win.get_width() - k.get_width() - 16, 17))

    def ui_hint(self, win, text) -> None:
        img = self.fonts()[0].render(text, True, self.INK)
        w = img.get_width() + 32
        x, y = int(win.get_width() / 2 - w / 2), win.get_height() - 48
        self._note(win, (x, y, w, 36), self.BLANK)
        win.fill((230, 150, 150), (x, y + 6, w, 2))
        win.blit(img, (x + 16, y + 12))

    def ui_flash(self, win, text) -> None:
        img = self.fonts()[0].render(text, True, self.INK)
        x = int(win.get_width() / 2 - img.get_width() / 2)
        win.fill((252, 232, 110), (x - 10, 56, img.get_width() + 20, 22))  # highlighter
        win.blit(img, (x, 56))


BY_NAME = {"cozy": CozyRenderer, "neon": NeonRenderer, "paper": PaperRenderer}
