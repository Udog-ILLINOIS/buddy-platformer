// The words that explain things. [watch], [go]... become the player's own keys.
//   COACH  what to press next, shown until the idea has landed (the first rooms of each new thing)
//   HINTS  asked for with the hint key, one at a time: first what stops you, last how to do it
import { GO, JUMP, LEFT, RIGHT, type World } from "./sim.ts";

export const HOW = [
  "your twin lost their memory. what you show them comes back.",
  "1.  press [watch]. they come to you and watch.",
  "2.  do the moves: walk, jump, anything.",
  "3.  press [watch] again to stop. now they know them.",
  "4.  press [go]. they do the same moves, starting where they stand.",
  "press [watch] twice, standing still, just to call them over.",
  "the dotted line shows where they will go.",
  "slipped? hold [undo] to rewind.",
  "stuck? [hint] gives a hint. [restart] resets the room.",
];

/** How often you jumped in the lesson they know. */
const jumps = (w: World) => w.tape.filter((k, i) => k & JUMP && !(w.tape[i - 1] & JUMP)).length;
/** Five tries, three falls, 35 seconds, or 15 without having shown anything (and then it goes on until the door): time to say more. Set on recorded sessions: of those who solve the room one in ten sees it, of those who are stuck three in four. */
const time = (w: World) => w.frame + w.before;
const stuck = (w: World) => time(w) > 2100 || w.loops > 4 || w.deaths > 2 || w.slow || time(w) > 900 && !w.tape.length;
/** Only called over, nothing shown yet, and they know the right thing already. */
const called = (w: World) => w.mode === "watch" && !w.rec.some(k => k);
/** Where the dotted line ends, worked out only when something moved. */
let endKey = "", endAt: { x: number; y: number } | undefined;
const endOf = (w: World) => { const k = `${w.level.id} ${Math.round(w.bud.x)} ${Math.round(w.bud.y)} ${Math.round(w.man.x)} ${Math.round(w.man.y)} ${w.tape.length}`; if (k !== endKey) { endKey = k; endAt = w.preview().at(-1); } return endAt; };
/** Wait for me: where would they have to stand for what they know to go over red, green and yellow, long enough? Tried out once per lesson. */
let startKey = "", startAt: number | null = null;
const startOf = (w: World) => {
  const key = `${w.level.id} ${w.tape.length} ${w.tape[0]} ${w.tape.reduce((a, k, i) => (a * 31 + k * (i + 1)) % 1000003, 7)}`;
  if (key === startKey) return startAt;
  startKey = key; startAt = null; let best = 1e9;
  for (let x = 17; x < 18 * 16; x += 8) {
    let red = 0, green = 0, yellow = 0;   // on the flat floor a lesson is only its steps, so nobody has to be moved
    const v = w.clone(); v.man.x = 17; v.man.y = 6 * 16; v.bud.x = x; v.bud.y = 12 * 16 + 2; v.bud.vx = 0; v.budDead = 0; v.mode = "wait"; v.step(0); v.step(GO);
    for (let i = 0; i < w.tape.length + 20; i++) { v.step(0); if (v.on("a") && !green) red++; if (v.on("b") && red) green++; if (v.on("d") && green) yellow++; }
    const at = Math.abs(x - w.bud.x); if (green > 40 && yellow > 4 && (red > 40 || x > 140) && at < best) { best = at; startAt = x; }
  }
  return startAt;
};
/** The cookie jar: called over at x, where would you have to stand for them to jump off your head onto the amber ledge? It depends on the climb you showed, with a run-up or without. Tried out once per lesson and place. */
const upThere = (e?: { x: number; y: number }) => !!e && e.y < 160 && e.x > 15.8 * 16 && e.x < 19.2 * 16;
let seatOf = ""; const seats = new Map<number, number | null>();
const seat = (w: World, x: number): number | null => {
  const lesson = String(w.tape); if (lesson !== seatOf) { seatOf = lesson; seats.clear(); }
  const at = Math.round(x / 4) * 4; if (seats.has(at)) return seats.get(at)!;
  const good: number[] = [];
  for (let man = at + 16; man < Math.min(at + 9 * 16, 20 * 16); man += 6) {
    const v = w.clone(); v.budDead = 0; v.mode = "wait"; v.bud.x = at; v.man.x = man; v.bud.y = v.man.y = 12 * 16 + 1; v.bud.vx = v.bud.vy = v.man.vx = v.man.vy = 0;
    for (let i = 0; i < 6; i++) v.step(0);
    if (upThere(v.preview().at(-1))) good.push(man); else if (good.length) break;
  }
  const s = good.length ? good[good.length >> 1] : null; seats.set(at, s); return s;
};
/** Gusts: does what they know take them onto this button from where they stand? Tried out once per lesson and place. */
let nextKey = "", nextIs = false;
const blowsNext = (w: World, c: string) => {
  const key = `${c} ${Math.round(w.bud.x)} ${Math.round(w.bud.y)} ${w.tape}`; if (key === nextKey) return nextIs;
  nextKey = key; nextIs = false; const v = w.clone(); v.man.x = 2 * 16; v.man.y = 9 * 16 + 2; v.mode = "wait"; for (let i = 0; i < 95; i++) { if (v.bud.vx === 0 && !v.on(c)) break; v.step(0); }
  v.sig[c] = 0; for (let n = 0; n < 5 && !nextIs && v.bud.x < 17 * 16; n++) { v.step(GO); for (let i = 0; i < w.tape.length + 40 && !nextIs; i++) { v.step(0); nextIs = v.on(c); } }   // a short walk may take a few
  return nextIs;
};
const SPOTS = [10, 10.5, 11, 11.5, 12, 12.5].map(t => t * 16);
/** After you: with you on the lift, how many [go]s take them from where they stand over your head to the button? 0: never. Tried out once per lesson and place. */
let overOf = ""; const over = new Map<number, number>();
const overHead = (w: World, x = w.bud.x): number => {
  const key = String(w.tape), at = Math.round(x / 2) * 2; if (key !== overOf) { overOf = key; over.clear(); } if (over.has(at)) return over.get(at)!; let overN = 0;
  const v = w.clone(); v.budDead = 0; v.mode = "wait"; v.bud.x = at; v.bud.y = 10 * 16 + 1; v.man.x = 13 * 16 + 11; v.man.y = 11 * 16 + 9; v.bud.vx = v.bud.vy = v.man.vx = v.man.vy = 0; for (let i = 0; i < 8; i++) v.step(0);
  for (let n = 1; n < 7 && !overN && v.bud.y < 180; n++) { v.step(GO); for (let i = 0; i < w.tape.length + 30; i++) v.step(0); if (v.on("a")) overN = n; }
  over.set(at, overN); return overN;
};
/** The middle of the places (`xs`, for you or for them) from which what they know ends where it should. Tried out once per lesson and `extra`. */
const spots = new Map<string, number | null>();
function spot(w: World, extra: string, xs: number[], put: (v: World, x: number) => void, good: (e?: { x: number; y: number }) => boolean): number | null {
  const key = `${w.level.id} ${extra} ${w.tape}`; if (spots.has(key)) return spots.get(key)!;
  if (spots.size > 40) spots.clear();
  const ok: number[] = [];
  for (const x of xs) {
    const v = w.clone(); v.budDead = 0; v.mode = "wait"; v.bud.vx = v.bud.vy = v.man.vx = v.man.vy = 0; put(v, x);
    for (let i = 0; i < 8; i++) v.step(0);
    if (good(v.preview().at(-1))) ok.push(x); else if (ok.length) break;
  }
  const r = ok.length ? ok[ok.length >> 1] : null; spots.set(key, r); return r;
}
const every4 = (from: number, to: number) => Array.from({ length: Math.floor((to - from) / 4) + 1 }, (_, i) => from + i * 4);
/** Mirror stair: called to x, with you on their head: do three goes take you up all three steps? */
let stairsOf = ""; const stairs = new Map<number, boolean>();
const climbsAll = (w: World, x: number): boolean => {
  const key = String(w.tape), at = Math.round(x); if (key !== stairsOf) { stairsOf = key; stairs.clear(); } if (stairs.has(at)) return stairs.get(at)!;
  const v = w.clone(); v.budDead = 0; v.mode = "wait"; v.bud.x = v.man.x = at; v.bud.y = 12 * 16 + 1; v.man.y = 11 * 16 + 2; v.bud.vx = v.bud.vy = v.man.vx = v.man.vy = 0;
  for (let i = 0; i < 8; i++) v.step(0);
  for (let g = 0; g < 3; g++) { v.step(GO); for (let i = 0; i < w.tape.length + 50 && (i < 5 || (v.mode as string) === "go" || !v.bud.ground || Math.abs(v.bud.vx) > 0.05); i++) v.step(0); if (v.bud.y > (10 - g * 2) * 16 + 8) break; }
  const r = v.man.on === 1 && v.man.y < 90; stairs.set(at, r); return r;
};
const stairAt = (w: World): number | null => { const ok: number[] = []; for (const x of every4(11 * 16, 15 * 16)) if (climbsAll(w, x)) ok.push(x); else if (ok.length) break; return ok.length ? ok[ok.length >> 1] : null; };
/** One more thing: where to stand so that they climb over you onto the button; and does the climb they know get that far at all, if they carry you over from `at`? */
const examSeat = (w: World) => spot(w, `seat ${Math.round(w.bud.x)}`, every4(w.bud.x + 14, 18.3 * 16), (v, x) => { v.man.x = x; v.man.y = 9 * 16 + 1; }, e => cellAt(w, e) === "a");
let examOf = ""; const exams = new Map<number, boolean>();
const examWorks = (w: World, x: number): boolean => {
  const key = String(w.tape), at = Math.round(x); if (key !== examOf) { examOf = key; exams.clear(); } if (exams.has(at)) return exams.get(at)!;
  const v = w.clone(); v.budDead = 0; v.mode = "wait"; v.bud.x = v.man.x = at; v.bud.y = 9 * 16 + 1; v.man.y = 8 * 16 + 2; v.bud.vx = v.bud.vy = v.man.vx = v.man.vy = 0;
  for (let i = 0; i < 8; i++) v.step(0); v.step(GO); for (let i = 0; i < w.tape.length + 60; i++) v.step(0);
  const r = v.man.x > 13.2 * 16 && v.man.y < 150 && examSeat(v) !== null; exams.set(at, r); return r;
};
/** The places on the mirror that are good for both halves; the middle one, or null. */
const examAt = (w: World): number | null => { const ok = [124, 126, 128, 130, 132, 134, 136, 138].filter(x => examWorks(w, x)); return ok.length ? ok[ok.length >> 1] : null; };
const cellAt = (w: World, e?: { x: number; y: number }) => e ? w.cell(Math.floor(e.x / 16), Math.floor(e.y / 16)) : "";
/** Up the clock: does what they know take them onto the first amber step? */
const climbs = (w: World) => { const e = endOf(w); return !!e && e.y < 9.4 * 16 && e.x > 13.4 * 16 && e.x < 17.4 * 16; };
/** Right on time: is there any moment at which a [go] would end on the button? Tried out once per lesson and place. */
let hitKey = "", hit = false;
const everHits = (w: World) => {
  const key = `${w.level.id} ${w.tape} ${Math.round(w.bud.x / 4)} ${Math.round(w.bud.y / 4)}`;
  if (key === hitKey) return hit;
  hitKey = key; hit = false;
  const v = w.clone(), round = Math.max(1, ...(w.level.plats ?? []).map(p => p.period));
  for (let t = 0; t < round && !hit; t += 20) {
    const e = v.preview().at(-1); if (e && v.cell(Math.floor(e.x / 16), Math.floor(e.y / 16)) === "a") hit = true;
    for (let i = 0; i < 20; i++) v.step(0);
  }
  return hit;
};
/** Right on time: called to the glass, is there a moment at which what they know ends on the button? Tried out once per lesson. */
let rideKey = "", rideOk = false;
const rides = (w: World) => {
  const key = String(w.tape); if (key === rideKey) return rideOk; rideKey = key;
  const v = w.clone(); v.budDead = 0; v.mode = "wait"; v.bud.x = 9.8 * 16; v.bud.y = 8 * 16 + 1; v.man.x = 40; v.man.y = 8 * 16 + 1; v.bud.vx = v.bud.vy = v.man.vx = v.man.vy = 0; for (let i = 0; i < 8; i++) v.step(0);
  return rideOk = everHits(v);
};
/** Break a leg: called to the glass, does what they know break the boards? Tried out once per lesson. */
let breakKey = "", broke = false;
const breaks = (w: World) => {
  const key = String(w.tape); if (key === breakKey) return broke; breakKey = key; broke = false;
  const v = w.clone(); v.crumble = new Map(); v.budDead = 0; v.mode = "wait"; v.bud.x = 102; v.bud.y = 7 * 16 + 1; v.man.x = 9 * 16; v.man.y = 12 * 16 + 1; v.bud.vx = v.bud.vy = v.man.vx = v.man.vy = 0;
  for (let i = 0; i < 8; i++) v.step(0); v.step(GO);
  for (let i = 0; i < w.tape.length + 40 && !broke; i++) { v.step(0); broke = [...v.crumble.values()].some(k => k < 0); }
  return broke;
};
/** Onto their head: called twins stand where you stand, so it is a jump straight up. Whoever held right as well fell off the edge behind them. */
const mount = (w: World, pre: string) => pre + (Math.abs(w.man.x - w.bud.x) < 8 ? "now jump straight up: you land on their head." : "stand where they stand. then jump straight up, onto their head.");
const CAME = "they came, and still know it. press [watch] again.";
const onButton = (w: World, c: string) => w.buttons.some(b => b.c === c && w.bud.x + 10 > b.x * 16 && w.bud.x < b.x * 16 + 16 && Math.abs(w.bud.y + 14 - (b.y + 1) * 16) < 3);

/** One line about what to do right now, or null. Keyed by the room's name, so renumbering is safe. */
export const COACH: Record<string, (w: World) => string | null> = {
  "Come in": () => "get to the lit doorway. it is the way up in every room.",
  "Watch me": w => {
    if (w.mode === "watch") return w.on("a") ? "you are on the button. press [watch] to stop." : "they are watching. now walk onto the red button on the floor.";
    if (w.mode === "go") return "your twin is doing what you did.";
    if (onButton(w, "a")) return "your twin is holding the door open. go through!";
    if (w.man.x > 17 * 16) return null;
    if (!w.tape.length) return "press [watch]. your twin comes to you and watches what you do.";
    if (cellAt(w, endOf(w)) !== "a") return (w.loops ? "your twin missed the red button on the floor." : "that walk doesn't end on the red button.") + " show them again: start left of it, walk onto it, stop there.";
    return w.on("a") ? "now they know that walk. go and stand at the red gate, then press [go]." : "press [go]. they walk as you did.";
  },
  "Leg up": w => w.mode === "watch" ? "stand still and press [watch] again." : w.bud.x > 180 && w.bud.x > 0 ? "now jump on their head, and from there up the wall." : "too high for one jump. stand by the wall and press [watch] twice to call your twin.",
  "Come up here": w => {
    if (!stuck(w) || w.mode === "go") return null;
    const up = w.man.y < 150, by = onButton(w, "a"), there = w.on("a") && w.man.x > 10.8 * 16 && w.man.x < 12.6 * 16;
    if (up && by) return "your twin is holding the door open. go through, and leave them there!";
    if (w.mode === "watch") return called(w) ? there || !up ? "press [watch] again: now they are where you are." : "stand still, and press [watch] again." : there ? "you are on the button. press [watch]." : "walk onto the red button, then press [watch].";
    if (!up) return w.man.on >= 0 || w.man.y < 175 ? "now jump, and hold right: onto the ledge." : "climb back up: stand under the wooden step, jump straight up, then once more to the right.";
    return there ? "right here: press [watch] twice. they come from anywhere, and hold the button for you." : w.on("a") ? `a little to the ${w.man.x < 11.5 * 16 ? "right" : "left"}...` : "go and stand on the red button.";
  },
  "The top shelf": w => {   // only for whoever is still down there after a few tries
    if (!stuck(w) || w.man.y < 110 || w.man.x > 8 * 16) return null;
    if (called(w) && jumps(w)) return CAME;
    if (w.mode === "watch") return "one high jump: hold [jump]. when you have landed, press [watch].";
    if (!jumps(w)) return w.tape.length ? "they know a walk, not a jump. stand by the wall, press [watch], jump once, press [watch]." : "their head isn't high enough. unless they jump too. show them: stand by the wall and press [watch].";
    return w.man.on === 1 ? w.man.y < 9.9 * 16 ? "now: jump, and hold right!" : "press [go], and they jump with you on their head. wait until you are up there. then jump, and hold right." : w.mode === "go" ? null : w.bud.x > 6 * 16 && w.bud.y > 180 ? "now stand on their head." : "stand by the wall and press [watch] twice. then jump straight up, onto their head.";
  },
  "Up and over": w => {
    if (time(w) < 900 || w.mode === "go" || w.on("a") && w.mode !== "watch") return null;
    if (w.mode === "watch") return w.on("a") ? "you are on the button. press [watch] to stop." : "they are watching: go all the way up to the red button.";
    return w.tape.length < 40 ? "your twin can make the whole trip, if you show it to them. press [watch], go up to the red button, press [watch]." : stuck(w) ? "press [watch] twice where your lesson started, then [go], and wait at the red gate." : null;
  },
  "Amber": w => {
    if (!stuck(w) && time(w) < 900) return w.deaths ? "you fall through amber glass, your twin doesn't. show them the same walk where you can walk it." : "only your twin can stand on amber glass. you fall through it.";
    if (w.mode === "go") return null;
    if (w.on("a") && w.mode === "wait") return "they are on the button, and the door is open. go left, through it.";
    if (w.mode === "watch") return called(w) && w.tape.length > 25 ? CAME : w.bud.x > 10.5 * 16 ? "not from here: press [watch], and go back left to the red door first." : "they are watching: one walk to the right, up to the edge of the amber. then press [watch].";
    if (w.tape.length < 26) return w.man.x > 9.5 * 16 ? "they need a longer walk. first go back left, to the red door." : "right here: press [watch], walk right up to the amber, press [watch].";
    const e = endOf(w), edge = (x: number) => x > 12.8 * 16 && x < 14.9 * 16;
    if (e && w.cell(Math.floor(e.x / 16), Math.floor(e.y / 16)) === "a") return "the dotted line ends on the button. press [go].";
    if (edge(w.bud.x)) return "the dotted line misses the button. go back left to the red door, and show them one long walk to the right.";
    return edge(w.man.x) ? "right here: press [watch] twice. they come, and still know the walk." : "they know the walk. stand at the edge of the amber, and press [watch] twice there.";
  },
  "Understudy": w => {
    if (w.bud.on === 0) return "you stood in their way. call them again, then step aside before you press [go].";
    if (!stuck(w) || w.mode === "go" || w.on("a")) return null;
    if (w.mode === "watch") return called(w) && jumps(w) > 1 ? CAME : w.bud.x > 7.6 * 16 || w.bud.y < 180 ? "not from here: press [watch], and go back to the floor left of the wooden steps first." : "they are watching: climb both wooden steps. on top, press [watch].";
    if (jumps(w) > 1 && w.bud.y > 180 && w.bud.x > 9 * 16) {   // called over: what does the dotted line say?
      const e = endOf(w);
      if (e && w.cell(Math.floor(e.x / 16), Math.floor(e.y / 16)) === "a") return Math.abs(w.man.x - w.bud.x) < 14 ? "the dotted line ends on the button. step back to the left, and press [go]." : "the dotted line ends on the button. press [go].";
      if (e) return e.x < 20.5 * 16 && w.bud.x < 15.4 * 16 ? "see the dotted line? it doesn't reach the button. go a little further right, and press [watch] twice there." : "see the dotted line? it misses the button. go a little to the left, and press [watch] twice there.";
    }
    return jumps(w) < 2 ? w.man.x > 7.6 * 16 || w.man.y < 180 ? "they have to see a climb. first go back down, to the left of the wooden steps." : "right here: press [watch], climb both wooden steps, press [watch]." : w.man.y > 180 && Math.abs(w.man.x - 15 * 16) < 14 ? "right here: press [watch] twice. they come, and still know the climb." : "they know the climb. stand on the floor just right of the wooden steps, and press [watch] twice there.";
  },
  "Right on time": w => {
    if (!stuck(w) || w.mode === "go") return null;
    const down = w.man.y > 6 * 16, knows = w.tape.some(k => k) && rides(w), glass = down && w.man.x > 9.8 * 16, b = w.bud;
    if (w.mode === "watch") return called(w) ? knows && glass ? CAME : glass ? "not from here: press [watch], and go back to the wall on the far left first." : "they are watching: one long walk to the right, up to the blue glass." : glass ? "you are at the glass. press [watch]." : "walk on, up to the blue glass.";
    if (w.on("a")) return down ? "they made it, and the red gate up there is open. climb the wooden steps on the left: jump straight up, twice." : "the red gate is open. go right, and drop down to the door.";
    if (!knows) return down && w.man.x < 4 * 16 ? "right here: press [watch], walk right up to the blue glass, press [watch]." : (w.tape.some(k => k) ? "what they know doesn't take them over to the button. " : "") + (down ? "go back to the wall on the far left. there you show them a long walk." : "go back down, to the floor on the far left. there you show them a long walk.");
    if (b.x > 15.7 * 16) return "they are over! press [go] again: a few more steps, onto the button.";
    if (b.x > 11.7 * 16) return "the lift was down when they came, so the wall stopped them. wait until it is up, then press [go] again.";
    if (everHits(w)) return "they are ready, but the lift has to be up when they get to it. wait until they say 'now!', then press [go].";
    return glass ? "right here: press [watch] twice. they come, and still know the walk." : down ? "they know the walk. go right, up to the blue glass, and press [watch] twice there." : "they know the walk. go back down, then right, up to the blue glass, and press [watch] twice there.";
  },
  "The cookie jar": w => {
    if (stuck(w) && w.on("a") && w.bud.ground && w.mode === "wait") return "they are up on the button, and the red door is open. go through it.";
    if (!stuck(w) || w.mode === "go") return null;
    if (w.bud.on === 0 && w.mode === "wait") return w.man.x > 15.7 * 16 && w.man.x < 18.3 * 16 ? "they are on your head. jump straight up, and they step onto the ledge." : `they are on your head. carry them ${w.man.x < 17 * 16 ? "right" : "left"}, under the amber ledge, and jump.`;
    if (called(w) && jumps(w) > 1) return CAME;
    if (w.mode === "watch") return w.bud.x < 5 * 16 ? "hold right and jump: onto the block, then onto the wooden ledge. then press [watch]." : null;
    if (jumps(w) < 2) return w.man.x < 5 * 16 && w.man.y > 180 ? "right here: press [watch]. hold right and jump: onto the block, then onto the wooden ledge. press [watch]." : "they have to see a climb. first jump back over the low block on the left, to the wall.";
    if (!SPOTS.some(x => seat(w, x) !== null)) return w.man.x < 5 * 16 && w.man.y > 180 ? "go right, up to the block. there press [watch], jump onto it, stand still, then jump onto the wooden ledge. press [watch]." : "that climb doesn't fit up there. show them a new one: first jump back over the low block on the left, to the wall.";
    const here = w.man.y > 180 && w.man.x > 9.7 * 16 && w.man.x < 13 * 16 && [-8, 0, 8].every(d => seat(w, w.man.x + d) !== null), to = w.bud.y > 180 && w.bud.x > 9.7 * 16 ? seat(w, w.bud.x) : null;
    if (to === null) {
      const spot = SPOTS.find(x => [-8, 0, 8].every(d => seat(w, x + d) !== null)) ?? 176, place = spot > 11 * 16 ? "two steps past the wooden ledge" : "just right of the wooden ledge";
      return here ? "right here: press [watch] twice." : `they know the climb. go ${w.man.x > spot && w.man.y > 180 ? "back to the left, to " : ""}${place}, and press [watch] twice there.`;
    }
    if (upThere(endOf(w))) return "the dotted line ends on the red button. stay there, and press [go].";
    const far = Math.round(Math.abs(to - w.man.x) / 16), way = to > w.man.x ? "right" : "left";
    return `you are the block they need. go ${far < 2 ? "a little" : `${["two", "three", "four", "five", "six", "seven", "eight"][far - 2] ?? "some"} steps`} to the ${way}: the dotted line has to end on the red button.`;
  },
  "One more thing": w => {
    if (!stuck(w) || w.mode === "go") return null;
    if (w.man.y > 9.5 * 16 && w.man.x < 15 * 16) return null;
    if (w.on("a") || w.man.y > 10 * 16) return "they are on the button, and the floor opens. go right, to the door.";
    const over = w.man.x > 13.2 * 16, mirror = 8 * 16, there = over && w.bud.x > 13.2 * 16, across = (e?: { x: number; y: number }) => !!e && e.y > 120 && e.y < 160 && e.x > 13 * 16 && e.x < 17 * 16;
    if (w.mode === "watch" && called(w) && w.tape.some(k => k) && examAt(w) !== null) return CAME;
    if (w.mode === "watch" && !over && (!w.tape.length || examAt(w) === null) && (w.bud.x < 7.3 * 16 || w.bud.x > 9 * 16)) return "not from here: it has to begin on the first mirror. press [watch], and go there.";
    if (w.mode === "watch") return called(w) ? !over && (!w.tape.length || examAt(w) === null) ? "now jump to the left: onto the block, then onto the wooden ledge." : null : w.man.ground && w.man.y < 100 && w.man.x < 5 * 16 ? "you are up. press [watch]." : null;
    if (there) {
      if (!w.bud.ground) return null;
      const seat = examSeat(w);
      if (seat === null) return "from there they can't get up to the button. hold [undo], and ride over once more.";
      if (cellAt(w, endOf(w)) === "a") return "stand still, and press [go]: this time your head is the block.";
      return Math.abs(w.man.x - seat) > 40 ? "now it is your turn to be the block. stand further right, before the blue wall." : `a little to the ${seat < w.man.x ? "left" : "right"}, until the dotted line ends up on the button.`;
    }
    if (over) return "you are over, and they are not. hold [undo] to go back.";
    const teach = (w.tape.some(k => k) ? "what they know doesn't take them up and across. " : "") + "go to the first mirror. there press [watch], jump to the left onto the block, then onto the wooden ledge, press [watch].", here = Math.abs(w.man.x + 5 - mirror - 8) < 8 && w.man.y > 120;
    const at = w.tape.some(k => k) ? examAt(w) : null, rides = at === null && w.tape.some(k => k) && spot(w, "ride", every4(mirror - 4, mirror + 12), (v, x) => { v.bud.x = x; v.bud.y = 9 * 16 + 1; v.man.x = x; v.man.y = 8 * 16 + 2; }, across) !== null;
    if (rides) return here ? "right here: press [watch], and show the climb once more. hold [jump] longer this time: your head is lower than the block." : "that climb is too low for later, when your head is the block. show them a new one, with longer jumps: go to the first mirror.";
    if (at === null) return here ? "right here: press [watch], jump to the left onto the block, then onto the wooden ledge, press [watch]." : teach;
    if (w.bud.y > 120 && w.bud.x > 7.5 * 16 && w.bud.x < 9 * 16 && examWorks(w, w.bud.x)) return w.man.on === 1 ? "stand still, and press [go]. at the mirror they turn round, and carry you over." : w.man.x < 6 * 16 ? "they are at the mirror. go back to them, and jump onto their head." : mount(w, "they are at the mirror. ");
    return here && examWorks(w, w.man.x) ? "right here: press [watch] twice." : here ? `a little to the ${at! < w.man.x ? "left" : "right"}...` : "they know the climb. go back to the first mirror, and press [watch] twice there.";
  },
  "Mirror stair": w => {
    if (!stuck(w) || w.mode === "go") return null;
    const riding = w.man.on === 1;
    if (w.man.y < 90 && w.man.x > 17.5 * 16) return "right, through the door!";
    if (riding && w.man.y < 90 && w.man.y > 5 * 16 && w.man.x > 14.5 * 16) return "high enough. jump, and hold right until you land on the ledge with the door.";
    if (w.man.y < 5 * 16 && w.man.x > 12.5 * 16) return "one step too far: hold [undo] for a moment, and jump off to the right before they turn.";
    const stair = () => w.tape.some(k => k) ? stairAt(w) : null;
    if (w.mode === "watch" && called(w) && stair() !== null) return CAME;
    if (w.mode === "watch" && (w.bud.x > 5.2 * 16 || w.bud.y < 180)) return "not from here: it has to begin on the left, before the wooden step. press [watch], and go there.";
    if (w.mode === "watch") return called(w) ? w.man.x < 6 * 16 && w.man.y > 180 ? "now jump onto the wooden step." : null : w.man.ground && w.man.y < 170 && w.man.x > 5.5 * 16 && w.man.x < 9 * 16 ? "you are on it. press [watch]." : w.man.ground && w.man.y > 180 && w.man.x > 8.5 * 16 && w.rec.length > 20 ? "you jumped past the step. press [watch], and try again from the left." : null;
    if (w.bud.y < 170 && w.bud.x > 12.5 * 16) return riding ? "press [go] again: at the mirror they turn round, and jump the other way." : "they are up there alone. press [watch] twice to call them down.";
    const at = stair();
    if (at === null) return w.man.y > 180 && w.man.x > 3 * 16 && w.man.x < 4.8 * 16 ? "right here: press [watch], jump onto the wooden step, press [watch]." : (w.tape.some(k => k) ? "what they know is not one jump up onto a step. " : "") + "go to the left, a step before the wooden step. there press [watch], jump onto it, press [watch].";
    if (w.bud.y > 180 && w.tape.some(k => k) && climbsAll(w, w.bud.x)) return riding ? "stand still, and press [go]. they jump, with you on top." : mount(w, "they are in the right place. ");
    const d = at - w.man.x;
    return riding ? "step down, and call them from another place." : Math.abs(d) < 5 ? "right here: press [watch] twice." : Math.abs(d) < 40 ? `a little to the ${d < 0 ? "left" : "right"}...` : `they know the jump. now go to the ${d < 0 ? "left" : "right"}, before the first amber step.`;
  },
  "The copying game": w => {
    const mirror = 12 * 16 + 8, x = w.bud.x + 5, long = w.tape.filter(k => k & LEFT).length >= 66, near = Math.abs(x - mirror) < 23, me = w.man.x + 5;
    if (w.mode === "watch") return called(w) && long ? CAME : w.man.x > 10.6 * 16 && !w.rec.some(k => k) ? "now hold left. the door is shut, but walking against it counts too." : w.rec.filter(k => k & LEFT).length < 90 ? "keep holding left, against the door..." : "now press [watch].";
    if (w.mode === "go") return w.flip ? "go left too, both at once! they open every door just before you get there." : null;
    if (!stuck(w)) return null;
    if (me < 9 * 16) return w.on("d") ? "the last door is open. go left." : "shut in? press [restart]. they keep what they know.";
    if (!long) return (w.tape.some(k => k) ? "what they know is not a long walk to the left. " : "") + "press [watch], hold left against the red door for two seconds, press [watch].";
    if (!near) return Math.abs(me - mirror) < 10 ? "right here: press [watch] twice." : "they know the walk. go to the mirror, and press [watch] twice.";
    return "they are at the mirror. press [go], and walk left at the same time: they go right, over the buttons.";
  },
  "Hold on tight": w => {
    const riding = w.man.on === 1, long = w.tape.filter(k => k & LEFT).length >= 118, x = w.bud.x + 5, near = Math.abs(x - 4 * 16 - 8) < 23;
    if (w.mode === "watch") return called(w) && long ? CAME : w.rec.filter(k => k & LEFT).length < 130 ? "now hold left for three seconds. walking against the wall counts too." : "now press [watch].";
    if (w.mode === "go") return riding ? "stand still and hold on. on the other side, jump off." : null;
    if (!stuck(w)) return null;
    if (w.man.x > 14 * 16) return "you are over. go to the door.";
    if (!long) return "press [watch], hold left for three seconds, also against the wall, and press [watch]. in the mirror, left becomes right.";
    if (riding) return near ? "you are on their head. stand still, and press [go]." : "step down, and call them to the mirror.";
    return near ? Math.abs(w.man.x - w.bud.x) > 6 ? "they are at the mirror. go to them." : "they are at the mirror. jump up onto their head." : "they know a long walk. stand at the mirror, and press [watch] twice.";
  },
  "There and back": w => {
    if (!stuck(w) || w.mode === "go") return null;
    const up = w.man.y < 9 * 16, mirror = 9 * 16, here = !up && Math.abs(w.man.x + 5 - mirror - 8) < 9, end = cellAt(w, endOf(w)), teach = (w.tape.some(k => k) ? "what they know is too short, or not only a walk. " : "") + "go to the mirror. there press [watch], walk right up to the stone block, press [watch].";
    const put = (v: World, x: number) => { v.bud.x = x; v.bud.y = 12 * 16 + 1; v.man.x = 7 * 16; v.man.y = 8 * 16 + 1; }, far = w.tape.some(k => k) && spot(w, "second", [64], put, e => cellAt(w, e) === "b") !== null;   // far: long enough for the second button too, from the first
    const from = far ? spot(w, "mirror", every4(mirror - 4, mirror + 12), put, e => cellAt(w, e) === "a") : null, knows = () => from !== null;
    if (w.mode === "watch") return called(w) && knows() ? CAME : up ? null : Math.abs(w.bud.x + 5 - mirror - 8) > 16 ? "not from here: it has to begin at the mirror. press [watch], and go there." : w.man.x > 17.1 * 16 ? "now press [watch]." : "now hold right for three seconds, up to the stone block.";
    if (up && w.on("b")) return "the second door is open. go through!";
    if (up && w.man.x > 9.5 * 16) return w.on("a") ? end === "b" ? "stay in here, and press [go] again: there is no mirror now, so they walk to the second button." : "their walk is too short for the second button. go back out through the red door, drop through the thin floor with [down], and show them the whole way: from the mirror up to the stone block." : "nobody is at the buttons now, and you are shut in. hold [undo] to go back.";
    if (w.on("a")) return up ? "the first door is open. go in, and stop before the next one." : "they hold the first door. now you: jump onto the wooden step on the left, then straight up through the thin floor.";
    if (end === "a" && far) return up ? "press [go]: at the mirror they turn round, and walk to the first button." : "they are at the mirror. now you: jump onto the wooden step on the left, then straight up through the thin floor.";
    const at = from;
    if (at === null) return here ? (w.tape.some(k => k) ? "what they know is too short, or not only a walk. " : "") + "right here: press [watch], walk right up to the stone block, press [watch]." : teach;
    return Math.abs(w.man.x - at) < 5 && !up ? "right here: press [watch] twice." : here ? `a little to the ${w.man.x < at ? "right" : "left"}...` : "they know the walk. go back to the mirror, and press [watch] twice there.";
  },
  "After you": w => {
    const m = w.man, b = w.bud, lift = m.x > 12.4 * 16 && m.x < 15 * 16 && m.on === 100, floor = m.y < 170 && m.y > 6 * 16 && m.x < 13 * 16;
    if (m.y < 84) return "now go left, to the door.";
    if (w.on("a") && m.on === 100) return "they are on the button, and you are going up. stand still.";
    if (!stuck(w) || w.mode === "go") return null;
    const knows = w.tape.some(k => k) && overHead(w, 11.8 * 16) > 0, fell = b.y > 180;
    if (w.mode === "watch") return called(w) ? knows && floor ? CAME : floor ? "they are watching: hold right, as far as you can. never mind the gap." : "not from here: press [watch], and go back up to the floor on the left." : m.x > 19 * 16 ? "far enough. press [watch]." : "hold right, up to the wall. you fall through amber glass, they don't.";
    if (w.on("a")) return m.x > 18 * 16 && m.y > 170 ? null : "they are up on the button already, but the lift went without you. go left, and press [watch] twice on the floor there: they come back.";
    if (!knows) return floor ? "right here: press [watch], and hold right up to the wall. then press [watch]." : (w.tape.some(k => k) ? "what they know doesn't take them over to the button. " : "") + "go back to the left, up on the floor there. then you show them a long walk to the right.";
    if (!fell && b.x > 14.5 * 16) return lift ? "press [go] again: a few more steps, onto the button." : "they are over. now stand on the lift in the gap, and press [go] again: a few more steps.";
    if (fell || !overHead(w)) return floor ? "right here: press [watch] twice. they come, and still know the walk." : `${fell ? "they fell into the gap. " : ""}go up to the floor on the left, and press [watch] twice there.`;
    return lift ? "your head fills the gap. stand still, and press [go]: they walk over you." : m.y > 190 && m.x > 12.6 * 16 && m.x < 14.6 * 16 ? "you are beside the lift. jump straight up: you have to stand on it." : "they know the walk, but there is a gap in the way. fill it: hop onto the little lift down there, and stand still.";
  },
  "Up the clock": w => {
    if (!stuck(w) || w.mode === "go") return null;
    if (called(w) && jumps(w) > 1) return CAME;
    if (w.mode === "watch") return w.bud.x < 8 * 16 ? w.bud.y < 180 ? "not from up here: press [watch], and go down to the floor first." : "climb both wooden steps: right, then left. then press [watch]." : null;
    if (jumps(w) < 2) return w.man.x < 6 * 16 && w.man.y > 180 ? "right here: press [watch], climb the wooden steps right, then left, press [watch]." : "they have to see a climb. first go to the wooden steps on the left.";
    if (w.man.on === 1) return w.bud.y < 90 ? "high enough. jump, and hold right until you land on the ledge with the door." : w.bud.y < 150 ? "again: press [go]." : "press [go], and stay on their head.";
    return w.bud.y > 180 && w.bud.x > 13.9 * 16 && !climbs(w) ? "the dotted line doesn't go up the amber steps. show them a new climb, on the wooden steps on the left: right, then left." : w.bud.y > 180 && w.bud.x > 13.9 * 16 ? mount(w, "") : w.bud.y > 180 ? w.man.x > 14.2 * 16 && w.man.x < 17 * 16 && w.man.y > 180 ? "right here: press [watch] twice." : "they know the climb. go right, until you are under the lowest amber step, and press [watch] twice there." : null;
  },
  "Kite": w => {
    if (!stuck(w) || w.on("a")) return null;
    const b = w.bud, up = b.y < 125, wind = w.on("b");
    if (w.mode === "watch") return called(w) && w.tape.length > 77 ? up ? CAME : "not up here yet. press [watch], and climb on to the top plank first." : w.tape.length < 78 ? w.bud.y < 180 || w.bud.x > 9 * 16 ? "not from here: press [watch], and go down to the floor on the far left first." : "they are watching: one long walk to the right. then press [watch]." : null;
    if (w.tape.length < 78) return w.man.y > 180 && w.man.x < 9 * 16 ? "right here: press [watch], hold right for three seconds, press [watch]." : (w.tape.some(k => k) ? "what they know is too short a walk. " : "") + "go down to the floor, to the far left. there you show them one long walk.";
    if (!up) return w.man.y < 100 && w.man.x < 6 * 16 ? "right here: press [watch] twice. they come up, and still know the walk." : w.man.x > 6.2 * 16 || w.man.y > 180 ? "they know the walk. now climb the planks on the far left." : w.man.y > 150 ? w.man.x < 3.6 * 16 ? "jump straight up, onto the next plank." : "a little to the left, then jump straight up, onto the next plank." : w.man.y > 110 && w.man.x < 5 * 16 ? "jump straight up, onto the top plank." : "climb to the top left, and press [watch] twice there.";
    if (b.x < 7 * 16) return wind ? "you are their wind. press [go]: they walk into it, and fly." : "now go down and stand on the green button. it is their wind.";
    if (b.x < 9.5 * 16) return wind ? w.mode === "go" ? null : "press [go] again." : "back onto the green button: they have to rise over the wall.";
    if (b.x < 13.2 * 16) return wind ? "over! now step off the button: they have to sink, and go under the hanging wall." : w.mode === "go" || b.y < 100 ? null : "now press [go]: they walk on, under the wall.";
    return wind ? w.mode === "go" ? null : "press [go] again: they fly on over the last wall." : "back onto the green button: they have to rise over the last wall.";
  },
  "Gusts": w => {
    if (!stuck(w)) return null;
    const m = w.man, b = w.bud, up = m.y < 160, ledge = up && m.x < 5 * 16, island = m.y < 112 && m.x > 7.4 * 16 && m.x < 10 * 16, over = m.x > 16 * 16 && (m.y < 112 || m.x > 18 * 16 - 4);
    if (w.mode === "watch") return called(w) && w.tape.some(k => k & RIGHT) ? CAME : up ? "not from up here: press [watch], and go down to the floor first." : w.on("a") && m.x > 6.6 * 16 && m.x < 10 * 16 ? "you are on it. press [watch]." : m.x < 7 * 16 ? "now walk right, onto the red button." : "press [watch]. a short walk is enough.";
    if (over) return b.x > 17.5 * 16 ? "there they are. now to the door, both of you." : w.mode === "go" ? null : "you are over! drop down to the door. press [go], and they walk through the glass to you.";
    if (ledge && w.on("a") && b.y > 180 && b.x > 6.4 * 16)   // not your own last step on it: that wind is about to stop
      return "now hold right: the red wind carries you to the stone in the middle.";
    if (island && w.on("b")) return "now hold right again: the green wind carries you over.";
    if (w.mode === "go") return null;
    const start = !up && m.x < 7 * 16;
    if (!w.tape.some(k => k & RIGHT)) return start ? "right here: press [watch], walk right onto the red button, press [watch]." : "go down to the floor on the far left. there you show them a short walk.";
    if (island) return blowsNext(w, "b") ? "press [go]: they walk on, to the green button. a short walk may take a second [go]." : "they can't reach the green button from there. press [watch] twice, then [go]: they drop down onto it.";
    if (blowsNext(w, "a")) return ledge ? "press [go]: they walk to the red button." : up ? null : "they are ready. now climb onto the ledge on the left: hold left and jump, twice.";
    return start ? "right here: press [watch] twice. they come back, and still know the walk." : "they are past the red button. go to the floor on the far left, and press [watch] twice there.";
  },
  "Wait for me": w => {   // any lesson that goes red, wait, green, wait, yellow will do, wherever it began
    const past = w.man.y < 160 && w.man.x > 5.8 * 16;
    if (past && w.bud.y < 160 && w.bud.x > 5.8 * 16 && w.mode === "wait") return "now nobody is at the buttons, and you are both shut in. hold [undo] to go back, until they are down there again.";
    if (past && w.mode === "watch") return "they left the buttons to come to you. hold [undo] to go back.";
    if (past && w.mode === "wait" && w.loops && w.man.x < 14 * 16 && w.bud.x < 4 * 16 && w.on("d") && !w.on("b")) return "they are at the last button already, and the green door is shut. hold [undo] until they start again. this time hold right all the way.";
    if (stuck(w) && past && w.mode === "go") return "hold right, all the way: each door opens when they reach its button. don't call them.";
    if (!stuck(w) || w.mode === "go") return null;
    const up = w.man.y < 160 && w.man.x > 3.5 * 16, red = 10.2 * 16, start = w.tape.length > 200 ? startOf(w) : null;
    if (w.mode === "watch") {
      if (called(w) && start !== null) return Math.abs(w.bud.x - start) < 14 ? CAME : "press [watch]. their way began somewhere else.";
      if (w.bud.y < 160 || w.bud.x > red + 14) return "not from here: press [watch], and start further left, down on the floor.";
      let x = w.bud.x, far = x; for (const k of w.rec) { x += k & RIGHT ? 1.78 : k & LEFT ? -1.78 : 0; far = Math.max(far, x); }
      const n = w.rec.length, seen = w.man.x > 16.4 * 16 || far > 16.2 * 16 && w.rec.some(k => k & LEFT);   // have they seen you on the green button?
      if (!seen) return w.man.x < red - 14 ? "walk onto the red button, and count to three there. they learn the waiting too." : w.on("a") || w.man.x < red + 14 ? "count to three on the red button, then walk on to the green one. they learn the waiting too." : "walk right, onto the green button.";
      return w.man.x > 16.4 * 16 ? "stand here and count to three. then walk all the way back to the yellow button." : w.man.x > 2.6 * 16 ? "all the way back, to the yellow button." : n > 0 ? "now press [watch]." : null;
    }
    if (start === null) return w.man.y < 160 ? "they have to hold the buttons for you. first go back down to the buttons: the floor on the far left is thin, drop through it with [down]." : "you go up through the doors, they hold the buttons down here. press [watch] and show them how: red, count to three, green, count to three, yellow.";
    if (w.bud.y < 160 || Math.abs(w.bud.x - start) > 14) return up ? w.man.x > 5.5 * 16 ? null : "they know the way, but not from where they are now. go down and call them there." : Math.abs(w.man.x - start) < 10 ? "right here: press [watch] twice. they come, and still know the way." : `they know the way. it starts ${Math.abs(w.man.x - start) < 26 ? "a little" : `${Math.round(Math.abs(w.man.x - start) / 16)} steps`} further ${w.man.x < start ? "right" : "left"}: press [watch] twice there.`;
    if (!up) return "they know the way: red, green, yellow. climb up on the left, to the red door.";
    return w.on("a") && w.man.x < 5.5 * 16 ? "they hold the red door open. go through, and wait at the green one." : w.man.x < 9.5 * 16 ? "press [go], and go through each door as it opens." : null;
  },
  "Break a leg": w => {
    if ([...w.crumble.values()].some(k => k < 0)) return "the boards are gone, and the hole stays open. " + (w.man.y < 128 && w.man.x < 7 * 16 ? "go down, and climb onto the ledge under it." : w.man.y > 128 && w.man.y < 150 && w.man.x > 13 * 16 && w.man.x < 20 * 16 ? [15, 16, 17].some(c => !((w.crumble.get(8 * 24 + c) ?? 0) < 0)) ? "stand right under the gap, jump straight up, and then hold right." : w.man.x > 281 ? "a step to the left, then hold [jump] and right together." : w.man.x < 247 ? "a step to the right, then hold [jump] and right together." : "hold [jump] and right together: up through the hole, and onto the floor." : "get onto the ledge right under it, then hold [jump] and right together.");
    if ([...w.crumble.values()].some(k => k > 0)) return null;   // breaking at this very moment: nothing to add
    const under = w.man.y > 128 && w.man.y < 150 && w.man.x > 236 && w.man.x < 282;
    if (stuck(w) && w.mode !== "go") {
      const walk = w.tape.length >= 95 && breaks(w);   // tried out: does it take them over the boards?
      if (called(w) && walk) return CAME;
      if (w.mode === "watch" && w.rec.length && w.bud.y < 128 && w.bud.x > 5.5 * 16 && (w.man.y > 128 || w.man.x < 5 * 16)) return "they are still watching, and learn the way down too. hold [undo] until you are back at the glass, and press [watch] there.";
      if (w.mode === "watch") return w.man.y < 128 ? "hold right against the blue glass for two seconds, then press [watch]." : null;
      if (w.tape.length > 24 && w.bud.y < 128 && w.bud.x > 17.5 * 16) return w.man.y < 128 && w.man.x < 7 * 16 ? "right here: press [watch] twice. they come back, and still know the walk." : "they are past the boards already. climb up to the blue glass again, and press [watch] twice there.";
      if (w.tape.length > 24 && w.bud.y < 128 && w.bud.x > 8 * 16) return under ? "you are right under the boards. press [go] until they break." : "they are up there, on their way. now go down yourself, and climb onto the ledge under the boards.";
      if (!walk) return w.man.y < 128 && w.man.x > 4 * 16 && w.man.x < 7 * 16 ? "right here: press [watch], hold right for two seconds though the glass stops you, press [watch]." : w.man.x > 6 * 16 && w.man.y > 128 ? "you can't break the boards from below. go back to the far left, and climb the planks." : (w.tape.length >= 95 ? "what they know doesn't take them over the boards. " : "") + "climb the planks on the left, up to the blue glass. press [watch] there and hold right: the glass stops you, not them.";
      if (w.bud.y > 128) return "they know the walk. first climb up to the blue glass, then press [watch] twice there.";
      return under ? "you are right under the boards. press [go]." : "they are in place. don't press [go] yet: go down yourself, and climb onto the ledge under the boards.";
    }
    return w.frame > 300 && w.mode !== "go" && w.man.y > 128 && w.man.y < 150 && w.man.x > 14 * 16 && w.man.x < 18 * 16 ? "the boards only give way under someone's feet, up there." : null;
  },
  "Stage door": w => {
    if (w.man.y > 160 && w.bud.y > 160 && w.man.x > 8 * 16 && w.bud.x > 8 * 16 && w.mode === "wait") return Math.abs(w.bud.x - 163) < 14 ? "they hold the green door open. walk out on the left." : "you are both shut in. stand on the green button down here and press [watch] twice: they come, and hold the door for you.";
    if (stuck(w) && w.mode === "wait" && w.on("a") && w.man.y > 160 && w.man.x > 11 * 16 && w.bud.y < 160) return "the wrong way round: they have to stand down here, and you up there. hold [undo] until you are back up.";
    if (!stuck(w) || w.mode === "go" || w.on("a")) return null;
    const long = w.tape.length >= 95 && spot(w, "stage", [32], (v, x) => { v.bud.x = x; v.bud.y = 12 * 16 + 1; v.man.x = 8 * 16 + 3; v.man.y = 8 * 16 + 1; }, e => cellAt(w, e) === "a") !== null;   // tried out: with their door open, does it end on their button?
    if (called(w) && long) return CAME;
    if (w.mode === "watch") return w.man.y > 160 ? "hold right for three seconds, into the green door too. then press [watch]." : null;
    if (!long) return (w.tape.length >= 95 ? "what they know doesn't end on their button. " : "") + "bottom left: press [watch] and hold right for three seconds, even against the green door.";
    if (w.bud.y < 160) return w.man.y > 160 && w.man.x < 64 ? "right here: press [watch] twice. they come, and still know the walk." : "their button is at the bottom. first go down through the thin floor on the left, then press [watch] twice there.";
    return w.on("b") ? "you hold their door open. press [go]." : "climb up and stand on the green button up there: it opens their door. then press [go].";
  },
  "Dress rehearsal": w => {
    if (!stuck(w)) return null;
    const top = w.man.y < 170 && w.bud.x > 14.7 * 16;   // they hop once at the start too, over the amber: not then
    if (called(w) && jumps(w)) return CAME;
    if (w.mode === "watch") return w.bud.x < 7 * 16 ? "they are watching: jump over the block, and walk on to the amber. then press [watch]." : "not from here: press [watch], go back over the block to the far left, and show them there.";
    if (!jumps(w)) return w.man.x > 6 * 16 ? "they have to see how to get over a block. go back over it, to the far left." : "press [watch] here, jump over the block, walk on to the amber, press [watch].";
    if (w.man.on === 1) return w.mode === "go" && !top ? "press nothing yet. when they are up on the amber block: jump, and hold right." : top ? "now: jump for the ledge, and hold right." : "press [go] once, then nothing. only when they are up on the amber block: jump, and hold right.";
    return w.mode === "go" || w.man.x > 15 * 16 && w.man.y < 170 ? null : w.bud.y > 180 && w.bud.x > 8 * 16 && w.bud.x < 11.9 * 16 ? mount(w, "they are in place. ") : "at the edge of the amber press [watch] twice, then jump straight up: you land on their head.";
  },
  "Ferry": w => {
    if (!stuck(w)) return w.frame < 900 ? "blue glass is the opposite of amber: it holds you, but not your twin." : null;
    if (called(w) && w.tape.length >= 50) return CAME;
    if (w.mode === "watch") return w.bud.x > 4 * 16 ? "not from here: press [watch], and go back to the far left first." : "they are watching: one long walk right, up to the amber. then press [watch].";
    if (w.tape.length < 50 && w.man.on === 1) return w.mode === "go" ? "at the blue block: jump, and hold right." : null;   // a short walk and a long jump can do it too
    if (w.tape.length < 50) return (w.man.x > 4 * 16 ? "they need a longer walk. first go back to the far left." : "right here: press [watch], walk right up to the amber, press [watch].");
    return w.man.on === 1 ? w.mode === "go" ? "at the blue block: jump, and hold right." : "press [go] once, then nothing. only when you reach the blue block: jump, and hold right." : w.mode === "go" || w.man.x > 16.4 * 16 && w.man.y < 170 ? null : w.bud.y > 180 && w.bud.x > 7.7 * 16 && w.bud.x < 9.9 * 16 ? mount(w, "they are in place. ") : "at the edge of the amber press [watch] twice: they come, and still know the walk. then jump straight up, onto their head.";
  },
  "Let go": w => w.man.y < 150 ? null : "wind lifts you and holds you up. this one blows only while someone stands on the button.",
  "Headwind": w => {
    // off the button for long enough to walk out from under the wind, even if they come back to one
    const leaves = (v: World) => v.preview().filter(p => v.cell(Math.floor(p.x / 16), Math.floor(p.y / 16)) !== "a").length * 5 > 40;
    if (!stuck(w)) return w.frame < 540 && !w.tape.length ? "a lesson starts with your first step. waiting after that counts too." : null;
    if (w.mode === "watch" && w.man.y > 150 && w.man.x < 9 * 16) return !w.man.ground || called(w) && w.tape.length > 15 ? null : w.on("a") ? "you are on the button. press [watch]." : w.man.x < 5 * 16 ? "now walk right, onto the small button, and stop there." : null;
    if (w.mode !== "wait") return null;
    const e = endOf(w), hits = !!e && w.cell(Math.floor(e.x / 16), Math.floor(e.y / 16)) === "a", more = !!e && !hits && e.x > w.bud.x + 12 && e.x < 14 * 16, again = "start again: go down on the right, then to the far left, press [watch], walk right onto the small button, press [watch].";
    if (w.man.y < 100 && w.bud.y < 100) return "nobody is at the buttons now. go down again on the right, and press [watch] twice on the far left.";
    if (w.man.y < 100 && w.on("a") && !w.tape.some(k => k)) return "they know no walk yet, so they can't step off the button. hold [undo] to go back down, and show them one.";
    if (w.man.y < 100 && w.man.x > 14.4 * 16 && !w.man.ground && w.on("a")) return "up you go. at the top hold left, and stop on the ledge: more wind behind it.";
    if (w.man.y < 100) return w.man.x > 8.6 * 16 ? w.on("a") ? hits && !leaves(w) ? "their next walk ends on a button again, and the wind stays. " + again : "the wind over there blows while they are on the button. press [go]: they step off the button, and it stops." : "the wind in your way has stopped. go to the left, until the red door." : w.on("a") ? "the red door is open. go left, through it!" : hits ? "press [go] once more: they walk onto the next button, and the door opens." : more ? "they are not there yet: press [go] again, until they stand on the wide button." : "the dotted line misses the next button. " + again;
    // their walk, `d` long, has to end on the small button, then between the two, then on the wide one
    const far = "go to the wall on the far left. there press [watch], walk right onto the small button, press [watch].", d = e ? e.x - 5 - w.bud.x : 0, fits = (x: number) => x + d > 55 && x + d < 79;
    if (!w.tape.some(k => k)) return w.man.x < 2 * 16 ? "right here: press [watch], walk right onto the small button, press [watch]." : far;
    if (w.on("a") && w.bud.x > 3 * 16 && w.bud.x < 6 * 16) return w.man.x < 15.2 * 16 && w.man.y > 170 ? "they hold the wind for you. step into it, on the right." : "up you go. at the top hold left, and stop on the ledge: more wind behind it.";
    if (w.bud.x < 10 * 16 && (d < 36 || d > 62)) return `that walk is too ${d < 36 ? "short" : "long"}. show them a new one: ${far}`;
    if (fits(w.bud.x)) return w.man.x > 13 * 16 ? "press [go]: they walk onto the button, and the wind blows." : "they are in place. go right, almost to the wind, and press [go] there.";
    const at = Math.max(16, 67 - w.tape.length * 1.5);   // roughly: the button, less the walk
    return w.bud.x < 10 * 16 && w.man.x < 5 * 16 && fits(w.man.x) ? "right here: press [watch] twice." : w.man.x < 2 * 16 ? "right here: press [watch], walk right onto the small button, press [watch]." : at > 24 && w.tape.length > 24 && w.bud.x < 10 * 16 ? "they know a short walk. go left of the small button, as far as the walk is long, and press [watch] twice there." : far;
  },
  "It used to be here": () => "they know the way, but the tower has changed. help them through.",
  "Keep up": w => w.loops > 2 && w.mode !== "go" ? "alone it won't hold you. press [go] and jump right after them, not when they are across." : w.loops ? null : "hidden floor: it holds you only for a moment after they stood on it. press [go], let them go first, and jump right after them.",
  "The other way round": () => "a twin who starts at a lit mirror does your moves the other way round. stand in front of it to call them there.",
};

// "Go down" is no help to somebody who doesn't know that you can drop through a thin floor: nothing in the game said so, and one player walked up and down on it until out of calls.
const thin = (w: World) => {   // in the air too: the words must not change with every jump
  if (w.man.on >= 0 || w.mode === "go") return false; if (w.man.ground) return w.standsOnThin(w.man);
  for (let r = Math.floor((w.man.y + 13) / 16) + 1; r < 14; r++) { const a = w.cell(Math.floor((w.man.x + 2) / 16), r), b = w.cell(Math.floor((w.man.x + 8) / 16), r); if (a === "-" || b === "-") return a !== "#" && b !== "#"; if (a === "#" || b === "#") return false; }
  return false;
};
for (const [name, line] of Object.entries(COACH)) COACH[name] = w => { const s = line(w); return s && /go (back )?down|not from (up )?here/.test(s) && thin(w) ? "this floor is thin: press [down], and you drop through it." : s ?? (name === "Stage door" && thin(w) && w.man.y < 160 && !w.on("a") ? "a thin floor: press [down] to drop through it." : null); };

/** Rooms whose line follows what you do. The others are gone after a few seconds. */
export const STAY = new Set(["Up and over", "The top shelf", "Stage door", "Dress rehearsal", "Ferry", "Break a leg", "Understudy", "Amber", "The other way round", "Watch me", "Leg up", "Keep up", "Wait for me", "Right on time", "The cookie jar", "Kite", "Gusts", "Up the clock", "Headwind", "Come up here", "After you", "Mirror stair", "The copying game", "Hold on tight", "There and back", "One more thing"]);

/** Rooms where calling them over is enough: no lesson needed. */
export const CALLS = new Set(["Leg up", "Come up here"]);

export const HINTS: Record<string, string[]> = {
  "Quick change": ["the button is up there, the door is down here. one of you has to be in each place.", "go through the wardrobe ([down]), stand on the button and call them. then go back the way you came."],
  "Wound up": ["the button is behind blue glass. you can't go there, and they don't have to walk.", "stand on the belt just before the glass and call them. then leave them there: the belt does the rest."],
  "First frost": ["they slide on after the last step. too long a walk, and they end in the spikes; too short, and they stop before the button.", "show them a walk of about half a second, call them to the blue glass, and look where the dotted line ends. press [go] when it ends on the button."],
  "Both of us": ["the way out is too high from the middle of the scales, and the pan sinks when you are on it alone.", "your twin has to pull the other pan down. show them a small step to the right, and call them to the edge of the first pit.", "jump over the pit and press [go]. your pan goes up. jump on it, and at once on to the door."],
  "Closing time": ["the button is on the shelf, and the shelf is too high for one jump.", "call them, climb on their head, jump up. on the button, call them again, and go down to the gate."],
  "Opening night": ["amber glass, up there behind the wardrobe. so only they can reach the button.", "stand at the wardrobe and show them: [down], then keep walking right for two seconds. you fall through the glass, but keep walking.", "then call them to the wardrobe, wait at the gate, and press [go]."],
  "Midnight": ["the belts below carry your twin from button to button. you can't get down there: that glass is blue, it holds you, not them.", "first show them two steps to the right. then call them onto the glass. they fall, and ride to the red button.", "go through the red gate, and press [go] between the two gates: the steps take them onto the next belt."],
  "Storm": ["the wind here blows while they stand on the button behind the glass, on the ice.", "show them a walk of a bit more than half a second, call them to the blue glass, and check where the dotted line ends."],
  "House of glass": ["they have to go left, over the amber glass. you can't show them that. but there is a mirror.", "at the mirror, show them a long walk to the right, against the gate if you have to: a second and a half. call them back to the mirror, and press [go]."],
  "The last stair": ["wardrobe, mirror, amber glass: from the wardrobe they must go left, and you can only show them right.", "stand between the wardrobe and the mirror. show them [down], then right for two seconds. call them back there, wait at the gate, press [go]."],
  "Come in": ["hold [move] to run and [jump] to jump. up the steps, to the doorway on the right."],
  "Watch me": ["someone has to stay on the button while you go through the door.", "stand left of the button. press [watch], walk onto the button, press [watch] again.", "walk to the door and press [go]. when your twin is on the button, go through."],
  "Leg up": ["your twin's head is a step.", "stand next to the wall. press [watch] twice without moving. step away, jump on their head, then jump up."],
  "Up and over": ["your twin can make the whole trip if you show them the whole trip.", "start at the far left: press [watch], cross the spikes, stop on the button, press [watch] again.", "drop off the right side of the ledge, stand at the red gate and press [go]."],
  "Come up here": ["the red door is held open from the button. you can't stand there and go through.", "you can't reach your twin down there. but call, and they come, wherever they are.", "stand on the button, press [watch] twice, and walk to the door."],
  "The top shelf": ["one jump from their head is not enough. what if they jump too?", "next to the wall, show them one high jump: [watch], hold [jump], land, [watch].", "stand on their head and press [go]: they jump, with you on top. up there jump again, and hold right."],
  "Amber": ["the button is across the amber, so you can't show them there. show them the same walk somewhere else.", "stand by the red door on the left. press [watch], walk right to the edge of the amber, press [watch].", "now, still at the edge, press [watch] twice to call them. press [go]: they walk just as far again, onto the button."],
  "Understudy": ["the amber steps have the same shape as the wooden ones.", "press [watch] a little before the wooden steps, climb both, press [watch] on top.", "stand the same distance before the amber steps, press [watch] twice, then [go]. use the dotted line to check."],
  "Ferry": ["your twin can cross the amber. you can stand on your twin.", "show them a long walk to the right on the left side, up to the edge. at the edge press [watch] twice.", "jump on their head and press [go]. stand still while they carry you. where the glass stops you both, jump and hold right."],
  "Stage door": ["they copy the keys you press, even if you were walking into a closed door.", "bottom left: press [watch], hold right against the door for about three seconds, press [watch].", "climb up to the button with two dots. it opens their door. now press [go] and they walk all the way."],
  "Break a leg": ["the way up is boarded shut, and the boards are rotten. they give way under anyone who walks on them.", "you can't get past the blue wall, but your twin can. show them a long walk to the right up there.", "go down again, climb to the ledge under the boards and press [go]. when they have walked over them, hold [jump] and right together: up through the hole."],
  "Dress rehearsal": ["the moves that take you over the block on the left take them up onto the amber one.", "far left: press [watch], jump over the block, walk to the edge of the amber, press [watch].", "press [watch] twice there, stand on their head, press [go]. when they are up on the amber block, jump for the ledge."],
  "Wait for me": ["the doors open in this order: red, green, yellow. once you are past the red door you can only press [go] once.", "a lesson is everything between your first move and your last, also standing still. a new lesson replaces the old one: show it all in one go.", "start the lesson on the red button. walk to the green one, stand there for two seconds, then walk back to the yellow one. climb up, go through red, wait at green and press [go]."],
  "Right on time": ["they remember the moves, not the moment. the blue glass stops only you.", "on the floor at the far left: press [watch], walk right up to the blue glass, press [watch]. there press [watch] twice to call them.", "look at the lift behind the glass. press [go] so that it is up when they get to it. they say 'now!' when it fits. nothing is lost if it doesn't: wait, and press [go] again."],
  "The cookie jar": ["they need a step to get up there, and there is none. what about you?", "on the left, show them the whole climb: [watch], onto the block, onto the ledge, [watch].", "call them on the right, as far from the amber as you started from the wooden ledge. then stand where the block would be and press [go]."],
  "Up the clock": ["the amber steps zigzag like the wooden ones. your twin can climb them, with you on their head.", "press [watch] before the wooden steps, climb right and then left, press [watch].", "call them with [watch] twice before the amber steps. stand on their head and press [go], twice."],
  "Let go": ["with the wind blowing you can't get down to the door. without it you can't get over the wall.", "let them hold the wind until you are over the wall.", "then make them leave the button: press [go] again, or call them away. you will fall to the door."],
  "Headwind": ["the red button blows both winds and opens the door. sometimes you need that, sometimes it is in your way.", "show one short walk on the floor: onto a red button, off again, onto the next red one.", "stand at the wind and press [go]. up on the ledge press [go]: the wind stops, walk under it. at the red door press [go] once more."],
  "Gusts": ["their feet make your wind: red button, red wind. green button, green wind. it goes on blowing for a moment after they step off.", "on the floor at the far left, show them a short walk: [watch], walk right onto the red button, [watch]. then climb onto the ledge on the left.", "press [go], and hold right when the red wind blows. rest on the stone in the middle, press [go] again, and hold right through the green wind."],
  "Kite": ["they fly, you hold the string: the green button is their wind.", "on the floor, show them one long walk to the right, nothing after it. climb back up, call them on the top left, then stand on the green button and press [go].", "over the first wall with wind, under the second without, over the third with wind again. if they stop, press [go] again."],
  "The other way round": ["the amber steps on the left are the wooden steps on the right, turned around.", "press [watch] at the start, climb the wooden steps to the right, press [watch] on top.", "stand in front of the mirror, press [watch] twice, then [go]. they climb left."],
  "Mirror stair": ["at every mirror they turn around. so one lesson goes right, left, right, left.", "on the wooden step: press [watch] before it, jump onto it, press [watch].", "call them just before the first amber step, stand on their head and press [go] three times. then jump to the right."],
  "The copying game": ["you go left, they go right: at a mirror they do your moves the other way round.", "their side has a button for every door on your side, just as far from the mirror. what if you both walked at the same time?", "press [watch], hold left against the red door for two seconds, press [watch]. at the mirror press [watch] twice. then press [go] and walk left yourself."],
  "Hold on tight": ["only your twin can cross amber glass. so they have to carry you.", "you can't show them a walk to the right: there is no floor for you. but there is a mirror.", "press [watch], hold left for three seconds, also against the wall, press [watch]. at the mirror press [watch] twice, jump onto their head, and press [go]."],
  "There and back": ["one lesson, two ways: first turned around by the mirror, then straight.", "press [watch] at the mirror, walk right up to the stone block on the right, press [watch]. back at the mirror press [watch] twice.", "press [go]: they open the first door. the blue glass stops you, so climb: wooden step, then up through the thin floor. go in, and press [go] again: they walk to the second button."],
  "It used to be here": ["they walk the way they remember, but the floor is gone and there is a gate. you can hold both from up here.", "stand on the first button and press [go]. when they are over the gap, run to the second button.", "once the gate has let them through, run back to the first button: there is one more gap."],
  "After you": ["only they can stand on amber glass, so only they can reach the button. but there is a gap in their way.", "your head is as good as a floor. where would you have to stand?", "on the left press [watch], hold right up to the wall, press [watch]. then stand on the little lift in the gap, and press [go]: they walk over you, and the button lifts you."],
  "One more thing": ["one lesson, used twice: first they carry you, then you carry them. they start at a mirror, so they do it the other way round.", "show them block and ledge on the left, starting at the first mirror. then ride on their head over the amber: [go].", "the blue wall lets only them through. stand just before it, where their first hop lands (watch the dotted line), and press [go]. your head is the block now."],
  "Keep up": ["the floor is there for you only while they have just stood on it. watching first and going alone doesn't work.", "press [go]. they take a run-up from the wall. then do what they do half a second later: right over two floors, up the wind, wait for them there, then left again."],
};

/** The long floors have hints for every part: from which column on. */
export const LATER: Record<string, [number, string[]][]> = {
  "Closing time": [[16, ["the button is in a hole, and the hole is too deep to jump out of alone.", "jump in, stand on the button, call them, and leave over their head. they stay on it."]], [30, ["too high even from their head. they have to jump as well, and the spikes keep them a step away from the wall.", "show them a jump on the spot. call them right before the spikes, stand on their head, press [go], and jump again at the top of their jump, to the right."]]],
  "Opening night": [[18, ["your twin has to carry you over the glass, and jump the gap in it with you on their head.", "the planks above are as long as the first piece of glass: practise there. short walk, long jump, and then on walking against the wall.", "call them to the edge, stand on their head, press [go], and keep still. if they jump too early or too late, change the length of the first walk."]], [34, ["blue glass holds you. it does not hold them.", "call them onto the blue glass: they fall through it. they still know how to walk right, so press [go], and they end on the button."]]],
  "Midnight": [[18, ["this button is on a belt. whoever stands still is carried off it.", "they must walk against the belt the whole time. show them that right here: walk against the wall for four or five seconds.", "call them to the button, press [go], and hurry up and over to the yellow gate while they walk."]], [38, ["the lift is one jump too low.", "call them while you stand on the lift. at the top, use their head."]]],
  "Storm": [[7, ["down there one of you flies and the other holds the button. they need a very long walk for that.", "show them now, along this roof: right, for two seconds, and don't stop for the edge."]], [18, ["you hold the green button, they walk into the wind. it carries them over the spikes.", "call them next to you, stand on the button and press [go]. at the other end they stand on the red button, and the red wind lifts you.", "is their walk too short? push against the wall on the left of the roof above, or against any wall, to show a longer one."]], [24, ["ice takes a long run-up.", "start all the way on the left, and jump at the very edge."]]],
  "House of glass": [[17, ["the scales again, but now the first pan is on the left of the mirror.", "what they know still works. call them to the mirror, jump over to the far edge, and press [go]. your pan goes up: jump, and jump on."]], [35, ["the last glass is for them alone. let them carry you.", "here is no mirror, so they walk right again. call them to the edge, stand on their head, press [go]."]]],
  "The last stair": [[17, ["the button is on a belt again, and the green wind blows only while somebody is on it.", "show them a long walk against the wall, four seconds. call them there, press [go], and go over the top into the wind. keep to the right."]], [32, ["the scales, one last time: they pull one pan down, and yours goes up.", "what they know is still a walk to the right. call them to the edge of the pit, jump over it, press [go], and take the high pan before it sinks."]]],
};
export function hintsAt(room: string, col: number): string[] { let h = HINTS[room] ?? []; for (const [c, l] of LATER[room] ?? []) if (col >= c) h = l; return h; }

/** What the keys do at this moment, for the line along the top. */
export function cue(w: World, roof: boolean): string {
  if (roof || w.dead) return "";
  if (w.mode === "watch") return w.rec.some(k => k) ? "showing them...   [watch] stop   [go] stop, and they start" : "showing them: now move   or [watch] again: just come here";
  if (w.mode === "go") return w.own ? "your twin is showing the way   [go] stop" : "your twin does the moves you showed   [go] stop";
  if (w.man.ground && w.robeAt(w.man)) return "[down] through the wardrobe   [watch] show your twin" + (w.tape.length ? "   [go]" : "");
  if (w.own) return "[go] your twin shows the way   [watch] show new moves";
  return (w.tape.length ? "[go] your twin does your moves   [watch] show new moves" : "[watch] show your twin");
}

/** Help that says "call them" also says how: whoever comes back after a week, or skips a room, has forgotten it. */
export const keyed = (s: string) => s.includes("[watch] twice") ? s : s.replace(/\bcall them( away)?/, m => `${m} ([watch] twice)`);
for (const l of [...Object.values(HINTS), ...Object.values(LATER).flatMap(p => p.map(q => q[1]))]) l.forEach((s, i) => { l[i] = keyed(s); });
