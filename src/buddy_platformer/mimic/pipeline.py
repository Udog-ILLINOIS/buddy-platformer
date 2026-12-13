"""Train a plan model, then improve its low level with GCSL, as one job (for cloud sessions).

    python -m buddy_platformer.mimic.pipeline --tag x [plan options...] --gcsl-iters 3 --gcsl-eps 24
"""
from __future__ import annotations

import argparse

from . import gcsl, plan, valloop


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", required=True)
    ap.add_argument("--gcsl-iters", type=int, default=3)
    ap.add_argument("--gcsl-eps", type=int, default=24)
    ap.add_argument("--gcsl-steps", type=int, default=1500)
    ap.add_argument("--workers", type=int, default=3)
    ap.add_argument("--threads", type=int, default=4)
    a, rest = ap.parse_known_args(argv)
    common = ["--workers", str(a.workers), "--threads", str(a.threads)]
    plan.main(["--tag", a.tag, *rest, *common])
    gcsl.main(["--init", str(valloop.MODELS / f"{a.tag}.pt"), "--tag", f"{a.tag}_gcsl", "--iters", str(a.gcsl_iters),
               "--eps", str(a.gcsl_eps), "--steps", str(a.gcsl_steps), *common])


if __name__ == "__main__":
    main()
