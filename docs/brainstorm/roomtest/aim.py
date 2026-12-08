import sys
from rooms import *
from buddy_platformer.world import World, spawn_xy
from buddy_platformer import config as C

def world_for(room):
    chunks.TEACH_ORDER = [room, room]; chunks.ALL_PUZZLES = chunks.TEACH_ORDER
    for s in range(400):
        lv = chunks.build_tower(s, n_puzzles=2)
        if not lv.chunks[2].get("mirror"):
            break
    w = World(lv, seed=s)
    ck = lv.chunks[2]
    top = ck["top"] + 1  # local row 0
    return w, top

def aim(w, top, thrower, tpos, cpos, press=None):
    p = w.players[thrower]; o = w.players[1 - thrower]
    p.x, p.y = spawn_xy(tpos[0], tpos[1] + top, p.w, p.h)
    o.x, o.y = spawn_xy(cpos[0], cpos[1] + top, o.w, o.h)
    p.facing = 1 if o.x > p.x else -1
    w.active = (1, 3)
    for _ in range(3):
        w.update_switches([])
    it = next(i for i in w.items if i.chunk == 2)
    it.x = p.x + (p.w - it.w) / 2; it.y = p.y - it.h - 1
    return w.aim_throw(p, it)

def scan(room, thrower, row, cols, cpos, label=""):
    w, top = world_for(room)
    out = []
    for c in cols:
        a = aim(w, top, thrower, (c, row), cpos)
        out.append("%s" % ("Y" if a else "."))
    print(f"{room.__name__} {label} thrower row {row} cols {cols[0]}..{cols[-1]} -> catcher {cpos}: {''.join(out)}")

if __name__ == "__main__":
    cols = list(range(1, 25))
    scan(mail_slot, 0, 4, list(range(1, 11)), (12, 1), "pedestal/walkway")
    scan(mail_slot, 0, 7, cols, (12, 1), "floor")
    for cc in (2, 3, 4, 5):
        scan(relay, 0, 9, cols, (cc, 1), "floor->shelf (should be blocked)")
        scan(relay, 1, 9, cols, (cc, 1), "orange floor->shelf")
        scan(relay, 1, 5, list(range(16, 22)), (cc, 1), "O ledge->shelf")
    scan(relay, 0, 9, cols, (17, 5), "floor->O ledge")
    scan(relay, 0, 9, cols, (20, 1), "floor->orange top")
    scan(window, 0, 9, cols, (13, 5), "floor->button (gate open since catcher on it)")
    scan(window, 0, 9, cols, (15, 5), "floor->off button (gate closed)")
    scan(island_toss, 1, 2, list(range(15, 21)), (6, 6), "island->pad")
    scan(island_toss, 1, 2, list(range(15, 21)), (3, 6), "island->pad3")
    scan(island_toss, 1, 8, cols, (6, 6), "floor->pad")
