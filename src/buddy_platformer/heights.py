"""The cozy style changes with altitude. Seven biomes, bottom to top:

  glade     mushroom glade on the forest floor: mossy loam, giant trunks, glowing mushrooms, spores
  treetops  the treetop village at dusk (the original cozy look): boughs, lanterns, fireflies, leaves
  cliffs    misty mountain cliffs: slate and snow, layered ridges, waterfalls, snowfall
  clouds    cloud islands at sunset: warm rock under cloud fluff, floating islands, petals, birds
  ruins     sky ruins at golden hour: sandstone blocks, floating temples, banners, ivy, sand motes
  stars     the night sky: indigo stone, moon moss, aurora, floating lanterns, shooting stars
  cosmos    beyond the sky: meteorite rock, frost crystals, nebula, ringed planet, drifting rocks

Above the first pass the tower goes on in laps (zones.py): the six sky biomes reshuffled, each lap
in a season (golden, frosted, blossom): a `Season` wraps a biome with a tinted palette, a colour
cast over its backdrop and its own weather (falling leaves, snow, petals).

`zone(h)` maps a height (tiles above the bottom floor) to (biome a, biome b, blend 0..1).
A biome owns its palette, its backdrop layers (built once), its tile cap and decorations, and
its ambient particles. The renderer (styles.CozyRenderer) lerps palettes, dithers tile
decorations and crossfades backdrops between neighbours, so nothing pops.

Rendering only. Nothing here touches the simulation."""
from __future__ import annotations

import math
from types import SimpleNamespace

import pygame

from . import config as C
from .render import h2, mix

T = C.TILE
VW, VH = C.VIEW_W, C.VIEW_H
WHITE = (255, 255, 255)

# ------------------------------------------------------------- altitude -> biome
# (zones.py: pure, shared with the world, which gives each biome's climbs their quirk)
from .zones import BLEND, FIRST, NB, SPAN, STEPS, zone  # noqa: E402,F401
from .zones import BASES as ORDER  # noqa: E402


def lerp_pal(a: dict, b: dict, k: float) -> dict:
    return {n: (mix(v, b[n], k) if isinstance(v, tuple) else v + (b[n] - v) * k) for n, v in a.items()}


def pal_ns(d: dict, key) -> SimpleNamespace:
    return SimpleNamespace(key=key, **d)


# ------------------------------------------------------------------- paint helpers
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


def make_sky(stops, discs=(), bands: int = 14):
    """Banded, dithered vertical gradient with optional flat discs (sun, moon)."""
    s = pygame.Surface((VW, VH))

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
    for col, pos, r in discs:
        pygame.draw.circle(s, col, pos, r)
    return s


def make_puffs(seed, n, col, period, w0=40, wv=60, r0=6, rv=8):
    """Soft flat-bottomed cloud puffs; wraps sideways so the layer can drift."""
    s = pygame.Surface((VW, period), pygame.SRCALPHA)
    for i in range(n):
        x, y = h2(i, seed, 1) % VW, h2(i, seed, 2) % period
        w = w0 + h2(i, seed, 3) % wv
        for dx in (0, -VW, VW):
            for k in range(5):
                r = r0 + h2(i, k, seed) % rv
                pygame.draw.circle(s, col, (x + dx + k * w // 5, y - r // 2), r)
            pygame.draw.rect(s, col, (x + dx - 8, y - 2, w + 12, 7), border_radius=3)
    return s


def make_cumulus(seed, n, period, base, lit, r0=10, rv=10, w0=70, wv=80):
    """Heaped clouds lit from above: a body colour with a lighter crown."""
    s = pygame.Surface((VW, period), pygame.SRCALPHA)
    for i in range(n):
        x = h2(i, seed, 1) % VW
        y = 30 + (i * period // n + h2(i, seed, 2) % 30) % (period - 40)
        w = w0 + h2(i, seed, 3) % wv
        blobs = []
        for k in range(6):
            r = r0 + h2(i, k, seed) % rv
            if k in (0, 5):
                r = r * 2 // 3
            blobs.append((x + k * w // 6, y - r // 2, r))
        for dx in (0, -VW, VW):
            for bx, by, r in blobs:
                pygame.draw.circle(s, base, (bx + dx, by), r)
            pygame.draw.rect(s, base, (x + dx - r0 // 2, y - 3, w + r0 // 2, r0 // 2 + 4), border_radius=4)
            for bx, by, r in blobs:
                pygame.draw.circle(s, lit, (bx + dx - 1, by - 3), max(2, r - 4))
    return s


def fade_down(s, y0: int, y1: int) -> None:
    """Multiply alpha so the surface is solid above y0 and gone by y1 (mist swallowing a ridge)."""
    g = pygame.Surface(s.get_size(), pygame.SRCALPHA)
    g.fill(WHITE)
    for y in range(y0, s.get_height()):
        a = max(0, int(255 * (1 - (y - y0) / max(1, y1 - y0))))
        pygame.draw.line(g, (255, 255, 255, a), (0, y), (s.get_width(), y))
    s.blit(g, (0, 0), special_flags=pygame.BLEND_RGBA_MULT)


def glow_sprite(col, r: int, peak: int = 70):
    s = pygame.Surface((2 * r + 1, 2 * r + 1), pygame.SRCALPHA)
    for k in range(r, 0, -1):
        pygame.draw.circle(s, (*col, int(peak * (1 - k / (r + 1)) ** 1.5)), (r, r), k)
    return s


def _speckle(t, P, var) -> None:
    for k in range(7):
        px, py = h2(var, k, 1) % 15, 3 + h2(var, k, 2) % 12
        t.fill(P.SOIL_L if k % 2 else P.SOIL_D, (px, py, 2 if k % 3 == 0 else 1, 1))


def _grass_cap(t, P, var) -> None:
    t.fill(P.GRASS, (0, 0, T, 3))
    t.fill(P.GRASS_L, (0, 0, T, 1))
    for k in range(T):
        t.fill(P.GRASS_D, (k, 3, 1, 1 + h2(var, k, 4) % 2))
        if h2(var, k, 5) % 4 == 0:
            t.fill(P.GRASS, (k, 3, 1, 1))


# =========================================================================== biomes
class Biome:
    NAME = ""
    PAL: dict = {}

    def __init__(self):
        self.build()

    def build(self) -> None: ...

    def back(self, surf, cy: int, fr: int) -> None:
        """Paint the whole backdrop (sky, parallax layers, ambient life)."""

    def front(self, surf, cy: int, fr: int, k: float) -> None:
        """A few particles in front of the world; k = how present this biome is (0..1)."""

    # tiles: `body` and `cap` paint into a cached tile, the decos are drawn live around it
    def body(self, t, P, var) -> None:
        _speckle(t, P, var)

    def cap(self, t, P, var) -> None:
        _grass_cap(t, P, var)

    def deco_top(self, s, P, x, y, hv, fr) -> None: ...

    def deco_under(self, s, P, x, y, hv, fr) -> None: ...


_BASE = dict(INK=(58, 38, 44), RIM=WHITE, RIM_K=0.0)


# --------------------------------------------------------------------- treetops
class Treetops(Biome):
    """The original cozy look, unchanged."""
    NAME = "treetops"
    PAL = dict(_BASE,
               SOIL=(120, 80, 64), SOIL_D=(84, 54, 52), SOIL_L=(146, 102, 78),
               GRASS=(122, 172, 88), GRASS_L=(174, 210, 108), GRASS_D=(82, 126, 78),
               WOOD=(192, 140, 90), WOOD_L=(228, 182, 122), WOOD_D=(126, 84, 60),
               BG=(66, 44, 64), DUST=(236, 214, 178))

    def build(self) -> None:
        self.sky = make_sky([(0.0, (38, 30, 62)), (0.4, (70, 44, 76)), (0.75, (112, 62, 84)), (1.0, (156, 88, 86))],
                            [((150, 84, 88), (330, 250), 50), ((166, 94, 90), (330, 250), 38),
                             ((186, 108, 94), (330, 250), 26)])  # a low sun behind the haze
        self.clouds_far = make_puffs(1, 7, (255, 176, 150, 34), 420)
        self.clouds_near = make_puffs(2, 6, (255, 206, 168, 46), 360)
        self.branches = self._make_branches()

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

    def back(self, surf, cy, fr) -> None:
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

    def deco_top(self, s, P, x, y, hv, fr) -> None:  # tufts, and now and then a flower
        tx = x + 2 + hv % 11
        s.fill(P.GRASS_L, (tx, y - 2, 1, 2))
        s.fill(P.GRASS, (tx + 2, y - 1, 1, 1))
        if hv % 6 == 0:
            fx = x + 3 + (hv // 7) % 10
            s.fill(P.GRASS, (fx, y - 3, 1, 3))
            s.fill(((255, 236, 200), (244, 160, 170), (250, 210, 110))[hv % 3], (fx - 1, y - 5, 3, 2))


# ------------------------------------------------------------------------ glade
class Glade(Biome):
    NAME = "glade"
    PAL = dict(_BASE,
               SOIL=(106, 76, 62), SOIL_D=(70, 50, 52), SOIL_L=(132, 98, 74),
               GRASS=(98, 162, 92), GRASS_L=(152, 206, 110), GRASS_D=(62, 114, 80),
               WOOD=(180, 134, 88), WOOD_L=(216, 178, 120), WOOD_D=(114, 80, 58),
               BG=(34, 52, 54), DUST=(216, 222, 182), RIM=(186, 240, 168), RIM_K=1.0)
    CAPS = ((168, 76, 80), (196, 122, 70), (150, 86, 120))
    TEAL = (110, 226, 200)

    def build(self) -> None:
        sky = make_sky([(0.0, (18, 32, 42)), (0.4, (28, 50, 54)), (0.75, (46, 72, 60)), (1.0, (84, 100, 66))])
        shafts = pygame.Surface((VW, VH), pygame.SRCALPHA)  # light falling through the canopy
        for x0, w in ((70, 26), (178, 40), (300, 22), (372, 30)):
            pygame.draw.polygon(shafts, (255, 240, 170, 11), [(x0, 0), (x0 + w, 0), (x0 + w - 70, VH), (x0 - 70 - w, VH)])
        sky.blit(shafts, (0, 0))
        self.sky = sky
        self.trunks = self._make_trunks()
        self.roots = self._make_roots()
        self.glow = glow_sprite(self.TEAL, 7, 60)
        self.fly = glow_sprite((230, 255, 150), 3, 90)

    def _make_trunks(self):
        """Huge far trunks: they run the whole height, so the layer tiles without a seam."""
        period = 320
        s = pygame.Surface((VW, period), pygame.SRCALPHA)
        bark, line, moss = (22, 38, 44), (30, 48, 50), (34, 62, 52)
        for i, x in enumerate((24, 118, 196, 290, 384)):
            w = 20 + h2(i, 41) % 18
            s.fill(bark, (x - w // 2, 0, w, period))
            s.fill(line, (x - w // 2, 0, 2, period))
            for k in range(3):
                lx = x - w // 2 + 4 + h2(i, k, 42) % (w - 7)
                y0 = h2(i, k, 43) % period
                for yy in (y0, y0 - period):
                    s.fill(line, (lx, yy, 1, 70 + h2(i, k, 44) % 80))
            for k in range(4):
                mx, my = x - w // 2 + h2(i, k, 45) % (w - 6), h2(i, k, 46) % (period - 12)
                pygame.draw.ellipse(s, moss, (mx, my, 8, 5))
        return s

    def _mushroom(self, s, x, y, h, cap, r) -> None:
        stalk = (126, 122, 112)
        s.fill(stalk, (x - 1, y - h, 3, h))
        s.fill((96, 96, 94), (x + 1, y - h, 1, h))
        pygame.draw.ellipse(s, cap, (x - r, y - h - r, 2 * r + 1, r + 3))
        s.fill(mix(cap, (0, 0, 0), 0.35), (x - r + 1, y - h + 1, 2 * r - 1, 1))
        for k in range(max(1, r // 3)):
            s.fill((226, 208, 186), (x - r + 3 + k * 5 + h2(x, k) % 2, y - h - r + 2 + h2(y, k) % 3, 2, 1))

    def _make_roots(self):
        """Mossy roots reaching in from the sides, each with a family of mushrooms; vines hang below."""
        period = 560
        s = pygame.Surface((VW, period), pygame.SRCALPHA)
        bark, moss, vine = (26, 34, 44), (44, 82, 60), (40, 70, 58)
        self.spots = []  # glowing mushrooms: (x, y) in layer pixels
        for i in range(6):
            side = i % 2
            y = 60 + i * 90 + h2(i, 51) % 24
            length = 80 + h2(i, 52) % 70
            x0, d = (0, 1) if side == 0 else (VW, -1)
            tip = (x0 + d * length, y + 2)
            pygame.draw.lines(s, bark, False, [(x0, y - 6), (x0 + d * length * 0.5, y), tip], 7)
            pygame.draw.lines(s, moss, False, [(x0, y - 10), (x0 + d * length * 0.5, y - 4), (tip[0], tip[1] - 3)], 2)
            for k in range(3):  # vines
                vx = int(x0 + d * length * (0.25 + 0.25 * k))
                vl = 14 + h2(i, k, 53) % 26
                for q in range(0, vl, 2):
                    s.fill(vine, (vx + (q // 6) % 2, y + 2 + q, 1, 2))
                pygame.draw.circle(s, moss, (vx, y + 3 + vl), 2)
            for k in range(2 + h2(i, 54) % 2):  # mushrooms
                mx = int(x0 + d * length * (0.3 + 0.24 * k)) + h2(i, k, 55) % 7
                my = y - 5 + (2 if k else 0)
                if (i + k) % 3 == 0:  # a glowing one
                    s.fill((150, 196, 186), (mx, my - 6, 1, 6))
                    pygame.draw.ellipse(s, self.TEAL, (mx - 3, my - 9, 7, 4))
                    s.fill((214, 255, 240), (mx - 1, my - 9, 3, 1))
                    self.spots.append((mx, my - 7))
                else:
                    self._mushroom(s, mx, my, 7 + h2(i, k, 56) % 10, mix(self.CAPS[(i + k) % 3], bark, 0.25),
                                   5 + h2(i, k, 57) % 5)
        self.roots_h = period
        return s

    def back(self, surf, cy, fr) -> None:
        surf.blit(self.sky, (0, 0))
        blit_tiled_y(surf, self.trunks, cy * 0.14)
        off = int(cy * 0.42) % self.roots_h
        blit_tiled_y(surf, self.roots, cy * 0.42)
        for i, (mx, my) in enumerate(self.spots):  # the glowing mushrooms breathe
            if (fr // 40 + i) % 3:
                for yy in (my - off, my - off + self.roots_h):
                    if -8 < yy < VH + 8:
                        surf.blit(self.glow, (mx - 7, yy - 7))
        for i in range(14):  # fireflies
            if (fr // 24 + i) % 4 == 0:
                continue
            x = int(h2(i, 11) % VW + 18 * math.sin(fr / 53 + i * 1.7)) % VW
            y = int((h2(i, 12) % 330 - cy * 0.6 + 12 * math.sin(fr / 37 + i * 2.3)) % 300 - 14)
            if i % 3 == 0:
                surf.blit(self.fly, (x - 3, y - 3))
            surf.set_at((x, max(0, min(VH - 1, y))), (236, 255, 160))
        for i in range(10):  # spores drifting up
            x = int(h2(i, 61) % VW + 8 * math.sin(fr / 45 + i)) % VW
            y = int((h2(i, 62) % 300 - fr * 0.18 - cy * 0.7) % 290) - 8
            surf.set_at((x, max(0, min(VH - 1, y))), (150, 220, 190) if i % 2 else (196, 232, 170))

    def front(self, surf, cy, fr, k) -> None:
        for i in range(round(7 * k)):
            x = int(h2(i, 63) % VW + 10 * math.sin(fr / 38 + i * 2)) % VW
            y = int((h2(i, 64) % 300 - fr * 0.22 - cy) % 290) - 8
            if 0 <= y < VH:
                surf.set_at((x, y), (206, 244, 190))

    def body(self, t, P, var) -> None:
        _speckle(t, P, var)
        t.fill(P.GRASS_D, (h2(var, 71) % 13, 5 + h2(var, 72) % 3, 2, 1))  # moss creeping into the loam

    def deco_top(self, s, P, x, y, hv, fr) -> None:
        tx = x + 2 + hv % 11
        s.fill(P.GRASS_L, (tx, y - 2, 1, 2))
        s.fill(P.GRASS, (tx + 2, y - 1, 1, 1))
        m = hv % 7
        fx = x + 3 + (hv // 7) % 10
        if m == 0:  # toadstool
            s.fill((240, 226, 200), (fx, y - 3, 1, 3))
            s.fill(self.CAPS[hv % 3], (fx - 2, y - 5, 5, 2))
            s.fill(self.CAPS[hv % 3], (fx - 1, y - 6, 3, 1))
            s.fill((255, 244, 226), (fx - 1 + hv % 2, y - 5, 1, 1))
        elif m == 1:  # little glowing cap
            lit = (fr // 30 + hv) % 4 != 0
            s.fill((170, 214, 200), (fx, y - 2, 1, 2))
            s.fill(self.TEAL if lit else (84, 176, 160), (fx - 1, y - 4, 3, 2))
            if lit:
                s.fill((224, 255, 244), (fx, y - 4, 1, 1))
        elif m == 2:  # fern
            for q, (dx, dy) in enumerate(((-2, -2), (-1, -3), (0, -4), (1, -3), (2, -2))):
                s.fill(P.GRASS if q % 2 else P.GRASS_D, (fx + dx, y + dy, 1, -dy))

    def deco_under(self, s, P, x, y, hv, fr) -> None:
        if hv % 3 == 0:  # moss hanging off the underside
            vx, n = x + 2 + (hv // 3) % 12, 2 + (hv // 5) % 4
            s.fill(P.GRASS_D, (vx, y, 1, n))
            s.fill(P.GRASS, (vx, y + n, 1, 1))


# ----------------------------------------------------------------------- cliffs
class Cliffs(Biome):
    NAME = "cliffs"
    PAL = dict(_BASE,
               SOIL=(110, 110, 138), SOIL_D=(70, 68, 100), SOIL_L=(142, 144, 170),
               GRASS=(226, 232, 246), GRASS_L=(252, 253, 255), GRASS_D=(160, 172, 208),
               WOOD=(172, 136, 112), WOOD_L=(228, 222, 226), WOOD_D=(108, 80, 80),
               BG=(72, 72, 106), DUST=(236, 240, 250), RIM=(206, 228, 255), RIM_K=1.0)

    def build(self) -> None:
        self.sky = make_sky([(0.0, (40, 46, 80)), (0.4, (64, 68, 104)), (0.75, (102, 96, 128)), (1.0, (150, 126, 142))],
                            [((84, 84, 118), (318, 62), 30), ((112, 108, 138), (318, 62), 22),
                             ((150, 142, 162), (318, 62), 15)])  # a pale sun in the mist
        self.far = self._make_ridges(81, 380, ((20, (58, 62, 100), (176, 180, 208)), (214, (52, 56, 94), (164, 168, 198))), 58)
        self.mid = self._make_ridges(82, 450, ((130, (40, 44, 78), (132, 138, 172)),), 40, pines=True)
        self.near = self._make_outcrops()
        self.mist_a = make_puffs(83, 4, (224, 226, 242, 20), 300, 110, 90, 5, 5)
        self.mist_b = make_puffs(84, 4, (236, 236, 248, 26), 280, 120, 80, 5, 4)

    def _make_ridges(self, seed, period, rows, amp, pines=False):
        """Mountain ridges whose feet dissolve into mist; stacked, they read as range behind range."""
        s = pygame.Surface((VW, period), pygame.SRCALPHA)
        for n, (y0, col, snow) in enumerate(rows):
            band = pygame.Surface((VW, 170), pygame.SRCALPHA)
            pts, x, k = [], -10, 0  # peaks and saddles, joined by straight slopes
            while x < VW + 30:
                v = (0.55 + (h2(seed, n, k) % 45) / 100) if k % 2 else (h2(seed, n, k) % 40) / 100
                pts.append((x, int(amp + 4 - amp * v)))
                x += 16 + h2(seed + 1, n, k) % 22
                k += 1
            top = []
            for (xa, ya), (xb, yb) in zip(pts, pts[1:]):
                for q in range(xa, xb, 3):
                    top.append((q, int(ya + (yb - ya) * (q - xa) / (xb - xa)) + h2(seed, q) % 2))
            pygame.draw.polygon(band, snow, top + [(VW + 30, 170), (-10, 170)])
            rock = [(q, y + max(0, min(9, int((amp * 0.62 - y) * 0.55))) + (2 if (q // 3) % 2 else 0) * (y < amp * 0.6))
                    for q, y in top]  # snow stays on the high shoulders, in a zigzag hem
            pygame.draw.polygon(band, col, rock + [(VW + 30, 170), (-10, 170)])
            for q, y in rock[::7]:  # a few slope shadows
                pygame.draw.line(band, mix(col, (20, 24, 50), 0.25), (q, y + 6), (q - 8, y + 26))
            if pines:
                for k in range(16):
                    i = h2(seed, k, 5) % (len(top) - 1)
                    px, py = top[i][0] + 3, (top[i][1] + top[i + 1][1]) // 2 + 2
                    hh = 7 + h2(seed, k, 6) % 6
                    pygame.draw.polygon(band, mix(col, (20, 30, 50), 0.5), [(px - 3, py), (px, py - hh), (px + 3, py)])
            fade_down(band, amp + 20, 165)
            for yy in (y0, y0 - period):
                s.blit(band, (0, yy))
        return s

    def _make_outcrops(self):
        """Rock shelves jutting in from the sides: snow on top, a pine, and waterfalls off two of them."""
        period = 600
        s = pygame.Surface((VW, period), pygame.SRCALPHA)
        rock, rock_l, snow, pine = (38, 40, 70), (56, 58, 92), (214, 222, 240), (30, 52, 62)
        self.falls = []  # (x, y top, length) in layer pixels
        for i in range(5):
            side = i % 2
            y = 70 + i * 116 + h2(i, 91) % 30
            length = 56 + h2(i, 92) % 50
            x0, d = (0, 1) if side == 0 else (VW, -1)
            tip = x0 + d * length
            pygame.draw.polygon(s, rock, [(x0, y - 4), (tip - d * 10, y - 2), (tip, y + 4), (tip - d * 14, y + 14),
                                          (x0 + d * length * 0.4, y + 22), (x0, y + 46)])
            pygame.draw.line(s, rock_l, (x0 + d * 6, y + 8), (tip - d * 16, y + 9))
            pygame.draw.line(s, rock_l, (x0 + d * 4, y + 20), (x0 + d * length * 0.4, y + 18))
            pygame.draw.line(s, snow, (x0, y - 5), (tip - d * 9, y - 3), 3)
            pygame.draw.circle(s, snow, (int(tip - d * 8), y - 2), 2)
            if i % 2 == 0:  # pine with snow on its boughs
                px = int(x0 + d * length * 0.35)
                s.fill((24, 30, 46), (px, y - 9, 1, 5))
                for q in range(3):
                    pygame.draw.polygon(s, pine, [(px - 6 + q, y - 8 - q * 6), (px, y - 18 - q * 6), (px + 6 - q, y - 8 - q * 6)])
                    s.fill(snow, (px - 2 + q, y - 13 - q * 6, 3 - (q > 1), 1))
            if i in (1, 3, 4):  # waterfall off the lip
                fx, fl = int(tip - d * 12), 130 + h2(i, 93) % 60
                col = pygame.Surface((7, fl), pygame.SRCALPHA)
                col.fill((176, 204, 240, 120))
                col.fill((214, 232, 252, 150), (1, 0, 2, fl))
                col.fill((150, 184, 232, 110), (5, 0, 2, fl))
                fade_down(col, fl // 2, fl)
                for yy in (y + 2, y + 2 - period):
                    s.blit(col, (fx - 3, yy))
                self.falls.append((fx, y + 2, fl))
        self.near_h = period
        return s

    def back(self, surf, cy, fr) -> None:
        surf.blit(self.sky, (0, 0))
        blit_tiled_y(surf, self.far, cy * 0.07)
        blit_tiled_y(surf, self.mist_a, cy * 0.12, fr / 40)
        blit_tiled_y(surf, self.mid, cy * 0.2)
        blit_tiled_y(surf, self.mist_b, cy * 0.3, -fr / 22)
        off = int(cy * 0.45) % self.near_h
        blit_tiled_y(surf, self.near, cy * 0.45)
        for i, (fx, fy, fl) in enumerate(self.falls):  # water streaking down the falls
            for base in (fy - off, fy - off + self.near_h):
                if base > VH or base + fl < 0:
                    continue
                for k in range(7):
                    q = (fr * 1.6 + k * fl / 7 + i * 13) % fl
                    if q < fl * 0.8:
                        surf.fill((236, 244, 255), (fx - 2 + (k * 2) % 5, int(base + q), 1, 3))
                surf.fill((240, 246, 255), (fx - 3 + (fr // 5) % 3, int(base), 5, 1))
        for i in range(16):  # far snow
            x = int(h2(i, 95) % VW + 9 * math.sin(fr / 41 + i) - fr * 0.1) % VW
            y = int((h2(i, 96) % 300 + fr * 0.3 - cy * 0.7) % 290) - 8
            surf.set_at((x, max(0, min(VH - 1, y))), (214, 222, 244))

    def front(self, surf, cy, fr, k) -> None:
        for i in range(round(14 * k)):
            x = int(h2(i, 97) % VW + 12 * math.sin(fr / 33 + i * 1.3) - fr * 0.18) % VW
            y = int((h2(i, 98) % 300 + fr * (0.45 + 0.1 * (i % 3)) - cy) % 290) - 8
            surf.fill(WHITE if i % 3 else (220, 230, 250), (x, y, 2 if i % 4 == 0 else 1, 1))

    def body(self, t, P, var) -> None:
        _speckle(t, P, var)
        t.fill(P.SOIL_D, (h2(var, 73) % 8, 7, 5, 1))  # strata cracks
        t.fill(P.SOIL_D, (6 + h2(var, 74) % 6, 11, 4, 1))
        t.fill(P.SOIL_L, (h2(var, 73) % 8, 8, 3, 1))

    def cap(self, t, P, var) -> None:  # a thick blanket of snow
        t.fill(P.GRASS, (0, 0, T, 4))
        t.fill(P.GRASS_L, (0, 0, T, 2))
        for k in range(T):
            d = h2(var, k // 2, 4) % 3
            if d:
                t.fill(P.GRASS, (k, 4, 1, d - 1))
                t.fill(P.GRASS_D, (k, 3 + d, 1, 1))
            else:
                t.fill(P.GRASS_D, (k, 3, 1, 1))

    def deco_top(self, s, P, x, y, hv, fr) -> None:
        if hv % 3 == 0:  # a drift
            a, w = hv % 8, 4 + (hv // 3) % 4
            s.fill(P.GRASS_L, (x + a, y - 1, w, 1))
            s.fill(P.GRASS_L, (x + a + 1, y - 2, w - 2, 1))
        m = hv % 11
        fx = x + 3 + (hv // 7) % 10
        if m == 1:  # pine sapling
            s.fill((44, 86, 84), (fx - 2, y - 2, 5, 2))
            s.fill((54, 104, 94), (fx - 1, y - 4, 3, 2))
            s.fill(P.GRASS_L, (fx, y - 5, 1, 1))
        elif m == 2:  # gentian poking through
            s.fill((96, 132, 110), (fx, y - 3, 1, 3))
            s.fill((132, 150, 240), (fx - 1, y - 4, 3, 1))
            s.fill((204, 214, 255), (fx, y - 5, 1, 1))

    def deco_under(self, s, P, x, y, hv, fr) -> None:
        for q in range(hv % 3):  # icicles
            ix, n = x + 2 + (hv // (3 + q * 4)) % 12, 2 + (hv // (5 + q)) % 3
            s.fill((206, 224, 250), (ix, y, 1, n))
            s.fill(WHITE, (ix, y + n, 1, 1))


# ----------------------------------------------------------------------- clouds
class Clouds(Biome):
    NAME = "clouds"
    PAL = dict(_BASE,
               SOIL=(152, 100, 112), SOIL_D=(104, 64, 92), SOIL_L=(192, 138, 124),
               GRASS=(248, 220, 208), GRASS_L=(255, 246, 232), GRASS_D=(214, 156, 160),
               WOOD=(208, 150, 96), WOOD_L=(250, 208, 138), WOOD_D=(138, 86, 72),
               BG=(110, 58, 100), DUST=(255, 232, 210), RIM=(255, 208, 150), RIM_K=1.0)

    def build(self) -> None:
        self.sky = make_sky([(0.0, (46, 38, 92)), (0.4, (98, 54, 106)), (0.75, (160, 76, 102)), (1.0, (214, 122, 94))],
                            [((184, 92, 102), (120, 240), 64), ((204, 112, 102), (120, 240), 50),
                             ((226, 142, 106), (120, 240), 36), ((244, 178, 122), (120, 240), 23)])  # the setting sun
        self.far = make_cumulus(101, 6, 440, (226, 130, 132, 70), (255, 178, 150, 60), 12, 12, 90, 90)
        self.islands = self._make_islands()
        self.near = make_cumulus(102, 5, 380, (244, 168, 150, 92), (255, 222, 184, 84), 9, 9, 60, 70)

    def _make_islands(self):
        """Far islands adrift: a grassy top, a hut with a lit window, roots trailing underneath."""
        period = 520
        s = pygame.Surface((VW, period), pygame.SRCALPHA)
        rock, turf, tree, lit = (64, 40, 86), (92, 62, 104), (78, 50, 96), (255, 220, 140)
        for i, (x, y, w) in enumerate(((70, 90, 54), (330, 250, 70), (150, 400, 46), (392, 470, 40))):
            y += h2(i, 111) % 20
            pts = [(x - w // 2, y)]
            for k in range(1, 6):
                pts.append((x - w // 2 + k * w // 6, y + (8 + h2(i, k, 112) % 12) * (1.6 if k in (2, 3, 4) else 0.8)))
            pts.append((x + w // 2, y))
            pygame.draw.polygon(s, rock, pts)
            pygame.draw.ellipse(s, turf, (x - w // 2 - 2, y - 4, w + 4, 8))
            pygame.draw.line(s, (128, 86, 118), (x - w // 2 + 3, y - 3), (x + w // 2 - 4, y - 3))
            for k in range(3):  # roots
                rx = x - w // 4 + k * w // 4
                s.fill(rock, (rx, y + 14, 1, 10 + h2(i, k, 113) % 12))
            tx = x - w // 4
            s.fill(rock, (tx, y - 12, 2, 9))
            pygame.draw.circle(s, tree, (tx + 1, y - 15), 7)
            pygame.draw.circle(s, tree, (tx - 4, y - 11), 5)
            pygame.draw.circle(s, mix(tree, (255, 160, 140), 0.25), (tx - 1, y - 17), 4)
            if i % 2 == 0:  # hut
                hx = x + w // 6
                s.fill(rock, (hx, y - 10, 9, 7))
                pygame.draw.polygon(s, (104, 56, 92), [(hx - 2, y - 10), (hx + 4, y - 15), (hx + 10, y - 10)])
                s.fill(lit, (hx + 3, y - 8, 2, 3))
                s.fill(rock, (hx + 7, y - 16, 1, 4))
        return s

    def back(self, surf, cy, fr) -> None:
        surf.blit(self.sky, (0, 0))
        blit_tiled_y(surf, self.far, cy * 0.06, -fr / 70)
        blit_tiled_y(surf, self.islands, cy * 0.2 + 3 * math.sin(fr / 90))
        blit_tiled_y(surf, self.near, cy * 0.4, -fr / 26)
        for i in range(4):  # birds heading home
            x = int(h2(i, 121) % VW + fr * (0.22 + 0.05 * i)) % (VW + 20) - 10
            y = int((h2(i, 122) % 240 - cy * 0.25) % 250 + 4 * math.sin(fr / 28 + i))
            up = (fr // 10 + i) % 2
            col = (52, 34, 74)
            surf.fill(col, (x - 2, y - up, 2, 1))
            surf.fill(col, (x + 1, y - up, 2, 1))
            surf.fill(col, (x, y + 1 - up, 1, 1))
        for i in range(10):  # gold motes
            x = int(h2(i, 123) % VW + 14 * math.sin(fr / 47 + i * 1.9)) % VW
            y = int((h2(i, 124) % 300 - cy * 0.6 - fr * 0.08) % 290) - 8
            if (fr // 18 + i) % 5:
                surf.set_at((x, max(0, min(VH - 1, y))), (255, 230, 160))

    def front(self, surf, cy, fr, k) -> None:
        for i in range(round(9 * k)):  # petals on the wind
            x = int(h2(i, 125) % VW + fr * (0.4 + 0.07 * (i % 4)) + 8 * math.sin(fr / 26 + i)) % VW
            y = int((h2(i, 126) % 300 + fr * 0.2 - cy + 6 * math.sin(fr / 19 + i * 2)) % 290) - 8
            col = ((255, 196, 196), (255, 226, 200), (250, 170, 180))[i % 3]
            surf.fill(col, (x, y, 2, 1))
            surf.fill(col, (x + (fr // 9 + i) % 2, y + 1, 1, 1))

    def body(self, t, P, var) -> None:
        _speckle(t, P, var)
        t.fill(P.SOIL_L, (h2(var, 75) % 9, 8 + h2(var, 76) % 4, 4, 1))  # sun-warmed seams

    def cap(self, t, P, var) -> None:  # cloud fluff, scalloped underneath
        t.fill(P.GRASS, (0, 0, T, 3))
        t.fill(P.GRASS_L, (0, 0, T, 1))
        for k in range(T):
            d = (0, 1, 2, 2, 1, 0, 1, 1)[(k + var * 3) % 8]
            t.fill(P.GRASS, (k, 3, 1, d))
            t.fill(P.GRASS_D, (k, 3 + d, 1, 1))

    def deco_top(self, s, P, x, y, hv, fr) -> None:  # puffs heaped on top
        a = x + 3 + hv % 3
        s.fill(P.GRASS, (a - 2, y - 2, 6, 2))
        s.fill(P.GRASS_L, (a - 1, y - 3, 4, 1))
        b = x + 10 + (hv // 3) % 3
        s.fill(P.GRASS, (b - 2, y - 1, 5, 1))
        if hv % 2:
            s.fill(P.GRASS_L, (b - 1, y - 2, 3, 1))
        if hv % 9 == 0:  # sky wheat
            fx = x + 7 + (hv // 9) % 3
            s.fill((214, 164, 96), (fx, y - 5, 1, 4))
            s.fill((255, 222, 130), (fx - 1, y - 7, 3, 2))

    def deco_under(self, s, P, x, y, hv, fr) -> None:
        if hv % 2:  # a wisp trailing under the island
            a, w = x + 1 + (hv // 2) % 8, 4 + (hv // 5) % 4
            s.fill(P.GRASS_D, (a, y, w, 1))
            s.fill(P.GRASS_D, (a + 1, y + 1, w - 2, 1))


# ------------------------------------------------------------------------ stars
class Stars(Biome):
    NAME = "stars"
    PAL = dict(_BASE,
               SOIL=(76, 72, 124), SOIL_D=(46, 42, 86), SOIL_L=(106, 104, 160),
               GRASS=(104, 190, 200), GRASS_L=(196, 246, 236), GRASS_D=(58, 108, 150),
               WOOD=(152, 116, 130), WOOD_L=(210, 180, 194), WOOD_D=(92, 66, 94),
               BG=(22, 22, 56), DUST=(214, 222, 255), RIM=(160, 200, 255), RIM_K=1.0)
    CRYSTAL = ((170, 232, 255), (236, 196, 255), (190, 255, 226))

    def build(self) -> None:
        sky = make_sky([(0.0, (8, 10, 30)), (0.4, (16, 20, 52)), (0.75, (30, 30, 76)), (1.0, (56, 42, 94))])
        halo = pygame.Surface((80, 80), pygame.SRCALPHA)  # crescent moon in a soft halo
        for r, a in ((38, 12), (30, 18), (23, 26)):
            pygame.draw.circle(halo, (200, 210, 255, a), (40, 40), r)
        sky.blit(halo, (44, 12))
        pygame.draw.circle(sky, (244, 238, 212), (84, 52), 15)
        pygame.draw.circle(sky, (12, 15, 40), (91, 47), 13)
        self.sky = sky
        self.star_h = 300
        self.starfield = pygame.Surface((VW, self.star_h), pygame.SRCALPHA)
        self.bright = []
        for i in range(150):
            x, y = h2(i, 131) % VW, h2(i, 132) % self.star_h
            v = 110 + h2(i, 133) % 146
            col = (v, v, min(255, v + 30)) if i % 5 else (min(255, v + 30), v, v - 20)
            self.starfield.set_at((x, y), col)
            if i % 12 == 0:
                self.starfield.fill((230, 236, 255), (x - 1, y, 3, 1))
                self.starfield.fill((230, 236, 255), (x, y - 1, 1, 3))
                self.bright.append((x, y))
        self.aurora = [self._make_aurora(1), self._make_aurora(2)]
        self.wisps = make_puffs(134, 5, (60, 56, 112, 60), 420, 90, 80, 5, 5)
        self.lanterns = [self._make_lantern(k) for k in range(3)]

    def _make_aurora(self, seed):
        """A curtain of light: green at the hem, violet where it thins out above."""
        w, hgt = VW + 96, 150
        s = pygame.Surface((w, hgt), pygame.SRCALPHA)
        for x in range(w):
            hem = 96 + 22 * math.sin(x / 47 + seed * 2.1) + 10 * math.sin(x / 19 + seed)
            tall = 62 + 26 * math.sin(x / 31 + seed * 1.3)
            ray = 0.55 + 0.45 * math.sin(x / 3.1 + 4 * math.sin(x / 23 + seed))  # fine vertical rays
            peak = (44 if seed == 1 else 34) * ray
            for y in range(int(hem - tall), int(hem) + 3):
                if not 0 <= y < hgt:
                    continue
                u = max(0.0, (hem - y) / tall)  # 0 at the hem, 1 at the top
                a = peak * (min(1.0, (hem + 3 - y) / 5) if u < 0.1 else max(0.0, 1 - u) ** 1.4)
                col = mix((96, 250, 176), (150, 110, 240), min(1.0, u * 1.25)) if seed == 1 else \
                    mix((90, 236, 220), (200, 110, 220), min(1.0, u * 1.4))
                s.set_at((x, y), (*col, int(max(0, a))))
        return s

    def _make_lantern(self, k):
        r = (5, 8, 11)[k]
        s = glow_sprite((255, 180, 96), r, 60 + 14 * k)
        w, hh = (2, 3, 5)[k], (3, 4, 6)[k]
        x, y = r - w // 2, r - hh // 2
        s.fill((236, 132, 84), (x, y, w, hh))
        s.fill((255, 220, 140), (x + (w > 2), y + 1, max(1, w - 2), hh - 2))
        if k == 2:
            s.fill((150, 80, 70), (x, y + hh, w, 1))
        return s

    def back(self, surf, cy, fr) -> None:
        surf.blit(self.sky, (0, 0))
        off = int(cy * 0.03) % self.star_h
        blit_tiled_y(surf, self.starfield, cy * 0.03)
        for i, (x, y) in enumerate(self.bright):  # twinkle
            if (fr // 16 + i * 5) % 7 == 0:
                yy = (y - off) % self.star_h
                if yy < VH - 2:
                    surf.fill(WHITE, (x - 2, yy, 5, 1))
                    surf.fill(WHITE, (x, yy - 2, 1, 5))
        surf.blit(self.aurora[0], (int(-48 + 40 * math.sin(fr / 260)), 6 + int(4 * math.sin(fr / 170))))
        surf.blit(self.aurora[1], (int(-48 + 44 * math.sin(fr / 190 + 2)), 34 + int(5 * math.sin(fr / 130 + 1))))
        blit_tiled_y(surf, self.wisps, cy * 0.16, fr / 60)
        t = fr % 520  # now and then a shooting star
        if t < 26:
            sx, sy = 60 + h2(fr // 520, 135) % 280 + t * 4, 20 + h2(fr // 520, 136) % 70 + t * 2
            pygame.draw.line(surf, (150, 160, 220), (sx - 22, sy - 11), (sx - 8, sy - 4))
            pygame.draw.line(surf, (236, 240, 255), (sx - 8, sy - 4), (sx, sy))
        for i in range(13):  # paper lanterns rising into the night
            k = i % 3
            par = (0.25, 0.4, 0.6)[k]
            spr = self.lanterns[k]
            x = int(h2(i, 137) % VW + (5 + 3 * k) * math.sin(fr / (60 + 7 * i) + i)) % VW
            y = int((h2(i, 138) % 340 - fr * (0.10 + 0.05 * k) - cy * par) % 330) - 30
            surf.blit(spr, (x - spr.get_width() // 2, y))

    def front(self, surf, cy, fr, k) -> None:
        for i in range(round(9 * k)):  # stardust sifting down
            if (fr // 14 + i) % 3 == 0:
                continue
            x = int(h2(i, 139) % VW + 7 * math.sin(fr / 36 + i * 1.7)) % VW
            y = int((h2(i, 140) % 300 + fr * 0.16 - cy) % 290) - 8
            if 0 <= y < VH:
                surf.set_at((x, y), (224, 236, 255) if i % 2 else (190, 255, 236))

    def body(self, t, P, var) -> None:
        _speckle(t, P, var)
        t.fill(P.GRASS_L, (2 + h2(var, 77) % 12, 6 + h2(var, 78) % 8, 1, 1))  # flecks of starlight in the stone

    def cap(self, t, P, var) -> None:  # glowing moon moss, dripping light
        t.fill(P.GRASS, (0, 0, T, 2))
        t.fill(P.GRASS_L, (0, 0, T, 1))
        for k in range(T):
            m = h2(var, k, 4) % 5
            if m == 0:
                t.fill(P.GRASS, (k, 2, 1, 2 + h2(var, k, 6) % 2))
            elif m < 3:
                t.fill(P.GRASS_D, (k, 2, 1, 1))

    def deco_top(self, s, P, x, y, hv, fr) -> None:
        m = hv % 9
        fx = x + 3 + (hv // 7) % 10
        if m in (0, 1):  # crystal
            col = self.CRYSTAL[hv % 3]
            n = 3 + (hv // 11) % 3
            s.fill(mix(col, P.SOIL_D, 0.45), (fx + 1, y - n + 1, 1, n - 1))
            s.fill(col, (fx, y - n, 1, n))
            s.fill(WHITE, (fx, y - n, 1, 1))
            if m == 0:
                s.fill(col, (fx - 2, y - 2, 1, 2))
        elif m == 2:  # star flower, blinking
            s.fill(P.GRASS, (fx, y - 2, 1, 2))
            if (fr // 20 + hv) % 3:
                s.fill((255, 244, 190), (fx - 1, y - 3, 3, 1))
                s.fill((255, 244, 190), (fx, y - 4, 1, 3))
            else:
                s.fill((255, 244, 190), (fx, y - 3, 1, 1))
        elif m == 3:  # moss tuft
            s.fill(P.GRASS_L, (fx, y - 2, 1, 2))
            s.fill(P.GRASS, (fx + 2, y - 1, 1, 1))

    def deco_under(self, s, P, x, y, hv, fr) -> None:
        if hv % 3 == 0:  # crystal growing downward
            ix, n = x + 2 + (hv // 3) % 12, 2 + (hv // 5) % 3
            s.fill(self.CRYSTAL[hv % 3], (ix, y, 1, n))
            s.fill(mix(self.CRYSTAL[hv % 3], P.SOIL_D, 0.5), (ix + 1, y, 1, n - 1))


# ------------------------------------------------------------------------ ruins
class Ruins(Biome):
    """Sky ruins at golden hour: an old temple drifting above the clouds."""
    NAME = "ruins"
    PAL = dict(_BASE,
               SOIL=(196, 150, 104), SOIL_D=(134, 92, 74), SOIL_L=(228, 192, 138),
               GRASS=(150, 164, 84), GRASS_L=(206, 210, 118), GRASS_D=(98, 116, 70),
               WOOD=(178, 112, 76), WOOD_L=(222, 162, 106), WOOD_D=(116, 70, 56),
               BG=(118, 74, 66), DUST=(255, 230, 176), RIM=(255, 210, 128), RIM_K=1.0)
    CLOTH = ((196, 70, 66), (64, 120, 150), (226, 170, 64))

    def build(self) -> None:
        self.sky = make_sky([(0.0, (58, 62, 112)), (0.35, (132, 96, 128)), (0.7, (232, 158, 112)),
                             (1.0, (255, 214, 146))],
                            [((255, 204, 130), (300, 200), 46), ((255, 226, 160), (300, 200), 34),
                             ((255, 244, 200), (300, 200), 22)])  # a big low sun
        self.far = make_cumulus(141, 5, 460, (236, 162, 128, 60), (255, 206, 160, 56), 12, 10, 90, 80)
        self.temples = self._make_temples()
        self.banners = self._make_banners()

    def _make_temples(self):
        """Far floating temples: rock under, a stepped base, a row of columns, broken roofs."""
        period = 560
        s = pygame.Surface((VW, period), pygame.SRCALPHA)
        rock, stone, lit = (122, 74, 92, 200), (162, 102, 104, 210), (214, 146, 120, 210)
        for i, (x, y, w) in enumerate(((84, 120, 90), (322, 300, 70), (200, 470, 56))):
            y += h2(i, 151) % 20
            pts = [(x - w // 2, y)]
            for k in range(1, 7):
                pts.append((x - w // 2 + k * w // 7, y + (10 + h2(i, k, 152) % 14) * (1.8 if 2 <= k <= 5 else 0.8)))
            pts.append((x + w // 2, y))
            pygame.draw.polygon(s, rock, pts)
            s.fill(stone, (x - w // 2 + 2, y - 4, w - 4, 4))   # the stepped base
            s.fill(stone, (x - w // 2 + 6, y - 7, w - 12, 3))
            n = max(3, w // 14)
            top = y - 7 - 22
            for k in range(n):  # columns, now and then a broken one
                cx = x - w // 2 + 9 + k * (w - 18) // max(1, n - 1)
                hgt = 22 if h2(i, k, 153) % 4 else 11 + h2(i, k, 154) % 6
                s.fill(stone, (cx - 2, y - 7 - hgt, 5, hgt))
                s.fill(lit, (cx - 2, y - 7 - hgt, 1, hgt))
                s.fill(stone, (cx - 3, y - 8 - hgt, 7, 2))
            if i != 1:  # a pediment over the columns
                pygame.draw.polygon(s, stone, [(x - w // 2 + 4, top - 2), (x, top - 14), (x + w // 2 - 4, top - 2)])
                s.fill(lit, (x - w // 2 + 4, top - 2, w - 8, 2))
            for k in range(2):  # roots trailing below
                s.fill(rock, (x - w // 6 + k * w // 3, y + 18, 1, 10 + h2(i, k, 155) % 14))
        return s

    def _make_banners(self):
        """Near layer: broken beams at the sides with long cloth banners and ivy."""
        period = 520
        s = pygame.Surface((VW, period), pygame.SRCALPHA)
        stone, dark, ivy = (120, 76, 76), (92, 56, 64), (84, 104, 64)
        for i in range(4):
            side = i % 2
            y = 30 + i * 130 + h2(i, 161) % 30
            x0, d = (0, 1) if side == 0 else (VW - 1, -1)
            ln = 46 + h2(i, 162) % 40
            for k in range(ln):  # a beam with a broken end
                s.fill(stone, (x0 + d * k, y, 1, 7 if k < ln - 6 else 7 - (k - ln + 6)))
            s.fill(dark, (min(x0, x0 + d * ln), y + 6, ln, 2))
            for k in range(2):  # banners
                bx = x0 + d * (12 + k * (ln // 2))
                bl = 30 + h2(i, k, 163) % 26
                col = self.CLOTH[(i + k) % 3]
                s.fill(col, (bx - 3, y + 8, 7, bl))
                s.fill(mix(col, (0, 0, 0), 0.3), (bx + 2, y + 8, 2, bl))
                s.fill((240, 214, 140), (bx - 1, y + 14, 3, 3))  # an emblem
                pygame.draw.polygon(s, col, [(bx - 3, y + 8 + bl), (bx + 3, y + 8 + bl), (bx, y + 12 + bl)])
            for k in range(3):  # ivy
                vx = x0 + d * (6 + k * ln // 3)
                vl = 10 + h2(i, k, 164) % 22
                for q in range(0, vl, 2):
                    s.fill(ivy, (vx + (q // 5) % 2, y + 8 + q, 2, 2))
        return s

    def back(self, surf, cy, fr) -> None:
        surf.blit(self.sky, (0, 0))
        blit_tiled_y(surf, self.far, cy * 0.06, -fr / 80)
        blit_tiled_y(surf, self.temples, cy * 0.18 + 3 * math.sin(fr / 110))
        blit_tiled_y(surf, self.banners, cy * 0.45)
        for i in range(12):  # golden motes rising in the warm air
            x = int(h2(i, 165) % VW + 10 * math.sin(fr / 50 + i * 1.3)) % VW
            y = int((h2(i, 166) % 300 - fr * 0.12 - cy * 0.5) % 290) - 8
            if (fr // 20 + i) % 4:
                surf.set_at((x, max(0, min(VH - 1, y))), (255, 232, 170))

    def front(self, surf, cy, fr, k) -> None:
        for i in range(round(8 * k)):  # sand trickling off the old stones
            x = int(h2(i, 167) % VW + 6 * math.sin(fr / 40 + i)) % VW
            y = int((h2(i, 168) % 300 + fr * 0.5 - cy) % 290) - 8
            if 0 <= y < VH:
                surf.set_at((x, y), (255, 220, 150) if i % 2 else (236, 190, 126))

    def body(self, t, P, var) -> None:  # cut sandstone blocks
        t.fill(P.SOIL_D, (0, 7, T, 1))
        t.fill(P.SOIL_D, (0, 15, T, 1))
        o = (var % 2) * 8
        t.fill(P.SOIL_D, ((3 + o) % T, 0, 1, 7))
        t.fill(P.SOIL_D, ((11 + o) % T, 8, 1, 7))
        t.fill(P.SOIL_L, (0, 8, T, 1))
        for k in range(3):
            t.fill(P.SOIL_L, (h2(var, k, 81) % 14, 2 + h2(var, k, 82) % 12, 2, 1))

    def cap(self, t, P, var) -> None:  # a carved lip, golden moss in the joints
        t.fill(P.SOIL_L, (0, 0, T, 2))
        t.fill(P.SOIL_D, (0, 2, T, 1))
        for k in range(T):
            if h2(var, k, 83) % 3 == 0:
                t.fill(P.GRASS, (k, 0, 1, 1 + h2(var, k, 84) % 2))

    def deco_top(self, s, P, x, y, hv, fr) -> None:
        m = hv % 10
        fx = x + 3 + (hv // 7) % 9
        if m == 0:  # an urn
            s.fill(P.WOOD_D, (fx, y - 5, 5, 5))
            s.fill(P.WOOD, (fx + 1, y - 5, 3, 4))
            s.fill(P.WOOD_L, (fx + 1, y - 6, 3, 1))
        elif m in (1, 2):  # rubble
            s.fill(P.SOIL_L, (fx, y - 2, 3, 2))
            s.fill(P.SOIL_D, (fx + 3, y - 1, 2, 1))
        elif m in (3, 4):  # golden grass
            s.fill(P.GRASS_L, (fx, y - 3, 1, 3))
            s.fill(P.GRASS, (fx + 2, y - 2, 1, 2))

    def deco_under(self, s, P, x, y, hv, fr) -> None:
        if hv % 3 == 0:  # ivy hanging off the blocks
            ix, n = x + 2 + (hv // 3) % 12, 3 + (hv // 5) % 5
            for q in range(0, n, 2):
                s.fill(P.GRASS_D, (ix + (q // 2) % 2, y + q, 1, 2))


# ----------------------------------------------------------------------- cosmos
class Cosmos(Biome):
    """Beyond the sky: dark meteorite rock with frost crystals, a nebula, a ringed planet."""
    NAME = "cosmos"
    PAL = dict(_BASE,
               SOIL=(84, 74, 108), SOIL_D=(48, 40, 70), SOIL_L=(124, 112, 152),
               GRASS=(132, 214, 255), GRASS_L=(226, 248, 255), GRASS_D=(96, 110, 210),
               WOOD=(132, 140, 186), WOOD_L=(196, 204, 238), WOOD_D=(78, 80, 124),
               BG=(12, 10, 30), DUST=(206, 214, 255), RIM=(255, 140, 220), RIM_K=1.0)

    def build(self) -> None:
        sky = make_sky([(0.0, (4, 4, 14)), (0.5, (10, 8, 30)), (1.0, (26, 14, 46))])
        neb = pygame.Surface((VW, VH), pygame.SRCALPHA)  # a nebula: soft overlapping blooms
        for i in range(26):
            x = 60 + h2(i, 171) % (VW - 60) + 30 * math.sin(i * 0.7)
            y = 40 + h2(i, 172) % 160
            r = 18 + h2(i, 173) % 34
            col = ((220, 70, 170), (80, 120, 240), (120, 220, 230), (170, 90, 230))[i % 4]
            for q in range(r, 0, -6):
                pygame.draw.circle(neb, (*col, 9), (int(x), int(y)), q)
        sky.blit(neb, (0, 0))
        for i in range(220):
            x, y = h2(i, 174) % VW, h2(i, 175) % VH
            v = 90 + h2(i, 176) % 166
            sky.set_at((x, y), (v, v, min(255, v + 40)))
        self.sky = sky
        self.planet = self._make_planet()
        self.rocks = self._make_rocks()

    def _make_planet(self):
        s = pygame.Surface((150, 90), pygame.SRCALPHA)
        cx, cy, r = 75, 45, 30
        pygame.draw.ellipse(s, (210, 170, 120, 110), (2, 36, 146, 18), 2)  # the ring, behind
        for q in range(r, 0, -1):
            k = q / r
            pygame.draw.circle(s, mix((236, 168, 120), (120, 70, 110), k ** 2), (cx - (r - q) // 3, cy - (r - q) // 3), q)
        for k in range(-3, 4):  # bands
            yy = cy + k * 7
            w = int(math.sqrt(max(0, r * r - (yy - cy) ** 2)))
            s.fill((196, 120, 104, 110), (cx - w, yy, 2 * w, 2), special_flags=0)
        for x in range(2, 148):  # the front half of the ring
            y = 45 + 9 * math.sin(math.acos(max(-1.0, min(1.0, (x - 75) / 73))))
            s.set_at((x, int(y)), (240, 210, 160, 210))
            s.set_at((x, int(y) - 1), (200, 160, 120, 130))
        return s

    def _make_rocks(self):
        period = 400
        s = pygame.Surface((VW, period), pygame.SRCALPHA)
        for i in range(9):
            x, y = h2(i, 177) % VW, h2(i, 178) % period
            r = 3 + h2(i, 179) % 7
            pts = [(x + int(r * (0.7 + 0.03 * (h2(i, k, 180) % 10)) * math.cos(k * 0.9)),
                    y + int(r * (0.7 + 0.03 * (h2(i, k, 181) % 10)) * math.sin(k * 0.9))) for k in range(7)]
            pygame.draw.polygon(s, (58, 50, 84), pts)
            pygame.draw.polygon(s, (96, 86, 130), pts, 1)
        return s

    def back(self, surf, cy, fr) -> None:
        surf.blit(self.sky, (0, 0))
        py = int(30 - (cy * 0.02) % 60)
        surf.blit(self.planet, (VW - 190, py + int(3 * math.sin(fr / 200))))
        my = 200 - int(cy * 0.03) % 120
        pygame.draw.circle(surf, (190, 200, 230), (70, my), 7)   # a little moon
        pygame.draw.circle(surf, (120, 126, 170), (72, my + 2), 5)
        blit_tiled_y(surf, self.rocks, cy * 0.25 + fr * 0.05, -fr / 90)
        t = fr % 700  # a comet now and then
        if t < 60:
            n = fr // 700
            sx, sy = 20 + h2(n, 182) % 200 + t * 5, 30 + h2(n, 183) % 60 + t * 1.5
            for q in range(12):
                surf.fill(mix((80, 200, 255), (10, 10, 30), q / 12), (int(sx - q * 4), int(sy - q * 1.2), 3, 2))
            surf.fill(WHITE, (int(sx), int(sy), 3, 3))
        for i in range(8):  # twinkles
            if (fr // 12 + i * 3) % 6 == 0:
                x, y = h2(i, 184) % VW, h2(i, 185) % VH
                surf.fill(WHITE, (x - 1, y, 3, 1))
                surf.fill(WHITE, (x, y - 1, 1, 3))

    def front(self, surf, cy, fr, k) -> None:
        for i in range(round(10 * k)):  # dust floating up: there is not much gravity here
            x = int(h2(i, 186) % VW + 9 * math.sin(fr / 60 + i * 1.1)) % VW
            y = int((h2(i, 187) % 300 - fr * 0.1 - cy) % 290) - 8
            if 0 <= y < VH:
                surf.set_at((x, y), (200, 220, 255) if i % 2 else (255, 170, 230))

    def body(self, t, P, var) -> None:  # pitted meteorite rock
        _speckle(t, P, var)
        for k in range(2):
            px, py = 2 + h2(var, k, 85) % 11, 5 + h2(var, k, 86) % 8
            t.fill(P.SOIL_D, (px, py, 3, 2))
            t.fill(P.SOIL_L, (px, py + 2, 3, 1))

    def cap(self, t, P, var) -> None:  # a crust of frost crystals
        t.fill(P.GRASS_D, (0, 0, T, 3))
        t.fill(P.GRASS, (0, 0, T, 2))
        t.fill(P.GRASS_L, (0, 0, T, 1))
        for k in range(0, T, 3):
            t.fill(P.GRASS_D, (k + h2(var, k, 87) % 2, 3, 1, 1 + h2(var, k, 88) % 2))

    def deco_top(self, s, P, x, y, hv, fr) -> None:
        m = hv % 8
        fx = x + 3 + (hv // 7) % 10
        if m in (0, 1):  # a frost spike, glinting
            n = 3 + (hv // 11) % 4
            s.fill(P.GRASS, (fx, y - n, 1, n))
            s.fill(P.GRASS_D, (fx + 1, y - n + 2, 1, n - 2))
            if (fr // 15 + hv) % 5 == 0:
                s.fill(WHITE, (fx - 1, y - n, 3, 1))
        elif m == 2:  # a tiny glowing spore
            s.fill((255, 150, 220), (fx, y - 2 - (fr // 20 + hv) % 2, 1, 1))

    def deco_under(self, s, P, x, y, hv, fr) -> None:
        if hv % 3 == 0:
            ix, n = x + 2 + (hv // 3) % 12, 2 + (hv // 5) % 3
            s.fill(P.GRASS, (ix, y, 1, n))


# ---------------------------------------------------------------------- seasons
SEASONS = {  # season -> (multiply tint, added light (lifts the dark skies), weather)
    1: ((255, 236, 200), (16, 9, 0), "leaves"),      # golden
    2: ((186, 210, 255), (22, 32, 52), "snow"),      # frosted
    3: ((255, 198, 226), (34, 8, 22), "petals"),     # blossom
}


def _tint(c, m, add=(0, 0, 0)):
    return tuple(min(255, round(v * k / 255 * 0.8 + v * 0.2) + a // 2) for v, k, a in zip(c, m, add))


class Season(Biome):
    """A biome seen in another season: tinted palette, a colour cast and its own weather."""

    def __init__(self, base: Biome, v: int):
        self.base, self.v = base, v
        self.mul, self.add, self.weather = SEASONS[v]
        self.NAME = base.NAME
        self.PAL = {k: (_tint(c, self.mul, self.add) if isinstance(c, tuple) and k != "INK" else c)
                    for k, c in base.PAL.items()}

    def back(self, surf, cy, fr) -> None:
        self.base.back(surf, cy, fr)
        surf.fill(self.mul, special_flags=pygame.BLEND_RGB_MULT)
        surf.fill(self.add, special_flags=pygame.BLEND_RGB_ADD)

    def front(self, surf, cy, fr, k) -> None:
        self.base.front(surf, cy, fr, k)
        seed = 190 + self.v
        for i in range(round(14 * k)):
            if self.weather == "snow":
                x = int(h2(i, seed) % VW + 12 * math.sin(fr / 40 + i)) % VW
                y = int((h2(i, seed, 1) % 300 + fr * (0.35 + 0.1 * (i % 3)) - cy) % 290) - 8
                if 0 <= y < VH - 1:
                    big = 1 + (i % 3 == 0)
                    surf.fill((250, 252, 255), (x, y, big, big))
            else:
                x = int(h2(i, seed) % VW + fr * (0.3 + 0.05 * (i % 4)) + 10 * math.sin(fr / 30 + i)) % VW
                y = int((h2(i, seed, 1) % 300 + fr * 0.28 - cy) % 290) - 8
                cols = ((236, 150, 60), (214, 96, 52), (250, 200, 90)) if self.weather == "leaves" else \
                    ((255, 200, 220), (255, 170, 200), (255, 232, 240))
                if 0 <= y < VH - 1:
                    surf.fill(cols[i % 3], (x, y, 2, 1))
                    surf.fill(cols[i % 3], (x + (fr // 10 + i) % 2, y + 1, 1, 1))

    def body(self, t, P, var) -> None:
        self.base.body(t, P, var)

    def cap(self, t, P, var) -> None:
        self.base.cap(t, P, var)
        if self.weather == "snow":  # frost settles on every ledge
            t.fill((236, 244, 255), (0, 0, T, 1))

    def deco_top(self, s, P, x, y, hv, fr) -> None:
        self.base.deco_top(s, P, x, y, hv, fr)

    def deco_under(self, s, P, x, y, hv, fr) -> None:
        self.base.deco_under(s, P, x, y, hv, fr)


class Biomes:
    """biome index (zones: base + 7 * season) -> Biome. The bases are built up front (their
    backdrops take a moment); a season is a cheap wrapper made the first time it is needed."""

    def __init__(self):
        by = {b.NAME: b for b in (Glade, Treetops, Cliffs, Clouds, Ruins, Stars, Cosmos)}
        self.bases = [by[n]() for n in ORDER]
        self._all = dict(enumerate(self.bases))

    def __getitem__(self, i: int) -> Biome:
        b = self._all.get(i)
        if b is None:
            b = self._all[i] = Season(self.bases[i % NB], i // NB)
        return b

    def __len__(self) -> int:
        return len(self.bases)


def make_biomes() -> Biomes:
    return Biomes()
