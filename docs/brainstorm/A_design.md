# Buddy: co-op design brainstorm (agent A)

Basis: read `chunks.py`, `world.py`, `config.py`, `render.py`. Nothing here was run in the sim; every "zero new sim code" claim is from reading the code and needs a 5-minute playtest before it is relied on. Numbers (jump 2.75 tiles, punch launch 4.7, spring 7, key hop about 0.7 tile) come from `config.py`.

## 1. What the research says (and what it means here)

| Finding | Source | Consequence for Buddy |
|---|---|---|
| Puzzle elements that need no action or consultation from the other player "often fell flat"; splitting the solution between players worked. | [Platt, "Filling the Void" (Shackle playtests)](https://www.gamedeveloper.com/design/filling-the-void-designing-disjointed-vr-puzzles) | `lanes` (two solo climbs) and the long solo commutes inside every room are the flat parts. |
| "If players get stuck it should be because they're not cooperating or communicating well", not because the puzzle is unclear. Difficulty needs repeated test and redesign. | [We Were Here Forever, co-op puzzle design](https://news.xbox.com/en-us/?p=190237) | The room must be readable at a glance; the only open question should be "who goes where, and when". |
| Hazelight insists on asymmetric mechanics, and syncs players with puzzles that need both. Making both roles equally fun is the hard part; designers must "put in effort for players to communicate and read the environment". | [Hazelight interview, 80.lv](https://80.lv/articles/hazelight-studios-working-culture-and-approach-to-creating-collaborative-gameplay) | Give every room a lead role and an anchor role. The human should never be stuck in the boring one for long. |
| A single-player mode with an AI pet was used as the test of whether the co-op rules made sense. Forced colour-coded roles confused human pairs, so the team let people pick roles. | [Lovers in a Dangerous Spacetime talk writeup](https://gamedeveloper.com/design/co-op-communication-in-i-lovers-in-a-dangerous-spacetime-i-) | Designing rooms around what the AI partner can do is a legitimate method. Their colour-role warning applies to two humans; here the partner cannot negotiate, so I still recommend colour roles (idea 2), with clear art. |
| Slapstick physics moments are "instantly memorable"; loose structure leaves room for players to make their own stories. | [Jender Theory, "Friendslop as Experience"](https://buttondown.com/jendertheory/archive/friendslop-as-experience/) | Failure must be physical and visible (things fly, people get launched), never a silent stall. |
| Ally AI should serve the game first, not always help; memorable one-off behaviours matter. | [Mueller, GDC 2016 "Mind Your Step"](https://www.gdcvault.com/play/1023429/Mind-Your-Step-Avoiding-3) | Buddy being wrong is fine if it is legible and entertaining. |
| Ten forgiveness tricks (coyote time, jump buffer, corner correction, halved gravity at jump peak, ...). | [Thorson, "Celeste & Forgiveness"](https://maddymakesgames.com/articles/celeste_and_forgiveness/index.html) | Coyote (8f) and buffer (8f) already exist. Missing: corner correction and soft jump peak. |
| Game feel survey; layering feedback on a fixed mechanic changes how it feels. | [Pichlmair & Johansen, "Designing Game Feel: A Survey"](https://arxiv.org/pdf/2011.09201); talks not fetched, linked from memory: [Juice It or Lose It](https://www.youtube.com/watch?v=Fy0aCDmgnxg), [The Art of Screenshake](https://www.youtube.com/watch?v=AJdEqssNZ-U) | `render.py` has no particles, shake, squash, trails or sound hooks. All of it can key off the sim's existing event list without touching determinism. |
| Cooperative design patterns exist as a catalogue (six patterns plus challenge archetypes). I could not open the paper, so I do not quote the pattern names. | [Rocha, Mascarenhas, Prada 2008 (listing)](https://gaips.inesc-id.pt/component/gaips/publications/showPublication/3/87) | Useful citation for the report's related work. |

Not verified by fetch, from memory only: Carroll et al. 2019, "On the Utility of Learning about Humans for Human-AI Coordination" (Overcooked; self-play partners coordinate badly with humans). Relevant to the report's "both stand at the door" symmetry failure; check the reference before citing.

## 2. Design rules for this game

1. **Lead and anchor.** Each beat has a lead (timing, aim, decision) and an anchor (go to a marked spot and stay). Anchor is exactly what the "go to the spot" model can learn. The human gravitates to lead; Buddy's typical error is leaving the anchor early.
2. **Geometry assigns roles.** The current recipes use roles "A"/"B" (either player) in 9 of 10 rooms. That is the symmetric choice the model cannot break. Use spawn sides, grates and blue/orange tiles so the role is a function of player id.
3. **Buddy's punch is never required.** 145 punch frames will not train a punch model. Where the partner must trigger something, use a button (stand on it), not a lever. Keep levers and launches for the lead.
4. **A fair punishment is** telegraphed (you could see Buddy's intent), physical (something falls or flies), and costs under 10 seconds. A stall costs nothing visible and is the worst outcome.
5. **One beat per room, no commute.** Rooms are 15 rows with 5 to 7 zigzag hops after the puzzle is already solved. Cut to 9 to 11 rows and put the exit where the beat ends.

## 3. Current rooms: what is weak

| Room | Verdict | Why |
|---|---|---|
| `key_door` | Rework | First room teaches the clunkiest verb. After the throw, the thrower climbs the same 3 ledges alone while the other waits (recipe phases 4 and 5 are dead time). Roles are symmetric. |
| `box_button` | Weak | The puzzle is over at floor level, then both players do a 7-hop climb. The holder only stands. |
| `boost_ledge` | Good | Anchor role is "stand at the marker". Only issue: Buddy must punch the lever up top if it is the one boosted. Swap the lever for a button. |
| `hold_door` + `elevator` | Duplicate | Same idea (momentary button, return the favour). `elevator` is 7 phases of waiting at 1.5 s per trip. Keep one. Both need Buddy to understand reciprocity, which is where it stalls. |
| `key_relay` | Good idea, slow | Two throws spread over a 6-hop climb. The fun part (throw, catch) is under 10% of the room time. |
| `launch` | Fine as teaching | Strict subset of `launch_catch`. Needs a punch from whoever stays behind, so the human must be the puncher. Nothing forces that. |
| `box_weight` | OK | Same anchor structure as `boost_ledge`. Long climb after. |
| `lanes` | Cut | No interaction: each player climbs alone and hits one lever. This is the "fell flat" pattern. |
| `launch_catch` | Best room | Launch, grab, throw, catch, rescue. Too late in the order (tier 0.55) for a 10-minute session to reach reliably. |
| Climb sections | Solo | Half the game has no co-op at all. 11 to 18 rows each. |

Unused, already-implemented mechanics: grates `H` (keys pass, players do not), spikes `^` (random safe launch), crumble `c` in rooms, springs `S` in rooms, teleporter pairs. These are free content.

Thing to check in the sim: a key carrier can probably step down onto the partner's head and be carried (riders move with their support; see `step`, the `b.support in deltas` branch). If true, the partner can climb normally with the key riding on top, which bypasses "the key is heavy". Either block it or make it a taught trick (idea 8).

## 4. Room and mechanic ideas

Cost includes layout, recipe, and tuning. "Verbs" are existing recipe verbs in `chunks.py`.

**1. Mail Slot (new first key room).** A full-height `H` grate wall at column 12 splits a short room (h = 9). Blue spawns with the key on the left, orange with the lock on the right. Throw through the grate.
- Why: the throw works on the first try, in 10 seconds, and the spawn side decides who throws. No climbing.
- Buddy failure: it wanders from the grate, your arc disappears, the key drops at your feet. Mild; this is the tutorial.
- New code: none. Verbs: grab, go, throw, catch. Cost: 1 h.

**2. Colour-keyed key room (fix for "nobody fetches the key").** Key on a blue-only shelf, lock reached by orange-only steps. Any existing key room can get this treatment.
- Why: the fetch/receive decision becomes a feature the model already has (which player am I).
- New code: none (`B`/`O` tiles). Cost: 1 h per room. Highest value for the ML story.

**3. Chimney Brigade (replaces `key_relay`).** A shaft 8 tiles wide. Blue ledges on the left wall, orange on the right, staggered 2 rows apart, 2 tiles wide. The carrier cannot climb, so the key zigzags: throw, climb past, catch, throw. Four or five passes in about 20 seconds.
- Why: the throw and catch become a rhythm instead of a single event. Add a streak counter with rising pitch.
- Buddy failure: it is not on its ledge yet, you throw anyway, the key drops down the shaft. You lose the streak and about 8 seconds. Your call to throw early, so it is fair.
- New code: none. Verbs: go, throw, catch. Cost: 1.5 h. Still needs Buddy to throw; see idea 11.

**4. Crumble Commit.** The key sits on a 3-tile crumble bridge (`c`) over a drop to the room floor. Stepping on it starts a 0.5 s timer. The partner waits on a ledge within throwing range.
- Why: trust made mechanical. You commit only when the partner is set. Grab, turn, throw in half a second feels great when it works.
- Buddy failure: it walks off just as you step on. You fall with the key, the bridge regrows in 3 s, you glare at it. Recovery under 10 s.
- New code: none. Verbs: go, hold, grab, throw, catch. Cost: 1.5 h.

**5. Moving Catcher.** The lock is at the far end of a free-moving platform's travel. The partner rides the platform; you throw from a fixed ledge. Aim assist targets where the partner is now, so a throw while the platform is fast misses. The platform eases to a stop at each end, which is the tell.
- Why: skill for the lead (timing), pure anchor for the partner (stand on the platform). The dotted arc is the timing cue.
- Buddy failure: it hops off the platform. The key sails past and falls. Funny, cheap.
- New code: none. Verbs: go (to `elev`), hold, throw, catch. Cost: 1.5 h, mostly tuning period and range.

**6. Stepping Stone.** A spike pit 7 tiles wide with a one-tile pillar in the middle. The partner stands on the pillar; you jump onto their head and boost-jump to the far side, then stand on a button that grows a bridge for them.
- Why: `boost_ledge` turned sideways, with stakes, and the reciprocity beat uses a button so Buddy never needs to punch.
- Buddy failure: it leaves the pillar while you are in the air. You land on spikes and get launched in a random safe direction. This is the funniest failure available and it already exists in the sim.
- New code: none. Verbs: go, base, boost, hold. Cost: 1 h.

**7. Weave (replaces `lanes`).** Two lanes separated by a grate wall instead of a solid one. The key starts in the blue lane. Each lane has a wall its carrier cannot hop, so the key passes through the grate three times while the players alternate carrying and climbing.
- Why: same art and colour rule as `lanes`, but every step needs the other player.
- Buddy failure: it climbs ahead of the next window, so your throw has no arc and you wait. Needs the intent marker (section 5) to stay readable.
- New code: none. Cost: 2 h (layout tuning for three valid arcs).

**8. Piggyback Bridge.** A blue-only walkway over spikes. Orange rides across on blue's head, optionally holding the key under a low ceiling that blocks throw arcs.
- Why: a new use of head-standing where one player moves and one does nothing, so it is never "one human drives both".
- Buddy failure as carrier: it turns round halfway and takes you back. As rider: it hops off into the spikes and gets launched.
- New code: none if rider-carry works as read. Needs one new recipe verb ("ride") for the bot. Cost: 2 to 2.5 h. Test first.

**9. Skip Shot (stretch).** Keys already bounce on springs at 0.7 strength (about 3.6 tiles up, about 6 tiles along). A ceiling blocks any direct arc; drop the key off a ledge onto a spring and it skips across to the partner.
- Why: a trick shot. Deterministic, so the standing spot can be marked.
- Risk: aim assist will take any direct arc it finds, so the layout must really block them. Cost: 2 to 3 h. Do last or drop.

**10. Launch Delivery (rework of `launch`).** Punching a partner who holds the key launches them at half strength (about 1.2 tiles up, a short hop across). A 3-tile gap that a carrier cannot hop: punch them over.
- Why: combines the two signature verbs. The human is the puncher by construction if Buddy is steered to the key by colour tiles.
- Buddy failure: it faces the wrong way and you punch it off the ledge with the key. Entirely your fault, which is the joke.
- New code: none. Verbs: grab, launch, fly. Cost: 1.5 h. Check the half-strength distance in the sim.

**11. "Call for it" (mechanic, optional).** If the partner holds the key and a valid arc to you exists, your punch button makes them throw. The catcher becomes active and the human controls the timing.
- Why: removes the hardest thing Buddy has to learn from the critical path, and makes catching a verb.
- ML angle: each call is a labelled "throw now" example for the punch classifier, which has only 145 positives. After N calls, let Buddy throw unprompted and report how often it matches.
- Trade-off: the human now triggers an action of the other character. It is one press, not simultaneous control, but it does bend the user's rule. Offer it as a toggle. Cost: 1 h in `apply_input`.

**12. Co-op shortcuts in climbs.** In each climb section add one optional 4-tile rise that needs a boost or a punch launch and skips about a third of the section. Shorten early sections to 7 or 8 rows.
- Why: climbs stop being solo. Optional, so a bad Buddy cannot softlock you.
- Cost: 1.5 h in `filler`.

Suggested teach order (10-minute session reaches about room 8): Stepping Stone, Mail Slot, `hold_door`, colour-keyed `key_door`, Crumble Commit, Chimney Brigade, `launch`, Moving Catcher, `launch_catch`, Weave. Cut `lanes`, `elevator`, and one of the two box rooms.

Minimum set if only one day goes to rooms: ideas 1, 2, 6, 4, 3 (about 6 h, no sim changes).

## 5. Game feel, ranked by fun per hour

All are render or play-loop side and read the event list `World.step` already returns (`jump`, `boost`, `punch_hit`, `throw`, `pickup`, `unlock`, `button`, `spike`, `crumble`, `item_home`, `chunk`). The sim and logs stay deterministic.

| # | Upgrade | Hours | Why it ranks here |
|---|---|---|---|
| 1 | **Buddy intent marker**: draw a small flag at the spot the WHERE model chose, plus a thin dotted line from Buddy. | 1 | Turns "runs away randomly" into something you can read and react to. Also the best figure for the report. |
| 2 | **Sound**: 12 short effects (jump, land, punch, hit, throw, catch, unlock, button, gate, spike, fall, section clear). Synthesise with numpy or a free sfx generator; catch pitch rises with streak. | 2 | The game is silent as far as `render.py` shows. Largest single change in feel. |
| 3 | **Buddy emotes**: one-glyph bubbles keyed to events ("!" on catch, "?" when stuck 3 s, sweat drop after it drops the key or leaves a button). | 1 | Makes mistakes read as character, not bug. |
| 4 | **Hit-stop and shake**: freeze 3 frames on `punch_hit`, 2 on catch; 2 to 4 px shake on punch, spike, unlock. Skip sim steps in the play loop, do not change the sim. | 1 | The punch is the core verb and currently has no weight. |
| 5 | **Key trail and catch flash**: 6-frame trail on a flying key, white flash ring on catch, lock tiles burst into particles. | 1 | Makes the throw the visual centre of the game. |
| 6 | **Squash, stretch, dust**: stretch on jump, squash on land, 3 dust pixels. | 1 | Standard, cheap, everywhere. |
| 7 | **Height feel**: best-height line drawn across the tower, banner every 50 tiles, background darkens to stars with height. | 1 | Gives the benchmark number a place in the world. |
| 8 | **End card with blame**: "Height 142. Catches 9, best streak 4. Buddy oopsies 3, yours 5." | 1 | The shareable joke; reinforces the golden rule. |
| 9 | **Forgiveness**: corner correction (nudge 3 px round a ledge corner), halved gravity at jump peak while jump is held. | 1.5 | Touches the sim, so retest the bot's planner. Do only if playtesters miss jumps. |
| 10 | **Camera**: look 2 tiles up while climbing; follow the faller briefly on a long fall. | 0.5 | Small. The room framing is already good. |

## 6. Ten-minute session arc

| Minute | What happens | Purpose |
|---|---|---|
| 0:00 to 0:45 | Short climb (7 rows). Green pal leads. First optional boost shortcut. | Movement feel, first laugh at a punch. |
| 0:45 to 1:30 | Stepping Stone. Pal is the stone. | First dependence, first spike launch. |
| 1:30 to 2:30 | Climb, then Mail Slot. Pal catches. | First throw succeeds immediately. |
| 2:30 to 3:30 | `hold_door`, then a climb. Pal leaves; Buddy takes over with a banner: "Buddy is watching you now." | Hand-off. The player knows the next partner is the learner. |
| 3:30 to 5:00 | Colour-keyed key door, then Crumble Commit. Buddy's first visible mistakes; intent flag makes them readable. Tab takeover is prompted once. | The golden-rule beat: you teach it by doing its job. |
| 5:00 to 6:30 | Chimney Brigade. Streak counter. | Peak of the throw and catch. |
| 6:30 to 8:00 | Harder climb with crumble and movers; `launch`. | Tension: a fall now costs real height. |
| 8:00 to 9:30 | Moving Catcher or `launch_catch`. | Hardest coordination; likely where the run ends. |
| 9:30 to 10:00 | End card: height, streak, blame tally, "Buddy learned N new spots from you." | Payoff and a reason to play again. |

## 7. Open risks

- Nothing above was tested in the sim. Ideas 5, 8, 9, 10 depend on distances I derived by hand.
- Every new room needs a bot recipe or the scripted prior and the pal cannot play it. All but idea 8 use existing verbs.
- Changing rooms changes the benchmark. Freeze the room set before the final model comparison, and rerun all models on it.
- Ideas 3, 4, 7 still need Buddy to throw. Without idea 11 or a better punch model, the human must hold the key in those rooms, which colour tiles (idea 2) can force.
