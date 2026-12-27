"""Echo mode: split screen, you on the left, the buddy on the right, each in its own copy of the same
tight tower.   python -m buddy_platformer.echo

You climb first. When you reach the flag at the top, the buddy waits a second and then plays back the
exact keys you pressed, from the exact same start (the world is deterministic, so it climbs exactly as
you did, falls included).

Keys:  A/D or Left/Right move   W / Up / Space jump   S / Down drop through
       R  restart this tower    N  next tower    Esc / Q quit
"""
from __future__ import annotations

import argparse
import random

import pygame

from . import config as C
from .levels import Level
from .render import make_renderer, pix_text
from .world import Action, World

T = C.TILE
COLS = 13                 # the tight tower: 11 tiles to stand on between two walls
WAIT = C.FPS              # the buddy waits a second before it starts
HALF = C.VIEW_W // 2


def build(seed: int, rows: int = 60, buddy: bool = False) -> Level:
    """A narrow climb of thin platforms (rise <= 2 tiles, gaps <= 2 tiles: every jump is easy to make),
    a flag ledge at the top. Column 13 is a sealed pocket that parks the unused second player out of
    sight. buddy=True swaps the spawns, so the orange player starts exactly where blue does."""
    rng = random.Random(f"echo:{seed}")
    w = COLS + 2
    g = [["."] * w for _ in range(rows)]
    for r in range(rows):
        g[r][0] = g[r][COLS - 1] = g[r][w - 1] = "#"
        g[r][COLS] = "#"
    g[0] = ["#"] * w
    floor = rows - 1
    g[floor] = ["#"] * w
    g[floor - 1][COLS] = "."              # the pocket: one cell above the floor, walled in
    g[floor - 2][COLS] = "."
    start_c = 2 + rng.randint(0, 2)
    me, other = ("2", "1") if buddy else ("1", "2")
    g[floor - 1][start_c] = me
    g[floor - 1][COLS] = other
    row, prev, first = floor, (1, COLS - 2), True
    goal_row = 3
    while True:
        rise = 2 if first or rng.random() < 0.7 else 1
        first = False
        row -= rise
        if row <= goal_row + 1:
            break
        for _ in range(60):
            pw = rng.randint(2, 4)
            c0 = rng.randint(max(1, prev[0] - 2 - pw), min(COLS - 1 - pw, prev[1] + 2 + 1))
            c1 = c0 + pw - 1
            if c1 <= COLS - 2 and not (c0 >= prev[0] and c1 <= prev[1] and rise == 1):
                break
        for c in range(c0, c1 + 1):
            g[row][c] = "-"
        prev = (c0, c1)
    # the flag ledge: reachable from the last platform, 3 wide
    c0 = min(max(1, prev[0] + rng.choice((-2, 2))), COLS - 4)
    for c in range(c0, c0 + 3):
        g[goal_row][c] = "-"
    chunk = {"name": "echo", "kind": "filler", "tier": 0.0, "top": 0, "bottom": floor,
             "spawn": [[start_c, floor - 1], [COLS, floor - 1]], "mirror": False, "hint": "",
             "paths": {"0": [], "1": []}}
    lv = Level(name=f"echo_s{seed}", seed=seed, map=["".join(r) for r in g], chunks=[chunk])
    lv.goal = (goal_row, c0, c0 + 2)
    lv.validate()
    return lv


def at_goal(world: World, pid: int) -> bool:
    p = world.players[pid]
    row, c0, c1 = world.level.goal
    feet = p.y + p.h
    return p.on_ground and abs(feet - row * T) < 2 and c0 * T - p.w < p.x < (c1 + 1) * T


def read_keys(keys) -> Action:
    return Action(
        left=keys[pygame.K_a] or keys[pygame.K_LEFT],
        right=keys[pygame.K_d] or keys[pygame.K_RIGHT],
        jump=keys[pygame.K_w] or keys[pygame.K_UP] or keys[pygame.K_SPACE],
        down=keys[pygame.K_s] or keys[pygame.K_DOWN],
    )


class Round:
    def __init__(self, seed: int):
        self.seed = seed
        self.me = World(build(seed), seed=seed)
        self.bud = World(build(seed, buddy=True), seed=seed)
        self.tape: list[Action] = []
        self.state = "you"      # you -> wait -> echo -> done
        self.t = 0
        self.done_at = 0

    def step(self, a: Action) -> None:
        self.t += 1
        if self.state == "you":
            if self.me.players[0].jump_rising:  # a tap is a full jump (as in the main game)
                a.jump = True
            self.tape.append(Action(**vars(a)))
            self.me.step([a, Action()])
            if at_goal(self.me, 0):
                self.state, self.t = "wait", 0
            return
        self.me.step([a, Action()])  # you can still walk around up there
        if self.state == "wait" and self.t >= WAIT:
            self.state, self.t = "echo", 0
        if self.state == "echo":
            i = self.bud.frame
            self.bud.step([Action(), self.tape[i]])
            if i + 1 >= len(self.tape):
                self.state, self.done_at = "done", self.t
        elif self.state == "done":
            self.bud.step([Action(), Action()])


def crop(surf, renderer, world) -> pygame.Surface:
    ox = (C.VIEW_W - world.cols * T) // 2
    x0 = ox + COLS * T - HALF  # right edge = the tower's right wall: the pocket stays off screen
    return surf.subsurface((x0, 0, HALF, C.VIEW_H))


def label(view, text, x, y, col) -> None:
    pix_text(view, text, x, y, (0, 0, 0))
    pix_text(view, text, x - 1, y - 1, col)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--frames", type=int, default=0, help=argparse.SUPPRESS)   # tests
    args = ap.parse_args()

    pygame.init()
    window = pygame.display.set_mode((C.VIEW_W * C.SCALE, C.VIEW_H * C.SCALE), pygame.SCALED | pygame.RESIZABLE)
    pygame.display.set_caption("Buddy: echo")
    clock = pygame.time.Clock()
    view = pygame.Surface((C.VIEW_W, C.VIEW_H))

    def new(seed):
        rd = Round(seed)
        rl, rr = make_renderer(rd.me, "cozy"), make_renderer(rd.bud, "cozy")
        rl.follow(rd.me, 0, snap=True)
        rr.follow(rd.bud, 1, snap=True)
        return rd, rl, rr

    seed = args.seed
    rd, rl, rr = new(seed)
    running, n = True, 0
    while running:
        for e in pygame.event.get():
            if e.type == pygame.QUIT or (e.type == pygame.KEYDOWN and e.key in (pygame.K_ESCAPE, pygame.K_q)):
                running = False
            elif e.type == pygame.KEYDOWN and e.key == pygame.K_r:
                rd, rl, rr = new(seed)
            elif e.type == pygame.KEYDOWN and e.key == pygame.K_n:
                seed += 1
                rd, rl, rr = new(seed)
        rd.step(read_keys(pygame.key.get_pressed()))
        rl.take_hitstop()
        rr.take_hitstop()
        rl.follow(rd.me, 0)
        rr.follow(rd.bud, 1)
        view.blit(crop(rl.draw(rd.me, 0, False), rl, rd.me), (0, 0))
        view.blit(crop(rr.draw(rd.bud, 1, False), rr, rd.bud), (HALF, 0))
        pygame.draw.rect(view, (20, 20, 28), (HALF - 1, 0, 2, C.VIEW_H))
        label(view, "YOU", 6, 6, (120, 170, 255))
        label(view, "BUDDY", HALF + 6, 6, (255, 170, 90))
        msg = {"you": "climb to the top", "wait": "buddy is watching...", "echo": "buddy's turn",
               "done": "R again   N next tower"}[rd.state]
        label(view, msg, 6, C.VIEW_H - 12, (240, 240, 240))
        if rd.state == "echo":
            label(view, f"{rd.bud.frame * 100 // max(1, len(rd.tape))}%", HALF + 6, 16, (255, 220, 160))
        pygame.transform.scale(view, window.get_size(), window)
        pygame.display.flip()
        clock.tick(0 if args.frames else C.FPS)
        n += 1
        if args.frames and n >= args.frames:
            running = False
    pygame.quit()


if __name__ == "__main__":
    main()
