"""Copy a player: fine-tune the skill buddy's prior on that player's own sessions.

    uv run python -m buddy_platformer.personalize --sessions data/sessions/20261209-*   [--strength 1]

1. segment.py turns the sessions into skill labels (what the player chose, judged with hindsight)
2. seqmodel.finetune moves the prior toward them, replaying bot data so old skills are kept.
   --strength sets how far it moves: 0 = no change, 1 = default, 3 = strongly toward the player.
3. Reports how often the model picks what the player picked (held-out rooms), before and after.
The result is data/models/<name>.pkl; play with it: buddy-play --skill-model <name>."""
from __future__ import annotations

import argparse
import shutil
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--sessions", nargs="+", required=True, help="session folders under data/sessions")
    ap.add_argument("--base", default="skill_gru_dag4")
    ap.add_argument("--name", default="skill_gru_me")
    ap.add_argument("--strength", type=float, default=1.0)
    a = ap.parse_args(argv)
    from . import segment
    from .evaluate import MODELS
    from .seqmodel import finetune

    tmp = Path(tempfile.mkdtemp())
    for s in a.sessions:
        s = Path(s).resolve()
        (tmp / s.name).symlink_to(s)
    data = ROOT / "data" / f"{a.name}_labels.npz"
    segment.main(["build", "--sessions", str(tmp), "--out", str(data)])
    shutil.rmtree(tmp)
    if a.strength <= 0:
        shutil.copy(MODELS / f"{a.base}.pkl", MODELS / f"{a.name}.pkl")
        print("strength 0: the prior, unchanged")
        return
    epochs = max(1, round(6 * a.strength))
    replay = 1.0 / a.strength
    finetune(MODELS / f"{a.base}.pkl", data, ROOT / "data" / "skill_replay.npz", MODELS / f"{a.name}.pkl",
             "none", epochs, 3e-4, replay)
    print(f"saved {a.name}.pkl  (play: uv run buddy-play --skill-model {a.name})")


if __name__ == "__main__":
    main()
