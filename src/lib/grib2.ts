/**
 * Minimal GRIB2 reader for NOAA GFS fields: one message, regular lat/lon grid
 * (template 3.0), complex packing with spatial differencing (template 5.3).
 * Anything else throws, so an encoding change upstream can never produce wrong numbers.
 */
export interface GribField {
  nx: number;
  ny: number;
  /** First grid point, degrees. Rows run north to south, columns west to east. */
  lat0: number;
  lon0: number;
  dLat: number;
  dLon: number;
  values: Float32Array;
}

/** GRIB2 stores negative integers as sign and magnitude, not two's complement. */
function signed(raw: number, bytes: number): number {
  const half = 2 ** (bytes * 8 - 1);
  return raw >= half ? half - raw : raw;
}

class BitReader {
  private pos: number;
  private readonly bytes: Uint8Array;
  constructor(bytes: Uint8Array, byteOffset: number) {
    this.bytes = bytes;
    this.pos = byteOffset * 8;
  }
  read(width: number): number {
    let out = 0;
    let left = width;
    while (left > 0) {
      const bit = this.pos & 7;
      const take = Math.min(8 - bit, left);
      const byte = this.bytes[this.pos >> 3];
      if (byte === undefined) throw new Error("GRIB2: data section is truncated");
      out = out * 2 ** take + ((byte >> (8 - bit - take)) & ((1 << take) - 1));
      this.pos += take;
      left -= take;
    }
    return out;
  }
  align() {
    this.pos = (this.pos + 7) & ~7;
  }
}

export function decodeGrib2(bytes: Uint8Array): GribField {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 16 || v.getUint32(0) !== 0x47524942 || bytes[7] !== 2) {
    throw new Error("GRIB2: not a GRIB edition 2 message");
  }
  const section: Record<number, number> = {};
  for (let p = 16; p < bytes.length - 4; ) {
    const length = v.getUint32(p);
    if (length < 5) throw new Error("GRIB2: invalid section length");
    section[bytes[p + 4]] = p;
    p += length;
  }
  const [s3, s5, s6, s7] = [section[3], section[5], section[6], section[7]];
  if (s3 === undefined || s5 === undefined || s6 === undefined || s7 === undefined) {
    throw new Error("GRIB2: a required section is missing");
  }
  if (v.getUint16(s3 + 12) !== 0) throw new Error("GRIB2: unsupported grid template");
  if (bytes[s3 + 71] !== 0) throw new Error("GRIB2: unsupported scan order");
  if (v.getUint16(s5 + 9) !== 3) throw new Error("GRIB2: unsupported packing template");
  if (bytes[s5 + 22] !== 0) throw new Error("GRIB2: missing-value management is unsupported");
  if (bytes[s6 + 5] !== 255) throw new Error("GRIB2: bitmaps are unsupported");

  const nx = v.getUint32(s3 + 30);
  const ny = v.getUint32(s3 + 34);
  const count = v.getUint32(s5 + 5);
  if (count !== nx * ny) throw new Error("GRIB2: value count does not match the grid");

  const reference = v.getFloat32(s5 + 11);
  const binary = 2 ** signed(v.getUint16(s5 + 15), 2);
  const decimal = 10 ** signed(v.getUint16(s5 + 17), 2);
  const refBits = bytes[s5 + 19];
  const groups = v.getUint32(s5 + 31);
  const widthRef = bytes[s5 + 35];
  const widthBits = bytes[s5 + 36];
  const lengthRef = v.getUint32(s5 + 37);
  const lengthStep = bytes[s5 + 41];
  const lastLength = v.getUint32(s5 + 42);
  const lengthBits = bytes[s5 + 46];
  const order = bytes[s5 + 47];
  const extra = bytes[s5 + 48];
  if (order !== 1 && order !== 2) throw new Error("GRIB2: unsupported differencing order");

  const bits = new BitReader(bytes, s7 + 5);
  const first: number[] = [];
  for (let i = 0; i < order; i++) first.push(signed(bits.read(extra * 8), extra));
  const minimum = signed(bits.read(extra * 8), extra);

  const readGroups = (width: number) => {
    const out = new Float64Array(groups);
    for (let i = 0; i < groups; i++) out[i] = bits.read(width);
    bits.align();
    return out;
  };
  const refs = readGroups(refBits);
  const widths = readGroups(widthBits);
  const lengths = readGroups(lengthBits);

  const ints = new Float64Array(count);
  let n = 0;
  for (let g = 0; g < groups; g++) {
    const length = g === groups - 1 ? lastLength : lengthRef + lengths[g] * lengthStep;
    const width = widthRef + widths[g];
    for (let i = 0; i < length; i++) ints[n++] = refs[g] + (width ? bits.read(width) : 0);
  }
  if (n !== count) throw new Error("GRIB2: group lengths do not match the value count");

  for (let i = 0; i < order; i++) ints[i] = first[i];
  for (let i = order; i < count; i++) {
    ints[i] += minimum + (order === 2 ? 2 * ints[i - 1] - ints[i - 2] : ints[i - 1]);
  }

  const values = new Float32Array(count);
  for (let i = 0; i < count; i++) values[i] = (reference + ints[i] * binary) / decimal;
  return {
    nx,
    ny,
    lat0: signed(v.getUint32(s3 + 46), 4) / 1e6,
    lon0: signed(v.getUint32(s3 + 50), 4) / 1e6,
    dLat: v.getUint32(s3 + 67) / 1e6,
    dLon: v.getUint32(s3 + 63) / 1e6,
    values,
  };
}
