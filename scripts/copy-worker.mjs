// The map engine and its worker are loaded by src/map/engine.ts, not bundled. These copies are the fallback when the public
// CDN is slow or unreachable. Runs before dev and build.
import fs from "node:fs";
fs.mkdirSync("public/vendor/maplibre", { recursive: true });
for (const f of ["maplibre-gl.mjs", "maplibre-gl-worker.mjs"]) fs.copyFileSync(`node_modules/maplibre-gl/dist/${f}`, `public/vendor/maplibre/${f}`);
