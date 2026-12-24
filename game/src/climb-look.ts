// Draws the endless climb. Reads it, never changes it.
import { Fb, mix, bayer, hash, text, textC, textW } from "./gfx.ts";
import { hero, HX, HY } from "./hero.ts";
import { LOOKS, AMBER, BLUE, paintBack, pips, rich, richW, wrap, VW, VH, type HudKeys } from "./scene.ts";
import { INK, PAPER, board, bubble, cut, heading } from "./ui.ts";
import { C, CLIMB_TALK, TELL, type Climb } from "./climb.ts";
import { T, type Body } from "./sim.ts";
import { SIG } from "./scene.ts";

const FLOOR = ["wood", "iron"];
const TALL = VH + 70;
interface Bit { x: number; y: number; vx: number; vy: number; life: number; max: number; c: number; big: boolean }

export class ClimbLook {
  fb = new Fb(VW, VH, 0); private backs = new Map<number, Fb>(); private zone = 0; private old = 0; private turn = 99; cam = 0;
  private bits: Bit[] = []; private squash = [0, 0]; private go = [0, 1].map(() => ({ x: 0, y: 0, vx: 0, face: 1, walk: 0, foot: 0, flow: 0, fv: 0, rise: 0, rv: 0, turn: 0, brake: 0, low: 0, ground: true })); private give = [0, 0]; steps: { who: number; x: number; k: string; vol: number; rate: number }[] = []; private said = { n: 0, t: 0 }; private best = false; private t = 0; private pop = 0; private no = 0; private hurt = 0; private shake = 0; private tell = { s: "", t: 0 }; private told = new Set<string>(); private gate: Record<string, number> = { a: 0, b: 0, d: 0 };
  private back(z: number) { let b = this.backs.get(z); if (!b) { b = new Fb(VW, TALL, 0); paintBack(b, z, LOOKS[z], 11 + z); if (LOOKS[z].dark > 0.1) for (let i = 0; i < b.p.length; i++) b.p[i] = mix(b.p[i], 0x000000, 0.16); this.backs.set(z, b); } return b; }
  private spray(x: number, y: number, n: number, c: number, v = 1, big = false) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = v * (0.3 + Math.random() * 0.7), l = 16 + Math.random() * 16; this.bits.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: l, max: l, c, big }); } }

  /** One frame of what moves by itself. `best`: your highest before this climb, in steps. `hinted`: which parts were explained before. */
  tick(c: Climb, best: number, hinted: string[] = []) {
    this.t++; const L = LOOKS[this.zone]; if (this.turn < 99) this.turn++; for (const k of ["pop", "no", "hurt", "shake"] as const) if (this[k]) this[k]--;
    if (c.shifted) { this.cam += c.shifted; for (const b of this.bits) b.y += c.shifted; for (const m of this.go) m.y += c.shifted; c.shifted = 0; }
    if (this.t === 1) this.cam = c.man.y - 150; const want = c.man.y - (c.man.vy < 0 ? 128 : 118); this.cam += (want - this.cam) * (want < this.cam ? 0.09 : 0.06); this.cam = Math.min(this.cam, c.mist + 26 - VH, c.rows * T - VH + 6);
    for (const e of c.ev) { const w = e.who ?? 0;
      if (e.t === "jump") { this.give[w] = 0.09; this.spray(e.x, e.y, 3, L.lipHi, 0.7); } if (e.t === "land") { this.give[w] = e.s === "hard" ? -0.17 : -0.1; this.go[w].low = 5; this.spray(e.x, e.y, 4, mix(L.lipHi, 0xffffff, 0.3), 0.8); }
      if (e.t === "spring") { this.give[w] = 0.14; this.spray(e.x, e.y, 10, 0xffffff, 1.6); } if (e.t === "crumble") this.spray(e.x, e.y, 5, L.wood, 1.1, true);
      if (e.t === "here" || e.t === "caught") this.spray(e.x, e.y + 6, 14, AMBER, 1.6, true); if (e.t === "back") this.spray(e.x, e.y, 12, BLUE, 1.4, true); if (e.t === "mirror") this.spray(e.x, e.y, 16, 0xe8e0ff, 1.8);
      if (e.t === "fly") { this.spray(e.x, e.y, 8, 0xfff0a0, 1.1); this.pop = 12; } if (e.t === "ready") this.pop = 40; if (e.t === "no") this.no = 60; if (e.t === "caught") this.hurt = 30; if (e.t === "press") this.shake = 3;
    }
    this.steps = [];
    [c.man, c.bud].forEach((b, i) => {   // the same body as in the rooms: feet, turning, stopping, scarf (Scene.follow)
      const m = this.go[i]; let dx = b.x - m.x, dy = b.y - m.y; if (Math.abs(dx) > 12 || Math.abs(dy) > 12) dx = dy = 0;
      if (b.ground && Math.abs(b.vx) > 0.2) { if (Math.abs(m.vx) < 0.1) { m.walk = 15; m.foot = 0; } m.walk += Math.abs(b.vx); const f = Math.floor(m.walk / 20); if (f !== m.foot) { m.foot = f; if (Math.abs(b.vx) > 0.9) this.steps.push({ who: i, x: b.x + 5, k: FLOOR[c.on1(b)], vol: (f % 2 ? 0.42 : 0.5) * (i ? 0.45 : 1), rate: f % 2 ? 1.08 : 0.96 }); } }
      if (b.ground && m.ground && b.face !== m.face && m.vx * b.face < -0.7) m.turn = 5; else if (m.turn) m.turn--; m.brake = b.ground && m.brake > 0 ? m.brake - 1 : 0; if (b.ground && m.ground && !m.turn && Math.abs(b.vx) < Math.abs(m.vx) - 0.2 && Math.abs(b.vx) > 0.05) m.brake = 3; if (m.low) m.low--;
      m.fv = (m.fv + (Math.max(-3, Math.min(3, dx * 1.72)) - m.flow) * 0.09) * 0.8; m.flow += m.fv; m.rv = (m.rv + ((b.air ? 2.6 : Math.max(-1, Math.min(3, dy * 0.7))) - m.rise) * 0.14) * 0.72; m.rise += m.rv; m.x = b.x; m.y = b.y; m.vx = b.vx; m.face = b.face; m.ground = b.ground;
      this.give[i] = this.give[i] * 0.62 - this.squash[i] * 0.28; this.squash[i] += this.give[i];
    });
    for (const s of ["a", "b", "d"]) this.gate[s] += ((c.on(s) ? 1 : 0) - this.gate[s]) * 0.25;
    if (c.state === "coming") this.bits.push({ x: c.bud.x + 5, y: c.bud.y + 8, vx: 0, vy: 0.1, life: 18, max: 18, c: AMBER, big: true });
    this.bits = this.bits.filter(b => { b.x += b.vx; b.y += b.vy; b.vy += 0.04; return --b.life > 0; });
    if (c.zone !== this.zone) { this.old = this.zone; this.zone = c.zone; this.turn = 0; this.said = { n: Math.floor(c.steps / C.zone), t: 200 }; }
    if (this.said.t) this.said.t--; if (this.tell.t) this.tell.t--; else { const top = Math.floor(this.cam / T), n = c.nextPart(top + 1, Math.floor((c.man.y + 14) / T)); if (n && !this.told.has(n) && !hinted.includes(n)) { this.told.add(n); this.tell = { s: TELL[n], t: 420 }; hinted.push(n); } }
    this.best = best > 0 && c.steps > best;
  }
  private tiles(c: Climb, cam: number) {
    const fb = this.fb, L = LOOKS[this.zone], t = this.t, r0 = Math.max(0, Math.floor(cam / T)), r1 = Math.min(c.rows - 1, Math.floor((cam + VH) / T));
    for (let r = r0; r <= r1; r++) for (let q = 0; q < c.cols; q++) {
      const ch = c.cell(q, r), x = q * T, y = r * T - cam, same = (d: number) => c.cell(q + d, r) === ch; if (ch === ".") continue;
      if (ch === "#") {
        const id = c.height(r * T), h = hash(q, id, 5); fb.rect(x, y, T, T, L.wall); for (let j = 0; j < 2; j++) { fb.rect(x, y + j * 8 + 7, T, 1, L.wallSh); fb.rect(x + ((id * 2 + j) & 1 ? 8 : 0), y + j * 8, 1, 7, L.wallSh); } if (h < 0.2) fb.rect(x + 1, y, 7, 7, L.wallHi);
        if (c.cell(q, r - 1) !== "#") { fb.rect(x, y, T, 3, L.lip); fb.rect(x, y, T, 1, L.lipHi); fb.rect(x, y + 3, T, 1, INK); } if (c.cell(q, r + 1) !== "#") fb.rect(x, y + 15, T, 1, INK); if (q < 23 && c.cell(q + 1, r) !== "#") fb.rect(x + 15, y, 1, T, INK); if (q && c.cell(q - 1, r) !== "#") fb.rect(x, y, 1, T, INK);
      } else if (ch === "-" || ch === "k") {
        const k = ch === "k" ? c.crumble.get(r * c.cols + q) ?? 0 : 0, rot = ch === "k", w = rot ? mix(L.wood, INK, 0.35) : L.wood;
        if (k < 0) { if (k > -40 && t % 6 < 3 || k < -(C.back - 200)) for (let z = 1; z < T; z += 5) fb.rect(x + z, y, 2, 1, w, 0.6); continue; }
        const j = k > 0 ? Math.round(Math.sin(t * 1.7 + q)) + 1 : 0; fb.rect(x + 3, y + 8, T, 4, INK, 0.16); fb.rect(x, y + j, T, 7, INK); fb.rect(x, y + j, T, 5, w); fb.rect(x, y + j, T, 1, mix(w, 0xffffff, rot ? 0.2 : 0.45)); fb.rect(x, y + j + 4, T, 1, mix(w, INK, 0.4));
        if (rot) for (const [a, b] of [[3, 0], [4, 1], [4, 2], [5, 3], [11, 0], [10, 1], [11, 2], [11, 3], [12, 4]]) { fb.rect(x + a, y + b + j, 1, 1, INK); fb.rect(x + 7, y + j + 5, 3, 2, INK); } else fb.rect(x + 7, y + 1, 1, 3, mix(w, INK, 0.45));
        if (!same(-1)) fb.rect(x, y + j, 1, 7, INK); if (!same(1)) fb.rect(x + 15, y + j, 1, 7, INK);
      } else if ("abd".includes(ch)) {
        if (same(-1)) continue; let n = 0, dn = false; for (; c.cell(q + n, r) === ch; n++) if (c.pressed({ x: q + n, y: r })) dn = true;
        const w = n * T - 6, h = dn ? 2 : 5, col = SIG[ch], on = c.on(ch); fb.rect(x + 1, y + 14, w + 4, 2, INK); fb.rect(x + 3, y + T - h, w, h - 1, on ? mix(col, 0xffffff, 0.35) : col); fb.rect(x + 3, y + T - h, w, 1, mix(col, 0xffffff, 0.5)); if (!dn) pips(fb, x + 3 + w / 2, y + 12, ch);
        if (on) fb.rect(x + 3, y + 8, Math.round(w * c.sig[ch] / C.linger), 2, mix(col, 0xffffff, 0.4));   // how long it goes on
      } else if ("ABD".includes(ch)) {
        if (same(-1)) continue; let n = 1; while (c.cell(q + n, r) === ch) n++; const s = ch.toLowerCase(), col = SIG[s], W = n * T, leaf = Math.round(W / 2 * (1 - this.gate[s]));
        for (const z of [x, x + W - leaf]) if (leaf > 1) { fb.rect(z, y, leaf, 9, INK); fb.rect(z, y, leaf, 7, mix(col, INK, 0.12)); fb.rect(z, y, leaf, 2, mix(col, 0xffffff, 0.35)); } for (let z = 1; z < W; z += 6) fb.rect(x + z, y, 3, 1, col, 0.8); if (leaf > W / 4) pips(fb, x + W / 2, y + 11, s);
      } else if (ch === "x" || ch === "y") {
        const s = ch === "x" ? "a" : "b", on = c.blows(ch), col = mix(SIG[s], 0xffffff, 0.45); fb.rect(x, y, T, T, col, on ? 0.2 : 0.08); if (!same(-1)) fb.rect(x, y, 1, T, col, 0.5); if (!same(1)) fb.rect(x + 15, y, 1, T, col, 0.5);
        if (on) for (let z = 0; z < 4; z++) { const v = 1.4 + ((q * 7 + z * 5) % 4) * 0.4; for (let py = 0; py < T; py++) { const k = ((r * T + py + t * v + hash(q, z) * 48) % 48 + 48) % 48; if (k < 14) fb.blend(x + 2 + z * 4, Math.round(y + py), 0xffffff, 0.95 - k * 0.06); } }
      } else if (ch === "S") { fb.rect(x + 2, y + 13, 12, 3, mix(L.wood, INK, 0.5)); for (let z = 0; z < 3; z++) fb.rect(x + 4, y + 10 + z, 8, 1, z % 2 ? 0x807890 : 0xd0c8e0); fb.rect(x + 2, y + 8, 12, 2, 0xf07068);
      } else if (ch === "f") { const fy = y + 7 + Math.round(Math.sin(t / 16 + q) * 2); fb.disc(x + 8, fy, 7, 0xfff0a0, 0.14); fb.disc(x + 8, fy, 4, 0xfff0a0, 0.25); fb.rect(x + 7, fy - 1, 3, 3, 0xfffbe0);
      } else if (ch === "m") { fb.rect(x - 16, y + 14, 48, 2, 0xc8c0ff, 0.6); for (let z = -20; z < 15; z++) { const hw = Math.round(8 * Math.sqrt(Math.max(0, 1 - ((z + 2) / 18) ** 2))); if (hw < 1) continue; fb.rect(x + 8 - hw, y + z, hw * 2, 1, 0xd8b860); if (hw > 2) fb.rect(x + 10 - hw, y + z, hw * 2 - 4, 1, mix(0x8f9ee0, 0xd8e4ff, Math.max(0, Math.sin((z + t / 6) / 5)))); } }
    }
  }
  private body(c: Climb, b: Body, i: 0 | 1, cam: number) {
    const m = this.go[i], flow = Math.max(-2, Math.min(3, Math.round(m.flow * b.face))), rise = Math.max(-1, Math.min(3, Math.round(m.rise))), sit = i === 1 && c.state === "lost" && b.ground, s = hero({ who: i, move: sit ? "sit" : !b.ground ? (b.vy < -1.2 ? "up" : b.vy < 1.2 ? "top" : "down") : m.turn ? "turn" : m.brake ? "brake" : Math.abs(b.vx) > 0.2 ? "walk" : m.low ? "crouch" : "stand", sq: Math.max(-4, Math.min(3, Math.round(this.squash[i] * 22))), flow, rise, flap: Math.abs(flow) + Math.abs(rise) > 1 ? Math.floor(this.t / 4) % 4 : 0, step: Math.floor(m.walk / 5) % 8, arm: i && c.state === "lost" && this.t % 80 < 40 ? "wave" : "none", wig: Math.floor(this.t / 7) % 2, blink: (this.t + i * 70) % 190 < 6, look: 0, breath: Math.floor((this.t + i * 20) / 34) % 2, glad: c.state === "coming" && i === 1, mem: i ? this.zone / 5 : 0 });
    const lean = i && b.ground && c.state === "with" && Math.abs(b.y - c.man.y) < 8 ? Math.max(0, 1 - Math.abs(b.x - c.man.x) / 9) * 7 * c.man.face : 0;   // standing exactly behind you: lean out
    this.fb.blit(s, Math.round(b.x - lean) - HX, Math.round(b.y - cam) - HY, { flip: b.face < 0 });
  }
  draw(c: Climb, best: number, keys: HudKeys): Fb {
    const fb = this.fb, L = LOOKS[this.zone], cam = Math.round(this.cam), up = c.base * T - cam, b = c.bud, m = c.man, ao = Math.round((TALL - VH) * (1 - (c.steps % C.zone) / C.zone));
    fb.p.set(this.back(this.zone).p.subarray(ao * VW, (ao + VH) * VW));
    if (this.turn < 50) { const o = this.back(this.old), k = this.turn / 50; for (let y = 0; y < VH; y++) for (let x = 0; x < VW; x++) if (bayer(x, y) + (y / VH) * 0.6 > k * 1.6) fb.p[y * VW + x] = o.p[y * VW + x]; }   // the next part comes in from above
    for (let i = 0; i < 18; i++) { const sp = 0.4 + hash(i, 3) * 0.5, y = ((hash(i, 1) * VH + up * sp + this.t * 0.1) % VH + VH) % VH; fb.blend(Math.floor(hash(i, 2) * VW + Math.sin(this.t / 50 + i) * 6), Math.floor(y), L.mote, 0.45); }
    this.tiles(c, cam);
    if (best > 0) { const y = (c.ground0 + c.base - best) * T - cam; if (y > 14 && y < VH) { for (let x = 18; x < VW - 16; x += 8) fb.rect(x, y, 4, 1, 0xffd860, 0.7); text(fb, "your best", 20, y - 8, 0xffd860, 1, INK); } }
    const bx = Math.round(b.x) + 5, by = Math.round(b.y - cam) + 7;
    if (!c.over) {
      if (c.state !== "with") { fb.disc(bx, by, 13 + Math.sin(this.t / 10), AMBER, 0.18); if (c.state === "lost" || c.state === "stay") { const n = c.near, mx = m.x + 5, my = m.y + 7 - cam; for (let i = 1; i < 12; i++) if ((i + Math.floor(this.t / 6)) % 3) fb.rect(Math.round(bx + (mx - bx) * i / 12), Math.round(by + (my - by) * i / 12 - Math.sin(i / 12 * 3.14) * 10), 2, 2, n ? AMBER : 0xc8b8c8, n ? 0.7 : 0.35); } }
      this.body(c, b, 1, cam); if (c.carried) fb.disc(Math.round(m.x) + 5, Math.round(m.y - cam) + 7, 14, AMBER, 0.25); this.body(c, m, 0, cam);
      if (c.state === "lost" || c.state === "stay") { const cost = !c.near, y = Math.max(28, Math.min(VH - 14, by - 26)), s = c.state === "stay" && !cost ? "[watch]" : cost ? "[watch] 1 light" : "[watch] call", w = richW(s, keys), x = Math.max(18, Math.min(VW - 18 - w, bx - (w >> 1))); cut(fb, x - 3, y - 4, w + 6, 14, INK, 0.85); rich(fb, s, x, y, keys, cost ? 0xffb0a0 : PAPER); if (by > VH) { fb.rect(bx - 2, VH - 6, 5, 2, AMBER); fb.rect(bx - 1, VH - 4, 3, 2, AMBER); } }
    }
    for (const p of this.bits) fb.rect(Math.round(p.x), Math.round(p.y - cam), p.big && p.life > p.max * 0.4 ? 2 : 1, p.big && p.life > p.max * 0.4 ? 2 : 1, p.c, Math.min(1, p.life / p.max * 2));
    const my = c.mist - cam; if (my < VH + 14) for (let x = 0; x < VW; x++) { const e = my + Math.sin(x / 19 + this.t / 40) * 4 + Math.sin(x / 7 - this.t / 31) * 2; for (let y = Math.max(0, Math.floor(e)); y < VH; y++) fb.blend(x, y, mix(L.sky[1], 0xffffff, 0.35), Math.min(0.9, 0.35 + (y - e) / 26)); }
    if (this.hurt) fb.rect(0, 0, VW, VH, AMBER, this.hurt / 160);
    if (c.over) return fb;
    fb.rect(0, 0, VW, 13, INK, 0.8); const s = `${c.steps}`; text(fb, s, 6, 4, this.best ? 0xffd860 : PAPER); text(fb, this.best ? "steps, a new best" : best ? `steps    best ${best}` : "steps", 10 + textW(s), 4, 0x9a8898);
    if (c.steps < 200) { const h = c.state === "with" ? "[go] stay there   [watch] come" : "[watch] come"; rich(fb, h, Math.round(VW / 2 - richW(h, keys) / 2) + 10, 4, keys, 0xb8a8b0); }
    for (let i = 0; i < C.full; i++) { const x = VW - 12 - (C.full - 1 - i) * 13, on = i < c.light, big = on && this.pop > 12 ? 1 : 0; fb.disc(x, 6, 4 + big, on ? AMBER : 0x4a3a48); if (on) fb.disc(x, 6, 2, 0xfff0c0); }
    if (c.light < C.full) for (let i = 0; i < C.need; i++) fb.rect(VW - 78 + i * 6, 5, 4, 3, i < c.spark ? 0xfff0a0 : 0x4a3a48);
    const say = (l: string, col = PAPER) => { wrap(l, 300, keys).forEach((q, i, all) => { const w = Math.max(...all.map(z => richW(z, keys))) + 12, x = Math.round((VW - w) / 2); if (!i) board(fb, x - 2, 16, w + 4, all.length * 12 + 6); rich(fb, q, x + 6, 21 + i * 12, keys, col); }); };
    if (this.no) say("too far, and no light left. go down to them, or find fireflies"); else if (this.tell.t) say(this.tell.s);
    else if (this.said.t) { const [who, l] = CLIMB_TALK[this.said.n % CLIMB_TALK.length], b0 = who ? b : m, w = textW(l) + 12, hx = Math.round(b0.x) + 5, x = Math.max(18, Math.min(VW - 18 - w, hx - (w >> 1))), y = Math.max(18, Math.min(VH - 40, Math.round(b0.y - cam) - 24)); if (!c.carried) bubble(fb, l, who, x, y, hx); }
    return fb;
  }
  drawOver(c: Climb, best: number, t: number, items: { label: string }[], sel: number, keys: HudKeys): Fb {
    const fb = this.draw(c, 0, keys), k = Math.min(1, t / 30); fb.rect(0, 0, VW, VH, INK, 0.62 * k); if (t < 24) return fb;
    const y0 = 66 + Math.round(Math.sin(t / 26) * 2); fb.disc(VW / 2, y0 - 6, 24, AMBER, 0.12); fb.disc(VW / 2, y0 - 6, 17, AMBER, 0.12);   // nobody falls alone: they float down together
    for (const w of [0, 1] as const) fb.blit(hero({ who: w, move: "down", step: 0, arm: "none", wig: Math.floor(t / 9) % 2, blink: false, look: 0, breath: 0, glad: true }), VW / 2 - 14 + w * 16 - HX, y0 - 14 - HY, { flip: w === 1 });
    board(fb, VW / 2 - 110, 82, 220, 60 + items.length * 13 + 6); heading(fb, `${c.steps} steps`, VW / 2, 92); const now = c.steps > best;
    textC(fb, now ? best ? `your highest yet. it was ${best}` : "your first climb" : `your best is ${best}`, VW / 2, 116, now ? 0xffd860 : 0xb8a8b0); textC(fb, c.why, VW / 2, 129, 0xb8a8b0);
    items.forEach((m, i) => textC(fb, i === sel ? `> ${m.label} <` : m.label, VW / 2, 152 + i * 13, i === sel ? 0xffffff : 0x9a8898));
    return fb;
  }
}
