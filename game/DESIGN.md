# Design notes

**What it's about (the author's story, 2026-12-23).** The two climbers are twins. Orange has lost their memory. They go up the tower together
to find out who Orange is, and who they are as a family. Copying *is* remembering: every move you show them is one they used to know.

First draft around that, all replaceable: each floor is a place from their childhood (the family inn, dad's theatre, grandma's clocks, the
roof with the kite, the hall where they played the copying game, the top where they agreed to meet). Seven photographs tell it in order,
in Blue's voice. Orange's own face comes back a little on every floor. On the roof they wave first: nobody showed
them that; they remembered. In the code Orange is still called Buddy.

**Why this mechanic.** The story and the controls are the same sentence. It never misreads you, which is what players dislike most in
AI companions, and when it goes wrong it went wrong because of you.

**What keeps people playing.** Studies of game enjoyment point to three needs (Ryan, Rigby and Przybylski 2006): competence, autonomy
and relatedness. Here: rooms that teach by being solvable only once you see the idea; several ways to give the same lesson; and Orange.

**Known trouble with record-and-replay games, and what we do about it**

| trouble | answer |
|---|---|
| one slip means recording it all again | hold U to rewind time, lesson and all, even past a reset; short rooms; falling puts you back on your last safe floor and nothing else resets |
| dead time in the recording | idle time at both ends is cut |
| "what will they do?" | a dotted line shows it before you commit |
| losing a good recording | calling them over, restarting and falling all keep the moves they know |
| the partner gets stuck | "watch me" brings them to you from anywhere |
| unclear instructions | a line on top says what each key does now; new ideas are explained in words |
| hopelessly stuck player | two or three hints per room on H, then skip from the pause menu |

**One twist per zone:** same place (1), somewhere else (2), over and over (3), in the wind (4), mirrored (5), they lead (6).

**Rules for a room:** one idea; the solution is in the file and the tests play it; it can't be left without your twin (unless marked);
a gap meant to stop you is at least 6 tiles, a wall at least 3 (6 with a jump from their jump).

**The later zones (reworked 2026-12-23).** The key rooms are gone: they were errands, not discoveries. What replaced them follows:

- *Introduce, develop, twist, conclude* (Hayashida's four steps for Mario levels). Zone 4: ride the wind; they hold it for you; the same
  walk becomes a flight; you lift each other; then a run with everything in it.
- *A catch in each puzzle:* the obvious reading has to be wrong ("I can't get to that wind" - but they can).
- *Curiosity and uncertain success* predicted enjoyment better than extra effects did (Kao et al., "How does juicy game feedback motivate?"): hidden floors, chases.

**What the measuring night changed (2026-12-24, see `measure/`).** Blind players and a machine table agreed on these:

- *A call must be taught before it is needed.* "Come up here" is now one floor with a button and a door; that is where the first player got stuck.
- *Every lesson ends on something:* a wall, a gate or a wide button. Otherwise a small error grows with every repeat.
- *Wind holds you still at the top of its column and can be jumped off.* Bobbing made stepping off a matter of luck.
- *No room without the twin* after the first one. Rooms that were only running and jumping got 3 of 10 every time; players said they came for the twin.
- *Messages never lie on the floor,* and nobody is told they used too many lessons: it read as telling off.
- *Advice has to work.* The help said "jump, and hold right" in Ferry for hours, and that jump never once arrived. Six rooms' advice is
  now tried out by a test, from several places and with slow hands (`test/advice.test.ts`); the rest was only played through once by script.
- *Help says where first, then what,* looks whether the lesson can work before it promises anything, and only speaks to somebody who is stuck.
  Once it has begun it goes on until the door: falling silent halfway through its own instructions cost a player the room.
- *Where they will end up is the main tool,* so the line and the figure at its end are drawn over the dark, and the figure looks like the twin.
- *Every key has to be taught where it is first needed.* Dropping through a thin floor was in the settings and nowhere else until a player got stuck on it.
- *What counts has to be visible.* Waiting is part of a lesson, so the strip of moves draws it.
- *No corner you can't get out of.* `tools/measure/rooms-deadends.ts` looks for them.
- *One room, one use of the rule.* What each asks, in a few words: stay there for me (Watch me), be my step (Leg up), do the whole trip (Up and over),
  come from anywhere (Come up here), jump under me (The top shelf), go where I can't (Amber, Understudy),
  carry me (Ferry), walk through what stopped me (Stage door), break the way open (Break a leg),
  I am your step (The cookie jar), waiting is a move too (Wait for me), the right moves at the wrong moment (Right on time), let me down again (Let go), on, off, on, as I need it (Headwind), their steps are your wind (Gusts), on, off, on, as they need it (Kite),
  the other way round (floor 5), at the same moment (The copying game), carry me where only you can walk (Hold on tight), I make your old way work again (It used to be here), first you carry me, then I carry you (One more thing).

**Mastery and company (2026-12-23).** Every room that needs your twin can be done with one lesson, so that is the star. A room ends with them
hopping at the door. They can be patted, and sit down when you do; they never wave back before the roof, because that is the ending.
Memories are photographs with a line each (`src/photos.ts`, first-draft words). Settings has game speed (50 to 100%), a clock and
"copy play notes": time, falls, hints, resets, rewinds and lessons per room, kept only on the player's computer.

**Two rules from the author (2026-12-23).** *Nobody dies:* whoever falls is caught by the other and carried back in their light.
*Nobody is left behind:* at the door your twin comes to you from wherever they are and you go in together; in following rooms they are
carried to you if they can't keep up. Orange doesn't know who they are, so they ask (`src/story.ts`), and the questions change on the way
up, from "who are you?" to "i know who i am". Orange is "they" in all text.

**The films (2026-12-24).** Three, without a word: opening (48 s), the kite on the roof (26 s), ending (37 s). Drawn by the game itself with a
small 3D renderer (`src/cine/`), so they have the game's pixels and need no video files. Hold a key for a second to skip.

- *The delay is the story.* Orange copies late, then sooner, and at the end goes first, standing where Blue has always stood.
- *The same wave* goes unanswered in the opening and is answered by the whole family in the ending.
- *Every shot says why it is there* (`why:` in the code). What couldn't was cut: the window, the kite's own close-up, a third look at the
  photograph, a hop right after Orange's sad moment.
- *Left open on purpose:* how Orange lost their memory. That is the author's to decide.
- *Checked by* `tools/measure/film.ts` (feet that slide, hands inside heads, jumps, sides that swap) and by viewers who know nothing about
  the game. `measure/log.md` has every try.

**The endless climb (2026-12-24, asked for by the author; rebuilt the same day).** The first one bounced by itself: "we still control the player, no
auto jump". Now it is the game's own world with a tower that grows at the top: you run and jump, your twin does the same keys 26 frames later from where
they stand, so what you leave behind you decides whether they can follow. Rotten planks break behind you, hatches fall shut, wind stops. [go]: stay
there. [watch]: come, free when near, one light when far. The mist takes a light for whoever it reaches; without one it is over: nobody is left behind.
Quick stretches of planks between seven kinds of parts (`PARTS` in `src/climb.ts`), each new one alone at first. A sound plank is always in reach; the
rotten one beside it has the firefly. You land on their head only from the air: on firm ground they can't knock you off. The old night climb
(`src/night.ts`, `src/endless.ts`) is out of the menu, but still in the code.

**One look, one theme (2026-12-24).** The rules for boxes, paper, bubbles and motion are at the top of `src/ui.ts`; the films set the palette. The music
(`src/music.ts`) is one theme grown from the wave; orange's part goes from two late notes on floor 1 to leading at the top.

**After you (6-2)** is now: my head is your bridge, your button is my lift.

**Lessons, photos, no endless mode (2026-12-24, asked for by the author).** "We need a better intro... all mechanics need to be explained." The first time
something new turns up, a small stage plays it (`src/lessons.ts`): a real little room, played by real key presses through the real world, so it can't show
something untrue. Each opens its room once; all are in "how to play". On the first floor blue says it aloud: "watch me!", "your turn!", "come here!".
A test checks that glass, wind, mirrors and the like have had their lesson by the room they first appear in.
Photos are now saved by the name of their room. They were saved by number, and rooms had been renumbered, so photos nobody had found counted as found.
Those old lists are not read: everybody starts at 0 of 7. The end screen names the rooms where photos still hang.
The endless climb is out of the menu ("maybe remove it for now"); `src/climb.ts` stays in the code, still tested, in case it comes back.

## One set of rules, the old look, quiet music (2026-12-24)

- Every room starts and works the same: your twin waits, [watch] shows, [go] sends. Nobody trails or mirrors you by themselves any more (test: "one set of rules"). On the last floor they already know a way when you come in; it can be replaced like any other, and [restart] brings it back. The two rooms where you moved as one were rebuilt around an ordinary mirror: The copying game (go together, they open each door just before you reach it) and Hold on tight (they carry you over amber glass).
- The look is the earlier one: darker rooms, the sunset title, plain boxes. Kept from the newer one: how the twins move, and sounds.
- Music: slow felt piano, a soft pad that comes and goes, and 20 to 30 seconds of silence after each piece.

## Long floors, four new things, and what the story is about (2026-12-24, evening)

The author: the story doesn't work, and there should be more rooms with other mechanics, longer and harder ones.

- **Story.** Blue is the one who left. Orange stayed, wrote letters nobody answered, and lit the lamp on top of the tower every night (the words on the photo:
  "if we get lost, meet me at the top"). A stair broke, orange fell, the lamp stayed dark, and that is why blue came home. Blue hides it; orange works it out
  on the fourth floor ("you left"), they fall out and make up on the fifth, and on the top they keep the appointment ("you're late." "i know."). The backs of the photos are
  orange's letters. A new short film, `night`, shows the lamp going out. All words are still a draft for the author.
- **New things, one room each:** springboards (`S`; at first these were wardrobes you entered with a key, but the author wants no new controls: whatever is new must work by walking and jumping), belts (`<` `>`), ice (`_`), scales (`pan` in `plats`).
- **Six long floors,** one at the end of each part (`wide`, 48 columns): three problems in a row that mix what the floor taught. The picture follows you; an arrow shows where your
  twin is. Lamps (`l`) are lit when both have stood there, and [restart] goes back to the last one. Hints depend on where you are (`LATER`), and so does the talk (`ALONG`).
- Not known yet: how hard they are for people. The numbers say the timings forgive about 20% either way; nobody has played them.

## The look, finished (2026-12-24, night)

The author: close, not complete. Kept: the dark warm rooms, the bricks, the boxes, the sunset. Added or repaired:

- **Furniture** (`src/decor.ts`): every floor has its own things standing about (one bed with one blanket, a key board with one key out, two masks, clocks, laundry in blue and orange,
  a mirror under a cloth, lamp oil). Always dimmer than what you can touch, never next to a button, door, lamp or lift.
- **Floors** are made of something: boards, carpet with a fringe, iron plates, grass, polished tiles, snow.
- **Walls** get darker and quieter the deeper they go, so the room is what you look at. The sky on the fourth floor goes through a clear pale blue instead of grey.
- **Light**: the colour of the place fades towards a light without the purple ring that a skipped step left there.
- **Words**: the strip of moves is as long as the moves and sits under the line about them; bubbles stay off faces and have no pole; the font has quotation marks.
- **Title**: hills, evening clouds, grass in the wind. The lamp on the house burns once the story is finished.

## The look, by rules (2026-12-24, late)

The author: the style still isn't final; learn from the best and look for skills. Read: the art notes of Dead Cells, Sable and Valve, "How to reduce visual confusion", Slynyrd's Pixelblog, and two public pixel-art skills (as reading, not installed).
What they agree on is value before colour, one light, few colours, calm next to detail. Measured, we broke all four. The rules now, checked by `test/look.test.ts`:

1. **Value first.** Solid is nearly ink, the wall behind it is a middle tone, floors and twins are bright. Gap between solid and back: was 0.05 on most floors, now 0.17 or more (Oklab lightness, median of a floor).
2. **One box of colours per floor** (`src/palette.ts`, about 100, some 80 on screen; it was 230 to 840). Everything is mixed freely and then each pixel takes the nearest colour of the box. Shadows go cold, lights go towards the lamp.
3. **Dither only where two bands meet**, as on the title. No speckle: 13 to 50% of all pixels matched no neighbour, now 1.5% indoors, 5 to 8% under the sky.
4. **Light has a source.** A window, a spotlight, a clock face or the mirror throws one beam per screen, and walls stop it. The glow around the twins is small.
5. **One thing to look at in each room** (`src/backdrop.ts`), in its biggest empty place: the window at dusk, the painted tower, the great clock, the mirror that remembers two, the rising sun. Everything else on the wall is quiet. The dusk is the title's dusk.
6. **Bricks only at the rim** of a wall; inside it is one dark shape.
7. **Two voices of one alphabet.** Speech and help in small letters with capitals where sentences begin (`src/letters.ts`), signs, keys and titles in capitals.

## One house, one way between pictures, an ending (2026-12-24, night)

The author: the thing the screen does before each level is weird, the menu doesn't stand out, the tower makes no sense, the story isn't complete, the
animation is sloppy.

- **Between pictures there is one move: it goes dark, the next one comes up** (`FADE` 24 frames, you can walk after `HOLD` 12). Before: two rooms pushed
  past each other with a line of keys travelling through the middle, a slab over half the new room between film bars, dots between screens. The line of
  keys along the top is solid and never moves. Then one thing at a time: the room and its name, the words of the twins, the help.
- **The tower is a house** (`src/building.ts`): the family keeps a lamp. Inn, theatre, clock, terrace, mirrors of the lamp, lamp. The six floors of the
  game are the six you see from outside, drawn by the same code on the title, in the films, in the first photograph and on the stage.
- **The page between floors** is that house cut open, with the twins walking up one. It stays as long as its text takes to read, or until a key.
- **Menus** all live in the same box, on the title too. 4.5 to 1 at least, checked.
- **Every question gets an answer**: the list is at the top of `src/story.ts`. New: where everybody is (out looking for blue), why nothing came (the letters
  are in the bag), who they are (the ones who keep the lamp). The parents come home along the road that was empty in the night film, by the light. The
  first film opens with a photograph and a promise on its back; the last one closes with a new photograph and the answer.
- **Films**: bodies get a new pose in every picture (30 a second, it was 15). Long looks were cut, the broken stair is seen from far enough to know what it is.
- `test/look.test.ts` checks contrast, the change of rooms and the house.
