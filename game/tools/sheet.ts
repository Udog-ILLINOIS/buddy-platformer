import { Fb, text } from "../src/gfx.ts";
import { hero, type Pose } from "../src/hero.ts";
import { png } from "./png.ts";
const base: Pose = { who: 0, move: "stand", step: 0, arm: "none", wig: 0, blink: false, look: 0, breath: 0, glad: false };
const list: Partial<Pose>[] = [{}, { breath: 1 }, { blink: true }, ...[0, 1, 2, 3, 4, 5].map(step => ({ move: "walk" as const, step })), { move: "up" }, { move: "down" }, { move: "sit" }, { arm: "wave" }, { arm: "wave", wig: 1, glad: true }, { arm: "hold" }, { arm: "throw" }];
const fb = new Fb(list.length * 26, 70, 0x3b4a4a);
[0, 1].forEach(who => list.forEach((p, i) => fb.blit(hero({ ...base, ...p, who: who as 0 | 1 }), i * 26, 4 + who * 28)));
text(fb, "THE QUICK BROWN FOX JUMPS OVER A LAZY DOG 0123456789 ?!", 4, 62, 0xffffff);
png(fb, "shots/heroes.png", 4);
