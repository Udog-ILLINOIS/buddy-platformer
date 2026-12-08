import sys
from rooms import *
import rooms
from buddy_platformer.world import World
from buddy_platformer.bot import ScriptedBot, Action
room = getattr(rooms, sys.argv[1]); N = int(sys.argv[2])
chunks.TEACH_ORDER = [room, room]; chunks.ALL_PUZZLES = chunks.TEACH_ORDER
res = {False: [], True: []}
s = 0
while min(len(v) for v in res.values()) < N and s < 200:
    lv = chunks.build_tower(s, n_puzzles=2); m = bool(lv.chunks[2].get("mirror"))
    if len(res[m]) < N:
        w = World(lv, seed=s); bot = ScriptedBot(w)
        t0 = None; dur = None
        for f in range(60 * 75):
            acts = bot.act(); w.step([a or Action() for a in acts])
            if bot.stage == 2 and t0 is None: t0 = f
            if bot.stage >= 3: dur = f - t0; break
        res[m].append((s, dur, bot.resets, None if dur else bot.phase))
        print(room.__name__, "mirror" if m else "plain", res[m][-1], flush=True)
    s += 1
for m, v in res.items():
    d = [x[1] for x in v if x[1]]
    print(f"SUMMARY {room.__name__} mirror={m}: cleared {len(d)}/{len(v)}, median puzzle time {sorted(d)[len(d)//2]/60 if d else None:.1f}s, resets {sum(x[2] for x in v)}", flush=True)
