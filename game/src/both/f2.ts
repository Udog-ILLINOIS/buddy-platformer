// Floor 2: colours. Amber (o =) is only there for orange, blue glass (u) only for blue.
import type { Level } from "../sim.ts";
const L = (id: string, name: string, map: string[], o: Partial<Level> = {}): Level => ({ id, name, zone: 1, duo: "same", map, ...o });
const F = "########################", E = "#......................#";
const step = (x: number, w: number, y = 12, h = 3) => ({ x, y: y - h / 16, w, dx: 0, dy: 0, period: 60 });
export const ROOMS: Level[] = [
  L("f2-01", "Fall for it", [
    "########################",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#......................#",
    "#PQ....................#",
    "####uu###oo###oo###uu###",
    "####..###..###..###..###",
    "####..###..###.E###.E###",
    "####^^###^^#############",
    "########################",
    "########################",
    "########################",
  ]),
  // teach: a wall for one is an open way for the other; it holds blue until orange is at the hole, then one jump does both
  L("f2-02", "Not my wall", [F, E, E, E, E, E, E, E, E, E, "#..........u...........#", "#..P.Q.....u..........E#", "###############uu#######", "###############..#######"]),
  // each has to land on their own side; the amber stub is there for orange to lean on
  L("f2-03", "Sorting", [F, F, F, E, "#.......o..............#", "#.......o..P.Q.........#", "#.......########.......#", "#.......########.......#", "#...........#..........#", "#..........##.........##", "#..........E#.........E#", "#uuuuuuuuuuuooooooooooo#", E, E]),
  // two apart is right: one jump, each from firm floor over the other's colour
  L("f2-04", "Stripes", [F, E, E, E, E, E, E, E, E, E, E, "#.QP..................E#", "#####ooo##uuu##ooo######", "#####...##...##...######"]),
  // two rooms that overlap: only walking. All the way right, then back
  L("f2-05", "Two rooms", [F, F, F, F, F, F, F, F, "#....o.....u........o..#", "#....o.....u........o..#", "#....o.....u........o..#", "#..E.oPQ...uE.......o..#", F, F]),
  L("f2-06", "Leg up", [
    "########################",
    "#...........oo.........#",
    "#...........oo.........#",
    "#...........oo.........#",
    "#...........oo.........#",
    "#...........oo.......E.#",
    "#...........o*.#########",
    "#...........oo.#########",
    "#....oouuu.....#########",
    "#......uP..###.#########",
    "#.oo...uu..###E#########",
    "#........Q.#############",
    "########################",
    "########################",
  ], { plats: [step(14, 1, 11)] }),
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
