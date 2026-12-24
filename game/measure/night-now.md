```
node tools/measure/night.ts
floors 360  solvable 100.0%  can be left alone 0 of 38 (search gave up on 0)  solved by only calling your twin over 0 of 38
30 towers of 45: kinds of floor 85  different pictures 1153  same kind comes back after: median 24, soonest tenth 15  near-copies of one of the last 10 floors (under 15% different) 0.1%
two towers, floors 1 to 15: the same kind on the same floor 18.1%, kinds in common 41.8%
climb 1, 2, 3, 4 of ten floors: a kind solved before 0.0% 5.0% 0.2% 2.8%, only ideas met before 3.0% 28.7% 62.8% 63.2%
expressive range: climb 0.41 ±0.25  built 0.15 ±0.11  kinds 5.19 ±2.10  secs 8.91 ±2.99  boxes filled 77
climber        floors p10/median/p90   minutes median   lamp under 25%   choices a minute   never ends   first under half on floor
first night    3 / 5 / 6               4.5              12.3%            3.3                0.0%         3
knows it       8 / 9 / 13              4.5              13.6%            7.3                0.0%         8
good           14 / 24 / 29            7.2              13.5%            11.1               0.0%         10
master         27 / 34 / 42            8.0              12.3%            13.9               1.5%         19
skill: the stronger of two neighbours gets higher in 99.7%, 97.6%, 87.4% of pairs (50% = luck)
floors by what is done with fireflies        never  always  when it pays
  first night                                4.4    4.4    4.4    
  knows it                                   8.7    10.1   10.2   
  good                                       13.6   23.3   23.4   
  master                                     20.3   32.6   33.2   
floors reached by where you begin (landing)    0      5      10     15
  knows it                                   10.2   9.1    12.3   16.0   
  good                                       23.4   18.0   15.7   17.3   
  master                                     33.2   32.0   23.9   18.6   
floors by first keepsake       clock   ticket  string  jar     lamp    shoes   matches soup    dare    
  knows it                     9.8     9.8     10.6    10.2    11.2    9.0     11.4*   9.0     7.7     
  good                         20.2    19.6    19.2    20.6    21.2*   19.6    20.9    16.3    13.5    
  master                       34.3    34.0    33.8    34.0    34.2    34.0    34.7*   30.5    29.1    
floors gained by taking it at a later landing with the lamp under three quarters
  knows it                     11.4    11.5    11.7    11.6    12.4    11.2    12.7    12.9*   10.8    
  good                         19.2    19.4    19.7    20.1    20.7    18.7    22.5*   20.5    16.6    
  master                       32.1    31.0    30.9    32.2    33.3    31.3    33.6*   32.4    25.4    
expected time against solved time: median -4.3% off, worst tenth -19.8% and 9.4%;  fireflies on 65.6% of floors, cost 1.5s;  kinds in the box 95
most runs end on floor 10 (8.0%)   took 23s (105 floors solved now, 255 remembered)
```
