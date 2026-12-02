import { sampleGrid } from "./fields.ts";

/** Speed and the direction the wind blows FROM, in degrees clockwise from north. */
export function fromComponents(u: number, v: number) {
  return { speed: Math.hypot(u, v), direction: (Math.atan2(-u, -v) * (180 / Math.PI) + 360) % 360 };
}

const METRES_PER_DEGREE = 111_320;

/**
 * Moves a point with the wind for `seconds`. East-west degrees shrink towards the poles, so the same
 * wind crosses more longitude there.
 */
export function advect(
  lat: number, lon: number, u: number, v: number, seconds: number,
): { lat: number; lon: number } {
  const cos = Math.max(Math.cos((lat * Math.PI) / 180), 0.02);
  const nextLon = lon + (u * seconds) / (METRES_PER_DEGREE * cos);
  return { lat: lat + (v * seconds) / METRES_PER_DEGREE, lon: ((((nextLon + 180) % 360) + 360) % 360) - 180 };
}

export const windAt = (u: ArrayLike<number>, v: ArrayLike<number>, lat: number, lon: number): [number, number] => [
  sampleGrid(u, lat, lon),
  sampleGrid(v, lat, lon),
];
