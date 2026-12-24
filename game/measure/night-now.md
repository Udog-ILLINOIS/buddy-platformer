```
node tools/measure/night.ts
floors 360  solvable 100.0%  can be left alone 0 of 40 (search gave up on 0)  solved by only calling your twin over 0 of 40
30 towers of 45: kinds of floor 86  different pictures 1129  same kind comes back after: median 20, soonest tenth 19  near-copies of one of the last 10 floors (under 15% different) 0.1%
two towers, floors 1 to 15: the same kind on the same floor 17.3%, kinds in common 42.8%
climb 1, 2, 3, 4 of ten floors: a kind solved before 0.0% 0.0% 0.0% 14.2%, only ideas met before 2.5% 23.2% 62.3% 65.2%
expressive range: climb 0.40 ±0.26  built 0.15 ±0.11  kinds 4.98 ±2.05  secs 8.67 ±2.90  boxes filled 75
climber        floors p10/median/p90   minutes median   lamp under 25%   choices a minute   never ends   first under half on floor
first night    3 / 5 / 7               4.9              11.3%            3.4                0.0%         4
knows it       8 / 9 / 14              3.6              13.7%            7.6                0.0%         8
good           18 / 28 / 34            8.1              13.8%            11.2               0.0%         10
master         34 / 39 / 44            9.5              12.0%            14.0               6.8%         17
skill: the stronger of two neighbours gets higher in 98.9%, 98.8%, 95.2% of pairs (50% = luck)
floors by what is done with fireflies        never  always  when it pays
  first night                                4.9    5.1    5.1    
  knows it                                   8.7    8.9    9.7    
  good                                       18.1   25.4   26.1   
  master                                     25.7   38.5   38.9   
floors reached by where you begin (landing)    0      5      10     15
  knows it                                   9.7    9.7    12.3   16.0   
  good                                       26.1   19.2   16.3   17.4   
  master                                     38.9   39.5   28.7   19.6   
floors by first keepsake       clock   ticket  string  jar     lamp    shoes   matches soup    dare    
  knows it                     11.7    11.6    11.8    12.3    12.9    10.9    13.7*   10.8    8.8     
  good                         26.0    24.6    22.3    25.4    25.6    24.4    26.7*   20.4    22.6    
  master                       39.4    39.3    39.3    39.3    39.5    39.1    40.2*   38.7    38.8    
floors gained by taking it at a later landing with the lamp under three quarters
  knows it                     17.3    17.2    17.1    17.3    17.3    17.1    18.1*   17.6    15.8    
  good                         26.0    26.3    26.3    26.7    26.9    25.8    28.8*   26.6    21.2    
  master                       40.0    40.1    40.0    40.0    40.0    40.0    41.7*   40.1    36.7    
expected time against solved time: median -2.3% off, worst tenth -18.6% and 10.8%;  fireflies on 68.1% of floors, cost 1.5s;  kinds in the box 96
most runs end on floor 10 (11.8%)   took 16s (84 floors solved now, 276 remembered)
```
