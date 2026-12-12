"""The buddy as its own process: listens on the game's data port, keeps an exact copy of the game
(same level, same actions -> same world), and plays its character through the control port.

  python -m buddy_platformer.buddy                 the kind buddy (mirrors how you treat it)
  python -m buddy_platformer.buddy --kind scripted the plain scripted partner
  python -m buddy_platformer.buddy --kind idle

Any other program can take its place: see ports.py for the protocol.
"""
from __future__ import annotations

import argparse
import time
from pathlib import Path

from .levels import load_level
from .ports import Client, list_to_action
from .world import Action, World

MODELS = Path(__file__).resolve().parents[2] / "data" / "models"


def make_brain(kind: str, world: World, me: int, a):
    """-> (act(), extras()) for this kind of buddy."""
    if kind == "idle":
        return (lambda: Action()), (lambda: {})
    if kind == "scripted":
        from .bot import ScriptedBot

        bot = ScriptedBot(world, control=(me,))
        act = lambda: bot.act()[me] or Action()
        act.bot = bot
        return act, (lambda: {"say": bot.say() or ""})
    from .mirror import CountsPredictor, GRUPredictor, MirrorPolicy, OpportunityTracker
    from .mirror_persona import MirrorChooser, attach
    from .personas import Director, PersonaBot

    bot = PersonaBot(world, me, kindness=0.5, reciprocity=0.0, seed=a.seed, director=Director(world, control=(me,)))
    mfile = MODELS / f"{a.mirror_model}.pkl"
    pred = GRUPredictor(mfile) if mfile.exists() and a.mirror_model != "counts" else CountsPredictor()
    mp = MirrorPolicy(pred, partner=1 - me, gain=a.mirror_gain)
    tracker = OpportunityTracker()
    attach(bot, tracker, MirrorChooser(mp))
    bot.clumsy = a.clumsy
    seen = [0]

    def act():
        return bot.act(None, me) or Action()

    def after_step(events):
        tracker.update(world, events)
        new, seen[0] = tracker.decisions[seen[0]:], len(tracker.decisions)
        if new:
            mp.feed(new)

    def extras():
        say = mp.say if mp.say and world.frame - mp.say_t < 200 else (bot.dir.bot.say() or "")
        return {"say": say, "bond": round(mp.friendliness(), 3)}

    act.after_step = after_step
    act.bot = bot
    return act, extras


def drop_plans(obj, depth: int = 0, seen=None) -> None:
    """Forget every planned move sequence (bot.Nav.seq) in the bot: after frames the game played
    without us, a sequence planned for back then no longer fits. The next step replans from here."""
    from .bot import Nav

    seen = seen if seen is not None else set()
    if depth > 4 or id(obj) in seen:
        return
    seen.add(id(obj))
    if isinstance(obj, Nav):
        obj.seq = []
        return
    if isinstance(obj, dict):
        for v in obj.values():
            drop_plans(v, depth + 1, seen)
    elif isinstance(obj, (list, tuple)):
        for v in obj:
            drop_plans(v, depth + 1, seen)
    elif hasattr(obj, "__dict__") and type(obj).__module__.startswith("buddy_platformer") and not isinstance(obj, World):
        for v in vars(obj).values():
            drop_plans(v, depth + 1, seen)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--kind", choices=["kind", "scripted", "idle"], default="kind")
    ap.add_argument("--mirror-model", default="mirror_mlp")
    ap.add_argument("--mirror-gain", type=float, default=1.5)
    ap.add_argument("--clumsy", type=float, default=0.6)
    ap.add_argument("--connect-timeout", type=float, default=20.0)
    a = ap.parse_args()

    t0 = time.time()
    while True:
        try:
            cl = Client(control=True)
            break
        except OSError:
            if time.time() - t0 > a.connect_timeout:
                raise SystemExit("buddy: no game on the data port")
            time.sleep(0.1)
    h = cl.hello
    a.seed = h["seed"]
    me = h["buddy"]
    world = World(load_level(seed=h["seed"], rooms=h["rooms"]), seed=h["seed"])
    act, extras = make_brain(a.kind, world, me, a)
    after = getattr(act, "after_step", None)
    last_extra, sent = {}, {}
    stale = started = False
    brain_root = getattr(act, "bot", None)
    while not cl.closed:
        msgs = cl.poll(0.05)
        for m in msgs:
            if "reset" in m:
                world.reset_chunk(m["reset"])
                continue
            if m["f"] != world.frame:
                continue  # (cannot happen with an in-order stream; ignore rather than desync)
            if started and sent.pop(m["f"], None) != m["a"][me]:
                stale = True  # the game played this frame without our move (we were late or thinking)
            ev = world.step([list_to_action(m["a"][0]), list_to_action(m["a"][1])])
            if after:
                after(ev)
        if not msgs:
            continue
        if stale:
            drop_plans(brain_root)
            stale = False
        # caught up with the game: decide for the frame it is about to play
        x = extras()
        move = act()
        sent = {k: v for k, v in sent.items() if k >= world.frame - 2}
        sent[world.frame] = [int(move.left), int(move.right), int(move.jump), int(move.punch)]
        started = True
        cl.act(world.frame, move, **{k: v for k, v in x.items() if last_extra.get(k) != v})
        last_extra = x


if __name__ == "__main__":
    main()
