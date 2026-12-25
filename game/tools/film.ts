// node tools/film.ts <intro|halfway|night|ending> [--sheet=N pictures per shot] [--shot=name] [--at=t,t..] [--mp4]
import { spawn } from "node:child_process";
import { Film, FW, FH } from "../src/cine/film.ts";
import { FILMS } from "../src/cine/films.ts";
import { Fb } from "../src/gfx.ts";
import { png } from "./png.ts";
const arg = (k: string) => process.argv.find(a => a.startsWith(`--${k}`))?.split("=")[1] ?? (process.argv.includes(`--${k}`) ? "1" : ""), name = process.argv[2] as keyof typeof FILMS, all = FILMS[name];
const only = arg("shot"), shots = only ? all.filter(s => only.split(",").includes(s.name)) : all, f = new Film(shots, name), t0 = performance.now();
if (arg("mp4")) {
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${FW}x${FH}`, "-r", "30", "-i", "-", "-vf", "scale=1152:648:flags=neighbor", "-pix_fmt", "yuv420p", `shots/${name}.mp4`]);
  while (!f.done) { const p = f.draw().p, b = Buffer.alloc(p.length * 3); for (let i = 0; i < p.length; i++) { b[i * 3] = p[i] >> 16; b[i * 3 + 1] = (p[i] >> 8) & 255; b[i * 3 + 2] = p[i] & 255; } if (!ff.stdin.write(b)) await new Promise(r => ff.stdin.once("drain", r)); f.tick(); f.tick(); }
  ff.stdin.end(); await new Promise(r => ff.on("close", r)); console.log(`shots/${name}.mp4`, `${(f.length / 60).toFixed(1)}s of film, ${((performance.now() - t0) / f.length * 2).toFixed(1)}ms a picture`);
} else {
  const n = +(arg("sheet") || 4), ats = arg("at") ? arg("at").split(",").map(Number) : null, pics: Fb[] = [];
  const want = shots.flatMap((s, i) => { const a = i ? f.ends[i - 1] : 0; return (ats ?? Array.from({ length: n }, (_, q) => (q + 0.5) / n * s.dur)).map(t => a + Math.round(t * 60)); });
  for (let k = 0; k <= Math.max(...want) && !f.done; k++) { if (want.includes(k)) { const c = new Fb(FW, FH, 0); c.copy(f.draw()); pics.push(c); } f.tick(); }
  const cols = Math.min(4, ats ? Math.min(3, ats.length) : n), out = new Fb(cols * (FW + 4), Math.ceil(pics.length / cols) * (FH + 4), 0xff00ff); pics.forEach((p, i) => out.blit(p, (i % cols) * (FW + 4), Math.floor(i / cols) * (FH + 4))); png(out, `shots/${name}${only ? `-${only}` : ""}.png`, 1); console.log(pics.length, "pictures", (performance.now() - t0).toFixed(0), "ms");
}
