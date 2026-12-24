```
node tools/measure/night.ts
floors 360  solvable 100.0%  can be left alone 0 of 32 (search gave up on 0)  solved by only calling your twin over 0 of 32
30 towers of 45: kinds of floor 85  different pictures 1164  same kind comes back after: median 25, soonest tenth 21  near-copies of one of the last 10 floors (under 15% different) 0.1%
two towers, floors 1 to 15: the same kind on the same floor 18.1%, kinds in common 41.8%
climb 1, 2, 3, 4 of ten floors: a kind solved before 0.0% 0.0% 0.0% 3.3%, only ideas met before 3.0% 28.3% 63.8% 62.5%
expressive range: climb 0.41 ±0.25  built 0.15 ±0.11  kinds 5.21 ±2.08  secs 8.91 ±2.98  boxes filled 76
climber        floors p10/median/p90   minutes median   lamp under 25%   choices a minute   never ends   first under half on floor
first night    3 / 5 / 7               4.6              11.7%            3.3                0.0%         3
knows it       7 / 9 / 13              3.7              13.3%            7.4                0.0%         8
good           18 / 24 / 32            7.2              12.6%            11.3               0.0%         10
master         29 / 38 / 44            9.2              12.4%            14.1               7.0%         18
skill: the stronger of two neighbours gets higher in 98.9%, 99.3%, 91.8% of pairs (50% = luck)
floors by what is done with fireflies        never  always  when it pays
  first night                                4.4    4.7    4.7    
  knows it                                   8.7    8.8    9.1    
  good                                       17.9   23.6   24.1   
  master                                     24.6   36.0   36.7   
floors reached by where you begin (landing)    0      5      10     15
  knows it                                   9.1    9.6    12.4   16.1   
  good                                       24.1   18.6   16.3   17.5   
  master                                     36.7   36.8   24.2   19.1   
floors by first keepsake       clock   ticket  string  jar     lamp    shoes   matches soup    dare    
  knows it                     12.3    12.1    12.1    12.2    13.3    10.9    13.8*   10.8    8.8     
  good                         25.0*   23.6    21.2    23.4    24.8    22.6    24.6    18.9    21.4    
  master                       37.8    37.9    37.7    37.6    37.6    37.3    38.6*   36.3    36.6    
floors gained by taking it at a later landing with the lamp under three quarters
  knows it                     NaN     NaN     NaN     NaN     NaN     NaN     NaN     NaN     NaN     
  good                         23.5    24.7    23.9    24.0    24.7    23.2    26.6*   24.5    20.7    
  master                       37.7    38.9    37.3    39.0    38.1    38.9    40.4*   38.5    32.7    
expected time against solved time: median -4.2% off, worst tenth -19.6% and 9.4%;  fireflies on 65.6% of floors, cost 1.5s;  kinds in the box 95
most runs end on floor 10 (14.4%)   took 1s (0 floors solved now, 360 remembered)
```
