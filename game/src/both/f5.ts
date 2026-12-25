// Floor 5: the ground isn't the same for both. Belts first, then rotten boards, then ice, then all of it.
import type { Level } from "../sim.ts";
const L = (id: string, name: string, map: string[]): Level => ({ id, name, zone: 4, duo: "same", map });
const W = "########################", O = "#......................#";
export const ROOMS: Level[] = [
  // The belts do the work. Any step walks one of them into the spikes: the first thing you do is wrong, doing nothing is right.
  L("f5-01", "Hands off", [W, O, O, O, "#.............*........#", "#......E....Q..........#", "########<<<<<<^^^^^^^^^#", W, O, O, O, "#..........P....E......#", "#^^^^^^^^^>>>>>>########", W]),
  // A belt only pulls at feet: walking parts them, jumping keeps them together.
  L("f5-02", "Hop along", [W, O, O, O, O, "#..Q...........E.......#", "#####<<<<<<<<###########", W, O, O, O, "#..P...........E.......#", "########..#########^^^^#", "########..##############"]),
  // Boards hold for half a second: close up at the wall first. The low ceiling stops anyone jumping across.
  L("f5-03", "Stick together", [W, W, W, W, W, W, "####.....#####...#######", "####Q...P.......E#######", "#########cccc###########", ...Array(5).fill("#########....###########")]),
  // Too far apart to share the boards: one jump has to serve blue's gap and the hole blue left for orange.
  L("f5-04", "Mind the gap", [W, W, W, W, O, O, O, "#Q......P.............E#", "##########cc#####..#####", "##########..#####..#####", "##########..#####..#####", "##########..#####..#####", "##########..#####..#####", "##########..#####..#####"]),
  // Blue can only wait for the boards to give way; orange can't wait.
  L("f5-05", "Treadmill", [W, W, W, W, W, "###P####################", "###c####################", "###.###......EQ.....####", "###.###^^^>>>>>>>^^^####", "###c####################", "###.####################", "###E####################", W, W]),
  // Ice, safely: let go together, stop apart.
  L("f5-06", "Let go", [W, O, "#............*.........#", O, O, "#..Q...........E.......#", "#######__________^^^^^^#", W, O, O, O, "#..P........E..........#", "##############^^^^^^^^^#", W]),
  // Small steps move blue and hardly move the one on ice.
  L("f5-07", "Tiptoe", [W, O, O, O, O, "#.......Q.E............#", "#^^^^^_________^^^^^^^^#", W, "#.............##########", "#.............##########", "#.............##########", "#...*...P....E##########", W, W]),
  // Now falling is the way, but only for the one who can stand on amber.
  L("f5-08", "Trapdoor", [W, W, "#...............o.######", "#...............o.######", "#.Q.#P..........o.E#####", "########ccccc###########", ...Array(5).fill("#..............#########"), "#.............E#########", "#oooooooooooooo#########", "#..............#########"]),
  // The floor gives way onto a spring. They come up at different moments and leave in different directions.
  L("f5-09", "Fall up", [W, "######################.#", "######################Q#", "######################c#", "#........*########.....#", "#.........########.....#", "#...E.....########E....#", "#.####################.#", "#.####################.#", "#.####################.#", "#P####################.#", "#c####################.#", "#S####################S#", W]),
  // Blue may rest only between the boards; orange needs that rest.
  L("f5-10", "Rest stop", [W, W, W, W, W, "#############...QE######", "#############^>>>#######", W, W, W, W, "#######E......P#########", "########cc##cc##########", "########..##..##########"]),
  // Carried apart: each jump over one gap drags the other one back.
  L("f5-11", "Tug of war", [W, W, W, W, W, "##.........##.........##", "##.........##.........##", "##.........##.........##", "##E.......Q##P.......E##", "###<<<<..<<##>>..>>>>###", "#######..######..#######", "#######..######..#######", "#######..######..#######", "#######..######..#######"]),
  // Belt, boards, ice: wait for a run-up, don't stop on the boards, stop on the ice.
  L("f5-12", "All at once", [W, W, W, O, O, "#....Q...E.............#", "#<<<<<_________^^^^^^^^#", W, "#.............##########", "#.............##########", "#*..P........E##########", "######cccc##############", "######....##############", "######....##############"]),
];
