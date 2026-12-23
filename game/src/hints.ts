// The words that explain things. [watch], [go]... become the player's own keys.
//   COACH  what to press next, shown until the idea has landed (the first rooms of each new thing)
//   HINTS  asked for with the hint key, one at a time: first what stops you, last how to do it
import type { World } from "./sim.ts";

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

const onButton = (w: World, c: string) => w.buttons.some(b => b.c === c && w.bud.x + 10 > b.x * 16 + 2 && w.bud.x < b.x * 16 + 14 && Math.abs(w.bud.y + 14 - (b.y + 1) * 16) < 3);

/** One line about what to do right now, or null. Keyed by the room's name, so renumbering is safe. */
export const COACH: Record<string, (w: World) => string | null> = {
  "Come in": () => "get to the lit doorway. it is the way up in every room.",
  "Watch me": w => {
    if (w.mode === "watch") return w.on("a") ? "you are on the button. press [watch] to stop." : "your twin is watching. walk right, onto the button.";
    if (w.mode === "go") return "your twin is doing what you did.";
    if (onButton(w, "a")) return "your twin is holding the door open. go through!";
    if (!w.tape.length) return "the door is open only while someone stands on the button. show your twin: stand here and press [watch]";
    return w.loops ? "your twin missed the button. show them again: start left of it, end on it." : "now they know it. press [go] and they will do it too.";
  },
  "Leg up": w => w.mode === "watch" ? "stand still and press [watch] again." : w.bud.x > 180 && w.bud.x > 0 ? "now jump on their head, and from there up the wall." : "too high for one jump. stand by the wall and press [watch] twice to call your twin.",
  "Amber": () => "only your twin can stand on amber glass. you fall through it.",
  "Thin ice": () => "blue glass is the opposite: it holds you, but not your twin.",
  "Again": () => "they start from wherever they stopped, so you can press [go] again and again.",
  "Lift off": () => "step into the wind. it lifts you, and you can steer.",
  "Hold the wind": () => "this wind blows only while someone stands on the button with the same dots.",
  "Keep up": w => w.loops ? null : "the floor is hidden, and it breaks after a moment. press [go] and stay close behind them!",
  "The other way round": () => "in front of a mirror your twin does your moves the other way: left is right.",
  "They go first": w => w.mode === "go" ? "watch where they walk." : "this time they know the way. press [go]",
};

/** Rooms whose line follows what you do. The others are gone after a few seconds. */
export const STAY = new Set(["Watch me", "Leg up", "They go first", "Keep up"]);

export const HINTS: Record<string, string[]> = {
  "Come in": ["jump up the platforms: right first, then back left to the doorway."],
  "Watch me": ["someone has to stay on the button while you go through the door.", "stand left of the button. press [watch], walk onto the button, press [watch] again.", "walk to the door and press [go]. when your twin is on the button, go through."],
  "Leg up": ["your twin's head is a step.", "stand next to the wall. press [watch] twice without moving. step away, jump on their head, then jump up."],
  "Up and over": ["your twin can make the whole trip if you show them the whole trip.", "start at the far left: press [watch], cross the spikes, stop on the button, press [watch] again.", "drop down to the door on the right and press [go]."],
  "Come up here": ["the gap above you is too high alone. use your twin as a step.", "once you are up, press [watch] twice: they come to you from anywhere.", "up there, press [watch], walk right onto the button, [watch]. press [go], then run left and drop through the door."],
  "Operator": ["the lift moves only while someone stands on the button.", "press [watch] left of the button, walk onto it, press [watch]. press [go] and your twin works the lift.", "wait for the lift at the bottom, ride it up, and jump off right."],
  "Two is taller": ["one jump from their head is not enough. what if they jump too?", "next to the wall, show them one high jump: [watch], hold [jump], land, [watch].", "stand on their head and press [go]. jump again at the top of their jump."],
  "Come along": ["each button makes one bridge solid. your twin has to work both, one after the other.", "show them to walk left onto the first button, press [go], and cross the first bridge.", "stand on the second button and press [watch] twice. they appear there, and you can cross."],
  "Amber": ["the button is across the amber, so you can't show them there. show them the same walk somewhere else.", "stand by the door on the left. press [watch], walk right to the edge of the amber, press [watch].", "now, still at the edge, press [watch] twice to call them. press [go]: they walk just as far again, onto the button."],
  "The same stairs": ["the amber steps have the same shape as the wooden ones.", "press [watch] a little before the wooden steps, climb both, press [watch] on top.", "stand the same distance before the amber steps, press [watch] twice, then [go]. use the dotted line to check."],
  "Ferry": ["your twin can cross the amber. you can stand on your twin.", "show them a long walk to the right on the left side, up to the edge.", "at the edge press [watch] twice, jump on their head, and press [go]."],
  "Thin ice": ["the button is under the blue glass. your twin falls through it.", "stand on the glass right above the button and press [watch] twice. they drop onto it."],
  "As if it were open": ["they copy the keys you press, even if you were walking into a closed door.", "bottom left: press [watch], hold right against the door for about three seconds, press [watch].", "climb up to the button with two dots. it opens their door. now press [go] and they walk all the way."],
  "Dress rehearsal": ["the amber has the same shape as the block on the left.", "far left: press [watch], jump over the block, walk to the edge of the amber, press [watch].", "press [watch] twice there, stand on their head, press [go]. when they are up on the amber block, jump for the ledge."],
  "Wind up": ["nothing to show here. ride the moving platform to the right.", "get off at the thin floor on the right, jump back left onto the cracked floor, then up to the doorway. it breaks, so don't wait."],
  "Again": ["each amber step is like the wooden one, only higher. one lesson, used four times.", "press [watch] left of the wooden step, hop onto it and off the other side, press [watch].", "call them with [watch] twice a little before the first amber step. press [go] each time they stop, until they are on the button. then leave by the door."],
  "Your turn, my turn": ["your twin has to stop on the first button, then go on to the second. same walk both times.", "bottom left: press [watch], walk right onto the first button, press [watch]. climb up.", "press [go]: the first door opens. stand on the upper button to open their door, and press [go] again."],
  "Elevator": ["the amber steps zigzag like the wooden ones. ride them up.", "press [watch] before the wooden steps, climb right and then left, press [watch].", "call them with [watch] twice before the amber steps. stand on their head and press [go], twice."],
  "Low bridge": ["ride your twin over the amber. the blue block stops you, not them.", "show them a short walk on the left. call them at the edge, stand on their head and press [go], again and again.", "when you reach the blue block, let them walk under it while you jump over it and land on them again."],
  "Baton": ["you and your twin open doors for each other: one lesson, three turns.", "bottom left: press [watch], walk onto the first button, press [watch]. climb up and press [go].", "each time a door opens, go to the next upper button, stand on it and press [go] again."],
  "Lift off": ["the wind carries you to the top of its column. push sideways to step off.", "ride the first wind onto the ledge. run right and jump into the second wind, then float over to the doorway."],
  "Hold the wind": ["your twin can hold the button while you fly.", "press [watch] left of the button, walk onto it, press [watch]. press [go] and step into the wind."],
  "Same walk, other sky": ["you can't get to that wind, but your twin can walk through blue glass. what happens to a long walk right when there is wind in the way?", "press [watch] near the door, run right, and keep pushing against the glass for about two seconds. press [watch].", "at the glass press [watch] twice, then [go]. they walk into the wind, float up and land on the button."],
  "Up you go": ["first they lift you, then you lift them. one short walk does all of their part.", "show them the walk from the start onto the button and press [go]. float up on the left.", "stand on the upper button and press [go]: they walk into their wind. when they float at the top press [go] once more. they step onto the last button."],
  "Don't look down": ["the cracked floor breaks soon after you touch it, but it grows back. keep moving.", "right along the bottom, up the wind, back left over the cracked floor, up the other wind, and right to the doorway."],
  "Hall of springs": ["the springs throw you up. steer while you fly.", "left spring, then right to the low spring, then the one on the right, then left to the doorway."],
  "The other way round": ["the amber steps on the left are the wooden steps on the right, turned around.", "press [watch] at the start, climb the wooden steps to the right, press [watch] on top.", "stand in front of the mirror, press [watch] twice, then [go]. they climb left."],
  "Mirror stair": ["at every mirror they turn around. so one lesson goes right, left, right, left.", "on the wooden step: press [watch] before it, jump onto it, press [watch].", "call them just before the first amber step, stand on their head and press [go] four times. then jump to the right."],
  "Backwards ferry": ["ride them to the left. the block on the right has the shape of the amber one.", "press [watch] just right of the mirror, walk right and climb the block, press [watch].", "at the mirror press [watch] twice, stand on their head, press [go]. jump to the ledge from the top."],
  "There and back": ["one lesson, two ways: first turned around by the mirror, then straight.", "press [watch] at the mirror, walk right about as far as you can, press [watch]. back at the mirror press [watch] twice.", "climb up on the left and press [go]: they open the first door. go in and press [go] again: they walk to the second button."],
  "They go first": ["there is a floor you can't see. your twin knows it.", "press [go] and follow where they walked."],
  "Do as they do": ["the steps are hidden. press [go] and watch where they land.", "do the same jumps they did. steps they touched stay visible."],
  "One more thing": ["everything at once: a climb, a mirror and a ride. and only they can reach the last button.", "show them the hop onto the wooden step. call them with [watch] twice just before the first amber step.", "stand on their head and press [go] each time they stop. they turn at the mirror. at the top they hold the door for you."],
  "Keep up": ["press [go] and follow right behind them. the floor they show you breaks, then grows back.", "right over the hidden floor, up the wind, then left again to the doorway. floor you have seen stays visible."],
};

/** What the keys do at this moment, for the line along the top. */
export function cue(w: World, roof: boolean): string {
  if (roof || w.dead) return "";
  if (w.mode === "follow") return "your twin just follows you here";
  if (w.level.lead) return w.mode === "go" ? "your twin is showing the way" : "[go] your twin shows the way";
  if (w.mode === "watch") return w.rec.some(k => k) ? "showing them...   [watch] stop   [go] stop, and they start" : "showing them: now move   or [watch] again: just come here";
  if (w.mode === "go") return "your twin is copying you   [go] stop them";
  return (w.tape.length ? "[go] your twin does your moves   [watch] show new moves" : "[watch] show your twin");
}
