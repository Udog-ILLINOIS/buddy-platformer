# G. Teaching as the fun: making "Buddy is learning from YOU" visible, playable and demo-able

Scope: narrative/UX ideas only. No project files were edited. Code references are to
`src/buddy_platformer/{play.py, render.py, goals.py, bot.py}` as read on Dec 7.

## 0. The one-paragraph pitch

Right now learning is invisible: every 2 minutes a yellow line says "Buddy learned (v3, 412 of your
choices)" (`play.py` line 212) and then Buddy behaves about the same. The player has no way to tell
Buddy what they want except by swapping bodies with Tab, cannot see what Buddy intends before it
does it, and cannot tell a learned behaviour from luck. Every game that made "teach your AI" feel
good solved the same three things: (1) the learner shows what it is about to do and how sure it is,
(2) the teacher has a cheap, in-the-moment gesture whose effect is visible within seconds, and
(3) the learner plays back the teacher's own habits so the teacher recognises themselves. The ideas
below add those three things on top of the existing WHERE / WHEN-leave / WHEN-punch models, and
each one also produces a labelled data source or a figure for the report.

## 1. What the research says (and what it means here)

| Source | Finding | Consequence for Buddy |
|---|---|---|
| Black & White creature (stroke / slap training) [1][2] | Reward and punishment by stroking or slapping is the whole teaching interface; players complained they could not tell *which* behaviour the feedback was credited to (a player fed a hungry creature and it "learned to eat when tired") [2] | Praise/scold must name the thing being judged on screen ("Praised: going to the button"). Credit assignment is a UX problem before it is an ML problem. |
| Creatures / Norns [3] | Tickle = reward, slap = punish, type words to teach; the Norn "isn't compelled to listen" | Partial obedience is charming only if the creature is legible. Keep Buddy's own will, show it. |
| Thomaz & Breazeal, teachable robots / Sophie's Kitchen [4] | People use the reward channel for *future-directed guidance*, not just feedback; feedback is positively biased; teachers adapt as they form a mental model of the learner; changing the learner to match this improved learning | Give a separate "go there" guidance channel (the marker) so praise is not overloaded; expect many more praises than scolds, so treat scold as the strong signal. |
| TAMER (Knox & Stone) [5] | Agent models the human's reward and acts greedily on it; learned Tetris about an order of magnitude faster than autonomous learning; works because human feedback already encodes long-term judgement | A praise/scold key feeding the existing pairwise scorer is a legitimate, citable method, not a gimmick. |
| Amershi et al., "Power to the People" [6] | People want to give more than labels: demonstrate, point at features, direct attention; explanations make users give better feedback and be more satisfied | Show *why* (top candidates, what it noticed), and offer more than one teaching verb. |
| Teachable Machine [7] | Live per-class confidence bars let people "see for themselves what makes the model confident and what makes it uncertain"; visual feedback about the examples you are training with is a design principle | A live bar of Buddy's top 3 destinations is the single most reused pattern in interactive ML. Copy it. |
| DAgger (Ross, Gordon, Bagnell 2011) [8] | A learner that errs reaches states the expert never demonstrated, errors compound; fix by labelling the *learner's own* states | The marker ping and scold are DAgger labels given in Buddy's states without the Tab body-swap. This is the ML story in one sentence. |
| Forza Drivatar [9] | Learns from how you drive, and a control layer sits between the learned behaviour and the game "to prevent unexpected results" | Wrap the learned model in a thin guard (do not sample "leave" when unsure); recognisably-you is the selling point. |
| Killer Instinct Shadows [10] | Case-based reasoning over every recorded action; the goal was a shadow *recognisably* built from the player's habits, including bad ones | Copy the player's harmless quirks. Recognition is the payoff. |
| Nemesis system [11] | NPCs remember specific past encounters and bring them up; designers aimed at memorable individual moments | Buddy should quote specific shared history ("the key room, floor 6, I dropped it twice"). |
| BioShock Infinite's Elizabeth [12] | Companion calls out to draw attention to what she is doing; players want *predictability* from companions and unpredictability from enemies | Announce intent before acting. A mistake you saw coming is funny; one you did not is a bug. |
| The Last Guardian's Trico [13] | Deliberately imperfect obedience created real attachment and also the game's most common complaint (frustration when it will not cooperate) | Disobedience needs a visible reason and a guaranteed way to override it (the marker). |
| IKEA effect [14] | People overvalue what they built, but only when the build *succeeds*; the effect vanishes on failed or destroyed builds | Engineer early, guaranteed, visible teaching wins (first 60 seconds). Never wipe progress silently. |

Caveat on sourcing: [1], [4], [6], [7] were checked from abstracts and secondary write-ups, not the
full papers; the Black & White credit-assignment complaint [2] is a player comment in a 2001
Slashdot thread, not a developer statement. Good enough to motivate design; verify before quoting
in the report.

## 2. A finding from the code that changes the priorities

`GoalBuddy.act` (goals.py ~line 585) decides to leave a spot by *sampling*: every 12 frames it
draws `rng.random() < 1-(1-p)^(12/LEAVE_SOON)`, then `_choose` takes the `argmax` destination with
no confidence floor. Two consequences:

- "Buddy runs away randomly" is literally true. A correct spot with a 15% hazard gets abandoned
  within a few seconds by chance, and whatever scores highest next is taken even if it scores badly.
- `self.target` and `self.score` are already stored on the buddy each decision, and the full score
  vector `s` exists inside `_choose`. Everything the "intent" and "confidence" ideas need is one
  attribute away; nothing has to be computed that is not already computed.

So the cheapest high-value work is exposing `s` and gating on it, which is why ideas 1 to 3 rank
first.

## 3. Ranked ideas

Score = (fun 1-5 x ML-story 1-5) / hours. Hours are for one person who knows the codebase and are
guesses; the ordering matters more than the numbers.

| # | Idea | Fun | ML | Hrs | Score |
|---|---|---|---|---|---|
| 1 | Specific "lesson" toasts instead of "v3" | 3 | 3 | 1.5 | 6.0 |
| 2 | Intent telegraph: target flag + thought bubble + confidence | 4 | 4 | 3 | 5.3 |
| 3 | "?" when unsure: Buddy stops and asks (active learning) | 4 | 5 | 4 | 5.0 |
| 4 | End-of-run report card with learning curve | 3 | 5 | 3 | 5.0 |
| 5 | Ping a marker: "go here" (label in Buddy's own state) | 5 | 5 | 6 | 4.2 |
| 6 | Voice lines keyed to model state | 4 | 2 | 2 | 4.0 |
| 7 | Pal as the visible teacher ("pal whispers" = DAgger made diegetic) | 3 | 4 | 3 | 4.0 |
| 8 | "Dibs!" role calls to break the both-go-to-the-door symmetry | 4 | 5 | 5 | 4.0 |
| 9 | Before/after split-screen replay (v0 vs now, same seed) | 4 | 5 | 5 | 4.0 |
| 10 | Skill badges per puzzle type | 3 | 4 | 3 | 4.0 |
| 11 | Quirk mimicry (Buddy picks up your idle habits) | 5 | 3 | 4 | 3.75 |
| 12 | Praise / scold keys as reward labels | 4 | 4 | 5 | 3.2 |
| 13 | Buddy brain side panel | 3 | 5 | 5 | 3.0 |
| 14 | "Watch me" mode, then "your turn" | 3 | 4 | 4 | 3.0 |
| 15 | Golden-rule ledger + "what was I thinking" replay | 4 | 2 | 3 | 2.7 |

Recommended cut for 6 days: 1, 2, 3, 5, 6, 4, 9 (about 24 hours), with 8 if the key room is still
broken after the marker exists. Ideas 2, 3 and 5 are one feature seen from three sides (show intent,
doubt it, override it) and share plumbing.

### 1. Lesson toasts (score 6.0)

What: replace "Buddy learned (v3, 412 of your choices)" with what changed. "Buddy now heads for the
key first (it used to wait at the door)". "New: Buddy holds the button until you are through."

Why it works: Teachable Machine's lesson is that the feedback must be about *your examples* [7];
a version number is not. IKEA effect needs a visible successful build [14].

Sketch: when `trainer.poll()` returns a new model, run old and new `score()` on a fixed set of
about 30 probe states (one or two saved snapshots per puzzle type, taken from the session log).
For each probe where the argmax changed, emit a templated sentence from the candidate's nearest
object (`SpotSpace.objects` already knows key / button / lever / gate / box). Show the most common
change. Also log the count of changed probes per version: that series is a free "policy churn"
figure for the report.

### 2. Intent telegraph (score 5.3)

What: a small flag in Buddy's colour on the spot it is heading to, a faint dotted line to it, and a
one-icon thought bubble over its head (key, button, lever, your head, "wait"). Bubble border
thickness or a 3-pip meter shows confidence.

Why: companions should be predictable and should call out what they are doing [12]. It turns
"Buddy ran away randomly" into "Buddy thinks the lever matters; I should fix that". It is also the
precondition for every teaching gesture below, because feedback needs a visible referent [2].

Sketch: in `_choose`, keep `self.cands`, `self.scores = s` and compute a margin (top score minus
second, or softmax of `s`). `play.py` already draws labels over characters via
`renderer.to_screen`; draw the flag at `self.target`'s column/row the same way, and reuse the pal's
speech-bubble code (lines 256-263) for the icon. Icon = kind of the nearest object to the target.
Log target + margin each decision so calibration ("when Buddy is 3 pips sure, how often was the
human's next stop the same?") can be a reliability plot in the report.

### 3. "?" when unsure: Buddy asks (score 5.0)

What: if the top-two margin is below a threshold, Buddy does not move. It shows "?" and looks at
you. You answer by pinging a marker (idea 5), by walking to where you want to be (it then picks
again with your stop as the partner-goal feature), or by ignoring it (after 4 s it goes with its
best guess and says "ok, guessing").

Why: this is uncertainty sampling, i.e. active learning, and it directly removes the worst
behaviour. A hesitant learner reads as thoughtful; a confidently wrong one reads as broken.
Drivatar's lesson is to put a guard layer between the learned policy and the game [9].

Sketch: two changes in `GoalBuddy`. (a) In the leave step, replace the random draw with "leave only
if `pr > LEAVE_THRESHOLD` *and* the best new candidate beats staying by a margin" (this alone
should kill most random wandering). (b) In `_choose`, if margin < tau set `self.asking = frame`
and return without a nav. Tune tau on held-out human stops to a target ask rate (say 1 in 6
decisions).

ML story: a clean, cheap experiment. Simulated teacher = scripted bot answers every "?" with its
own goal. Compare, at equal label budgets, passive DAgger (current: takeover after 15 s stuck) vs
ask-when-unsure, on the 8 seeds, paired Wilcoxon on sections reached. Plot sections vs labels used.
This is the label-efficiency comparison the brief says is missing ("DAgger did not help").

### 4. End-of-run report card (score 5.0)

What: on Esc or after a fall, one screen: "Today Buddy learned from 214 of your choices, 9 markers,
3 scoldings. Height with Buddy: 41 (yesterday 18). Takeovers per section: 2.1 -> 0.6." With a tiny
line chart of height or takeovers by model version, and Buddy's one-line comment.

Why: the session needs an ending that says the teaching worked. Also the chart *is* a report figure
generated per session.

Sketch: everything is already in the `SessionLogger` events (`goal_model`, `swap`, `reset_chunk`).
Draw with pygame lines; save a PNG next to the session log for the report.

### 5. Ping a marker: "go here" (score 4.2)

What: press a key (E or mouse click) to drop a marker; Buddy says "on it" and goes. Tap on your
own position = "come to me". Hold while facing an object to snap to the key / button / lever.
The user already decided Buddy should learn "go to the marker"; this makes it the main verb.

Why: people want to give guidance about the future, not only grades about the past [4][6]. It is
the fair counterweight to "Buddy's mistakes punish you": you always have a way to prevent the
mistake you can see coming (idea 2). And it is the cleanest DAgger label available: the state is
Buddy's, the role is Buddy's, the answer is yours [8]. Tab takeovers give labels in *your* habits
from *its* body, but the stop segmentation and the swap disruption make them noisy; a marker is one
unambiguous (state, chosen candidate) pair.

Sketch: on ping, find the nearest candidate from `space.candidates(state, buddy_id)` (reuse
`match`), set `buddy.target` / `buddy.nav` directly, suppress the leave model until arrival plus
about 2 s, and write a log event `marker` with the full state. In `goal_dataset`, add these as
positive pairs with the other candidates as negatives, source = "marker", weight higher than
ordinary human stops (start at 3x `you_weight`). Fairness detail: the marker also has a cooldown
ring so it stays a teaching gesture rather than a remote control; if Buddy would have gone there
anyway, it says "I was going to!" and you see the model agreed (count those: agreement rate over
time is a learning curve the player feels).

ML story: ablation "human stops only" vs "+ marker labels" on held-out next-spot top-1 and on
self-play sections; marker agreement rate by model version.

### 6. Voice lines keyed to model state (score 4.0)

What: short text barks driven by real numbers, never random flavour. Personality: an eager
apprentice who is honest about its confidence and remembers shared history [11].

- Intent: "Key first!" / "I'll hold this." / "Uh... lever?" (low margin)
- Asking: "You or me?" / "Where do you want me?"
- After its mistake: "That one's on me." / "Wrong lever. Noted." / "I learned that from you, you know."
- After your mistake: "We're even." / "Golden rule!"
- Memory: "Last time I dropped this key twice. Watch." / "Floor 12. New record with me."
- After retrain: "Something clicked." then the lesson toast (idea 1)
- Agreement with a marker: "Was already going!"
- Graduation from pal: "I've got it from here. Probably."

Why: Elizabeth-style call-outs make behaviour readable [12]; specific memory makes a character
[11]. Rule: every line must be true of the model state, so the voice is also an explanation.

Sketch: a dict from event to lines plus a per-line cooldown, drawn with the existing pal bubble
code. Events come from ideas 2 and 3 and from world events (`item_home`, `unlock`, falls).

### 7. The green pal as the visible teacher (score 4.0)

Role: pal is the older sibling who already knows the tower; Buddy is the new kid; you are the one
Buddy actually copies. Three concrete jobs:

- Tutorial with an audience. During `--pal N`, Buddy is drawn small and translucent at the edge,
  watching, with "taking notes..." pips filling as stops are logged. The handover line already
  exists ("Pal heads off. BUDDY takes over: it learned from how you played with Pal"); make it a
  beat: pal high-fives Buddy and leaves.
- Diegetic DAgger. The automatic expert takeover after 15 s stuck becomes "pal whispers": a green
  speech bubble from off screen says "psst, the key", a green flag appears, Buddy goes. The player
  sees a correction being issued and sees it stop being needed. Count whispers per section on the
  HUD; that count falling is the DAgger curve.
- Safety valve. One "call pal" per section (pal drops in, does that puzzle with you, Buddy
  watches). Costs nothing in height but is shown on the report card, so it stays honest for the
  benchmark.

Why: the pal also fixes a data problem. Pal + human sessions give clean two-role demonstrations
(who fetched, who held), which is exactly what the symmetric "both stand at the door" failure
lacks.

Sketch: mostly presentation of code paths that exist (`ScriptedBuddy`, the stuck-takeover logic in
evaluate / DAgger, `bot.say()`). The whisper is: run the scripted bot's goal for Buddy's character
for one decision, set it as the target, log it as an expert label.

### 8. "Dibs!" role calls (score 4.0)

What: on entering a puzzle room Buddy announces a role: "I'll get the key" or "I'll take the door".
You can accept by doing the other job, or press one key to swap ("no, you hold the door"). The
announcement is then a feature for both characters for the rest of the room.

Why: the brief's hardest failure is symmetric: both go to the key door and nobody fetches. Humans
break that symmetry by saying so. A swap key press is a single high-value label for a variable the
current models only infer.

Sketch: role = which object class the first target belongs to. A small classifier (logreg on room
type, who is nearer to what, who holds what) predicts Buddy's role; add `my_role` /
`partner_role` one-hot features to the pairwise scorer, or simpler, mask candidates inconsistent
with the role. Deterministic tie-break when unsure: the character nearer the key fetches. In
self-play evaluation the two GoalBuddies share roles the way they already share
`partner.target`.

ML story: with/without role feature on key_door and key_relay rooms only, paired by seed.

### 9. Before/after split-screen replay (score 4.0)

What: a `--compare v0 vN --seed S` mode: left half Buddy at the start of the session, right half
Buddy now, both partnered with a replay of *your* recorded inputs or with the scripted partner, on
the same puzzle. Left one walks off a ledge; right one catches the key.

Why: the world is deterministic and sessions are logged, so this is cheap, and nothing sells
"it learned" like the same room twice. It is the centrepiece of the demo video.

Sketch: `GoalTrainer` already writes `goal_model.pkl` per session; keep each version
(`goal_model_v{n}.pkl`). `--watch-model` already runs a model in a world; instantiate two `World`s
and two `Renderer`s, blit side by side, label "Day 1" and "Now". Partner = scripted bot controlling
one character (`ScriptedBot(world, control=(human,))` exists for `--sim-human`). Jump straight to a
chosen section to keep clips short.

### 10. Skill badges per puzzle type (score 4.0)

What: a row of small icons (key, button, lever, elevator, boost, lanes), each grey, bronze, silver
or gold, on the HUD or pause screen. They light up as Buddy gets that room type right.

Why: gives the player a curriculum and a reason to seek out the room Buddy is worst at
("teach it levers next"). Collecting is its own loop.

Sketch: badge level = held-out top-1 accuracy of the WHERE model on stops inside chunks of that
type (the dataset already has the chunk index), or success rate in a quick headless run with the
scripted partner on 3 practice rooms of that type after each retrain (background process, like
training). The per-type accuracy table goes straight into the report.

### 11. Quirk mimicry (score 3.75)

What: Buddy picks up your harmless habits. If you hop while waiting, Buddy starts hopping while
waiting. If you punch the air after a door opens, so does it. If you always take the left route,
it does. A toast names it once: "Buddy picked up your victory hop."

Why: the Drivatar and Shadow lesson is that the delight is recognition, including of your bad
habits [9][10]. It is the most shareable moment for a class audience and needs no puzzle
competence, so it lands even if Buddy is still weak.

Sketch: from the human's logged frames compute 3 or 4 rates: jumps per second while idle, punches
within 60 frames after an `unlock` event, left/right bias at symmetric spots, mean dwell before a
jump. When a rate passes a threshold, Buddy samples the same action at the same rate in the same
context (idle and safe only: on ground, not holding the key, partner not on its head). Honest
framing for the report: this is a tiny generative model of player style, separate from the task
policy.

### 12. Praise / scold keys (score 3.2)

What: one key for "good" (heart pops over Buddy), one for "no" (Buddy flinches, drops its current
target, picks its next best). The HUD says what was judged: "Scolded: going to the lever".

Why: B&W and Creatures made this the iconic teaching gesture [1][3], and TAMER shows it is a real
training signal [5]. Scold doubles as an instant fix (re-choose), so it is useful even before the
next retrain. Expect praise to dominate [4].

Sketch: the judged item is the current `buddy.target` chosen at its decision state (store the
state snapshot at `_choose`). Scold = add that (state, candidate) as a negative pair and ban the
candidate for 240 frames (the `banned` dict exists). Praise = add it as a positive with extra
weight and extend dwell there. A 2 s window after arrival also counts for the previous target, to
match human reaction lag. Ranked below the marker because a scold says "not that" without saying
what instead; its ML value is as a comparison arm (marker vs praise/scold vs both).

### 13. Buddy brain side panel (score 3.0)

What: a collapsible strip (the level is centred with unused margins, see `Renderer.ox`): top three
destinations with live bars, a "leaving?" hazard meter, a "punch?" meter, lessons count split by
source (you / markers / pal / prior), and "what I'm looking at" (top features in plain words).

Why: Teachable Machine's bars, for a policy [7]. It doubles as the F1 debug view the developer
needs anyway.

Sketch: bars from `buddy.scores`; meters from `leave_prob` and `punch_prob`, which are already
evaluated each decision; feature words from HistGradientBoosting permutation importance computed
once per retrain on a subsample, mapped to names. Keep it off by default in normal play (idea 2
carries the essentials) and on for the video.

### 14. "Watch me", then "your turn" (score 3.0)

What: hold a key: Buddy steps back, eyes follow you, "watching" pips fill. Release: Buddy says
"my turn?" and, if you press R, the section resets and Buddy tries the part you just showed while
you do the other role.

Why: demonstration is what people most want to give [6]; the immediate retry gives the before/after
inside play.

Sketch: tag frames in the window with source "demo" and a higher weight; trigger
`trainer.start()` on release instead of waiting 2 minutes (the trainer is already a background
process); when the model arrives, flash and offer the reset. Depends on retrain time being under
about 20 s; if not, fall back to nearest-neighbour replay of the demo's stops for this room
(case-based, as in [10]) until the retrain lands.

### 15. Golden-rule ledger and "what was I thinking" (score 2.7)

What: a small tally "Buddy dropped you: 4 / You dropped Buddy: 3". After a Buddy-caused fall, a
3-second rewind of the moment with its thought bubble and confidence visible, then "Teach it?"
(place a marker on the frozen frame = a label for exactly the state that went wrong).

Why: the user wants mistakes to hurt. Hurt is fair when it was telegraphed (idea 2), preventable
(idea 5), symmetric (you can hurt Buddy the same way, and it remembers), and convertible into
progress (the fall becomes a lesson). The ledger makes the golden rule a joke the game is in on.

Sketch: attribute a fall to Buddy if its punch launched you, or it left a button/platform within
N frames before you fell. Keep a ring buffer of the last 180 snapshots (snapshots exist) and
re-render them. The freeze-frame marker reuses idea 5's logging.

## 4. Making mistakes punishing but funny and fair: the rules

1. Telegraph first. Buddy never acts on a new target without the flag and bubble showing for at
   least about 20 frames. Surprise is for enemies [12].
2. You always had an out. Marker (5) or scold (12) can cancel any announced intent.
3. Doubt is visible. Low-confidence choices look different from confident ones (3), so you learn
   when to watch it.
4. It owns it. A line and a small animation after its mistakes (6); no line when the fault is
   ambiguous.
5. The loss buys something. Every Buddy-caused fall offers a one-press lesson (15), and the next
   lesson toast (1) cites it.
6. It cuts both ways. Buddy logs your mistakes too and teases you at the same rate.
7. Never random. Remove the sampled leave (section 2). A learner may be wrong; it may not be
   noisy.

## 5. Three-minute demo video

Structure it as one before/after story, not a feature tour.

| Time | Shot | Voice-over point |
|---|---|---|
| 0:00-0:15 | Cold open: split screen (idea 9). Left, "Day 1" Buddy wanders off and you fall. Right, "Now" Buddy catches the key throw and the door opens. | "Same room, same partner. The only difference is 20 minutes of me teaching it." |
| 0:15-0:40 | The game in 25 s: tower, two characters, one key throw, one boost off a head, a fall. | Co-op tower, height is the score, falling is real. |
| 0:40-1:20 | Teaching, live. Buddy shows "?" (3). You ping a marker (5); it goes; lesson toast (1). It announces "key first!" (2), gets it wrong, you fall, ledger ticks (15), "that one's on me". | "It tells me what it thinks, I tell it when it's wrong, and each of those is a training label." Name DAgger in one sentence. |
| 1:20-1:50 | Brain panel on (13): bars move as you move; pal whisper count dropping (7); a quirk copied (11) for the laugh. | What the model is: a scorer over standable spots, plus when-to-leave and when-to-punch. |
| 1:50-2:35 | Results: one table (frame models vs goal models vs scripted, with the Wilcoxon p), one learning curve (sections vs labels, passive vs ask-when-unsure), one per-puzzle badge table (10). | Say the negative result too: automatic DAgger was flat, and what changed it. |
| 2:35-3:00 | Report card screen (4), then the best co-op clip, Buddy's line "I've got it from here. Probably." | What it still cannot do, one sentence. |

Production notes: record with the debug HUD off except in the 1:20 segment; use `--seed` so
retakes match; capture the split screen at 2x speed; put the p-values on screen as text, since
graders will pause there. Show one genuine failure near the end: it makes the successes credible.

## 6. What each idea gives the report

- Label-efficiency comparison with a significance test: ideas 3, 5, 7 (passive takeover vs
  ask-when-unsure vs marker labels, same budget, paired by seed).
- Ablations: role feature (8), praise/scold vs marker (12 vs 5), deterministic vs sampled leave (3).
- Calibration plot of Buddy's shown confidence (2).
- Per-puzzle-type accuracy table (10) and policy-churn series (1).
- Qualitative figure: before/after frames (9), report card PNG (4).

## Sources

1. Black & White creature training by reward/punishment (stroke, slap) and Richard Evans's AI
   design: https://en.wikipedia.org/wiki/Richard_Evans_(AI_researcher) ;
   https://www.slideshare.net/slideshow/game-design-black-and-white/49349167
2. Player comment on unclear credit assignment in Black & White, Slashdot 2001:
   https://developers.slashdot.org/story/01/04/20/1321203/talking-bout-game-ais
3. Creatures / Norns (tickle, slap, teaching words; neural net with Hebbian learning):
   https://www.alanzucconi.com/2020/07/27/the-ai-of-creatures/ ;
   https://en.wikipedia.org/wiki/Creatures_(video_game_series) ;
   https://www.sussex.ac.uk/informatics/cogslib/reports/csrp/csrp434.pdf
4. Thomaz & Breazeal, "Teachable robots: Understanding human teaching behavior to build more
   effective robot learners":
   https://www.media.mit.edu/publications/teachable-robots-understanding-human-teaching-behavior-to-build-more-effective-robot-learners
5. Knox & Stone, TAMER: https://www.cs.utexas.edu/~bradknox/TAMER.html ;
   https://www.cs.utexas.edu/~pstone/Papers/bib2html-links/ICDL08-knox.pdf
6. Amershi, Cakmak, Knox, Kulesza, "Power to the People: The Role of Humans in Interactive Machine
   Learning", AI Magazine 35(4): https://ojs.aaai.org/index.php/aimagazine/article/view/2513
7. Teachable Machine: Carney et al., CHI 2020 EA,
   https://research.google/pubs/teachable-machine-approachable-web-based-tool-for-exploring-machine-learning-classification ;
   design write-up https://design.google/library/geek-chic-teachable-computers
8. Ross, Gordon, Bagnell, "A Reduction of Imitation Learning and Structured Prediction to No-Regret
   Online Learning", AISTATS 2011: https://proceedings.mlr.press/v15/ross11a.html
9. Forza Drivatar: https://gamedeveloper.com/design/how-forza-s-drivatar-actually-works
10. Killer Instinct Shadows (case-based reasoning):
    https://gamedeveloper.com/programming/the-killer-groove-the-shadow-ai-of-killer-instinct
11. Nemesis system: https://gamedeveloper.com/design/video-how-the-nemesis-system-in-i-shadow-of-war-i-was-designed ;
    https://www.pcgamer.com/why-hasnt-anyone-copied-shadow-of-mordors-nemesis-system
12. Elizabeth, companion design: https://gamedeveloper.com/design/thinking-about-elizabeth-part-2 ;
    https://www.gameinformer.com/b/news/archive/2014/03/18/by-your-side-irrational-discusses-how-it-kept-players-connected-with-elizabeth.aspx
13. The Last Guardian's Trico:
    https://gamesradar.com/the-last-guardians-divisive-design-is-precisely-what-makes-it-team-icos-best-work-to-date ;
    https://en.wikipedia.org/wiki/The_Last_Guardian
14. Norton, Mochon, Ariely, "The IKEA Effect: When Labor Leads to Love":
    https://papers.ssrn.com/abstract=1777100
