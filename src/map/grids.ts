import { FIELDS, type FieldId } from "@/lib/fields";

/** A global 1° grid in real units, laid out as sampleGrid() expects. */
export type Grid = Float32Array;

const MAX_GRIDS = 60;
const cache = new Map<string, Promise<Grid>>();

function remember(key: string, load: () => Promise<Grid>): Promise<Grid> {
  const known = cache.get(key);
  if (known) return known;
  const grid = load();
  cache.set(key, grid);
  // A failed download must not be remembered.
  grid.catch(() => cache.delete(key));
  if (cache.size > MAX_GRIDS) cache.delete(cache.keys().next().value!);
  return grid;
}

async function download(url: string): Promise<{ raw: Int16Array; headers: Headers }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `HTTP ${res.status}`);
  return { raw: new Int16Array(await res.arrayBuffer()), headers: res.headers };
}

export const modelGrid = (run: string, hour: number, id: FieldId) =>
  remember(`${id}/${run}/${hour}`, async () => {
    const { raw } = await download(`/api/field?id=${id}&run=${run}&hour=${hour}`);
    const { pack } = FIELDS[id];
    const base = id === "pressure" ? 1000 : 0; // Sent as hPa - 1000.
    return Float32Array.from(raw, (v) => v / pack + base);
  });

/** `stamp` changes when the caller wants a newer forecast. */
export const auroraGrid = (stamp: string) =>
  remember(`aurora/${stamp}`, async () => Float32Array.from((await download("/api/aurora")).raw, (v) => v / 100));
