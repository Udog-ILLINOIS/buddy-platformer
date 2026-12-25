// Floor 5: the ground isn't the same for both. Belts first, then rotten boards, then ice, then all of it.
import type { Level } from "../sim.ts";
const L = (id: string, name: string, map: string[], o: Partial<Level> = {}): Level => ({ id, name, zone: 4, duo: "same", map, ...o });
const W = "########################", O = "#......................#";
export const ROOMS: Level[] = [
  // Teaches the belt: it carries blue back to the button by itself. Running at the gate with left held shuts it: let go in front of it, go through when it opens, let go again. Star: a hop out over the spikes while orange leans on the wall.
  L("f5-01", "Boomerang", [
    "########################",
    "########################",
    "####......A............#",
    "####......A............#",
    "####...E..A..Q.........#",
    "########################",
    "########################",
    "#......................#",
    "#......................#",
    "#......................#",
    "#........*.............#",
    "#...............P.a..E.#",
    "#^^^^^^^^^>>>>>>>>######",
    "########################",
  ]),
  // A belt only pulls at feet: walking parts them, jumping keeps them together.
  L("f5-02", "Hop along", [W, O, O, O, O, "#..Q...........E.......#", "#####<<<<<<<<###########", W, O, O, O, "#..P...........E.......#", "########..#########^^^^#", "########..##############"]),
  // Boards hold for half a second: close up at the wall first. The low ceiling stops anyone jumping across.
  L("f5-03", "Stick together", [W, W, W, W, W, W, "####.....#####...#######", "####Q...P.......E#######", "#########cccc###########", ...Array(5).fill("#########....###########")]),
  // Too far apart to share the boards: one jump has to serve blue's gap and the hole blue left for orange.
  L("f5-04", "Mind the gap", [W, W, W, W, O, O, O, "#Q......P.............E#", "##########cc#####..#####", "##########..#####..#####", "##########..#####..#####", "##########..#####..#####", "##########..#####..#####", "##########..#####..#####"]),
  // Blue breaks the floor, lands on orange, and one jump swaps them: each colour wall stops one lane. Then the same with the parts reversed. Star: blue goes back over the blue step before the last run.
  L("f5-05", "Trading places", [
    "########################",
    "########################",
    "########################",
    "########################",
    "#........u.......o.....#",
    "#........u..*....o.....#",
    "#........u.......o.....#",
    "#........u.......o.....#",
    "#........u.uu....o.....#",
    "#..P.....u.......o....E#",
    "#######cc######cc#######",
    "#Q.......o.......u....E#",
    "########################",
    "########################",
  ]),
  // Ice, safely: let go together, stop apart.
  L("f5-06", "Let go", [W, O, "#............*.........#", O, O, "#..Q...........E.......#", "#######__________^^^^^^#", W, O, O, O, "#..P........E..........#", "##############^^^^^^^^^#", W]),
  // Let go early and blue slides on to the button; that lifts orange, and orange holds the gate for blue. Too far: come back and try again. Star: lean out from the top of the lift.
  L("f5-07", "Curling", [
    "########################",
    "#......................#",
    "#......*...............#",
    "#...........bbbbbb....E#",
    "#.........##############",
    "#.........##############",
    "#.........##############",
    "#..Q......##############",
    "########################",
    "#...............B......#",
    "#...............B......#",
    "#..P.......aa...B.....E#",
    "#######___________######",
    "########################",
  ], { plats: [{ x: 7, y: 7.8125, w: 3, dx: 0, dy: -3.8125, period: 120, sig: "a" }] }),
  // Now falling is the way, but only for the one who can stand on amber.
  L("f5-08", "Trapdoor", [W, W, "#...............o.######", "#...............o.######", "#.Q.#P..........o.E#####", "########ccccc###########", ...Array(5).fill("#..............#########"), "#.............E#########", "#oooooooooooooo#########", "#..............#########"]),
  // Orange bangs its head on the lid until blue breaks it. Under the solid edge nobody gets out: a tap left, then right. The lid stays gone (gap). Star: fly out to the left first.
  L("f5-09", "Jack in the box", [
    "########################",
    "#......................#",
    "#......................#",
    "#......................#",
    "#.......*..............#",
    "#.....................E#",
    "#..............#########",
    "#..............#########",
    "#..P...........#########",
    "#########ccccc##########",
    "#########.....Q#########",
    "#########SSSSSS#########",
    "########################",
    "########################",
  ], { gap: 3000 }),
  // Blue may rest only between the boards; orange needs that rest.
  L("f5-10", "Rest stop", [W, W, W, W, W, "#############...QE######", "#############^>>>#######", W, W, W, W, "#######E......P#########", "########cc##cc##########", "########..##..##########"]),
  // Carried apart: each jump over one gap drags the other one back.
  L("f5-11", "Tug of war", [W, W, W, W, W, "##.........##.........##", "##.........##.........##", "##.........##.........##", "##E.......Q##P.......E##", "###<<<<..<<##>>..>>>>###", "#######..######..#######", "#######..######..#######", "#######..######..#######", "#######..######..#######"]),
  // Boomerang twice: blue's belt opens the gate for orange, orange falls through the boards and its belt opens the gate for blue. Hands off brings orange home. Star: let blue in first; the shut gate keeps blue off the spikes while orange runs right.
  L("f5-12", "All at once", [
    "########################",
    "####......A............#",
    "####......A............#",
    "####......A...Q........#",
    "####cc#####_______######",
    "####...................#",
    "####...................#",
    "####.....Eb.........*..#",
    "####>>>>>>##############",
    "#......B...............#",
    "#......B...............#",
    "#E.....B........P.a....#",
    "########__^^>>>>>>######",
    "########################",
  ]),
];
