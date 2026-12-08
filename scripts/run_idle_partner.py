"""The floor for the with-partner seats: an idle character next to the scripted bot.

bench.py runs `idle` in self-play only, so nothing says how many rooms the scripted partner
clears with no help at all. This runs idle in both seats with the benchmark's own run_puzzle
and writes rows in bench.jsonl format to docs/report/extra/idle_partner.jsonl, which
scripts/make_figures.py merges in. Slow rooms take minutes each (the bot keeps planning for a
partner that never comes): expect 20-60 minutes on a free machine.

    uv run python scripts/run_idle_partner.py --seeds 200-205 --workers 6
"""

from __future__ import annotations

import argparse
import json
import sys
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def job(args):
    sys.path.insert(0, str(ROOT / "src"))
    from buddy_platformer.bench import run_puzzle

    mode, seed, k = args
    return run_puzzle("idle", seed, k, mode)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--seeds", default="200-205")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--out", type=Path, default=ROOT / "docs" / "report" / "extra" / "idle_partner.jsonl")
    a = ap.parse_args()
    lo, hi = (int(v) for v in a.seeds.split("-")) if "-" in a.seeds else (int(a.seeds),) * 2
    jobs = [(m, s, k) for m in ("p0", "p1") for s in range(lo, hi + 1) for k in range(10)]
    a.out.parent.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(a.workers) as ex, open(a.out, "a") as fh:
        for i, fut in enumerate(as_completed([ex.submit(job, j) for j in jobs])):
            r = fut.result()
            r["hash"] = "-"
            fh.write(json.dumps(r) + "\n")
            fh.flush()
            print(f"  {i + 1}/{len(jobs)} {r['mode']} seed {r['seed']} {r['puzzle']}: "
                  f"{'cleared' if r['success'] else 'not cleared'}", flush=True)


if __name__ == "__main__":
    main()
