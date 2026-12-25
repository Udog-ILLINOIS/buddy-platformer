// "Both": your keys move both twins at once. A room is one screen; a fall costs you that room and half a second.
// Everything here runs without a browser, so the tests and the tools play the same game people do.
import { World, LEFT, RIGHT, JUMP, DOWN, type Level } from "../sim.ts";
import { Scene, VW, VH } from "../scene.ts";
import { Fb, mix, text, textC, textW } from "../gfx.ts";
import { INK, PAPER, DIM, WARM, panel, board, star, fade, heading } from "../ui.ts";
import { drawTower, figure } from "../tower.ts";
import { ALL, FLOORS, HAS_STAR, open, par, starsOf, total, purse } from "./book.ts";
import { boast, dayOf, five, par5, ready, streak, week, NEEDS } from "./day.ts";
import { WAYS } from "./ways.ts";
import { HATS, hat } from "./hats.ts";
import type { Save } from "./save.ts";
import { draw as drawTale, dog, grown, line, LENGTH, CUES, type Part } from "./tale.ts"; import { TALK, ANSWER, place } from "./talk.ts";

export const UP = 1 << 10, OK = 1 << 11, BACK = 1 << 12, AGAIN = 1 << 13, PAUSE = 1 << 14, SHOW = 1 << 15;
export interface Host { save(s: Save): void; sfx(k: string, who?: number, pan?: number, vol?: number, rate?: number): void; volumes(m: number, e: number): void; fullscreen(): void; today?(): string; touch?: boolean; copy?(s: string): Promise<boolean> }
export type Screen = "title" | "play" | "pause" | "rooms" | "hats" | "settings" | "tale" | "five";
const FALL = 22, OUT = 34, SWAP = 16;   // frames: from a fall to the next try; into the doors; from one room to the next
const K: Record<string, number> = { ".": 0, L: LEFT, R: RIGHT, J: JUMP, LJ: LEFT | JUMP, RJ: RIGHT | JUMP };
export const unpack = (s: string): number[] => s.split(" ").filter(Boolean).flatMap(p => { const m = p.match(/^([.LRJ]+)(\d+)$/)!; return Array(+m[2]).fill(K[m[1]]); });
/** The only words on the walls after the first two rooms: what nobody could guess. */
export const WORDS: Record<string, string> = { "f1-03": "One door has room for both", "f1-05": "Jump, and in the air jump again: off the other's head", "f1-09": "A short press is a small hop" };
interface Item { label: string; value?: () => string; go?: () => void; turn?: (d: number) => void }

export class Game {
  save: Save; host: Host; screen: Screen; fb = new Fb(VW, VH, 0); scene = new Scene();
  level: Level = ALL[0]; world!: World; first = false;
  t = 0; tries = 1; clock = 0; begun = false; lostT = 0; outT = 0; sel = 0; from: Screen = "title"; prev = 0;
  won: { t: number; stars: number; news: number; best: boolean } | null = null;
  private old = new Fb(VW, VH, 0); private swap = 0; private demo: { w: World; keys: number[]; i: number } | null = null; showing = 0; private newHat = -1; private hatT = 0;

  constructor(save: Save, host: Host) {
    this.save = save; this.host = host; this.first = !Object.keys(save.done).length;   // somebody new starts in the first room at once: the title is on its wall
    this.screen = this.first ? "play" : "title"; this.enter(ALL.find(l => l.id === save.at) ?? ALL[0], false);
  }
  /** A part of the story, a few seconds long; two presses skip it, one alone may be an accident. Then: on with the game. */
  tale: { p: Part; t: number; ask?: number; then: () => void } | null = null;
  tell(p: Part, then: () => void) { this.old.copy(this.fb); this.swap = 0; if (!this.save.films.includes(p)) this.save.films.push(p); this.host.save(this.save); this.tale = { p, t: 0, then }; this.screen = "tale"; }
  /** The story so far, once more, from the title. */
  private again() { const ps = (Object.keys(LENGTH) as Part[]).filter(p => this.save.films.includes(p)), on = (i: number) => { if (i < ps.length) this.tell(ps[i], () => on(i + 1)); else { this.screen = "title"; this.sel = 0; } }; on(0); }
  /** What is told after this room, if it has not been told yet. */
  private told(l: Level): Part | null { const f = FLOORS[l.zone].rooms, p: Part | null = l === ALL[2] ? "fall" : l === f[f.length - 1] ? (l.zone === FLOORS.length - 1 ? "end" : `f${l.zone + 1}` as Part) : null; return p && !this.save.films.includes(p) ? p : null; }
  /** Today's five, while it is being played. t: all the frames so far, falls and all. */
  run: { rooms: Level[]; i: number; t: number; falls: number; day: string; best: boolean; news: boolean } | null = null;
  get today() { return this.host.today?.() ?? dayOf(new Date()); }
  startFive() { const day = this.today; this.run = { rooms: five(day), i: 0, t: 0, falls: 0, day, best: false, news: false }; this.enter(this.run.rooms[0]); this.screen = "play"; }
  private endFive() {
    const q = this.run!, s = this.save, sum = purse(s); q.news = !s.days.includes(q.day); if (q.news) s.days.push(q.day); q.best = s.five?.day === q.day && q.t < s.five.t; if (s.five?.day !== q.day || q.t < s.five.t) s.five = { day: q.day, t: q.t };
    this.newOne(sum); this.host.save(s); this.old.copy(this.fb); this.swap = SWAP; this.screen = "five"; this.sel = 0; this.host.sfx("reveal", 0, 0, 0.8);
  }
  private newOne(sum: number) { const h = HATS.findIndex(q => q.cost > sum && q.cost <= purse(this.save)); if (h > 0) { this.newHat = h; this.hatT = 200; const who = h % 2 ? 1 : 0, b = who ? this.world.bud : this.world.man; this.save.hat[who] = h; this.scene.burst(b.x + 5, b.y - 2, 22, 0xffd24a, 1.8, 0.04, 40); this.scene.burst(b.x + 5, b.y - 2, 12, who ? 0xffa040 : 0x6ab8ff, 1.4, 0.04, 36); this.host.sfx("star", who, 0, 0.8); } }
  get zone() { return this.level.zone; }
  get two() { return this.save.two; }

  enter(l: Level, swap = true) {
    if (swap) { this.old.copy(this.fb); this.swap = SWAP; }
    this.level = l; this.tries = 1; this.heard = 0; this.won = null; this.demo = null; this.showing = 0; this.world = new World(l); this.scene.chatty = false; this.scene.enter(this.world); this.restart(false);
    if (!this.run) this.save.at = l.id; this.host.save(this.save);
  }
  /** The same room again. Nothing is repainted, so it is instant. */
  restart(count = true) {
    if (count) this.tries++;
    this.world = new World(this.level); this.world.man.prev = this.world.bud.prev = JUMP; this.scene.rewound(this.world);
    this.clock = 0; this.begun = false; this.lostT = this.outT = 0;
  }
  private next() { const i = ALL.indexOf(this.level); return ALL[i + 1]; }
  private win() {
    if (this.run) { this.won = { t: this.clock, stars: 0, news: 0, best: false }; this.outT = 1; return; }
    const s = this.save, l = this.level, had = starsOf(s, l), d = s.done[l.id], sum = purse(s), best = !d || this.clock < d.t;
    s.done[l.id] = { t: Math.min(d?.t ?? 1e9, this.clock), star: !!d?.star || this.world.got, falls: (d?.falls ?? 0) + this.tries - 1 };
    const now = starsOf(s, l); this.won = { t: this.clock, stars: now, news: now - had, best: !!d && best };
    this.newOne(sum);
    s.at = this.next()?.id ?? l.id; this.host.save(s); this.outT = 1; this.first = false;
  }

  // ---------------------------------------------------------------- menus
  items(): Item[] {
    const s = this.save, go = (x: Screen, sel = 0) => () => { this.from = this.screen; this.screen = x; this.sel = sel; };
    const copied = this.copied && this.t - this.copied < 120, players: Item = { label: "Players", value: () => s.two ? "2" : "1", turn: () => { s.two = !s.two; this.host.save(s); }, go: () => { s.two = !s.two; this.host.save(s); } };
    const pct = (k: "music" | "effects", label: string): Item => ({ label, value: () => `${Math.round(s[k] * 10)}`, turn: d => { s[k] = Math.max(0, Math.min(1, Math.round(s[k] * 10 + d) / 10)); this.host.volumes(s.music, s.effects); this.host.save(s); } });
    switch (this.screen) {
      case "title": this.run = null; return [{ label: "Play", go: () => { this.enter(ALL.find(l => l.id === s.at) ?? ALL[0]); this.screen = "play"; } }, { label: "Today's five", value: () => ready(s) ? streak(s.days, this.today) ? `${streak(s.days, this.today)}` : "" : "", go: () => { if (ready(s)) this.startFive(); else { this.host.sfx("shrug", 0, 0, 0.6); this.nudge = 120; } } }, { label: "Rooms", go: go("rooms", this.index()) }, ...(this.host.touch ? [] : [{ label: "Two players", value: () => s.two ? "on" : "off", turn: players.turn, go: players.go }]), { label: "Hats", go: go("hats") }, ...(s.films.length ? [{ label: "Story so far", go: () => this.again() }] : []), { label: "Settings", go: go("settings") }];
      case "five": return [{ label: "Once more", go: () => this.startFive() }, ...(this.host.copy ? [{ label: copied ? "Copied" : "Copy for a friend", go: () => { const q = this.run!; void this.host.copy!(boast(q.t, q.falls, streak(s.days, this.today))).then(ok => { if (ok) this.copied = this.t; }); } }] : []), { label: "Title", go: go("title") }];
      case "pause": if (this.run) return [{ label: "Go on", go: () => { this.screen = "play"; } }, { label: "Start the five again", go: () => this.startFive() }, players, { label: "Settings", go: go("settings") }, { label: "Title", go: go("title") }];
        return [{ label: "Go on", go: () => { this.screen = "play"; } }, { label: "Start again", go: () => { this.restart(); this.screen = "play"; } }, { label: "Show me how", go: () => { this.show(); this.screen = "play"; } },
        ...(this.next() && !s.done[this.level.id] ? [{ label: "Skip this room", go: () => { if (!s.skipped.includes(this.level.id)) s.skipped.push(this.level.id); const n = this.next(), p = this.told(this.level), on = () => { this.enter(n); this.screen = "play"; }; if (p) this.tell(p, on); else on(); } }] : []),
        { label: "Rooms", go: go("rooms", this.index()) }, ...(this.host.touch ? [] : [players]), { label: "Hats", go: go("hats") }, { label: "Settings", go: go("settings") }, { label: "Title", go: go("title") }];
      case "settings": return [pct("music", "Music"), pct("effects", "Sounds"), { label: "Screen shake", value: () => s.shake ? "on" : "off", turn: () => { s.shake = !s.shake; }, go: () => { s.shake = !s.shake; } }, { label: "Full screen", go: () => this.host.fullscreen() }, { label: "Back", go: () => this.back() }];
      default: return [];
    }
  }
  nudge = 0; private copied = 0;
  private index() { return Math.max(0, ALL.indexOf(this.level)); }
  private back() { this.host.save(this.save); this.host.sfx("menu", 0, 0, 0.5); this.screen = this.screen === "settings" || this.screen === "rooms" || this.screen === "hats" ? (this.from === "pause" ? "pause" : "title") : this.screen === "pause" ? "play" : "title"; this.sel = 0; }
  /** Two see-through twins walk the way, then you try. */
  show() { const w = WAYS[this.level.id]; if (!w) return; this.demo = { w: new World(this.level), keys: unpack(w.way), i: 0 }; this.showing++; this.restart(false); }

  // ---------------------------------------------------------------- one frame. k: your keys, k2: the other player's (-1: one player)
  tick(k: number, k2 = -1) {
    this.t++; const press = k & ~this.prev; this.prev = k; if (this.hatT) this.hatT--; if (this.nudge) this.nudge--;
    if (this.swap) { this.swap--; if (this.swap > SWAP / 2) return; }
    if (this.screen === "tale") { const q = this.tale!; q.t++; for (const c of CUES[q.p]) if (c.at === q.t) this.host.sfx(c.k, c.who, 0, 0.8); const sure = press && q.t > 20 && q.ask !== undefined && q.t - q.ask < 120; if (press && q.t > 20) q.ask = q.t; if (q.t >= LENGTH[q.p] || sure) { this.tale = null; this.screen = "play"; q.then(); } return; }
    if (this.screen === "play") return this.play(k, press, this.save.two ? k2 : -1);
    const it = this.items(), blip = () => this.host.sfx("menu", 0, 0, 0.5);
    if (press & (BACK | PAUSE)) { if (this.screen !== "title") this.back(); return; }
    if (this.screen === "rooms") {
      let n = this.sel; const row = (i: number) => FLOORS.findIndex(f => f.rooms.includes(ALL[i])), col = (i: number) => FLOORS[row(i)].rooms.indexOf(ALL[i]);
      if (press & RIGHT) n++; if (press & LEFT) n--; if (press & (DOWN | UP)) { const f = FLOORS[row(n) + (press & DOWN ? 1 : -1)]; if (f) n = ALL.indexOf(f.rooms[Math.min(col(n), f.rooms.length - 1)]); }
      n = Math.max(0, Math.min(ALL.length - 1, n)); if (n !== this.sel) { this.sel = n; blip(); }
      if (press & OK) { if (open(this.save, ALL[n])) { this.enter(ALL[n]); this.screen = "play"; } else this.host.sfx("shrug", 0, 0, 0.6); } return;
    }
    if (this.screen === "hats") {
      const n = HATS.length, x = this.sel % n, who = Math.floor(this.sel / n) as 0 | 1; let q = this.sel;
      if (press & RIGHT) q = who * n + (x + 1) % n; if (press & LEFT) q = who * n + (x + n - 1) % n; if (press & (UP | DOWN)) q = (1 - who) * n + x; if (q !== this.sel) { this.sel = q; blip(); }
      if (press & OK) { if (HATS[x].cost <= purse(this.save)) { this.save.hat[who] = x; this.host.sfx("press", 0, 0, 0.8); this.host.save(this.save); } else this.host.sfx("shrug", 0, 0, 0.6); } return;
    }
    if (press & DOWN) { this.sel = (this.sel + 1) % it.length; blip(); } if (press & UP) { this.sel = (this.sel + it.length - 1) % it.length; blip(); }
    const i = it[Math.min(this.sel, it.length - 1)]; if (press & (LEFT | RIGHT)) { i?.turn?.(press & RIGHT ? 1 : -1); if (i?.turn) blip(); }
    if (press & OK) { this.host.sfx("press", 0, 0, 0.5); i?.go?.(); if (this.screen === "pause" || this.screen === "title") this.sel = Math.min(this.sel, this.items().length - 1); }
  }
  /** Keys still held from the room before don't count until they are let go: nobody should run off an edge they have not seen. */
  private stale = [0, 0]; private heard = 0;
  private play(k: number, press: number, k2: number) {
    if (!this.outT) { this.stale[0] &= k; k &= ~this.stale[0]; if (k2 >= 0) { this.stale[1] &= k2; k2 &= ~this.stale[1]; } }
    if (press & PAUSE) { this.screen = "pause"; this.sel = 0; return; }
    const w = this.world, sc = this.scene;
    if (this.outT) {   // into the doors; the next room comes by itself
      this.outT++; sc.out = Math.min(1, this.outT / OUT); sc.tick(); this.hear();
      if (this.outT > OUT + 6 && this.run) { const q = this.run; sc.out = 0; this.stale = [LEFT | RIGHT, LEFT | RIGHT]; q.i++; if (q.i < q.rooms.length) this.enter(q.rooms[q.i]); else this.endFive(); return; }
      if (this.outT > OUT + 6) { const n = this.next(), p = this.told(this.level), on = () => { sc.out = 0; this.stale = [LEFT | RIGHT, LEFT | RIGHT]; if (n) this.enter(n); else { this.screen = "title"; this.sel = 0; } }; if (p) this.tell(p, on); else on(); } return;
    }
    if (press & AGAIN) { this.restart(); return; }
    if (press & SHOW && !this.run) { this.show(); return; }
    if (this.lostT) { this.lostT++; if (this.run) this.run.t++; sc.lost++; sc.tick(); if (this.lostT > FALL || (this.lostT > 9 && press & (LEFT | RIGHT | JUMP))) this.restart(); return; }
    if (this.demo) { const d = this.demo; if (k & (LEFT | RIGHT | JUMP) && d.i > 20 || d.i >= d.keys.length || d.w.done || d.w.failed >= 0) { this.demo = null; } else { d.w.step(d.keys[d.i++]); sc.tick(); return; } }
    this.heard++; if (k & (LEFT | RIGHT | JUMP | DOWN) || k2 > 0) this.begun = true; if (this.begun) { this.clock++; } if (this.run && (this.begun || this.run.t)) this.run.t++;
    w.step(k & (LEFT | RIGHT | JUMP | DOWN), k2 >= 0 ? k2 & (LEFT | RIGHT | JUMP | DOWN) : -1); sc.tick(); this.hear();
    if (w.failed >= 0) { if (this.run) this.run.falls++; this.lostT = 1; sc.lost = 1; const o = w.failed ? w.man : w.bud; sc.burst(o.x + 5, o.y + 7, 10, w.failed ? 0x6ab8ff : 0xffa040, 1.2, 0, 20); if (!this.save.shake) sc.shake = 0; }
    else if (w.done) this.win();
  }
  private hear() { for (const s of this.scene.sounds) this.host.sfx(s.k, s.who, Math.max(-1, Math.min(1, (s.x / VW) * 1.2 - 0.6)), s.vol, s.rate); }

  /** A tap or a click in a menu: the same as choosing it with the keys. */
  point(x: number, y: number) {
    const press = (k: number) => { this.tick(0); this.tick(k); this.tick(0); };
    if (this.screen === "rooms") { const c = Math.floor((x - 76) / 25), r = Math.floor((y - 32) / 27), l = FLOORS[r]?.rooms[c]; if (l && c >= 0) { this.sel = ALL.indexOf(l); press(OK); } else if (y < 28 || x < 70) press(BACK); return; }
    if (this.screen === "hats") { const i = Math.floor((x - 10) / 26), who = y >= 114 ? 1 : 0; if (i >= 0 && i < HATS.length && y > 40 && y < 170) { this.sel = who * HATS.length + i; press(OK); } else press(BACK); return; }
    const n = this.items().length; if (!n) return; const y0 = this.screen === "five" ? 127 : this.screen === "title" ? 74 : Math.round(Math.max(6, (VH - 30 - n * 14) / 2)) + 21, i = Math.floor((y - y0) / (this.screen === "title" || this.screen === "five" ? 15 : 14)), at = this.items()[i]; if (i >= 0 && at) { this.sel = i; press(at.go ? OK : RIGHT); }
  }

  // ---------------------------------------------------------------- pictures
  draw(): Fb {
    const fb = this.fb;
    switch (this.screen) {
      case "play": case "pause": this.drawPlay(); break;
      case "title": this.drawTitle(); break;
      case "tale": drawTale(fb, this.tale!.p, this.tale!.t, this.save.hat); if (this.tale!.ask !== undefined && this.tale!.t - this.tale!.ask < 120) text(fb, "Press again to skip", VW - 8 - textW("Press again to skip"), 6, PAPER, 1, INK); break;
      case "five": this.drawFive(); break;
      case "rooms": this.drawRooms(); break;
      case "hats": this.drawHats(); break;
      case "settings": if (this.from === "pause") this.drawPlay(); else { drawTower(fb, this.t); fb.rect(0, 0, VW, VH, INK, 0.45); } break;
    }
    if (this.screen === "pause" || this.screen === "settings") this.list(this.screen === "pause" ? this.level.name : "Settings", Math.round(VW / 2 - 80), 160);
    if (this.hatT && this.screen === "play") { const h = HATS[this.newHat], s = `New hat: ${h.name}`, x = VW / 2 - textW(s) / 2 + 8, y = Math.round(4 - Math.max(0, 10 - this.hatT) * 3 - Math.max(0, this.hatT - 190) * 3); board(fb, x - 24, y - 5, textW(s) + 34, 18); hat(fb, this.newHat, x - 17, y + 6, false); text(fb, s, x, y, WARM); }
    if (this.swap) { if (this.swap > SWAP / 2) { fade(this.fb, this.old, (SWAP - this.swap) / SWAP); } else fade(fb, this.old, 1 - this.swap / SWAP); }
    return fb;
  }
  private people() { const w = this.world; if (this.lostT > 1 || this.scene.out > 0.55) return; [w.bud, w.man].forEach((b, i) => { const n = this.save.hat[i ? 0 : 1]; if (n) hat(this.fb, n, Math.round(b.x), Math.round(b.y) - 4 - 2, b.face < 0); }); }
  private drawPlay() {
    const fb = this.fb, l = this.level; fb.copy(this.scene.draw()); if (this.scene.shake && this.save.shake) { const d = this.scene.shake % 4 < 2 ? 1 : -1; fb.p.copyWithin(d > 0 ? VW : 0, d > 0 ? 0 : VW); }
    this.people();
    if (this.save.two && !this.begun && !this.outT && !this.lostT) for (const [b, s] of [[this.world.man, "A D W"], [this.world.bud, "< > ^"]] as const) { const x = Math.max(4, Math.min(VW - textW(s) - 4, Math.round(b.x + 5 - textW(s) / 2))); text(fb, s, x, Math.round(b.y) - 18, PAPER, 1, INK); }
    if (this.demo) { const d = this.demo.w; for (const b of [d.bud, d.man]) figure(fb, this.t, b.id as 0 | 1, Math.round(b.x), Math.round(b.y) + 14 - 4, { move: b.ground ? Math.abs(b.vx) > .2 ? "walk" : "stand" : b.vy < 0 ? "up" : "down", step: Math.floor(this.t / 4) % 8 }, b.face < 0); board(fb, VW / 2 - 60, 4, 120, 14); textC(fb, "Watch, then you try", VW / 2, 8, WARM); }
    const i = ALL.indexOf(l), n = FLOORS[l.zone].rooms.indexOf(l) + 1;
    if (this.run) { const q = this.run, s = (q.t / 60).toFixed(1); text(fb, `Today ${q.i + 1} of ${q.rooms.length}  ${l.name}`, 8, 6, PAPER, 1, INK); text(fb, s, VW - 8 - textW(s), 6, q.t <= par5(q.rooms) ? PAPER : DIM, 1, INK); return; }
    text(fb, `${l.zone + 1}-${n}  ${l.name}`, 8, 6, PAPER, 1, INK);
    const got = this.won?.stars ?? starsOf(this.save, l); if (!this.first || this.won) for (let q = 0; q < 3; q++) { const up = this.won ? Math.round(Math.max(0, 6 - Math.abs(this.outT - 8 - q * 5)) * (q < got ? 1 : 0)) : 0; star(fb, VW - 34 + q * 9, 5 - up, q < got && (!this.won || this.outT > 4 + q * 5) ? 0xffd24a : 0x5a4654); }
    if (this.won && this.outT > 10 && i) { const d = this.save.done[l.id], miss = HAS_STAR(l) && !d.star ? "Photo star: still here" : d.t > par(l.id) ? `Clock star: ${(par(l.id) / 60).toFixed(1)} s` : ""; text(fb, miss, VW - 8 - textW(miss), 17, WARM, 1, INK); }
    if (this.won && this.outT > 14 && !this.hatT) { const sum = purse(this.save), h = HATS.findIndex(q => q.cost > sum); if (h > 0) { const lo = HATS[h - 1].cost, w = 60, x = VW / 2 - w / 2; fb.rect(x - 1, 5, w + 2, 6, INK); fb.rect(x, 6, w, 4, 0x4a3a48); fb.rect(x, 6, Math.round(w * (sum - lo) / (HATS[h].cost - lo)), 4, 0xffd24a); hat(fb, h, x + w + 10, 10, false); } }
    if (this.begun && !this.first) { const s = (this.clock / 60).toFixed(1); text(fb, s, VW - 42 - textW(s), 6, this.clock <= par(l.id) ? PAPER : DIM, 1, INK); }
    if (this.first && i === 0) {   // the title and the keys, on the wall of the first room
      const far = Math.min(this.world.man.x, this.world.bud.x) > 12 * 16; textC(fb, "TWINS", VW / 2, 34, WARM, 4, INK);
      textC(fb, far ? "Bring both to a door" : this.host.touch ? this.begun ? "And both jump" : "These move both of you" : this.begun ? "Space jumps" : "Arrow keys move both of you, Space jumps", VW / 2, 66, PAPER, 1, INK);
    }
    else if (this.clock > 1500 && !this.outT && !this.demo && !this.host.touch) textC(fb, "R starts again, H shows you how", VW / 2, 196, PAPER, 1, INK);
    else if (WORDS[l.id] && !this.save.done[l.id] && !this.demo && !this.outT && this.tries < 4) textC(fb, WORDS[l.id], VW / 2, 196, PAPER, 1, INK);
    else if (TALK[l.id] && !this.save.done[l.id] && !this.demo && !this.outT && this.tries < 4) { const say = TALK[l.id], q = say[Math.min(say.length - 1, Math.floor(this.heard / ANSWER))]; if (this.heard < 4 * ANSWER) { const [x, y] = place(l.map, Math.max(...say.map(z => textW(z[1]))) + 24); line(fb, q[0], q[1], y, x); } }
    else if (!this.demo && !this.outT && this.tries > 3 && !this.showing && !this.begun) textC(fb, this.host.touch ? "Stuck? The menu can show you" : "Stuck? H shows you how", VW / 2, 196, PAPER, 1, INK);
  }
  private list(title: string, x: number, w: number) {
    const it = this.items(), fb = this.fb, h = 30 + it.length * 14, y = Math.round(Math.max(6, (VH - h) / 2)); fb.rect(0, 0, VW, VH, INK, 0.35); panel(fb, x, y, w, h); textC(fb, title, x + w / 2, y + 9, WARM);
    it.forEach((q, i) => { const Y = y + 24 + i * 14, on = i === this.sel; if (on) fb.rect(x + 8, Y - 3, w - 16, 13, WARM); text(fb, q.label, x + 14, Y, on ? INK : PAPER); if (q.value) { const v = q.turn ? `< ${q.value()} >` : q.value(); text(fb, v, x + w - 14 - textW(v), Y, on ? INK : PAPER); } });
  }
  private drawTitle() {
    const fb = this.fb; const home = this.save.films.includes("end"); drawTower(fb, this.t, home || ALL.every(l => this.save.done[l.id])); if (home) { grown(fb, "mum", 299, 61, this.t, { flip: true }); grown(fb, "dad", 327, 61, this.t, { flip: true }); dog(fb, 272, 181, this.t, { flip: true }); } for (const [i, x] of [[0, 222], [1, 250]] as const) hat(fb, this.save.hat[i], x, 181 - 14 - 1, i === 1);
    text(fb, "TWINS", 20, 24, 0xfff0d8, 5, INK); const it = this.items(), y0 = 78; panel(fb, 20, y0 - 8, 124, it.length * 15 + 14);
    it.forEach((q, i) => { const y = y0 + i * 15, on = i === this.sel; if (on) fb.rect(26, y - 3, 112, 14, WARM); text(fb, q.label, 32, y + 1, on ? INK : PAPER); if (q.value) text(fb, q.value(), 132 - textW(q.value()), y + 1, on ? INK : PAPER); });
    star(fb, 24, 192, 0xffd24a); text(fb, this.nudge ? `Today's five opens after ${NEEDS} rooms` : `${total(this.save)} of ${ALL.length * 3}`, 35, 192, PAPER, 1, INK);
  }
  private drawFive() {
    const fb = this.fb, q = this.run; drawTower(fb, this.t); if (!q) return; const x = 20, y = 26, w = 176, n = streak(this.save.days, this.today), it = this.items(); panel(fb, x, y, w, 154); text(fb, "Today's five", x + 12, y + 12, WARM, 2); text(fb, `${(q.t / 60).toFixed(1)} s`, x + 12, y + 40, PAPER, 3);
    text(fb, q.best ? "Your best today" : this.save.five!.t < q.t ? `Best today ${(this.save.five!.t / 60).toFixed(1)} s` : q.falls ? `${q.falls} ${q.falls === 1 ? "fall" : "falls"}` : "No falls", x + 12, y + 70, DIM); star(fb, x + 12, y + 86, q.news ? 0xffd24a : 0x5a4654); text(fb, `${n} ${n === 1 ? "day" : "days"} in a row`, x + 24, y + 86, PAPER);
    week(this.save.days, this.today).forEach((on, i) => { fb.rect(x + 104 + i * 9, y + 86, 7, 7, INK); fb.rect(x + 105 + i * 9, y + 87, 5, 5, on ? 0xffd24a : 0x4a3a48); });
    it.forEach((o, i) => { const Y = y + 104 + i * 15, on = i === this.sel; if (on) fb.rect(x + 8, Y - 3, w - 16, 14, WARM); text(fb, o.label, x + 14, Y + 1, on ? INK : PAPER); });
  }
  private drawRooms() {
    const fb = this.fb, s = this.save; fb.rect(0, 0, VW, VH, 0x1c1424); heading(fb, "Rooms", 40, 8); star(fb, VW - 68, 10, 0xffd24a); text(fb, `${total(s)} of ${ALL.length * 3}`, VW - 58, 10, PAPER);
    const tint = [0xb87a4a, 0xc05a58, 0x4fa08a, 0x6fa8d0, 0x9a86e0, 0xe89a90];
    FLOORS.forEach((f, r) => { const y = 32 + r * 27; text(fb, f.name, 10, y + 8, tint[r]); f.rooms.forEach((l, c) => { const x = 76 + c * 25, on = ALL[this.sel] === l, ok = open(s, l), n = starsOf(s, l);
      fb.rect(x, y, 23, 24, on ? WARM : INK); fb.rect(x + 1, y + 1, 21, 22, ok ? mix(tint[r], INK, s.done[l.id] ? 0.45 : 0.72) : 0x241a2c); if (ok) { textC(fb, `${c + 1}`, x + 12, y + 5, PAPER); for (let q = 0; q < 3; q++) fb.rect(x + 5 + q * 5, y + 16, 3, 3, q < n ? 0xffd24a : INK); } else { fb.rect(x + 9, y + 10, 6, 5, 0x5a4654); fb.frame(x + 10, y + 7, 4, 4, 0x5a4654); } }); });
    const l = ALL[this.sel], d = s.done[l.id]; text(fb, open(s, l) ? l.name : "Finish more rooms first", 10, 198, WARM); const m = d ? `Best ${(d.t / 60).toFixed(1)}  Clock star ${(par(l.id) / 60).toFixed(1)}${HAS_STAR(l) ? d.star ? "  Photo found" : "  Photo missing" : ""}` : ""; text(fb, m, VW - 10 - textW(m), 198, PAPER);
  }
  private drawHats() {
    const fb = this.fb, s = this.save, n = HATS.length, sum = purse(s); fb.rect(0, 0, VW, VH, 0x1c1424); heading(fb, "Hats", 32, 8); star(fb, VW - 68, 10, 0xffd24a); text(fb, `${sum}`, VW - 58, 10, PAPER);
    for (const who of [0, 1] as const) { const y = 40 + who * 74; text(fb, who ? "Orange" : "Blue", 10, y - 6, who ? 0xffa040 : 0x6ab8ff);
      HATS.forEach((h, i) => { const x = 10 + i * 26, on = this.sel === who * n + i, ok = h.cost <= sum; fb.rect(x, y + 6, 24, 40, on ? WARM : INK); fb.rect(x + 1, y + 7, 22, 38, s.hat[who] === i ? 0x6f4a46 : 0x33222f); figure(fb, this.t, who, x + 7, y + 36); if (ok) hat(fb, i, x + 7, y + 36 - 15, false); else { star(fb, x + 3, y + 37, 0x9a8898); text(fb, `${h.cost}`, x + 11, y + 37, DIM); fb.rect(x + 1, y + 7, 22, 29, INK, 0.6); } }); }
    const h = HATS[this.sel % n]; textC(fb, h.cost <= sum ? h.name : `${h.name}: ${h.cost - sum} more stars`, VW / 2, 192, WARM);
  }
}
