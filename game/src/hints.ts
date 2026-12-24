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

const onButton = (w: World, c: string) => w.buttons.some(b => b.c === c && w.bud.x + 10 > b.x * 16 && w.bud.x < b.x * 16 + 16 && Math.abs(w.bud.y + 14 - (b.y + 1) * 16) < 3);

/** One line about what to do right now, or null. Keyed by the room's name, so renumbering is safe. */
export const COACH: Record<string, (w: World) => string | null> = {
  "Come in": () => "get to the lit doorway. it is the way up in every room.",
  "Watch me": w => {
    if (w.mode === "watch") return w.on("a") ? "you are on the button. press [watch] to stop." : "they are watching. now walk onto the button.";
    if (w.mode === "go") return "your twin is doing what you did.";
    if (onButton(w, "a")) return "your twin is holding the door open. go through!";
    if (!w.tape.length) return "press [watch]. your twin comes to you and watches what you do.";
    return w.loops ? "your twin missed the button. show them again: start left of it, end on it." : w.on("a") ? "now they know that walk. go and stand at the red gate, then press [go]." : "press [go]. they walk as you did.";
  },
  "Leg up": w => w.mode === "watch" ? "stand still and press [watch] again." : w.bud.x > 180 && w.bud.x > 0 ? "now jump on their head, and from there up the wall." : "too high for one jump. stand by the wall and press [watch] twice to call your twin.",
  "The top shelf": w => {   // only for whoever is still down there after 20 seconds
    if (w.frame < 1200 || w.man.y < 110) return null;
    if (w.mode === "watch") return "one high jump: hold [jump]. when you have landed, press [watch].";
    if (!w.tape.length) return "their head isn't high enough. unless they jump too. show them: stand by the wall and press [watch].";
    return w.man.on === 1 ? w.mode === "go" ? "now, at the top: jump!" : "press [go]. at the top of their jump, jump too." : "now stand on their head. press [watch] twice if you need them at the wall.";
  },
  "Amber": w => w.deaths ? "you fall through amber glass, your twin doesn't. show them the same walk where you can walk it." : "only your twin can stand on amber glass. you fall through it.",
  "Understudy": w => w.bud.on === 0 ? "you stood in their way. call them again, then step aside before you press [go]." : null,
  "Break a leg": w => [...w.crumble.values()].some(k => k < 0) ? "the hole closes again after a few seconds." : null,
  "Ferry": () => "blue glass is the opposite of amber: it holds you, but not your twin.",
  "Let go": w => w.man.y < 150 ? null : "wind lifts you and holds you up. this one blows only while someone stands on the button.",
  "It used to be here": () => "they know the way, but the tower has changed. help them through.",
  "Keep up": w => w.loops ? null : "hidden floor that breaks after a moment. press [go]. watch first, or stay close behind them!",
  "The copying game": () => "in this glass your twin does what you do at the same moment, the other way round.",
  "The other way round": () => "a twin who starts at a lit mirror does your moves the other way round. stand in front of it to call them there.",
};

/** Rooms whose line follows what you do. The others are gone after a few seconds. */
export const STAY = new Set(["The top shelf", "Break a leg", "Understudy", "Amber", "The other way round", "Watch me", "Leg up", "Keep up"]);

export const HINTS: Record<string, string[]> = {
  "Come in": ["hold [move] to run and [jump] to jump. up the steps, to the doorway on the right."],
  "Watch me": ["someone has to stay on the button while you go through the door.", "stand left of the button. press [watch], walk onto the button, press [watch] again.", "walk to the door and press [go]. when your twin is on the button, go through."],
  "Leg up": ["your twin's head is a step.", "stand next to the wall. press [watch] twice without moving. step away, jump on their head, then jump up."],
  "Up and over": ["your twin can make the whole trip if you show them the whole trip.", "start at the far left: press [watch], cross the spikes, stop on the button, press [watch] again.", "drop off the right side of the ledge, stand at the red gate and press [go]."],
  "Come up here": ["the red door is held open from the button up there. you can't do both.", "you can't lift them up. but call, and they come, however high you are.", "climb first: their head is your step. stand on the button, press [watch] twice, and walk to the door."],
  "The top shelf": ["one jump from their head is not enough. what if they jump too?", "next to the wall, show them one high jump: [watch], hold [jump], land, [watch].", "stand on their head and press [go]. jump again at the top of their jump."],
  "Amber": ["the button is across the amber, so you can't show them there. show them the same walk somewhere else.", "stand by the door on the left. press [watch], walk right to the edge of the amber, press [watch].", "now, still at the edge, press [watch] twice to call them. press [go]: they walk just as far again, onto the button."],
  "Understudy": ["the amber steps have the same shape as the wooden ones.", "press [watch] a little before the wooden steps, climb both, press [watch] on top.", "stand the same distance before the amber steps, press [watch] twice, then [go]. use the dotted line to check."],
  "Ferry": ["your twin can cross the amber. you can stand on your twin. the blue block stops only you.", "show them a long walk to the right on the left side, up to the edge. at the edge press [watch] twice.", "jump on their head and press [go]. stand still while they carry you. at the blue block, jump and hold right: they walk on under it."],
  "Stage door": ["they copy the keys you press, even if you were walking into a closed door.", "bottom left: press [watch], hold right against the door for about three seconds, press [watch].", "climb up to the button with two dots. it opens their door. now press [go] and they walk all the way."],
  "Break a leg": ["the way up is boarded shut, and the boards are rotten. they give way under anyone who walks on them.", "you can't get past the blue wall, but your twin can. show them a long walk to the right up there.", "go down again, climb to the ledge under the boards and press [go]. when they have walked over them, jump up through the hole."],
  "Dress rehearsal": ["the amber has the same shape as the block on the left.", "far left: press [watch], jump over the block, walk to the edge of the amber, press [watch].", "press [watch] twice there, stand on their head, press [go]. when they are up on the amber block, jump for the ledge."],
  "Wait for me": ["the doors open in this order: red, green, yellow. once you are past the red door you can only press [go] once.", "a lesson is everything between your first move and your last, also standing still.", "start the lesson on the red button. walk to the green one, stand there for two seconds, then walk back to the yellow one. climb up, go through red, wait at green and press [go]."],
  "The cookie jar": ["they need a step to get up there, and there is none. what about you?", "on the left, show them the whole climb: [watch], onto the block, onto the ledge, [watch].", "call them on the right, as far from the amber as you started from the wooden ledge. then stand where the block would be and press [go]."],
  "Side by side": ["their buttons open your doors, and yours open theirs. nobody can stop and wait here.", "show them a long walk to the right. a closed door is fine: they learn the keys you hold.", "call them on the top left. go back down to the left wall, press [go] and walk with them, step for step."],
  "Up the clock": ["the amber steps zigzag like the wooden ones. ride them up.", "press [watch] before the wooden steps, climb right and then left, press [watch].", "call them with [watch] twice before the amber steps. stand on their head and press [go], twice."],
  "Let go": ["with the wind blowing you can't get down to the door. without it you can't get over the wall.", "let them hold the wind until you are over the wall.", "then make them leave the button: press [go] again, or call them. you will fall to the door."],
  "Headwind": ["the red button blows both winds and opens the door. sometimes you need that, sometimes it is in your way.", "one short walk is enough: onto the first button, off again, onto the second.", "stand at the wind and press [go]. up on the ledge press [go]: the wind stops, walk under it. at the red door press [go] once more."],
  "Tailwind": ["you can't get to that wind, but your twin can walk through blue glass. what happens to a long walk right when there is wind in the way?", "press [watch] near the door, run right, and keep pushing against the glass for about two seconds. press [watch].", "at the glass press [watch] twice, then [go]. they walk into the wind, float up and land on the button."],
  "Kite": ["they fly, you hold the string: the green button is their wind.", "show them a long walk to the right, and call them on the top left. then go and stand on the green button and press [go].", "over the first wall with wind, under the second without, over the third with wind again. if they stop, press [go] again."],
  "Up you go": ["first they lift you, then you lift them. one short walk does all of their part.", "show them the walk from the start onto the button and press [go]. float up on the left.", "stand on the upper button and press [go]: they walk into their wind. when they float at the top press [go] once more. they step onto the last button."],
  "The other way round": ["the amber steps on the left are the wooden steps on the right, turned around.", "press [watch] at the start, climb the wooden steps to the right, press [watch] on top.", "stand in front of the mirror, press [watch] twice, then [go]. they climb left."],
  "Mirror stair": ["at every mirror they turn around. so one lesson goes right, left, right, left.", "on the wooden step: press [watch] before it, jump onto it, press [watch].", "call them just before the first amber step, stand on their head and press [go] four times. then jump to the right."],
  "The copying game": ["two walls apart, you move as one: when you go left, they go right.", "each button opens a door for the other. walls stop one of you while the other walks on.", "hold right until they are up on the wind. then go left, and keep your eyes on them: jump when they are at the gap."],
  "Out of step": ["you move together, but a wall can hold one of you while the other walks on.", "go left as far as you can. now they are too far away for the second button. how do you get them closer without moving much yourself?", "the yellow door behind you is a wall now. walk into it until they are close to the middle, then go left again."],
  "There and back": ["one lesson, two ways: first turned around by the mirror, then straight.", "press [watch] at the mirror, walk right up to the block, press [watch]. back at the mirror press [watch] twice.", "climb up on the left and press [go]: they open the first door. go in and press [go] again: they walk to the second button."],
  "It used to be here": ["they walk the way they remember, but the floor is gone and there is a gate. you can hold both from up here.", "stand on the first button and press [go]. when they are over the gap, run to the second button.", "once the gate has let them through, run back to the first button: there is one more gap."],
  "After you": ["only they can reach the button that lifts the little lift. they need a step as high as the block on the left.", "stand on the lift: now you are as high as that block.", "show them block and ledge on the left. call them as far from the lift as you started from the block. stand on the lift, watch the dotted line, and press [go]."],
  "One more thing": ["one lesson, used twice: first they carry you, then you carry them.", "show them block and ledge on the left, starting at the first mirror. then ride on their head over the amber: [go].", "the blue wall lets only them through. stand just before it, where their first hop lands (watch the dotted line), and press [go]. your head is the block now."],
  "Keep up": ["press [go] and follow right behind them. the floor they show you breaks, then grows back.", "right over the hidden floor, up the wind, then left again to the doorway. floor you have seen stays visible."],
};

/** What the keys do at this moment, for the line along the top. */
export function cue(w: World, roof: boolean): string {
  if (roof || w.dead) return "";
  if (w.level.glass) return "you move, your twin moves";
  if (w.mode === "follow") return "your twin just follows you here";
  if (w.level.lead) return w.mode === "go" ? "your twin is showing the way" : "[go] your twin shows the way";
  if (w.mode === "watch") return w.rec.some(k => k) ? "showing them...   [watch] stop   [go] stop, and they start" : "showing them: now move   or [watch] again: just come here";
  if (w.mode === "go") return "your twin is copying you   [go] stop them";
  return (w.tape.length ? "[go] your twin does your moves   [watch] show new moves" : "[watch] show your twin");
}
