# Twins (working title)

A puzzle platformer about twins. **One set of keys moves both of them.** Bring both to a door.

| | keys | gamepad |
|---|---|---|
| move, drop through a thin floor | arrows or A D S | stick or pad |
| jump | Space, Up, W, Z | A |
| again, show me how, pause | R, H, Esc | back, Y, start |
| two players (Pause: Players 2) | blue: A D W, orange: arrows | one pad each |

    npm install
    npm run dev         # play at http://localhost:5180
    npm run build       # dist/: a plain web page
    npm run build:one   # dist/twins.html: the whole game in one file
    npm test

**What it is:** six floors of twelve rooms, one screen each. A fall restarts the room for both in under half a second.
Three stars a room (home, photo, clock) buy hats. Today's five: five rooms you know, turned round, on one clock, new every day.

**The story, without a word:** orange fell and knows nobody, so they do whatever blue does. Each floor gives them one of the family back. At the top orange goes first, and blue copies them.

**Where things are:** `src/sim.ts` the world, `src/scene.ts` the pictures, `src/audio.ts` and `src/music.ts` the sound, `src/both/` the game (`f1`-`f6` rooms, `game` flow and menus, `day` today's five, `tale` the story, `ways` the known way through each room, made by `tools/duo/ways.ts`).
Making rooms: `tools/duo/BRIEF.md`.
