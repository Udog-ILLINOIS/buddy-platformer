"""Play Buddy.   python -m buddy_platformer.play

Three pieces: this game (your window and your four moves), the DATA port that anything can listen
to, and the CONTROL port that drives the buddy (ports.py). By default the game starts the buddy
(buddy.py) as its own process, so the buddy's thinking never stalls your frames.

Moves:  A/D or Left/Right  move    W / Up / Space  jump    J / X / E  interact
        interact = throw what you hold, punch your partner or a box in front of you, flip a lever,
        or (nothing there) wave. The buddy answers a wave the way it sees you.
Keys:   R restart this room    Esc pause (Q quits)

  --buddy kind|scripted|idle   the built-in buddy process (default kind)
  --buddy none                 start no buddy: connect your own to the control port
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
from .render import draw_names, hud_info, make_renderer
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


MESSAGES = {
    "pickup": "Got the key: too heavy to jump. J throws it to your partner", "teleport": "Whoosh",
    "item_home": "The key went back home", "spike_reset": "Spikes! Room restarted",
    "steal": "Key snatched!", "stomp": "Squashed!", "shove": "Shoved off!", "lift": "Lifted up!",
    "fetch": "Back down to fetch a buddy", "abandon": "Somebody got left behind...",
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
            ("A/D move   W jump   S drop   J interact (throw / punch / wave)   R restart room   Esc pause", False),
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


def start_buddy(kind: str):
    if kind == "none":
        return None
    env = dict(os.environ, PYTHONPATH=str(ROOT / "src"))
    return subprocess.Popen([sys.executable, "-m", "buddy_platformer.buddy", "--kind", kind], env=env)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--seed", type=int, default=0, help="which tower")
    ap.add_argument("--rooms", choices=["v3", "v4", "solo"], default="v4", help="v4 = the play tower")
    ap.add_argument("--buddy", choices=["kind", "scripted", "idle", "none"], default="kind")
    ap.add_argument("--data-port", type=int, default=DATA_PORT)
    ap.add_argument("--control-port", type=int, default=CONTROL_PORT)
    ap.add_argument("--no-title", action="store_true")
    ap.add_argument("--mute", action="store_true")
    ap.add_argument("--frames", type=int, default=0, help=argparse.SUPPRESS)       # tests: stop after N frames
    ap.add_argument("--sim-human", action="store_true", help=argparse.SUPPRESS)  # tests: a bot plays you
    ap.add_argument("--fast", action="store_true", help=argparse.SUPPRESS)       # tests: no frame cap
    args = ap.parse_args()

    human, bud = 0, 1
    world = World(load_level(seed=args.seed, rooms=args.rooms), seed=args.seed)
    data = DataPort({"seed": args.seed, "rooms": args.rooms, "buddy": bud}, args.data_port)
    control = ControlPort(args.control_port)
    proc = start_buddy(args.buddy)
    try:
        run(args, world, data, control, human, bud, proc)
    finally:
        data.close()
        control.close()
        if proc:
            proc.terminate()
            try:
                proc.wait(3)
            except subprocess.TimeoutExpired:
                proc.kill()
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
    flash, flash_t, hint, hint_chunk, seen_chunks = "", 0, "", -1, set()
    sim = None
    if args.sim_human:
        from .bot import ScriptedBot

        sim = ScriptedBot(world, control=(human,))
    running = args.frames or args.no_title or title_screen(window, renderer, world, human, clock, record)
    if proc:  # give the buddy a moment to connect before the first frame
        for _ in range(300):
            if control.latest(world.frame, 0.01) is not None or control.connected or proc.poll() is not None:
                break
    paused, on_time = False, True
    while running:
        for e in pygame.event.get():
            if e.type == pygame.QUIT:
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
                flash, flash_t = "Room restarted", 60
        if paused:
            pause_screen(window, renderer, world, human, record)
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
        got = control.latest(world.frame, BUDDY_WAIT if on_time else 0.0)
        on_time = got is not None
        actions[bud] = got or Action()
        f = world.frame
        events = world.step(actions)
        data.send({"f": f, "a": [action_to_list(a) for a in actions], "ev": events, "s": compact_state(world)})

        sfx.update(world, events, human)
        for ev in events:
            if ev[0] == "wave":
                if ev[1] == human:
                    renderer.life.wave(world)  # the buddy answers the way it sees you
                else:
                    renderer.life.gest[ev[1]] = ("wave", world.frame, world.frame + 70)
                sfx.play("wave")
            elif ev[0] == "unlock":
                flash, flash_t = ("Door unlocked!" if ev[1] == "door" else "Lock opened!"), 90
            elif ev[0] == "social" and SOCIAL_SAY.get(ev[1]):
                flash, flash_t = f"{'You' if ev[2] == human else 'Buddy'} {SOCIAL_SAY[ev[1]]}", 120
            elif ev[0] == "eat" and ev[2] != "gift":
                flash, flash_t = ("Energy +1/3" if ev[1] == human else "Buddy ate an energy"), 60
            elif ev[0] == "carry":
                flash, flash_t = ("Carrying a spare energy: J throws it to buddy" if ev[1] == human
                                  else "Buddy is carrying a spare energy"), 90
            elif MESSAGES.get(ev[0]):
                flash, flash_t = MESSAGES[ev[0]], 90
        idx = world.chunk_at(world.players[human])
        ck = world.level.chunks[idx]
        if idx not in seen_chunks and ck.get("hint"):
            seen_chunks.add(idx)
            hint, hint_chunk = ck["hint"], idx
        if hint and world.max_chunk > hint_chunk:  # the hint stays up until the room is cleared
            hint = ""

        renderer.bond = control.bond
        renderer.follow(world, human)
        pygame.transform.scale(renderer.draw(world, human, False), window.get_size(), window)
        draw_names(renderer, window, world, {human: "YOU", bud: "BUDDY"}, human,
                   (bud, control.say) if control.say else None)
        who = "kind" if control.bond is not None else ("connected" if control.connected else "not connected")
        info = hud_info(world, human, who)
        if control.bond is not None:
            info["chips"].append(("Buddy sees you as",
                                  f"{'friend' if control.bond >= 0.5 else 'rival'} {round(100 * control.bond)}%"))
            info["bond"] = control.bond
        renderer.ui_hud(window, info)
        if hint:
            renderer.ui_hint(window, hint)
        if flash_t:
            renderer.ui_flash(window, flash)
            flash_t -= 1
        pygame.display.flip()
        clock.tick(0 if args.fast else C.FPS)
        if args.frames and world.frame >= args.frames:
            running = False
    if not args.frames:
        save_record(record, world)


if __name__ == "__main__":
    main()
