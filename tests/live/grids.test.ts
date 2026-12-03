import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { FIELD } from "@/lib/fields";
import { decodeGrid, sampleGrid } from "@/lib/grid";
import { loadField, snap3h } from "@/server/grids";

const POINTS = [[41.5, 69.5], [0, -30], [-33.5, 18.5], [71, -156.5], [-75, 120], [20, 90], [51.5, 0], [35.5, 139.5]];
const grid = async (id: string, t: number) => decodeGrid(new Uint8Array(gunzipSync((await loadField(FIELD[id]!, t)).body)).buffer);

describe("GFS grids against Open-Meteo's independent decode of the same model", () => {
  it("matches temperature, wind and pressure", async () => {
    const t = snap3h(Date.now() + 12 * 3600_000);
    const iso = new Date(t).toISOString().slice(0, 13) + ":00";
    const [T, W, P] = await Promise.all(["temperature", "wind", "pressure"].map((f) => grid(f, t)));
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${POINTS.map((p) => p[0])}&longitude=${POINTS.map((p) => p[1])}` +
      `&hourly=temperature_2m,wind_speed_10m,wind_direction_10m,pressure_msl&models=gfs_global&wind_speed_unit=ms&cell_selection=nearest&elevation=${POINTS.map(() => "nan")}&start_hour=${iso}&end_hour=${iso}`;
    const om = await (await fetch(url)).json();
    const dT: number[] = [], dU: number[] = [], dP: number[] = [];
    POINTS.forEach(([lat, lon], i) => {
      const h = om[i].hourly, d = (h.wind_direction_10m[0] * Math.PI) / 180;
      const [u, v] = sampleGrid(W, lat, lon)!;
      dT.push(Math.abs(sampleGrid(T, lat, lon)![0] - h.temperature_2m[0]));
      dU.push(Math.hypot(u + h.wind_speed_10m[0] * Math.sin(d), v + h.wind_speed_10m[0] * Math.cos(d)));
      dP.push(Math.abs(sampleGrid(P, lat, lon)![0] - h.pressure_msl[0]));
    });
    console.log("GFS", T.header.source, { dT, dU, dP });
    const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
    expect(median(dT)).toBeLessThan(1.5);
    expect(median(dU)).toBeLessThan(1.5);
    expect(median(dP)).toBeLessThan(1);
  });

  it("loads every field with physically possible values", async () => {
    for (const f of Object.values(FIELD)) {
      const g = await grid(f!.id, Date.now());
      let min = Infinity, max = -Infinity, n = 0;
      for (const v of g.data[0]) if (!Number.isNaN(v)) { min = Math.min(min, v); max = Math.max(max, v); n++; }
      console.log(f!.id.padEnd(14), g.header.nx, g.header.ny, "min", min.toFixed(2), "max", max.toFixed(2), f!.unit, "coverage", ((100 * n) / g.data[0].length).toFixed(0) + "%", g.header.source.observedAt, g.header.source.status);
      expect(n).toBeGreaterThan(1000);
      // The global extreme must use the field's range: this is what catches clipped or mis-scaled decoding.
      const floor: Record<string, number> = { waves: 4, temperature: 25, wind: 12, pressure: 1025, wind250: 45, sst: 27, snowdepth: 0.5 };
      if (floor[f!.id]) expect(max, f!.id).toBeGreaterThan(floor[f!.id]);
    }
  });

  it("serves an archived day from the GFS bucket", async () => {
    const g = await grid("wind", Date.parse("2022-09-28T12:00:00Z")); // Hurricane Ian nearing Florida
    let best = 0;
    for (let lat = 24; lat <= 29; lat += 0.5) for (let lon = -85; lon <= -80; lon += 0.5) best = Math.max(best, Math.hypot(...(sampleGrid(g, lat, lon) as [number, number])));
    console.log("Ian max wind m/s", best, g.header.source);
    expect(best).toBeGreaterThan(25);
    expect(g.header.source.status).toBe("HISTORICAL");
  });
});
