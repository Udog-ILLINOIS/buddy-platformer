"""The buddy as its own process: listens on the game's data port, keeps an exact copy of the game
(same level, same actions -> same world), and plays its character through the control port.

  python -m buddy_platformer.buddy                 the scripted partner
  python -m buddy_platformer.buddy --kind idle     stands still
  python -m buddy_platformer.buddy --kind mimic --model data/mimic/models/<name>.pt   a learned mimic

Any other program can take its place: see ports.py for the protocol.
"""
from __future__ import annotations

import argparse
import time

from .levels import load_level
from .ports import Client, action_to_list, list_to_action
from .world import Action, World

def make_brain(kind: str, world: World, me: int, a):
    """-> act(): the buddy's keys for the frame the game is about to play."""
    if kind == "idle":
        return lambda: Action()
    if kind == "mimic":
        return mimic_brain(world, me, a.model)
    if kind == "solo":  # the selfish rule-based buddy: never waits for you, takes every solo door
        from .bot import SoloBot

        solo = SoloBot(world, me)
        return solo.act
    from .bot import ScriptedBot

    bot = ScriptedBot(world, control=(me,))
    act = lambda: bot.act()[me] or Action()
    act.bot = bot
    return act


def mimic_brain(world: World, me: int, path: str):
    """A learned model plays the buddy (mimic/): it presses what the person it learned from would."""
    import torch

    from .mimic.closed import _load
    from .mimic.rollout import MimicAgent

    torch.set_num_threads(1)
    import os

    net = _load(path)
    # held draws (see plan.PlanAgent): they cure the plan model's dithering (validation: 23% -> better
    # style, same climb) but over-smooth recurrent models (GAIL: 36% climb -> 26%), so only plan models
    if getattr(net, "kind", "") == "skills":
        from .mimic.skills import SkillAgent

        return SkillAgent(net.blob, world, me).act
    if getattr(net, "kind", "") == "prior":
        from .mimic.prior import PriorAgent

        return PriorAgent(net, world, me).act
    if getattr(net, "kind", "") == "plan":
        from .mimic.plan import PlanAgent

        return PlanAgent(net, world, me, hold=int(os.environ.get("BUDDY_MIMIC_HOLD", "8"))).act
    return MimicAgent(net, world, me, hold=int(os.environ.get("BUDDY_MIMIC_HOLD", "0"))).act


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
    ap.add_argument("--kind", choices=["scripted", "solo", "idle", "mimic"], default="scripted")
    ap.add_argument("--model", default="data/mimic/models/mimic.pt", help="for --kind mimic")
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
    act = make_brain(a.kind, world, me, a)
    sent = {}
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
            world.step([list_to_action(m["a"][0]), list_to_action(m["a"][1])])
        if not msgs:
            continue
        if stale:
            drop_plans(brain_root)
            stale = False
        # caught up with the game: decide for the frame it is about to play
        move = act()
        sent = {k: v for k, v in sent.items() if k >= world.frame - 2}
        sent[world.frame] = action_to_list(move)
        started = True
        cl.act(world.frame, move)


if __name__ == "__main__":
    main()
