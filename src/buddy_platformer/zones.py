"""Altitude zones: which biome a height belongs to. No pygame here: the art (heights.py) paints a
biome, and the v4 tower (chunks.py) gives each climb its biome's quirk (springy mushrooms, gusts,
drifting clouds, crumbling ruins, light gravity), which the world (world.py) then applies.

Seven biomes, bottom to top on the first pass:
  glade     mushroom glade on the forest floor          quirk: springy mushrooms
  treetops  the treetop village at dusk                 (no quirk: a breather)
  cliffs    misty mountain cliffs                       quirk: gusts of wind push you in the air
  clouds    cloud islands at sunset                     quirk: more drifting platforms
  ruins     sky ruins at golden hour                    quirk: old crumbling stones
  stars     the night sky, aurora and lanterns          quirk: light gravity
  cosmos    beyond the sky: planets, nebula             quirk: very light gravity

Above the first pass (~246 tiles) the tower goes on in laps: every lap shuffles the six sky biomes
and gives them a season (golden, frosted, blossom, then plain again), so no stretch looks like the
one below it. A biome index is base + 7 * variant.
"""
from __future__ import annotations

BASES = ("glade", "treetops", "cliffs", "clouds", "ruins", "stars", "cosmos")
NB = len(BASES)
TITLES = {"glade": "Mushroom Glade", "treetops": "Treetop Village", "cliffs": "Misty Cliffs",
          "clouds": "Cloud Islands", "ruins": "Sky Ruins", "stars": "Starry Night", "cosmos": "Beyond the Sky"}
VARIANTS = ("", "Golden", "Frosted", "Blossom")
# the quirk of a biome's climbs (room set v4 only; puzzle rooms always keep the normal rules)
QUIRK = {"glade": "springs", "treetops": None, "cliffs": "wind", "clouds": "drift", "ruins": "crumble",
         "stars": "lowgrav", "cosmos": "lowgrav"}
QUIRK_SAY = {"springs": "springy mushrooms", "wind": "gusts push you mid-air", "drift": "drifting clouds",
             "crumble": "old stones crumble", "lowgrav": "light gravity: jumps go higher"}
GRAVITY = {"stars": 0.8, "cosmos": 0.65}  # gravity multiplier in those climbs

FIRST = 30   # tiles of the first biome (about two chunks; a chunk is ~14 tiles)
SPAN = 36    # tiles of every later biome
BLEND = 14   # the last tiles of a biome fade into the next one
STEPS = 12   # palette steps across a blend
_LAPS = ((1, 2, 3, 4, 5, 6), (3, 1, 4, 2, 6, 5), (2, 4, 1, 5, 3, 6), (4, 3, 5, 1, 6, 2))


def slot_biome(k: int) -> int:
    """The k-th biome slot from the bottom -> biome index (base + NB * variant)."""
    if k < NB:
        return k
    lap, i = divmod(k - NB, NB - 1)
    return _LAPS[lap % len(_LAPS)][i] + NB * ((lap + 1) % len(VARIANTS))


def slot(h: float) -> tuple[int, int]:
    """Height in tiles -> (slot index, height where it ends)."""
    h = max(0.0, h)
    if h < FIRST:
        return 0, FIRST
    k = 1 + int((h - FIRST) // SPAN)
    return k, FIRST + k * SPAN


def zone(h: float):
    """Height in tiles -> (index of this biome, index of the next, how far into the blend 0..1)."""
    k, end = slot(h)
    t = (h - (end - BLEND)) / BLEND
    t = 0.0 if t <= 0 else min(1.0, t * t * (3 - 2 * t))
    return slot_biome(k), slot_biome(k + 1), t


def base(idx: int) -> str:
    return BASES[idx % NB]


def variant(idx: int) -> int:
    return idx // NB


def title(idx: int) -> str:
    v = VARIANTS[variant(idx)]
    return f"{v} {TITLES[base(idx)]}" if v else TITLES[base(idx)]


def biome_at(h: float) -> int:
    """The biome a height is in (ignoring the blend)."""
    return slot_biome(slot(h)[0])


def quirk_at(h: float):
    return QUIRK[base(biome_at(h))]


# --------------------------------------------------------------- wind (cliff climbs, v4)
WIND_PERIOD = 420   # a gust cycle: calm, build up, blow, die down
WIND_MAX = 0.55     # px per frame at the peak of a gust (running is 2.0)


def wind(frame: int, strength: float = 1.0) -> float:
    """Horizontal push on an airborne player (px/frame). Gusts alternate direction every cycle and
    are announced: streaks show up ~1.5 s before they blow (the renderer draws them)."""
    n, t = divmod(frame, WIND_PERIOD)
    d = 1 if n % 2 == 0 else -1
    if t < 180:
        return 0.0
    u = (t - 180) / (WIND_PERIOD - 180)  # 0..1 over the gust
    shape = min(1.0, u * 5) * min(1.0, (1 - u) * 4)
    return d * WIND_MAX * strength * shape


def wind_warning(frame: int) -> float:
    """0..1: how close the next gust is (for the streaks drawn before it blows), signed by direction."""
    n, t = divmod(frame, WIND_PERIOD)
    d = 1 if n % 2 == 0 else -1
    if 90 <= t < 180:
        return d * (t - 90) / 90
    return 0.0
