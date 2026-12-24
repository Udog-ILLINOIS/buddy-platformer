```
node tools/measure/night.ts
floors 360  solvable 100.0%  can be left alone 0 of 30 (search gave up on 0)  solved by only calling your twin over 0 of 30
30 towers of 45: kinds of floor 81  different pictures 1135  same kind comes back after: median 22, soonest tenth 12  near-copies of one of the last 10 floors (under 15% different) 0.3%
two towers, floors 1 to 15: the same kind on the same floor 18.0%, kinds in common 45.4%
climb 1, 2, 3, 4 of ten floors: a kind solved before 0.0% 0.0% 0.7% 2.5%, only ideas met before 5.3% 17.2% 50.0% 80.8%
expressive range: climb 0.38 ±0.26  built 0.14 ±0.11  kinds 4.74 ±2.12  secs 8.60 ±2.91  boxes filled 80
climber        floors p10/median/p90   minutes median   lamp under 25%   choices a minute   never ends   first under half on floor
first night    3 / 5 / 7               4.6              11.1%            3.1                0.0%         3
knows it       8 / 11 / 15             4.5              12.7%            7.1                0.0%         8
good           17 / 23 / 28            6.1              12.9%            11.0               0.0%         10
master         23 / 38 / 45            8.7              10.7%            13.7               21.8%        18
skill: the stronger of two neighbours gets higher in 99.1%, 96.9%, 90.8% of pairs (50% = luck)
floors by what is done with fireflies        never  always  when it pays
  first night                                4.5    4.8    4.8    
  knows it                                   10.1   10.9   11.1   
  good                                       18.0   22.0   22.5   
  master                                     28.2   36.3   37.1   
floors reached by where you begin (landing)    0      5      10     15
  knows it                                   11.1   11.7   13.9   16.8   
  good                                       22.5   22.7   20.8   20.0   
  master                                     37.1   36.0   30.2   23.4   
floors by first keepsake       clock   ticket  string  jar     lamp    shoes   matches soup    dare    
  knows it                     13.5    13.4    14.0    13.9    14.8*   12.5    14.3    12.4    9.2     
  good                         23.4    22.7    22.5    23.9    24.5*   22.7    23.3    20.0    22.2    
  master                       37.7    36.1    34.9    36.8    38.0*   36.1    35.3    30.3    35.4    
floors gained by taking it at a later landing with the lamp under three quarters
  knows it                     12.7    12.6    13.4    13.8    13.9    12.4    13.9    14.2*   11.3    
  good                         21.3    20.8    21.0    22.9    23.7*   20.3    23.3    21.8    16.5    
  master                       35.8    35.1    34.4    36.4    36.7    34.1    37.1*   35.1    28.8    
expected time against solved time: median -3.7% off, worst tenth -19.1% and 11.5%;  fireflies on 43.6% of floors, cost 1.5s;  kinds in the box 88
most runs end on floor 5 (7.8%)   took 1s (0 floors solved now, 360 remembered)
```
