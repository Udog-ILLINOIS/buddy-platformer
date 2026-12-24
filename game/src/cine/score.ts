// The music of the films, tied to what is on screen. Blue is the plucked voice ("you"), orange the round one ("bud").
// The wave has four notes, C A C A. In the photograph both play it together. In the opening blue plays it and
// nobody answers. In the ending orange plays it first, blue copies, and then the parents answer an octave lower.
// Written as: seconds voice notes... ; several notes = a chord, "~" between notes = one after another.
const WAVE = (t: number, voice: string, m = 84, beat = 0.24) => `${t} ${voice} ${m}~${m - 3}~${m}~${m - 3} ${beat}`;
export const SCORE: Record<string, Record<string, string[]>> = {
  intro: {
    road: ["0 pad 50 57 65", "0.9 you 69~72~74 0.62", "3.0 pad 46 53 62", "3.3 you 72~69 0.62"],
    photo: ["0 pad 53 60 69", "0 bass 53", WAVE(0.6, "you"), WAVE(0.6, "bud", 81), "2.7 pad 46 58 65", "3.2 you 72~74~77 0.55", "3.2 bass 46"],
    door: ["0.4 pad 50 57 62", "2.4 bud 69"], found: ["0 pad 48 60 67", "0.9 you 72~76~79 0.3"],
    wave: ["0 pad 53 60 65", WAVE(1.45, "you")], show: ["0 pad 46 53 62", "1.0 you 69~72~74 0.3", "2.4 pad 53 60 65"], self: ["0 pad 53 60 69", "0.9 bud 84", "1.5 bud 81"], blank: ["0 pad 50 57 65", "1.5 bud 65", "2.2 bud 62"], sinks: ["0 pad 46 53 62", "0.6 you 74~72~69 0.5"],
    copy: ["0 pad 50 57 62", "1.15 bud 69", "2.45 you 69~72 0.16", "3.3 bud 69~72 0.16", "3.8 pad 46 58 65", "4.0 you 70~74~77 0.12", "4.65 bud 70~74~77 0.12", "6.2 pad 48 60 67", "6.35 you 72~76~79~84 0.09", "6.75 bud 72~76~79~84 0.09", "8.0 pad 53 60 69", "8.0 bass 53", "8.0 bud 81"],
    tower: ["0 bass 46", "0 pad 46 58 65", "1.2 you 77", "1.45 bud 77", "2.6 pad 48 60 67"],
    away: ["0 pad 53 60 69", "0 bass 53", "0.4 you 72~74~77~81 0.5", "0.65 bud 72~74~77~81 0.5", "2.6 pad 48 60 64", "2.6 bass 48", "3.0 you 79~77~72 0.5", "3.25 bud 79~77~72 0.5"],
  },
  halfway: {
    out: ["0 pad 55 62 71", "0.8 bud 74~79~78 0.4", "2.4 pad 57 64 73", "2.6 bud 76~81 0.4"], unhook: ["0 pad 55 62 69", "0.4 bud 74~76~79 0.25", "1.35 bud 83"], kite: ["0 pad 52 59 67", "0.5 bud 83~81~79 0.3"], sees: ["0 pad 54 61 69", "1.0 bud 78~81 0.25"],
    then: ["0 pad 55 62 71", "0 bass 55", WAVE(1.4, "bud", 86), "1.9 pad 57 64 73"],
    "lets go": ["0 pad 52 59 67", "2.5 bud 74", WAVE(3.3, "bud", 86), "3.4 pad 55 62 71", "3.4 bass 55", "4.8 bud 79~83~86~91 0.1", "5.2 pad 57 64 73", "6.5 you 79~83~86~91 0.1", "6.6 pad 55 62 71", "6.6 bass 55"],
    gone: ["0 pad 54 62 69", "0.6 bud 81~83~86 0.4", "0.9 you 81~83~86 0.4", "2.2 pad 55 62 74", "2.2 bass 55"],
  },
  ending: {
    under: ["0 pad 46 53 62", "0.8 you 74~72~69 0.7", "2.8 pad 48 55 64"], promise: ["0 pad 53 60 69", WAVE(0.3, "you"), "1.9 pad 50 57 65", "3.9 bud 69~72~74~77~79 0.3", "5.7 bud 77~81~84 0.3", "3.9 pad 46 58 65", "6.9 pad 53 60 69", "6.9 bass 53"],
    reads: ["0 pad 50 57 65", "0.95 you 77", "1.9 you 76~77~81 0.28", "1.9 pad 48 60 67"], home: ["0 pad 46 53 62", "1.2 bud 77", "2.4 bass 46", "2.45 pad 48 60 64"],
    first: ["0 pad 50 57 65", WAVE(1.65, "bud"), WAVE(2.61, "bud"), WAVE(2.75, "you", 81), WAVE(3.71, "you", 81), "1.6 pad 46 58 65", "3.7 pad 48 60 67"],
    answer: ["0 pad 53 60 69", "0 bass 53", WAVE(0.75, "you", 72), WAVE(1.35, "bud", 69), WAVE(1.71, "you", 72), "2.5 pad 57 64 72"],
    morning: ["0 pad 46 58 65", "0 bass 46", WAVE(0.1, "you"), WAVE(0.1, "bud", 81), "1.8 pad 48 60 67", "1.8 bass 48", "2.2 you 79~81~84 0.35", "3.6 pad 53 60 69", "3.6 bass 41", "3.7 bud 84~81~77 0.4", "5.0 you 77"],
  },
};
export interface Note3 { t: number; voice: string; m: number; vol: number }
export function notesFor(film: string, shot: string): Note3[] {
  return (SCORE[film]?.[shot] ?? []).flatMap(l => {
    const [t, voice, ...r] = l.split(" "), vol = voice === "pad" ? 0.13 : voice === "bass" ? 0.3 : 0.26;
    if (r[0].includes("~")) return r[0].split("~").map((m, i) => ({ t: +t + i * +r[1], voice, m: +m, vol }));
    return r.map(m => ({ t: +t, voice, m: +m, vol }));
  });
}
