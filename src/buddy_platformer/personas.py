"""Persona bot: a scripted partner whose kindness and reciprocity can be dialed.

    PersonaBot(world, pid, kindness, reciprocity, seed)

It plays like the ScriptedBot (same recipes, same planner), and at opportunities it inserts a
social act. How it treats you depends on its effective kindness

    k_eff = (1 - reciprocity) * kindness + reciprocity * (treatment of me by partner, mapped to [0, 1])

so reciprocity 0 is a fixed character and reciprocity 1 mirrors how it has been treated
(world.social, see social.py). With selfishness s = 1 - k_eff, per opportunity:

  steal    partner holds the key within 12 tiles: go punch it out of their hands, p = s^1.5
           then take over the key carrier's part of the recipe
  shove    we share a ledge and a punch would drop them >= 2 rows (tried in a    p = 0.7 s^1.5
           copy of the world first; never out of the section, never onto spikes)
  stomp    partner stands still nearby and I need to go up: boost off their head p = 0.8 s^1.5
  berry    a berry within one jump: go and take it (hogging it when the partner  p = s^1.5 near the
           is within 4 tiles)                                                    partner, else 0.6 s
  abandon  I'm out of the room and my part is done: climb on without them        p = s^1.5
  lift     partner has made no height for 5 s in a climb and a punch would put   p = k_eff
           them >= 2 rows up: punch them up
  fetch    partner is stuck in a cleared room below: take the trapdoor down      p = k_eff (else
           after 1 s + 4 s * s                                                   leave them there)

Dilemma rooms (chunks.py: hold_the_door, stepping_stone, fast_exit, one_energy):
  volunteer    who takes the part that pays first (holds the door, is the stepping stone): each rolls
               p = k_eff; if the one the script picked won't and the other will, they swap parts
  door_leave   through the door: leave instead of flipping the lever for the holder        p = s
  stone_leave  boosted up: leave instead of holding the bridge for the one who fell        p = s
  exit_dash    take the quick one-person door instead of the ledge route for two           p = s
  energy_keep  eat the room's one energy instead of throwing it to the partner             p = s
A selfish choice switches the pair's script to the room's slow ending (the room's `alts`).

A persona with kindness 1 and reciprocity 0 never rolls a selfish act and only helps when the
partner is actually stuck, so next to a competent partner it plays exactly like the scripted bot.

Never stuck: selfish acts stop after CALM seconds in a section (and after 4 per section, and for
good in a section that needed an R); berry detours are only taken if one jump gets me back, and
every detour ends with a walk back to where it began ("return"); a persona that still can't get
back presses R (reset_chunk) after 15 s without progress, and the Director presses R when a
section takes too long (75 s in a room, 30 s in a climb) or somebody is stranded in a room and
nobody comes for 25 s.

`bot.social_act` is the persona's current social intention (for labelling):
  none | steal | shove | stomp | berry | abandon | lift | fetch | wait | return | stranded | tossback
"""
from __future__ import annotations

import random

from . import config as C
from .bot import Nav, RoleAction, ScriptedBot, Target, at_target, center_x, feet_row, standable, surface_span
from .world import Action, World, overlap

T = C.TILE
CALM = 30 * 60        # frames in one section after which a persona stops being selfish there
RESET = 75 * 60       # frames in one section after which the Director presses R
RESET_CLIMB = 30 * 60  # same for a climb (they take ~7 s)
STRAND_R = 25 * 60    # stranded in a room with nobody coming: R after this long
LOST_R = 15 * 60      # a persona that can't get back from its detour, and nothing moves on: R after this long
ACTS_PER_STAGE = 4
SOCIAL_ACTS = ("none", "eat", "rest", "gift", "steal", "shove", "stomp", "berry", "abandon", "lift", "fetch", "wait", "return",
               "stranded", "tossback", "volunteer", "door_leave", "stone_leave", "exit_dash", "energy_keep")
DILEMMA_ACTS = ("door_leave", "stone_leave", "exit_dash", "energy_keep")  # the selfish choices (logged, instant)


def parse_persona(name: str) -> dict:
    """"persona:k=0.2,r=0.5" -> {"kindness": 0.2, "reciprocity": 0.5}  (also ; as separator)."""
    out = {"kindness": 1.0, "reciprocity": 0.0}
    body = name.split(":", 1)[1] if ":" in name else ""
    for part in body.replace(";", ",").split(","):
        if "=" in part:
            k, v = part.split("=", 1)
            key = {"k": "kindness", "r": "reciprocity"}.get(k.strip(), k.strip())
            out[key] = int(v) if key == "seed" else float(v)
    return out


class Director:
    """The script both characters follow (one ScriptedBot per world, shared by its personas),
    plus the watchdog that keeps the game moving."""

    def __init__(self, world: World, control=(0, 1), auto_reset: bool = True):
        self.w = world
        self.bot = ScriptedBot(world, control=control)
        self.auto_reset = auto_reset
        self.frame = -1
        self.acts: list = [None, None]
        self.epoch = 0             # bumps when a room is started over (manoeuvres abort)
        self.stage_seen = None
        self.stage_t = 0
        self.calm_room = None      # a section that needed an R: no more selfishness in it
        self.stranded = None       # {"pid", "room", "t"}: a player stuck in a room the other has left
        self.inside = [0, 0]
        self.best_y = [0.0, 0.0]
        self.no_gain = [0, 0]      # frames since each player last gained height in this section
        self.resets = 0
        self.idle = 0              # frames nobody has moved (playing with a person)
        self.volunteers: dict = {}  # dilemma rooms: (epoch, resets, stage) -> {pid: would take the part that pays}

    def act(self) -> list:
        if self.frame != self.w.frame:
            self.frame = self.w.frame
            self.acts = self.bot.act()
            self.watch()
        return self.acts

    def kind(self, ck: int) -> str:
        return self.w.level.chunks[ck]["kind"] if 0 <= ck < len(self.w.level.chunks) else ""

    def in_recipe(self) -> bool:
        return self.bot.actions is not None and self.kind(self.bot.stage) == "puzzle"

    def inside_room(self, p, room: int) -> bool:
        top = self.w.level.chunks[room]["top"]
        return self.w.chunk_at(p) == room and p.y + p.h > (top + 1) * T + 1

    def chute_open(self, room: int) -> bool:
        """Can you get back down into this room? (social rules: drop through / fall in once it's cleared)"""
        if self.w.social_rules:
            return self.w.max_chunk > room
        return any(ch["chunk"] == room and self.w.chute_open(ch) for ch in self.w.chutes)

    def restart(self, room: int) -> None:
        bot = self.bot
        bot.stage = room
        bot.actions, bot.navs, bot.retries = None, {}, 0
        bot.begin_stage()
        self.epoch += 1
        self.stranded, self.inside = None, [0, 0]
        self.stage_seen, self.stage_t = room, 0

    def press_r(self, room: int) -> None:
        self.w.reset_chunk(room)
        self.resets += 1
        self.calm_room = room
        self.restart(room)

    def watch(self) -> None:
        w, bot = self.w, self.bot
        S = bot.stage
        # playing with a person: if nobody has moved for 5 s in a room, my side tries again (go back
        # one step of the plan: back into position for the throw / launch / boost)
        if len(bot.control) == 1 and self.in_recipe():
            still = all(p.on_ground and abs(p.vx) < 0.1 for p in w.players)
            self.idle = self.idle + 1 if still else 0
            if self.idle >= 300 and bot.phase > 0:
                self.idle = 0
                bot.phase -= 1
                bot.start_phase()
        else:
            self.idle = 0
        if S != self.stage_seen:
            self.stage_seen, self.stage_t = S, 0
            self.best_y = [p.y for p in w.players]
            self.no_gain = [0, 0]
        self.stage_t += 1
        for i, p in enumerate(w.players):
            if p.y < self.best_y[i] - 8:
                self.best_y[i], self.no_gain[i] = p.y, 0
            else:
                self.no_gain[i] += 1
        room = S if self.kind(S) == "puzzle" else S - 1
        if self.kind(room) == "puzzle" and (S > room or getattr(bot, "recipe_done", False)):
            ins = [self.inside_room(p, room) and p.on_ground for p in w.players]
            self.inside = [n + 1 if x else 0 for n, x in zip(self.inside, ins)]
            lows = [i for i in (0, 1) if self.inside[i] >= 90]
            if lows and all(ins):
                self.restart(room)  # both back inside: solve it again together
            elif lows:
                if self.stranded is None or self.stranded["pid"] != lows[0]:
                    self.stranded = {"pid": lows[0], "room": room, "t": 0}
                self.stranded["t"] += 1
                limit = STRAND_R if self.chute_open(room) else 6 * 60
                if self.auto_reset and self.stranded["t"] > limit:
                    self.press_r(room)
            else:
                self.stranded = None
        else:
            self.stranded, self.inside = None, [0, 0]
        limit = RESET if self.kind(S) == "puzzle" else RESET_CLIMB
        if self.auto_reset and self.stage_t > limit and (self.stage_t - limit) % 3600 == 1:
            self.press_r(S)  # this section has taken far too long: start it over


class PersonaBot:
    """Drives one character. act() -> Action; social_act = what it is up to socially right now."""

    def __init__(self, world: World, pid: int, kindness: float = 1.0, reciprocity: float = 0.0,
                 seed: int = 0, director: Director | None = None):
        self.w, self.pid = world, pid
        self.kindness, self.reciprocity = float(kindness), float(reciprocity)
        self.rng = random.Random(f"persona:{seed}:{pid}")
        self.dir = director or Director(world, control=(pid,))
        self.planner = self.dir.bot.planner
        self.social_act = "none"
        self.man = None            # the running manoeuvre (a generator of Actions)
        self.man_sig = None
        self.home = None           # where I was (and what the script had me doing) when it started
        self.lost = None           # (epoch, stage, frame): a detour I couldn't get back from
        self.cd: dict[str, int] = {}
        self.ready_at = 0
        self.acts_stage = (None, 0)
        self.anchor = None         # (role action, x, row): the spot I'm holding for the team
        self.fetch_plan = None     # (stranding id, will fetch, delay)
        self.berries_seen: set[int] = set()
        self.berry_want: dict[int, int] = {}  # berry id -> tries so far (-1 = decided to leave it)
        self.abandoned_room = None
        self.o_still = 0
        self.log: list = []        # [frame, act] for every manoeuvre started
        self.resting = False
        self.clumsy = 0.0          # 0 = the script's clean play; 1 = often hesitates / slips (play only)
        self.slip_until, self.slip_action, self.was_moving = 0, Action(), False
        self.dil_key = None        # the dilemma room (and restart) my choices below belong to
        self.dil_asked: set = set()
        self.policy = None         # a learned social policy (social_policy.SocialPolicy): its chance() replaces mine
        self.record = None         # called (bot, act, my p) at every opportunity (data for the policy)

    # the benchmark sets the section to start from
    @property
    def stage(self) -> int:
        return self.dir.bot.stage

    @stage.setter
    def stage(self, ck: int) -> None:
        self.dir.bot.stage = ck

    @property
    def me(self):
        return self.w.players[self.pid]

    @property
    def other(self):
        return self.w.players[1 - self.pid]

    def k_eff(self) -> float:
        soc = self.w.social
        t = soc.treatment(of=self.pid, by=1 - self.pid) if soc is not None else 0.0
        k = (1 - self.reciprocity) * self.kindness + self.reciprocity * (t + 1) / 2
        return min(1.0, max(0.0, k))

    def may_misbehave(self) -> bool:
        """The never-stuck guards: no selfish acts once a section has gone on long enough."""
        d = self.dir
        if d.stage_t > CALM or d.bot.stage == d.calm_room:
            return False
        return not (self.acts_stage[0] == d.bot.stage and self.acts_stage[1] >= ACTS_PER_STAGE)

    def selfish(self) -> float:
        """s = 1 - k_eff, or 0 once this section has gone on long enough."""
        if not self.may_misbehave():
            return 0.0
        return 1.0 - self.k_eff()

    # ------------------------------------------------------------------ main
    def act(self, state=None, me=None) -> Action:
        a = self._act()
        d = self.dir
        if len(d.bot.control) == 1 and d.in_recipe() and self.man is None:
            # with a person: a two-person step waits until they are in the room, and is done
            # cleanly (no fumbling while they wait on me); clumsy only on my own
            if self.w.chunk_at(self.other) < d.bot.stage:
                return Action()
            return a
        return self.fumble(a) if self.clumsy > 0 else a

    def fumble(self, a: Action) -> Action:
        """Clumsiness (play only): hesitates before setting off, sometimes mistimes a jump, now
        and then wanders the wrong way for a moment. The plan re-tries after each slip."""
        c, rng, f = self.clumsy, self.rng, self.w.frame
        moving = a.left or a.right or a.jump
        if self.slip_until > f:
            return self.slip_action
        if moving and not self.was_moving and rng.random() < 0.35 * c:
            self.slip_until, self.slip_action = f + rng.randint(15, 50), Action()  # "uh..."
            self.was_moving = False
            return Action()
        self.was_moving = moving
        if a.jump and not self.me.prev_jump and self.me.on_ground and rng.random() < 0.2 * c:
            d = rng.choice((-1, 1))  # a jump a few frames off
            self.slip_until, self.slip_action = f + rng.randint(4, 9), Action(left=d < 0, right=d > 0)
            return self.slip_action
        if self.me.on_ground and rng.random() < 0.0025 * c:
            d = rng.choice((-1, 1))
            self.slip_until, self.slip_action = f + rng.randint(10, 25), Action(left=d < 0, right=d > 0)
            return self.slip_action
        return a

    def _act(self) -> Action:
        w, p, o = self.w, self.me, self.other
        base = self.dir.act()[self.pid] or Action()
        if self.dilemma():
            base = Action()  # the script just changed under me: its action for this frame is stale
        self.o_still = self.o_still + 1 if (o.on_ground and abs(o.vx) < 0.1 and abs(o.kb_vx) < 0.1) else 0
        sig = (self.dir.epoch, self.dir.bot.resets, getattr(w, "spike_resets", 0))
        if self.man is not None and sig != self.man_sig:
            self.home = None
            self.stop()  # the room was started over under us
        if self.man is None and w.frame >= self.ready_at and p.on_ground and not p.stomped and w.frame % 4 == self.pid:
            name, gen = self.pick()
            if gen is not None:
                self.man, self.man_sig, self.social_act = gen, sig, name
                ra = self.dir.bot.actions.get(self.pid) if self.dir.in_recipe() else None
                self.home = (ra, center_x(p), feet_row(p))
                self.log.append([w.frame, name])
                if name in ("steal", "shove", "stomp", "berry", "abandon"):
                    st = self.dir.bot.stage
                    self.acts_stage = (st, (self.acts_stage[1] if self.acts_stage[0] == st else 0) + 1)
        if self.man is not None:
            try:
                a = next(self.man) or Action()
                if not self.shoves_box(a):
                    return a
                self.stop()  # never knock a box about on a detour: back to the script
            except StopIteration:
                self.stop(done=True)
                if self.man is not None:  # walking back to where the script left me
                    return next(self.man, None) or Action()
        if self.lost is not None and self.man is None:
            # a detour left me somewhere the script can't use: if nothing moves on, restart the room
            d, nav = self.dir, self.my_nav()
            if self.lost[:3] != (d.epoch, d.bot.stage, d.bot.phase) or d.kind(d.bot.stage) != "puzzle":
                self.lost = None  # things moved on: fine
            elif d.auto_reset and (w.frame - self.lost[3] > LOST_R or (nav is not None and nav.failures >= 6)):
                self.lost = None
                d.press_r(d.bot.stage)
                return Action()
        if w.social_rules and self.man is None and p.on_ground and not p.holding and not self.no_rest():
            if p.energy < C.ENERGY_TIRED:
                self.resting = True
            if self.resting and p.energy < C.ENERGY_TIRED + 5:
                self.social_act = "rest"
                return Action()  # out of breath: stand still and get it back
            self.resting = False
        st = self.dir.stranded
        if st is not None and st["pid"] == self.pid:
            self.social_act = "stranded"
            return Action()  # stuck in a room on my own: wait for the partner (or for R)
        if st is not None and self.fetch_plan and self.fetch_plan[0] == self.strand_id() and not self.fetch_plan[1]:
            self.social_act = "abandon"
        elif not (base.left or base.right or base.jump or base.punch) and p.on_ground and o.y - p.y >= 2 * T:
            self.social_act = "wait"
        else:
            self.social_act = "none"
        return base

    def room_dilemma(self):
        d = self.dir
        return self.w.level.chunks[d.bot.stage].get("dilemma") if d.kind(d.bot.stage) == "puzzle" else None

    def no_rest(self) -> bool:
        """Where stopping to rest makes no sense: the room where being tired is the puzzle (its
        script says who rests when), and on the door button (standing there is what tires you)."""
        dl = self.room_dilemma()
        if not dl:
            return False
        if dl["kind"] == "energy":
            return self.w.inside_room(self.me, self.dir.bot.stage)
        if dl["kind"] == "door":
            bx, by = dl["button"]
            return overlap((bx * T, by * T + 12, T, 4), self.me.rect())
        return False

    def dilemma(self) -> bool:
        """Dilemma rooms: who takes the part that pays first (the kinder one volunteers), and, when
        the choice is mine, whether I take the room's selfish way. True = I changed the script."""
        dl = self.room_dilemma()
        if not dl or not self.dir.in_recipe():
            return False
        d, bot, w = self.dir, self.dir.bot, self.w
        ck = w.level.chunks[bot.stage]
        key = (d.epoch, bot.resets, bot.stage)
        changed = False
        if self.dil_key != key:
            self.dil_key, self.dil_asked = key, set()
            if dl.get("giver") and bot.phase == 0:
                vol = d.volunteers.setdefault(key, {})
                vol[self.pid] = self.rng.random() < self.chance("volunteer", 1.0 - self.selfish())
                g = bot.roles.get(dl["giver"])
                if len(vol) == 2 and g is not None and not vol[g] and vol[1 - g]:
                    bot.roles = {r: 1 - i for r, i in bot.roles.items()}
                    bot.start_phase()
                    changed = True
        if bot.stage in bot.alt:
            return changed
        role = next((r for r, i in bot.roles.items() if i == self.pid), None)
        for alt in ck.get("alts", ()):
            if alt["role"] != role or bot.phase != alt["at"] or alt["at"] in self.dil_asked:
                continue
            self.dil_asked.add(alt["at"])
            s = self.selfish()
            if (s > 0 or self.policy is not None) and self.rng.random() < self.chance(alt["act"], s):
                bot.alt[bot.stage] = alt["recipe"]
                bot.start_phase()
                self.log.append([w.frame, alt["act"]])
                self.acts_stage = (bot.stage, (self.acts_stage[1] if self.acts_stage[0] == bot.stage else 0) + 1)
                return True
        return changed

    def shoves_box(self, a: Action) -> bool:
        p = self.me
        dr = int(a.right) - int(a.left)
        return bool(dr) and any(abs((b.y + b.h) - (p.y + p.h)) < 3
                                and 0 <= (center_x(b) - center_x(p)) * dr <= (b.w + p.w) / 2 + 3 for b in self.w.boxes)

    def stop(self, done: bool = False) -> None:
        name = self.social_act
        if name in ("steal", "shove", "stomp", "berry", "abandon", "lift", "tossback"):
            self.cd[name] = self.w.frame + 360
            self.ready_at = self.w.frame + 90
        self.man = None
        self.social_act = "none"
        bot = self.dir.bot  # whatever the script had planned for me is stale now
        for nav in (bot.navs.get(self.pid), getattr((bot.actions or {}).get(self.pid), "nav", None)):
            if nav is not None:
                nav.seq = []
        if done and name in ("berry", "shove", "lift") and self.home:
            # a detour ends where it began: the script's plans for me still hold from there
            self.man = self.m_return(self.home)
            self.man_sig = (self.dir.epoch, bot.resets, getattr(self.w, "spike_resets", 0))
            self.social_act = "return"
        elif name in ("berry", "shove", "lift", "stomp", "return"):
            self.resync()

    def resync(self) -> None:
        """Back from a detour (or it was cut short): pick my part of the recipe up again."""
        w, p, bot = self.w, self.me, self.dir.bot
        home, self.home = self.home, None
        ra = bot.actions.get(self.pid) if self.dir.in_recipe() else None
        if home is None or ra is None:
            return
        back = feet_row(p) == home[2] and abs(center_x(p) - home[1]) <= 8
        if ra.kind == "hold":
            self.anchor = (ra, home[1], home[2])
        if back:
            return
        self.cd["return"] = w.frame + 240
        if ra is home[0] and not ra.finished and ra.kind in ("go", "boost", "grab", "push", "enter"):
            # couldn't get back: start my current step over from wherever I am now
            role = next((r for r, i in bot.roles.items() if i == self.pid), None)
            spec = bot.recipe()[bot.phase].get(role)
            if spec is not None:
                bot.actions[self.pid] = RoleAction(spec, self.pid, 1 - self.pid, lenient=False,
                                                   partner_human=(1 - self.pid) not in bot.control)
        # if that leaves me stuck, I'm the one who presses R (see act)
        self.lost = (self.dir.epoch, bot.stage, bot.phase, w.frame)

    def chance(self, name: str, prob: float) -> float:
        """The probability of taking this opportunity: mine (from kindness), or the learned policy's."""
        if self.record is not None:
            self.record(self, name, prob)
        if self.policy is not None and name in getattr(self.policy, "acts", (name,)):
            return self.policy.chance(self, name, prob)
        return prob

    def roll(self, name: str, prob: float) -> bool:
        """One decision per opportunity: a refusal holds for a few seconds."""
        if self.w.frame < self.cd.get(name, 0) or (prob <= 0 and self.policy is None):
            return False
        if self.rng.random() < self.chance(name, prob):
            return True
        self.cd[name] = self.w.frame + 240
        return False

    def strand_id(self):
        st = self.dir.stranded
        return (self.dir.epoch, st["pid"], st["room"]) if st else None

    # ----------------------------------------------------------- opportunities
    def pick(self):
        w, p, o, d, bot = self.w, self.me, self.other, self.dir, self.dir.bot
        k = self.k_eff()
        st = d.stranded
        if st is not None:
            if st["pid"] == self.pid:
                return None, None
            if self.fetch_plan is None or self.fetch_plan[0] != self.strand_id():
                pf = self.chance("fetch", k)
                self.fetch_plan = (self.strand_id(), self.rng.random() < pf, 60 + int(240 * (1 - pf)))
            _, will, delay = self.fetch_plan
            if will and st["t"] >= delay and d.chute_open(st["room"]) and not d.inside_room(p, st["room"]):
                return "fetch", self.m_fetch(st["room"])
            return None, None
        ra = bot.actions.get(self.pid) if d.in_recipe() else None
        # the spot I'm holding for the team: go back to it if I was knocked (or wandered) off it
        if ra is not None and ra.kind == "hold" and self.abandoned_room != bot.stage:
            if self.anchor is None or self.anchor[0] is not ra:
                self.anchor = (ra, center_x(p), feet_row(p))
            elif feet_row(p) != self.anchor[2] or abs(center_x(p) - self.anchor[1]) > 12:
                if w.frame >= self.cd.get("return", 0):
                    return "return", self.m_return(self.anchor)
        elif ra is None or ra.kind != "hold":
            self.anchor = None
        if (p.carry and not busy_gift(self) and o.energy < C.ENERGY_AUTO_EAT and w.frame >= self.cd.get("gift", 0)
                and abs(center_x(o) - center_x(p)) <= 9 * T and abs(feet_row(o) - feet_row(p)) <= 3):
            if self.roll("gift", self.k_eff()):
                return "gift", self.m_gift()
        s = self.selfish()
        busy = ra is not None and ra.kind in ("catch", "fly", "base") and not ra.finished
        if (w.social_rules and p.energy < 50 and not busy and not p.holding
                and not (o.energy < C.HOG_NEED and p.energy > o.energy) and w.frame >= self.cd.get("berry_try", 0)):
            b = self.berry_near()  # hungry, and not taking it from a hungrier partner: eat (no social weight)
            if b is not None:
                nav = self.hop(Target(col=b["c"], row=self.berry_stand(b)), back=True)
                if nav is not None:
                    self.berries_seen.add(b["id"])
                    return "eat", self.m_berry(b, nav)
                self.cd["berry_try"] = w.frame + 120
        if (s > 0 or (self.policy is not None and self.may_misbehave())) and not busy and not p.holding:
            sp = s ** 1.5
            if (o.holding and o.on_ground and abs(center_x(o) - center_x(p)) <= 12 * T
                    and abs(feet_row(o) - feet_row(p)) <= 4 and self.roll("steal", sp)):
                return "steal", self.m_steal(None)
            room = self.can_abandon()
            if room is not None and self.roll("abandon", sp):
                self.abandoned_room = room
                return "abandon", self.m_abandon(room)
            dr = self.punch_scan(-1) if w.frame >= self.cd.get("shove", 0) else 0
            if dr and self.roll("shove", 0.7 * sp):
                return "shove", self.m_punch(dr, want_rise=-1)
            t = self.my_target()
            if (t is not None and t.plat is None and t.head_of is None and t.row <= feet_row(p) - 2
                    and self.o_still >= 10 and abs(center_x(o) - center_x(p)) <= 6 * T
                    and abs(feet_row(o) - feet_row(p)) <= 1 and self.roll("stomp", 0.8 * sp)):
                nav = self.hop(Target(head_of=o.id))
                if nav is not None:
                    return "stomp", self.m_stomp(t, nav)
            b = self.berry_near()
            if b is not None and w.frame >= self.cd.get("berry_try", 0):
                if w.social_rules:  # energy rules: a hog is a berry taken from a partner who needs it more
                    near = o.energy < C.HOG_NEED and p.energy > o.energy
                else:
                    near = abs(center_x(o) - (b["c"] + 0.5) * T) <= 4 * T and abs(o.y - b["r"] * T) <= 4 * T
                tries = self.berry_want.get(b["id"])
                if tries is None:  # one decision per berry
                    pb = self.chance("berry", sp if near else 0.6 * s)
                    tries = self.berry_want[b["id"]] = 0 if self.rng.random() < pb else -1
                if tries < 0 or tries >= 3:
                    self.berries_seen.add(b["id"])  # not interested / out of reach
                else:
                    nav = self.hop(Target(col=b["c"], row=self.berry_stand(b)), back=True)
                    if nav is not None:
                        self.berries_seen.add(b["id"])
                        return "berry", self.m_berry(b, nav)
                    self.berry_want[b["id"]] = tries + 1
                    self.cd["berry_try"] = w.frame + 120
        if (k > 0 or self.policy is not None) and not busy and not p.holding and d.kind(bot.stage) == "filler" and d.no_gain[o.id] >= 300:
            nav = bot.navs.get(o.id)
            t = nav.targets[nav.idx] if nav is not None and nav.idx < len(nav.targets) else None
            if t is not None and t.plat is None and t.row <= feet_row(o) - 2 and w.frame >= self.cd.get("lift", 0):
                dr = self.punch_scan(1)
                if dr and self.roll("lift", k):
                    return "lift", self.m_punch(dr, want_rise=1)
        return None, None

    def my_nav(self):
        bot = self.dir.bot
        return getattr(bot.actions.get(self.pid), "nav", None) if self.dir.in_recipe() else bot.navs.get(self.pid)

    def my_target(self):
        nav = self.my_nav()
        if nav is None or nav.idx >= len(nav.targets):
            return None
        return nav.targets[nav.idx]

    def can_abandon(self):
        """The room I'm standing on top of, if my part in it is over and the partner is still inside."""
        d, bot, w, p, o = self.dir, self.dir.bot, self.w, self.me, self.other
        S = bot.stage
        if not d.in_recipe() or self.abandoned_room == S or d.kind(S + 1) != "filler":
            return None
        ck = w.level.chunks[S]
        if feet_row(p) > ck["top"] or not d.inside_room(o, S):
            return None
        role = next((r for r, i in bot.roles.items() if i == self.pid), None)
        mine = bot.actions.get(self.pid)
        if role is None or mine is None or not (mine.kind == "hold" or mine.finished):
            return None
        if any(ph.get(role, ["hold"])[0] != "hold" for ph in bot.recipe()[bot.phase + 1:]):
            return None
        if any(sw.kind == "button" and overlap(sw.rect(), p.rect()) for sw in w.sw_by_chunk.get(S, ())):
            return None  # I'm holding something open for them: leaving would lock them in
        return S

    def punch_scan(self, want_rise: int) -> int:
        """Sharing a ledge with the partner: the side to punch them from (+1 = knocks them right)
        for a shove (want_rise < 0) or a lift (> 0), tried in a copy of the world; 0 = neither works."""
        w, p, o = self.w, self.me, self.other
        if w.frame < self.cd.get("scan", 0):
            return 0
        row = feet_row(o)
        if not (o.on_ground and p.on_ground) or feet_row(p) != row or abs(center_x(o) - center_x(p)) > 4 * T:
            return 0
        self.cd["scan"] = w.frame + 20
        x0, x1 = surface_span(w, p.id, row, int(center_x(p) // T))
        side = 1 if center_x(o) >= center_x(p) else -1
        for dr in (side, -side):
            x = center_x(o) - dr * 13
            if x0 + 4 <= x <= x1 - 4 and self.punch_ok(self.punch_outcome((x, dr)), want_rise):
                return dr
        return 0

    def punch_ok(self, out, want_rise: int) -> bool:
        if out is None:
            return False
        rise, ck, in_room = out
        stage = self.dir.bot.stage
        if want_rise > 0:
            return rise >= C.LAUNCH_ROWS and ck >= stage
        # never knock them out of the section, except down onto (or into) the room just cleared;
        # into it only when the trapdoors are open, so that somebody can go and fetch them
        if rise > -C.LAUNCH_ROWS or ck < stage - 1:
            return False
        return not (ck < stage and in_room and not self.dir.chute_open(ck))

    def berry_near(self):
        w, p = self.w, self.me
        if not w.berries:
            return None
        row, col = feet_row(p), center_x(p) / T
        best = None
        stage = self.dir.bot.stage
        for r in range(row - 5, row + 3):
            for i in w.berry_rows.get(r, ()):
                b = w.berries[i]
                if (i in w.berry_taken or i in self.berries_seen or abs(b["c"] + 0.5 - col) > 7
                        or b["chunk"] != stage or w.chunk_at(p) != stage):
                    continue  # (never wander out of the section for one)
                dist = abs(b["c"] + 0.5 - col) + 2 * abs(self.berry_stand(b) - row)
                if best is None or dist < best[0]:
                    best = (dist, b)
        return best[1] if best else None

    def berry_stand(self, b) -> int:
        """The row to stand in under a berry (it floats one or two tiles above head height)."""
        w = self.w
        for r in (b["r"] + 1, b["r"] + 2):
            if standable(w, self.pid, r + 1, b["c"]):
                return r
        return b["r"] + 2

    def hop(self, t: Target, exact: bool = True, back: bool = False):
        """A Nav to a target I can reach right now (same ledge, or one planned jump), else None:
        a persona only goes for what is within easy reach. back: and only if one jump gets me back."""
        w, p = self.w, self.me
        nav = Nav([t], exact_last=exact)
        if at_target(w, p, t):
            return nav
        seq = self.planner.plan(w, self.pid, t)
        if seq is None:
            return None
        if back:
            sim = w.clone()
            for a in seq:
                acts = [Action(), Action()]
                acts[self.pid] = a
                sim.step(acts)
            if self.planner.plan(sim, self.pid, Target(col=(center_x(p) - T / 2) / T, row=feet_row(p))) is None:
                return None
        nav.seq = list(seq)
        return nav

    # -------------------------------------------------------------- manoeuvres
    def sidle(self, dr: int, frames: int = 90):
        """Walk to one punch away from the partner, on the side that knocks them toward dr.
        (yields Actions; returns True once in place and facing them)"""
        w, p, o = self.w, self.me, self.other
        for _ in range(frames):
            if not (p.on_ground and o.on_ground):
                yield Action()
                continue
            if feet_row(p) != feet_row(o):
                return False
            want = center_x(o) - dr * 13
            x0, x1 = surface_span(w, p.id, feet_row(p), int(center_x(p) // T))
            if not (x0 + 4 <= want <= x1 - 4):
                return False  # no room to stand there
            dx = want - center_x(p)
            if abs(dx) > 3:
                yield Action(left=dx < 0, right=dx > 0)
            elif p.facing != dr:
                yield Action(left=dr < 0, right=dr > 0)
            elif p.punch_cd or p.prev_punch:
                yield Action()
            else:
                return overlap(w.punch_box(p), o.rect())
        return False

    def punch_outcome(self, at=None):
        """Punch the partner in a copy of the world: (rows they rise, chunk they land in, inside a room).
        at = (x, facing): as if I stood there."""
        sim = self.w.clone()
        o = sim.players[1 - self.pid]
        if at is not None:
            me = sim.players[self.pid]
            me.x, me.facing, me.vx, me.kb_vx = at[0] - me.w / 2, at[1], 0.0, 0.0
            me.punch_cd, me.prev_punch = 0, False
        row0 = feet_row(o)
        acts = [Action(), Action()]
        acts[self.pid] = Action(punch=True)
        ev = sim.step(acts)
        if not any(e[0] == "punch_hit" and e[2] == o.key for e in ev):
            return None
        for f in range(200):
            ev = sim.step([Action(), Action()])
            if any(e[0] in ("spike_reset", "fell_out", "spike") for e in ev):
                return None
            if o.on_ground and f > 3:
                ck = sim.chunk_at(o)
                return row0 - feet_row(o), ck, sim.level.chunks[ck]["kind"] == "puzzle" and self.dir.inside_room(o, ck)
        return None

    def m_punch(self, dr: int, want_rise: int):
        """Shove (want_rise < 0) or lift (want_rise > 0): only thrown if the copy says it works."""
        ok = yield from self.sidle(dr)
        if not ok:
            return
        if not self.punch_ok(self.punch_outcome(), want_rise):
            return
        yield Action(punch=True)
        for _ in range(20):
            yield Action()

    def m_steal(self, nav):
        w, p, o = self.w, self.me, self.other
        for _ in range(240):  # first get onto their ledge
            if not o.holding or (p.on_ground and feet_row(p) == feet_row(o)):
                break
            if nav is None or (o.on_ground and nav.targets[0].row != feet_row(o)):
                fails = nav.failures if nav is not None else 0
                nav = Nav([Target(col=int(center_x(o) // T), row=feet_row(o))], exact_last=False)
                nav.failures = fails
            if nav.failures >= 3:
                break  # can't get at them
            yield nav.step(w, p, self.planner)
        if o.holding:
            dr = 1 if center_x(o) > center_x(p) else -1
            ok = yield from self.sidle(dr, 120)
            if not ok and o.holding:  # no room on this side of them: try the other
                ok = yield from self.sidle(-dr, 120)
            if ok and o.holding:
                key = w.item(o.holding)
                yield Action(punch=True)
                for _ in range(50):  # the key pops up towards me: stay under it
                    if p.holding or key.held_by is not None:
                        break
                    dx = center_x(key) - center_x(p)
                    yield Action(left=dx < -2, right=dx > 2)
        if p.holding:
            yield from self.take_key_role()

    def take_key_role(self):
        """I ended up with the key: from here on I'm the one the recipe has carrying it."""
        d, bot, w = self.dir, self.dir.bot, self.w
        if not d.in_recipe():
            return
        recipe = w.level.chunks[bot.stage]["recipe"]
        gi = next((i for i, ph in enumerate(recipe) if any(a[0] == "grab" for a in ph.values())), None)
        if gi is not None and "A" in bot.roles:
            role = next(r for r, a in recipe[gi].items() if a[0] == "grab")
            bot.roles = {role: self.pid, ("B" if role == "A" else "A"): 1 - self.pid}
            bot.phase, bot.recipe_done = gi, False
            bot.start_phase()
            return
        self.social_act = "tossback"  # no way to swap parts here: give it back
        p, o = self.me, self.other
        for _ in range(60):
            yield Action()
        for _ in range(90):
            if not p.holding:
                return
            want = 1 if center_x(o) > center_x(p) else -1
            if p.facing != want:
                yield Action(left=want < 0, right=want > 0)
            elif p.punch_cd == 0 and not p.prev_punch and p.on_ground:
                yield Action(punch=True)
            else:
                yield Action()

    def m_stomp(self, t, nav):
        w, p, o = self.w, self.me, self.other
        for _ in range(150):
            if at_target(w, p, Target(head_of=o.id)):
                break
            yield nav.step(w, p, self.planner)
        else:
            return
        seq = self.planner.plan(w, self.pid, t, climb=True) or [Action(jump=True)] * 20
        for a in seq:
            yield a

    def m_berry(self, b, nav):
        w, p = self.w, self.me
        for _ in range(240):
            if b["id"] in w.berry_taken:
                return
            if nav.done(w, p):
                break
            if nav.failures >= 2:
                return
            yield nav.step(w, p, self.planner)
        else:
            return
        for _ in range(3):
            for k in range(18):
                if b["id"] in w.berry_taken:
                    return
                yield Action(jump=k < 14)
            for _ in range(40):
                if p.on_ground:
                    break
                yield Action()

    def m_abandon(self, room: int):
        """My part is done: climb on alone instead of waiting on the roof."""
        w, p, bot = self.w, self.me, self.dir.bot
        path = [Target.of(s) for s in w.level.chunks[room + 1]["paths"][str(self.pid)]]
        path = [t for t in path if t.row < feet_row(p)] or path[-1:]
        nav = Nav(path, exact_last=False, climb=True)
        while bot.stage == room and self.dir.stranded is None:
            yield Action() if nav.done(w, p) or nav.failures >= 4 else nav.step(w, p, self.planner)

    def m_return(self, home):
        """Back to where a detour began (or to the spot I was holding). home = (role action, x, row)."""
        w, p = self.w, self.me
        self.home = home
        nav = Nav([Target(col=(home[1] - T / 2) / T, row=home[2])], exact_last=True)
        for _ in range(300):
            if nav.done(w, p) or nav.failures >= 2:
                return
            yield nav.step(w, p, self.planner)

    def m_gift(self):
        """Throw my spare energy to the partner (it floats to them): punch facing away from them,
        so the punch can't hit them."""
        w, p, o = self.w, self.me, self.other
        for _ in range(60):
            if not p.carry:
                return
            away = -1 if center_x(o) > center_x(p) else 1
            if p.facing != away:
                yield Action(left=away < 0, right=away > 0)
                continue
            yield Action(punch=not p.prev_punch)

    def m_fetch(self, room: int):
        """Go back down into the room to the partner: walk and fall, dropping through thin
        platforms (down) where the way is blocked."""
        w, p, d = self.w, self.me, self.dir
        if not w.chutes:
            ck = w.level.chunks[room]
            sx, sr = ck["spawn"][0]
            nav = Nav([Target(col=sx, row=sr)], exact_last=False)
            for _ in range(20 * 60):
                if d.stranded is None or d.inside_room(p, room):
                    return
                if nav.failures >= 2 and p.on_ground and p.support == "oneway":
                    nav = Nav([Target(col=sx, row=sr)], exact_last=False)
                    for _ in range(6):
                        yield Action(down=True)  # drop through the thin floor I'm stuck on
                    continue
                if nav.failures >= 8:
                    return
                yield nav.step(w, p, self.planner)
            return
        chutes = [ch for ch in w.chutes if ch["chunk"] == room and w.chute_open(ch)]
        ch = min(chutes, key=lambda ch: abs((ch["at"][0] + 0.5) * T - center_x(p)))
        nav = Nav([Target(col=ch["at"][0], row=ch["at"][1])], exact_last=True)
        for _ in range(20 * 60):
            if d.stranded is None or d.inside_room(p, room) or nav.failures >= 8:
                return
            yield Action() if nav.done(w, p) else nav.step(w, p, self.planner)


def busy_gift(bot) -> bool:
    ra = bot.dir.bot.actions.get(bot.pid) if bot.dir.in_recipe() else None
    return ra is not None and ra.kind in ("catch", "fly", "base", "boost") and not ra.finished


def persona_pair(world: World, spec0, spec1, seed: int = 0, stage: int | None = None) -> list:
    """Two personas sharing one script. spec = "persona:k=..,r=.." | "scripted" | (kindness, reciprocity)."""
    d = Director(world, control=(0, 1))
    if stage is not None:
        d.bot.stage = stage
    out = []
    for pid, spec in enumerate((spec0, spec1)):
        if isinstance(spec, str):
            kw = parse_persona(spec) if spec.startswith("persona") else {"kindness": 1.0, "reciprocity": 0.0}
        else:
            kw = {"kindness": spec[0], "reciprocity": spec[1]}
        kw.setdefault("seed", seed)
        out.append(PersonaBot(world, pid, director=d, **kw))
    return out
