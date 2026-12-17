// Builds dist/ibf-check.mjs: ONE file with everything inlined, for a browser or a Worker. Run: npm run build
import { build } from "esbuild";
await build({ entryPoints: ["index.mjs"], bundle: true, format: "esm", platform: "neutral", target: "es2022", outfile: "dist/ibf-check.mjs", minify: false, legalComments: "inline", mainFields: ["module", "main"], conditions: ["import", "browser"] });
console.log("built dist/ibf-check.mjs");
