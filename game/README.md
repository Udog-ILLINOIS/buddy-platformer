# Twins (working title)

A puzzle platformer about twins. One of them lost his memory; what you show him comes back to him.

**The one rule:** your twin repeats your moves, from wherever he is standing.

| | keys | gamepad |
|---|---|---|
| move, drop through a thin floor | A D, S or arrows | stick or pad |
| jump | Space, W, Z | A |
| watch me (again to stop; twice = come here) | J or X | X |
| your turn (again to stop him) | K or C | B |
| wave, or pat your twin when you are beside him | L or V | Y |
| rewind (hold), up to half a minute | U or Backspace | LT |
| hint, restart the room, pause | H, R, Esc | LB, back, start |

    npm install
    npm run dev      # play at http://localhost:5180
    npm run build    # dist/: a plain web page, ready to zip for itch.io
    npm test         # plays every room; about half a minute
    npm run shots    # a picture of every room in shots/

`src/sim.ts` is the world (no drawing), `src/levels.ts` the rooms, `src/endless.ts` the night climb, `src/scene.ts` the pictures,
`src/audio.ts` the sound, `src/game.ts` the menus and flow, `src/main.ts` the browser. Design: `DESIGN.md`.
Animations go in `public/cut/` and are named in `src/cutscenes.ts`; empty slots are skipped.
