// @ts-nocheck
/** Build the self-contained participant-outcomes page and copy it to docs/outcomes. */
import { buildSync } from "esbuild";
import { copyFileSync, existsSync, mkdirSync } from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, "dist");
mkdirSync(outDir, { recursive: true });

const result = buildSync({
  entryPoints: [path.join(here, "page.ts")],
  bundle: true,
  format: "iife",
  minify: true,
  outfile: path.join(outDir, "outcomes.js"),
  loader: { ".ts": "ts" },
  logLevel: "silent",
});
if (result.errors.length) {
  console.error(result.errors);
  process.exit(1);
}
copyFileSync(path.join(here, "index.html"), path.join(outDir, "index.html"));

const siteOutcomes = path.resolve(here, "..", "..", "..", "..", "outcomes");
if (existsSync(path.join(siteOutcomes, "..", "uni.css"))) {
  mkdirSync(siteOutcomes, { recursive: true });
  copyFileSync(
    path.join(outDir, "index.html"),
    path.join(siteOutcomes, "index.html"),
  );
  copyFileSync(
    path.join(outDir, "outcomes.js"),
    path.join(siteOutcomes, "outcomes.js"),
  );
  console.log(`built -> ${siteOutcomes}`);
} else {
  console.log(`built -> ${outDir} (website checkout not found)`);
}
