import type { GridHeader } from "./types";

export interface DecodedGrid { header: GridHeader; data: Float32Array[] }

/** Reverse of encodeGrid on the server. Missing cells become NaN. */
export function decodeGrid(buf: ArrayBuffer): DecodedGrid {
  const len = new DataView(buf).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as GridHeader;
  const n = header.nx * header.ny;
  const raw = new Uint8Array(buf, 4 + len);
  const data = Array.from({ length: header.components }, (_, k) => {
    const out = new Float32Array(n);
    const base = k * n * 2;
    let q = 0;
    for (let i = 0; i < n; i++) {
      q = ((q + ((raw[base + i] << 8) | raw[base + n + i])) << 16) >> 16; // running sum in int16
      out[i] = q === -32768 ? Number.NaN : q * header.scale + header.offset;
    }
    return out;
  });
  return { header, data };
}

/** Bilinear sample, wrapping in longitude. Returns null if any contributing cell is missing. */
export function sampleGrid(g: DecodedGrid, lat: number, lon: number): number[] | null {
  const { nx, ny, lon0, lat0, dLon, dLat } = g.header;
  const x = ((((lon - lon0) / dLon) % nx) + nx) % nx;
  const row = (lat - lat0) / dLat;
  if (row < -1 || row > ny) return null; // outside the dataset; within one cell of the edge is clamped to cover the poles
  const y = Math.max(0, Math.min(ny - 1, row));
  const i = Math.floor(x) % nx, j = Math.min(ny - 2, Math.floor(y));
  const fx = x - Math.floor(x), fy = y - j, i1 = (i + 1) % nx;
  const out: number[] = [];
  for (const d of g.data) {
    // A missing neighbour with no weight must not blank a point that lies exactly on the grid.
    const part = (k: number, w: number) => (w ? d[k] * w : 0);
    const v = part(j * nx + i, (1 - fx) * (1 - fy)) + part(j * nx + i1, fx * (1 - fy)) + part((j + 1) * nx + i, (1 - fx) * fy) + part((j + 1) * nx + i1, fx * fy);
    if (Number.isNaN(v)) return null;
    out.push(v);
  }
  return out;
}
