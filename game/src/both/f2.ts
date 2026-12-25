// Floor 2: colours. Amber (o =) is only there for orange, blue glass (u) only for blue.
import type { Level } from "../sim.ts";
const L = (id: string, name: string, map: string[]): Level => ({ id, name, zone: 1, duo: "same", map });
const F = "########################", E = "#......................#";
export const ROOMS: Level[] = [
  // teach: a floor for one is air for the other
  L("f2-01", "Mind the floor", [F, E, E, E, E, E, "#.P.Q.................E#", "#######oooooooooooooooo#", E, E, E, E, "#.....................E#", F]),
  // teach: a wall for one is an open way for the other; it holds blue until orange is at the hole, then one jump does both
  L("f2-02", "Not my wall", [F, E, E, E, E, E, E, E, E, E, "#..........u...........#", "#..P.Q.....u..........E#", "###############uu#######", "###############..#######"]),
  // each has to land on their own side; the amber stub is there for orange to lean on
  L("f2-03", "Sorting", [F, F, F, E, "#.......o..............#", "#.......o..P.Q.........#", "#.......########.......#", "#.......########.......#", "#...........#..........#", "#..........##.........##", "#..........E#.........E#", "#uuuuuuuuuuuooooooooooo#", E, E]),
  // two apart is right: one jump, each from firm floor over the other's colour
  L("f2-04", "Stripes", [F, E, E, E, E, E, E, E, E, E, E, "#.Q...P...............E#", "#####ooo##uuu##ooo######", "#####...##...##...######"]),
  // two rooms that overlap: only walking. All the way right, then back
  L("f2-05", "Two rooms", [F, F, F, F, F, F, F, F, "#....o.....u........o..#", "#....o.....u........o..#", "#....o.....u........o..#", "#..E.oPQ...uE.......o..#", F, F]),
  // every ledge is half: a step to one side drops one of them and holds the other
  L("f2-06", "Half a shelf", [F, "#######..........#######", "#######....P.Q...#######", "#######uuuuuooooo#######", "#######..........#######", "#######..........#######", "#######ooooouuuuu#######", "#######..........#######", "#######..........#######", "#######uuuuuooooo#######", "#######..........#######", "#######..........#######", "#######E.........#######", F]),
  // every second step is yours: jump two high, in step
  L("f2-07", "Every other step", [F, E, E, E, E, "#.....................E#", "#.................oo####", "#...............uuu.####", "#............ooo....####", "#..........uuu......####", "#.......ooo.........####", "#PQ...uuu...........####", F, F]),
  // orange hops over the stone, blue walks through the tub
  L("f2-08", "The tub", [F, E, E, E, E, E, E, E, "#..P.Q................E#", "########...oooo...######", "########*.........######", "########uuuuuuuuuu######", "########..........######", "########..........######"]),
  // three high is too high, except from orange's head; the amber lid keeps orange down. Then orange has the way through the rock
  L("f2-09", "Step on it", [F, F, F, F, "#####..................#", "#####..................#", "#####..................#", "#####..................#", "#####.................E#", "#####....###############", "#####ooo.###############", "#####.QP.uuuuuuuuuuuuuE#", F, F]),
  // the amber wall shuts orange out below: orange goes upstairs, then one jump over two holes
  L("f2-10", "Upstairs", [F, E, E, E, E, E, E, "#*....................E#", "#======oooo...ooooooooo#", "#........o.............#", "#======..o.............#", "#.P.Q....o............E#", "#############...########", "#############...########"]),
  // one goes up while the other goes down
  L("f2-11", "Crossing", [F, E, E, "#P.....................#", "####...................#", "#.....................E#", "#.....uuu.........ooooo#", "#.........uuu.ooo......#", "#.........ooo.uuu.....E#", "#.....ooo.........uuuuu#", "#Q.....................#", "####...................#", E, E]),
  // all of it: stripes there, the wall and the tub on the way back
  L("f2-12", "There and back", [F, E, E, "#.Q..P.................#", "#####uu##oo##uu#####...#", "#####^^##^^##^^#####...#", "####################...#", E, E, "#E..............u......#", "########..oo..##########", "########......##########", "########uuuuuu##########", "########......##########"]),
];
