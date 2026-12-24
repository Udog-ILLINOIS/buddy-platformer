# Playtest: one friend, 30 minutes

You want to see where they get stuck, not hear that it is nice. Three to five friends are enough to find the worst spots.

## Give them the game

    npm run build:one      # makes dist/twins.html

`dist/twins.html` is the whole game in one file. Send it by USB stick, AirDrop, a shared drive or chat. They save it and double-click it.

- A computer with a keyboard, or a gamepad. Phones usually show such a file without running it.
- No internet needed. Progress and notes stay in that browser, on that computer. The same file, in the same place, in the same browser goes on where they stopped.
- Not a private window: its notes are gone when it closes.
- On your own computer use a browser you never played in, or settings > erase progress (this erases your progress and notes too).
- Some mail programs block .html files. Then zip it.

## Before

Say only: "It's a puzzle game about twins. Say out loud what you think. You can't do anything wrong, I'm testing the game, not you. Stop whenever you want." Nothing about keys or the idea. Sound on. Ask before you film the screen or them.

## While they play

**Don't help.** Not a word, not a nod. If they ask, say "what would you try?". Only when they want to give up: pause > skip this room (the notes write that down).

Write down the time, the room and what you saw:

| write down | because |
|---|---|
| the first thing they say in a new room | is the idea visible? |
| words they read out wrong, or didn't read | the help text is at fault |
| "what?", sighs, leaning back, laughing | the notes can't see a face |
| what they *thought* would happen when it went wrong | the most useful line of all |
| photos: seen? wanted? walked past? | |
| when they look at the clock or their phone | |

## Afterwards, before you explain anything

1. Who are these two, and what are they doing there?
2. Which room was the worst? What did you think you had to do?
3. Was there a moment when you blamed the game, not yourself?
4. Would you play on tomorrow? What for?

## The notes

They press Esc, then settings > copy play notes, and paste it to you. (If the browser doesn't allow copying, the words appear on the screen, ready to copy.) Nothing is ever sent by itself, and there is no name in it: only rooms, times, falls, places, and which help text was on the screen. Do it *before* anybody presses erase progress.

Save each as a file, for example `anna.txt`, and run

    node tools/playnotes.ts anna.txt ben.txt

It lists the worst rooms first with a likely reason, a map of the falls, and the rooms our machine measure thought were easy.

## What to fix

- One player stuck: watch for it. Two stuck in the same place: fix it.
- Fix what they *did*, not the solution they suggest.
- Trust what you saw over the numbers, and the numbers over what they say.
- Fix the top two or three, then ask a *new* friend. Nobody can see a room for the first time twice.
