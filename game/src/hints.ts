// The words that explain things. [watch], [go]... become the player's own keys.
//   COACH  what to press next, shown until the idea has landed (the first rooms of each new thing)
//   HINTS  asked for with the hint key, one at a time: first what stops you, last how to do it
import type { World } from "./sim.ts";

export const HOW = [
  "buddy copies your moves. you teach him, then he repeats them.",
  "1.  press [watch]. buddy jumps to you and watches.",
  "2.  do the moves: walk, jump, throw.",
  "3.  press [go] to end. now he knows them.",
  "4.  press [go] again. he does the same moves, starting where he stands.",
  "to only call him over: press [watch] [go] standing still. he keeps the moves he knows. made a mistake? [watch] starts over.",
  "the dotted line shows where he will go.",
  "stuck? [hint] gives a hint. [restart] resets the room.",
];

const onButton = (w: World, c: string) => w.buttons.some(b => b.c === c && w.bud.x + 10 > b.x * 16 + 2 && w.bud.x < b.x * 16 + 14 && Math.abs(w.bud.y + 14 - (b.y + 1) * 16) < 3);

/** One line about what to do right now, or null. Keyed by the room's name, so renumbering is safe. */
export const COACH: Record<string, (w: World) => string | null> = {
  "Come in": () => "get to the lit doorway. it is the way up in every room.",
  "Watch me": w => {
    if (w.mode === "watch") return w.on("a") ? "you are on the button. press [go] to end the lesson." : "buddy is watching. walk right, onto the button.";
    if (w.mode === "go") return "buddy is doing what you did.";
    if (onButton(w, "a")) return "buddy is holding the door open. go through!";
    if (!w.tape.length) return "the door is open only while someone stands on the button. teach buddy: stand here and press [watch]";
    return w.loops ? "buddy missed the button. teach him again: start left of it, end on it." : "now he knows it. press [go] and he will do it too.";
  },
  "Leg up": w => w.mode === "watch" ? "stand still and press [go]." : w.bud.x > 180 && w.bud.x > 0 ? "now jump on his head, and from there up the wall." : "too high for one jump. stand by the wall and press [watch] [go] to call buddy.",
  "Amber": () => "only buddy can stand on amber glass. you fall through it.",
  "Thin ice": () => "blue glass is the opposite: it holds you, but not buddy.",
  "Again": () => "he starts from wherever he stopped, so you can press [go] again and again.",
  "Heavy": w => w.man.key >= 0 ? "a key makes you heavy: low jumps. press [use] to throw it." : "walk into the key to pick it up. it opens the lock.",
  "The other way round": () => "in front of a mirror buddy does your moves the other way: left is right.",
  "He goes first": w => w.mode === "go" ? "watch where he walks." : "this time he knows the way. press [go]",
};

export const HINTS: Record<string, string[]> = {
  "Come in": ["jump up the platforms: right first, then back left to the doorway."],
  "Watch me": ["someone has to stay on the button while you go through the door.", "stand left of the button. press [watch], walk onto the button, press [go].", "walk to the door and press [go]. when buddy is on the button, go through."],
  "Leg up": ["buddy's head is a step.", "stand next to the wall. press [watch] [go] without moving. step away, jump on his head, then jump up."],
  "Up and over": ["buddy can make the whole trip if you show him the whole trip.", "start at the far left: press [watch], cross the spikes, stop on the button, press [go].", "drop down to the door on the right and press [go]."],
  "Come up here": ["the gap above you is too high alone. use buddy as a step.", "once you are up, press [watch] [go]: he comes to you from anywhere.", "up there, press [watch], walk right onto the button, press [go]. press [go] again, then run left and drop through the door."],
  "Operator": ["the lift moves only while someone stands on the button.", "press [watch] left of the button, walk onto it, press [go]. press [go] again and buddy works the lift.", "wait for the lift at the bottom, ride it up, and jump off right."],
  "Two is taller": ["one jump from his head is not enough. what if he jumps too?", "next to the wall, teach him one high jump: [watch], hold [jump], land, [go].", "stand on his head and press [go]. jump again at the top of his jump."],
  "Come along": ["each button makes one bridge solid. buddy has to work both, one after the other.", "teach him to walk left onto the first button, press [go], and cross the first bridge.", "stand on the second button and press [watch] [go]. he appears there, and you can cross."],
  "Amber": ["the button is across the amber, so you can't show him there. show him the same walk somewhere else.", "stand by the door on the left. press [watch], walk right to the edge of the amber, press [go].", "now, still at the edge, press [watch] [go] to call him. press [go]: he walks just as far again, onto the button."],
  "The same stairs": ["the amber steps have the same shape as the wooden ones.", "press [watch] a little before the wooden steps, climb both, press [go] on top.", "stand the same distance before the amber steps, press [watch] [go], then [go] again. use the dotted line to check."],
  "Ferry": ["buddy can cross the amber. you can stand on buddy.", "teach him a long walk to the right on the left side, up to the edge.", "at the edge press [watch] [go], jump on his head, and press [go]."],
  "Thin ice": ["the button is under the blue glass. buddy falls through it.", "stand on the glass right above the button and press [watch] [go]. he drops onto it."],
  "As if it were open": ["he copies the keys you press, even if you were walking into a closed door.", "bottom left: press [watch], hold right against the door for about three seconds, press [go].", "climb up to the button with two dots. it opens his door. now press [go] and he walks all the way."],
  "Dress rehearsal": ["the amber has the same shape as the block on the left.", "far left: press [watch], jump over the block, walk to the edge of the amber, press [go].", "press [watch] [go] there, stand on his head, press [go]. when he is up on the amber block, jump for the ledge."],
  "Wind up": ["nobody to teach here. ride the moving platform to the right.", "get off at the thin floor on the right, jump back left onto the cracked floor, then up to the doorway. it breaks, so don't wait."],
  "Again": ["each amber step is like the wooden one, only higher. one lesson, used four times.", "press [watch] left of the wooden step, hop onto it and off the other side, press [go].", "call him with [watch] [go] a little before the first amber step. press [go] each time he stops, until he is on the button. then leave by the door."],
  "Your turn, my turn": ["buddy has to stop on the first button, then go on to the second. same walk both times.", "bottom left: press [watch], walk right onto the first button, press [go]. climb up.", "press [go]: the first door opens. stand on the upper button to open his door, and press [go] again."],
  "Elevator": ["the amber steps zigzag like the wooden ones. ride him up.", "press [watch] before the wooden steps, climb right and then left, press [go].", "call him with [watch] [go] before the amber steps. stand on his head and press [go], twice."],
  "Low bridge": ["ride buddy over the amber. the blue block stops you, not him.", "teach him a short walk on the left. call him at the edge, stand on his head and press [go], again and again.", "when you reach the blue block, let him walk under it while you jump over it and land on him again."],
  "Baton": ["you and buddy open doors for each other: one lesson, three turns.", "bottom left: press [watch], walk onto the first button, press [go]. climb up and press [go].", "each time a door opens, go to the next upper button, stand on it and press [go] again."],
  "Heavy": ["you can't climb with the key. but you can throw it.", "stand a few steps before the ledge and press [use]. the key lands up there. climb after it and carry it to the lock."],
  "Throw first": ["with the key you can't jump the gap. so the key goes first.", "at the edge press [use] to throw it over, then jump after it."],
  "Hand it over": ["the blue wall stops you, not buddy and not the key.", "teach him: walk right, walk back left, press [use] while facing left. the walk must be as long as from the wall to the key.", "call him at the wall with [watch] [go], step back, press [go]. he fetches the key and throws it to you."],
  "Downstairs neighbour": ["buddy can throw the key up through the blue glass to you.", "teach him: one step right, then [use]. call him just left of the key with [watch] [go].", "stand on the blue glass above him and press [go]. catch the key and throw it up to the lock."],
  "Errand": ["buddy can carry a key across the amber and open the lock himself.", "teach him a long walk: from the left wall to the edge of the amber. call him at the edge with [watch] [go].", "pick up the key and throw it to him from a few steps left. press [go]. he opens the lock and stands on the button."],
  "Hall of springs": ["the springs throw you up. steer while you fly.", "left spring, then right to the low spring, then the one on the right, then left to the doorway."],
  "The other way round": ["the amber steps on the left are the wooden steps on the right, turned around.", "press [watch] at the start, climb the wooden steps to the right, press [go] on top.", "stand in front of the mirror, press [watch] [go], then [go] again. he climbs left."],
  "Mirror stair": ["at every mirror he turns around. so one lesson goes right, left, right, left.", "on the wooden step: press [watch] before it, jump onto it, press [go].", "call him just before the first amber step, stand on his head and press [go] four times. then jump to the right."],
  "Backwards ferry": ["ride him to the left. the block on the right has the shape of the amber one.", "press [watch] just right of the mirror, walk right and climb the block, press [go].", "at the mirror press [watch] [go], stand on his head, press [go]. jump to the ledge from the top."],
  "There and back": ["one lesson, two ways: first turned around by the mirror, then straight.", "press [watch] at the mirror, walk right about as far as you can, press [go]. back at the mirror press [watch] [go].", "climb up on the left and press [go]: he opens the first door. go in and press [go] again: he walks to the second button."],
  "He goes first": ["there is a floor you can't see. buddy knows it.", "press [go] and follow where he walked."],
  "Do as he does": ["the steps are hidden. press [go] and watch where he lands.", "do the same jumps he did. steps he touched stay visible."],
  "One more thing": ["everything at once: a climb, a mirror, a key and a ride.", "teach him the hop onto the wooden step. call him with [watch] [go] just before the first amber step.", "fetch the key, jump onto his head, and press [go] each time he stops. he turns at the mirror. at the top, walk to the lock."],
};

/** What the keys do at this moment, for the line along the top. */
export function cue(w: World, roof: boolean): string {
  if (roof || w.dead) return "";
  const thrown = w.man.key >= 0 ? "   [use] throw" : "";
  if (w.mode === "follow") return "buddy just follows you here" + thrown;
  if (w.level.lead) return w.mode === "go" ? "buddy is showing the way" : "[go] buddy shows the way";
  if (w.mode === "watch") return w.rec.some(k => k) ? "buddy is watching   [go] end   [watch] start over" + thrown : "buddy is watching: now move   or [go] end";
  if (w.mode === "go") return "buddy is copying you   [go] end" + thrown;
  return (w.tape.length ? "[go] buddy goes   [watch] come here and watch" : "[watch] buddy, come here and watch") + thrown;
}
