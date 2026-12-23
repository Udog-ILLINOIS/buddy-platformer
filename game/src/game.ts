// Everything between the browser and the world: screens, menus, moving between rooms, saving.
// It draws into a pixel buffer and takes plain key bits, so it also runs without a browser.
import { Fb, mix, bayer, hash, text, textC, textW } from "./gfx.ts";
import { hero, HX, HY, type Pose } from "./hero.ts";
import { ROOMS, ZONES, type Room } from "./levels.ts";
import { floor, NIGHT } from "./endless.ts";
import { HINTS, HOW, COACH, STAY, cue } from "./hints.ts";
import { Scene, VW, VH, LOOKS, paintBack, rich, richW, wrap } from "./scene.ts";
import { World, LEFT, RIGHT, JUMP, DOWN, USE } from "./sim.ts";
import { fresh, type Save } from "./save.ts";

export interface Host {
  save(s: Save): void; sfx(k: string, who?: number, pan?: number): void; volumes(m: number, e: number): void;
  keyName(action: string): string; rebind(action: string, done: () => void): void; fullscreen(): void;
  cutscene(name: "intro" | "halfway" | "ending", done: () => void): void;
}
interface Item { label: string; value?: () => string; act?: () => void; side?: (d: number) => void; off?: boolean }
export const UP = 1 << 10, OK = 1 << 11, BACK = 1 << 12, RESTART = 1 << 13, PAUSE = 1 << 14, HINT = 1 << 15;   // menu keys, beside the world's own
const INK = 0x1a1220, PAPER = 0xfff0d8, DIM = 0x9a8898;
type Screen = "title" | "play" | "pause" | "rooms" | "settings" | "controls" | "how" | "end" | "cut" | "nightover";

export class Game {
  fb = new Fb(VW, VH, 0); scene = new Scene(); save: Save; host: Host;
  screen: Screen = "title"; from: Screen = "title"; t = 0; sel = 0; prev = 0;
  room: Room = ROOMS[0]; w: World; card = 0; zoneCard = 0;
  slide: { old: Fb; t: number } | null = null;
  roomTime = 0; waved = 0; endT = 0; ask = 0; stuck = 0; hint = 0;   // how many hints of this room are open
  night: { seed: number; n: number; light: number; cells: number } | null = null;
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
  syncKeys() { const k = (a: string) => this.host.keyName(a); this.scene.keys = { move: `${k("left")} ${k("right")}`, jump: k("jump"), watch: k("watch"), go: k("go"), use: k("use"), hint: k("hint"), restart: k("restart") }; }

  // ---------------------------------------------------------------- going places
  enter(room: Room, slide = false) {
    const old = slide ? this.snapshot() : null;
    this.room = room; this.w = new World(room); this.scene.enter(this.w);
    this.slide = old ? { old, t: 0 } : null;
    this.screen = "play"; this.roomTime = 0; this.waved = 0; this.stuck = 0; this.hint = 0; this.zone = room.zone; this.card = 150;
    this.zoneCard = !this.night && room.id.endsWith("-1") && room.zone >= 0 ? 190 : 0;
    if (!this.night) { this.save.at = room.id; this.host.save(this.save); }
    this.syncKeys();
  }
  private snapshot() { const f = new Fb(VW, VH, 0); f.copy(this.fb); return f; }
  restart() { const tape = this.w.level.lead ? [] : this.w.tape; this.w = new World(this.room, tape); const t = this.scene; t.enter(this.w); this.host.sfx("back"); }
  private leave() {
    if (this.night) {
      const n = this.night; n.n++; n.light = Math.min(NIGHT.full, n.light + NIGHT.refill(n.n));
      if (n.n > this.save.best) this.save.best = n.n;
      this.host.save(this.save); this.enter(floor(n.seed, n.n), true); return;
    }
    const s = this.save, id = this.room.id;
    s.cleared[id] = Math.min(s.cleared[id] ?? Infinity, this.roomTime);
    if (this.w.got && !s.memories.includes(id)) s.memories.push(id);
    this.advance();
  }
  private advance() {
    const next = ROOMS[ROOMS.indexOf(this.room) + 1];
    if (!next) return this.finish();
    if (next.zone === 3 && this.room.zone === 2) { this.play("halfway", () => this.enter(next)); return; }
    this.enter(next, true);
  }
  private play(name: "intro" | "halfway" | "ending", then: () => void) { this.screen = "cut"; this.zone = -1; this.host.cutscene(name, then); }
  private finish() {
    this.save.finished = true; this.save.at = "1-1"; this.host.save(this.save);
    this.play("ending", () => { this.screen = "end"; this.endT = 0; this.zone = 5; });
  }
  startNight() { const seed = Math.floor(Math.random() * 1e9); this.night = { seed, n: 0, light: NIGHT.full, cells: 0 }; this.enter(floor(seed, 0)); }
  toTitle() { this.night = null; this.screen = "title"; this.sel = 0; this.zone = 5; this.host.save(this.save); }

  // ---------------------------------------------------------------- menus
  items(): Item[] {
    const s = this.save, set = s.settings, go = (x: Screen) => () => { this.from = this.screen === "settings" || this.screen === "controls" ? this.from : this.screen; this.screen = x; this.sel = 0; };
    const pct = (v: number) => `< ${Math.round(v * 10)} >`, vol = (k: "music" | "effects") => (d: number) => { set[k] = Math.max(0, Math.min(1, Math.round(set[k] * 10 + d) / 10)); this.host.volumes(set.music, set.effects); };
    const started = Object.keys(s.cleared).length > 0;
    switch (this.screen) {
      case "title": return [
        { label: started ? (s.finished && s.at === "1-1" ? "climb again" : "continue") : "start", act: () => { this.night = null; const r = ROOMS.find(r => r.id === s.at) ?? ROOMS[0]; if (!started) this.play("intro", () => this.enter(r)); else this.enter(r); } },
        ...(started ? [{ label: "rooms", act: () => { go("rooms")(); this.sel = Math.max(0, ROOMS.findIndex(r => r.id === s.at)); } }] : []),
        { label: "night climb", act: () => this.startNight(), off: !s.cleared["3-1"], value: () => s.cleared["3-1"] ? (s.best ? `best ${s.best}` : "") : "after room 3-1" },
        { label: "how to play", act: go("how") }, { label: "settings", act: go("settings") },
      ];
      case "pause": return [
        { label: "resume", act: () => { this.screen = "play"; } },
        ...(this.night ? [] : [{ label: "restart room", act: () => { this.restart(); this.screen = "play"; } }, { label: "skip this room", act: () => { this.host.sfx("exit"); this.advance(); }, off: this.room.roof }]),
        { label: "settings", act: go("settings") }, { label: "how to play", act: go("how") }, { label: "leave", act: () => this.toTitle() },
      ];
      case "settings": return [
        { label: "music", value: () => pct(set.music), side: vol("music") }, { label: "sounds", value: () => pct(set.effects), side: vol("effects") },
        { label: "screen shake", value: () => set.shake ? "< on >" : "< off >", side: () => { set.shake = !set.shake; }, act: () => { set.shake = !set.shake; } },
        { label: "button help", value: () => set.prompts ? "< on >" : "< off >", side: () => { set.prompts = !set.prompts; }, act: () => { set.prompts = !set.prompts; } },
        { label: "controls", act: go("controls") }, { label: "full screen", act: () => this.host.fullscreen() },
        { label: this.ask ? "really? press again" : "erase progress", act: () => { if (!this.ask) this.ask = 180; else { const keep = s.settings; Object.assign(s, fresh(), { settings: keep }); this.ask = 0; this.toTitle(); } } },
        { label: "back", act: () => this.back() },
      ];
      case "controls": return [...["left", "right", "down", "jump", "watch", "go", "use", "restart", "hint"].map(a => ({ label: ({ use: "wave", go: "buddy copies you", watch: "teach buddy" } as Record<string, string>)[a] ?? a, value: () => this.host.keyName(a), act: () => this.host.rebind(a, () => this.syncKeys()) })), { label: "back", act: () => { this.screen = "settings"; this.sel = 4; } }];
      case "how": return [{ label: "back", act: () => this.back() }];
      case "nightover": return [{ label: "again", act: () => this.startNight() }, { label: "leave", act: () => this.toTitle() }];
      default: return [];
    }
  }
  private back() {
    this.host.save(this.save);
    if (this.screen === "controls") { this.screen = "settings"; this.sel = 4; }
    else if (this.screen === "settings" || this.screen === "how" || this.screen === "rooms") { this.screen = this.from === "pause" ? "pause" : "title"; this.sel = 0; }
    else if (this.screen === "pause") this.screen = "play";
    else if (this.screen === "nightover") this.toTitle();
  }
  unlocked(i: number) { return i === 0 || ROOMS[i].id === this.save.at || this.save.finished || this.save.cleared[ROOMS[i].id] !== undefined || this.save.cleared[ROOMS[i - 1].id] !== undefined; }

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
    this.t++; if (this.ask) this.ask--;
    const press = keys & ~this.prev, was = this.screen; this.prev = keys;
    if (this.screen === "play") this.playTick(keys, press);
    else if (this.screen === "end") { this.endT++; if (this.endT > 200 && press & (OK | BACK | JUMP)) this.toTitle(); }
    else if (this.screen !== "cut") this.menu(press);
    if (this.screen !== was) this.prev = ~0;   // a key still held from the last screen means nothing on this one
  }
  private playTick(keys: number, press: number) {
    if (this.slide) { if (++this.slide.t >= 34) this.slide = null; else if (this.slide.t < 26) { this.scene.tick(); return; } }
    if (press & PAUSE) { this.screen = "pause"; this.sel = 0; this.host.sfx("menu"); return; }
    if ((press & RESTART) && !this.night) { this.restart(); return; }
    if ((press & RESTART) && this.night) { this.restart(); }
    if (press & HINT && !this.night) { this.hint = (this.hint + 1) % ((HINTS[this.room.name]?.length ?? 0) + 1); this.host.sfx("menu"); }
    const w = this.w, s = this.scene;
    if (this.card) this.card--; if (this.zoneCard) this.zoneCard--;
    this.roomTime++; this.save.time++; this.stuck++;
    const deaths = w.deaths;
    w.step(keys & 127);
    this.save.deaths += w.deaths - deaths;
    if (this.room.roof) this.roof(press);
    s.tick(); if (!this.save.settings.shake) s.shake = 0;
    for (const e of w.ev) if (e.t !== "press" && e.t !== "release" || this.roomTime > 2) this.host.sfx(e.t, e.who, (e.x / VW) * 1.2 - 0.6);
    if (w.man.ground && Math.abs(w.man.vx) > 1 && this.roomTime % 14 === 0) this.host.sfx("step");
    if (this.night && !this.slide) {
      this.night.light--;
      if (this.night.light <= 0) { this.screen = "nightover"; this.sel = 0; this.host.sfx("die"); this.host.save(this.save); return; }
    }
    if (w.done) this.leave();
  }
  /** The roof. Nobody showed him this: he waves first. Wave back. */
  private roof(press: number) {
    const w = this.w;
    if (this.waved === 0 && this.roomTime > 150 && this.roomTime % 130 === 0 && w.mode === "wait") { w.bud.wave = 60; w.bud.face = w.man.x < w.bud.x ? -1 : 1; w.ev.push({ t: "wave", x: w.bud.x, y: w.bud.y, who: 1 }); this.scene.glad = 50; }
    if (this.waved === 0 && press & USE && this.roomTime > 280) { this.waved = 1; w.man.face = w.bud.x < w.man.x ? -1 : 1; this.scene.glad = 200; this.host.sfx("memory"); }
    if (this.waved && ++this.waved > 150) { this.save.cleared[this.room.id] = this.roomTime; this.finish(); }
    if (this.waved > 40 && this.waved < 100) { w.bud.wave = 20; this.scene.glad = 40; }
  }

  // ---------------------------------------------------------------- drawing
  draw(): Fb {
    const fb = this.fb;
    switch (this.screen) {
      case "play": case "pause": case "nightover": this.drawPlay(); break;
      case "cut": fb.rect(0, 0, VW, VH, 0x0a0810); break;
      case "end": this.drawEnd(); break;
      case "rooms": this.drawRooms(); break;
      default: if (this.from === "pause" && this.screen !== "title") this.drawPlay(); else this.drawTitle();
    }
    if (this.screen === "pause") this.panel("paused");
    if (this.screen === "settings") this.panel("settings");
    if (this.screen === "controls") this.panel("controls");
    if (this.screen === "how") this.drawHow();
    if (this.screen === "nightover") this.panel(`${this.night!.n} floors`, this.night!.n >= this.save.best && this.night!.n > 0 ? "your highest yet" : `best ${this.save.best}`);
    return fb;
  }
  private drawPlay() {
    const f = this.scene.draw(), fb = this.fb, sl = this.slide;
    if (sl) {   // the camera climbs to the next room
      const k = sl.t / 34, e = k * k * (3 - 2 * k), d = Math.round(e * VH);
      for (let y = 0; y < VH; y++) { const src = y < d ? f.p.subarray((VH - d + y) * VW, (VH - d + y + 1) * VW) : sl.old.p.subarray((y - d) * VW, (y - d + 1) * VW); fb.p.set(src, y * VW); }
      return;
    }
    const sh = this.scene.shake, ox = sh ? Math.round(Math.sin(this.t * 2.1) * sh / 4) : 0, oy = sh ? Math.round(Math.cos(this.t * 2.7) * sh / 4) : 0;
    if (!ox && !oy) fb.copy(f); else for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) fb.p[y * VW + x] = f.p[Math.max(0, Math.min(VH - 1, y + oy)) * VW + Math.max(0, Math.min(VW - 1, x + ox))];
    if (this.night) {
      const k = this.night.light / NIGHT.full, low = k < 0.25 && this.t % 30 < 15;
      const dark = Math.max(0, 0.5 - k) * 1.2; if (dark) for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) { const d = Math.hypot(x - this.w.man.x - 5, y - this.w.man.y) / 190; if (d + (bayer(x, y) - 0.5) * 0.2 > 1.1 - dark) fb.blend(x, y, 0x05040c, 0.55); }
      fb.rect(4, 3, 62, 8, INK, 0.8); fb.rect(6, 5, Math.round(58 * k), 4, low ? 0xff7050 : 0xffc860); textC(fb, `floor ${this.night.n + 1}`, VW - 30, 4, PAPER, 1, INK);
    } else if (this.zoneCard) {
      const a = Math.min(1, this.zoneCard / 30, (190 - this.zoneCard) / 20), z = ZONES[this.room.zone];
      fb.rect(0, 70, VW, 44, INK, a * 0.72); textC(fb, z.name, VW / 2, 79, mix(INK, PAPER, a), 3); textC(fb, z.sub, VW / 2, 101, mix(INK, 0xffb060, a));
    } else if (this.card > 20) { const a = Math.min(1, (this.card - 20) / 25); text(fb, `${this.room.id}  ${this.room.name}`, 6, 2 + (this.save.settings.prompts ? 13 : 0), mix(LOOKS[this.room.zone].wall, PAPER, a), 1, INK); }
    if (this.screen === "play") this.drawHelp();
  }
  /** The words over the room: what the keys do now, what to do next, and any hint asked for. */
  private drawHelp() {
    const fb = this.fb, keys = this.scene.keys, w = this.w, hints = HINTS[this.room.name] ?? [];
    if (this.save.settings.prompts && !this.night) {
      const c = cue(w, !!this.room.roof);
      if (c) { fb.rect(0, 0, VW, 12, INK, 0.8); rich(fb, c, Math.round((VW - richW(c, keys)) / 2), 3, keys); if (hints.length) { const h = "[hint] hint"; rich(fb, h, VW - 5 - richW(h, keys), 3, keys, DIM); } }
    }
    if (this.night || this.zoneCard) return;
    const coach = this.roomTime < 60 * 9 || STAY.has(this.room.name) ? COACH[this.room.name]?.(w) : null, late = this.stuck > 60 * 60 && this.stuck % 1200 < 360;
    const body = this.hint ? hints[this.hint - 1] : coach ?? (late && hints.length ? "stuck? press [hint] for a hint." : null);
    if (!body) return;
    const head = this.hint ? `hint ${this.hint} of ${hints.length}` : "", foot = this.hint < hints.length ? "[hint] next hint" : "[hint] close";
    const lines = wrap(body, 270, keys), wd = Math.max(...lines.map(l => richW(l, keys)), head ? 150 : 0) + 16, h = lines.length * 13 + 5 + (head ? 13 : 0);
    const x = Math.round((VW - wd) / 2), y = w.man.y < 96 ? VH - 20 - h : 28;   // out of your way
    fb.rect(x, y, wd, h, INK, 0.88); fb.frame(x + 1, y + 1, wd - 2, h - 2, head ? 0xffc070 : 0x6f4a46);
    if (head) { text(fb, head, x + 8, y + 6, 0xffc070); rich(fb, foot, x + wd - 8 - richW(foot, keys), y + 6, keys, DIM); }
    lines.forEach((l, i) => rich(fb, l, x + 8, y + 6 + (head ? 13 : 0) + i * 13, keys));
  }
  private drawHow() {
    const fb = this.fb, keys = this.scene.keys, x = 34, w = VW - 68;
    fb.rect(0, 0, VW, VH, INK, 0.55); fb.rect(x, 8, w, 200, INK); fb.rect(x + 1, 9, w - 2, 198, 0x33222f); fb.frame(x + 3, 11, w - 6, 194, 0x6f4a46);
    textC(fb, "how to play", VW / 2, 18, 0xffc070, 2);
    let y = 38; HOW.forEach((s, i) => { for (const l of wrap(s, w - 32, keys)) { rich(fb, l, x + 16, y, keys, i === 0 ? 0xffc070 : PAPER); y += 13; } y += i === 0 || i === 4 ? 6 : 2; });
    textC(fb, "> back", VW / 2, 194, 0xffffff);
  }
  private figure(who: 0 | 1, x: number, y: number, o: Partial<Pose> = {}, flip = false) {
    this.fb.blit(hero({ who, move: "stand", step: 0, arm: "none", wig: Math.floor(this.t / 9) % 2, blink: (this.t + who * 77) % 210 < 6, look: 0, breath: Math.floor((this.t + who * 30) / 36) % 2, glad: false, ...o }), x - HX, y - 14 - HY, { flip });
  }
  private drawTitle() {
    const fb = this.fb; fb.copy(this.titleBg);
    if (this.t % 240 < 200) fb.rect(287, 54, 3, 5, 0xffe6a0);
    const wave = this.t % 520 > 380;
    this.figure(0, 62, 181, { arm: wave && this.t % 520 < 460 ? "wave" : "none" }); this.figure(1, 90, 181, { arm: this.t % 520 > 440 ? "wave" : "none" }, true);
    textC(fb, "buddy", 116, 34, 0xfff0d0, 7, 0x12132c);
    if (this.screen !== "title") return;
    const it = this.items(); this.sel = Math.min(this.sel, it.length - 1);
    it.forEach((m, i) => { const y = 88 + i * 13, on = i === this.sel, c = m.off ? 0x74406c : on ? 0xffffff : 0x3a1f48; if (on) { text(fb, ">", 56 + Math.round(Math.sin(this.t / 8)), y, 0xffffff, 1, 0x3a1f48); } text(fb, m.label, 66, y, c, 1, on ? 0x3a1f48 : -1); const v = m.value?.(); if (v) text(fb, v, 74 + textW(m.label), y, m.off ? 0x74406c : 0xc05a5a); });
    const k = (a: string) => this.host.keyName(a); textC(fb, `${k("jump")} choose   ${k("watch")} ${k("go")} to work with buddy`, VW / 2, 204, 0x7a5a78);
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
        if (open) textC(fb, `${i + 1}`, x + 11, y + 6, done ? INK : PAPER); if (this.save.memories.includes(r.id)) { fb.rect(x + 16, y + 2, 4, 4, 0xfff4c0); }
      });
    });
    const r = ROOMS[this.sel], b = this.save.cleared[r.id];
    textC(fb, `${r.id}  ${r.name}${b ? `   ${(b / 60).toFixed(1)}s` : ""}`, VW / 2, 200, 0xffc070);
  }
  private drawEnd() {
    const fb = this.fb, t = this.endT, s = this.save; paintBack(fb, 5, LOOKS[5], 3); fb.rect(0, 186, VW, 30, 0x171431); fb.rect(0, 186, VW, 1, 0xffe0d0);
    this.figure(0, 168, 186, { move: "sit" }); this.figure(1, 190, 186, { move: "sit" });
    const line = (at: number, str: string, y: number, c: number, k = 1) => { if (t > at) textC(fb, str, VW / 2, y, mix(0x3a2c56, c, Math.min(1, (t - at) / 40)), k, INK); };
    line(30, "buddy", 46, 0xfff0d0, 5); line(90, "he goes where you showed him", 84, 0xffc090);
    const mins = Math.floor(s.time / 3600), mem = ROOMS.filter(r => r.map.some(m => m.includes("*"))).length;
    line(140, `${mins} minutes   ${s.deaths} falls${mem ? `   ${s.memories.length} of ${mem} memories` : ""}`, 108, PAPER);
    if (t > 200 && t % 60 < 40) textC(fb, "thank you for playing", VW / 2, 130, PAPER);
  }
}
