```
node tools/measure/night.ts
floors 360  solvable 100.0%  can be left alone 0 of 27 (search gave up on 0)
30 towers of 45: kinds of floor 60  different pictures 1240  same kind comes back after: median 37, soonest tenth 31  near-copies of one of the last 10 floors (under 15% different) 0.2%
expressive range: climb 0.46 ±0.28  built 0.15 ±0.11  kinds 4.95 ±2.30  secs 8.07 ±3.00  boxes filled 76
climber        floors p10/median/p90   minutes median   lamp under 25%   choices a minute   never ends   first under half on floor
first night    2 / 5 / 6               4.0              7.1%             3.4                0.0%         3
knows it       10 / 12 / 15            4.6              7.1%             8.2                0.0%         9
good           16 / 18 / 23            4.7              7.4%             12.5               0.0%         13
master         19 / 26 / 32            5.4              7.4%             15.6               0.0%         19
skill: the stronger of two neighbours gets higher in 99.7%, 96.9%, 91.7% of pairs (50% = luck)
floors by what is done with fireflies        never  always  when it pays
  first night                                4.0    3.9    4.1    
  knows it                                   12.3   12.1   12.4   
  good                                       17.8   18.3   18.5   
  master                                     23.6   25.6   25.9   
floors reached by where you begin (landing)    0      5      10     15
  knows it                                   12.4   11.8   12.3   15.9   
  good                                       18.5   18.4   17.7   18.3   
  master                                     25.9   26.3   23.1   21.9   
floors by first keepsake       clock   ticket  string  jar     lamp    shoes   matches soup    dare    
  knows it                     12.6    12.6    13.4*   12.1    13.3    11.6    12.5    11.7    9.4     
  good                         19.1    18.7    18.8    19.2    19.8*   18.0    18.3    17.4    19.0    
  master                       27.1*   26.1    24.8    26.8    26.8    26.5    25.0    22.8    26.4    
floors gained by taking it at a later landing with the lamp under 40%
  knows it                     14.4    14.4    14.4    14.5    15.0    14.2    14.9    16.1*   14.1    
  good                         19.8    19.7    19.8    20.2    20.5    19.6    20.4    22.4*   19.1    
  master                       26.1    26.0    25.8    26.3    27.0    26.0    26.8    29.3*   24.6    
expected time against solved time: median -5.9% off, worst tenth -23.4% and 14.2%;  fireflies on 59.2% of floors, cost 1.4s;  kinds in the box 65
most runs end on floor 6 (9.9%)   took 0s (0 floors solved now, 360 remembered)
```
