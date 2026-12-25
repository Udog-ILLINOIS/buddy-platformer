// A room as the player sees it, or a strip of moments from a run.
import { World, type Level } from "../../src/sim.ts"; import { Scene, VW, VH } from "../../src/scene.ts"; import { Fb } from "../../src/gfx.ts"; import { png } from "../png.ts"; 
export function strip(l: Level, keys: number[], out: string, n = 6, cols = 3) {
  const sc = new Scene(); sc.chatty = false; const w = new World(l); sc.enter(w); const every = Math.max(1, Math.floor(keys.length / (n - 1))), pics: Fb[] = [];
  const snap = () => { const f = new Fb(VW, VH); f.copy(sc.draw()); pics.push(f); }; sc.tick(); snap();
  for (let i = 0; i < keys.length && w.failed < 0 && !w.done; i++) { w.step(keys[i]); sc.tick(); if ((i + 1) % every === 0 && pics.length < n) snap(); }
  while (pics.length < n && pics.length % cols) snap();
  const R = Math.ceil(pics.length / cols), o = new Fb(VW * cols + (cols - 1) * 4, VH * R + (R - 1) * 4, 0xffffff); pics.forEach((p, i) => o.blit(p, (i % cols) * (VW + 4), Math.floor(i / cols) * (VH + 4))); png(o, out, 1);
}
