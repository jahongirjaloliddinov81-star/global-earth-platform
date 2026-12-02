import { addProtocol } from "maplibre-gl";
import { lookupTable, RAMPS } from "@/lib/color";
import { sampleGrid } from "@/lib/fields";
import { layerById, type SurfaceLayer } from "@/lib/layers";
import { auroraGrid, modelGrid, type Grid } from "./grids";

const SIZE = 256;

/** Address of the drawn tiles for a layer at one model time. `stamp` is the model run, or the aurora refresh time. */
export const fieldTiles = (layer: SurfaceLayer, stamp: string, hour: number) =>
  `field://${layer.id}/${stamp}/${hour}/{z}/{x}/{y}`;

async function gridsFor(layer: SurfaceLayer, stamp: string, hour: number): Promise<[Grid] | [Grid, Grid]> {
  if (layer.type === "aurora") return [await auroraGrid(stamp)];
  if (layer.type !== "field") throw new Error(`${layer.id} is not drawn from a grid`);
  const [a, b] = layer.fields;
  return b ? Promise.all([modelGrid(stamp, hour, a), modelGrid(stamp, hour, b)]) : [await modelGrid(stamp, hour, a)];
}

async function drawTile(url: string): Promise<ImageBitmap> {
  const [id, stamp, hour, z, x, y] = url.slice("field://".length).split("/");
  const layer = layerById(id);
  if (!layer || layer.type === "imagery") throw new Error(`Unknown field layer ${id}`);
  const [a, b] = await gridsFor(layer, stamp, Number(hour));
  const { table, min, step, last } = lookupTable(RAMPS[layer.ramp]);
  const contour = layer.type === "field" ? layer.contour : undefined;
  const world = 2 ** Number(z);

  // One extra row and column, so contour lines join across tile edges.
  const n = SIZE + 1;
  const values = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (Number(y) + (j + 0.5) / SIZE)) / world))) * (180 / Math.PI);
    for (let i = 0; i < n; i++) {
      const lon = ((Number(x) + (i + 0.5) / SIZE) / world) * 360 - 180;
      const value = sampleGrid(a, lat, lon);
      // Interpolate the wind components, never the speed: opposite winds must cancel out.
      values[j * n + i] = b ? Math.hypot(value, sampleGrid(b, lat, lon)) : value;
    }
  }

  const image = new ImageData(SIZE, SIZE);
  for (let j = 0; j < SIZE; j++) {
    for (let i = 0; i < SIZE; i++) {
      const value = values[j * n + i];
      const color = Math.max(0, Math.min(last, Math.round((value - min) * step))) * 4;
      const at = (j * SIZE + i) * 4;
      image.data.set(table.subarray(color, color + 4), at);
      if (contour) {
        const band = Math.floor(value / contour);
        if (band !== Math.floor(values[j * n + i + 1] / contour) || band !== Math.floor(values[(j + 1) * n + i] / contour)) {
          image.data.set([12, 23, 38, 255], at);
        }
      }
    }
  }
  return createImageBitmap(image);
}

let registered = false;
export function registerFieldTiles() {
  if (registered) return;
  registered = true;
  addProtocol("field", async ({ url }) => ({ data: await drawTile(url) }));
}
