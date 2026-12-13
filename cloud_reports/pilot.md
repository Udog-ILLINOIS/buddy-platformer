# Cloud compute pilot (2026-12-13, base commit 7f8143f)

Headless run in a Claude Code cloud session. Everything was CPU-only.

## 1. Machine
| | |
|---|---|
| CPUs (nproc) | 4 (so J = 3) |
| RAM | 15 GiB, no swap |
| GPU | none (`nvidia-smi` not found; `torch.cuda.is_available()` = False) |
| Disk free | 60 GB of 252 GB |
| Python | system 3.13.18; the uv venv resolved to 3.12.3 |
| uv | yes, 0.11.32 |

## 2. Setup
`uv sync` took **23 s**. It installed torch 2.15.0+cu132, which runs on CPU here.

## 3. Training population p0 (`synth --users 32 --pop-seed 0 --seeds 0-3 --minutes 6 --partners 3 --jobs 3`)
- **96 / 96 files** in `data/mimic/sessions/synth/`, all pass `gzip -t`.
- **Wall time about 8,360 s (about 2 h 19 min)** on 3 workers, which is about 87 s of wall time per session. Most sessions run the full 21,600 frames.
- **Error:** the session caps background commands at 2 h, so a single uninterrupted run could not finish.
  - I stopped the first run after about 10.5 min, with 6 files written.
  - The rest ran through a resume wrapper. It called the project's own `synth.plan()` and `synth._job()` with the same arguments and skipped files that already existed. That part took 7,200 s before the 2 h cap stopped it, with 84 more files written.
  - A final 533 s run wrote the last 6 files.
  - Each session is seeded from its own tag, so the output should be the same as a single run. Step 4 confirmed this for one file only.
  - Pool workers kept running after their parent was killed, and I stopped them by hand. Without that, they would have raced the new run.

## 4. Determinism
`gunzip -c p0_00_0_s0.jsonl.gz | md5sum` = `78b66bf08177ec48dadf49e345fad8b7`. **This matches the reference.** I checked it again after all 96 files existed and it still matched.

## 5. Feature cache (`dataset --jobs 3`)
- p0 only: **242 s** for 96 `.npz` files (101 MB).
- Rebuild after p1 was added: **82 s**, 128 files in total.

## 6. Training speed
- The first attempt failed because the test split p1 was missing (`ValueError: need at least one array to concatenate` in `population_splits`).
- I generated p1 with `synth --users 8 --pop-seed 1 --seeds 4-7 --minutes 6 --partners 4 --jobs 3`. It took **2,958 s (about 49 min)** for 32 files, then I rebuilt the cache.
- Data size: train 3,628,800 frames (168 sequences), val 518,400, test 1,382,400. Loading took 6 s.
- **0.488 s per step on CPU** (300 steps in 142 s).
- At step 300: train goal 2.800, keys 0.587; val goal 3.259, keys 0.552.

## 7. Closed-loop speed
**32.9 s per 3,600-frame validation episode** (CPU, one process).

## Session limits seen
- Foreground commands are limited to 10 min.
- Background commands are stopped after at most 2 h. Anything longer has to be resumable or split into pieces.
- I could not tell the total container lifetime. This session ran for more than 3 h 20 min without being reclaimed.

## Projection for `scripts/cloud_job.sh` on this machine
- The data stage would take about 6 h:
  - p0: about 2.3 h
  - p1: about 0.8 h
  - p2 (128 sessions, not run here): about 3.1 h
  - cache: a few minutes
- Training at 16,000 steps would take about 2.2 h on CPU (assuming p2 does not change the time per step).
- `cloud_job.sh` runs synth as one long command, so it would be stopped by the 2 h background cap. It needs resume or skip-existing support, or the job has to be split across calls.

## Errors
1. The 2 h background cap stopped the p0 synth run. I worked around it with a resume wrapper.
2. Killing the parent did not stop orphaned multiprocessing workers. I stopped them by hand.
3. `population_splits()` failed until p1 existed. I fixed this by generating p1.
