import sys
from rooms import *
import rooms
from buddy_platformer.world import World
from buddy_platformer.bot import ScriptedBot, Action, feet_row, center_x
room = getattr(rooms, sys.argv[1]); mirror = sys.argv[2] == "1"; T=int(sys.argv[3]) if len(sys.argv)>3 else 2400
chunks.TEACH_ORDER = [room, room]; chunks.ALL_PUZZLES = chunks.TEACH_ORDER
for s in range(int(sys.argv[4]) if len(sys.argv)>4 else 0, 400):
    lv = chunks.build_tower(s, n_puzzles=2)
    if bool(lv.chunks[2].get("mirror")) == mirror: break
w = World(lv, seed=s); bot = ScriptedBot(w, verbose=True)
top = lv.chunks[2]["top"] + 1
last = None
for f in range(T):
    acts = bot.act(); ev = w.step([a or Action() for a in acts])
    for e in ev:
        if e[0] in ("throw","pickup","unlock","spike","teleport","punch_hit","item_home","power"): print(f, e)
    if bot.stage >= 3: print("CLEARED at", f); break
    st = (bot.stage, bot.phase)
    if bot.stage == 2 and (st != last or f % 300 == 0):
        last = st
        print(f, "phase", bot.phase, [(round(center_x(p)/16-0.5,1), feet_row(p)-top, p.holding) for p in w.players],
              {pid: (a.kind, a.finished) for pid, a in (bot.actions or {}).items()})
