"""Buddy plug-in API. Every buddy is: state in, action out.

`state` is World.snapshot() (plus static level info available via the header);
`me` is the id of the character the buddy drives (0 or 1).
"""
from __future__ import annotations

from .world import Action


class Buddy:
    name = "base"

    def reset(self) -> None:
        pass

    def act(self, state: dict, me: int) -> Action:
        raise NotImplementedError


class IdleBuddy(Buddy):
    """Starting buddy: does nothing until it has learned from you."""

    name = "idle"

    def act(self, state: dict, me: int) -> Action:
        return Action()


class ScriptedBuddy(Buddy):
    """Hand-written partner: follows each puzzle's known solution and climbs by planning
    jumps in a copy of the game. It needs the live World, not just the snapshot.
    Baseline for the learned buddies, and a demo partner."""

    name = "scripted"

    def __init__(self, world, me: int):
        from .bot import ScriptedBot

        self.bot = ScriptedBot(world, control=(me,))
        self.me = me

    def set_me(self, me: int) -> None:
        self.me = me
        self.bot.control = {me}

    def act(self, state: dict, me: int) -> Action:
        if me != self.me:
            self.set_me(me)
        return self.bot.act()[me] or Action()
