// The browser shell: canvas, keyboard, gamepad, touch, sound and storage.
import { Game, UP, OK, BACK, RESTART, PAUSE, HINT, UNDO, type Host } from "./game.ts";
import { VW, VH } from "./scene.ts";
import { Sound } from "./audio.ts";
import { read } from "./save.ts";
import { CUTSCENES } from "./cutscenes.ts";
import { LEFT, RIGHT, JUMP, DOWN, USE, WATCH, GO } from "./sim.ts";

const KEY = "buddy-save-1";
const store = { get: () => { try { return localStorage.getItem(KEY); } catch { return null; } }, set: (v: string) => { try { localStorage.setItem(KEY, v); } catch { /* private window: play on without saving */ } } };
const save = read(store.get()), sound = new Sound();
const canvas = document.getElementById("game") as HTMLCanvasElement, cx = canvas.getContext("2d", { alpha: false })!;
const img = cx.createImageData(VW, VH), out = new Uint32Array(img.data.buffer);

const down = new Set<string>(), tapped = new Set<string>();   // tapped: pressed and let go between two frames still counts
let rebinding: { action: string; done: () => void } | null = null, pad = false, video: HTMLVideoElement | null = null;
const NAMES: Record<string, string> = { Space: "space", ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", Escape: "esc", ShiftLeft: "shift", ShiftRight: "shift", Enter: "enter", Comma: ",", Period: ".", Slash: "/", Semicolon: "semi", Quote: "'" };
const nice = (code: string) => NAMES[code] ?? code.replace(/^Key|^Digit/, "");
const PADNAMES: Record<string, string> = { left: "<", right: ">", down: "down", jump: "A", watch: "X", go: "B", use: "Y", restart: "back", hint: "LB", undo: "LT", pause: "start" };

const host: Host = {
  save: s => store.set(JSON.stringify(s)),
  sfx: (k, who, pan) => sound.sfx(k, who, pan),
  volumes: (m, e) => sound.setVolumes(m, e),
  keyName: a => rebinding?.action === a ? "press a key" : pad ? PADNAMES[a] : nice(save.settings.binds[a]?.[0] ?? "?"),
  rebind: (action, done) => { rebinding = { action, done }; },
  fullscreen: () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.().catch(() => {}); },
  copy: async s => {
    try { await navigator.clipboard.writeText(s); return true; } catch { /* a page opened from disk may not be allowed to: the old way */ }
    const a = document.createElement("textarea"); a.value = s; document.body.append(a); a.select(); let ok = false; try { ok = document.execCommand("copy"); } catch { /* no */ } a.remove(); canvas.focus(); return ok;
  },
  cutscene: (name, done) => {
    const src = CUTSCENES[name];
    if (!src) { done(); return; }
    const v = video = document.createElement("video"); v.src = src; v.autoplay = true; v.playsInline = true;
    const end = () => { if (video !== v) return; video = null; v.remove(); down.clear(); done(); };
    v.onended = end; v.onerror = end; v.onclick = end; document.body.append(v); void v.play().catch(end);
  },
};
sound.setVolumes(save.settings.music, save.settings.effects);
const game = new Game(save, host);

addEventListener("keydown", e => {
  sound.start();
  if (video) { if (!e.repeat) video.onended?.(new Event("ended")); e.preventDefault(); return; }
  if (rebinding) {
    e.preventDefault();
    if (e.code !== "Escape") {
      const b = save.settings.binds;
      for (const a of Object.keys(b)) if (a !== rebinding.action) { const rest = b[a].filter(c => c !== e.code); if (rest.length) b[a] = rest; else if (b[a].includes(e.code)) b[a] = [b[rebinding.action][0]]; }   // the last key of an action is swapped, never lost
      b[rebinding.action] = [e.code]; host.save(save);
    }
    const d = rebinding.done; rebinding = null; d(); return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (pad) { pad = false; game.syncKeys(); }
  if (!e.repeat) { down.add(e.code); tapped.add(e.code); }
  if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault();
});
addEventListener("keyup", e => down.delete(e.code));
const away = () => { down.clear(); if (game.screen === "play") { game.screen = "pause"; game.sel = 0; } };
addEventListener("blur", away);
document.addEventListener("visibilitychange", () => { if (document.hidden) { away(); void sound.ctx?.suspend(); } else void sound.ctx?.resume(); });
addEventListener("pointerdown", () => { sound.start(); canvas.focus(); });

const BITS: Record<string, number> = { left: LEFT, right: RIGHT, down: DOWN, jump: JUMP, watch: WATCH, go: GO, use: USE, restart: RESTART, hint: HINT, undo: UNDO, pause: PAUSE };
function held(): number {
  let k = 0; const has = (c: string) => down.has(c) || tapped.has(c), menu = game.screen !== "play";
  for (const [a, bit] of Object.entries(BITS)) if (save.settings.binds[a]?.some(has)) k |= bit;
  if (menu) {
    k &= ~(WATCH | GO | USE | PAUSE | HINT | UNDO);
    if (has("ArrowLeft") || has("KeyA")) k |= LEFT; if (has("ArrowRight") || has("KeyD")) k |= RIGHT; if (has("ArrowDown") || has("KeyS")) k |= DOWN;
    if (has("ArrowUp") || has("KeyW")) k = (k | UP) & ~JUMP;
    if (has("Enter") || has("Space") || (k & JUMP)) k |= OK;
    if (has("Escape") || has("Backspace")) k |= BACK;
  }
  for (const g of navigator.getGamepads?.() ?? []) {
    if (!g) continue;
    const b = (i: number) => g.buttons[i]?.pressed, before = k, ax = g.axes[0] ?? 0, ay = g.axes[1] ?? 0;
    if (ax < -0.4 || b(14)) k |= LEFT; if (ax > 0.4 || b(15)) k |= RIGHT; if (ay > 0.6 || b(13)) k |= DOWN;
    if (menu) { if (ay < -0.6 || b(12)) k |= UP; if (b(0)) k |= OK; if (b(1)) k |= BACK; }
    else { if (b(0)) k |= JUMP; if (b(2)) k |= WATCH; if (b(1)) k |= GO; if (b(3)) k |= USE; if (b(4)) k |= HINT; if (b(6)) k |= UNDO; if (b(8)) k |= RESTART; if (b(9)) k |= PAUSE; }
    if (k !== before && !pad) { pad = true; game.syncKeys(); }
  }
  tapped.clear(); return k;
}

if (matchMedia("(pointer: coarse)").matches) {
  const box = document.getElementById("touch")!; box.style.display = "block";
  for (const [label, code, css] of [["\u25c0", "ArrowLeft", "left:14px;bottom:20px"], ["\u25b6", "ArrowRight", "left:88px;bottom:20px"], ["\u25bc", "ArrowDown", "left:51px;bottom:92px"], ["jump", "Space", "right:14px;bottom:20px"], ["watch", "KeyX", "right:88px;bottom:20px"], ["go", "KeyC", "right:14px;bottom:92px"], ["wave", "KeyV", "right:88px;bottom:92px"], ["hint", "KeyH", "right:88px;top:12px"], ["undo", "KeyU", "right:164px;top:12px"], ["II", "Escape", "right:14px;top:12px"]]) {
    const el = document.createElement("button"); el.textContent = label; el.style.cssText = css;
    const on = (e: Event) => { e.preventDefault(); sound.start(); if (video) { video.onended?.(new Event("ended")); return; } down.add(code); tapped.add(code); }, off = () => down.delete(code);
    el.addEventListener("pointerdown", on); el.addEventListener("pointerup", off); el.addEventListener("pointercancel", off); el.addEventListener("pointerleave", off); box.append(el);
  }
}

function fit() {
  const k = Math.min(innerWidth / VW, innerHeight / VH), d = devicePixelRatio || 1, whole = Math.floor(k * d) / d;   // whole screen pixels keep it crisp
  const s = whole >= k * 0.8 ? whole : k; canvas.style.width = `${VW * s}px`; canvas.style.height = `${VH * s}px`;
}
addEventListener("resize", fit); fit(); canvas.focus();

// The world runs at exactly 60 steps a second whatever the screen's refresh rate.
let last = performance.now(), acc = 0;
function loop(now: number) {
  requestAnimationFrame(loop);
  acc += Math.min(100, now - last) * save.settings.speed; last = now;
  if (acc < 1000 / 60 - 0.5) return;
  while (acc >= 1000 / 60 - 0.5) { game.tick(video ? 0 : held()); acc -= 1000 / 60; }
  acc = Math.max(0, acc);
  sound.tick(game.zone, game.screen === "play" && game.w.mode === "go");
  const p = game.draw().p;
  for (let i = 0; i < p.length; i++) { const c = p[i]; out[i] = 0xff000000 | ((c & 255) << 16) | (c & 0xff00) | (c >> 16); }
  cx.putImageData(img, 0, 0);
}
requestAnimationFrame(loop);
Object.assign(window, { buddy: game });
