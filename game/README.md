# Twins (working title)

A puzzle platformer about twins. One of them lost their memory; what you show them comes back to them.

**The one rule:** your twin repeats your moves, from wherever they are standing.

| | keys | gamepad |
|---|---|---|
| move, drop through a thin floor | A D, S or arrows | stick or pad |
| jump | Space, W, Z | A |
| watch me (again to stop; twice = come here) | J or X | X |
| your turn (again to stop them) | K or C | B |
| wave, or pat your twin when you are beside them | L or V | Y |
| rewind (hold), up to half a minute | U or Backspace | LT |
| hint, restart the room, pause | H, R, Esc | LB, back, start |

    npm install
    npm run dev      # play at http://localhost:5180
    npm run build    # dist/: a plain web page, ready to zip for itch.io
    npm run build:one   # the same, plus dist/twins.html: the whole game in one file (see PLAYTEST.md)
    npm test         # plays every room; about half a minute
    npm run shots    # a picture of every room in shots/

`src/sim.ts` is the world (no drawing), `src/levels.ts` the rooms, `src/lessons.ts` the animated lessons, `src/scene.ts` the pictures,
`src/audio.ts` the sound, `src/game.ts` the menus and flow, `src/main.ts` the browser. Design: `DESIGN.md`.
The three story films are drawn live by a small 3D renderer in `src/cine/` (`r3.ts`), at the game's own resolution; hold any key to skip.
`npm run film intro` (or `halfway`, `ending`) draws one as pictures; `node tools/measure/film.ts` looks for mistakes in all three. How everything is measured: `LOOP.md`.
