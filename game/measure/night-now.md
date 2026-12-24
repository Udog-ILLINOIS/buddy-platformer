```
node tools/measure/night.ts
floors 360  solvable 100.0%  can be left alone 0 of 36 (search gave up on 0)  solved by only calling your twin over 0 of 36
30 towers of 45: kinds of floor 94  different pictures 1090  same kind comes back after: median 20, soonest tenth 18  near-copies of one of the last 10 floors (under 15% different) 0.1%
two towers, floors 1 to 15: the same kind on the same floor 18.0%, kinds in common 45.6%
climb 1, 2, 3, 4 of ten floors: a kind solved before 0.0% 0.0% 0.8% 15.7%, only ideas met before 2.0% 15.8% 52.0% 58.0%
expressive range: climb 0.39 ±0.26  built 0.16 ±0.11  kinds 4.90 ±1.89  secs 8.45 ±2.83  boxes filled 77
climber        floors p10/median/p90   minutes median   lamp under 25%   choices a minute   never ends   first under half on floor
first night    3 / 5 / 7               4.8              11.4%            3.4                0.0%         4
knows it       8 / 9 / 14              3.7              13.2%            7.6                0.0%         8
good           18 / 24 / 33            7.0              14.0%            11.3               0.0%         10
master         33 / 39 / 45            9.4              11.5%            14.2               14.8%        17
skill: the stronger of two neighbours gets higher in 99.2%, 99.1%, 95.6% of pairs (50% = luck)
floors by what is done with fireflies        never  always  when it pays
  first night                                4.9    5.1    5.1    
  knows it                                   9.1    9.7    10.3   
  good                                       18.2   25.0   25.6   
  master                                     26.6   38.3   39.6   
floors reached by where you begin (landing)    0      5      10     15
  knows it                                   10.3   9.9    12.4   16.0   
  good                                       25.6   19.2   16.3   17.6   
  master                                     39.6   37.4   27.0   19.4   
floors by first keepsake       clock   ticket  string  jar     lamp    shoes   matches soup    dare    
  knows it                     12.3    12.2    12.3    12.7    12.8    11.3    13.9*   11.3    9.3     
  good                         24.9    23.3    20.5    23.3    25.1    22.7    25.4*   18.7    21.9    
  master                       39.5    39.1    38.9    38.9    38.0    39.0    39.9*   36.6    38.2    
floors gained by taking it at a later landing with the lamp under three quarters
  knows it                     16.9    16.8    16.8    17.0    17.1    16.8    17.4*   17.2    15.7    
  good                         24.3    25.3    24.9    25.3    25.8    24.4    27.8*   25.5    20.9    
  master                       40.1    38.7    38.6    40.1    39.0    40.1    40.9*   39.7    36.6    
expected time against solved time: median -1.2% off, worst tenth -18.6% and 9.5%;  fireflies on 69.7% of floors, cost 1.6s;  kinds in the box 102
most runs end on floor 10 (11.3%)   took 17s (49 floors solved now, 311 remembered)
```
