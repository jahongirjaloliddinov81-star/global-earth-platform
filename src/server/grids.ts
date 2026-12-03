import "server-only";
import { gzipSync } from "node:zlib";
import { DATASETS, type DatasetId } from "@/lib/datasets";
import { FIELD_START, FORECAST_HOURS, type FieldDef } from "@/lib/fields";
import type { GridHeader, Provenance } from "@/lib/types";
import { decodeGrib2, findIdx, parseIdx } from "./grib2";
import { cached, getJson, provenance, request, UpstreamError } from "./upstream";
import { HttpError } from "./http";

const HOUR = 3600_000;
const S3 = "https://noaa-gfs-bdp-pds.s3.amazonaws.com";

interface Grid { nx: number; ny: number; lon0: number; lat0: number; dLon: number; dLat: number; comps: Float32Array[] }

/**
 * Wire format: uint32 LE header length, JSON header padded to 4 bytes, then per component the int16 difference from the
 * previous cell, all high bytes first and then all low bytes. Neighbours are alike, so this gzips far smaller than raw values.
 */
export function encodeGrid(header: GridHeader, comps: Float32Array[]): Buffer {
  const json = Buffer.from(JSON.stringify(header));
  const padded = Math.ceil(json.length / 4) * 4;
  const n = comps[0].length;
  const out = Buffer.alloc(4 + padded + n * 2 * comps.length, 0x20);
  out.writeUInt32LE(padded, 0);
  json.copy(out, 4);
  comps.forEach((c, k) => {
    const base = 4 + padded + k * n * 2;
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const q = Math.round((c[i] - header.offset) / header.scale);
      const v = Number.isFinite(q) ? Math.max(-32767, Math.min(32767, q)) : -32768;
      const d = (v - prev) & 0xffff; // wraps, and the reader wraps back
      out[base + i] = d >> 8;
      out[base + n + i] = d & 0xff;
      prev = v;
    }
  });
  return out;
}

// ─── GFS ──────────────────────────────────────────────────────────────────

const stamp = (t: number) => new Date(t).toISOString().slice(0, 13).replace(/-/g, "").split("T") as [string, string];

function gfsUrl(cycle: number, fhour: number) {
  const [day, hh] = stamp(cycle);
  return `${S3}/gfs.${day}/${hh}/atmos/gfs.t${hh}z.pgrb2.0p50.f${String(fhour).padStart(3, "0")}`;
}

async function gfsIdx(cycle: number, fhour: number) {
  const url = gfsUrl(cycle, fhour) + ".idx";
  // "Not published yet" is remembered for five minutes so new runs are picked up soon after release.
  const miss = await cached("gfs", `idx:${cycle}:${fhour}`, async () => {
    try {
      return (await request("gfs", url)).toString("utf8");
    } catch (e) {
      if (e instanceof UpstreamError && e.status === 404) return null;
      throw e;
    }
  }, 300);
  return miss.value ? parseIdx(miss.value) : null;
}

/**
 * Map a wanted valid time to a model run. Past times use the run closest before them (so step 0 or 3,
 * an analysis or very short forecast); future times use the newest run that has published that step.
 */
export function gfsCandidates(valid: number, now: number): { cycle: number; fhour: number }[] {
  const newest = Math.floor((now - 3 * HOUR) / (6 * HOUR)) * 6 * HOUR;
  const first = Math.min(newest, Math.floor(valid / (6 * HOUR)) * 6 * HOUR);
  return [0, 1, 2, 3, 4].map((i) => {
    const cycle = first - i * 6 * HOUR;
    return { cycle, fhour: (valid - cycle) / HOUR };
  });
}

async function loadGfs(field: FieldDef, valid: number) {
  for (const { cycle, fhour } of gfsCandidates(valid, Date.now())) {
    const idx = await gfsIdx(cycle, fhour);
    if (!idx) continue;
    const lines = field.vars.map((v) => findIdx(idx, v, field.level!));
    if (lines.some((l) => !l)) continue;
    const loaded = await cached("gfs", `${field.id}:${cycle}:${fhour}`, async () => {
      const parts = await Promise.all(lines.map((l) =>
        request("gfs", gfsUrl(cycle, fhour), { headers: { range: `bytes=${l!.start}-${l!.end ?? ""}` }, timeoutMs: 30000, maxBytes: 5_000_000 })));
      const decoded = parts.map(decodeGrib2);
      const [mul, add] = field.from ?? [1, 0];
      const g = decoded[0];
      const comps = decoded.map((d) => d.values.map((v) => v * mul + add));
      return { nx: g.nx, ny: g.ny, lon0: g.lon0, lat0: g.lat0, dLon: g.dLon, dLat: g.dLat, comps } satisfies Grid;
    });
    const source = provenance("gfs", loaded, {
      observedAt: new Date(valid).toISOString(),
      publishedAt: new Date(cycle).toISOString(),
      historical: valid < Date.now() - 24 * HOUR,
      classification: fhour === 0 ? "MODELLED" : "FORECAST",
      note: fhour === 0 ? "Model analysis at run time" : `Forecast step +${fhour} h`,
    });
    return { grid: loaded.value, source };
  }
  throw new HttpError(404, "The model has no data published for that time.");
}

// ─── ERDDAP (DAP2 binary) ─────────────────────────────────────────────────

/** Read the arrays of a .dods reply made only of Grids. DAP2 sends each length twice, then XDR values. */
export function parseDods(b: Buffer): { shape: number[]; maps: Float64Array[]; values: Float64Array }[] {
  const mark = b.indexOf("Data:\n");
  if (mark < 0) throw new Error("DAP2: no data section");
  const dds = b.toString("latin1", 0, mark);
  let p = mark + 6;
  const read = (type: string, count: number) => {
    if (b.readUInt32BE(p) !== count) throw new Error("DAP2: length mismatch");
    p += 8;
    const size = type === "Float64" ? 8 : 4;
    const out = new Float64Array(count);
    for (let i = 0; i < count; i++, p += size) {
      out[i] = type === "Float64" ? b.readDoubleBE(p) : type === "Float32" ? b.readFloatBE(p) : b.readInt32BE(p);
    }
    return out;
  };
  return dds.split("GRID {").slice(1).map((block) => {
    const decls = [...block.split("}")[0].matchAll(/(Float64|Float32|Int32|Int16)\s+\w+((?:\[[^\]]+\])+);/g)];
    const arrays = decls.map((d) => {
      const shape = [...d[2].matchAll(/=\s*(\d+)/g)].map((m) => Number(m[1]));
      return { shape, values: read(d[1], shape.reduce((a, x) => a * x, 1)) };
    });
    return { shape: arrays[0].shape, values: arrays[0].values, maps: arrays.slice(1).map((a) => a.values) };
  });
}

const ERDDAP: Partial<Record<DatasetId, { base: string; slice: string; valid: [number, number]; hourly?: true }>> = {
  currents: { base: "https://coastwatch.noaa.gov/erddap/griddap/noaacwBLENDEDNRTcurrentsDaily", slice: "[0:2:719][0:2:1439]", valid: [-10, 10] },
  sst: { base: "https://coastwatch.noaa.gov/erddap/griddap/noaacrwsstDaily", slice: "[0:10:3599][0:10:7199]", valid: [-5, 45] },
  sstanom: { base: "https://coastwatch.pfeg.noaa.gov/erddap/griddap/ncdcOisst21NrtAgg", slice: "[0][0:2:719][0:2:1439]", valid: [-9.98, 20] },
  waves: { base: "https://coastwatch.pfeg.noaa.gov/erddap/griddap/NWW3_Global_Best", slice: "[0][0:1:310][0:1:719]", valid: [0, 40], hourly: true },
};

async function loadErddap(field: FieldDef, valid: number) {
  const src = ERDDAP[field.dataset]!;
  // Anything from the last few days means "the newest day published"; asking for a missing future day is an error in ERDDAP.
  const recent = !src.hourly && valid > Date.now() - 6 * 24 * HOUR;
  const iso = new Date(snap3h(valid)).toISOString().slice(0, 19) + "Z";
  const when = recent ? "(last)" : src.hourly ? `(${iso})` : `(${new Date(valid).toISOString().slice(0, 10)}T12:00:00Z)`;
  const loaded = await cached(field.dataset, `${field.id}:${when}`, async () => {
    const q = field.vars.map((v) => `${v}[${when}]${src.slice}`).join(",");
    // ERDDAP answers 404 for a time outside the dataset.
    const body = await request(field.dataset, `${src.base}.dods?${q.replace(/[[\]()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`, { timeoutMs: 45000, retries: 1 }).catch((e) => {
      throw e instanceof UpstreamError && e.status === 404 ? new HttpError(404, `${DATASETS[field.dataset].name} has no data for that time.`) : e;
    });
    const arrays = parseDods(body);
    const ny = arrays[0].shape.at(-2)!;
    const nx = arrays[0].shape.at(-1)!;
    const lat = arrays[0].maps.at(-2)!;
    const lon = arrays[0].maps.at(-1)!;
    const flip = lat[0] < lat[1];
    const comps = arrays.map((a) => {
      const out = new Float32Array(nx * ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const v = a.values[(flip ? ny - 1 - j : j) * nx + i];
        out[j * nx + i] = v >= src.valid[0] && v <= src.valid[1] ? v : Number.NaN; // fill values differ per dataset and arrive already scaled
      }
      return out;
    });
    return {
      grid: { nx, ny, lon0: lon[0], lat0: flip ? lat[ny - 1] : lat[0], dLon: lon[1] - lon[0], dLat: -Math.abs(lat[1] - lat[0]), comps } satisfies Grid,
      time: new Date(arrays[0].maps[0][0] * 1000).toISOString(),
    };
  });
  const source = provenance(field.dataset, loaded, {
    observedAt: loaded.value.time,
    historical: src.hourly ? valid < Date.now() - 24 * HOUR : !recent,
    note: recent ? "Newest day published" : undefined,
  });
  return { grid: loaded.value.grid, source };
}

// ─── Aurora ───────────────────────────────────────────────────────────────

async function loadAurora() {
  const loaded = await cached("aurora", "latest", async () => {
    const j = await getJson<{ "Observation Time": string; "Forecast Time": string; coordinates: [number, number, number][] }>(
      "aurora", "https://services.swpc.noaa.gov/json/ovation_aurora_latest.json");
    const v = new Float32Array(360 * 181).fill(Number.NaN);
    for (const [lon, lat, p] of j.coordinates) v[(90 - lat) * 360 + (lon % 360)] = p;
    return {
      grid: { nx: 360, ny: 181, lon0: 0, lat0: 90, dLon: 1, dLat: -1, comps: [v] } satisfies Grid,
      observed: j["Observation Time"], forecast: j["Forecast Time"],
    };
  });
  return {
    grid: loaded.value.grid as Grid,
    source: provenance("aurora", loaded, { observedAt: loaded.value.forecast, publishedAt: loaded.value.observed }),
  };
}

// ─── Public ───────────────────────────────────────────────────────────────

/** Round to the model's 3-hour step. */
export const snap3h = (t: number) => Math.round(t / (3 * HOUR)) * 3 * HOUR;

/** Every second row and column: a quarter of the data, with real values at the points it keeps. */
export function halve(g: Grid): Grid {
  const nx = g.nx >> 1, ny = (g.ny + 1) >> 1;
  return { ...g, nx, ny, dLon: g.dLon * 2, dLat: g.dLat * 2, comps: g.comps.map((c) => Float32Array.from({ length: nx * ny }, (_, i) => c[Math.floor(i / nx) * 2 * g.nx + (i % nx) * 2])) };
}

export async function loadField(field: FieldDef, time: number, low = false): Promise<{ body: Buffer; source: Provenance }> {
  const start = FIELD_START[field.dataset];
  if (start && time < Date.parse(start)) throw new HttpError(404, `${DATASETS[field.dataset].name} starts on ${start}.`);
  if (time > Date.now() + FORECAST_HOURS * HOUR) throw new HttpError(404, "That is beyond the 10-day forecast range.");
  const { grid: full, source } =
    field.dataset === "aurora" ? await loadAurora()
      : field.dataset in ERDDAP ? await loadErddap(field, time)
        : await loadGfs(field, snap3h(time));
  const grid = low && full.nx % 2 === 0 ? halve(full) : full;
  const header: GridHeader = {
    field: field.id, nx: grid.nx, ny: grid.ny, lon0: grid.lon0, lat0: grid.lat0, dLon: grid.dLon, dLat: grid.dLat,
    components: grid.comps.length as 1 | 2, scale: field.scale, offset: field.offset ?? 0, unit: field.unit, source,
  };
  return { body: gzipSync(encodeGrid(header, grid.comps), { level: 7 }), source };
}
