// Everything between the browser and the world: screens, menus, moving between rooms, saving.
// It draws into a pixel buffer and takes plain key bits, so it also runs without a browser.
import { Fb, mix, bayer, hash, text, textC, textW } from "./gfx.ts";
import { hero, HX, HY, type Pose } from "./hero.ts";
import { ROOMS, ZONES, type Room } from "./levels.ts";
import { floor, zoneAt, MEMORY, STRETCH, type Floor } from "./endless.ts";
import { NIGHT, LANDING, TALES, MORNING, newNight, burn, firefly, glow, up as climb, choose, speed, starts, today, seedOf, type Night } from "./night.ts";
import { amberEdges, moonlight, drawFirefly, drawHud, drawLanding, drawOver, stripWord, glassRims, upSigns } from "./night-look.ts";
import { Climb } from "./climb.ts";
import { ClimbLook } from "./climb-look.ts";
import { TALK, ROOF, type Line } from "./story.ts";
import { CALLS, HINTS, HOW, COACH, STAY, cue, keyed } from "./hints.ts";
import { Scene, VW, VH, LOOKS, paintBack, rich, richW, wrap } from "./scene.ts";
import { GO, WATCH, World, LEFT, RIGHT, JUMP, DOWN, USE } from "./sim.ts";
import { blank, fresh, type Save, type Note } from "./save.ts";
import { Film } from "./cine/film.ts";
import { FILMS } from "./cine/films.ts";
import { Watcher, report } from "./notes.ts";
import { PHOTOS, photo, print, thumb, PW, PH } from "./photos.ts";

export interface Host {
  save(s: Save): void; sfx(k: string, who?: number, pan?: number): void; volumes(m: number, e: number): void;
  keyName(action: string): string; rebind(action: string, done: () => void): void; fullscreen(): void; copy(s: string): Promise<boolean>;
  film?(k: string, vol: number): void;   // a sound or note of a film; "" = the film is over
}
interface Item { label: string; value?: () => string; act?: () => void; side?: (d: number) => void; off?: boolean }
export const UP = 1 << 10, OK = 1 << 11, BACK = 1 << 12, RESTART = 1 << 13, PAUSE = 1 << 14, HINT = 1 << 15, UNDO = 1 << 16;   // menu keys, beside the world's own
const S1 = 60, INK = 0x1a1220, PAPER = 0xfff0d8, DIM = 0x9a8898;
type Screen = "title" | "play" | "pause" | "rooms" | "settings" | "controls" | "how" | "photos" | "end" | "cut" | "night" | "nightover" | "climb" | "climbover";
const CARD = 520;   // a new floor and what it was to them

/** A small five-pointed star, 7 x 7. */
function star(fb: Fb, x: number, y: number, c: number) { ["...#...", "..###..", "#######", ".#####.", "..###..", ".##.##.", ".#...#."].forEach((r, j) => [...r].forEach((v, i) => { if (v === "#") fb.set(x + i, y + j, c); })); }

export class Game {
  fb = new Fb(VW, VH, 0); scene = new Scene(); save: Save; host: Host;
  screen: Screen = "title"; from: Screen = "title"; t = 0; sel = 0; prev = 0;
  room: Room = ROOMS[0]; w: World; card = 0; zoneCard = 0;
  slide: { old: Fb; t: number } | null = null;
  roomTime = 0; waved = 0; endT = 0; ask = 0; stuck = 0; hint = 0;   // how many hints of this room are open
  night: Night | null = null; best = 0; overT = 0;   // best: your highest before this climb
  past: { w: World; lessons: number }[] = []; rewinding = 0;   // half a minute to go back through
  lessons = 0; out = 0; outLen = 1; toast = { t: 0, s: "", star: false }; shot = { t: 0, room: "" }; copied = 0;
  zone = 5;    // which music
  private titleBg = new Fb(VW, VH, 0);

  constructor(save: Save, host: Host) {
    this.save = save; this.host = host; this.w = new World(ROOMS[0]); this.scene.enter(this.w);
    for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) {
      const bands = [0x12132c, 0x3d275c, 0xa9608a, 0xfaa998, 0xfde0bc], v = (y / 168) * 5 + (bayer(x, y) - 0.5) * 0.5;
      this.titleBg.p[y * VW + x] = bands[Math.max(0, Math.min(4, Math.floor(v)))];
    }
    this.titleBg.disc(292, 150, 26, 0xfff2d4);
    for (let i = 0; i < 60; i++) this.titleBg.blend(Math.floor(hash(i, 1) * VW), Math.floor(hash(i, 2) * 70), 0xffffff, 0.4 + hash(i, 3) * 0.6);
    for (let y = 22; y < 180; y++) { const k = y < 44 ? (y - 22) * 0.42 : 9 + (y > 48 && y < 54 ? 2 : 0) + (y - 44) * 0.035; for (let x = Math.round(292 - k); x <= 292 + k; x++) this.titleBg.set(x, y, 0x271a33); }
    for (let i = 0; i < 6; i++) this.titleBg.rect(290 + (i % 2) * 5 - 3, 54 + i * 19, 3, 5, i ? 0x5a3a48 : 0xffd27a);
    for (let x = 0; x < VW; x++) { const h = 178 - Math.floor(hash(x, 4) * 5); this.titleBg.rect(x, h, 1, VH - h, 0x191022); }
    this.syncKeys();
  }
  syncKeys() { const k = (a: string) => this.host.keyName(a); this.scene.keys = { move: `${k("left")} ${k("right")}`, jump: k("jump"), watch: k("watch"), go: k("go"), use: k("use"), hint: k("hint"), undo: k("undo"), restart: k("restart"), down: k("down") }; }

  // ---------------------------------------------------------------- going places
  enter(room: Room, slide = false) {
    const old = slide ? this.snapshot() : null;
    this.room = room; this.w = new World(room); this.scene.enter(this.w);
    this.slide = old ? { old, t: 0 } : null;
    this.screen = "play"; this.roomTime = 0; this.waved = 0; this.stuck = 0; this.hint = 0; this.past = []; this.rewinding = 0; this.lessons = 0; this.out = 0; this.slip = 0; this.lost = 0; this.fell = 0; this.scrap = 0; this.halt = 0; this.here = 0; this.read = this.acted = 0; this.lines = this.night ? [] : TALK[room.name] ?? this.rest; this.rest = []; this.talk = this.lines.length && this.save.cleared[room.id] === undefined ? { n: 0, t: -40 } : null; this.shot = { t: 0, room: "" }; this.zone = room.zone; this.card = 150;
    this.zoneCard = !this.night && room.id.endsWith("-1") && room.zone >= 0 ? CARD : 0;
    if (!this.night) { this.said = null; this.watcher.enter(this.note(), !!this.save.cleared[room.id]); this.save.at = room.id; this.host.save(this.save); }
    this.syncKeys();
  }
  /** Is the camera still on its way to the next room? */
  get moving() { return !!this.slide; }
  private snapshot() { const f = new Fb(VW, VH, 0); f.copy(this.night ? this.nightly() : this.fb); return f; }   // at night the lamp stays put while the rooms slide by
  /** This room's line in the play notes. */
  private note(): Note { return this.save.notes[this.night ? "night" : this.room.id] ??= blank(); }
  private watcher = new Watcher();
  notes(): string { return report(this.save); }
  restart() { if (this.past.length) this.note().resets++; const tape = this.w.level.lead ? [] : this.w.tape, before = this.w.before + this.w.frame + 240, slow = this.w.slow; this.w = new World(this.room, tape); this.w.before = before; this.w.slow = slow; const t = this.scene; t.enter(this.w); this.host.sfx("back"); }   // the past stays: a reset can be rewound too
  private leave() {
    if (this.night) {
      const n = this.night, s = this.save;
      if (n.offer) { choose(n, this.w.man.x > VW / 2 ? 1 : 0); this.host.sfx("star"); this.climbTo(n, true); return; }
      const landing = climb(n, this.room as Floor, this.roomTime);
      if (n.n === s.best + 1 && s.best === this.best && this.best) this.toast = { t: 170, s: "higher than ever before", star: true };
      s.best = Math.max(s.best, n.n); if (n.date) s.tonight = { date: n.date, best: s.tonight.date === n.date ? Math.max(s.tonight.best, n.n) : n.n };
      if (landing) this.landing(n, true); else this.climbTo(n, true);
      this.host.save(s); return;
    }
    const s = this.save, id = this.room.id; if (!s.cleared[id]) this.note().won = this.note().t;
    s.cleared[id] = Math.min(s.cleared[id] ?? Infinity, this.roomTime);
    if (this.room.needsBuddy !== false) {
      const star = this.lessons <= 1; s.few[id] = Math.min(s.few[id] ?? Infinity, this.lessons);
      const stars = Object.values(s.few).filter(n => n <= 1).length;   // the words three times, then just the star; more than one lesson: say nothing, players read it as telling off
      if (star) this.toast = { t: stars > 3 ? 90 : 170, star, s: stars > 3 ? "" : this.room.name.toLowerCase() + ": one lesson" };
      if (star) this.host.sfx("star");
    }
    if (this.w.got && !s.memories.includes(id)) s.memories.push(id); else if (this.pic && !s.memories.includes(id)) this.toast = { t: 260, star: false, s: `a photo is still in ${id}. you can go back: rooms` };
    this.advance();
  }
  private advance() {
    const next = ROOMS[ROOMS.indexOf(this.room) + 1];
    if (!next) return this.finish();
    if (next.zone === 3 && this.room.zone === 2) { this.play("halfway", () => this.enter(next)); return; }
    this.enter(next, true);
  }
  film: Film | null = null; private then: () => void = () => {}; skip = 0;
  /** Show a film, then go on. Holding any key for most of a second skips it; a tap never does. */
  play(name: keyof typeof FILMS, then: () => void) { this.screen = "cut"; this.zone = -1; this.skip = 0; this.then = then; this.film = new Film(FILMS[name], name); this.film.onSound = (k, vol = 1) => this.host.film?.(k, vol); }
  private filmTick(keys: number) {
    const f = this.film!; f.tick(); this.skip = keys ? this.skip + 1 : Math.max(0, this.skip - 3);
    if (f.done || this.skip > 50) { this.film = null; this.host.film?.("", 0); this.then(); }
  }
  private finish() {
    this.save.finished = true; this.save.at = "1-1"; this.host.save(this.save);
    this.play("ending", () => { this.screen = "end"; this.endT = 0; this.zone = 5; });
  }
  flare = 0;   // a match is struck
  /** The next floor of this tower. Once seen, the next tower keeps away from its kind. */
  private climbTo(n: Night, slide = false) { const f = floor(n.seed, n.n, n.known); this.save.solved = [...this.save.solved.filter(k => k !== f.kind), f.kind].slice(-MEMORY); this.enter(f, slide); }
  /** A tower nobody has seen, that begins in another part of the building than the last one began or ended in. */
  private elsewhere() { const n = this.night, been = n ? [zoneAt(n.seed, n.from), zoneAt(n.seed, n.n)] : []; let s = 0; do s = Math.floor(Math.random() * 1e9); while (been.includes(zoneAt(s, this.begin))); return s; }
  /** With a date: the same tower for everybody. With a seed: that tower. With neither: one nobody has seen. */
  startNight(date = "", seed = date ? seedOf(date) : this.elsewhere(), from = this.begin, known = date ? [] : [...this.save.solved]) {
    this.best = this.save.best; this.toast.t = 0; const n = this.night = newNight(seed, date, from, known); if (from) this.landing(n); else this.climbTo(n);
  }
  private landing(n: Night, slide = false) { this.enter(LANDING(n.n, n.seed), slide); this.lines = n.n % NIGHT.morning ? TALES[this.save.tales++ % TALES.length] : MORNING; this.talk = { n: 0, t: -50 }; }
  begin = 0;
  // ---------------------------------------------------------------- the endless climb
  climb: Climb | null = null; private look = new ClimbLook(); private high = 0;   // high: your best before this climb
startClimb(seed = Math.floor(Math.random() * 1e9)) { this.night = null; this.climb = new Climb(seed); this.climb.press = this.climb.man.prev = 127; this.look = new ClimbLook(); this.high = this.save.high; this.screen = "climb"; this.zone = 0; this.syncKeys(); }
  private climbTick(keys: number, press: number) {
    const c = this.climb!; if (press & PAUSE) { this.screen = "pause"; this.sel = 0; this.host.sfx("menu"); return; }
    if (press & RESTART) { this.save.high = Math.max(this.save.high, c.steps); this.startClimb(); return; }
    c.step(keys & 127); this.look.tick(c, this.high, this.save.told); this.zone = c.zone; this.save.time++;
    const SOUND: Record<string, string> = { fly: "reveal", ready: "star", over: "lampout" };
    for (const e of c.ev) this.host.sfx(SOUND[e.t] ?? e.t, e.who, (e.x / VW) * 1.2 - 0.6);
    if (c.man.ground && Math.abs(c.man.vx) > 1 && c.frame % 14 === 0) this.host.sfx("step");
    if (this.high && c.steps > this.high && this.save.high === this.high) this.host.sfx("memory");
    this.save.high = Math.max(this.save.high, c.steps);
    if (c.over) { this.screen = "climbover"; this.sel = 0; this.overT = 0; this.host.save(this.save); }
  }
  toTitle() { this.night = this.climb = null; this.screen = "title"; this.sel = 0; this.zone = 5; this.host.save(this.save); }

  // ---------------------------------------------------------------- menus
  items(): Item[] {
    const s = this.save, set = s.settings, go = (x: Screen) => () => { this.from = this.screen === "settings" || this.screen === "controls" ? this.from : this.screen; this.screen = x; this.sel = 0; };
    const pct = (v: number) => `< ${Math.round(v * 10)} >`, vol = (k: "music" | "effects") => (d: number) => { set[k] = Math.max(0, Math.min(1, Math.round(set[k] * 10 + d) / 10)); this.host.volumes(set.music, set.effects); };
    const started = Object.keys(s.cleared).length > 0;
    switch (this.screen) {
      case "title": return [
        { label: started ? (s.finished && s.at === "1-1" ? "climb again" : "continue") : "start", act: () => { this.night = null; const r = ROOMS.find(r => r.id === s.at) ?? ROOMS[0]; if (!started) this.play("intro", () => this.enter(r)); else this.enter(r); } },
        ...(started ? [{ label: "rooms", act: () => { go("rooms")(); this.sel = Math.max(0, ROOMS.findIndex(r => r.id === s.at)); } }] : []),
        ...(started ? [{ label: "photos", act: go("photos"), value: () => `${s.memories.length} of ${PHOTOS.length}` }] : []),
        { label: "endless climb", act: () => this.startClimb(), off: s.cleared["2-1"] === undefined, value: () => s.cleared["2-1"] !== undefined ? (s.high ? `best ${s.high}` : "") : "after room 2-1" },
        { label: "how to play", act: go("how") }, { label: "settings", act: go("settings") },
      ];
      case "pause": return [
        { label: "resume", act: () => { this.screen = this.climb ? "climb" : "play"; } }, ...(this.climb ? [{ label: "start over", act: () => this.startClimb() }] : []),
        ...(this.night || this.climb ? [] : [{ label: "restart room", act: () => { this.restart(); this.screen = "play"; } }, { label: "skip this room", act: () => { this.host.sfx("exit"); this.note().skips++; this.advance(); }, off: this.room.roof }]),
        { label: "settings", act: go("settings") }, { label: "how to play", act: go("how") }, { label: "leave", act: () => this.toTitle() },
      ];
      case "settings": return [
        { label: "music", value: () => pct(set.music), side: vol("music") }, { label: "sounds", value: () => pct(set.effects), side: vol("effects") },
        { label: "screen shake", value: () => set.shake ? "< on >" : "< off >", side: () => { set.shake = !set.shake; }, act: () => { set.shake = !set.shake; } },
        { label: "button help", value: () => set.prompts ? "< on >" : "< off >", side: () => { set.prompts = !set.prompts; }, act: () => { set.prompts = !set.prompts; } },
        { label: "game speed", value: () => `< ${Math.round(set.speed * 100)}% >`, side: d => { set.speed = Math.max(0.5, Math.min(1, Math.round(set.speed * 10 + d) / 10)); } },
        { label: "clock", value: () => set.timer ? "< on >" : "< off >", side: () => { set.timer = !set.timer; }, act: () => { set.timer = !set.timer; } },
        { label: "controls", act: go("controls") }, { label: "full screen", act: () => this.host.fullscreen() },
        { label: "copy play notes", value: () => this.copied > 0 ? "copied" : this.copied < 0 ? "not allowed" : "", act: () => { void this.host.copy(this.notes()).then(ok => { this.copied = ok ? 150 : -150; }); } },
        { label: this.ask ? "really? press again" : "erase progress", act: () => { if (!this.ask) this.ask = 180; else { const keep = s.settings; Object.assign(s, fresh(), { settings: keep }); this.ask = this.begin = 0; this.toTitle(); } } },
        { label: "back", act: () => this.back() },
      ];
      case "controls": return [...["left", "right", "down", "jump", "watch", "go", "use", "restart", "hint", "undo"].map(a => ({ label: ({ use: "wave", go: "your twin copies you", watch: "show your twin", undo: "rewind" } as Record<string, string>)[a] ?? a, value: () => this.host.keyName(a), act: () => this.host.rebind(a, () => this.syncKeys()) })), { label: "back", act: () => { this.screen = "settings"; this.sel = 6; } }];
      case "photos": case "how": return [{ label: "back", act: () => this.back() }];
      case "night": { const d = today(), b = s.tonight.date === d ? s.tonight.best : 0; return [
        { label: "tonight", value: () => b ? `best ${b}` : "", act: () => this.startNight(d) }, { label: "any night", value: () => s.best ? `best ${s.best}` : "", act: () => this.startNight() },
        ...(starts(s.best).length > 1 ? [{ label: "begin on floor", value: () => `< ${this.begin + 1} >`, side: (q: number) => { const l = starts(s.best); this.begin = l[Math.max(0, Math.min(l.length - 1, l.indexOf(this.begin) + q))] ?? 0; } }] : []), { label: "back", act: () => this.back() }]; }
      case "climbover": return [{ label: "again", act: () => this.startClimb() }, { label: "leave", act: () => this.toTitle() }];
      case "nightover": { const n = this.night!; return [
        { label: "the same tower again", act: () => this.startNight(n.date, n.seed, n.from, n.known) }, { label: "another tower", act: () => this.startNight() },
        { label: "copy the result", value: () => this.copied > 0 ? "copied" : this.copied < 0 ? "not allowed" : "", act: () => { void this.host.copy(`twins, ${n.date ? `the night of ${n.date}` : "a night climb"}: ${n.n} ${n.n === 1 ? "floor" : "floors"}${n.from ? ` from floor ${n.from + 1}` : ""}, ${n.flies} ${n.flies === 1 ? "firefly" : "fireflies"}`).then(ok => { this.copied = ok ? 150 : -150; }); } },
        { label: "leave", act: () => this.toTitle() }]; }
      default: return [];
    }
  }
  private back() {
    this.host.save(this.save);
    if (this.screen === "controls") { this.screen = "settings"; this.sel = 6; }
    else if (this.screen === "settings" || this.screen === "how" || this.screen === "photos" || this.screen === "rooms" || this.screen === "night") { this.screen = this.from === "pause" ? "pause" : "title"; this.sel = 0; }
    else if (this.screen === "pause") this.screen = this.climb ? "climb" : "play";
    else if (this.screen === "nightover" || this.screen === "climbover") this.toTitle();
  }
  /** Everything up to the room after the highest one you have been through: a room added in between is never locked. */
  unlocked(i: number) { return i === 0 || ROOMS[i].id === this.save.at || this.save.finished || ROOMS.some((r, n) => n >= i - 1 && this.save.cleared[r.id] !== undefined); }

  private menu(press: number) {
    if (press & BACK) { this.host.sfx("menu"); this.back(); return; }
    if (this.screen === "rooms") {
      const move = (d: number) => { let n = this.sel; do n += d; while (ROOMS[n] && !this.unlocked(n)); if (ROOMS[n]) { this.sel = n; this.host.sfx("menu"); } };
      if (press & LEFT) move(-1); if (press & RIGHT) move(1);
      const z = ROOMS[this.sel].zone, col = this.sel - ROOMS.findIndex(r => r.zone === z);
      for (const [bit, d] of [[UP, -1], [DOWN, 1]] as const) if (press & bit) { const row = ROOMS.filter(r => r.zone === z + d); const n = ROOMS.indexOf(row[Math.min(col, row.length - 1)]); if (n >= 0 && this.unlocked(n)) { this.sel = n; this.host.sfx("menu"); } }
      if (press & OK) { this.host.sfx("pick"); this.night = null; this.enter(ROOMS[this.sel]); }
      return;
    }
    if (this.screen === "photos" && press & (LEFT | RIGHT)) { this.sel = (this.sel + (press & RIGHT ? 1 : PHOTOS.length - 1)) % PHOTOS.length; this.host.sfx("menu"); return; }
    const it = this.items(); if (!it.length) return;
    const step = (d: number) => { do this.sel = (this.sel + d + it.length) % it.length; while (it[this.sel].off); this.host.sfx("menu"); };
    if (press & UP) step(-1); if (press & DOWN) step(1);
    const cur = it[Math.min(this.sel, it.length - 1)];
    if ((press & (LEFT | RIGHT)) && cur.side) { cur.side(press & RIGHT ? 1 : -1); this.host.sfx("menu"); }
    if ((press & OK) && !cur.off && cur.act) { this.host.sfx("pick"); cur.act(); }
  }

  // ---------------------------------------------------------------- one frame
  /** `keys`: the world's bits plus the menu bits above, as held right now. */
  tick(keys: number) {
    this.t++; if (this.ask) this.ask--; this.copied -= Math.sign(this.copied);
    const press = keys & ~this.prev, was = this.screen; this.prev = keys;
    if (this.screen === "play") this.playTick(keys, press); else if (this.screen === "climb") this.climbTick(keys, press);
    else if (this.screen === "climbover" && this.overT < 24) { /* the last key of the climb must not start the next */ }
    else if (this.screen === "end") { this.endT++; if (this.endT > 200 && press & (OK | BACK | JUMP)) this.toTitle(); }
    else if (this.screen === "cut") { if (this.film) this.filmTick(this.filmFresh ? keys : 0); if (!keys) this.filmFresh = true; }
    else this.menu(press);
    if (this.screen !== was) { this.filmFresh = !keys; }
    if (this.screen !== was) this.prev = ~0;   // a key still held from the last screen means nothing on this one
  }
  private playTick(keys: number, press: number) {
    // a key tapped while the next room slides in, or in the last moment at the door, counts as soon as you are there
    if (this.slide && this.slide.t < 25 || this.out && this.out <= 20) this.early |= press & (WATCH | GO | HINT); else if (this.early && !this.out) { keys |= this.early; press |= this.early; this.early = 0; }
    if (this.slide) { if (++this.slide.t >= 34) this.slide = null; else if (this.slide.t < 26) { this.scene.tick(); return; } }
    if (this.out) {   // through the door: he hops, you go in
      this.w.ev = []; this.scene.out = 1 - --this.out / this.outLen; this.scene.tick(); if (!this.out) this.leave(); return;
    }
    if (this.shot.t) { this.shot.t--; this.scene.tick(); if (this.shot.t < 360 && press & (JUMP | OK) && this.shot.t > 24) this.shot.t = 24; if (!this.shot.t) { this.shot.room = ""; this.depart(); } return; }
    if (press & PAUSE) { this.screen = "pause"; this.sel = 0; this.host.sfx("menu"); return; }
    if ((press & RESTART) && !this.night) { this.restart(); return; }
    if ((press & RESTART) && this.night) { this.restart(); }
    if (press & HINT && this.night) { const n = this.night; if (!n.offer) { if (!n.hinted) { n.hinted = true; n.light = Math.max(S1, n.light - NIGHT.hint); this.note().hints++; } this.hint = this.hint ? 0 : 120 + 5 * (this.room as Floor).hint.length; this.host.sfx("menu"); } }   // it closes by itself once read: it lay over the room. opening it again is free
    if (press & HINT && !this.night && this.hint && this.live()) { this.read = Math.min(this.hint + 1, HINTS[this.room.name]!.length); this.hint = this.acted = 0; this.note().hints++; this.host.sfx("menu"); }   // first the idea, then help for the very spot you are in; after that the general ones, and back to it every time
    else if (press & HINT && !this.night) { this.hint = !this.hint && this.read ? this.read : (this.hint + 1) % ((HINTS[this.room.name]?.length ?? 0) + 1); this.read = this.acted = 0; if (this.hint) this.note().hints++; this.host.sfx("menu"); }
    // an open hint hides the help that knows where you are, so it makes room once you have been at it for a while; the hint key brings the same one back
    if (this.hint && !this.night && (keys & (LEFT | RIGHT | JUMP | DOWN) || this.w.mode === "go") && ++this.acted > (COACH[this.room.name]?.(this.w) ? 300 : 900)) { this.read = this.hint; this.hint = 0; }
    if (this.talk && !this.zoneCard && !(keys & UNDO)) { const l = this.lines; if (++this.talk.t > 60 + l[this.talk.n][1].length * 4) { this.talk.t = -14; if (++this.talk.n >= l.length) this.talk = null; } }
    if (this.toast.t) this.toast.t--; if (!this.w.got) this.shot.room = "";
    if (keys & UNDO && !this.room.roof && (!this.waved)) { this.rewind(keys, press); return; }
    if (this.rewinding) { this.rewinding = 0; this.w.man.prev = keys & 127; }
    if (this.roomTime % 2 === 0) { this.past.push({ w: this.w.clone(), lessons: this.lessons }); if (this.past.length > 900) this.past.shift(); }
    const w = this.w, s = this.scene;
    if (this.card) this.card--; if (this.zoneCard) this.zoneCard = keys && this.zoneCard < CARD - 130 && this.zoneCard > 30 ? 30 : this.zoneCard - 1;   // it makes way as soon as you play
    this.roomTime++; this.save.time++; this.stuck++;
    const deaths = w.deaths, showing = w.mode === "watch", held = w.budDead, going = w.mode === "go", knew = w.tape.length;
    w.step(keys & (this.room.roof ? 127 & ~(WATCH | GO) : 127));   // on the roof there is nothing left to show
    const note = this.note(); this.watcher.step(note, w, keys, this.hint || this.zoneCard ? null : this.said); if (note.t % 900 === 0) this.host.save(this.save);   // who closes the window in the middle of a room still leaves notes
    this.save.deaths += w.deaths - deaths; note.falls += w.deaths - deaths;
    if (w.deaths > deaths && !this.save.settings.knowsUndo) this.slip = 300;
    if (w.deaths > deaths && showing && w.ev.some(e => e.t === "learned")) this.lost = 330;
    if (w.mode !== "wait") this.halt = 0; else if (going && keys & GO && this.ran < w.tape.length - 6) this.halt = 300; else if (this.halt) this.halt--;
    this.ran = w.mode === "go" ? this.ran + 1 : 0;
    if (w.mode === "watch") this.scrap = 0; else if (showing && knew >= 50 && w.tape.length <= 45 && w.tape.length * 2 <= knew && w.ev.some(e => e.t === "learned")) this.scrap = 300; else if (this.scrap) this.scrap--;
    if (w.budDead && !held && this.room.lead) this.fell = 240;
    if (this.fell) this.fell--;
    if (this.slip) this.slip--; if (this.lost) this.lost = w.mode === "watch" ? 0 : this.lost - 1;
    if (press & USE && !this.room.roof && w.mode !== "watch" && w.mode !== "go" && !w.dead && !w.budDead && w.man.ground && Math.abs(w.man.x - w.bud.x) < 18 && Math.abs(w.man.y - w.bud.y) < 6) {   // a pat on the hood
      w.man.wave = 0; if (Math.abs(w.man.x - w.bud.x) > 1) w.man.face = w.bud.x < w.man.x ? -1 : 1; w.ev = w.ev.filter(e => e.t !== "wave"); w.ev.push({ t: "pat", x: w.bud.x + 5, y: w.bud.y, who: 1 }); this.save.pats++;
    }
    for (const e of w.ev) { if (e.t === "here") this.here++; if (e.t === "learned") { this.lessons++; note.lessons++; } if (e.t === "memory" && !this.night) this.shot.room = this.room.name; }
    if (this.room.roof) this.roof(press);
    s.tick(); if (!this.save.settings.shake) s.shake = 0;
    for (const e of w.ev) if (e.t !== "press" && e.t !== "release" || this.roomTime > 2) this.host.sfx(e.t, e.who, (e.x / VW) * 1.2 - 0.6);
    if (w.man.ground && Math.abs(w.man.vx) > 1 && this.roomTime % 14 === 0) this.host.sfx("step");
    if (this.night && !this.night.offer) {
      const n = this.night, was = n.kept.length; if (this.hint) this.hint--; if (this.flare) this.flare--; if (w.ev.some(e => e.t === "shrug")) this.toast = { t: 150, s: "you have not shown them anything on this floor yet", star: false };
      const at = (b: { x: number; y: number }) => w.level.map[(b.y + 7) >> 4]?.[(b.x + 5) >> 4];
      if (w.mode === "wait" && !this.toast.t && w.bud.ground && at(w.bud) === "E" && at(w.man) !== "E") this.toast = { t: 150, s: "they wait at the door. it opens when you get there", star: false };
      for (const e of w.ev) if (e.t === "light" && !n.lit) { n.lit = true; firefly(n, (this.room as Floor).swarm); const more = NIGHT.three - n.caught; if (n.caught - ((this.room as Floor).swarm ? 3 : 1) < NIGHT.three) this.toast = { t: 150, s: more <= 0 ? "three fireflies: more gifts at the next landing" : `a firefly. ${more === 1 ? "one" : "two"} more, and there are more gifts at the next landing`, star: true }; this.host.sfx("star"); s.burst(e.x, e.y, 14, 0xffe08a, 1.4, -0.01, 34); }
      if (!w.done && !this.slide) {
        if (!burn(n, w, keys & 127)) { this.screen = "nightover"; this.sel = 0; this.overT = 0; this.host.sfx("lampout"); this.host.save(this.save); return; }
        if (n.kept.length < was) { this.host.sfx("match"); this.toast = { t: 300, s: "the lamp went out. you light it with the last match", star: false }; this.flare = 40; } else if (n.light < NIGHT.full / 4 && n.time % (n.light < NIGHT.full / 8 ? 40 : 60) === 0) this.host.sfx("low");
      }
    }
    if (w.done && this.shot.room && !this.night) { this.shot.t = 420; return; }   // at the door you look at the photo together, out of the way of the climbing
    if (w.done) { if (this.night) { this.outLen = this.out = Math.hypot(w.man.x - w.bud.x, w.man.y - w.bud.y) < 28 ? 30 : 40; if (this.out > 30) this.host.sfx("here"); this.talk = null; } else this.depart(); }
  }
  /** Nobody goes through alone: your twin comes to you first, from wherever they are. */
  private depart() {
    const w = this.w; this.outLen = this.out = this.room.follow || Math.hypot(w.man.x - w.bud.x, w.man.y - w.bud.y) < 28 ? 44 : 72; this.toast.t = 0; this.rest = this.talk && !this.night ? this.lines.slice(this.talk.n + (this.talk.t > 60 ? 1 : 0)) : []; this.talk = null; if (this.out > 44) this.host.sfx("here");
  }
  private rest: Line[] = [];   // what they had not said yet at the door: they go on in the next room, unless that has words of its own
  fell = 0;   // on the last floor they walk on their own: say so when they fell, it looks like a restart
  here = 0;   // how often they were called over without being shown anything
  halt = 0; ran = 0;   // a second [go] stopped them halfway: often meant as a push
  scrap = 0;   // a long lesson was just replaced by a few steps: nearly always by mistake
  lost = 0;   // you fell while showing: that lesson is gone, and it should say so
  /** Asked twice: from now on the help that knows where you are speaks up. False when it has nothing to say. */
  private live() { const w = this.w, was = w.slow; w.slow = true; if ((w.mode === "wait" || w.mode === "follow") && COACH[this.room.name]?.(w)) return true; w.slow = was; return false; }
  private early = 0;
  /** The words in the box, as last drawn. */
  said: string | null | undefined = null;
  read = 0; acted = 0;   // the hint that closed by itself, and for how long you have been doing something since it opened
  private filmFresh = false;   // the key that started the film must be let go before it can skip it
  lines: Line[] = []; slip = 0; talk: { n: number; t: number } | null = null;
  /** Held: time runs backwards at double speed, for both of you, lesson and all. */
  private rewind(keys: number, press: number) {
    if (press & UNDO) { this.note().undos++; this.save.settings.knowsUndo = true; this.slip = 0; }
    this.rewinding++; this.scene.t++; this.slip = 0; this.scrap = 0; this.halt = 0;
    if (this.night && !this.night.offer) this.night.light = Math.max(1, this.night.light - 1);   // the lamp doesn't come back
    const p = this.past.pop(); if (!p) return;
    this.w = p.w; this.w.man.prev = keys & 127; this.lessons = p.lessons; this.scene.rewound(this.w);
    if (this.rewinding % 6 === 1) this.host.sfx("rewind");
  }
  /** The roof. Nobody showed him this: he waves first. Wave back. */
  private roof(press: number) {
    const w = this.w;
    if (this.waved === 0 && this.roomTime > 150 && this.roomTime % 130 === 0 && w.mode === "wait") { w.bud.wave = 60; w.bud.face = w.man.x < w.bud.x ? -1 : 1; w.ev.push({ t: "wave", x: w.bud.x, y: w.bud.y, who: 1 }); this.scene.glad = 50; }
    if (this.waved === 0 && press & USE && this.roomTime > 280) { this.waved = 1; w.man.face = w.bud.x < w.man.x ? -1 : 1; this.scene.glad = 200; this.host.sfx("memory"); }
    if (this.waved && ++this.waved > 380) { this.save.cleared[this.room.id] = this.roomTime; this.finish(); }
    if (this.waved > 20 && this.waved < 90) { w.bud.wave = 20; this.scene.glad = 40; }
  }

  // ---------------------------------------------------------------- drawing
  draw(): Fb {
    const fb = this.fb;
    switch (this.screen) {
      case "play": this.drawPlay(); break;
      case "climb": this.drawClimb(); break;
      case "pause": if (this.climb) this.drawClimb(); else this.drawPlay(); break;
      case "climbover": this.overT++; fb.copy(this.look.drawOver(this.climb!, this.high, this.overT, this.items(), this.sel, this.scene.keys)); break;
      case "nightover": this.overT++; this.sel = Math.min(this.sel, 3); drawOver(fb, this.night!, this.room as Floor, this.save.best, this.best, this.overT, this.scene.keys, this.items().map(i => ({ label: i.label, value: i.value?.() ?? "" })), this.sel); break;
      case "cut": if (this.film) { fb.copy(this.film.draw()); if (this.skip > 6) { const s = "hold to skip", x = VW - 14 - textW(s); text(fb, s, x, VH - 12, PAPER); fb.rect(x, VH - 5, Math.round(textW(s) * Math.min(1, this.skip / 50)), 1, 0xffc070); } } else fb.rect(0, 0, VW, VH, 0x0a0810); break;
      case "end": this.drawEnd(); break;
      case "rooms": this.drawRooms(); break;
      case "photos": this.drawPhotos(); break;
      default: if (this.from === "pause" && this.screen !== "title") { if (this.climb) this.drawClimb(); else this.drawPlay(); } else this.drawTitle();
    }
    if (this.screen === "pause") this.panel("paused");
    if (this.screen === "settings") this.panel("settings");
    if (this.screen === "controls") this.panel("controls");
    if (this.screen === "how") this.drawHow();
    if (this.screen === "night") { this.panel("night climb"); const l = ["the tower is different every night, and a lamp only burns so long.", "tonight's tower is the same for everyone."]; l.forEach((q, i) => textC(fb, q, VW / 2, 190 + i * 11, PAPER, 1, INK)); }
    return fb;
  }
  /** The room at night, without the lamp and the words. */
  private nightly() { const f = this.beside(); amberEdges(f, this.w, this.t); moonlight(f, this.w); glassRims(f, this.w); upSigns(f, this.w, this.t); return f; }
  private peek = 0; private peekAt = 0;
  /** Called over, your twin stands exactly where you stand. While you both rest, draw them half a step aside, so nobody seems lost. */
  private beside(): Fb {
    const w = this.w, m = w.man, b = w.bud, open = (d: number) => ".PE-".includes(w.level.map[Math.floor((b.y + 7) / 16)]?.[Math.floor((b.x + 5 + d * 13) / 16)] ?? "#");
    const same = m.ground && b.ground && w.mode !== "go" && !w.budDead && !w.dead && Math.abs(m.y - b.y) < 3 && Math.abs(m.x - b.x) < 6 && Math.abs(m.vx) < 0.4, side = open(-m.face) ? -m.face : open(m.face) ? m.face : 0;
    const want = same ? side * 8 - (b.x - m.x) : 0; this.peek += Math.sign(want - this.peek) * Math.min(Math.max(0, this.t - this.peekAt), Math.abs(want - this.peek)); this.peekAt = this.t;   // by time, not by pictures drawn
    const x = b.x; b.x += Math.round(this.peek); try { return this.scene.draw(); } finally { b.x = x; }
  }
  private drawClimb() { this.fb.copy(this.look.draw(this.climb!, this.high, this.scene.keys)); }
  private drawPlay() {
    const f = this.night ? this.nightly() : this.beside(), fb = this.fb, sl = this.slide;
    if (sl) {   // the camera climbs to the next room
      const k = sl.t / 34, e = k * k * (3 - 2 * k), d = Math.round(e * VH);
      for (let y = 0; y < VH; y++) { const src = y < d ? f.p.subarray((VH - d + y) * VW, (VH - d + y + 1) * VW) : sl.old.p.subarray((y - d) * VW, (y - d + 1) * VW); fb.p.set(src, y * VW); }
      if (this.night) drawHud(fb, this.night, this.w, this.t, !!this.night.offer, 0);
      return;
    }
    if (this.rewinding && this.screen === "play") {   // an old film, run backwards
      fb.copy(f); for (let y = 0; y < VH; y++) { const tear = (y + this.t * 5) % 72 < 5 ? 3 : 0, line = y % 3 === 0; for (let x = 0; x < VW; x++) { const c = f.p[y * VW + Math.min(VW - 1, x + tear)], g = ((c >> 16) * 0.35 + ((c >> 8) & 255) * 0.5 + (c & 255) * 0.15) | 0; fb.p[y * VW + x] = mix(c, (Math.min(255, g * 1.08 + 12) << 16) | (g << 8) | Math.floor(g * 0.8), line ? 0.8 : 0.62); } }
      textC(fb, this.past.length ? "< < rewind" : "the start", VW / 2, 20, PAPER, 1, INK); fb.rect(VW / 2 - 45, 30, 90, 3, INK); fb.rect(VW / 2 - 44, 31, Math.round(88 * this.past.length / 900), 1, 0xffc070); return;
    }
    const sh = this.scene.shake, ox = sh ? Math.round(Math.sin(this.t * 2.1) * sh / 4) : 0, oy = sh ? Math.round(Math.cos(this.t * 2.7) * sh / 4) : 0;
    if (!ox && !oy) fb.copy(f); else for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) fb.p[y * VW + x] = f.p[Math.max(0, Math.min(VH - 1, y + oy)) * VW + Math.max(0, Math.min(VW - 1, x + ox))];
    if (this.night) {
      const n = this.night, landing = !!n.offer; if (!landing && !n.lit) drawFirefly(fb, this.w, this.t, (this.room as Floor).swarm);
      drawHud(fb, n, this.w, this.t, landing, landing || this.out > 0 ? 0 : speed(n, this.w.mode), !landing && !n.lit && (this.room as Floor).bright ? glow(n, (this.room as Floor).swarm) : 0);
      if (!landing && !this.out) stripWord(fb, this.w); if (this.flare) fb.rect(0, 0, VW, VH, 0xffd890, this.flare / 120);
      if (landing) drawLanding(fb, n, this.w, this.t, this.scene.keys);
      else if (this.hint) { const k = this.scene.keys, ls = wrap(keyed((this.room as Floor).hint), 270, k), h = ls.length * 13 + 6, y = this.w.man.y < 96 ? VH - 14 - h : 30, wd = Math.max(...ls.map(l => richW(l, k))) + 16, x = Math.round((VW - wd) / 2); fb.rect(x, y, wd, h, INK, 0.88); ls.forEach((l, i) => rich(fb, l, x + 8, y + 5 + i * 13, k)); }
      else if (n.n === 0 && this.roomTime < 900 && this.best < STRETCH && !this.toast.t) { const l = "three fireflies bring gifts, every fifth floor. [hint] helps, for a little light."; const wd = richW(l, this.scene.keys) + 12, x = Math.round((VW - wd) / 2); fb.rect(x, 26, wd, 15, INK, 0.85); rich(fb, l, x + 6, 30, this.scene.keys); }
    } else if (this.zoneCard) {
      const a = Math.min(1, this.zoneCard / 30, (CARD - this.zoneCard) / 20), z = ZONES[this.room.zone], ls = z.tell.map(s => wrap(s, 300, this.scene.keys)), h = 56 + ls.flat().length * 11 + 6, y0 = Math.round((VH - h) / 2);
      fb.rect(0, y0, VW, h, INK, a * 0.95); textC(fb, z.name, VW / 2, y0 + 9, mix(INK, PAPER, a), 3); textC(fb, z.sub, VW / 2, y0 + 31, mix(INK, 0xffb060, a));
      let y = y0 + 48; ls.forEach((l, i) => { const k = Math.max(0, Math.min(a, (CARD - this.zoneCard - 30 - i * 70) / 30)); for (const s of l) { textC(fb, s, VW / 2, y, mix(INK, 0xd8ecff, k)); y += 11; } y += 4; });
    } else if (this.card > 20) { const a = Math.min(1, (this.card - 20) / 25); text(fb, `${this.room.id}  ${this.room.name}`, 6, 2 + (this.save.settings.prompts ? 13 : 0), mix(LOOKS[this.room.zone].wall, PAPER, a), 1, INK); }
    if (this.screen === "play") this.drawHelp();
    if (this.toast.t && !this.zoneCard) { const s = this.toast.s, a = Math.min(1, this.toast.t / 20), ww = textW(s) + (this.toast.star ? 22 : 12), x = this.night ? Math.round((VW - ww) / 2) : VW - ww - (this.pic ? 31 : 4), y = this.night ? 26 : 14; fb.rect(x, y, ww, 13, INK, 0.85 * a); if (this.toast.star) star(fb, x + 5, y + 3, 0xffd860); text(fb, s, x + (this.toast.star ? 16 : 6), y + 4, mix(INK, this.toast.star ? 0xffe8a0 : PAPER, a)); }
    if (this.screen === "play" && !this.zoneCard && !this.out) {
      const line = this.talk && this.talk.t >= 0 ? this.lines[this.talk.n] : this.waved ? [...ROOF].reverse().find(([at]) => this.waved > at && this.waved < at + 120)?.[1] : undefined;
      if (line) this.speech(line);
    }
    if (this.shot.t) this.drawShot();
    if (!this.night && !this.zoneCard && !this.shot.t && this.pic) {   // is there a photo in this room, and do you have it?
      const has = this.w.got || this.save.memories.includes(this.room.id); thumb(fb, has ? this.room.name : "", VW - 27, 15);
      if (!has && this.roomTime < 60 * 8) { const at = this.pic, s = "a photo", x = Math.max(4, Math.min(VW - 4 - textW(s), at.x * 16 + 8 - (textW(s) >> 1))), y = at.y * 16 + 18; fb.rect(x - 3, y - 3, textW(s) + 6, 11, INK, 0.75); text(fb, s, x, y, 0xfff0a0); }
    }
    if (this.save.settings.timer) { const f = (n: number) => `${Math.floor(n / 3600)}:${((n % 3600) / 60).toFixed(1).padStart(4, "0")}`; const s = `${f(this.roomTime)}   ${f(this.save.time)}`; text(fb, s, VW - 6 - textW(s), VH - 9, PAPER, 1, INK); }
  }
  /** The words over the room: what the keys do now, what to do next, and any hint asked for. */
  /** Where this room's photo hangs. */
  private get pic() { const y = this.room.map.findIndex(r => r.includes("*")); return y < 0 ? null : { x: this.room.map[y].indexOf("*"), y }; }
  private drawHelp() {
    const fb = this.fb, keys = this.scene.keys, w = this.w, hints = HINTS[this.room.name] ?? [];
    if (this.save.settings.prompts && !this.night && !this.shot.t) {
      const c = cue(w, !!this.room.roof);
      if (!this.room.roof) { fb.rect(0, 0, VW, 12, INK, 0.8); rich(fb, c, 5, 3, keys); if (hints.length) { const h = "[undo] rewind [hint] hint"; rich(fb, h, VW - 5 - richW(h, keys), 3, keys, DIM); } }
    }
    if (this.night || this.zoneCard || this.out || (this.shot.t && !this.hint)) return;
    this.said = null;
    const coach = this.roomTime < 60 * 9 || w.slow || STAY.has(this.room.name) ? COACH[this.room.name]?.(w) : null, late = w.mode !== "go" && (this.stuck > 60 * 60 && this.stuck < 60 * 66 || w.loops > 5 && !this.note().hints && this.stuck % 1200 < 420);
    if (this.room.roof) { if (!this.waved && this.roomTime > 60 * 5) { const s = "[use] wave back", x = Math.round(w.man.x) + 5 - Math.round(richW(s, keys) / 2); rich(fb, s, x, Math.round(w.man.y) - 30 + Math.round(Math.sin(this.t / 20)), keys); } return; }   // they have waved a few times: here is your hand
    const body = this.said = this.hint ? hints[this.hint - 1] : this.fell && this.save.settings.prompts ? this.room.lead ? "they fell, and you carried them back. press [go] and try again." : "the boards broke under them. they are rotten: they hold a walk, not a stop." : this.lost && this.save.settings.prompts ? "you fell. they learned it up to the edge." : this.halt && this.save.settings.prompts ? "you stopped them halfway. press [go] once more, and they start again from the first step." : this.scrap && this.save.settings.prompts ? "now they know only those few steps. to get the old moves back, hold [undo] until before you showed them." : this.slip && !coach && this.save.settings.prompts ? "slipped? hold [undo] to rewind." : coach ?? ((w.frame > 60 * 20 || this.here > 1 && w.frame > 600 || w.deaths > 2) && !w.tape.length && w.mode === "wait" && !CALLS.has(this.room.name) && this.room.needsBuddy !== false ? "your twin only does what you show them. press [watch], do the moves, press [watch]." : late && hints.length ? "stuck? press [hint] for a hint." : null);
    if (this.room.name === "Watch me" && !w.on("a") && w.mode !== "go") { const b = w.buttons[0], x = b.x * 16 + 8, y = b.y * 16 - 14 + Math.round(Math.sin(this.t / 9) * 2); for (let i = 0; i < 6; i++) { fb.rect(x - 7 + i, y + i, 14 - i * 2, 2, INK); } for (let i = 0; i < 5; i++) fb.rect(x - 5 + i, y + i, 10 - i * 2, 1, 0xff7080); }   // the first button of all: this is it
    if (!body) return;
    const head = this.hint ? `hint ${this.hint} of ${hints.length}` : "", foot = this.hint < hints.length ? "[hint] go on" : "[hint] close";
    const lines = wrap(body, 270, keys), wd = Math.max(...lines.map(l => richW(l, keys)), head ? 150 : 0) + 16, h = lines.length * 13 + 5 + (head ? 13 : 0);
    const [x, y] = this.spot(body, wd, h);
    const under = [w.man, w.bud].some(b => b.x + 14 > x && b.x < x + wd && b.y + 18 > y && b.y - 8 < y + h);   // it never jumps about: you show through it
    fb.rect(x, y, wd, h, INK, under ? 0.45 : 0.88); fb.frame(x + 1, y + 1, wd - 2, h - 2, head ? 0xffc070 : 0x6f4a46);
    if (head) { text(fb, head, x + 8, y + 6, 0xffc070); rich(fb, foot, x + wd - 8 - richW(foot, keys), y + 6, keys, DIM); }
    lines.forEach((l, i) => rich(fb, l, x + 8, y + 6 + (head ? 13 : 0) + i * 13, keys));
  }
  private box = { s: "", x: 0, y: 0 };
  /** Where a box of words hides the least: not the door, the buttons or either twin. It stays there while the words stay. */
  private spot(s: string, wd: number, h: number): [number, number] {
    const w = this.w, m = 10, key = this.room.id + s;
    const cost = (x: number, y: number) => {
      const on = (cx: number, cy: number) => cx > x - m && cx < x + wd + m && cy > y - m && cy < y + h + m; let c = 0;
      w.grid.forEach((row, j) => row.forEach((ch, i) => { if (on(i * 16 + 8, j * 16 + 4)) c += ch === "E" ? 9 : "abd*mS".includes(ch) ? 5 : "ABD".includes(ch) ? 5 : "=-ouic".includes(ch) ? 1 : ch === "#" ? 0.2 : 0; }));
      for (const b of [w.man, w.bud]) if (on(b.x + 5, b.y + 3)) c += 12; return c;
    };
    if (this.box.s === key) return [this.box.x, this.box.y];
    let best = Infinity; for (const y of [28, 64, VH - 20 - h]) for (const x of [Math.round((VW - wd) / 2), 18, VW - 18 - wd]) { const c = cost(x, y) + (y > 28 ? 1.5 : 0); if (c < best - 0.01) { best = c; this.box = { s: key, x, y }; } }
    return [this.box.x, this.box.y];
  }
  private drawHow() {
    const fb = this.fb, keys = this.scene.keys, x = 34, w = VW - 68;
    fb.rect(0, 0, VW, VH, INK, 0.55); fb.rect(x, 8, w, 200, INK); fb.rect(x + 1, 9, w - 2, 198, 0x33222f); fb.frame(x + 3, 11, w - 6, 194, 0x6f4a46);
    textC(fb, "how to play", VW / 2, 18, 0xffc070, 2);
    let y = 38; HOW.forEach((s, i) => { for (const l of wrap(s, w - 32, keys)) { rich(fb, l, x + 16, y, keys, i === 0 ? 0xffc070 : PAPER); y += 13; } y += i === 0 || i === 4 ? 6 : 2; });
    textC(fb, "> back", VW / 2, 194, 0xffffff);
  }
  private side = { s: "", f: 0.5, up: 0 };
  private speech([id, s]: Line) {
    const fb = this.fb, w = this.w, b = id ? w.bud : w.man; if (id ? w.budDead : w.dead) return;
    const ww = textW(s) + 10, hx = Math.round(b.x) + 5, at = (f: number) => Math.max(4, Math.min(VW - 4 - ww, Math.round(hx - ww * f)));
    if (this.side.s !== s) {   // beside or above the speaker, wherever it hides fewest steps and buttons, and there it stays
      const hid = (f: number, up: number) => { let n = up / 40; const x = at(f), y = Math.max(16, Math.round(b.y) - 30 - up); w.grid.forEach((row, j) => row.forEach((ch, i) => { if ("-=ab*Ed".includes(ch) && i * 16 + 16 > x && i * 16 < x + ww && j * 16 + 6 > y - 2 && j * 16 < y + 13) n++; })); return n; };
      let best = Infinity; for (const up of [0, 12, 24, 36]) for (const f of [0.5, 0.9, 0.1]) { const n = hid(f, up); if (n < best - 0.001) { best = n; this.side = { s, f, up }; } }
    }
    const x = at(this.side.f), y = Math.max(16, Math.round(b.y) - 30 - this.side.up), c = id ? 0xffe2bc : 0xd8ecff, tail = Math.max(2, Math.round(b.y) - 30 - y + 2);
    fb.rect(x - 1, y - 1, ww + 2, 13, INK); fb.rect(hx - 2, y + 11, 5, tail, INK); fb.rect(x, y, ww, 11, c); text(fb, s, x + 5, y + 3, INK);
    fb.rect(hx - 1, y + 10, 3, tail, c); fb.set(hx, y + 10 + tail, c); fb.set(hx, y + 11 + tail, INK);
  }
  /** A memory, just found: it slides in, stays long enough to read, and goes. */
  private drawShot() {
    const fb = this.fb, p = PHOTOS.find(x => x.room === this.shot.room); if (!p) return;
    const t = 420 - this.shot.t, e = Math.min(1, t / 24, this.shot.t / 24), k = 1 - (1 - e) ** 3, x = Math.round((VW - PW) / 2), y = Math.round(-PH - 30 + k * (PH + 80));
    const ls = wrap(p.line, PW + 20, this.scene.keys), h = ls.length * 9 + 6; fb.rect(x - 12, y + PH + 12, PW + 24, h, INK, 0.88); ls.forEach((l, i) => textC(fb, l, x + PW / 2, y + PH + 16 + i * 9, PAPER)); print(fb, p.room, x, y);
    if (t > 90 && this.shot.t > 24) { const s = "[jump]"; rich(fb, s, Math.round(x + PW / 2 - richW(s, this.scene.keys) / 2), y + PH + 16 + h, this.scene.keys, DIM); }
  }
  /** The album, one page at a time. */
  private drawPhotos() {
    const fb = this.fb, n = this.sel % PHOTOS.length, p = PHOTOS[n], r = ROOMS.find(q => q.name === p.room), has = !!r && this.save.memories.includes(r.id);
    paintBack(fb, 0, LOOKS[0], 9); fb.rect(0, 0, VW, VH, INK, 0.6); textC(fb, "what they remember", VW / 2, 8, PAPER, 2);
    const x = (VW - PW * 2) / 2, y = 30;
    if (has) { fb.rect(x - 5, y - 1, PW * 2 + 14, PH * 2 + 14, 0x000000, 0.35); fb.rect(x - 7, y - 5, PW * 2 + 14, PH * 2 + 14, 0xf4ead8); const f = photo(p.room)!; for (let j = 0; j < PH * 2; j++) for (let i = 0; i < PW * 2; i++) fb.set(x + i, y + j, f.get(i >> 1, j >> 1)); }
    else { fb.frame(x, y, PW * 2, PH * 2, 0x6a5a70); textC(fb, r && this.unlocked(ROOMS.indexOf(r)) ? `there is a photo in ${r.id}` : "not yet", VW / 2, y + 62, DIM); }
    if (has) wrap(p.line, 300, this.scene.keys).forEach((l, i) => textC(fb, l, VW / 2, 178 + i * 10, PAPER, 1, INK));
    textC(fb, `<   ${n + 1} of ${PHOTOS.length}   >`, VW / 2, VH - 11, 0xffc070);
  }
  private figure(who: 0 | 1, x: number, y: number, o: Partial<Pose> = {}, flip = false) {
    this.fb.blit(hero({ who, move: "stand", step: 0, arm: "none", wig: Math.floor(this.t / 9) % 2, blink: (this.t + who * 77) % 210 < 6, look: 0, breath: Math.floor((this.t + who * 30) / 36) % 2, glad: false, ...o }), x - HX, y - 14 - HY, { flip });
  }
  private drawTitle() {
    const fb = this.fb; fb.copy(this.titleBg);
    if (this.t % 240 < 200) fb.rect(287, 54, 3, 5, 0xffe6a0);
    const wave = this.t % 520 > 380;
    this.figure(0, 62, 181, { arm: wave && this.t % 520 < 460 ? "wave" : "none" }); this.figure(1, 90, 181, { arm: this.t % 520 > 440 ? "wave" : "none" }, true);
    textC(fb, "twins", 116, 34, 0xfff0d0, 7, 0x12132c);
    if (this.screen !== "title") return;
    const it = this.items(); this.sel = Math.min(this.sel, it.length - 1);
    it.forEach((m, i) => { const y = 84 + i * 12, on = i === this.sel, c = m.off ? 0x74406c : on ? 0xffffff : 0x3a1f48; if (on) { text(fb, ">", 56 + Math.round(Math.sin(this.t / 8)), y, 0xffffff, 1, 0x3a1f48); } text(fb, m.label, 66, y, c, 1, on ? 0x3a1f48 : -1); const v = m.value?.(); if (v) text(fb, v, 74 + textW(m.label), y, m.off ? 0x74406c : 0xc05a5a); });
    const k = (a: string) => this.host.keyName(a); textC(fb, `${k("jump")} choose   ${k("watch")} ${k("go")} to work with your twin`, VW / 2, 204, 0x7a5a78);
  }
  private panel(title: string, sub = "") {
    const fb = this.fb, it = this.items(), h = 34 + it.length * 12 + (sub ? 10 : 0), w = 176, x = (VW - w) / 2, y = Math.round((VH - h) / 2);
    fb.rect(0, 0, VW, VH, INK, 0.55); fb.rect(x, y, w, h, INK); fb.rect(x + 1, y + 1, w - 2, h - 2, 0x33222f); fb.frame(x + 3, y + 3, w - 6, h - 6, 0x6f4a46);
    textC(fb, title, VW / 2, y + 10, 0xffc070, 2); if (sub) textC(fb, sub, VW / 2, y + 23, DIM);
    this.sel = Math.min(this.sel, it.length - 1);
    it.forEach((m, i) => { const yy = y + 26 + (sub ? 10 : 0) + i * 12, on = i === this.sel, c = m.off ? 0x5f4a58 : on ? 0xffffff : PAPER; if (on) { fb.rect(x + 8, yy - 3, w - 16, 11, 0x5a3a40); } text(fb, m.label, x + 16, yy, c); const v = m.value?.(); if (v) text(fb, v, x + w - 16 - textW(v), yy, on ? 0xffc070 : DIM); });
  }
  private drawRooms() {
    const fb = this.fb, z = ROOMS[this.sel].zone; paintBack(fb, z, LOOKS[z], 7); fb.rect(0, 0, VW, VH, INK, 0.6);
    textC(fb, "rooms", VW / 2, 10, PAPER, 2);
    ZONES.forEach((zn, zi) => {
      const y = 32 + zi * 27, L = LOOKS[zi], rs = ROOMS.filter(r => r.zone === zi), any = rs.some(r => this.unlocked(ROOMS.indexOf(r)));
      text(fb, any ? zn.name : "- - -", 26, y + 6, any ? PAPER : 0x5f4a58);
      rs.forEach((r, i) => {
        const n = ROOMS.indexOf(r), x = 132 + i * 27, open = this.unlocked(n), done = this.save.cleared[r.id] !== undefined, on = n === this.sel;
        fb.rect(x, y, 22, 17, on ? 0xffffff : INK); fb.rect(x + 1, y + 1, 20, 15, open ? (done ? L.lip : mix(L.wall, L.lip, 0.35)) : 0x241a28);
        if (open) textC(fb, `${i + 1}`, x + 11, y + 6, done ? INK : PAPER); if (open && r.map.some(m => m.includes("*"))) { const got = this.save.memories.includes(r.id); fb.rect(x + 13, y + 1, 8, 7, got ? 0xfff4d8 : INK); if (got) { fb.rect(x + 14, y + 2, 6, 4, 0x8ab0c8); fb.rect(x + 14, y + 4, 3, 2, 0xe0a060); } else fb.frame(x + 13, y + 1, 8, 7, this.t % 60 < 40 ? 0xffe080 : 0xa89050); } if ((this.save.few[r.id] ?? 9) <= 1) star(fb, x + 1, y + 1, 0xfff0a0);
      });
    });
    const r = ROOMS[this.sel], b = this.save.cleared[r.id];
    textC(fb, `${r.id}  ${r.name}${b ? `   ${(b / 60).toFixed(1)}s` : ""}${r.map.some(m => m.includes("*")) ? this.save.memories.includes(r.id) ? "   photo found" : "   a photo is still there" : ""}`, VW / 2, 197, 0xffc070);
    const need = ROOMS.filter(q => q.needsBuddy !== false), got = need.filter(q => (this.save.few[q.id] ?? 9) <= 1).length; star(fb, VW / 2 - 78, 206, 0xffd860); textC(fb, `${got} of ${need.length}: show them only once`, VW / 2 + 4, 207, DIM);
  }
  private drawEnd() {
    const fb = this.fb, t = this.endT, s = this.save; paintBack(fb, 5, LOOKS[5], 3); fb.rect(0, 186, VW, 30, 0x171431); fb.rect(0, 186, VW, 1, 0xffe0d0);
    this.figure(0, 168, 186, { move: "sit" }); this.figure(1, 190, 186, { move: "sit", mem: 1 });
    const line = (at: number, str: string, y: number, c: number, k = 1) => { if (t > at) textC(fb, str, VW / 2, y, mix(0x3a2c56, c, Math.min(1, (t - at) / 40)), k, INK); };
    line(30, "twins", 14, 0xfff0d0, 4); line(70, "raised at an inn, one person on dad's stage, two sets of footsteps to grandma.", 42, PAPER); line(100, "you showed them the way. they remembered the rest", 54, 0xffc090);
    PHOTOS.forEach((p, i) => { const r = ROOMS.find(q => q.name === p.room)!, x = 13 + i * 52; if (t < 130 + i * 14) return; const has = s.memories.includes(r.id); thumb(fb, has ? p.room : "", x, 72, 2); if (!has) textC(fb, r.id, x + 24, 87, DIM); });   // who they are, in seven pictures: a gap says where it still hangs
    const mins = Math.floor(s.time / 3600), mem = ROOMS.filter(r => r.map.some(m => m.includes("*"))).length;
    line(140, `${mins} minute${mins === 1 ? "" : "s"}   ${s.deaths} fall${s.deaths === 1 ? "" : "s"}${mem && s.memories.length ? `   ${s.memories.length} of ${mem} memories` : ""}${s.pats ? `   ${s.pats} pats` : ""}`, 122, PAPER);
    if (t > 200 && t % 60 < 40) textC(fb, "thank you for playing", VW / 2, 138, PAPER);
  }
}
