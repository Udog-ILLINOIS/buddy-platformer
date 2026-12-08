from aim import *
from buddy_platformer.world import Action
from buddy_platformer.bot import feet_row, center_x
from collections import Counter
res = Counter()
for seed in range(40):
    w, top = world_for(trust_bridge)
    w.seed = seed
    b, o = w.players
    b.x, b.y = spawn_xy(4, 4 + top, b.w, b.h)     # blue has left its button
    col = 10 + seed % 7
    o.x, o.y = spawn_xy(col, 4 + top, o.w, o.h)   # orange mid-bridge, bridge is gone
    spikes = 0
    for f in range(400):
        ev = w.step([Action(), Action()])
        spikes += sum(e[0] == "spike" for e in ev)
        if f > 60 and o.on_ground and abs(o.kb_vx) < 0.1: break
    r, c = feet_row(o) - top, center_x(o) / 16
    where = "floor" if r == 9 else ("LEFT side" if c < 9 else "RIGHT ledge (skips puzzle)" if r == 4 and c > 17.5 else f"row{r}")
    res[where] += 1
print(res)
