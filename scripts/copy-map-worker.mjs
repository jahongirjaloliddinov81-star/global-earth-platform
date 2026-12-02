// MapLibre runs its tile worker from its own files. Bundlers rename them and break the worker's relative import,
// so they are served unchanged from public/maplibre. Runs before dev and build.
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("public/maplibre", { recursive: true });
for (const file of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) {
  copyFileSync(`node_modules/maplibre-gl/dist/${file}`, `public/maplibre/${file}`);
}
