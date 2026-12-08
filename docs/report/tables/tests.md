| Comparison (A vs B) | Modes | Pairs | A % | B % | Diff (pp) [95% CI] | A only / B only | McNemar p | Holm p | Cells A>B / B>A / all | Cell-level p (Holm) |
|---|---|---:|---:|---:|---|---:|---:|---:|---:|---:|
| DAgger: 3 rounds vs none (GRU) | self+blue+bot+orange+bot | 180 | 60 | 24 | +36 [+33, +39] | 78 / 13 | <0.001 | <0.001 | 32 / 5 / 60 | <0.001 (<0.001) |
| memory: GRU vs same net without memory | self+blue+bot+orange+bot | 180 | 24 | 18 | +6 [+0, +13] | 35 / 24 | 0.193 | 0.770 | 15 / 10 / 60 | 0.565 (1.000) |
| scorer: no-memory net vs boosted trees | self+blue+bot+orange+bot | 180 | 18 | 3 | +14 [+11, +19] | 26 / 0 | <0.001 | <0.001 | 13 / 0 / 60 | <0.001 (0.002) |
| memory: GRU vs memoryless boost | self+blue+bot+orange+bot | 180 | 24 | 3 | +21 [+17, +24] | 42 / 5 | <0.001 | <0.001 | 21 / 2 / 60 | <0.001 (0.004) |
| architecture: GRU vs transformer | self+blue+bot+orange+bot | 180 | 24 | 22 | +2 [-6, +11] | 28 / 24 | 0.678 | 1.000 | 13 / 10 / 60 | 0.798 (1.000) |
| representation: skill (GRU) vs spot buddy | self+blue+bot+orange+bot | 180 | 24 | 20 | +4 [+1, +8] | 28 / 21 | 0.392 | 1.000 | 14 / 12 / 60 | 0.668 (1.000) |
| GRU vs idle | self | 60 | 22 | 0 | +22 [+12, +32] | 13 / 0 | <0.001 | 0.002 | 8 / 0 / 20 | 0.008 (0.055) |
| transformer vs idle | self | 60 | 20 | 0 | +20 [+13, +28] | 12 / 0 | <0.001 | 0.003 | 6 / 0 / 20 | 0.031 (0.188) |
| memoryless boost vs idle | self | 60 | 0 | 0 | +0 [+0, +0] | 0 / 0 | 1.000 | 1.000 | 0 / 0 / 20 | 1.000 (1.000) |
| spot buddy vs idle | self | 60 | 10 | 0 | +10 [+10, +10] | 6 / 0 | 0.031 | 0.156 | 3 / 0 / 20 | 0.250 (1.000) |
