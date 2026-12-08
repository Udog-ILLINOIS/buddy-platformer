from aim import *
import aim as A
cols = list(range(1, 25))
def aim_settled(w, top, thrower, tpos, cpos):
    p = w.players[thrower]; o = w.players[1 - thrower]
    p.x, p.y = spawn_xy(tpos[0], tpos[1] + top, p.w, p.h)
    o.x, o.y = spawn_xy(cpos[0], cpos[1] + top, o.w, o.h)
    p.facing = 1 if o.x > p.x else -1
    w.active = (1, 3)
    for _ in range(60): w.update_switches([])
    it = next(i for i in w.items if i.chunk == 2)
    it.x = p.x + (p.w - it.w) / 2; it.y = p.y - it.h - 1
    return w.aim_throw(p, it)
A.aim = aim_settled
scan(window, 0, 9, cols, (13, 5), "floor->catcher ON button")
scan(window, 0, 9, [c for c in cols if c != 4], (15, 5), "floor->catcher OFF button (want none)")
scan(window, 0, 9, [c for c in cols if c != 4], (10, 5), "floor->catcher left of window, off button (want none)")
for cc in (2, 3, 4, 5, 6):
    scan(relay, 1, 9, cols, (cc, 1), "floor->shelf")
    scan(relay, 1, 5, list(range(16, 22)), (cc, 1), "O ledge->shelf")
scan(relay, 0, 6, [1,2,3], (17, 5), "pedestal->O ledge")
scan(relay, 0, 6, [1,2,3], (21, 1), "pedestal->O top")
scan(mail_slot, 0, 4, list(range(1, 11)), (12, 1), "pedestal/walkway->perch")
scan(island_toss, 1, 2, list(range(15, 21)), (6, 6), "island->pad")
