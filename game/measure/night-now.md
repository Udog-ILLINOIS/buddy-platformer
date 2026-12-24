```
node tools/measure/night.ts
floors 360  solvable 100.0%  can be left alone 0 of 33 (search gave up on 0)  solved by only calling your twin over 0 of 33
30 towers of 45: kinds of floor 80  different pictures 1120  same kind comes back after: median 30, soonest tenth 29  near-copies of one of the last 10 floors (under 15% different) 0.1%
expressive range: climb 0.48 ±0.25  built 0.15 ±0.11  kinds 5.32 ±2.16  secs 9.16 ±3.03  boxes filled 74
climber        floors p10/median/p90   minutes median   lamp under 25%   choices a minute   never ends   first under half on floor
first night    3 / 6 / 7               5.0              10.3%            3.3                0.0%         3
knows it       8 / 11 / 14             4.6              11.5%            7.4                0.0%         8
good           17 / 19 / 23            5.4              12.0%            11.2               0.0%         14
master         22 / 28 / 34            6.5              12.2%            14.2               0.0%         19
skill: the stronger of two neighbours gets higher in 99.3%, 99.0%, 91.3% of pairs (50% = luck)
floors by what is done with fireflies        never  always  when it pays
  first night                                5.1    5.3    5.1    
  knows it                                   10.8   11.0   11.1   
  good                                       18.3   18.8   19.0   
  master                                     25.8   27.0   27.3   
floors reached by where you begin (landing)    0      5      10     15
  knows it                                   11.1   11.9   13.6   16.6   
  good                                       19.0   19.3   18.2   18.4   
  master                                     27.3   27.3   23.7   21.4   
floors by first keepsake       clock   ticket  string  jar     lamp    shoes   matches soup    dare    
  knows it                     13.2    13.2    14.2    13.4    14.3*   12.4    14.1    12.3    9.2     
  good                         20.0    19.6    19.6    19.9    20.6*   19.3    19.8    18.1    19.0    
  master                       28.7*   27.6    26.1    27.4    28.3    27.5    26.3    23.6    26.7    
floors gained by taking it at a later landing with the lamp under three quarters
  knows it                     11.8    11.9    12.3    12.1    12.5    11.7    13.0    14.0*   11.1    
  good                         18.8    18.6    18.7    18.9    19.7    18.3    20.0    20.4*   16.3    
  master                       27.2    27.0    26.3    27.1    27.6    26.5    28.5    29.8*   23.6    
expected time against solved time: median -8.2% off, worst tenth -19.1% and 7.2%;  fireflies on 51.9% of floors, cost 1.5s;  kinds in the box 83
most runs end on floor 20 (9.4%)   took 41s (181 floors solved now, 179 remembered)
```
