// The lessons: the first time something new turns up, a small stage shows it, played by the twins themselves.
// Every one is a real little room, played by real key presses through the real world, so it can never show something that isn't so
// (test/lessons.test.ts plays them all). Blue is the one who speaks: "watch me".
import { World, parseMoves, LEFT, RIGHT, JUMP, DOWN, USE, WATCH, GO, type Level } from "./sim.ts";
import { Fb } from "./gfx.ts";
import { Scene, VW, VH, rich, richW, wrap, type HudKeys } from "./scene.ts";
import { INK, DIM, WARM, PAPER, board, ease, heading } from "./ui.ts";

/** One thing that is said, and the keys pressed meanwhile: as in parseMoves, and W [watch], G [go], <n> = time runs back n frames. */
type Step = [say: string, keys: string];
export interface Lesson { id: string; room: string; title: string; map: string[]; more?: Partial<Level>; steps: Step[]; good: (w: World) => boolean }

export const CW = 14, CH = 7;   // the stage, in tiles
const X0 = 5, Y0 = 4;           // where it stands in a room of the usual size
const SKY = "#............#", at = (w: World, c: number, r: number, who: 0 | 1) => { const b = who ? w.bud : w.man; return Math.floor((b.x + 5) / 16) - X0 === c && Math.floor((b.y + 7) / 16) - Y0 === r; };

export const LESSONS: Lesson[] = [
  { id: "watch", room: "Watch me", title: "watch me!",
    map: [SKY.replaceAll(".", "#"), SKY, SKY, "#.........A..#", "#.........A..#", "#.P...a...A.E#", "##############"],
    steps: [["someone has to hold the button. press [watch]: \"watch me!\"", ".50 W1 .50"], ["your twin watches. now do the move yourself.", "R37 .40"], ["press [watch] again. now they know it.", "W1 .60 R46 .30"], ["press [go]: your twin does what you did, and the door opens.", "G1 .60 R42 .60"]], good: w => w.done && at(w, 6, 5, 1) },
  { id: "head", room: "Leg up", title: "up on their head",
    map: ["##############", SKY, "#..........E.#", "#.......######", "#.......######", "#.P.....######", "##############"],
    steps: [["too high for one jump.", ".30 R50 J20 .30"], ["press [watch] twice, and your twin comes to where you stand.", "W1 .20 W1 .50"], ["your twin's head is a step. jump up on it...", "JL12 L6 .24 JR22 R8 .30"], ["...and jump again from there.", "JR30 R40 .60"]], good: w => w.done },
  { id: "thin", room: "Up and over", title: "thin floors",
    map: ["##############", SKY, SKY, SKY, "#....----....#", "#......P.....#", "##############"],
    steps: [["jump up through a thin floor.", ".40 J24 .60"], ["press [down] to drop through it again.", "D4 .60"]], good: w => at(w, 7, 5, 0) },
  { id: "rewind", room: "Up and over", title: "nobody gets hurt",
    map: ["##############", SKY, SKY, "#.P..........#", "######..######", "######^^######", "##############"],
    steps: [["if you fall, your twin carries you back. it costs nothing.", ".40 R66 .70"], ["or hold [undo]: time runs back, for both of you.", "<150 .40"], ["[restart] starts the room again. your twin keeps what they know.", "R28 RJ24 R24 .60"]], good: w => at(w, 8, 3, 0) || w.man.x > (X0 + 8) * 16 },
  { id: "call", room: "Come up here", title: "come here!",
    map: ["##############", "#.......A....#", "#.......A....#", "#.P..a..A..E.#", "##############", "#.Q.##########", "##############"],
    steps: [["you hold the button, and your twin is far away.", ".40 R27 .40"], ["press [watch] twice, standing still. they come from anywhere.", "W1 .20 W1 .60"], ["now they hold it, and you can go.", "R80 .50"]], good: w => w.done && at(w, 5, 3, 1) },
  { id: "photo", room: "Come up here", title: "photos",
    map: ["##############", SKY, SKY, "#......*.....#", SKY, "#.P..........#", "##############"],
    steps: [["seven rooms have a photo of the two of you. touch it to take it.", ".50 R40 RJ26 R10 .60"], ["the small frame at the top right shows if a room has one. empty: it is still there. you never need one to go on.", ".240"]], good: w => w.got },
  { id: "double", room: "The top shelf", title: "jump together",
    map: ["##############", "#..........E.#", "#.......######", "#.......######", "#.......######", "#.....P.######", "##############"],
    steps: [["this is too high even from their head. show your twin a jump: [watch], [jump], [watch].", ".20 R24 .20 W1 .20 J24 .40 W1 .40"], ["stand on their head.", "JL12 L6 .24 JR22 R8 .30"], ["press [go]. they jump with you on top. up there, jump again!", "G1 .13 JR30 R40 .60"]], good: w => w.done },
  { id: "lamp", room: "Closing time", title: "long floors",
    map: ["##############", SKY, SKY, SKY, SKY, "#P....l......#", "##############"],
    steps: [["some floors are longer than the picture. when you have both stood at a lamp, it burns.", ".30 R40 .20 W1 .20 W1 .90"], ["from then on [restart] takes you back to that lamp, not to the door.", "R40 .120"]], good: w => w.lit === 1 },
  { id: "amber", room: "Amber", title: "amber glass",
    map: ["##############", SKY, SKY, "#P.......aa..#", "######ooo#####", "######...#####", "##############"],
    steps: [["amber glass holds only your twin. you fall through it.", ".30 R76 .40"], ["so show them the walk where you can walk it.", "LJ26 L62 .30 W1 .20 R41 .20 W1 .30"], ["call them to the edge: [watch] twice. then press [go].", "W1 .20 W1 .50 G1 .90"]], good: w => w.on("a") && w.man.y < (Y0 + 4) * 16 },
  { id: "blue", room: "Ferry", title: "blue glass",
    map: ["##############", "#......u.....#", "#......u.....#", "#......u.....#", "#......u.....#", "#.P....u..a..#", "##############"],
    steps: [["blue glass stops only you.", ".30 R56 .40"], ["your twin walks right through it.", "L46 .20 W1 .20 R44 .20 W1 .20 W1 .20 W1 .40 G1 .80"]], good: w => w.bud.x > (X0 + 8) * 16 && w.man.x < (X0 + 7) * 16 },
  { id: "ferry", room: "Ferry", title: "carry me",
    map: ["##############", SKY, SKY, "#P.........E.#", "#####oooo#####", "#####^^^^#####", "##############"],
    steps: [["show them a walk, and call them to the edge.", ".20 W1 .20 R33 .20 W1 .30 W1 .20 W1 .40"], ["jump on their head.", "J30 .20"], ["press [go], and they carry you across.", "G1 .60 G1 .50 JR20 R40 .60"]], good: w => w.done },
  { id: "robe", room: "Quick change", title: "wardrobes",
    map: ["##############", SKY, "#.h......a...#", "##############", SKY, "#.P....h.....#", "##############"],
    steps: [["in front of a wardrobe, press [down]: in at one, out at the other.", ".40 R46 .20 D4 .60"], ["your twin copies that too. show them...", "D4 .40 W1 .20 D4 .10 R68 .20 W1 .30"], ["...call them to a wardrobe, and press [go].", "L70 .20 D4 .30 W1 .20 W1 .40 G1 .110"]], good: w => at(w, 9, 2, 1) },
  { id: "keys", room: "Stage door", title: "they copy your keys",
    map: ["##############", SKY, SKY, SKY, SKY, "#.P..#.......#", "##############"],
    steps: [["a wall stops you. keep walking against it: that counts too.", ".30 W1 .20 R76 .20 W1 .30"], ["they copy the keys you press, not the way you went.", "RJ24 R26 .30 W1 .20 W1 .40"], ["with nothing in the way, they walk all of it.", "G1 .110"]], good: w => w.bud.x > (X0 + 11) * 16 },
  { id: "rotten", room: "Break a leg", title: "rotten boards",
    map: ["##############", SKY, SKY, "#.P..........#", "#####cccc#####", "#####....#####", "##############"],
    steps: [["rotten boards hold you for one walk across...", ".40 R84 .50"], ["...and then they break.", "L70 .60"]], good: w => w.man.y > (Y0 + 4) * 16 && w.man.y < (Y0 + 6) * 16 },
  { id: "wait", room: "Wait for me", title: "waiting counts",
    map: ["##############", SKY, SKY, SKY, SKY, "#.P..a....b..#", "##############"],
    steps: [["show them all of it in one go: walk, wait, walk.", ".30 W1 .20 R27 .90 R44 .20 W1 .30"], ["now they do it all, and wait just as long. a new lesson replaces the old one.", "L70 .20 W1 .20 W1 .30 G1 .210"]], good: w => at(w, 10, 5, 1) },
  { id: "lift", room: "Right on time", title: "now!",
    map: ["##############", SKY, SKY, "#P...........#", "#####...######", "#####...######", "#####^^^######"], more: { plats: [{ x: 5, y: 4, w: 3, dx: 0, dy: 1.6, period: 260 }] },
    steps: [["a lift goes up and down by itself.", ".20 W1 .20 R33 .20 W1 .20 W1 .20 W1 .20"], ["your twin knows the moves, not the moment. you choose it: press [go] when the lift is up.", ".20 G1 .80 G1 .60"]], good: w => w.bud.x > (X0 + 8) * 16 && w.bud.y < (Y0 + 4) * 16 },
  { id: "belt", room: "Wound up", title: "belts",
    map: ["##############", SKY, SKY, SKY, SKY, "#P...........#", "###>>>>>>>####"],
    steps: [["a belt carries whoever stands on it, even standing still.", ".30 R22 .170"], ["against it you are slower, with it faster. so are your twin's steps.", "L110 .40"]], good: w => w.man.x < (X0 + 4) * 16 },
  { id: "carry", room: "The cookie jar", title: "a step for them",
    map: ["##############", SKY, SKY, "#........##..#", "#........##..#", "#.P......##..#", "##############"],
    steps: [["show them a jump to the right.", ".20 W1 .20 RJ30 R4 .30 W1 .30"], ["call them, and stand where they will land.", "L10 .20 W1 .20 W1 .20 R36 .30"], ["press [go]: they hop onto your head. and once more: up they go.", "G1 .80 G1 .90"]], good: w => w.bud.y < (Y0 + 3) * 16 },
  { id: "wind", room: "Let go", title: "wind",
    map: ["##############", "#.....xx.....#", "#.....xx...E.#", "#.....xx######", "#.....xx######", "#.P.a.xx######", "##############"],
    steps: [["some wind blows only while somebody holds its button.", ".30 R19 .60"], ["let your twin hold it.", "W1 .20 W1 .50"], ["the wind lifts you, and keeps you up as long as it blows.", "R28 .60 R90 .50"]], good: w => w.done && at(w, 4, 5, 1) },
  { id: "ice", room: "First frost", title: "ice",
    map: ["##############", SKY, SKY, SKY, SKY, "#.P..........#", "####________##"],
    steps: [["on ice you go on sliding after you let go.", ".40 R36 .110"], ["so the same steps take your twin farther. the dotted line shows where they stop.", "L56 .90 W1 .20 R20 .80 W1 .30 L40 .80 W1 .20 W1 .120"]], good: w => w.tape.length > 10 },
  { id: "linger", room: "Gusts", title: "wind that lingers",
    map: ["##############", "#.....xx.....#", "#.....xx...E.#", "#.....xx######", "#.....xx######", "#.P.a.xx######", "##############"], more: { linger: 90 },
    steps: [["these buttons work a moment longer than you stand on them. be quick!", ".40 R52 .30 R90 .60"]], good: w => w.done },
  { id: "mirror", room: "The other way round", title: "mirrors",
    map: ["##############", SKY, SKY, SKY, SKY, "#..a..mP.....#", "##############"],
    steps: [["show them something in front of a mirror.", ".30 W1 .20 R39 .20 W1 .30"], ["call them back to the mirror, and press [go]: they do it the other way round.", "L39 .20 W1 .20 W1 .40 R20 .20 G1 .80"]], good: w => at(w, 3, 5, 1) },
  { id: "both", room: "The copying game", title: "both at once",
    map: ["##############", "##############", "####A#########", "#...A........#", "#...A........#", "#.E.A..mP.aaa#", "##############"],
    steps: [["show them a walk. against a shut door counts too.", ".30 W1 .20 L90 .20 W1 .30"], ["call them to the mirror.", "R14 .20 W1 .20 W1 .40"], ["press [go], and walk yourself: you go left, they go right.", "G1 .16 L90 .60"]], good: w => w.done && w.bud.x > (X0 + 9) * 16 },
  { id: "scales", room: "Both of us", title: "the scales",
    map: ["##############", SKY, SKY, SKY, SKY, "#.P..........#", "##############"], more: { plats: [{ x: 4, y: 4.5, w: 2, dx: 0, dy: 1, period: 0, pan: 1 }, { x: 8, y: 4.5, w: 2, dx: 0, dy: 1, period: 0, pan: 0 }] },
    steps: [["two pans on one rope: the heavier one sinks, the other one goes up.", ".40 RJ20 R4 .90"], ["your twin can keep one down...", "W1 .20 W1 .40 R40 .40"], ["...so that the other one hangs high for you. it only sinks once you stand on it, so be quick.", "L4 .10 J26 L10 .90"]], good: w => w.bud.on === 100 },
  { id: "lead", room: "It used to be here", title: "now they show you",
    map: ["##############", "#............#", "#.P..a.......#", "##############", "#.Q..........#", "#####111######", "#####^^^######"], more: { lead: ".10 R70" },
    steps: [["they remember this part. you don't have to show them: just press [go].", ".30 R27 .40"], ["the dashed floor is only there while someone holds its button.", "G1 .110"]], good: w => w.bud.x > (X0 + 8) * 16 },
  { id: "called", room: "After you", title: "lifts that wait",
    map: ["##############", SKY, "#..........E.#", "#.......######", "#.P.a...######", "##############", "##############"], more: { plats: [{ x: 6, y: 4.5, w: 2, dx: 0, dy: -1.5, period: 160, sig: "a" }] },
    steps: [["this lift goes up only while its button is held.", ".30 R19 .30 W1 .20 W1 .60"], ["leave your twin on the button, and ride.", "RJ14 R20 .90 R60 .50"]], good: w => w.done },
  { id: "step", room: "Keep up", title: "keep up!",
    map: ["##############", SKY, SKY, "#.P..........#", "#####jjjj#####", "#####....#####", "#####^^^^#####"], more: { lead: ".10 R84" },
    steps: [["this floor is there for you only where your twin has just been.", ".40 G1 .30"], ["so press [go], and stay close behind them.", "R84 .60"]], good: w => w.man.x > (X0 + 9) * 16 && w.man.y < (Y0 + 4) * 16 },
  { id: "wave", room: "", title: "hello",
    map: ["##############", SKY, SKY, SKY, SKY, "#....P.......#", "##############"],
    steps: [["press [use] to wave. close to your twin it is a pat on the hood. they like that.", ".40 U2 .90"]], good: w => w.man.ground },
];
/** The lessons that open a room, in order. */
export const lessonsOf = (room: string) => LESSONS.filter(l => l.room === room);

const wide = (map: string[]) => Array.from({ length: 14 }, (_, r) => "#".repeat(X0) + (map[r - Y0] ?? "#".repeat(CW)) + "#".repeat(24 - X0 - CW));
/** Which keys are down at each frame, or -1: back in time; and which step it belongs to. */
function reel(l: Lesson): { k: number; n: number }[] {
  const T: Record<string, number> = { W: WATCH, G: GO };
  return l.steps.flatMap(([, s], n) => s.split(/\s+/).flatMap(q => q[0] === "<" ? Array(+q.slice(1)).fill(-1) : T[q[0]] ? Array(+q.slice(1)).fill(T[q[0]]) : parseMoves(q)).map(k => ({ k, n })));
}

/** One lesson being shown, over and over. */
export class Stage {
  l: Lesson; w!: World; scene = new Scene(); i = 0; t = 0; lit: Record<string, number> = {}; private film: { k: number; n: number }[]; private past: World[] = []; rest = 0;
  constructor(l: Lesson, zone: number) { this.l = l; this.film = reel(l); this.level = { id: "", name: "", zone, map: wide(l.map), ...l.more, plats: l.more?.plats?.map(p => ({ ...p, x: p.x + X0, y: p.y + Y0 })) }; this.again(); }
  private level: Level;
  private again() { this.w = new World(this.level); this.scene.enter(this.w); this.scene.chatty = true; this.scene.edge = [X0 * 16 + 2, (X0 + CW) * 16 - 2]; this.i = 0; this.rest = 0; this.past = []; this.lit = {}; }
  get over() { return this.i >= this.film.length || this.w.done; }
  /** What is being said now. After the last move the last words stay. */
  get step() { return this.over ? this.l.steps.length - 1 : this.film[this.i].n; }
  tick() {
    this.t++; for (const k in this.lit) this.lit[k]--;
    if (this.over) { if (++this.rest > 110) this.again(); else { this.w.ev = []; if (!this.w.done) this.w.step(0); this.scene.tick(); } return; }
    const { k } = this.film[this.i++];
    if (k < 0) { this.lit.undo = 2; const p = this.past.pop(); if (p) { this.w = p; this.scene.rewound(p); } this.scene.t++; return; }
    this.past.push(this.w.clone()); if (this.past.length > 300) this.past.shift(); this.w.step(k); this.scene.tick();
    for (const [bit, key, n] of [[LEFT | RIGHT, "move", 2], [JUMP, "jump", 6], [DOWN, "down", 16], [USE, "use", 24], [WATCH, "watch", 24], [GO, "go", 24]] as const) if (k & bit) this.lit[key] = n;
  }
  /** The board with the stage on it. `foot`: what the keys do now. */
  draw(fb: Fb, keys: HudKeys, foot: string, count: string, open = 1) {
    const W = CW * 16, H = CH * 16, bw = W + 20, bh = 204, x = Math.round((VW - bw) / 2), y = Math.round((VH - bh) / 2 - (1 - ease(open)) * 20), sx = x + 10, sy = y + 24;
    fb.rect(0, 0, VW, VH, INK, 0.6 * ease(open)); board(fb, x, y, bw, bh); heading(fb, this.l.title, VW / 2, y + 7);
    this.scene.keys = keys; const f = this.scene.draw(), ox = X0 * 16, oy = Y0 * 16 - 4;
    for (let j = 0; j < H; j++) fb.p.set(f.p.subarray((oy + j) * VW + ox, (oy + j) * VW + ox + W), (sy + j) * fb.w + sx);
    fb.frame(sx - 1, sy - 1, W + 2, H + 2, INK);
    let kx = sx + 4; for (const k of ["move", "jump", "down", "watch", "go", "undo", "use"]) if (this.lit[k] > 0) { rich(fb, `[${k}]`, kx, sy + H - 12, keys); kx += richW(`[${k}]`, keys) + 3; }   // the keys that blue is pressing
    wrap(this.l.steps[this.step][0], W - 4, keys).forEach((s, i) => rich(fb, s, sx + 2, sy + H + 7 + i * 13, keys, PAPER));
    rich(fb, foot, x + bw - 10 - richW(foot, keys), y + bh - 13, keys, DIM); if (count) rich(fb, count, sx + 2, y + bh - 13, keys, WARM);
  }
}
