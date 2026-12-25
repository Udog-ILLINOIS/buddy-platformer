// At most three heavy jobs at once on this computer, and always behind whatever the person is doing.
import { mkdirSync, rmdirSync, writeFileSync, readFileSync, rmSync } from "node:fs"; import { setPriority } from "node:os"; import { setTimeout as nap } from "node:timers/promises";
const DIR = "/private/tmp/claude-501/twins-slots", N = 3;
export async function slot() {
  setPriority(19); mkdirSync(DIR, { recursive: true });
  for (;;) { for (let i = 0; i < N; i++) { const d = `${DIR}/${i}`; try { mkdirSync(d); writeFileSync(d + "/pid", `${process.pid}`); const free = () => { try { rmSync(d + "/pid"); rmdirSync(d); } catch { /* gone */ } }; process.on("exit", free); for (const s of ["SIGTERM", "SIGINT", "SIGALRM"] as const) process.on(s, () => process.exit(1)); return; }
      catch { try { const p = +readFileSync(d + "/pid", "utf8"); try { process.kill(p, 0); } catch { rmSync(d + "/pid"); rmdirSync(d); } } catch { /* being made */ } } }
    await nap(200 + Math.random() * 300); }
}
