| Comparison (A vs B) | Modes | Pairs | A % | B % | Diff (pp) [95% CI] | A only / B only | McNemar p | Holm p | Cells A>B / B>A / all | Cell-level p (Holm) |
|---|---|---:|---:|---:|---|---:|---:|---:|---:|---:|
| memory: GRU vs memoryless boost | self+blue+bot+orange+bot | 180 | 24 | 3 | +21 [+17, +24] | 42 / 5 | <0.001 | <0.001 | 21 / 2 / 60 | <0.001 (0.001) |
| architecture: GRU vs transformer | self+blue+bot+orange+bot | 117 | 22 | 16 | +6 [-6, +18] | 19 / 12 | 0.281 | 0.843 | 9 / 5 / 42 | 0.478 (1.000) |
| representation: skill (GRU) vs spot buddy | self+blue+bot+orange+bot | 180 | 24 | 20 | +4 [+1, +8] | 28 / 21 | 0.392 | 0.843 | 14 / 12 / 60 | 0.659 (1.000) |
| GRU vs idle | self | 60 | 22 | 0 | +22 [+10, +32] | 13 / 0 | <0.001 | 0.001 | 8 / 0 / 20 | 0.008 (0.047) |
| transformer vs idle | self | 60 | 20 | 0 | +20 [+13, +28] | 12 / 0 | <0.001 | 0.002 | 6 / 0 / 20 | 0.031 (0.156) |
| memoryless boost vs idle | self | 60 | 0 | 0 | +0 [+0, +0] | 0 / 0 | 1.000 | 1.000 | 0 / 0 / 20 | 1.000 (1.000) |
| spot buddy vs idle | self | 60 | 10 | 0 | +10 [+10, +10] | 6 / 0 | 0.031 | 0.125 | 3 / 0 / 20 | 0.250 (1.000) |
