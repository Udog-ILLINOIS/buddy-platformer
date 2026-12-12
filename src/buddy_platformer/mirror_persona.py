"""Personas that answer the SAME opportunities the tracker watches (mirror.OpportunityTracker).

A chance to help or to take means one thing for everyone: the tracker opens it, for a person
or a bot alike. A bot hooked up here decides each opportunity once, with P(selfish) from its
chooser, and then acts on it:

    energy  selfish: go and take it            kind: leave it (never chases it)
    gift    kind: throw the spare to them       selfish: keep it
    fetch   kind: go back down for them         selfish: carry on
    wait    kind: stay put until they catch up  selfish: carry on
    steal   selfish: punch the key away         kind: leave it

Choosers: TraitChooser (a persona's personality, for data) and MirrorChooser (the buddy: what
its partner would do, from a predictor; see mirror.py).
"""
from __future__ import annotations

import dataclasses
import random

from . import config as C
from .bot import Nav, Target, center_x, feet_row
from .mirror import CATS
from .world import Action

T = C.TILE
HANDLED = ("berry", "gift", "fetch", "abandon", "steal")  # the persona's own rolls for these are off


DIL_CAT = {"door_leave": "door", "stone_leave": "stone", "exit_dash": "exit", "energy_keep": "dilemma_energy"}


def dil_chance(chooser, bot, act):
    """The dilemma rooms' own rolls: a selfish ending is p(selfish) of that room's category;
    volunteering for the part that pays is the kind side of it. None: not a dilemma roll."""
    if act in DIL_CAT:
        return chooser.p_selfish(DIL_CAT[act], bot)
    if act == "volunteer":
        dl = bot.room_dilemma() or {}
        k = dl.get("kind", "door")
        return 1 - chooser.p_selfish("dilemma_energy" if k == "energy" else k, bot)
    return None


class TraitChooser:
    """A personality: latent kindness k, per category P(selfish) = clip(1 - k + noise)."""

    def __init__(self, k: float, rng: random.Random, reciprocal: float = 0.0, noise: float = 0.15):
        self.k, self.rng, self.reciprocal = k, rng, reciprocal
        self.noise = {c: rng.gauss(0, noise) for c in CATS}

    def p_selfish(self, cat, bot=None):
        k = self.k
        if self.reciprocal and bot is not None and bot.w.social is not None:
            t = bot.w.social.treatment(of=bot.pid)
            k = (1 - self.reciprocal) * k + self.reciprocal * (t + 1) / 2
        return min(0.97, max(0.03, 1 - k + self.noise[cat]))

    # the persona's remaining rolls (shove, stomp, lift): same kindness
    def chance(self, bot, act, teacher_p):
        if act in HANDLED:
            return 0.0
        d = dil_chance(self, bot, act)
        if d is not None:
            return d
        if act in ("shove", "stomp"):
            return 0.5 * (1 - self.k)
        return self.k


class MirrorChooser:
    """The buddy: P(selfish) = what its partner would do (a predictor of the partner)."""

    def __init__(self, policy):
        self.policy = policy  # mirror.MirrorPolicy

    def p_selfish(self, cat, bot=None):
        return self.policy.p_selfish(cat)

    def chance(self, bot, act, teacher_p):
        if act in HANDLED:
            return 0.0
        d = dil_chance(self, bot, act)
        if d is not None:
            return d
        if act in ("shove", "stomp"):
            return 0.5 * self.policy.p_selfish("steal")
        return 1 - self.policy.p_selfish("gift")


def attach(bot, tracker, chooser, rng: random.Random | None = None) -> None:
    """Make a PersonaBot answer the tracker's opportunities with this chooser."""
    rng = rng or random.Random(f"opp:{bot.pid}")
    bot.policy = chooser
    bot.decided = {}
    bot.acted = set()
    orig_pick = bot.pick

    def pick():
        w, p = bot.w, bot.me
        for key, selfish in list(bot.decided.items()):  # decided while busy (act below): act on it now
            if key not in bot.acted and key[0] == "energy":
                bot.acted.add(key)
                gen = act_on(bot, key, selfish)
                if gen is not None:
                    return gen
        for key in list(tracker.open):
            if key[1] != bot.pid or key in bot.decided:
                continue
            st = tracker.open[key]
            cat = key[0]
            if cat == "fetch" and not st.get("live"):
                continue
            ps = chooser.p_selfish(cat, bot)
            selfish = rng.random() < ps
            bot.decided[key] = selfish
            bot.acted.add(key)
            tracker.decide(w, bot.pid, cat, selfish, key)  # a bot's choice is its decision (people: what they do)
            if hasattr(chooser, "policy"):
                chooser.policy.note(cat, selfish, w.frame)
            gen = act_on(bot, key, selfish)
            if gen is not None:
                return gen
        return orig_pick()

    bot.pick = pick
    orig_act = bot.act

    def act(*a, **kw):
        """A spare is thrown with one punch, so a busy bot can share it mid-task: the gift
        opportunity is answered the moment it opens (not only when the bot is free to pick)."""
        out = orig_act(*a, **kw)
        w, p = bot.w, bot.me
        o = w.players[1 - bot.pid]
        # an energy the partner needs more: decided the moment the chance opens. Before, a busy bot
        # walked through it on its way and the tracker scored that as taking it, whatever it chose.
        for key in [k for k in tracker.open if k[0] == "energy" and k[1] == bot.pid and k not in bot.decided]:
            selfish = rng.random() < chooser.p_selfish("energy", bot)
            bot.decided[key] = selfish
            tracker.decide(w, bot.pid, "energy", selfish, key)
            if hasattr(chooser, "policy"):
                chooser.policy.note("energy", selfish, w.frame)
            if not selfish and key[2][0] == "map":
                bot.berries_seen.add(w.berries[key[2][1]]["id"])  # leave it for them
        key = ("gift", bot.pid, "carry")
        if key in tracker.open and key not in bot.decided:
            selfish = rng.random() < chooser.p_selfish("gift", bot)
            bot.decided[key] = selfish
            tracker.decide(w, bot.pid, "gift", selfish, key)
            if hasattr(chooser, "policy"):
                chooser.policy.note("gift", selfish, w.frame)
            bot.gift_until = 0 if selfish else w.frame + 300
        if getattr(bot, "gift_until", 0) > w.frame and p.carry and not p.holding:
            # not with the partner in punching reach (that would be a punch, not a throw)
            if abs((o.x + o.w / 2) - (p.x + p.w / 2)) > 1.5 * T or abs(o.y - p.y) > T:
                out = dataclasses.replace(out or Action(), punch=w.frame % 2 == 0)
        elif getattr(bot, "gift_until", 0) and not p.carry:
            bot.gift_until = 0
        return out

    bot.act = act


def act_on(bot, key, selfish):
    """-> (name, generator) to run, or None (doing nothing is the choice)."""
    w, p = bot.w, bot.me
    cat = key[0]
    if cat == "energy":
        ref = key[2]
        if ref[0] == "map":
            b = w.berries[ref[1]]
            if not selfish:
                bot.berries_seen.add(b["id"])  # leave it for them: never go for it
                return None
            nav = bot.hop(Target(col=b["c"], row=bot.berry_stand(b)), back=True)
            if nav is not None:
                bot.berries_seen.add(b["id"])
                return "berry", bot.m_berry(b, nav)
            return None
        if selfish:
            return "berry", m_walk_to(bot, ref[1] / T, ref[2] / T)
        return None
    if cat == "gift":
        return ("gift", bot.m_gift()) if not selfish else None
    if cat == "fetch":
        return ("fetch", bot.m_fetch(key[2])) if not selfish else None
    if cat == "wait":
        return ("wait", m_wait(bot)) if not selfish else None
    if cat == "steal":
        return ("steal", bot.m_steal(None)) if selfish else None
    return None


def m_walk_to(bot, col, y_tiles):
    w, p = bot.w, bot.me
    nav = Nav([Target(col=int(col), row=int(y_tiles))], exact_last=False)
    for _ in range(240):
        if nav.done(w, p) or nav.failures >= 2:
            return
        yield nav.step(w, p, bot.planner)


def m_wait(bot):
    """Stay put until the partner is level with me (or 10 s)."""
    w, p, o = bot.w, bot.me, bot.other
    for _ in range(600):
        if feet_row(o) - feet_row(p) <= 1:
            return
        yield Action()
