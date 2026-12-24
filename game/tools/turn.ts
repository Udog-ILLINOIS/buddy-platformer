// node tools/turn.ts: the two puppets from all sides and in a few poses, to look at.
import { R3 } from "../src/cine/r3.ts";
import { Actor, REST, type Pose3 } from "../src/cine/actor.ts";
import { Fb } from "../src/gfx.ts";
import { png } from "./png.ts";
const W = 96, H = 108, poses: Partial<Pose3>[] = [{}, { yaw: 0.6 }, { yaw: 1.57 }, { yaw: 2.4 }, { yaw: 3.14 }, { yaw: 0.5, R: [0.12, 0.33, 0.08], mouth: "smile", hr: 0.12 }, { yaw: 1.2, fL: [0.09, 0, 0.2], fR: [0.09, 0.05, -0.2], tR: 0.6, lean: 0.12, L: [0.05, -0.28, -0.15], R: [0.05, -0.28, 0.18] }, { yaw: -0.5, hip: 0.2, fL: [0.11, 0, 0.3], fR: [0.11, 0, 0.3], mouth: "grin", open: 0.1, brow: 1 }, { yaw: 0.3, hr: -0.3, brow: -1, mouth: "sad", ly: -1 }];
const out = new Fb(W * poses.length, H * 3, 0x39485a);
[0, 1, 1].forEach((who, row) => poses.forEach((p, i) => {
  const r = new R3(W, H), a = new Actor(who as 0 | 1, row === 2 ? 1 : 0), f = new Fb(W, H, row === 2 ? 0x8a6a6a : 0x39485a), d = row === 2 ? 3.2 : 4.6;
  r.aim({ from: [0, 1.0, d], to: [0, row === 2 ? 0.95 : 0.72, 0], fov: 24 }); r.begin({ key: [-0.5, 0.9, 0.7], keyC: 0xffffff, keyK: 0.85, amb: 0.42, shade: 0x241a3a, lights: [] }, [0, 0.6, 0], 1.6);
  const g = { c: 0x6a7a8a, group: 99, line: false }; r.quad([-3, 0, 3], [3, 0, 3], [3, 0, -3], [-3, 0, -3], g);
  a.set({ ...REST, ...p }, 0); a.draw(r); r.shade(f, 0x2c1a28); a.face(r, f); out.blit(f, i * W, row * H);
}));
png(out, "shots/puppets.png", 2);
