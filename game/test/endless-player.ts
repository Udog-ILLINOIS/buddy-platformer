// The solver's player, with one more word for the night climb: "*" = go and touch the firefly.
import { Player, search } from "./solver.ts";
import { T } from "../src/sim.ts";
export class Climber extends Player {
  play(script: string) {
    for (const s of script.trim().split(/\s+/)) {
      if (this.w.done) break;
      if (s === ".") { this.until(w => w.done || (w.mode !== "go" && w.bud.ground && !w.budDead && w.bud.vx === 0)); if (!this.w.done) this.idle(4); continue; }
      if (s !== "*") { super.play(s); continue; }
      const r = this.w.level.map.findIndex(m => m.includes("f")), c = this.w.level.map[r].indexOf("f");
      const p = search(this.w, w => w.got, c * T + 8, r * T + 14, 60000); if (!p) throw new Error(`${this.w.level.id}: can't reach the firefly (${this.where()})`);
      for (const a of p) this.press(a); this.press(0); this.until(w => w.man.ground);
    }
    return this;
  }
}
