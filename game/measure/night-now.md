```
node tools/measure/night.ts
floors 360  solvable 100.0%  can be left alone 0 of 33 (search gave up on 0)  solved by only calling your twin over 0 of 33
30 towers of 45: kinds of floor 82  different pictures 1143  same kind comes back after: median 25, soonest tenth 15  near-copies of one of the last 10 floors (under 15% different) 0.1%
two towers, floors 1 to 15: the same kind on the same floor 17.9%, kinds in common 44.0%
climb 1, 2, 3, 4 of ten floors: a kind solved before 0.0% 0.0% 0.0% 1.7%, only ideas met before 5.3% 27.3% 57.8% 70.8%
expressive range: climb 0.41 ±0.26  built 0.15 ±0.11  kinds 4.87 ±2.08  secs 8.78 ±2.94  boxes filled 79
climber        floors p10/median/p90   minutes median   lamp under 25%   choices a minute   never ends   first under half on floor
first night    3 / 5 / 7               4.6              11.0%            3.1                0.0%         3
knows it       8 / 11 / 14             4.4              12.4%            7.1                0.0%         8
good           17 / 23 / 28            6.2              12.9%            11.1               0.0%         10
master         23 / 37 / 45            8.4              10.1%            13.8               17.8%        18
skill: the stronger of two neighbours gets higher in 98.5%, 97.0%, 89.4% of pairs (50% = luck)
floors by what is done with fireflies        never  always  when it pays
  first night                                4.5    4.8    4.8    
  knows it                                   10.0   10.6   10.9   
  good                                       17.1   21.4   22.0   
  master                                     27.2   34.4   34.9   
floors reached by where you begin (landing)    0      5      10     15
  knows it                                   10.9   11.7   13.7   16.9   
  good                                       22.0   22.4   20.1   19.4   
  master                                     34.9   34.5   28.9   23.4   
floors by first keepsake       clock   ticket  string  jar     lamp    shoes   matches soup    dare    
  knows it                     13.3    13.2    14.1    13.9    14.9*   12.4    14.3    12.3    8.9     
  good                         22.8    22.1    22.2    23.7    24.2*   21.6    22.8    19.5    21.8    
  master                       35.7    34.2    32.7    35.1    36.4*   34.8    34.1    28.9    34.1    
floors gained by taking it at a later landing with the lamp under three quarters
  knows it                     12.8    12.7    13.3    14.1*   13.7    12.3    13.7    14.0    11.2    
  good                         21.2    20.6    20.9    22.7    23.3*   19.6    23.0    21.5    16.3    
  master                       35.2    33.9    33.6    35.1    35.4    33.2    36.1*   34.0    28.1    
expected time against solved time: median -4.4% off, worst tenth -18.3% and 10.7%;  fireflies on 45.3% of floors, cost 1.5s;  kinds in the box 88
most runs end on floor 10 (8.5%)   took 1s (0 floors solved now, 360 remembered)
```
