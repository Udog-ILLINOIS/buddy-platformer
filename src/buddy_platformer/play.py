"""Play Buddy.   python -m buddy_platformer.play

Three pieces: this game (your window and your four moves), the DATA port that anything can listen
to, and the CONTROL port that drives the buddy (ports.py). By default the game starts the buddy
(buddy.py) as its own process, so the buddy's thinking never stalls your frames.

Moves:  A/D or Left/Right  move    W / Up / Space  jump    S / Down  drop through a thin platform
        J / X / E  interact = throw what you hold, punch your partner or a box in front of you, flip
        a lever, or (nothing there) wave: the buddy looks at you.
Keys:   R restart this room    Esc pause (Q quits)

Hold J to say "watch me": the buddy watches you, and the mimic models weight those moments up.
The screen has no words: your score (best height) and a clock that counts up, top left.

  --buddy scripted|idle        the built-in buddy process (default scripted)
  --buddy mimic --model M      a learned mimic (mimic/) plays the buddy
  --buddy none                 start no buddy: connect your own to the control port
  --buddy echo                 the buddy waits; stop (no keys for 1 s) or press Esc and it replays your exact
                               keys since your last stop, from where you were then (you hold still meanwhile)
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

import pygame

from . import config as C
from .levels import load_level
from .ports import CONTROL_PORT, DATA_PORT, ControlPort, DataPort, action_to_list, compact_state
from .hud import PlayStats, draw_hud, pause_card, title_card
from .render import make_renderer
from .mimic.users import HOLD
from .world import Action, World

ROOT = Path(__file__).resolve().parents[2]
BUDDY_WAIT = 0.008  # seconds a frame waits for the buddy's move (it stands still if it's late)


def read_human(keys) -> Action:
    return Action(
        left=keys[pygame.K_a] or keys[pygame.K_LEFT],
        right=keys[pygame.K_d] or keys[pygame.K_RIGHT],
        jump=keys[pygame.K_w] or keys[pygame.K_UP] or keys[pygame.K_SPACE],
        punch=keys[pygame.K_j] or keys[pygame.K_x] or keys[pygame.K_e],
        down=keys[pygame.K_s] or keys[pygame.K_DOWN],
    )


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


SKIP = {"kind", "id", "spawn", "holding", "carry", "chunk"}


def body_state(p) -> dict:
    import dataclasses

    return {f.name: getattr(p, f.name) for f in dataclasses.fields(p) if f.name not in SKIP}


def set_body(p, st: dict) -> None:
    for k, v in st.items():
        setattr(p, k, v)


def title_screen(win, renderer, world, human, clock, record) -> bool:
    """The tower behind a title card until a key is pressed. False = the window was closed."""
    t = 0
    while True:
        for e in pygame.event.get():
            if e.type == pygame.QUIT:
                return False
            if e.type == pygame.KEYDOWN and t > 20:
                return True
        renderer.follow(world, human)
        pygame.transform.scale(renderer.draw(world, human, False), win.get_size(), win)
        title_card(win, t, record.get("best", 0))
        pygame.display.flip()
        clock.tick(C.FPS)
        t += 1


def pause_screen(win, renderer, world, human, stats=None) -> None:
    pygame.transform.scale(renderer.draw(world, human, False), win.get_size(), win)
    pause_card(win, stats, human)
    pygame.display.flip()


def start_buddy(kind: str, model: str):
    if kind in ("none", "echo"):
        return None
    env = dict(os.environ, PYTHONPATH=str(ROOT / "src"))
    return subprocess.Popen([sys.executable, "-m", "buddy_platformer.buddy", "--kind", kind, "--model", model],
                            env=env, cwd=str(ROOT))


def start_recorder(port: int):
    """Saves this game for the mimic models (data/mimic/sessions/human/, never committed)."""
    env = dict(os.environ, PYTHONPATH=str(ROOT / "src"))
    return subprocess.Popen([sys.executable, "-m", "buddy_platformer.mimic.record", "--data-port", str(port)],
                            env=env, cwd=str(ROOT))


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--seed", type=int, default=0, help="which tower")
    ap.add_argument("--rooms", choices=["v3", "v4", "v5", "v6", "solo"], default="v6",
                    help="v6 = the play tower: free key throws, a slow solo door in the rooms that need one")
    ap.add_argument("--buddy", choices=["scripted", "solo", "idle", "mimic", "none", "echo"], default="scripted")
    ap.add_argument("--model", default="data/mimic/models/mimic.pt", help="the model for --buddy mimic")
    ap.add_argument("--data-port", type=int, default=DATA_PORT)
    ap.add_argument("--control-port", type=int, default=CONTROL_PORT)
    ap.add_argument("--no-title", action="store_true")
    ap.add_argument("--mute", action="store_true")
    ap.add_argument("--no-record", action="store_true", help="don't save this game for the mimic models")
    ap.add_argument("--frames", type=int, default=0, help=argparse.SUPPRESS)       # tests: stop after N frames
    ap.add_argument("--sim-human", action="store_true", help=argparse.SUPPRESS)  # tests: a bot plays you
    ap.add_argument("--fast", action="store_true", help=argparse.SUPPRESS)       # tests: no frame cap
    args = ap.parse_args()

    human, bud = 0, 1
    world = World(load_level(seed=args.seed, rooms=args.rooms), seed=args.seed)
    who = {"buddy_kind": args.buddy, **({"model": str(args.model)} if args.buddy == "mimic" else {})}
    data = DataPort({"seed": args.seed, "rooms": args.rooms, "buddy": bud, **who}, args.data_port)
    control = ControlPort(args.control_port)
    proc = start_buddy(args.buddy, args.model)
    rec = None if (args.no_record or args.frames or args.sim_human or args.buddy == "echo") else start_recorder(args.data_port)
    try:
        run(args, world, data, control, human, bud, proc)
    finally:
        data.close()
        control.close()
        if proc:
            proc.terminate()
        for p, grace in ((rec, 10), (proc, 3)):  # the recorder finishes writing once the data port closes
            if p:
                try:
                    p.wait(grace)
                except subprocess.TimeoutExpired:
                    p.kill()
                    p.wait()
        pygame.quit()


def run(args, world, data, control, human, bud, proc) -> None:
    pygame.init()
    window = pygame.display.set_mode((C.VIEW_W * C.SCALE, C.VIEW_H * C.SCALE), pygame.SCALED | pygame.RESIZABLE)
    pygame.display.set_caption("Buddy")
    clock = pygame.time.Clock()
    renderer = make_renderer(world, "cozy")
    renderer.follow(world, human, snap=True)
    from .sound import Sound

    sfx = Sound(enabled=not (args.mute or args.frames))
    record = load_record()
    sim = None
    if args.sim_human:
        from .bot import ScriptedBot

        sim = ScriptedBot(world, control=(human,))
    running = args.frames or args.no_title or title_screen(window, renderer, world, human, clock, record)
    if proc:  # give the buddy a moment to connect before the first frame
        for _ in range(300):
            if control.latest(world.frame, 0.01) is not None or control.connected or proc.poll() is not None:
                break
    paused, on_time, held = False, True, 0
    echo = args.buddy == "echo"
    tape, seg_start, frozen, play_i, idle = [], body_state(world.players[human]), None, None, 0
    stats = PlayStats()
    while running:
        for e in pygame.event.get():
            if e.type == pygame.QUIT:
                running = False
            elif echo and e.type == pygame.KEYDOWN and e.key == pygame.K_ESCAPE:
                if play_i is None and tape:  # the buddy replays your keys from where you started
                    frozen = body_state(world.players[human])
                    set_body(world.players[bud], seg_start)
                    play_i = 0
            elif echo and e.type == pygame.KEYDOWN and e.key == pygame.K_q:
                running = False
            elif e.type == pygame.KEYDOWN and e.key == pygame.K_ESCAPE:
                paused = not paused
            elif e.type == pygame.KEYDOWN and e.key == pygame.K_q and paused:
                running = False
            elif e.type == pygame.KEYDOWN and e.key == pygame.K_r:
                paused = False
                ck = world.chunk_at(world.players[human])
                world.reset_chunk(ck)
                data.send({"f": world.frame, "reset": ck})
                renderer.follow(world, human, snap=True)
        if paused:
            pause_screen(window, renderer, world, human, stats)
            clock.tick(C.FPS)
            continue
        if renderer.take_hitstop():  # a punch landed: hold the picture a few frames
            clock.tick(C.FPS)
            continue

        actions = [Action(), Action()]
        if sim:
            actions[human] = sim.act()[human] or Action()
        else:
            actions[human] = read_human(pygame.key.get_pressed())
            if world.players[human].jump_rising:  # a tap is a full jump
                actions[human].jump = True
        # wait a moment for the buddy only if it kept up last frame (thinking: it stands still, we don't wait)
        if echo:
            if play_i is not None:
                actions[human] = Action()
                actions[bud] = Action(**vars(tape[play_i]))
                play_i += 1
            else:
                tape.append(Action(**vars(actions[human])))
                if any(vars(actions[human]).values()):
                    idle = 0
                else:
                    idle += 1
                if idle >= C.FPS and len(tape) > idle:  # a second with no keys: the buddy replays you
                    del tape[-idle:]
                    frozen = body_state(world.players[human])
                    set_body(world.players[bud], seg_start)
                    play_i, idle = 0, 0
                    actions[bud] = Action(**vars(tape[0]))
                    play_i = 1
        else:
            got = control.latest(world.frame, BUDDY_WAIT if on_time else 0.0)
            on_time = got is not None
            actions[bud] = got or Action()
        held = held + 1 if actions[human].punch else 0
        if held >= HOLD:  # "watch me": the buddy watches you while you hold interact (and learns more from it)
            renderer.life.gest[bud] = ("look", world.frame, world.frame + 4)
            if held % 45 == HOLD % 45:
                renderer.life.emote(bud, "alert", world.frame)
        f = world.frame
        events = world.step(actions)
        if echo and play_i is not None and play_i >= len(tape):  # done: you carry on from where you were
            set_body(world.players[human], frozen)
            seg_start, tape, play_i = frozen, [], None
        stats.update(world, actions, events)
        data.send({"f": f, "a": [action_to_list(a) for a in actions], "ev": events, "s": compact_state(world)})

        sfx.update(world, events, human)
        for ev in events:
            if ev[0] == "wave":
                if ev[1] == human:
                    renderer.life.wave(world)  # the buddy notices you
                else:
                    renderer.life.gest[ev[1]] = ("wave", world.frame, world.frame + 70)
                sfx.play("wave")
        renderer.follow(world, human)
        pygame.transform.scale(renderer.draw(world, human, False), window.get_size(), window)
        draw_hud(window, world.best_height, world.frame)
        pygame.display.flip()
        clock.tick(0 if args.fast else C.FPS)
        if args.frames and world.frame >= args.frames:
            running = False
    if not args.frames:
        save_record(record, world)


if __name__ == "__main__":
    main()
