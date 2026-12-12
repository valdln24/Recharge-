// Assemble worker/gains.js (qui lit public/pricing.json) puis lance les tests
import { build } from "esbuild";
import { join } from "node:path"; import { mkdirSync } from "node:fs";
mkdirSync("node_modules/.cache", { recursive: true }); const out = join(process.cwd(), "node_modules/.cache/recharge-gains-test.mjs");
await build({ entryPoints: [new URL("./gains.test.mjs", import.meta.url).pathname], bundle: true, platform: "node", format: "esm", outfile: out, external: ["node:*"], logLevel: "error" });
await import(out);
