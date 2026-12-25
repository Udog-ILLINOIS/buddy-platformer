// What the twins say. What happened, in order: blue left home to see the world. Orange stayed, and climbed the tower every
// night to light the lamp, because of the words on the photo: "if we get lost, meet me at the top". Orange wrote; blue
// never wrote back. One night a stair broke. The lamp stayed dark, blue saw it, and came home to a twin who knows nobody.
// Blue keeps quiet about having left. What orange asks, floor by floor: who am i? why did we stop? who was i waiting
// for? you left. And at the top: you're late. Three things are said twice, and mean more the second time: "i'm not
// leaving without you", "i count to three" and "who are you?".
export type Line = [0 | 1, string];   // 0 = blue, 1 = orange
export const TALK: Record<string, Line[]> = {
  // 1, the inn: blue promises to show them, and steps round the one question that matters
  "Come in": [[1, "who are you?"], [0, "your twin."], [1, "then who am i?"], [0, "come on. i'll show you."]],
  "Leg up": [[0, "don't worry. i'm not leaving without you."], [1, "why would you?"]],
  "Up and over": [[1, "are you sure we're twins?"], [0, "look at my face."], [1, "it's a nice face."], [0, "thank you."]],
  "Come up here": [[1, "it's dark down here."], [0, "then come up. there's a picture of us."]],
  "The top shelf": [[1, "have we done this before?"], [0, "every day. ...once."]],
  // 2, the theatre: two who were one person
  "Amber": [[1, "did i like it here?"], [0, "you loved it."], [1, "and you?"], [0, "i was good at it."]],
  "Understudy": [[1, "what's an understudy?"], [0, "someone who waits, in case you don't come."], [1, "poor thing."]],
  "Quick change": [[1, "in one door, out of the other?"], [0, "that was the whole act."], [1, "that's cheating."], [0, "that's theatre."]],
  "Stage door": [[1, "people thought we were one person?"], [0, "some days so did we."]],
  "Break a leg": [[1, "break a leg? i'd rather not."], [0, "it only means good luck."]],
  "Dress rehearsal": [[1, "my feet know this. i don't."], [0, "then follow your feet."]],
  // 3, the clocks: somebody has been here every night
  "Wait for me": [[1, "did you ever leave without me?"], [0, "never. i always count to three."]],
  "Right on time": [[1, "now?"], [0, "wait for it."], [1, "...now?"]],
  "Wound up": [[1, "all the clocks are going."], [0, "clocks do that."], [1, "not unless somebody winds them."]],
  "The cookie jar": [[1, "what was her name?"], [0, "grandma. just grandma."]],
  "Up the clock": [[1, "she gave me the bigger slice."], [0, "...she did."], [1, "you're still cross!"]],
  // 4, the roof: it comes back in pieces, and the last piece is blue
  "Let go": [[1, "i let the kite go. on purpose."], [0, "i cried all day."], [1, "it was only a kite."]],
  "Headwind": [[0, "it's blowing us home."], [1, "we are home."]],
  "First frost": [[1, "one set of footprints in the old snow."], [0, "yours."], [1, "only mine."]],
  "Gusts": [[1, "are you up there?"], [0, "right above you."], [1, "say something, so i know."], [0, "something."]],
  "Kite": [[1, "you could see the road from here."], [0, "you still can."], [1, "somebody was on it."]],
  // 5, the mirrors: orange knows, and says little
  "The other way round": [[0, "say something."], [1, "like what? \"never\"?"]],
  "The copying game": [[0, "i wave, you wave. remember?"], [1, "i remember."]],
  "Mirror stair": [[1, "how long were you gone?"], [0, "i meant to write."], [1, "that isn't a number."]],
  "Both of us": [[0, "can we talk?"], [1, "it takes two to keep this level. that's all."]],
  "Hold on tight": [[0, "i can't walk on that."], [1, "i can. hold on."]],
  "There and back": [[0, "i should have been here."], [1, "yes."]],
  // 6, the top: now orange is the one who knows the way
  "It used to be here": [[1, "this stair. it broke. i had the lamp oil."], [0, "you came up here alone?"], [1, "who else was there?"]],
  "After you": [[1, "after you."], [0, "no. after you, this time."]],
  "One more thing": [[0, "i have this one too. in my coat."], [1, "you kept it?"], [0, "it's mostly creases now."]],
  "Keep up": [[1, "keep up!"], [0, "you sound like me."], [1, "you sound tired."]],
  "The roof": [[1, "who are you?"], [0, "...orange?"], [1, "joking. come here."]],
};
/** The long rooms: the lines that start when blue comes this far (in tiles from the left). The big moments happen on the way. */
export const ALONG: Record<string, [number, Line[]][]> = {
  "Closing time": [
    [5, [[1, "did we live here?"], [0, "you fell asleep on every one of these chairs."]]],
    [20, [[1, "and where were you, when i fell?"], [0, "mind the step."], [1, "that isn't a place."]]],
    [36, [[0, "i'm here now."]]]],
  "Opening night": [
    [5, [[1, "if we were so good, why did we stop?"], [0, "one of us left."]]],
    [20, [[1, "which one?"], [0, "that's our cue. come on."]]],
    [36, [[1, "you didn't say which one."], [0, "no."]]]],
  "Midnight": [
    [5, [[1, "somebody wore a path in the dust."], [0, "mice."], [1, "in my boots?"]]],
    [20, [[1, "it was me. every night, with a light."]]],
    [36, [[1, "i was waiting for someone."], [0, "did they come?"], [1, "i can't see their face."]]]],
  "Storm": [
    [5, [[1, "it rained like this. there was a bag."], [0, "hold on to something."]]],
    [20, [[1, "it wasn't my bag."]]],
    [36, [[1, "you left."], [0, "...yes."]]]],
  "House of glass": [
    [5, [[0, "i wanted to see who i was without you."], [1, "and?"], [0, "nobody much."]]],
    [20, [[0, "i got your letters. all of them."], [1, "i know. they never came back."]]],
    [36, [[0, "i'm sorry."], [1, "i'm sorry."], [0, "are you copying me?"], [1, "...that one doesn't count."]]]],
  "The last stair": [
    [5, [[0, "go on without me. you're nearly there."], [1, "no."]]],
    [20, [[1, "i'm not leaving without you."]]],
    [36, [[0, "one. two."], [1, "three."]]]],
};
/** On the roof, after you wave back: frame, line. They keep the appointment. */
export const ROOF: [number, Line][] = [[40, [1, "you're late."]], [160, [0, "i know."]], [270, [1, "come on. help me light it."]]];
