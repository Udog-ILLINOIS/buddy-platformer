# Research for the rooms: only what changes a decision

| finding | where | what it changes here |
|---|---|---|
| Portal's testers got stuck where a room taught two things at once; the fix was to put easier rooms *before* it, not text inside it | [Portal commentary, chambers 08 and 15](https://theportalwiki.com/wiki/Portal_developer_commentary) | one new thing per room; a room that fails blind testing is split or simplified before it gets another sentence |
| "Testers read it as a timing puzzle", "testers looked for a box": people act on what a thing *looked like last time* | same, chambers 11 and 17 | playtesters are asked what they thought the idea was *at first sight*; a wrong first reading is fine only if the room answers it quickly |
| Shortcuts were closed by changing the room, and seen only by testing | same, chambers 04 and 07 | the solver checks each room without the twin; blind players' odd solutions are looked at |
| Nobody listens to talk while solving | [Portal at GDC](https://www.gamedeveloper.com/pc/best-of-gdc-the-secrets-of-i-portal-i-s-huge-success) | instructions and story lines on screen at the same time count against a room |
| "Everything is fudged a tiny bit in the player's favour": late jumps, early jumps, clipped corners | [Celeste and forgiveness](https://maddymakesgames.com/articles/celeste_and_forgiveness/) | a room has to survive a player who stands a third of a tile off; if not, geometry or the simulation gives way, not the player |
| Misdirection: "we give you the wrong key first" (Braid). The information is all there, the first reading is wrong | [Thinky Games on misdirection](https://thinkygames.com/features/how-some-of-the-best-puzzle-games-are-a-lesson-in-magic-and-misdirection/) | each puzzle room gets one sentence "looks like / is really"; rooms with no such sentence are candidates to go |
| A few simple features predict how hard people find a puzzle to about one point in ten, *after* calibrating on people's ratings | [Utrecht, puzzle difficulty](https://ics-websites.science.uu.nl/docs/vakken/mscip/assignments/CIG2015-AutomatedPuzzleDifficultyEstimation.pdf) (read as a summary only) | the difficulty number is a plain sum of features, and it is trusted only as far as the blind players agree with it |

Found nothing usable on measuring "aha" by machine. So the machine table never claims a room is interesting; only the blind reports speak to that.
