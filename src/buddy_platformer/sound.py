"""Little synthesized sound effects (no asset files): square/triangle blips and noise, made with
numpy at start-up. Play only: it reads events and player states, never changes the simulation.
If there is no audio device (headless, tests) everything is silently a no-op."""

from __future__ import annotations

import numpy as np

RATE = 22050


def _env(n, attack=0.005, release=0.6):
    t = np.arange(n) / RATE
    a = np.clip(t / max(attack, 1e-4), 0, 1)
    r = np.exp(-t / max(release * n / RATE, 1e-4) * 3)
    return a * r


def _tone(freqs, dur, wave="square", vol=0.25, release=0.6, duty=0.5):
    """freqs: one frequency, or a (start, end) glide, or a list of notes played in sequence."""
    if isinstance(freqs, list):
        parts = [_tone(f, dur / len(freqs), wave, vol, release, duty) for f in freqs]
        return np.concatenate(parts)
    n = int(dur * RATE)
    f0, f1 = freqs if isinstance(freqs, tuple) else (freqs, freqs)
    f = np.linspace(f0, f1, n)
    ph = np.cumsum(f) / RATE % 1.0
    if wave == "square":
        x = np.where(ph < duty, 1.0, -1.0)
    elif wave == "tri":
        x = 4 * np.abs(ph - 0.5) - 1
    elif wave == "noise":
        x = np.random.default_rng(int(f0)).uniform(-1, 1, n)
    else:
        x = np.sin(2 * np.pi * ph)
    return x * _env(n, release=release) * vol


def _mix(*xs):
    n = max(len(x) for x in xs)
    out = np.zeros(n)
    for x in xs:
        out[:len(x)] += x
    return out


def _bank():
    C5, E5, G5, C6, A4, F4, D5 = 523.3, 659.3, 784.0, 1046.5, 440.0, 349.2, 587.3
    return {
        "jump": _tone((330, 620), 0.09, "square", 0.12, duty=0.25),
        "land": _tone((140, 90), 0.06, "tri", 0.18),
        "punch": _mix(_tone((260, 120), 0.07, "square", 0.12), _tone(900, 0.05, "noise", 0.06)),
        "hit": _mix(_tone((180, 70), 0.12, "square", 0.16), _tone(500, 0.08, "noise", 0.1)),
        "eat": _tone([E5, G5, C6], 0.15, "tri", 0.2),
        "carry": _tone([G5, C6], 0.1, "tri", 0.16),
        "gift": _tone([C5, E5, G5, C6, E5 * 2], 0.32, "tri", 0.2),
        "throw": _tone((400, 760), 0.1, "square", 0.1, duty=0.25),
        "pickup": _tone([A4, D5], 0.1, "square", 0.12, duty=0.25),
        "unlock": _tone([C5, G5, C6], 0.3, "square", 0.13, duty=0.25),
        "lever": _mix(_tone(1200, 0.03, "noise", 0.1), _tone((600, 500), 0.05, "square", 0.08)),
        "button": _tone((300, 380), 0.05, "square", 0.08, duty=0.25),
        "spring": _tone((200, 900), 0.18, "tri", 0.22),
        "crumble": _tone(300, 0.25, "noise", 0.09, release=0.5),
        "spike": _mix(_tone((500, 120), 0.25, "square", 0.14), _tone(800, 0.2, "noise", 0.08)),
        "teleport": _tone((300, 1400), 0.25, "sine", 0.14),
        "cleared": _tone([C5, E5, G5, C6], 0.42, "square", 0.12, duty=0.25),
        "milestone": _mix(_tone([C5, E5, G5, C6, G5, C6], 0.7, "square", 0.1, duty=0.25),
                          _tone([C5 / 2, G5 / 2, C5], 0.7, "tri", 0.12)),
        "selfish": _tone([F4, F4 * 0.94], 0.26, "square", 0.1, duty=0.5),
        "kind": _tone([E5, G5], 0.16, "tri", 0.16),
        "wave": _tone([G5, E5, G5], 0.2, "tri", 0.14),
    }


class Sound:
    """sfx.update(world, events, human) once a frame; sfx.play(name) for one-offs."""

    def __init__(self, enabled: bool = True):
        self.ok = False
        self.snd = {}
        self.prev = {}
        self.max_chunk = 0
        self.best_band = 0
        if not enabled:
            return
        try:
            import pygame

            if not pygame.mixer.get_init():
                pygame.mixer.init(frequency=RATE, size=-16, channels=1, buffer=512)
            freq, size, ch = pygame.mixer.get_init()
            for name, x in _bank().items():
                a = (np.clip(x * 1.8, -1, 1) * 32767).astype(np.int16)
                if ch == 2:
                    a = np.repeat(a[:, None], 2, axis=1)
                self.snd[name] = pygame.sndarray.make_sound(np.ascontiguousarray(a))
            pygame.mixer.set_num_channels(16)
            self.ok = True
        except Exception:  # no audio device: stay silent
            self.ok = False

    def play(self, name: str, vol: float = 1.0) -> None:
        if self.ok and name in self.snd:
            s = self.snd[name]
            s.set_volume(vol)
            s.play()

    def update(self, world, events: list, human: int) -> None:
        if not self.ok:
            return
        for i, p in enumerate(world.players):
            vol = 1.0 if i == human else 0.45  # the buddy's sounds a little further away
            was = self.prev.get(i)
            if was is not None:
                if was[0] and not p.on_ground and p.vy < -1:
                    self.play("jump", vol)
                elif not was[0] and p.on_ground and was[1] > 3:
                    self.play("land", vol * 0.8)
            self.prev[i] = (p.on_ground, p.vy)
        for e in events:
            k = e[0]
            if k == "punch_hit":
                self.play("hit")
            elif k == "punch":
                self.play("punch", 0.7)
            elif k == "eat":
                self.play("gift" if e[2] == "gift" else "eat", 1.0 if e[1] == human else 0.5)
            elif k in ("carry", "throw", "pickup", "unlock", "lever", "spring", "crumble", "teleport"):
                self.play(k, 0.8)
            elif k == "throw_energy":
                self.play("throw")
            elif k == "button":
                self.play("button", 0.6)
            elif k in ("spike", "spike_reset", "fell_out"):
                self.play("spike", 0.7)
            elif k == "decision" and e[1] == human:
                self.play("selfish" if e[3] else "kind", 0.8)
        if world.max_chunk > self.max_chunk:
            if self.max_chunk and world.level.chunks[self.max_chunk - 1]["kind"] == "puzzle":
                self.play("cleared", 0.8)
            self.max_chunk = world.max_chunk
        band = int(world.best_height // 100)
        if band > self.best_band:
            self.best_band = band
            self.play("milestone", 0.9)
