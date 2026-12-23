import { build, context } from "esbuild";
import { cpSync, rmSync } from "node:fs";
const serve = process.argv.includes("--serve");
rmSync("dist", { recursive: true, force: true }); cpSync("public", "dist", { recursive: true });
const o = { entryPoints: ["src/main.ts"], bundle: true, outfile: "dist/game.js", target: "es2020", minify: !serve, sourcemap: serve };
if (serve) { const c = await context(o); await c.watch(); const { port } = await c.serve({ servedir: "dist", host: "127.0.0.1", port: 5180 }); console.log(`http://localhost:${port}`); }
else { await build(o); console.log("built dist/"); }
