/** Global model fields shared by the server (download, pack) and the browser (unpack, draw). */
export interface FieldSpec {
  /** Parameter and level exactly as written in the GFS .idx file. */
  grib: string;
  /** Converts the GRIB unit to the unit we send. */
  scale: number;
  offset: number;
  /** Values travel as Int16 of value * pack. */
  pack: number;
  unit: string;
}

const wind = (component: "U" | "V", level: string): FieldSpec => ({
  grib: `${component}GRD:${level}`,
  scale: 1,
  offset: 0,
  pack: 100,
  unit: "m/s",
});

export const FIELDS = {
  temperature: { grib: "TMP:2 m above ground", scale: 1, offset: -273.15, pack: 100, unit: "°C" },
  humidity: { grib: "RH:2 m above ground", scale: 1, offset: 0, pack: 100, unit: "%" },
  // Stored as hPa - 1000 so that two decimals fit in an Int16.
  pressure: { grib: "PRMSL:mean sea level", scale: 0.01, offset: -1000, pack: 100, unit: "hPa" },
  cloud: { grib: "TCDC:entire atmosphere", scale: 1, offset: 0, pack: 100, unit: "%" },
  precipitation: { grib: "PRATE:surface", scale: 3600, offset: 0, pack: 100, unit: "mm/h" },
  u10m: wind("U", "10 m above ground"),
  v10m: wind("V", "10 m above ground"),
  u850: wind("U", "850 mb"),
  v850: wind("V", "850 mb"),
  u500: wind("U", "500 mb"),
  v500: wind("V", "500 mb"),
  u250: wind("U", "250 mb"),
  v250: wind("V", "250 mb"),
} as const satisfies Record<string, FieldSpec>;

export type FieldId = keyof typeof FIELDS;

export const isField = (id: string | null): id is FieldId => id !== null && Object.hasOwn(FIELDS, id);

export const GRID = { nx: 360, ny: 181 } as const;

/** Forecast hours offered in the app. */
export const STEP_HOURS = 3;
export const MAX_HOUR = 120;

/** Bilinear value of a 1° global grid (row 0 = 90°N, column 0 = 0°E) at a point. */
export function sampleGrid(grid: ArrayLike<number>, lat: number, lon: number): number {
  const { nx, ny } = GRID;
  const y = Math.min(Math.max(90 - lat, 0), ny - 1);
  const x = ((lon % 360) + 360) % 360;
  const y0 = Math.min(Math.floor(y), ny - 2);
  const x0 = Math.floor(x) % nx;
  const x1 = (x0 + 1) % nx;
  const fy = y - y0;
  const fx = x - Math.floor(x);
  const top = y0 * nx;
  const bottom = top + nx;
  return (
    (grid[top + x0] * (1 - fx) + grid[top + x1] * fx) * (1 - fy) +
    (grid[bottom + x0] * (1 - fx) + grid[bottom + x1] * fx) * fy
  );
}
