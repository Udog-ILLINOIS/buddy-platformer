"""The game's screen furniture, without words: one score (best height), a clock that counts up,
the two energy bars, and key-cap pictograms on the start and pause screens. Drawing only."""
from __future__ import annotations

import math

import pygame

from . import config as C

CREAM, INK, GOLD = (255, 236, 196), (40, 26, 34), (255, 214, 150)
FILL, EDGE = (74, 48, 50), (168, 118, 82)
PLAYER = [(96, 170, 255), (255, 160, 70)]


def panel(win, rect, fill=FILL, edge=EDGE, alpha=255) -> None:
    x, y, w, h = rect
    s = pygame.Surface((w + 4, h + 5), pygame.SRCALPHA)
    pygame.draw.rect(s, INK, (2, 3, w, h), border_radius=9)
    pygame.draw.rect(s, fill, (0, 0, w, h), border_radius=9)
    pygame.draw.rect(s, edge, (0, 0, w, h), 2, border_radius=9)
    s.set_alpha(alpha)
    win.blit(s, (x, y))


_FONTS: dict = {}


def font(size: int):
    if size not in _FONTS:
        _FONTS[size] = pygame.font.Font(None, size)
    return _FONTS[size]


def clock_text(frames: int) -> str:
    s = frames // C.FPS
    return f"{s // 3600}:{s // 60 % 60:02d}:{s % 60:02d}" if s >= 3600 else f"{s // 60}:{s % 60:02d}"


# -- pictograms ---------------------------------------------------------------------------------
def icon_up(win, cx, cy, col=GOLD, r=9) -> None:
    pygame.draw.polygon(win, col, [(cx, cy - r), (cx + r, cy + 1), (cx + r // 3, cy + 1), (cx + r // 3, cy + r),
                                   (cx - r // 3, cy + r), (cx - r // 3, cy + 1), (cx - r, cy + 1)])


def icon_clock(win, cx, cy, col=GOLD, r=9, t=0) -> None:
    pygame.draw.circle(win, col, (cx, cy), r, 2)
    pygame.draw.line(win, col, (cx, cy), (cx, cy - r + 4), 2)
    a = t / C.FPS * 2 * math.pi / 60  # the second hand goes round once a minute
    pygame.draw.line(win, col, (cx, cy), (cx + (r - 3) * math.sin(a), cy - (r - 3) * math.cos(a)), 1)


def icon_arrow(win, cx, cy, d, col=CREAM, r=8) -> None:
    """d: (dx, dy) unit direction."""
    dx, dy = d
    px, py = -dy, dx
    tip = (cx + dx * r, cy + dy * r)
    base = (cx - dx * r * 0.2, cy - dy * r * 0.2)
    pygame.draw.polygon(win, col, [tip, (base[0] + px * r * 0.8, base[1] + py * r * 0.8),
                                   (base[0] - px * r * 0.8, base[1] - py * r * 0.8)])
    pygame.draw.line(win, col, base, (cx - dx * r, cy - dy * r), 4)


def icon_hand(win, cx, cy, col=CREAM) -> None:
    """An open hand: interact (throw / punch / wave)."""
    pygame.draw.rect(win, col, (cx - 6, cy - 2, 12, 10), border_radius=3)
    for i, h in enumerate((7, 9, 9, 7)):
        pygame.draw.rect(win, col, (cx - 6 + 3 * i, cy - 2 - h, 2, h + 2), border_radius=1)
    pygame.draw.rect(win, col, (cx + 5, cy, 5, 2), border_radius=1)


def icon_restart(win, cx, cy, col=CREAM, r=8) -> None:
    pygame.draw.arc(win, col, (cx - r, cy - r, 2 * r, 2 * r), 0.6, 2 * math.pi - 0.2, 2)
    pygame.draw.polygon(win, col, [(cx + r - 4, cy - 6), (cx + r + 3, cy - 3), (cx + r - 2, cy + 2)])


def icon_cross(win, cx, cy, col=CREAM, r=6) -> None:
    pygame.draw.line(win, col, (cx - r, cy - r), (cx + r, cy + r), 3)
    pygame.draw.line(win, col, (cx - r, cy + r), (cx + r, cy - r), 3)


def icon_play(win, cx, cy, col=CREAM, r=10) -> None:
    pygame.draw.polygon(win, col, [(cx - r * 0.6, cy - r), (cx - r * 0.6, cy + r), (cx + r, cy)])


def icon_pause(win, cx, cy, col=CREAM, r=10) -> None:
    pygame.draw.rect(win, col, (cx - r * 0.8, cy - r, r * 0.6, 2 * r))
    pygame.draw.rect(win, col, (cx + r * 0.2, cy - r, r * 0.6, 2 * r))


def keycap(win, x, y, label, w=None) -> int:
    """A key cap with its letter; returns its width."""
    img = font(24).render(label, True, INK)
    w = w or max(28, img.get_width() + 14)
    pygame.draw.rect(win, (150, 120, 110), (x, y + 3, w, 26), border_radius=6)
    pygame.draw.rect(win, CREAM, (x, y, w, 25), border_radius=6)
    win.blit(img, (x + w / 2 - img.get_width() / 2, y + 13 - img.get_height() / 2))
    return w


# -- the HUD ----------------------------------------------------------------------------------
def draw_hud(win, score: float, frames: int, energy=None) -> None:
    """Top left: best height and the clock. energy = [(you 0..1, carrying), (buddy 0..1, carrying)]."""
    big = font(34)
    a = big.render(f"{score:.0f}", True, CREAM)
    b = big.render(clock_text(frames), True, CREAM)
    w = 34 + a.get_width() + 26 + 34 + b.get_width() + 14
    h = 40 + (22 if energy else 0)
    x, y = 12, 8
    panel(win, (x, y, w, h))
    icon_up(win, x + 18, y + 20)
    win.blit(a, (x + 34, y + 20 - a.get_height() / 2))
    cx = x + 34 + a.get_width() + 26
    icon_clock(win, cx + 6, y + 20, t=frames)
    win.blit(b, (cx + 22, y + 20 - b.get_height() / 2))
    if energy:
        bw = (w - 30) // 2
        for i, (k, carry) in enumerate(energy):
            bx, by = x + 10 + i * (bw + 10), y + 42
            pygame.draw.rect(win, INK, (bx, by, bw, 10), border_radius=4)
            fill = (110, 200, 90) if k >= 0.6 else (235, 180, 60) if k >= C.ENERGY_TIRED / C.ENERGY_MAX else (220, 70, 60)
            if k > 0.01:
                pygame.draw.rect(win, fill, (bx + 1, by + 1, max(2, round((bw - 2) * min(1.0, k))), 8), border_radius=3)
            pygame.draw.rect(win, PLAYER[i], (bx, by, bw, 10), 1, border_radius=4)
            if carry:
                pygame.draw.circle(win, (255, 220, 110), (bx + bw - 6, by - 4), 4)


def _veil(win) -> None:
    v = pygame.Surface(win.get_size(), pygame.SRCALPHA)
    v.fill((20, 14, 30, 150))
    win.blit(v, (0, 0))


def _row(win, x, y, caps, draw_icon) -> int:
    for c in caps:
        x += keycap(win, x, y, c) + 4
    draw_icon(x + 14, y + 12)
    return x + 40


def controls(win, cx, y) -> None:
    """The moves as key caps and pictograms, centred on cx."""
    rows = [
        (("A", "D"), lambda x, yy: (icon_arrow(win, x - 6, yy, (-1, 0)), icon_arrow(win, x + 14, yy, (1, 0)))),
        (("W",), lambda x, yy: icon_arrow(win, x, yy, (0, -1))),
        (("S",), lambda x, yy: icon_arrow(win, x, yy, (0, 1))),
        (("J",), lambda x, yy: icon_hand(win, x, yy)),
        (("R",), lambda x, yy: icon_restart(win, x, yy)),
    ]
    widths = [sum(max(28, font(24).size(c)[0] + 14) + 4 for c in caps) + 44 for caps, _ in rows]
    x = cx - (sum(widths) + 16 * (len(rows) - 1)) / 2
    for (caps, ic), w in zip(rows, widths):
        _row(win, x, y, caps, ic)
        x += w + 16


def title_card(win, t: int, best: float) -> None:
    _veil(win)
    W, H = win.get_size()
    w, h = 560, 170
    x, y = W / 2 - w / 2, H / 2 - h / 2
    panel(win, (x, y, w, h))
    # two climbers' colours and the play symbol
    pulse = 1 + 0.12 * math.sin(t / 8)
    icon_play(win, W / 2, y + 48, GOLD, round(22 * pulse))
    for i, col in enumerate(PLAYER):
        pygame.draw.rect(win, col, (W / 2 - 80 + i * 140, y + 34, 20, 28), border_radius=5)
    controls(win, W / 2, y + 100)
    if best:
        img = font(24).render(f"{best:.0f}", True, GOLD)
        icon_up(win, W / 2 - img.get_width() / 2 - 12, y + h - 18, GOLD, 7)
        win.blit(img, (W / 2 - img.get_width() / 2 + 2, y + h - 18 - img.get_height() / 2))


class PlayStats:
    """How each player has been playing this game, for the pause card: no words, no judgement, just
    the two of you side by side (so you can see what the buddy has picked up from you)."""

    def __init__(self):
        self.frames = 0
        self.moving = [0, 0]
        self.jumps = [0, 0]
        self.waves = [0, 0]
        self.close = 0
        self.prev_jump = [False, False]

    def update(self, world, actions, events) -> None:
        self.frames += 1
        for i, a in enumerate(actions):
            self.moving[i] += bool(a.left or a.right)
            self.jumps[i] += bool(a.jump and not self.prev_jump[i])
            self.prev_jump[i] = bool(a.jump)
        for ev in events:
            if ev[0] == "wave" and len(ev) > 1 and ev[1] in (0, 1):
                self.waves[ev[1]] += 1
        a, b = world.players
        self.close += ((a.x - b.x) ** 2 + (a.y - b.y) ** 2) ** 0.5 < 5 * C.TILE

    def rows(self):
        """per stat: (icon, [you 0..1, buddy 0..1]) on a common scale."""
        m = max(1, self.frames) / 3600  # minutes
        out = [("move", [v / max(1, self.frames) for v in self.moving]),
               ("jump", [min(1.0, v / m / 60) for v in self.jumps]),   # 60 / min = full
               ("wave", [min(1.0, v / m / 6) for v in self.waves])]     # 6 / min = full
        return out, self.close / max(1, self.frames)


def _stat_icon(win, kind, cx, cy) -> None:
    if kind == "move":
        icon_arrow(win, cx - 6, cy, (-1, 0), CREAM, 6)
        icon_arrow(win, cx + 6, cy, (1, 0), CREAM, 6)
    elif kind == "jump":
        icon_arrow(win, cx, cy, (0, -1), CREAM, 8)
    else:
        icon_hand(win, cx, cy + 2)


def pause_card(win, stats: PlayStats | None = None, human: int = 0) -> None:
    _veil(win)
    W, H = win.get_size()
    rows, close = stats.rows() if stats and stats.frames > 60 else (None, 0)
    w, h = 360, 120 + (130 if rows else 0)
    x, y = W / 2 - w / 2, H / 2 - h / 2
    panel(win, (x, y, w, h))
    icon_pause(win, W / 2, y + 34, GOLD, 16)
    if rows:  # you (top bar) and the buddy (bottom bar), per behaviour
        for i, (kind, vals) in enumerate(rows):
            yy = y + 70 + 30 * i
            _stat_icon(win, kind, x + 34, yy + 8)
            for j, pid in enumerate((human, 1 - human)):
                bw = round(240 * max(0.0, min(1.0, vals[pid])))
                pygame.draw.rect(win, INK, (x + 60, yy + j * 10, 240, 8), border_radius=3)
                if bw:
                    pygame.draw.rect(win, PLAYER[pid], (x + 60, yy + j * 10, bw, 8), border_radius=3)
        # together: two dots joined by a line, as long as the share of time you've been close
        yy = y + 70 + 30 * len(rows)
        pygame.draw.circle(win, PLAYER[human], (x + 28, yy + 8), 4)
        pygame.draw.circle(win, PLAYER[1 - human], (x + 40, yy + 8), 4)
        pygame.draw.rect(win, INK, (x + 60, yy + 4, 240, 8), border_radius=3)
        pygame.draw.rect(win, GOLD, (x + 60, yy + 4, round(240 * close), 8), border_radius=3)
        y += 130
    xx = W / 2 - 150
    for caps, ic in ((("Esc",), lambda a, b: icon_play(win, a, b, CREAM, 9)),
                     (("R",), lambda a, b: icon_restart(win, a, b)),
                     (("Q",), lambda a, b: icon_cross(win, a, b))):
        xx = _row(win, xx, y + 72, caps, ic) + 14
