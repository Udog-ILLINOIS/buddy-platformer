"""Game constants. Units: logical pixels and frames (60 frames = 1 second)."""

TILE = 16
VIEW_W, VIEW_H = 426, 272  # logical resolution (~26 x 15 tiles visible)
SCALE = 3                  # window = 1278 x 816 (resizable)
FPS = 60

# Movement
GRAVITY = 0.18
MAX_FALL = 4.5
RUN_SPEED = 2.0
JUMP_VEL = 4.0             # apex ~44 px (~2.75 tiles), ~0.73 s in the air
JUMP_CUT = 0.5             # releasing jump early cuts upward speed
COYOTE_FRAMES = 8          # can still jump shortly after walking off a ledge
JUMP_BUFFER_FRAMES = 8     # jump pressed shortly before landing still counts
BOOST_MULT = 1.15          # jumping off your partner's head: ~4.7 tiles total
SPRING_VEL = 6.5           # springs: ~7 tiles

# Bodies
PLAYER_W, PLAYER_H = 12, 16
BOX_SIZE = 16
BOX_PUSH_FACTOR = 0.6      # walking speed while pushing a box
PLATFORM_H = 6             # moving platforms / elevators are thin and one-way

# Punch
PUNCH_COOLDOWN = 20
PUNCH_ACTIVE = 6           # frames the fist is drawn (hit lands on the first)
PUNCH_RANGE = 12
PUNCH_KB_X = 3.0
PUNCH_KB_Y = 5.2           # punching your partner launches them ~4.7 tiles up
KB_DECAY_GROUND = 0.80
KB_DECAY_AIR = 0.97

# Key: walk into it to grab; punch while holding to throw (aimed at your partner)
KEY_W, KEY_H = 10, 6
THROW_VX = 3.2             # unaimed throw
THROW_VY = 3.2
THROW_AIM_RANGE = 22 * 16  # aim assist reaches a partner this far away
THROW_STEP_X, THROW_STEP_Y = 12 * 16, 4 * 16  # social rooms: a key goes up one platform at a time
THROW_MAX_RISE = 60        # px: a key flies at most ~3.75 tiles up (a jump reaches ~2.75)
CATCH_PAD = 6              # generous catching
PICKUP_COOLDOWN = 20       # thrower can't instantly re-grab what they threw
ITEM_IDLE_RESPAWN = 1200   # an untouched key returns home after 20 s

# Switches
GATE_CLOSE_DELAY = 45      # gates stay open 0.75 s after a button is released
CRUMBLE_FRAMES = 30        # crumbling platforms break 0.5 s after you stand on them
CRUMBLE_RESPAWN = 180      # and grow back after 3 s
ELEVATOR_FRAMES = 90      # elevator travel time end to end

# Teleporter doors: stand inside for this many frames
TELEPORT_FRAMES = 30

# Spikes: random force within bounds, random direction, never lands back on spikes
SPIKE_FORCE_MIN = 4.0
SPIKE_FORCE_MAX = 5.5
SPIKE_MAX_ANGLE_DEG = 70   # measured from straight up
SPIKE_RESAMPLES = 24
SPIKE_SIM_FRAMES = 300

# Logging
PNG_EVERY = 6              # backup screenshot every 6 frames (10 per second)

# the key is heavy: carrying it you can only hop, so it has to be thrown up to your buddy
KEY_JUMP_MULT = 0.5
TOSS_VX = 2.0       # an unaimed throw (no buddy in reach) is just a short toss
TOSS_VY = 0.0
FREE_THROW_VX = 2.0      # v6: a throw is always a small arc forward...
FREE_THROW_VY = 3.6      # ...rising ~2.3 tiles; the thrower's own motion adds to it
FREE_THROW_CARRY = 0.6   # share of the thrower's velocity the key keeps
BOX_STUCK_FRAMES = 180  # a box wedged against a wall (not on a button) goes back home

# Social rules (level flag `social`: room sets v3 and solo). Nothing here ever blocks progress.
STEAL_NO_GRAB = 30      # punched out of your hands: the victim can't re-grab the key for 0.5 s
STEAL_THIEF_WAIT = 6    # the key pops up for a moment before the thief can catch it
STEAL_POP_X = 0.5
STEAL_POP_Y = 2.0
STOMP_VY = 4.0          # landing on your partner's head at least this fast squashes them
STOMP_FRAMES = 40       # squashed: no jumping, slow walking
STOMP_SPEED = 0.5
LAUNCH_ROWS = 2         # a punched partner landing this many rows higher = lift, lower = shove
# energy (social rules): moving costs energy, berries refill it, standing still recharges slowly.
# Tired (below ENERGY_TIRED): slower, and jumps too low for a 2-tile ledge.
ENERGY_MAX = 100.0
ENERGY_WALK = 0.02       # per frame walking on the ground (~1.2 a second)
ENERGY_JUMP = 4.0        # per jump (a jump costs ~4 s of running)
ENERGY_REST = 0.01        # very slow: energy comes from pickups, not from waiting
ENERGY_REST_DILEMMA = 0.08  # the one-energy room, where resting is the puzzle       # per frame standing still (after ENERGY_REST_AFTER frames)
ENERGY_REST_AFTER = 120
ENERGY_REST_PLAY = 0.06    # the play tower (v4): a short sit-down gets you going again (~0 -> 50 in 14 s)
ENERGY_TIRED = 30.0
TIRED_SPEED = 0.75
TIRED_JUMP = 0.85        # apex 2.75 -> ~2 tiles
BERRY_ENERGY = 100.0 / 3  # one energy refills a third
ENERGY_CARRY_AT = 75.0   # touch an energy with at least this much: you carry it (else you eat it)
ENERGY_AUTO_EAT = 50.0   # carrying one and dropping below this: you eat it
HOG_NEED = 50.0          # taking an energy while the partner (same section) is below this and below you = hogging
HOARD_FRAMES = 300       # carrying one for this long while the partner is tired = hoarding
GIFT_RANGE = 12          # a spare thrown with the partner this close (tiles across / up-down) floats to them
GIFT_RANGE_Y = 8
DROP_FRAMES = 12         # down: fall through the thin platform you stand on
ABANDON_FRAMES = 600    # a puzzle room ahead of your partner for 10 s = abandon

# Dilemma rooms (v3, social rules): helping costs you something, the selfish way is quicker for you.
# World events: ["dilemma", kind, pid, "kind" | "selfish"], kind in door / stone / exit / energy.
HOLD_DRAIN = 0.06        # door: energy per frame while you stand on the button (and no resting there)
EXIT_SHUT = 900          # exit: the quick door takes one, then stays shut for 15 s
SOLO_DOOR_FRAMES = 1200  # v5 solo door: 20 s of standing in it (alone is possible, together is faster)
SLOW_DOOR = 600          # stone: the back door takes 10 s of standing in it (the way out nobody wants)
DILEMMA_ENERGY = 6.0     # energy: both arrive this tired (a tired jump can't make a 2-tile ledge)
ENERGY_GRACE = 90        # energy: the room's one energy is carried 1.5 s before you eat it (punch = throw it)
