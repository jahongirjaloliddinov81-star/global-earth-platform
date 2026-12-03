// MapLibre 6 loads its worker as a separate ES module that imports a sibling file, which bundlers cannot inline.
// Serve both from our own origin. Runs before dev and build.
import fs from "node:fs";
fs.mkdirSync("public/vendor/maplibre", { recursive: true });
for (const f of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) fs.copyFileSync(`node_modules/maplibre-gl/dist/${f}`, `public/vendor/maplibre/${f}`);
