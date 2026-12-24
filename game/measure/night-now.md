```
node tools/measure/night.ts
floors 360  solvable 100.0%  can be left alone 0 of 31 (search gave up on 0)  solved by only calling your twin over 0 of 31
30 towers of 45: kinds of floor 78  different pictures 1129  same kind comes back after: median 31, soonest tenth 25  near-copies of one of the last 10 floors (under 15% different) 0.2%
expressive range: climb 0.47 ±0.26  built 0.15 ±0.10  kinds 5.29 ±2.17  secs 9.21 ±3.02  boxes filled 77
climber        floors p10/median/p90   minutes median   lamp under 25%   choices a minute   never ends   first under half on floor
first night    3 / 6 / 7               5.0              10.3%            3.3                0.0%         3
knows it       8 / 11 / 14             4.5              11.6%            7.3                0.0%         8
good           17 / 19 / 24            5.5              12.1%            11.1               0.0%         14
master         22 / 28 / 34            6.7              11.5%            14.0               0.0%         19
skill: the stronger of two neighbours gets higher in 99.3%, 99.3%, 91.6% of pairs (50% = luck)
floors by what is done with fireflies        never  always  when it pays
  first night                                5.1    5.3    5.1    
  knows it                                   10.8   10.9   11.1   
  good                                       18.6   19.3   19.5   
  master                                     25.9   27.3   27.5   
floors reached by where you begin (landing)    0      5      10     15
  knows it                                   11.1   11.7   13.4   16.6   
  good                                       19.5   20.1   18.5   19.1   
  master                                     27.5   27.9   24.3   21.9   
floors by first keepsake       clock   ticket  string  jar     lamp    shoes   matches soup    dare    
  knows it                     13.1    13.1    13.8    13.4    14.0*   12.4    13.9    12.4    9.2     
  good                         20.6    20.2    20.1    20.6    21.0*   19.8    20.5    18.4    19.4    
  master                       28.6*   27.7    26.3    27.7    28.4    28.1    26.7    23.8    27.2    
floors gained by taking it at a later landing with the lamp under three quarters
  knows it                     11.8    11.9    12.4    12.2    12.5    11.7    13.0    13.8*   11.1    
  good                         18.9    18.7    18.7    19.3    19.8    18.3    20.3    20.9*   16.4    
  master                       28.0    27.9    27.3    27.9    28.5    27.3    29.5    30.5*   24.5    
expected time against solved time: median -7.5% off, worst tenth -19.1% and 6.7%;  fireflies on 51.9% of floors, cost 1.5s;  kinds in the box 84
most runs end on floor 10 (7.8%)   took 15s (100 floors solved now, 260 remembered)
```
