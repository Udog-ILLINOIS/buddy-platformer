import { build, context } from "esbuild";
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
const serve = process.argv.includes("--serve");
rmSync("dist", { recursive: true, force: true }); cpSync("public", "dist", { recursive: true });
const o = { entryPoints: ["src/main.ts"], bundle: true, outfile: "dist/game.js", target: "es2020", minify: !serve, sourcemap: serve, define: { BUILT: JSON.stringify(new Date().toLocaleString("sv").slice(0, 16)) } };
if (serve) { const c = await context(o); await c.watch(); const { port } = await c.serve({ servedir: "dist", host: "127.0.0.1", port: 5180 }); console.log(`http://localhost:${port}`); }
else {
  await build(o); console.log("built dist/");
  if (process.argv.includes("--one")) {   // everything in one page, to hand to a friend
    const js = readFileSync("dist/game.js", "utf8").replace(/<\/script/gi, "<\\/script"), page = readFileSync("dist/index.html", "utf8"), tag = '<script src="game.js"></script>';
    if (!page.includes(tag)) throw new Error(`index.html has no ${tag}`);
    writeFileSync("dist/twins.html", page.replace(tag, () => `<script>${js}</script>`)); const one = readFileSync("dist/twins.html", "utf8"); writeFileSync("dist/films.html", one.replace("<script>", () => "<script>window.FILMS=true;</script><script>")); console.log("built dist/twins.html and dist/films.html");   // the films alone, to look at
  }
}
