# Buddy

A puzzle platformer about a creature that does what you did.

**The one rule:** Buddy repeats your moves, from wherever he is standing.

| | keys | gamepad |
|---|---|---|
| move, drop through a thin floor | A D, S or arrows | stick or pad |
| jump | Space, W, Z | A |
| look: Buddy comes to you and watches (again: start over) | J or X | X |
| end the lesson; then go, or stop him | K or C | B |
| throw what you hold, or wave | L or V | Y |
| hint, reset the room, pause | H, R, Esc | LB, back, start |

    npm install
    npm run dev      # play at http://localhost:5180
    npm run build    # dist/: a plain web page, ready to zip for itch.io
    npm test         # plays every room; about half a minute
    npm run shots    # a picture of every room in shots/

`src/sim.ts` is the world (no drawing), `src/levels.ts` the rooms, `src/endless.ts` the night climb, `src/scene.ts` the pictures,
`src/audio.ts` the sound, `src/game.ts` the menus and flow, `src/main.ts` the browser. Design: `DESIGN.md`.
Animations go in `public/cut/` and are named in `src/cutscenes.ts`; empty slots are skipped.
