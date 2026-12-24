```
node tools/measure/night.ts
floors 360  solvable 100.0%  can be left alone 0 of 39 (search gave up on 0)  solved by only calling your twin over 0 of 39
30 towers of 45: kinds of floor 78  different pictures 1139  same kind comes back after: median 24, soonest tenth 18  near-copies of one of the last 10 floors (under 15% different) 0.1%
expressive range: climb 0.40 ±0.27  built 0.14 ±0.11  kinds 5.10 ±2.14  secs 8.80 ±2.93  boxes filled 74
climber        floors p10/median/p90   minutes median   lamp under 25%   choices a minute   never ends   first under half on floor
first night    3 / 6 / 7               4.9              10.3%            3.3                0.0%         3
knows it       8 / 12 / 14             4.6              11.7%            7.0                0.0%         8
good           17 / 23 / 26            6.1              12.4%            11.0               0.0%         13
master         24 / 29 / 39            6.8              11.8%            14.0               1.8%         20
skill: the stronger of two neighbours gets higher in 98.7%, 99.0%, 91.2% of pairs (50% = luck)
floors by what is done with fireflies        never  always  when it pays
  first night                                5.1    5.3    5.1    
  knows it                                   11.3   11.2   11.4   
  good                                       20.1   20.7   21.1   
  master                                     29.2   30.1   30.7   
floors reached by where you begin (landing)    0      5      10     15
  knows it                                   11.4   12.2   14.2   16.6   
  good                                       21.1   22.1   19.9   20.0   
  master                                     30.7   30.6   25.9   22.8   
floors by first keepsake       clock   ticket  string  jar     lamp    shoes   matches soup    dare    
  knows it                     13.6    13.5    14.1    13.4    14.3*   12.8    14.1    12.6    9.3     
  good                         21.7    21.2    21.1    21.5    22.1*   21.2    21.6    19.5    20.7    
  master                       30.5    29.4    28.3    30.3    30.7*   30.4    28.8    25.7    30.0    
floors gained by taking it at a later landing with the lamp under three quarters
  knows it                     12.4    12.4    12.8    12.5    12.9    12.1    13.4    14.4*   11.3    
  good                         20.3    19.9    19.9    20.4    21.5    19.7    22.0*   21.8    16.7    
  master                       30.3    30.1    29.7    30.8    30.9    29.8    31.7    32.7*   26.4    
expected time against solved time: median -6.0% off, worst tenth -19.7% and 12.7%;  fireflies on 48.9% of floors, cost 1.5s;  kinds in the box 89
most runs end on floor 25 (9.5%)   took 4s (50 floors solved now, 310 remembered)
```
