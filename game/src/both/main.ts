// The browser around the game: canvas, keys, gamepads, touch, sound, storage.
import { Game, UP, OK, BACK, AGAIN, PAUSE, SHOW, type Host } from "./game.ts";
import { VW, VH } from "../scene.ts"; import { Sound } from "../audio.ts"; import { read } from "./save.ts"; import { LEFT, RIGHT, JUMP, DOWN } from "../sim.ts";
const KEY = "twins-2", store = { get: () => { try { return localStorage.getItem(KEY); } catch { return null; } }, set: (v: string) => { try { localStorage.setItem(KEY, v); } catch { /* a private window: play on without saving */ } } };
const save = read(store.get()), sound = new Sound(), canvas = document.getElementById("game") as HTMLCanvasElement, cx = canvas.getContext("2d", { alpha: false })!;
const img = cx.createImageData(VW, VH), out = new Uint32Array(img.data.buffer), down = new Set<string>(), tapped = new Set<string>();
const host: Host = { copy: async s => { try { await navigator.clipboard.writeText(s); return true; } catch { const e = document.createElement("textarea"); e.value = s; document.body.append(e); e.select(); const ok = document.execCommand("copy"); e.remove(); canvas.focus(); return ok; } }, touch: matchMedia("(pointer: coarse)").matches, save: s => store.set(JSON.stringify(s)), sfx: (k, who, pan, vol, rate) => sound.sfx(k, who, pan, vol, rate), volumes: (m, e) => sound.setVolumes(m, e),
  fullscreen: () => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.().catch(() => {}); } };
sound.setVolumes(save.music, save.effects);
const game = new Game(save, host);
addEventListener("keydown", e => { sound.start(); if (e.metaKey || e.ctrlKey || e.altKey) return; if (!e.repeat) { down.add(e.code); tapped.add(e.code); } if (/^(Arrow|Space|Tab|Backspace)/.test(e.code)) e.preventDefault(); });
addEventListener("keyup", e => down.delete(e.code));
const away = () => { host.save(save); down.clear(); if (game.screen === "play" && game.begun) { game.screen = "pause"; game.sel = 0; } };
addEventListener("blur", away); addEventListener("pagehide", () => host.save(save));
document.addEventListener("visibilitychange", () => { if (document.hidden) { away(); void sound.ctx?.suspend(); } else void sound.ctx?.resume(); });
addEventListener("pointerdown", () => { sound.start(); canvas.focus(); });
const any = (...c: string[]) => c.some(q => down.has(q) || tapped.has(q));
/** Your keys, and with two players the other one's (-1: nobody). Alone, both sides of the keyboard are yours. */
function held(): [number, number] {
  const menu = game.screen !== "play", a = (any("KeyA") ? LEFT : 0) | (any("KeyD") ? RIGHT : 0) | (any("KeyS") ? DOWN : 0), b = (any("ArrowLeft") ? LEFT : 0) | (any("ArrowRight") ? RIGHT : 0) | (any("ArrowDown") ? DOWN : 0);
  const ja = any("KeyW", "Space", "KeyZ") ? JUMP : 0, jb = any("ArrowUp") ? JUMP : 0, sys = (any("KeyR") ? AGAIN : 0) | (any("Escape", "KeyP") ? PAUSE : 0) | (any("KeyH") ? SHOW : 0);
  let k = a | b | sys, k2 = -1;
  if (menu) k |= (any("ArrowUp", "KeyW") ? UP : 0) | (any("Enter", "Space", "KeyZ") ? OK : 0) | (any("Backspace") ? BACK : 0);
  else if (game.two) { k = a | ja | sys; k2 = b | jb | (any("Enter") ? JUMP : 0); } else k |= ja | jb;
  let n = 0; for (const g of navigator.getGamepads?.() ?? []) { if (!g) continue; const p = (i: number) => g.buttons[i]?.pressed, ax = g.axes[0] ?? 0, ay = g.axes[1] ?? 0; let q = 0;
    if (ax < -.4 || p(14)) q |= LEFT; if (ax > .4 || p(15)) q |= RIGHT; if (ay > .6 || p(13)) q |= DOWN; if (menu) { if (ay < -.6 || p(12)) q |= UP; if (p(0)) q |= OK; if (p(1)) q |= BACK; } else { if (p(0)) q |= JUMP; if (p(3)) q |= SHOW; if (p(8)) q |= AGAIN; } if (p(9)) q |= PAUSE;
    if (n++ === 1 && k2 >= 0) k2 |= q & (LEFT | RIGHT | JUMP | DOWN); else k |= q; }
  tapped.clear(); return [k, k2];
}
if (matchMedia("(pointer: coarse)").matches) {
  const box = document.getElementById("touch")!; box.style.display = "block";
  for (const [label, code, css] of [["\u25c0", "ArrowLeft", "left:14px;bottom:22px;width:78px;height:78px"], ["\u25b6", "ArrowRight", "left:104px;bottom:22px;width:78px;height:78px"], ["jump", "Space", "right:14px;bottom:22px;width:92px;height:92px"], ["again", "KeyR", "right:14px;top:14px;width:54px;height:40px;border-radius:10px"], ["menu", "Escape", "left:14px;top:14px;width:54px;height:40px;border-radius:10px"]]) {
    const el = document.createElement("button"); el.textContent = label; el.style.cssText = css; const on = (e: Event) => { e.preventDefault(); sound.start(); down.add(code); tapped.add(code); }, off = () => down.delete(code);
    el.addEventListener("pointerdown", on); el.addEventListener("pointerup", off); el.addEventListener("pointercancel", off); el.addEventListener("pointerleave", off); box.append(el); }
}
// With a finger or a mouse, menus are pointed at.
canvas.addEventListener("pointerup", e => { const r = canvas.getBoundingClientRect(); game.point((e.clientX - r.left) / r.width * VW, (e.clientY - r.top) / r.height * VH); });
function fit() { const k = Math.min(innerWidth / VW, innerHeight / VH), d = devicePixelRatio || 1, whole = Math.floor(k * d) / d, s = whole >= k * 0.8 ? whole : k; canvas.style.width = `${VW * s}px`; canvas.style.height = `${VH * s}px`; }
addEventListener("resize", fit); fit(); canvas.focus();
let last = performance.now(), acc = 0;   // exactly 60 steps a second, whatever the screen does
function loop(now: number) {
  requestAnimationFrame(loop); acc += Math.min(100, now - last); last = now; if (acc < 1000 / 60 - 0.5) return;
  while (acc >= 1000 / 60 - 0.5) { const [a, b] = held(); game.tick(a, b); acc -= 1000 / 60; } acc = Math.max(0, acc);
  sound.tick(game.zone); const p = game.draw().p; for (let i = 0; i < p.length; i++) { const c = p[i]; out[i] = 0xff000000 | ((c & 255) << 16) | (c & 0xff00) | (c >> 16); } cx.putImageData(img, 0, 0);
}
requestAnimationFrame(loop); Object.assign(window, { twins: game });
