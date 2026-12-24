```
node tools/measure/night.ts
floors 360  solvable 100.0%  can be left alone 0 of 40 (search gave up on 0)  solved by only calling your twin over 0 of 40
30 towers of 45: kinds of floor 85  different pictures 1161  same kind comes back after: median 21, soonest tenth 12  near-copies of one of the last 10 floors (under 15% different) 0.1%
two towers, floors 1 to 15: the same kind on the same floor 14.1%, kinds in common 38.1%
expressive range: climb 0.43 ±0.26  built 0.15 ±0.11  kinds 5.17 ±2.20  secs 9.02 ±2.95  boxes filled 86
climber        floors p10/median/p90   minutes median   lamp under 25%   choices a minute   never ends   first under half on floor
first night    3 / 5 / 7               4.6              11.0%            3.2                0.0%         3
knows it       8 / 11 / 14             4.6              12.4%            7.3                0.0%         8
good           14 / 19 / 28            5.6              12.8%            11.2               0.0%         10
master         19 / 34 / 45            7.9              10.9%            13.9               11.0%        18
skill: the stronger of two neighbours gets higher in 99.2%, 96.3%, 86.1% of pairs (50% = luck)
floors by what is done with fireflies        never  always  when it pays
  first night                                4.5    4.8    4.8    
  knows it                                   9.6    10.7   10.8   
  good                                       16.4   20.2   20.7   
  master                                     25.5   32.0   32.5   
floors reached by where you begin (landing)    0      5      10     15
  knows it                                   10.8   11.6   13.3   16.6   
  good                                       20.7   21.0   19.1   19.0   
  master                                     32.5   32.8   26.9   23.8   
floors by first keepsake       clock   ticket  string  jar     lamp    shoes   matches soup    dare    
  knows it                     12.9    12.9    13.8    14.1    14.5*   12.0    13.9    12.0    9.2     
  good                         21.2    20.7    20.7    22.3    23.2*   20.5    21.7    18.6    20.6    
  master                       33.4    32.0    30.4    31.4    33.7*   32.1    31.9    26.7    31.8    
floors gained by taking it at a later landing with the lamp under three quarters
  knows it                     12.3    12.3    13.0    13.2    13.4    12.1    13.6    14.1*   11.3    
  good                         19.7    19.1    19.4    21.9*   21.7    18.4    21.2    20.2    15.4    
  master                       33.9    33.5    32.6    33.7    34.2    32.3    35.0*   33.2    26.1    
expected time against solved time: median -7.3% off, worst tenth -18.6% and 8.6%;  fireflies on 49.4% of floors, cost 1.5s;  kinds in the box 88
most runs end on floor 10 (7.9%)   took 36s (56 floors solved now, 304 remembered)
```
