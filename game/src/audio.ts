// All sound is made here, from arithmetic: no files. Instruments are rendered once into buffers.
//
// The music is a call and an answer: his instrument plays a short phrase, and a bar later Buddy's
// instrument plays it back. While Buddy performs, his part comes forward.
const SR = 44100;
type Wave = (t: number, f: number) => number;
const sine = (p: number) => Math.sin(p * 6.28318530718), tri = (p: number) => 1 - 4 * Math.abs(((p + 0.25) % 1) - 0.5);

export function render(sec: number, f: Wave, freq = 261.63): Float32Array {
  const n = Math.floor(sec * SR), o = new Float32Array(n);
  for (let i = 0; i < n; i++) o[i] = f(i / SR, freq) * Math.min(1, i / 60, (n - i) / 400);
  return o;
}
const noise = () => Math.random() * 2 - 1;
export const VOICES: Record<string, () => Float32Array> = {
  you: () => render(1.6, (t, f) => (tri(t * f) * 0.6 + sine(t * f * 2) * 0.25 * Math.exp(-t * 6) + sine(t * f * 4) * 0.12 * Math.exp(-t * 14)) * Math.exp(-t * 3.2)),
  bud: () => render(1.8, (t, f) => (sine(t * f + 0.35 * sine(t * f * 3) * Math.exp(-t * 7)) * 0.7) * Math.exp(-t * 2.6)),
  pad: () => render(4.6, (t, f) => (sine(t * f) + 0.5 * sine(t * f * 1.004) + 0.3 * sine(t * f * 2.002) + 0.12 * sine(t * f * 3)) * 0.35 * Math.min(1, t / 0.9) * Math.min(1, (4.6 - t) / 1.4)),
  bass: () => render(1.4, (t, f) => (sine(t * f / 2) + 0.25 * tri(t * f / 2)) * 0.7 * Math.exp(-t * 2.4)),
  tick: () => { let l = 0; return render(0.05, t => (l = l * 0.4 + noise() * 0.6) * Math.exp(-t * 110)); },
};
const sweep = (sec: number, a: number, b: number, shape: (p: number) => number, decay: number) => { let p = 0; return render(sec, t => { p += (a + (b - a) * (t / sec)) / SR; return shape(p) * Math.exp(-t * decay); }); };
const notes = (list: [number, number][], shape: (p: number) => number, decay: number, len: number) => render(len, t => list.reduce((s, [at, f]) => s + (t >= at ? shape((t - at) * f) * Math.exp(-(t - at) * decay) * Math.min(1, (t - at) * 200) : 0), 0));
export const SFX: Record<string, () => Float32Array> = {
  jump: () => sweep(0.16, 230, 520, tri, 12),
  jump1: () => sweep(0.16, 340, 700, sine, 12),
  land: () => { let l = 0; return render(0.09, t => { l += (noise() - l) * 0.12; return l * 2.2 * Math.exp(-t * 45); }); },
  step: () => { let l = 0; return render(0.04, t => { l += (noise() - l) * 0.25; return l * Math.exp(-t * 90); }); },
  // feet: what each floor says when stepped on. Landing plays the same, louder, so wood is always wood
  wood: () => { let l = 0; return render(0.07, t => { l += (noise() - l) * 0.3; return l * 0.9 * Math.exp(-t * 110) + (sine(t * 190) * 0.55 + sine(t * 310) * 0.2) * Math.exp(-t * 75); }); },
  iron: () => { let l = 0; return render(0.13, t => { l += (noise() - l) * 0.5; return l * 0.6 * Math.exp(-t * 160) + (sine(t * 620) * 0.22 + sine(t * 1010) * 0.14 + sine(t * 170) * 0.3) * Math.exp(-t * 38); }); },
  grass: () => { let l = 0, h = 0; return render(0.09, t => { l += (noise() - l) * 0.45; h += (l - h) * 0.12; return (l - h) * 1.1 * Math.min(1, t * 90) * Math.exp(-t * 48) + sine(t * 120) * 0.25 * Math.exp(-t * 80); }); },
  glass: () => render(0.14, t => (sine(t * 1250) * 0.2 + sine(t * 1870) * 0.09) * Math.exp(-t * 42) + sine(t * 210) * 0.35 * Math.exp(-t * 90) + noise() * 0.12 * Math.exp(-t * 260)),
  head: () => { let l = 0; return render(0.14, t => { l += (noise() - l) * 0.1; return l * 1.8 * Math.exp(-t * 40) + sine(t * (260 - t * 700)) * 0.45 * Math.exp(-t * 26); }); },   // onto the hood of the other: soft
  thud: () => { let l = 0; return render(0.28, t => { l += (noise() - l) * 0.05; return l * 3 * Math.exp(-t * 20) + sine(t * (78 - t * 90)) * 0.8 * Math.exp(-t * 15); }); },
  bump: () => { let l = 0; return render(0.08, t => { l += (noise() - l) * 0.12; return l * 1.4 * Math.exp(-t * 60) + sine(t * 130) * 0.6 * Math.exp(-t * 48); }); },
  skid: () => { let l = 0, h = 0; return render(0.13, t => { l += (noise() - l) * 0.5; h += (l - h) * 0.2; return (l - h) * Math.sin(Math.min(1, t / 0.13) * 3.14) * (0.7 + 0.3 * Math.sin(t * 420)); }); },
  poof: () => { let l = 0, h = 0; return render(0.24, t => { l += (noise() - l) * (0.06 + t * 1.1); h += (l - h) * 0.03; return (l - h) * 1.2 * Math.sin(Math.min(1, t / 0.24) * 3.14) ** 2; }); },   // called from afar: they rush over
  shut: () => { let l = 0; return render(0.3, t => { l += (noise() - l) * 0.09; return l * 2.2 * Math.exp(-t * 26) + (sine(t * 92) * 0.6 + sine(t * 231) * 0.2) * Math.exp(-t * 18); }); },
  spring: () => sweep(0.32, 180, 900, p => sine(p + 0.2 * sine(p * 0.5)), 7),
  watch: () => notes([[0, 523], [0.09, 659]], sine, 10, 0.4),
  learned: () => notes([[0, 523], [0.08, 659], [0.16, 784]], sine, 9, 0.5),
  here: () => notes([[0, 587], [0.07, 880]], sine, 12, 0.3),
  go: () => notes([[0, 784], [0.07, 1047]], sine, 11, 0.35),
  stop: () => notes([[0, 659], [0.08, 440]], sine, 12, 0.3),
  shrug: () => notes([[0, 330], [0.12, 294]], tri, 10, 0.35),
  finish: () => notes([[0, 1047]], sine, 14, 0.25),
  mirror: () => notes([[0, 1319], [0.06, 988], [0.12, 784], [0.18, 659]], sine, 8, 0.6),
  die: () => { let l = 0, p = 0; return render(0.4, t => { p += (420 - 800 * t) / SR; l += (noise() - l) * 0.3; return (tri(p) * 0.5 + l) * Math.exp(-t * 9); }); },
  caught: () => sweep(0.45, 260, 520, sine, 5),
  back: () => sweep(0.22, 300, 660, sine, 9),
  press: () => { let l = 0; return render(0.22, t => { l += (noise() - l) * 0.08; return (l * 2.5 + sine(t * 110) * 0.6) * Math.exp(-t * 18); }); },
  release: () => { let l = 0; return render(0.2, t => { l += (noise() - l) * 0.08; return (l * 2 + sine(t * 80) * 0.5) * Math.exp(-t * 20); }); },
  wind: () => { let l = 0; return render(0.7, t => { l += (noise() - l) * (0.04 + t * 0.12); return l * Math.min(1, t * 12) * Math.exp(-t * 4) * (1 - t / 0.7); }); },
  crack: () => { let l = 0; return render(0.12, t => { l += (noise() - l) * 0.5; return l * (Math.random() < 0.3 ? 1 : 0.1) * Math.exp(-t * 20); }); },
  crumble: () => { let l = 0; return render(0.35, t => { l += (noise() - l) * 0.2; return l * 1.5 * Math.exp(-t * 11); }); },
  memory: () => notes([[0, 523], [0.1, 784], [0.2, 988], [0.3, 1319], [0.45, 1568]], sine, 4, 1.6),
  exit: () => notes([[0, 392], [0.1, 523], [0.2, 659], [0.3, 784]], tri, 5, 1),
  pat: () => notes([[0, 784], [0.06, 988], [0.14, 1175]], sine, 9, 0.5),
  rewind: () => { let l = 0; return render(0.07, t => { l += (noise() - l) * 0.3; return (l * 0.6 + sine(t * (900 - t * 6000)) * 0.4) * Math.exp(-t * 40); }); },
  star: () => notes([[0, 1047], [0.07, 1319], [0.14, 1568]], tri, 8, 0.7),
  wave: () => notes([[0, 1047], [0.12, 880], [0.24, 1047], [0.36, 880]], sine, 13, 0.7),   // the family's four notes (see cine/score.ts)
  paper: () => { let l = 0; return render(0.4, t => { l += (noise() - l) * 0.55; return l * 0.8 * Math.sin(Math.min(1, t / 0.4) * 3.14) * (0.6 + 0.4 * Math.sin(t * 90)); }); },
  door: () => { let l = 0, p = 0; return render(0.8, t => { p += (130 + 60 * Math.sin(t * 9) + 40 * t) / SR; l += (noise() - l) * 0.06; return (tri(p) * 0.16 * Math.min(1, t * 6) * Math.exp(-t * 3)) + l * 1.6 * Math.exp(-t * 14); }); },
  flap: () => { let l = 0; return render(0.35, t => { l += (noise() - l) * 0.22; return l * 1.4 * Math.exp(-((t * 9) % 1) * 5) * Math.exp(-t * 4); }); },
  pencil: () => { let l = 0; return render(0.2, t => { const n = noise(); l += (n - l) * 0.7; return (n - l) * 0.9 * Math.min(1, t * 40) * Math.exp(-t * 12) * (0.6 + 0.4 * Math.sin(t * 160)); }); },
  laugh: () => { let p = 0; return render(0.75, t => { const k = (t * 6.5) % 1; p += (620 - 170 * k - 90 * t) / SR; return (sine(p) + 0.35 * sine(p * 2)) * Math.exp(-k * 4) * Math.min(1, k * 14) * Math.exp(-t * 2.2) * 0.8; }); },
  laugh2: () => { let p = 0; return render(0.75, t => { const k = (t * 6) % 1; p += (500 - 140 * k - 70 * t) / SR; return (tri(p) * 0.8 + 0.25 * sine(p * 2)) * Math.exp(-k * 4) * Math.min(1, k * 14) * Math.exp(-t * 2.2) * 0.8; }); },
  rain: () => { let l = 0, h = 0; return render(5, () => { const n = noise(); l += (n - l) * 0.35; h += (l - h) * 0.03; return (l - h) * 0.55 + (Math.random() < 0.0012 ? noise() * 0.5 : 0); }); },
  gust: () => { let l = 0, m = 0; return render(6, t => { const c = 0.02 + 0.025 * (1 + Math.sin(t * 6.2832 / 3)) + 0.012 * Math.sin(t * 6.2832 / 1.2); l += (noise() - l) * c; m += (l - m) * 0.5; return m * 3.2 * (0.55 + 0.45 * Math.sin(t * 6.2832 / 3)); }); },
  breeze: () => { let l = 0; return render(6, t => { l += (noise() - l) * 0.02; return l * 2.6 * (0.6 + 0.4 * Math.sin(t * 6.2832 / 6)); }); },
  low: () => notes([[0, 196], [0.14, 175]], sine, 9, 0.5),   // the lamp is nearly out
  match: () => { let l = 0; return render(0.5, t => { l += (noise() - l) * 0.45; return l * Math.min(1, t * 30) * Math.exp(-t * 8) + sine(t * 660) * 0.2 * Math.exp(-t * 6); }); },
  lampout: () => notes([[0, 523], [0.28, 392], [0.56, 330], [0.9, 262]], sine, 3, 2),   // quiet, not a punishment
  menu: () => notes([[0, 660]], tri, 30, 0.1), pick: () => notes([[0, 660], [0.06, 990]], tri, 18, 0.2),
  reveal: () => notes([[0, 1175]], sine, 16, 0.2), no: () => notes([[0, 247]], tri, 14, 0.2),
};
const GAIN: Record<string, number> = { step: 0.12, wood: 0.17, iron: 0.17, grass: 0.24, glass: 0.17, head: 0.34, thud: 0.4, bump: 0.26, skid: 0.13, shut: 0.36, poof: 0.3, land: 0.3, jump: 0.2, jump1: 0.16, wind: 0.9, press: 0.42, release: 0.45, die: 0.4, memory: 0.24, menu: 0.2, rewind: 0.16, star: 0.22, paper: 0.35, door: 0.5, flap: 0.4, pencil: 0.35, laugh: 0.2, laugh2: 0.2, low: 0.3, match: 0.3, lampout: 0.26 };
const VARY = new Set(["jump", "jump1", "land", "step", "wood", "iron", "grass", "glass", "head", "thud", "bump", "skid", "shut", "crack", "crumble", "spring"]);   // what happens often never sounds quite the same twice
const AIR: Record<string, number> = { rain: 0.16, gust: 0.3, breeze: 0.22 };   // these go on until the next one

// per zone: beat length, key, chords (scale steps from the key) and the phrase he plays: [beat, step]
interface Song { bpm: number; key: number; scale: number[]; chords: number[]; phrases: [number, number][][]; tick: number }
const MAJ = [0, 2, 4, 5, 7, 9, 11], DOR = [0, 2, 3, 5, 7, 9, 10], LYD = [0, 2, 4, 6, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10];
export const SONGS: Song[] = [
  { bpm: 76, key: 53, scale: MAJ, chords: [0, 5, 3, 4], tick: 0, phrases: [[[0, 4], [1, 2], [1.5, 3], [2, 4], [3, 7]], [[0, 5], [1, 4], [2, 2]], [[0, 5], [0.5, 7], [1, 8], [2, 7], [3, 5]], [[0, 4], [1.5, 3], [2, 1]]] },
  { bpm: 84, key: 50, scale: DOR, chords: [0, 3, 6, 4], tick: 0.5, phrases: [[[0, 0], [0.5, 2], [1, 4], [2, 6], [2.5, 4]], [[0, 5], [1, 3], [2.5, 2]], [[0, 6], [0.5, 8], [1.5, 7], [2, 6]], [[0, 4], [1, 5], [2, 4], [3, 1]]] },
  { bpm: 108, key: 57, scale: DOR, chords: [0, 0, 3, 4], tick: 1, phrases: [[[0, 0], [0.5, 4], [1, 2], [1.5, 4], [2, 0], [2.5, 4]], [[0, 7], [1, 6], [2, 4]], [[0, 3], [0.5, 5], [1, 7], [1.5, 5], [2, 3]], [[0, 4], [1, 6], [2, 8], [3, 7]]] },
  { bpm: 92, key: 55, scale: LYD, chords: [0, 1, 5, 4], tick: 0.4, phrases: [[[0, 4], [0.5, 7], [1.5, 6], [2, 4]], [[0, 8], [1, 7], [2, 5], [3, 4]], [[0, 7], [1, 9], [2, 8]], [[0, 6], [0.5, 4], [1, 2], [2.5, 4]]] },
  { bpm: 70, key: 49, scale: MIN, chords: [0, 5, 2, 6], tick: 0.3, phrases: [[[0, 7], [1, 4], [2, 2], [3, 4]], [[0, 7], [1, 9], [2, 7]], [[0, 4], [1, 6], [2, 9], [3, 6]], [[0, 8], [1.5, 6], [2.5, 3]]] },
  { bpm: 66, key: 53, scale: MAJ, chords: [3, 4, 5, 0], tick: 0, phrases: [[[0, 7], [1, 9], [2, 11]], [[0, 8], [1, 11], [2, 10], [3, 8]], [[0, 9], [1, 7], [2, 4]], [[0, 7], [1, 4], [1.5, 3], [2, 4], [3, 7]]] },
];

export class Sound {
  ctx: AudioContext | null = null; master!: GainNode; mus!: GainNode; fx!: GainNode; budBus!: GainNode; echo!: GainNode;
  buf = new Map<string, AudioBuffer>();
  music = 0.6; effects = 0.8; zone = -1; next = 0; bar = 0; busy = false; duck = 1;

  /** Browsers only allow sound after a key press. */
  start() {
    if (this.ctx) { if (this.ctx.state === "suspended") void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx, lim = c.createDynamicsCompressor(); lim.connect(c.destination);
    const g = (to: AudioNode, v: number) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; };
    this.master = g(lim, 0.9); this.mus = g(this.master, this.music); this.fx = g(this.master, this.effects);
    const d = c.createDelay(1), fb = g(d, 0.32), lp = c.createBiquadFilter(); d.delayTime.value = 0.33; lp.frequency.value = 1800; d.connect(lp); lp.connect(fb); lp.connect(this.mus);
    this.echo = g(d, 0.35); this.budBus = g(this.mus, 0.4); this.budBus.connect(this.echo);
    for (const set of [VOICES, SFX]) for (const [k, f] of Object.entries(set)) { const s = f(), b = c.createBuffer(1, s.length, SR); b.getChannelData(0).set(s); this.buf.set(k, b); }
    this.next = c.currentTime + 0.1;
  }
  setVolumes(music: number, effects: number) { this.music = music; this.effects = effects; if (this.ctx) { this.mus.gain.value = music; this.fx.gain.value = effects; } }
  private play(k: string, at: number, rate: number, vol: number, to: AudioNode, pan = 0) {
    const c = this.ctx!, s = c.createBufferSource(), g = c.createGain(); s.buffer = this.buf.get(k)!; s.playbackRate.value = rate; g.gain.value = vol;
    s.connect(g); if (pan) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(to); } else g.connect(to); s.start(at);
  }
  private heard = new Map<string, number>();
  sfx(k: string, who = 0, pan = 0, vol = 1, rate = 1) {
    if (!this.ctx || !this.buf.has(k)) return;
    if (who === 1 && k === "jump") k = "jump1";
    const now = this.ctx.currentTime, before = this.heard.get(k) ?? -1; if (now - before < 0.03) return; this.heard.set(k, now);   // both at once is one sound, not twice as loud
    this.play(k, now, rate * (VARY.has(k) ? 0.94 + Math.random() * 0.12 : 1), (GAIN[k] ?? 0.32) * vol * (who === 1 ? 0.75 : 1), this.fx, pan);
  }
  private airs = new Map<string, GainNode>();
  /** One sound, note or weather of a film. "" ends them all. */
  film(k: string, vol: number) {
    const c = this.ctx; if (!c) return;
    const hush = (but: string) => { for (const [n, g] of this.airs) if (n !== but) g.gain.setTargetAtTime(0, c.currentTime, 0.25); };
    if (k === "") { hush(""); return; }
    if (k[0] === "@") { const [voice, m] = k.slice(1).split(" "); this.play(voice, c.currentTime, 2 ** ((+m - 60) / 12), vol, voice === "bud" ? this.mus : this.mus, voice === "bud" ? 0.3 : voice === "you" ? -0.3 : 0); if (voice !== "bass") this.play(voice, c.currentTime, 2 ** ((+m - 60) / 12), vol * 0.35, this.echo, 0); return; }
    if (AIR[k] === undefined) { this.play(k, c.currentTime, k === "step" ? 0.9 + Math.random() * 0.2 : 1, (GAIN[k] ?? 0.32) * vol, this.fx); return; }
    hush(k); let g = this.airs.get(k);
    if (!g) { g = c.createGain(); g.gain.value = 0; g.connect(this.fx); const s = c.createBufferSource(); s.buffer = this.buf.get(k)!; s.loop = true; s.loopStart = 0.01; s.loopEnd = s.buffer.duration - 0.012; s.connect(g); s.start(); this.airs.set(k, g); }
    g.gain.setTargetAtTime(AIR[k] * vol, c.currentTime, 0.2);
  }
  /** Keep the music a little ahead. Call every frame. */
  tick(zone: number, performing: boolean) {
    const c = this.ctx; if (!c || c.state !== "running") return;
    if (zone !== this.zone) { this.zone = zone; this.bar = 0; this.next = Math.max(this.next, c.currentTime + 0.15); }
    this.budBus.gain.setTargetAtTime(performing ? 1 : 0.42, c.currentTime, 0.15);
    if (zone < 0) return;
    if (this.next < c.currentTime - 0.5) this.next = c.currentTime + 0.1;   // the tab was asleep
    while (this.next < c.currentTime + 0.35) { this.playBar(SONGS[zone], this.bar++, this.next); this.next += (60 / SONGS[zone].bpm) * 4; }
  }
  private playBar(s: Song, bar: number, at: number) {
    const beat = 60 / s.bpm, hz = (step: number, oct = 0) => 2 ** ((s.key + s.scale[((step % 7) + 7) % 7] + 12 * (Math.floor(step / 7) + oct) - 60) / 12);
    const ch = s.chords[Math.floor(bar / 2) % s.chords.length], half = bar % 2, sect = Math.floor(bar / 16) % 3;
    if (!half) for (const [i, n] of [0, 2, 4].entries()) this.play("pad", at, hz(ch + n), 0.13, this.mus, (i - 1) * 0.4);
    this.play("bass", at, hz(ch, -1), 0.34, this.mus); this.play("bass", at + beat * 2.5, hz(ch + (half ? 4 : 0), -1), 0.2, this.mus);
    for (let i = 0; i < 8; i++) if (s.tick && (i % 2 || s.tick > 0.8)) this.play("tick", at + i * beat / 2, i % 4 === 2 ? 0.8 : 1.2, 0.1 * s.tick, this.mus, i % 2 ? 0.3 : -0.3);
    if (sect === 2 && bar % 4 < 2) return;     // let it breathe
    const ph = s.phrases[Math.floor(bar / 2) % s.phrases.length];
    for (const [b, n] of ph) this.play(half ? "bud" : "you", at + b * beat, hz(n, half ? 1 : 0), half ? 0.3 : 0.24, half ? this.budBus : this.mus, half ? 0.25 : -0.25);
  }
}
