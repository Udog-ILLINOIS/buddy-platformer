"""Play the game.  uv run buddy-play   (or: uv run python -m buddy_platformer.play)

Controls
  A/D or Left/Right   move          W, Up or Space   jump
  J or X              punch (throws what you hold)   Tab  swap characters
  R                   restart this section (both of you)   F1  debug boxes
  Esc                 quit (session is saved)

  BUDDY starts from a prior learned from Claude's play (bot demos + corrections) and is
  fine-tuned on your play every ~2 minutes (Tab takeovers are the corrections).
  --pal N             a green PAL (knows every puzzle) plays the first N puzzles with you
  --no-prior          buddy learns from your play only
  --buddy goal        learns WHERE you go and when (default)
  --buddy learned     learns key presses frame by frame (the old buddy)
  --buddy scripted    the pal's brain;  --buddy idle: does nothing
  (B in game cycles goal -> learned -> scripted -> idle)
  --watch             the scripted bot plays both characters
"""
from __future__ import annotations

import argparse
from pathlib import Path

import pygame

from . import config as C
from .agents import IdleBuddy, ScriptedBuddy
from .goals import GoalBuddy, GoalModel, GoalTrainer
from .learn import LearnedBuddy, LiveLearner
from .levels import load_level
from .logger import SessionLogger
from .render import PLAYER, Renderer
from .world import Action, World

ROOT = Path(__file__).resolve().parents[2]


def read_human(keys) -> Action:
    return Action(
        left=keys[pygame.K_a] or keys[pygame.K_LEFT],
        right=keys[pygame.K_d] or keys[pygame.K_RIGHT],
        jump=keys[pygame.K_w] or keys[pygame.K_UP] or keys[pygame.K_SPACE],
        punch=keys[pygame.K_j] or keys[pygame.K_x],
    )


MESSAGES = {
    "pickup": "Got the key: too heavy to jump. Dotted line = punch throws it to your partner", "teleport": "Whoosh", "boost": None, "spring": None,
    "item_home": "The key went back home",
    "spike_reset": "Spikes! Section restarted",
}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=0, help="which tower to build")
    ap.add_argument("--rooms", choices=["v1", "v2"], default="v1",
                    help="tower variant: v1 = the original rooms, v2 = the shorter rooms")
    ap.add_argument("--buddy", choices=["goal", "learned", "idle", "scripted"], default="goal",
                    help="who takes over when the pal leaves")
    ap.add_argument("--pal", type=int, default=0, help="puzzles the green pal plays with you first")
    ap.add_argument("--no-prior", action="store_true", help="buddy learns from your play only (no prior)")
    ap.add_argument("--watch", action="store_true", help="the bot plays both characters")
    ap.add_argument("--watch-model", metavar="NAME",
                    help="a trained model plays both characters (e.g. goal_boost; see evaluate.py train)")
    ap.add_argument("--no-log", action="store_true")
    ap.add_argument("--frames", type=int, default=0, help=argparse.SUPPRESS)  # smoke tests
    ap.add_argument("--sim-human", action="store_true", help=argparse.SUPPRESS)  # bot plays "you" (tests)
    args = ap.parse_args()

    pygame.init()
    window = pygame.display.set_mode((C.VIEW_W * C.SCALE, C.VIEW_H * C.SCALE), pygame.SCALED | pygame.RESIZABLE)
    pygame.display.set_caption("Buddy")
    clock = pygame.time.Clock()
    font = pygame.font.Font(None, 30)
    small = pygame.font.Font(None, 24)

    level = load_level(seed=args.seed, rooms=args.rooms)
    world = World(level, seed=args.seed)
    human = 0
    if args.watch_model:
        from .evaluate import make_players

        args.watch = True
        model_players = make_players(args.watch_model, world)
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
    modes = ["goal", "learned", "scripted", "idle"]

    def make_buddy(mode):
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

    PAL_GREEN = (90, 200, 105)
    pal_phase = args.pal > 0 and not args.watch
    if pal_phase:
        buddy = ScriptedBuddy(world, 1 - human)
        buddy.name = "pal"
    else:
        buddy = make_buddy(args.buddy)
        trainer.start(train_paths())  # learn from your earlier sessions
    last_train_frame, last_cleared = 0, 0
    model_version = 0
    renderer = Renderer(world)
    renderer.follow(world, human, snap=True)
    debug = False
    flash, flash_t = "", 0
    hint, hint_t, hint_chunk = "", 0, -1
    seen_chunks = set()

    sim = None
    running = True
    while running:
        for e in pygame.event.get():
            if e.type == pygame.QUIT or (e.type == pygame.KEYDOWN and e.key == pygame.K_ESCAPE):
                running = False
            elif e.type == pygame.KEYDOWN and e.key == pygame.K_TAB:
                human = 1 - human
                if log:
                    log.event(world.frame, "swap", human=human)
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
            actions[1 - human] = buddy.act(state, 1 - human)
            sources = [buddy.name, buddy.name]
            sources[human] = "human"
        events = world.step(actions)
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
        renderer.tint = {1 - human: PAL_GREEN} if buddy.name == "pal" else {}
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

        for p in world.players:  # labels above characters
            sx, sy = renderer.to_screen(p.x + p.w / 2, p.y)
            if args.watch:
                label = "MODEL" if args.watch_model else "BOT"
            else:
                label = "YOU" if p.id == human else ("PAL" if buddy.name == "pal" else "BUDDY")
            img = small.render(label, True, PLAYER[p.id] if p.id == human else (200, 200, 210))
            lift = 46 if p.holding else 26
            window.blit(img, (sx * C.SCALE - img.get_width() / 2, sy * C.SCALE - lift))
            if buddy.name == "pal" and p.id != human and not args.watch:
                msg = buddy.bot.say()
                if msg:  # speech bubble: what the pal needs from you
                    txt = small.render(msg, True, (20, 24, 30))
                    bx = min(max(8, sx * C.SCALE - txt.get_width() / 2 - 8), window.get_width() - txt.get_width() - 24)
                    by = max(40, sy * C.SCALE - lift - 34)
                    pygame.draw.rect(window, (235, 250, 235), (bx, by, txt.get_width() + 16, 28), border_radius=8)
                    window.blit(txt, (bx + 8, by + 6))

        hud = (f"Height {world.height_of(world.players[human]):.0f}  (best {world.best_height:.0f})   "
               f"Section {world.max_chunk}   You: {'blue' if human == 0 else 'orange'} (Tab swaps)   "
               f"Buddy: {buddy.name}{f' v{model_version}' if buddy.name == 'learned' else ''}"
               f"{f' v{trainer.version}' if buddy.name == 'goal' else ''}"
               f"{f' ({args.pal - cleared} puzzles left)' if buddy.name == 'pal' else ''} (B changes)   R: restart")
        window.blit(font.render(hud, True, (230, 232, 240)), (14, 10))
        if hint_t:
            img = font.render(hint, True, (150, 230, 255))
            window.blit(img, (window.get_width() / 2 - img.get_width() / 2, window.get_height() - 40))
            hint_t -= 1
        if flash_t:
            img = font.render(flash, True, (255, 230, 120))
            window.blit(img, (window.get_width() / 2 - img.get_width() / 2, 44))
            flash_t -= 1

        pygame.display.flip()
        clock.tick(C.FPS)
        if args.frames and world.frame >= args.frames:
            running = False

    if log:
        log.close()
        if learner:
            learner.save(log.dir)
        print(f"Saved {log.frames} frames to {log.dir}")
    pygame.quit()


if __name__ == "__main__":
    main()
