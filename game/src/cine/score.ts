// The music of the films, tied to what is on screen. Blue is the felt piano ("you"), orange the clay pipe ("bud").
// The wave has four notes, C A C A. In the photograph both play it together. In the opening blue plays it and
// nobody answers. In the ending orange plays it first, blue copies, and then the parents answer an octave lower.
// What isn't the wave is the theme it grew into (see music.ts), in the key of the floor that follows: the road has it in the
// minor, slowly and alone; on the way out both play it, one just behind the other.
// Written as: seconds voice notes... ; several notes = a chord, "~" between notes = one after another.
const WAVE = (t: number, voice: string, m = 84, beat = 0.24) => `${t} ${voice} ${m}~${m - 3}~${m}~${m - 3} ${beat}`;
export const SCORE: Record<string, Record<string, string[]>> = {
  intro: {
    road: ["0 pad 50 57 65", "0 bass 38", "0.7 you 69~65~69~65 0.6", "3.0 pad 46 53 62", "3.0 bass 34", "3.3 you 70~69~65 0.6"],
    photo: ["0 pad 53 60 69", "0 bass 41", "0 cello 57", "2.1 cello 58", WAVE(0.6, "you"), WAVE(0.6, "bud", 81), "2.1 pad 46 58 65", "2.6 you 74~72~77 0.55", "2.1 bass 34"],
    door: ["0.4 pad 50 57 62", "0.4 bass 38", "2.4 bud 69"], found: ["0 pad 48 60 67", "0 cello 64", "0.9 you 72~76~79 0.3"],
    wave: ["0 pad 53 60 65", WAVE(1.45, "you")], show: ["0 pad 46 53 62", "0 bass 34", "1.0 you 72~69~72~77 0.3", "2.4 pad 53 60 65"], self: ["0 pad 53 60 69", "0 cello 57", "0.9 bud 84", "1.5 bud 81"], blank: ["0 pad 50 57 65", "0 bass 38", "1.5 bud 65", "2.2 bud 62"],
    copy: ["0 pad 46 53 62", "0.7 you 74~72~69 0.4", "2.3 pad 50 57 62", "2.5 bud 69", "3.6 you 69~72 0.16", "4.0 bud 69~72 0.16", "4.3 pad 48 60 67", "5.1 you 70~74 0.2", "5.2 pad 46 58 65", "5.2 bass 34", "5.2 cello 62", "6.6 cello 60", "5.7 bud 74~77 0.2", "6.6 pad 53 60 69", "6.6 bass 41", "7.1 bud 81"],
    away: ["0 pad 53 60 69", "0 bass 41", "0 cello 57", "0.4 you 72~69~72~77 0.5", "0.65 bud 72~69~72~77 0.5", "2.3 pad 48 60 64", "2.3 bass 36", "2.3 cello 55", "2.5 you 76~74~72 0.4", "2.7 bud 76~74~72 0.4"],
  },
  halfway: {
    out: ["0 pad 55 62 71", "0 bass 43", "2.4 bass 45", "0.8 bud 74~79~78 0.4", "2.4 pad 57 64 73", "2.6 bud 76~81 0.4"], unhook: ["0 pad 55 62 69", "0 cello 59", "0.5 bud 74~76~79 0.25", "1.75 bud 83"], sees: ["0 pad 54 61 69", "0.5 bud 78~81 0.25"],
    then: ["0 pad 55 62 71", "0 bass 43", "0 cello 62", "2.4 cello 64", "2.4 bass 45", WAVE(2.35, "bud", 86), "2.4 pad 57 64 73"],
    "lets go": ["0 pad 52 59 67", "0 bass 40", "3.4 cello 62", "5.2 cello 64", "6.6 cello 62", "5.2 bass 45", "2.5 bud 74", WAVE(3.3, "bud", 86), "3.4 pad 55 62 71", "3.4 bass 43", "4.8 bud 79~83~86~91 0.1", "5.2 pad 57 64 73", "6.5 you 79~83~86~91 0.1", "6.6 pad 55 62 71", "6.6 bass 43"],
    gone: ["0 pad 54 62 69", "0.6 bud 81~83~86 0.4", "0.9 you 81~83~86 0.4", "2.2 pad 55 62 74", "2.2 bass 43"],
  },
  night: {   // orange's voice alone; the answer never comes, until the last shot, where blue has three notes of it and starts to walk
    lamp: ["0 pad 50 57 65", "0 bass 38", "0.5 bud 69~72~74 0.45", "2.0 pad 53 60 69", "2.0 bass 41", "2.1 bud 77~76~72 0.4"],
    road: ["0 pad 46 53 62", "0 bass 34", "0 cello 58", WAVE(1.3, "bud", 81)],
    again: ["0 pad 50 57 65", "0.3 bud 69~72~74 0.4", "1.5 pad 48 55 64", "1.6 bud 72~69 0.4"],
    stair: ["0 bass 38", "0.3 bud 69~72~74 0.45"],
    dark: ["0.9 cello 57", "2.0 bass 38", "2.0 pad 50 57 65", "2.3 you 69~72~74 0.45", "3.6 pad 46 53 62", "3.6 bass 34", "3.6 cello 62"],
  },
  ending: {
    under: ["0 pad 46 53 62", "0 bass 34", "0.4 bud 69~72~74 0.45", "0.65 you 65~69~70 0.45", "1.9 bass 41", "1.9 pad 53 60 69", "2.1 bud 77~76~72 0.4", "2.35 you 74~72~69 0.4", "3.9 pad 48 55 64", "3.9 bass 36"], promise: ["0 pad 53 60 69", "0.9 pad 50 57 65", "2.2 you 69~72~74 0.3", "3.4 you 77~79~81~84 0.3", "2.2 pad 46 58 65", "5.2 pad 53 60 69", "5.2 bass 41", "2.2 cello 62", "5.2 cello 60"],
    reads: ["0 pad 50 57 65", "0 cello 57", "1.9 cello 64", "0.95 bud 77", "1.9 bud 76~77~81 0.28", "1.9 pad 48 60 67"], home: ["0 pad 46 53 62", "1.2 bud 77", "0 bass 34", "2.45 bass 36", "2.45 pad 48 60 64"],
    first: ["0 pad 50 57 65", WAVE(1.65, "bud"), WAVE(2.75, "you", 81), "1.6 pad 46 58 65", "3.7 pad 48 60 67"],
    answer: ["0 pad 53 60 69", "0 bass 41", "0 cello 57", "2.5 cello 60", "2.5 bass 45", WAVE(0.75, "you", 72), WAVE(1.35, "bud", 69), WAVE(1.71, "you", 72), "2.5 pad 57 64 72"],
    morning: ["0 pad 46 58 65", "0 bass 34", "0 cello 62", "1.8 cello 64", "3.6 cello 60", WAVE(0.1, "you"), WAVE(0.1, "bud", 81), "1.8 pad 48 60 67", "1.8 bass 36", "2.2 you 79~81~84 0.35", "3.6 pad 53 60 69", "3.6 bass 41", "3.7 bud 84~81~77 0.4", "3.7 you 81~77~72 0.4", "5.0 you 77 65", "5.05 bud 77"],
    found: ["0 pad 46 58 65", "0 bass 34", "0 cello 58", WAVE(0.5, "bud"), WAVE(0.74, "you", 81), "2.2 pad 48 60 67", "2.2 bass 36", "2.2 cello 60", "4.0 pad 53 60 69", "4.0 bass 41", "4.0 cello 57", "4.1 you 77 65", "4.15 bud 81"],
  },
};
export interface Note3 { t: number; voice: string; m: number; vol: number }
export function notesFor(film: string, shot: string): Note3[] {
  return (SCORE[film]?.[shot] ?? []).flatMap(l => {
    const [t, voice, ...r] = l.split(" "), vol = voice === "pad" ? 1.1 : voice === "cello" ? 0.85 : 0.95;
    if (r[0].includes("~")) return r[0].split("~").map((m, i) => ({ t: +t + i * +r[1], voice, m: +m, vol }));
    return r.map(m => ({ t: +t, voice, m: +m, vol }));
  });
}
