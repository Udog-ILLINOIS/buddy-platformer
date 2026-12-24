// Draws the endless climb. Reads it, never changes it.
import { Fb, mix, bayer, hash, text, textC, textW } from "./gfx.ts";
import { hero, HX, HY } from "./hero.ts";
import { LOOKS, AMBER, BLUE, paintBack, rich, richW, VW, VH, type HudKeys } from "./scene.ts";
import { C, CLIMB_TALK, STEP, span, wrapX, type Climb, type Ledge } from "./climb.ts";

const INK = 0x1a1220, PAPER = 0xfff0d8, TALL = VH + 70;
interface Bit { x: number; h: number; vx: number; vy: number; life: number; max: number; c: number; big: boolean }

export class ClimbLook {
  fb = new Fb(VW, VH, 0); private backs = new Map<number, Fb>(); private zone = 0; private old = 0; private turn = 99;
  private bits: Bit[] = []; private squash = [0, 0]; private twinWas = 0; private said = { n: 0, t: 0 }; private best = false; private t = 0; private pop = 0; private no = 0;
  private back(z: number) { let b = this.backs.get(z); if (!b) { b = new Fb(VW, TALL, 0); paintBack(b, z, LOOKS[z], 11 + z); this.backs.set(z, b); } return b; }
  private spray(x: number, h: number, n: number, c: number, v = 1, big = false) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = v * (0.3 + Math.random() * 0.7), l = 16 + Math.random() * 16; this.bits.push({ x, h, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: l, max: l, c, big }); } }

  /** One frame of what moves by itself. `best`: your highest before this climb, in steps. */
  tick(c: Climb, best: number) {
    this.t++; const L = LOOKS[this.zone]; if (this.turn < 99) this.turn++; if (this.pop) this.pop--; if (this.no) this.no--;
    for (const e of c.ev) {
      if (e.t === "hop" || e.t === "crumble") { this.squash[0] = -0.3; this.spray(e.x, e.h, 4, mix(L.lipHi, 0xffffff, 0.3), 0.8); }
      if (e.t === "crumble") this.spray(e.x, e.h - 3, 8, L.wood, 1.2, true);
      if (e.t === "spring") { this.squash[0] = 0.35; this.spray(e.x, e.h, 10, 0xffffff, 1.6); }
      if (e.t === "throw" || e.t === "caught") { this.squash[0] = 0.4; this.spray(e.x, e.h, 20, AMBER, 2.2, true); }
      if (e.t === "fly") { this.spray(e.x, e.h, 8, 0xfff0a0, 1.1); this.pop = 12; } if (e.t === "ready") this.pop = 40; if (e.t === "dark") this.no = 30;
    }
    const tw = c.twin; if (this.twinWas < 0 && tw.vy > 0) this.squash[1] = -0.3; this.twinWas = tw.vy;
    this.squash = this.squash.map(q => Math.abs(q) < 0.02 ? 0 : q * 0.84);
    if (c.thrown && this.t % 2 === 0) this.bits.push({ x: c.x, h: c.h + 4, vx: 0, vy: -0.4, life: 18, max: 18, c: AMBER, big: true });
    this.bits = this.bits.filter(b => { b.x += b.vx; b.h += b.vy; b.vy -= 0.04; return --b.life > 0; });
    if (c.zone !== this.zone) { this.old = this.zone; this.zone = c.zone; this.turn = 0; this.said = { n: Math.floor(c.steps / C.zone), t: 200 }; } else if (this.t === 30) this.said = { n: 0, t: 170 };
    if (this.said.t) this.said.t--;
    this.best = best > 0 && c.steps >= best;
  }
  private ledge(l: Ledge, y: number) {
    const fb = this.fb, L = LOOKS[this.zone], x = Math.round(l.x - l.w / 2), dip = l.hit ? Math.round(Math.sin(l.hit / 10 * 3.14) * 3) : 0; y += dip;
    if (l.gone >= 30) { if (l.gone > C.back - 40) for (let q = 0; q < l.w; q += 6) fb.rect(x + q, y, 3, 1, L.wood, (l.gone - C.back + 40) / 40); return; }
    if (l.gone) { for (let q = 0; q < l.w; q += 9) { const f = l.gone * l.gone * 0.09 * (0.7 + hash(q, l.h | 0) * 0.6); fb.rect(x + q, y + f, 7, 5, INK, 1 - l.gone / 30); fb.rect(x + q + 1, y + f, 5, 3, L.wood, 1 - l.gone / 30); } return; }
    fb.rect(x + 4, y + 9, l.w, 5, INK, 0.18);
    if (l.kind === "move") { fb.rect(Math.round(l.at - l.swing - l.w / 2), y - dip + 3, l.w + l.swing * 2, 1, 0xffffff, 0.22); }
    const body = l.kind === "crumb" ? mix(L.wood, INK, 0.3) : l.w > 300 ? L.wall : L.wood, top = l.kind === "crumb" ? mix(L.wood, 0xffffff, 0.15) : l.kind === "move" ? 0xbfe4ff : L.lipHi;
    fb.rect(x, y, l.w, l.w > 300 ? 60 : 8, INK); fb.rect(x + 1, y + 1, l.w - 2, l.w > 300 ? 59 : 5, body); fb.rect(x + 1, y, l.w - 2, 2, top); if (l.w < 300) fb.rect(x + 1, y + 5, l.w - 2, 1, mix(body, INK, 0.4));
    if (l.kind === "crumb") for (let q = 7; q < l.w - 4; q += 9) { fb.rect(x + q, y, 1, 3, INK); fb.rect(x + q + 1, y + 3, 1, 4, INK); }
    else if (l.w < 300) for (const q of [3, l.w - 5]) fb.rect(x + q, y + 3, 2, 1, INK);
    if (l.kind === "spring") { const sx = Math.round(l.x); fb.rect(sx - 5, y - 3, 10, 3, 0x9088a8); fb.rect(sx - 7, y - 6 + dip, 14, 3, INK); fb.rect(sx - 6, y - 6 + dip, 12, 2, 0xf07068); }
  }
  private body(who: 0 | 1, x: number, y: number, face: number, vy: number, glad: boolean) {
    const s = hero({ who, move: vy > 0.4 ? "up" : "down", step: 0, arm: "none", wig: Math.floor(this.t / 7) % 2, blink: (this.t + who * 70) % 190 < 6, look: 0, breath: 0, glad, mem: who ? this.zone / 5 : 0 }), k = this.squash[who];
    for (const q of x < 20 ? [0, VW] : x > VW - 20 ? [0, -VW] : [0]) this.fb.blit(s, Math.round(x + q) - 5 - HX, Math.round(y) - 14 - HY, { flip: face < 0, sx: 1 - k * 0.7, sy: 1 + k });
  }
  draw(c: Climb, best: number, keys: HudKeys): Fb {
    const fb = this.fb, L = LOOKS[this.zone], Y = (h: number) => Math.round(VH - (h - c.cam)), off = (z: number) => z === this.zone ? Math.round((TALL - VH) * (1 - (c.top / STEP % C.zone) / C.zone)) : 0;
    const a = this.back(this.zone), ao = off(this.zone); fb.p.set(a.p.subarray(ao * VW, (ao + VH) * VW));
    if (this.turn < 50) { const b = this.back(this.old), k = this.turn / 50; for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) if (bayer(x, y) + (y / VH) * 0.6 > k * 1.6) fb.p[y * VW + x] = b.p[y * VW + x]; }   // the next part comes in from above
    if (L.dark > 0.1) for (let i = 0; i < fb.p.length; i++) fb.p[i] = mix(fb.p[i], 0x000000, 0.12);   // a calm back, so ledges stand out
    for (let i = 0; i < 18; i++) { const sp = 0.4 + hash(i, 3) * 0.5, y = ((hash(i, 1) * VH + c.cam * sp + this.t * 0.1) % VH + VH) % VH; fb.blend(Math.floor(hash(i, 2) * VW + Math.sin(this.t / 50 + i) * 6), Math.floor(y), L.mote, 0.45); }
    if (best > 0) { const y = Y(best * STEP); if (y > 14 && y < VH) { for (let x = 0; x < VW; x += 8) fb.rect(x, y, 4, 1, 0xffd860, 0.7); text(fb, "your best", 6, y - 8, 0xffd860, 1, INK); } }
    for (const l of c.ledges) { const y = Y(l.h); if (y > -10 && y < VH + 10) this.ledge(l, y); }
    for (const f of c.bugs) { const y = Y(f.h) + Math.round(Math.sin(this.t / 16 + f.x) * 2), x = Math.round(f.x); fb.disc(x, y, 7, 0xfff0a0, 0.14); fb.disc(x, y, 4, 0xfff0a0, 0.25); fb.rect(x - 1, y - 1, 3, 3, 0xfffbe0); }
    const tw = c.twin, k = c.thrown / 24, e = k * k * (3 - 2 * k), tx = wrapX(tw.x + span(tw.x, c.x) * e), th = tw.h + (c.h - 16 - tw.h) * e, lit = c.light > 0;   // after a throw they come from under your feet
    if (lit && !c.over) { fb.disc(Math.round(tx), Y(th) - 7, 13 + Math.sin(this.t / 10), AMBER, 0.16); fb.disc(Math.round(tx), Y(th) - 7, 10, AMBER, 0.14); }
    if (!c.over) { this.body(1, tx, Y(th), tw.face, tw.vy, c.thrown > 0); this.body(0, c.x, Y(c.h), c.face, c.vy, c.thrown > 0); }
    for (const b of this.bits) fb.rect(Math.round(b.x), Y(b.h), b.big && b.life > b.max * 0.4 ? 2 : 1, b.big && b.life > b.max * 0.4 ? 2 : 1, b.c, Math.min(1, b.life / b.max * 2));
    if (c.cam > 1300) { const m = Math.min(1, (c.cam - 1300) / 900); for (let y = 0; y < 26; y++) for (let x = 0; x < VW; x++) { const w = 13 + Math.sin(x / 19 + this.t / 40) * 4 + Math.sin(x / 7 - this.t / 31) * 2; if (y > 26 - w) fb.blend(x, VH - 26 + y, mix(L.sky[1], 0xffffff, 0.35), m * (y - 26 + w) / w * 0.85); } }
    if (c.over) return fb;
    // how high, and how much light your twin has
    fb.rect(0, 0, VW, 13, INK, 0.8); const s = `${c.steps}`; text(fb, s, 6, 4, this.best ? 0xffd860 : PAPER); text(fb, this.best ? "steps, a new best" : best ? `steps    best ${best}` : "steps", 10 + textW(s), 4, 0x9a8898);
    for (let i = 0; i < C.full; i++) { const x = VW - 12 - (C.full - 1 - i) * 13, on = i < c.light, big = on && this.pop > 12 ? 1 : 0; fb.disc(x, 6, 4 + big, on ? AMBER : 0x4a3a48); if (on) fb.disc(x, 6, 2, 0xfff0c0); }
    if (c.light < C.full) for (let i = 0; i < C.need; i++) fb.rect(VW - 78 + i * 6, 5, 4, 3, i < c.spark ? 0xfff0a0 : 0x4a3a48);
    const say = (l: string, y: number, col = PAPER) => { const w = richW(l, keys) + 12, x = Math.round((VW - w) / 2); fb.rect(x, y, w, 15, INK, 0.85); rich(fb, l, x + 6, y + 4, keys, col); };
    if (this.no) say("no light left. five fireflies make a throw", 18); else if (this.said.t) { const [who, l] = CLIMB_TALK[this.said.n % CLIMB_TALK.length]; const w = textW(l) + 24, x = Math.round((VW - w) / 2); fb.rect(x, 18, w, 13, INK, 0.85); fb.disc(x + 8, 24, 3, who ? AMBER : BLUE); text(fb, l, x + 16, 22, who ? 0xffe2bc : 0xd8ecff); }
    else if (c.t < 620 && best < 60) say(c.t < 400 ? "[move] steer. you jump by yourself. out on one side is in on the other" : "[jump] your twin throws you up. it costs one light", 18);
    return fb;
  }
  drawOver(c: Climb, best: number, t: number, items: { label: string }[], sel: number, keys: HudKeys): Fb {
    const fb = this.draw(c, 0, keys), k = Math.min(1, t / 30); fb.rect(0, 0, VW, VH, INK, 0.62 * k); if (t < 24) return fb;
    const y0 = 66 + Math.round(Math.sin(t / 26) * 2); fb.disc(VW / 2, y0 - 6, 24, AMBER, 0.12); fb.disc(VW / 2, y0 - 6, 17, AMBER, 0.12);   // nobody falls alone: they float down together
    for (const w of [0, 1] as const) fb.blit(hero({ who: w, move: "down", step: 0, arm: "none", wig: Math.floor(t / 9) % 2, blink: false, look: 0, breath: 0, glad: true }), VW / 2 - 14 + w * 16 - HX, y0 - 14 - HY, { flip: w === 1 });
    textC(fb, `${c.steps} steps`, VW / 2, 92, PAPER, 3, INK); const now = c.steps > best;
    textC(fb, now ? best ? `your highest yet. it was ${best}` : "your first climb" : `your best is ${best}`, VW / 2, 116, now ? 0xffd860 : 0xb8a8b0); textC(fb, `${c.flies} ${c.flies === 1 ? "firefly" : "fireflies"}`, VW / 2, 128, 0xb8a8b0);
    items.forEach((m, i) => textC(fb, i === sel ? `> ${m.label} <` : m.label, VW / 2, 152 + i * 13, i === sel ? 0xffffff : 0x9a8898));
    return fb;
  }
}
