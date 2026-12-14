# Data card: Buddy mimic data

## What the data is
Recordings of people playing *Buddy*, a two-player platformer: every frame (60 per second), both players'
key presses (left, right, jump, interact, down) and room restarts. The game is deterministic, so replaying
the key presses rebuilds every game exactly; model inputs (63 numbers describing the situation plus the
13 x 19 tiles around a player) are computed from the replay. No other information is stored.

## Sources
| Source | What | Size | Where |
|---|---|---|---|
| Simulated players | computer-controlled players (a coded agent plus personal habits: reaction lag, hops, waves, clumsiness, "watch me" holds; a neutral cooperativeness drawn uniformly), generated for this project, not from any benchmark | 104 players, 256 games of 6 min | branch [`synthetic-data`](https://github.com/Udog-ILLINOIS/buddy-platformer/tree/synthetic-data) (`sessions/`); regenerable from seeds with `python -m buddy_platformer.mimic.synth` |
| Coded-bot play | two rule-based bots (`bot.SoloBot`) playing training towers, for benchmark part (b) | 12 games of 1.5 min | regenerable: `python -m buddy_platformer.mimic.bench_b` |
| Real play (the author) | the author's own games, recorded by the game | 11 games (~45 min) | **not published** (a person's play); used only to personalise the buddy and for the you-vs-buddy reports |

Determinism check: the first simulated game replays to a fixed fingerprint
(`gunzip -c p0_00_0_s0.jsonl.gz | md5` = `78b66bf08177ec48dadf49e345fad8b7`).

## Splits (by player and by tower: no player or tower is shared between splits)
| Split | Players | Towers | Frames | Hours of player time |
|---|---|---|---|---|
| Training (p0) | 28 | 0-3 | 3,628,800 | 16.8 |
| Training (p0 + p2) | 92 | 0-3 | 9,158,400 | 42.4 |
| Validation | 4 (p0) | 0-3 offline; 8-9 in play | 518,400 | 2.4 |
| Test | 8 (p1) | 4-7 | 1,382,400 | 6.4 |
Hours count each player (a 6-minute game has two players: 12 player-minutes).

## Labels
Next-frame keys come directly from the recordings. Higher-level labels (where the player stopped next,
when they left, when they pressed interact) are read from the recordings in hindsight; nothing is hand
annotated, and nothing labels behaviour as good or bad.

## Known limitations
- Simulated players are cautious and cooperative by design; next to a partner that never cooperates
  (the coded bot) they climb ~2.7x less than with a cooperating partner.
- Real play is from one person (the author), on several room-set versions and with different buddies.

## Results files
`data/results/*.jsonl` in the repository: every experiment's rows (offline families, style encoder,
continual learning, validation leaderboard, coded-bot benchmark).
