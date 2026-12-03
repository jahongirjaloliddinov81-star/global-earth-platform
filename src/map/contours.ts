import { contours } from "d3-contour";
import type { Feature, FeatureCollection, LineString, Point } from "geojson";
import type { DecodedGrid } from "@/lib/grid";

/** Average onto a coarser grid and smooth once: isobars should show weather systems, not cell noise. */
function coarsen(g: DecodedGrid, f: number) {
  const { nx, ny } = g.header;
  const w = nx / f, h = Math.floor((ny - 1) / f) + 1;
  const src = g.data[0];
  const a = new Float64Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let s = 0, n = 0;
    for (let dj = -f; dj <= f; dj++) for (let di = -f; di <= f; di++) {
      const v = src[Math.max(0, Math.min(ny - 1, j * f + dj)) * nx + ((i * f + di + nx) % nx)];
      if (!Number.isNaN(v)) { s += v; n++; }
    }
    a[j * w + i] = n ? s / n : Number.NaN;
  }
  return { a, w, h };
}

export function isolines(g: DecodedGrid, interval: number): FeatureCollection<LineString> {
  const f = 2;
  const { a, w, h } = coarsen(g, f);
  // Repeat the first column so lines close across the seam of the grid.
  const W = w + 1;
  const v = new Array<number>(W * h);
  let min = Infinity, max = -Infinity;
  for (let j = 0; j < h; j++) for (let i = 0; i < W; i++) {
    const x = a[j * w + (i % w)];
    v[j * W + i] = x;
    if (x < min) min = x;
    if (x > max) max = x;
  }
  const levels: number[] = [];
  for (let l = Math.ceil(min / interval) * interval; l <= max; l += interval) levels.push(l);
  const { lon0, lat0, dLon, dLat } = g.header;
  // d3-contour puts the value of cell i at i + 0.5.
  const toLon = (x: number) => lon0 + (x - 0.5) * dLon * f;
  const toLat = (y: number) => lat0 + (y - 0.5) * dLat * f;
  const edge = (p: number[]) => p[0] <= 0.5 || p[0] >= W - 0.5 || p[1] <= 0.5 || p[1] >= h - 0.5;
  const features: Feature<LineString>[] = [];
  for (const c of contours().size([W, h]).thresholds(levels)(v)) {
    for (const poly of c.coordinates) for (const ring of poly) {
      // Polygons close along the grid border; those pieces are not isolines, so cut them out.
      let run: number[][] = [];
      const flush = () => {
        if (run.length > 4) {
          // Keep each line continuous in longitude; the grid runs 0 to 360.
          const shift = toLon(run[0][0]) > 180 ? -360 : 0;
          features.push({ type: "Feature", properties: { value: c.value, major: c.value % (interval * 5) === 0 }, geometry: { type: "LineString", coordinates: run.map((p) => [toLon(p[0]) + shift, toLat(p[1])]) } });
        }
        run = [];
      };
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i], q = ring[i + 1];
        run.push(p);
        if (!q || (edge(p) && edge(q))) flush();
      }
    }
  }
  return { type: "FeatureCollection", features };
}

/** Pressure centres: the strict extreme within about 9°, standing out from its surroundings by at least 3 hPa. */
export function pressureCentres(g: DecodedGrid): FeatureCollection<Point> {
  const f = 4; // 2° cells
  const { a, w, h } = coarsen(g, f);
  const { lon0, lat0, dLon, dLat } = g.header;
  const features: Feature<Point>[] = [];
  for (let j = 5; j < h - 5; j++) {
    const lat = lat0 + j * dLat * f;
    // Meridians converge, so widen the window in columns to keep it roughly round.
    const rx = Math.min(w >> 2, Math.round(4 / Math.max(0.2, Math.cos((lat * Math.PI) / 180))));
    for (let i = 0; i < w; i++) {
      const v = a[j * w + i];
      let hi = true, lo = true, sum = 0, n = 0;
      for (let dj = -4; dj <= 4 && (hi || lo); dj++) for (let di = -rx; di <= rx; di++) {
        if (!di && !dj) continue;
        const o = a[(j + dj) * w + ((i + di + w) % w)];
        if (o >= v) hi = false;
        if (o <= v) lo = false;
        sum += o; n++;
      }
      if ((hi || lo) && Math.abs(v - sum / n) >= 3) {
        const lon = lon0 + i * dLon * f;
        features.push({ type: "Feature", properties: { kind: hi ? "H" : "L", value: Math.round(v) }, geometry: { type: "Point", coordinates: [lon > 180 ? lon - 360 : lon, lat] } });
      }
    }
  }
  return { type: "FeatureCollection", features };
}
