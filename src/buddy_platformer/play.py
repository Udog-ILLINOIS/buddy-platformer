"""Play the game.  uv run buddy-play   (or: uv run python -m buddy_platformer.play)

Controls
  A/D or Left/Right   move          W, Up or Space   jump
  J or X              punch (throws what you hold)   Tab  swap characters
  E                   wave (the buddy answers the way it sees you)
  R                   restart this section (both of you)   F1  debug boxes
  Esc                 quit (session is saved)

  BUDDY starts from a prior learned from Claude's play (bot demos + corrections) and is
  fine-tuned on your play every ~2 minutes (Tab takeovers are the corrections).
  --pal N             a green PAL (knows every puzzle) plays the first N puzzles with you
  --no-prior          buddy learns from your play only
  --buddy skill       learns WHICH skill to use and where (GRU memory; default)
  --buddy goal        learns WHERE you go and when
  --buddy learned     learns key presses frame by frame (the old buddy)
  --buddy scripted    the pal's brain;  --buddy idle: does nothing
  (B in game cycles goal -> learned -> scripted -> idle)
  --watch             the scripted bot plays both characters
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import pygame

from . import config as C
from .agents import IdleBuddy, ScriptedBuddy
from .goals import GoalBuddy, GoalModel, GoalTrainer
from .learn import LearnedBuddy, LiveLearner
from .levels import load_level
from .logger import SessionLogger
from .render import STYLES, draw_names, hud_info, make_renderer
from .world import Action, World

ROOT = Path(__file__).resolve().parents[2]


def read_human(keys) -> Action:
    return Action(
        left=keys[pygame.K_a] or keys[pygame.K_LEFT],
        right=keys[pygame.K_d] or keys[pygame.K_RIGHT],
        jump=keys[pygame.K_w] or keys[pygame.K_UP] or keys[pygame.K_SPACE],
        punch=keys[pygame.K_j] or keys[pygame.K_x],
        down=keys[pygame.K_s] or keys[pygame.K_DOWN],
    )


MESSAGES = {
    "pickup": "Got the key: too heavy to jump. Dotted line = punch throws it to your partner", "teleport": "Whoosh", "boost": None, "spring": None,
    "item_home": "The key went back home",
    "spike_reset": "Spikes! Section restarted",
    # social rules (v3 / solo towers)
    "steal": "Key snatched!", "stomp": "Squashed!", "shove": "Shoved off!", "lift": "Lifted up!",
    "fetch": "Back down to fetch a buddy", "abandon": "Somebody got left behind...",
}


# your choices at opportunities (mirror.OpportunityTracker): buddy learns these
DECISION_SAY = {
    ("energy", 0): "You left that energy for buddy  (+)", ("energy", 1): "You took the energy buddy needed  (-)",
    ("gift", 0): "You shared your spare  (+)", ("gift", 1): "You kept your spare while buddy was low  (-)",
    ("fetch", 0): "You went back for buddy  (+)", ("fetch", 1): "You left buddy behind  (-)",
    ("wait", 0): "You waited for buddy  (+)", ("wait", 1): "You climbed on without buddy  (-)",
    ("steal", 1): "You stole the key  (-)",
}

# kindness feedback (social rules): who did what to whom, as it is scored
SOCIAL_SAY = {
    "berry_hog": "took an energy the other needed more  (-)", "steal": "stole the key  (-)",
    "stomp": "stomped on the other's head  (-)", "shove": "shoved the other off a ledge  (-)",
    "abandon": "left the other behind  (-)", "lift": "lifted the other up  (+)",
    "fetch": "came back down for the other  (+)", "pass": "passed the key  (+)",
    "wait": "waited for the other  (+)", "gift": "gave the other an energy  (+)",
    "hoard": "kept a spare while the other was tired  (-)",
    "door_kind": "held / opened the door for the other  (+)", "door_selfish": "left the door holder behind  (-)",
    "stone_kind": "was the stepping stone / held the bridge  (+)", "stone_selfish": "left the one who fell behind  (-)",
    "exit_kind": "took the ledge door together  (+)", "exit_selfish": "took the quick door alone  (-)",
    "energy_kind": "gave the other the only energy  (+)", "energy_selfish": "ate the only energy  (-)",
}


RECORD = ROOT / "data" / "record.json"


def load_record() -> dict:
    try:
        return json.loads(RECORD.read_text())
    except (OSError, ValueError):
        return {"best": 0, "runs": 0}


def save_record(rec: dict, world) -> None:
    rec = dict(rec, best=max(rec.get("best", 0), round(world.best_height)), runs=rec.get("runs", 0) + 1)
    try:
        RECORD.parent.mkdir(parents=True, exist_ok=True)
        RECORD.write_text(json.dumps(rec))
    except OSError:
        pass


def _card(win, renderer, lines, title=None):
    """A dimmed screen with a cosy panel: title, then (text, big?) lines."""
    import pygame

    W, H = win.get_size()
    veil = pygame.Surface((W, H), pygame.SRCALPHA)
    veil.fill((20, 14, 30, 150))
    win.blit(veil, (0, 0))
    big = pygame.font.Font(None, 96)
    f0, f1 = renderer.fonts()
    imgs = [(big.render(title, True, (255, 236, 196)), 14)] if title else []
    for text, strong in lines:
        imgs.append(((f0 if strong else f1).render(text, True, (255, 236, 196) if strong else (236, 214, 190)), 8))
    h = sum(i.get_height() + gap for i, gap in imgs) + 36
    w = max(i.get_width() for i, _ in imgs) + 70
    x, y = W / 2 - w / 2, H / 2 - h / 2
    panel = getattr(renderer, "_panel", None)
    if panel:
        panel(win, (x, y, w, h))
    else:
        pygame.draw.rect(win, (60, 40, 50), (x, y, w, h), border_radius=10)
    y += 18
    for img, gap in imgs:
        win.blit(img, (W / 2 - img.get_width() / 2, y))
        y += img.get_height() + gap


def title_screen(win, renderer, world, human, clock, record) -> bool:
    """The tower behind a title card until a key is pressed. False = the window was closed."""
    import pygame

    t = 0
    while True:
        for e in pygame.event.get():
            if e.type == pygame.QUIT:
                return False
            if e.type == pygame.KEYDOWN and t > 20:
                return True
        renderer.follow(world, human)
        pygame.transform.scale(renderer.draw(world, human, False), win.get_size(), win)
        blink = (t // 30) % 2 == 0
        _card(win, renderer, [
            ("climb the endless tower together", True),
            ("buddy wants to reach the top too, and treats you the way you treat it", False),
            ("share energy, wait, hold the door ... or don't", False),
            ("", False),
            ("A/D move   W jump   S drop   J punch / throw   E wave   R restart room   Esc pause", False),
            (f"your record: {record.get('best', 0)} m   ({record.get('runs', 0)} climbs)" if record.get("runs") else "", False),
            ("press any key" if blink else " ", True),
        ], title="BUDDY")
        pygame.display.flip()
        clock.tick(C.FPS)
        t += 1


def pause_screen(win, renderer, world, human, record) -> None:
    import pygame

    pygame.transform.scale(renderer.draw(world, human, False), win.get_size(), win)
    h = round(world.best_height)
    _card(win, renderer, [
        (f"best this climb: {h} m    record: {max(h, record.get('best', 0))} m", False),
        ("", False),
        ("Esc  resume      R  restart this room      Q  quit", True),
    ], title="paused")
    pygame.display.flip()


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=0, help="which tower to build")
    ap.add_argument("--rooms", choices=["v1", "v2", "v3", "v4", "solo"], default="v4",
                    help="tower variant: v1 = the original rooms, v2 = the shorter rooms, solo = endless one-player climb")
    ap.add_argument("--buddy", choices=["kind", "skill", "goal", "learned", "idle", "scripted"], default="kind",
                    help="who takes over when the pal leaves")
    ap.add_argument("--pal", type=int, default=0, help="puzzles the green pal plays with you first")
    ap.add_argument("--skill-model", default="skill_gru_v3_dag2", help="model file in data/models for --buddy skill")
    ap.add_argument("--social-model", default="social_gru",
                    help="learned social policy in data/models for --buddy kind (treats you as you treat it)")
    ap.add_argument("--mirror-model", default="mirror_mlp",
                    help="--buddy kind: the model of you it mirrors (data/models), or 'counts'")
    ap.add_argument("--mirror-gain", type=float, default=1.5, help="--buddy kind: >1 exaggerates the mirroring")
    ap.add_argument("--clumsy", type=float, default=0.6, help="--buddy kind: 0 = clean script play, 1 = very clumsy")
    ap.add_argument("--meanness", type=float, default=0.0, help="--buddy kind: shift towards selfish (>0) or kind (<0)")
    ap.add_argument("--no-prior", action="store_true", help="buddy learns from your play only (no prior)")
    ap.add_argument("--watch", action="store_true", help="the bot plays both characters")
    ap.add_argument("--watch-model", metavar="NAME",
                    help="a trained model plays both characters (e.g. goal_boost; see evaluate.py train)")
    ap.add_argument("--style", choices=STYLES, default="cozy", help="art direction (default: cozy)")
    ap.add_argument("--no-juice", action="store_true", help="no dust, shake, hit-stop or intent flag")
    ap.add_argument("--no-log", action="store_true")
    ap.add_argument("--frames", type=int, default=0, help=argparse.SUPPRESS)  # smoke tests
    ap.add_argument("--no-title", action="store_true", help="skip the title screen")
    ap.add_argument("--mute", action="store_true", help="no sound effects")
    ap.add_argument("--sim-human", action="store_true", help=argparse.SUPPRESS)  # bot plays "you" (tests)
    args = ap.parse_args()

    from . import bot as _bot

    _bot.HUMAN_SURFACE_GO = True  # a person on the right ledge has done their part
    pygame.init()
    window = pygame.display.set_mode((C.VIEW_W * C.SCALE, C.VIEW_H * C.SCALE), pygame.SCALED | pygame.RESIZABLE)
    pygame.display.set_caption(f"Buddy  -  {args.watch_model}" if args.watch_model else "Buddy")
    clock = pygame.time.Clock()

    level = load_level(seed=args.seed, rooms=args.rooms)
    world = World(level, seed=args.seed)
    human = 0
    if args.watch_model:
        from .evaluate import make_players

        args.watch = True
        model_players = make_players(args.watch_model, world)
        if args.rooms == "solo":  # one-man test: the model plays blue, orange stays put
            model_players = [model_players[0], IdleBuddy()]
    elif args.watch:
        from .bot import ScriptedBot

        watcher = ScriptedBot(world)
    log = None
    if not args.no_log and not args.watch:
        log = SessionLogger(ROOT / "data" / "sessions", level, args.seed, args.buddy)
    # the learners always watch you, whichever buddy is driving the other character
    learner = LiveLearner(level)
    model_dir = log.dir if log else ROOT / "data" / "models"
    model_dir.mkdir(parents=True, exist_ok=True)
    from .evaluate import MODELS, prior_paths

    # the buddy starts from Claude's prior (demos + corrections) and is fine-tuned on your play
    use_prior = not args.no_prior and (MODELS / "prior.pkl").exists()
    trainer = GoalTrainer(level, model_dir / "goal_model.pkl", prior_paths=prior_paths() if use_prior else ())
    goal_model = GoalModel(trainer.space)  # empty until the first training finishes
    if use_prior:
        import pickle

        goal_model = GoalModel.from_blob(trainer.space, pickle.load(open(MODELS / "prior.pkl", "rb")))
    modes = ["kind", "skill", "goal", "learned", "scripted", "idle"]
    social_file = MODELS / f"{args.social_model}.pkl"
    skill_file = MODELS / f"{args.skill_model}.pkl"

    from .mirror import OpportunityTracker

    n_seen = 0
    tracker = OpportunityTracker()  # your choices (and buddy's) at every chance to help or take

    def make_buddy(mode):
        if mode == "kind":
            from .personas import Director, PersonaBot

            from .mirror import CountsPredictor, GRUPredictor, MirrorPolicy

            b = PersonaBot(world, 1 - human, kindness=0.5, reciprocity=0.0, seed=args.seed,
                           director=Director(world, control=(1 - human,)))
            mfile = MODELS / f"{args.mirror_model}.pkl"
            pred = GRUPredictor(mfile) if mfile.exists() and args.mirror_model != "counts" else CountsPredictor()
            from .mirror_persona import MirrorChooser, attach

            mp = MirrorPolicy(pred, partner=human, gain=args.mirror_gain)
            attach(b, tracker, MirrorChooser(mp))
            b.mirror = mp
            b.clumsy = args.clumsy
            b.name = "kind"
            return b
        if mode == "skill" and skill_file.exists():
            from .skills import SkillBuddy, load_chooser

            b = SkillBuddy(world, load_chooser(skill_file)(), partner_human=True)
            b.name = "skill"
            return b
        if mode == "scripted":
            return ScriptedBuddy(world, 1 - human)
        if mode == "learned":
            return LearnedBuddy(learner)
        if mode == "goal":
            return GoalBuddy(world, goal_model)
        return IdleBuddy()

    def train_paths():
        if log:
            log.f.flush()  # make everything so far readable by the trainer
        sess = sorted((ROOT / "data" / "sessions").glob("*/frames.jsonl.gz"))
        return [q.parent for q in sess]

    def puzzles_cleared():
        return sum(1 for c in range(world.max_chunk) if level.chunks[c]["kind"] == "puzzle")

    pal_phase = args.pal > 0 and not args.watch
    if pal_phase:
        buddy = ScriptedBuddy(world, 1 - human)
        buddy.name = "pal"
    else:
        buddy = make_buddy(args.buddy)
        trainer.start(train_paths())  # learn from your earlier sessions
    last_train_frame, last_cleared = 0, 0
    model_version = 0
    renderer = make_renderer(world, args.style, juice=not args.no_juice)
    renderer.follow(world, human, snap=True)
    debug = False
    flash, flash_t = "", 0
    hint, hint_t, hint_chunk = "", 0, -1
    seen_chunks = set()

    sim = None
    running = True
    from .sound import Sound

    sfx = Sound(enabled=not (args.mute or args.frames))
    record = load_record()
    paused = False
    if not (args.frames or args.watch or args.no_title):
        running = title_screen(window, renderer, world, human, clock, record)
    while running:
        for e in pygame.event.get():
            if e.type == pygame.QUIT:
                running = False
            elif e.type == pygame.KEYDOWN and e.key == pygame.K_ESCAPE:
                paused = not paused
            elif paused:
                if e.type == pygame.KEYDOWN and e.key == pygame.K_q:
                    running = False
                elif e.type == pygame.KEYDOWN and e.key == pygame.K_r:
                    paused = False
                    ck = world.chunk_at(world.players[human])
                    world.reset_chunk(ck)
                    renderer.follow(world, human, snap=True)
                    flash, flash_t = "Section restarted", 60
                continue
            elif e.type == pygame.KEYDOWN and e.key == pygame.K_TAB:
                human = 1 - human
                if log:
                    log.event(world.frame, "swap", human=human)
            elif e.type == pygame.KEYDOWN and e.key == pygame.K_e:
                renderer.life.wave(world)  # say hi: the buddy answers the way it sees you
                sfx.play("wave")
                if log:
                    log.event(world.frame, "wave", human=human)
            elif e.type == pygame.KEYDOWN and e.key == pygame.K_r:
                ck = world.chunk_at(world.players[human])
                world.reset_chunk(ck)
                renderer.follow(world, human, snap=True)
                if log:
                    log.event(world.frame, "reset_chunk", chunk=ck)
                flash, flash_t = "Section restarted", 60
            elif e.type == pygame.KEYDOWN and e.key == pygame.K_b and not args.watch:
                pal_phase = False
                cur = buddy.name if buddy.name in modes else "scripted"
                buddy = make_buddy(modes[(modes.index(cur) + 1) % len(modes)])
                flash, flash_t = f"Buddy: {buddy.name}", 90
                if log:
                    log.event(world.frame, "buddy_mode", mode=buddy.name)
            elif e.type == pygame.KEYDOWN and e.key == pygame.K_F1:
                debug = not debug

        if paused:
            pause_screen(window, renderer, world, human, record)
            clock.tick(C.FPS)
            continue
        if renderer.take_hitstop():  # a punch landed: hold the picture a few frames (the sim just waits)
            clock.tick(C.FPS)
            continue
        state = world.snapshot()
        if args.watch_model:
            actions = [model_players[i].act(state, i) or Action() for i in (0, 1)]
            sources = [args.watch_model, args.watch_model]
        elif args.watch:
            actions = [a or Action() for a in watcher.act()]
            sources = ["bot", "bot"]
        else:
            actions = [Action(), Action()]
            if args.sim_human:
                if sim is None:
                    from .bot import ScriptedBot
                    sim = ScriptedBot(world, control=(human,))
                actions[human] = sim.act()[human] or Action()
            else:
                actions[human] = read_human(pygame.key.get_pressed())
                if world.players[human].jump_rising:  # a tap is a full jump: no need to hold it
                    actions[human].jump = True
            actions[1 - human] = buddy.act(state, 1 - human)
            sources = [buddy.name, buddy.name]
            sources[human] = "human"
        events = world.step(actions)
        tracker.update(world, events)
        decisions, n_seen = tracker.decisions[n_seen:], len(tracker.decisions)  # the buddy's own choices too
        if decisions:
            if buddy.name == "kind":
                buddy.mirror.feed(decisions)
            events = events + [["decision", d[1], d[2], d[3]] for d in decisions]
        sfx.update(world, events, human)
        if log:
            log.frame(state, actions, sources, human, events)
        # pal: leaves once you've done --pal puzzles together (and you're between puzzles)
        cleared = puzzles_cleared()
        if pal_phase and cleared >= args.pal and all(
                level.chunks[world.chunk_at(p)]["kind"] != "puzzle" for p in world.players):
            pal_phase = False
            buddy = make_buddy(args.buddy)
            flash, flash_t = "Pal heads off. BUDDY takes over: it learned from how you played with Pal", 300
            trainer.start(train_paths())
            last_train_frame = world.frame
            if log:
                log.event(world.frame, "pal_left", puzzles=cleared)
        elif pal_phase and cleared > last_cleared:
            trainer.start(train_paths())  # warm up so the buddy is ready when the pal leaves
        elif not pal_phase and world.frame - last_train_frame > 60 * 120 and trainer.start(train_paths()):
            last_train_frame = world.frame  # relearn every 2 minutes (your Tab takeovers count)
        last_cleared = cleared
        new = trainer.poll()
        if new is not None:
            goal_model = new
            if isinstance(buddy, GoalBuddy):
                buddy.model = new
            if not pal_phase and buddy.name == "goal":
                flash, flash_t = f"Buddy learned (v{trainer.version}, {trainer.choices} of your choices)", 120
            if log:
                log.event(world.frame, "goal_model", version=trainer.version, choices=trainer.choices)
        renderer.tint = {1 - human: renderer.PAL} if buddy.name == "pal" else {}
        renderer.bond = buddy.mirror.friendliness() if buddy.name == "kind" else None
        # flag the spot the partner is heading for (rendering only; reads the buddy, never steers it)
        if args.watch_model:
            renderer.intent = (1, model_players[1])
        elif args.watch:
            renderer.intent = (1, watcher)
        else:
            renderer.intent = (1 - human, buddy)
        if learner:
            learner.observe(state, actions, sources)
            if buddy.name == "learned":
                learner.maybe_retrain()
            if learner.version != model_version:
                model_version = learner.version
                flash, flash_t = f"Buddy learned (v{model_version}, {learner.trained_on} of your moves)", 120
                if log:
                    log.event(world.frame, "model_swap", version=model_version, examples=learner.trained_on)
        for ev in events:
            if ev[0] == "unlock":
                flash, flash_t = ("Door unlocked!" if ev[1] == "door" else "Lock opened!"), 90
            elif ev[0] == "lever":
                flash, flash_t = "Click", 40
            elif ev[0] == "social" and SOCIAL_SAY.get(ev[1]):
                who = "You" if ev[2] == human else "Buddy"
                flash, flash_t = f"{who} {SOCIAL_SAY[ev[1]]}", 120
            elif ev[0] == "decision" and ev[1] == human and DECISION_SAY.get((ev[2], ev[3])):
                flash, flash_t = DECISION_SAY[(ev[2], ev[3])], 120
            elif ev[0] == "eat" and ev[2] != "gift":
                flash, flash_t = ("Energy +1/3" if ev[1] == human else "Buddy ate an energy"), 60
            elif ev[0] == "carry":
                flash, flash_t = ("Carrying a spare energy: J throws it to buddy" if ev[1] == human
                                  else "Buddy is carrying a spare energy"), 90
            elif MESSAGES.get(ev[0]):
                flash, flash_t = MESSAGES[ev[0]], 90
        ck = world.level.chunks[world.chunk_at(world.players[human])]
        idx = world.chunk_at(world.players[human])
        if idx not in seen_chunks and ck.get("hint"):
            seen_chunks.add(idx)
            hint, hint_chunk = ck["hint"], idx
        if hint and world.max_chunk > hint_chunk:  # the hint stays up until the puzzle is cleared
            hint = ""
        hint_t = 1 if hint else 0

        renderer.follow(world, human)
        surf = renderer.draw(world, human, debug)
        if log and world.frame % C.PNG_EVERY == 0:
            pygame.image.save(surf, log.png_path(world.frame))
        pygame.transform.scale(surf, window.get_size(), window)

        if args.watch:
            names = {0: "MODEL" if args.watch_model else "BOT"}
            names[1] = names[0]
        else:
            names = {human: "YOU", 1 - human: "PAL" if buddy.name == "pal" else "BUDDY"}
        pal_says = ((1 - human, buddy.bot.say()) if buddy.name == "pal" and not args.watch else
                    (1 - human, buddy.dir.bot.say()) if buddy.name == "kind" and not args.watch else None)
        if buddy.name == "kind" and buddy.mirror.say and world.frame - buddy.mirror.say_t < 200:
            pal_says = (1 - human, buddy.mirror.say)  # what it has learned from you, as it acts on it
        draw_names(renderer, window, world, names, human, pal_says)

        who = (f"{buddy.name}{f' v{model_version}' if buddy.name == 'learned' else ''}"
               f"{f' v{trainer.version}' if buddy.name == 'goal' else ''}"
               f"{f' ({args.pal - cleared} puzzles left)' if buddy.name == 'pal' else ''}")
        hud = (f"Height {world.height_of(world.players[human]):.0f}  (best {world.best_height:.0f})   "
               f"Section {world.max_chunk}   You: {'blue' if human == 0 else 'orange'} (Tab swaps)   "
               f"Buddy: {who} (B changes)   R: restart")
        info = hud_info(world, human, who, hud)
        if buddy.name == "kind":
            fr = buddy.mirror.friendliness()
            info["chips"].append(("Buddy sees you as", f"{'friend' if fr >= 0.5 else 'rival'} {round(100 * fr)}%"))
            info["bond"] = fr
        renderer.ui_hud(window, info)
        if hint_t:
            renderer.ui_hint(window, hint)
            hint_t -= 1
        if flash_t:
            renderer.ui_flash(window, flash)
            flash_t -= 1

        pygame.display.flip()
        clock.tick(C.FPS)
        if args.frames and world.frame >= args.frames:
            running = False

    save_record(record, world)
    if log:
        log.close()
        if learner:
            learner.save(log.dir)
        print(f"Saved {log.frames} frames to {log.dir}")
    pygame.quit()


if __name__ == "__main__":
    main()
