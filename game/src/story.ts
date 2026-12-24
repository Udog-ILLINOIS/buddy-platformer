// What the twins say. Orange doesn't know who they are; the questions change on the way up.
// (First-draft words, to be replaced by the author's own.) 0 = blue, 1 = orange.
export type Line = [0 | 1, string];
export const TALK: Record<string, Line[]> = {
  "Come in": [[1, "who are you?"], [0, "your twin."], [1, "then who am i?"], [0, "come on. i'll show you."]],
  "Leg up": [[0, "don't worry. i'm not leaving without you."]],
  "Come up here": [[1, "that picture up there. is it us?"], [0, "it is. let's take it along."]],
  "The top shelf": [[1, "have we done this before?"], [0, "every day."]],
  "Amber": [[1, "did i like it here?"], [0, "you loved it."]],
  "Break a leg": [[1, "break a leg? i'd rather not."], [0, "it only means good luck."]],
  "Dress rehearsal": [[1, "my feet know this. i don't."]],
  "The cookie jar": [[1, "what was her name?"], [0, "grandma. just grandma."]],
  "Right on time": [[1, "now?"], [0, "wait for it."]],
  "Up the clock": [[1, "she gave me the bigger slice."], [0, "...she did."]],
  "Same steps": [[1, "what's under the floor?"], [0, "the big weights. we weren't allowed."]],
  "Wait for me": [[1, "did you ever leave without me?"], [0, "i counted to three. always."]],
  "Gusts": [[1, "are you up there?"], [0, "right above you."]],
  "Kite": [[1, "higher!"], [0, "hold on, i have the string."]],
  "Let go": [[1, "i let go first. didn't i?"], [0, "you remember that?"]],
  "The other way round": [[1, "which one is me?"], [0, "the one who's about to laugh."]],
  "Let me down": [[0, "i can see the door. i can't get down to it."], [1, "oh. am i holding you up?"]],
  "There and back": [[1, "what if i forget again?"], [0, "then i'll show you again."]],
  "It used to be here": [[1, "wait. i know this way. there was a floor here."], [0, "there will be. go on."]],
  "After you": [[1, "after you."], [0, "no, no. after you."]],
  "Keep up": [[1, "keep up!"]],
};
/** On the roof, after you wave back: frame, line. */
export const ROOF: [number, Line][] = [[40, [1, "that was ours. the wave."]], [170, [0, "yes."]], [250, [1, "i know who i am."]]];
