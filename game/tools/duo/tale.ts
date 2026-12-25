// A part of the story as a strip: node tools/duo/tale.ts out.png fall [every] [cols]
import { draw, LENGTH, type Part } from "../../src/both/tale.ts"; import { Fb } from "../../src/gfx.ts"; import { png } from "../png.ts";
const [out, p, e = "30", c = "4"] = process.argv.slice(2), n = LENGTH[p as Part], every = +e, cols = +c, N = Math.ceil(n / every), o = new Fb(388 * cols, 220 * Math.ceil(N / cols)); let i = 0;
for (let t = 0; t < n; t++) { const f = new Fb(384, 216); if (t % every === every >> 1 || t % 4 === 0) draw(f, p as Part, t, [0, 0]); if (t % every === every >> 1) { o.blit(f, (i % cols) * 388, Math.floor(i / cols) * 220); i++; } } png(o, out, 1);
