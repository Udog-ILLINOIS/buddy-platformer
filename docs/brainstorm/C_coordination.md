# C. Coordination: role assignment, intent reading, pings, visible intent

Scope: read `BRIEF.md`, `goals.py`, `bot.py`, `features.py`. I did not read `chunks.py`, `play.py`, `render.py` or `evaluate.py`, so anything about recipes' exact contents, key bindings or the renderer is an assumption. Nothing here was run; hour costs are estimates.

## 1. What the code says about the failure

Four things in the current code produce the "both stand at the door" and "runs away randomly" behaviour. All are readable straight from `goals.py`.

1. **The policy is symmetric by construction.** `flat_features` and `pair_features` are entirely relative to "me" (deliberately, so blue's data teaches orange). There is no player id and no "am I closer than my partner" feature. Two copies of one deterministic argmax policy in near-identical states pick the same spot. This is exactly the lever-game problem in Other-Play [1]: with no asymmetry to hang a convention on, a symmetric policy cannot split roles.
2. **The partner-goal feature probably teaches herding, not splitting.** The last pair feature is "candidate is within `NEAR`=2 tiles of the partner's goal". In the scripted prior, both characters gather at adjacent spawn spots and both end at the exit, so that feature is likely *positively* correlated with the label on most rows. Role-splitting moments (one grabs, one waits) are a small minority. Check this first: compute P(label within NEAR of pgoal) over the 166k choices. If it is well above the base rate, the feature is pulling the two together. (Hypothesis, not measured.)
3. **`partner_goal()` for a moving human asks the same model from the human's side.** It inherits the same bias, so it predicts "door" for the human and the buddy then... also goes to the door.
4. **"Runs away randomly" is built in.** `drop_here` removes the current spot from the candidates, and the leaver is *sampled* (`rng.random() < ...`) every 12 frames. So sooner or later the buddy must leave, and when it does it must go somewhere else, even if staying is right. There is no "stay" option and no hysteresis.

Also relevant: the reported benchmark is self-play (model drives both). Carroll et al. [2] showed self-play score and with-human score diverge in both directions; an agent can be poor in self-play and fine with a partner that leads. The scripted bot already has a "partner is human" mode (`ScriptedBot(control={one})`, `lenient`, `follow_lead`), so a cross-play number (learned buddy + scripted partner as a human proxy) is nearly free and is the more honest measure of "is it a good buddy".

## 2. What the literature says (short)

- **Ad hoc teamwork** [3][4]: cooperate with an unknown partner with no pre-agreed protocol. Standard recipe: infer the partner's type/goal online, then best-respond.
- **Zero-shot coordination / Other-Play** [1]: self-play finds arbitrary conventions; break symmetry only with features that are *grounded* in the state (distance, who holds what), not arbitrary labels. The scripted bot's `assign_roles` already does this (closer player grabs).
- **Overcooked** [2][5]: self-play agents assume the partner plays their convention and fail with people; agents trained against a human model, or a diverse partner population (FCP), do better. Gains come from the agent *adapting to* the human, i.e. following.
- **Intent inference** [6][7]: Bayesian inverse planning. P(goal | motion) ∝ P(goal) × how efficiently the motion approaches that goal. "Too Many Cooks" applies it to sub-task delegation: infer which sub-task the partner took, take another.
- **Leader/follower and mutual adaptation** [8]: role switching and one side adapting improve team fluency and trust. Simplest stable convention with a human: human leads, AI complements.
- **Legibility** [9]: predictable motion (what the observer expects) differs from legible motion (motion that reveals the goal early). A companion should favour legible.
- **Shipped companions** [10][11][12]: Elizabeth's design goal was that the player never has to worry about her; she moves between authored destinations. Ellie's buddy AI talk is candid that the systems are about staying close, out of the way, and believable rather than optimal. One 2011 design essay puts it as: companion AI should be as predictable as enemy AI is unpredictable. Common tricks: follow by default, authored "points of interest", barks announcing intent, never blocking the player.
- **Pings** [13]: one button, contextual meaning chosen from what is under the marker, a spoken callout, and an acknowledgment from the receiver. Respawn tuned it by playtesting for a month with voice muted.
- **Human-gated corrections and relabeling** [14][15][16]: HG-DAgger learns only from the moments the human chooses to intervene. Hindsight relabeling treats the state actually reached as the goal that was commanded, giving goal-conditioned labels for free.

## 3. Fixes

### Fix 1. Symmetric failure (nobody fetches the key)

**1a. Leader/follower decision order (the main fix).** One character decides first; the other is told that decision and best-responds. With a human, the human is always leader. In self-play, the leader is chosen by a grounded tie-break (closer to the nearest free key/lever/box, else leftmost), the same rule `assign_roles` uses.
- Code: in `GoalBuddy._choose`, if I am the leader, score with `pgoal=None`; if follower, score with `pgoal = partner.target` and force a re-choose whenever the leader's target changes. Train with pgoal dropout (blank it on ~50% of rows) so the `pgoal=None` path is in-distribution.
- Cost: 2 h. ML story: helps. It is a named technique (Stackelberg / sequential best response) and gives an ablation: simultaneous vs leader-follower.

**1b. Grounded asymmetry and "claimed" features.** Add to each candidate row: `my_dist - partner_dist` to this spot; "I am closer than partner"; `my_dist - partner_dist` to the nearest free key; and "the object this spot serves (key/button/lever/box) is already claimed" = partner holds it, stands on it, or partner goal is within NEAR of it. Split the existing "near partner goal" feature into "same spot, exclusive object" vs "same floor".
- Code: `pair_features` only; about 6 new columns. Retrain.
- Cost: 2 h. ML story: helps (feature ablation with a significance test on complementarity rate, see section 4).

**1c. Reweight the rare role-splitting labels.** Up-weight rows whose target is an interaction stop (key pickup, button, lever, box, partner's head) by 5 to 10 using the existing `weights` path in `GoalModel.fit`. "Go to the exit" rows currently swamp them.
- Cost: 1 h. ML story: helps (class imbalance is a CS441 topic).

**1d. Add "stay" as a candidate and hysteresis.** Keep the current spot in the candidate list (label = stay when the next stop is the same place), and switch target only if the new score beats the current target's score by a margin. Replace the sampled leaver with a threshold. This removes the forced, random departures.
- Code: `drop_here` use in `_choose` and `goal_dataset`; `act()` leave logic.
- Cost: 2 to 3 h. ML story: neutral to helpful; makes the 53% "stay" baseline part of the model instead of a competitor.

**1e. Precondition mask (fallback only).** Hide candidates at a locked door while nobody holds or is heading for the key. Works, but it is hand-written puzzle knowledge.
- Cost: 1 h. ML story: hides it. If used, report it as an ablation row, not as the model.

### Fix 2. Read the human's intention, take the complementary role

**2a. Intent filter over objects, not tiles.** Maintain a belief over a small set of human sub-goals in the current chunk: each free key, button, lever, box, the door/lock, partner's head, the exit, "waiting". Every 12 frames: `logit[g] = 0.9*logit[g] + beta*(dist_prev(g) - dist_now(g))`, plus hard evidence (holding the key means thrower, which `follow_lead` already uses; standing on a button means holder). This is Bayesian inverse planning [6][7] with straight-line distance as the planner.
- Use: replace the "moving person" branch of `partner_goal()`. If max belief > ~0.6, pass that object's spot as `pgoal` and the buddy (follower, 1a) best-responds. Below that, **follow by default**: target a spot 2 to 3 tiles behind the human. Never pick a far spot on a guess.
- Cost: 3 h. ML story: neutral as written (it is a hand-set filter), helpful with 2b.

**2b. Learned intent classifier (new model for the comparison table).** Features: last ~30 frames of displacement toward each object type, holding flags, chunk kind. Label: the object type of the human's next stop, which the logs already give. Train logreg vs boosting; compare with the 2a filter and a "nearest object" baseline. Plot accuracy against seconds before arrival. That curve is an explainable figure and connects directly to legibility [9].
- Cost: 3 to 4 h. ML story: strongly helps; second learned component with its own baseline and test.

**2c. Complement table.** Count, in the scripted data, P(my sub-goal type | partner sub-goal type, chunk kind). A small table: "partner to key, I go to catch spot"; "partner on button, I go through gate". Use it as a prior added to the scorer's log-odds, or as a feature.
- Cost: 2 h. ML story: helps (naive-Bayes-style, easy to explain). It leans on the scripted recipes for its counts; say so.

### Fix 3. A ping that commands the buddy and yields clean labels

**Mechanism.** Two keys.
- **Call** (tap): "come to me". Marker on the human's spot (or head, if the human is standing still under a ledge).
- **Ping** (hold): time slows, the buddy's top 3 to 4 candidate spots are shown as numbered markers, plus the nearest unclaimed key/button/lever if not already listed. Press the number. Tap ping while the buddy is moving = **veto** ("not that"): the buddy bans its current target and takes its next choice.
The buddy acknowledges with a bubble ("On it") and holds the pinged spot until it is used, re-pinged, or ~10 s pass. This matches the user's "learn go to the marker" decision and the contextual-ping-plus-acknowledge pattern [13].

**Why the labels are clean.** A ping is exactly one row group in the existing format: state, the buddy's candidate list, chosen index. No stop segmentation, no guessing the horizon, and it is a label for the *buddy's* seat in the *buddy's* state (true DAgger, human-gated as in [14]) instead of a label inferred from what the human did in their own seat. A veto is a clean negative.

**Code sketch.**
- `play.py`: on ping, compute `cands` via `SpotSpace.candidates(state, buddy_id)`, show top-k by `model.score`, write `{"type":"ping","f":..,"who":buddy_id,"cand":[kind,col,row,ref],"veto":bool}` to the session log.
- `GoalBuddy`: `command(cand)` sets `target`, `nav`, and a `hold_until` frame that suppresses the leaver.
- `goal_dataset`: read ping rows, build `pair_features` with the pinged candidate as the positive, weight x10 through the existing weights path.
- **Marker as a feature, taught by hindsight relabeling** [15][16]: add columns `has_marker`, candidate dx/dy to marker, `is_marker`. On ~30% of all existing rows, place a synthetic marker at the true next stop (with 0 to 2 tiles of noise). The model learns "marker means go there" from all 166k rows without one extra minute of play, and real pings then fine-tune it.
- Cost: UI + logging + command 3 to 4 h; marker features + relabeling 2 h.

**ML story: helps, and gives the best human-in-the-loop metric available**: pings and vetoes per puzzle across sessions (should fall as the model learns), and held-out accuracy on ping rows for models trained with vs without ping data (McNemar or paired bootstrap). Honest caveat: with the marker feature, an obedient buddy is partly "following orders". Report both conditions: with pings allowed, and pings disabled.

### Fix 4. Make intent visible so mistakes feel fair

Ordered by value per hour.
1. **Target marker**: small flag in the buddy's colour at `self.target`, thin dotted line from the buddy. 1 h.
2. **Intent bubble** from the target's features (no new model): near a key "I'll get the key"; on a button "Holding this"; lever "Got the lever"; partner's head "Hold still"; follow "Right behind you"; `nav.failures > 6` "Can't reach that!". `SAY_MINE`/`SAY_YOURS` in `bot.py` already hold most of the strings. 1.5 h.
3. **Commit and anticipate**: face the target and pause ~10 frames before moving; hysteresis from 1d so it does not flip. Before a punch or throw, a ~20 frame wind-up that shows the same dotted arc the human gets. This is the legibility point [9]: the motion should announce the goal. Since the user wants buddy mistakes to punish, the telegraph is what makes that punishment fair: the human had the chance to see it coming and veto. 1.5 h.
4. **Show its read of you**: a small icon over the human ("you: key?") from the fix 2 belief. When the buddy takes the wrong role, the player sees it misread them, and learns to move more legibly themselves. 1 h.
5. **Ask when unsure**: if the top-2 score margin is small, show "?" and both ghost markers and wait for a ping. This is uncertainty sampling: labels arrive where the model is least sure. 2 h on top of fix 3.

ML story: 1 to 3 neither help nor hide (pure presentation, but they make the demo video readable). 4 and 5 help: they expose model outputs, and 5 is active learning.

## 4. Evaluation additions (cheap, strengthen the report)

- **Cross-play**: learned buddy + `ScriptedBot(control={0})` as the human proxy, same 8 seeds. Report next to self-play. 1 to 2 h. Caveat: the scripted partner is far more patient and consistent than a person [2].
- **Complementarity rate**: at puzzle decision points, fraction where the two chosen goals are different exclusive objects. Directly measures fix 1; paired Wilcoxon across seeds, as already used.
- **Intent accuracy vs time-before-arrival** (2b), and **pings per puzzle over sessions** (3).

## 5. Suggested order for six days

| Order | Item | Hours |
|---|---|---|
| 1 | 1d stay + hysteresis; 4.1 to 4.3 marker, bubble, wind-up | 5 to 6 |
| 2 | Check the herding hypothesis; 1a leader/follower; 1b features; 1c weights | 5 |
| 3 | Cross-play eval + complementarity metric | 2 to 3 |
| 4 | 3 ping/veto + marker feature + hindsight relabeling | 5 to 6 |
| 5 | 2a intent filter + follow-by-default; 2b classifier if time | 3 to 7 |

Roughly 20 to 27 hours. If time runs out, drop 2b/2c and 4.5 first; keep 1a, 1d, the ping and the target marker. Skip 1e unless the key door is still broken on day 5.

## Sources

1. Hu, Lerer, Peysakhovich, Foerster. "Other-Play" for Zero-Shot Coordination. ICML 2020. https://arxiv.org/abs/2003.02979
2. Carroll et al. On the Utility of Learning about Humans for Human-AI Coordination. NeurIPS 2019. https://arxiv.org/abs/1910.05789
3. Stone, Kaminka, Kraus, Rosenschein. Ad Hoc Autonomous Agent Teams: Collaboration without Pre-Coordination. AAAI 2010. https://ojs.aaai.org/index.php/AAAI/article/view/7529
4. Mirsky et al. A Survey of Ad Hoc Teamwork Research. EUMAS 2022. https://arxiv.org/abs/2202.10450
5. Strouse et al. Collaborating with Humans without Human Data (Fictitious Co-Play). NeurIPS 2021. https://arxiv.org/abs/2110.08176
6. Baker, Saxe, Tenenbaum. Action understanding as inverse planning. Cognition 113(3), 2009. https://dspace.mit.edu/handle/1721.1/60852
7. Wang, Wu, Evans, Tenenbaum, Parkes, Kleiman-Weiner. Too Many Cooks: Bayesian Inference for Coordinating Multi-Agent Collaboration. https://arxiv.org/abs/2003.11778
8. Nikolaidis, Shah. Human-robot cross-training. HRI 2013. https://dspace.mit.edu/handle/1721.1/81277 ; Nikolaidis et al. Human-robot mutual adaptation, IJRR 2017. https://personalrobotics.cs.washington.edu/publications/nikolaidis2017mutual.pdf
9. Dragan, Lee, Srinivasa. Legibility and Predictability of Robot Motion. HRI 2013. https://www.ri.cmu.edu/publications/legibility-and-predictability-of-robot-motion
10. Abercrombie. Bringing BioShock Infinite's Elizabeth to Life: An AI Development Postmortem (GDC 2014), as covered in https://gamesbeat.com/how-soccer-and-theater-helped-irrational-create-bioshock-infinites-elizabeth/ and https://www.gameinformer.com/b/news/archive/2014/03/18/by-your-side-irrational-discusses-how-it-kept-players-connected-with-elizabeth.aspx
11. Dyckhoff. Ellie: Buddy AI in The Last of Us. GDC 2014 / Game AI Pro 2 ch. 35. https://www.gamedeveloper.com/design/video-ellie-s-buddy-ai-in-i-the-last-of-us-i- (I read coverage only, not the chapter text.)
12. Kim. Thinking About Elizabeth, Part 2 (design essay, 2011). https://gamedeveloper.com/design/thinking-about-elizabeth-part-2
13. Apex Legends smart comms: https://gamedeveloper.com/design/respawn-played-with-muted-mics-to-get-i-apex-legends-i-smart-comms-system-just-right ; https://www.pcgamer.com/apex-legends-ping-system-is-a-tiny-miracle-for-fps-teamwork-and-communication
14. Kelly, Sidrane, Driggs-Campbell, Kochenderfer. HG-DAgger: Interactive Imitation Learning with Human Experts. https://arxiv.org/abs/1810.02890
15. Andrychowicz et al. Hindsight Experience Replay. NeurIPS 2017. https://arxiv.org/abs/1707.01495
16. Lynch et al. Learning Latent Plans from Play. CoRL 2019. https://arxiv.org/abs/1903.01973 (goal-conditioned BC from play; I did not verify its relabeling details from the paper text.)
