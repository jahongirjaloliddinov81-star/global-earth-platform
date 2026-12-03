/**
 * Minimal GRIB2 reader for single-field messages on regular lat/lon grids.
 * Supports data templates 5.0 (simple) and 5.2/5.3 (complex, with spatial differencing), which is
 * everything NCEP uses for the GFS atmosphere fields served here.
 */
export interface GribField {
  nx: number;
  ny: number;
  lat0: number;
  lon0: number;
  dLat: number;
  dLon: number;
  /** Row-major from (lat0, lon0). Missing points are NaN. */
  values: Float32Array;
}

/** GRIB integers are sign-magnitude, not two's complement. */
function signed(b: Buffer, o: number, n: number) {
  let v = b[o] & 0x7f;
  for (let i = 1; i < n; i++) v = v * 256 + b[o + i];
  return b[o] & 0x80 ? -v : v;
}

class Bits {
  private bit = 0;
  constructor(private b: Buffer, private byte: number) {}
  read(n: number): number {
    let v = 0;
    while (n > 0) {
      const free = 8 - this.bit;
      const take = Math.min(free, n);
      v = v * (1 << take) + ((this.b[this.byte] >> (free - take)) & ((1 << take) - 1));
      this.bit += take;
      n -= take;
      if (this.bit === 8) { this.bit = 0; this.byte++; }
    }
    return v;
  }
  align() { if (this.bit) { this.bit = 0; this.byte++; } }
}

const MISSING = Number.NaN;

function unpackComplex(b: Buffer, s5: number, s7: number, n: number, template: number): Float64Array {
  const bits = b[s5 + 19];
  const missing = b[s5 + 22];
  const groups = b.readUInt32BE(s5 + 31);
  const widthRef = b[s5 + 35];
  const widthBits = b[s5 + 36];
  const lenRef = b.readUInt32BE(s5 + 37);
  const lenInc = b[s5 + 41];
  const lastLen = b.readUInt32BE(s5 + 42);
  const lenBits = b[s5 + 46];
  const order = template === 3 ? b[s5 + 47] : 0;
  const extra = template === 3 ? b[s5 + 48] : 0;

  let p = s7 + 5;
  const first: number[] = [];
  for (let i = 0; i < order; i++, p += extra) first.push(signed(b, p, extra));
  const minDiff = order ? signed(b, p, extra) : 0;
  if (order) p += extra;

  const r = new Bits(b, p);
  const refs = Array.from({ length: groups }, () => r.read(bits)); r.align();
  const widths = Array.from({ length: groups }, () => widthRef + r.read(widthBits)); r.align();
  const lens = Array.from({ length: groups }, () => lenRef + lenInc * r.read(lenBits)); r.align();
  lens[groups - 1] = lastLen;

  const out = new Float64Array(n);
  let k = 0;
  for (let gi = 0; gi < groups; gi++) {
    const w = widths[gi];
    // All-ones marks a missing point (and all-ones minus one a secondary missing point).
    const top = 2 ** (w || bits) - 1;
    for (let j = 0; j < lens[gi] && k < n; j++) {
      const x = w ? r.read(w) : 0;
      const probe = w ? x : refs[gi];
      const gone = missing > 0 && (probe === top || (missing === 2 && probe === top - 1));
      out[k++] = gone ? MISSING : refs[gi] + x;
    }
  }
  if (k !== n) throw new Error(`GRIB2: unpacked ${k} of ${n} points`);

  if (order) {
    let seen = 0, a = 0, c = 0; // previous value, value before that
    for (let i = 0; i < n; i++) {
      if (Number.isNaN(out[i])) continue;
      if (seen < order) out[i] = first[seen];
      else out[i] = out[i] + minDiff + (order === 1 ? a : 2 * a - c);
      c = a; a = out[i]; seen++;
    }
  }
  return out;
}

export function decodeGrib2(b: Buffer): GribField {
  if (b.toString("latin1", 0, 4) !== "GRIB" || b[7] !== 2) throw new Error("Not a GRIB2 message");
  const s: Record<number, number> = {};
  for (let o = 16; o < b.length - 4 && b.toString("latin1", o, o + 4) !== "7777"; ) {
    const len = b.readUInt32BE(o);
    if (len < 5 || o + len > b.length) throw new Error("GRIB2: truncated section");
    s[b[o + 4]] = o;
    o += len;
  }
  const [s3, s5, s6, s7] = [s[3], s[5], s[6], s[7]];
  if (!s3 || !s5 || !s6 || !s7) throw new Error("GRIB2: missing section");
  if (b.readUInt16BE(s3 + 12) !== 0) throw new Error("GRIB2: only regular lat/lon grids are supported");
  const nx = b.readUInt32BE(s3 + 30);
  const ny = b.readUInt32BE(s3 + 34);
  const lat0 = signed(b, s3 + 46, 4) / 1e6;
  const lon0 = signed(b, s3 + 50, 4) / 1e6;
  const lat1 = signed(b, s3 + 55, 4) / 1e6;
  const dLon = b.readUInt32BE(s3 + 63) / 1e6;
  const dLat = (b.readUInt32BE(s3 + 67) / 1e6) * (lat1 < lat0 ? -1 : 1);
  if (b[s3 + 71] & ~0x40) throw new Error("GRIB2: unsupported scan mode");

  const n = b.readUInt32BE(s5 + 5);
  const template = b.readUInt16BE(s5 + 9);
  const ref = b.readFloatBE(s5 + 11);
  const bin = 2 ** signed(b, s5 + 15, 2);
  const dec = 10 ** -signed(b, s5 + 17, 2);
  const bits = b[s5 + 19];

  let packed: Float64Array;
  if (bits === 0 && template === 0) packed = new Float64Array(n);
  else if (template === 0) {
    const r = new Bits(b, s7 + 5);
    packed = Float64Array.from({ length: n }, () => r.read(bits));
  } else if (template === 2 || template === 3) packed = unpackComplex(b, s5, s7, n, template);
  else throw new Error(`GRIB2: data template 5.${template} is not supported`);

  const values = new Float32Array(nx * ny);
  const hasBitmap = b[s6 + 5] === 0;
  if (!hasBitmap && n !== nx * ny) throw new Error("GRIB2: point count does not match grid");
  for (let i = 0, k = 0; i < values.length; i++) {
    const present = !hasBitmap || (b[s6 + 6 + (i >> 3)] >> (7 - (i & 7))) & 1;
    values[i] = present ? (ref + packed[k++] * bin) * dec : MISSING;
  }
  return { nx, ny, lat0, lon0, dLat, dLon, values };
}

/** One line of a wgrib-style .idx file. */
export interface IdxLine { start: number; end: number | null; name: string; level: string; step: string }
export function parseIdx(text: string): IdxLine[] {
  const rows = text.trim().split("\n").map((l) => l.split(":"));
  return rows.map((r, i) => ({
    start: Number(r[1]),
    end: rows[i + 1] ? Number(rows[i + 1][1]) - 1 : null,
    name: r[3], level: r[4], step: r[5] ?? "",
  }));
}
/** Prefer the instantaneous record over averages and accumulations of the same variable. */
export function findIdx(lines: IdxLine[], name: string, level: string) {
  const m = lines.filter((l) => l.name === name && l.level === level);
  return m.find((l) => !/ave|acc|max|min/.test(l.step)) ?? null;
}
