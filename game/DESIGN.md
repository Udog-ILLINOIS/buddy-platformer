# Design notes

**What it's about (the author's story, 2026-12-23).** The two climbers are twins. Orange has lost his memory. They go up the tower together
to find out who he is, and who they are as a family. Copying *is* remembering: every move you show him is one he used to know.

First draft around that, all replaceable: each floor is a place from their childhood (the family inn, dad's theatre, grandma's clocks, the
roof with the kite, the hall where they played the copying game, the top where they agreed to meet). Seven photographs tell it in order,
in Blue's voice. Orange's own face comes back a little on every floor. On the roof he waves first: nobody showed him that; he remembered.
In the code he is still called Buddy.

**Why this mechanic.** The story and the controls are the same sentence. It never misreads you, which is what players dislike most in
AI companions, and when it goes wrong it went wrong because of you.

**What keeps people playing.** Studies of game enjoyment point to three needs (Ryan, Rigby and Przybylski 2006): competence, autonomy
and relatedness. Here: rooms that teach by being solvable only once you see the idea; several ways to give the same lesson; and Buddy.

**Known trouble with record-and-replay games, and what we do about it**

| trouble | answer |
|---|---|
| one slip means recording it all again | hold U to rewind time, lesson and all, even past a reset; short rooms; falling puts you back on your last safe floor and nothing else resets |
| dead time in the recording | idle time at both ends is cut |
| "what will he do?" | a dotted line shows it before you commit |
| losing a good recording | calling him over, restarting and falling all keep the moves he knows |
| the partner gets stuck | "watch me" brings him to you from anywhere |
| unclear instructions | a line on top says what each key does now; new ideas are explained in words |
| hopelessly stuck player | two or three hints per room on H, then skip from the pause menu |

**One twist per zone:** same place (1), somewhere else (2), over and over (3), in the wind (4), mirrored (5), he leads (6).

**Rules for a room:** one idea; the solution is in the file and the tests play it; it can't be left without Buddy (unless marked);
a gap meant to stop you is at least 6 tiles, a wall at least 3 (6 with a jump from his jump).

**The later zones (reworked 2026-12-23).** The key rooms are gone: they were errands, not discoveries. What replaced them follows:

- *A catch in each puzzle:* the obvious reading has to be wrong ("I can't get to that wind" - but he can).
- *Curiosity and uncertain success* predicted enjoyment better than extra effects did (Kao et al., "How does juicy game feedback motivate?"): hidden floors, a chase at the end.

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
  the other way round (floor 5), at the same moment (The copying game), let a wall hold one of us so I can come down (Let me down), I make your old way work again (It used to be here), first you carry me, then I carry you (One more thing).

**Mastery and company (2026-12-23).** Every room that needs Buddy can be done with one lesson, so that is the star. A room ends with him
hopping at the door. He can be patted, and sits down when you do; he never waves back before the roof, because that is the ending.
Memories are photographs with a line each (`src/photos.ts`, first-draft words). Settings has game speed (50 to 100%), a clock and
"copy play notes": time, falls, hints, resets, rewinds and lessons per room, kept only on the player's computer.

**Two rules from the author (2026-12-23).** *Nobody dies:* whoever falls is caught by the other and carried back in their light.
*Nobody is left behind:* at the door your twin comes to you from wherever they are and you go in together; in following rooms they are
carried to you if they can't keep up. Orange doesn't know who they are, so they ask (`src/story.ts`), and the questions change on the way
up, from "who are you?" to "i know who i am". Orange is "they" in all text.
