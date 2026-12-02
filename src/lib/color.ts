export type Rgba = [number, number, number, number];
/** Value and colour, ascending by value. Colours between stops are interpolated. */
export type Ramp = [number, Rgba][];

const hex = (code: string, alpha = 255): Rgba => [
  parseInt(code.slice(1, 3), 16),
  parseInt(code.slice(3, 5), 16),
  parseInt(code.slice(5, 7), 16),
  alpha,
];
const ramp = (...stops: [number, string, number?][]): Ramp => stops.map(([v, c, a]) => [v, hex(c, a)]);

export const RAMPS = {
  temperature: ramp(
    [-50, "#e8e0f5"], [-35, "#8a6fc0"], [-20, "#3f4fa8"], [-10, "#2f7fc4"], [0, "#7cc4d8"],
    [10, "#5fae86"], [20, "#e2cf6b"], [30, "#df7f3c"], [40, "#a82a2f"], [50, "#4e0f24"],
  ),
  wind: ramp(
    [0, "#1b2b4b"], [4, "#25598c"], [8, "#2b93a6"], [13, "#57b889"], [18, "#d9cf63"],
    [25, "#dd7b3f"], [35, "#b02f4b"], [60, "#7b2c86"], [100, "#e9d3f2"],
  ),
  pressure: ramp(
    [950, "#4a2f7d"], [980, "#3b62ab"], [1000, "#5d9fb8"], [1013, "#d7dbd3"], [1025, "#d9a968"], [1040, "#b45a3a"], [1055, "#6e2328"],
  ),
  humidity: ramp([0, "#8a5a2b"], [25, "#c9a667"], [50, "#c8d3c4"], [75, "#4f9fa8"], [100, "#1d4f80"]),
  cloud: ramp([0, "#ffffff", 0], [20, "#dfe8f2", 35], [60, "#e6edf5", 150], [100, "#f6f9fc", 235]),
  precipitation: ramp(
    [0, "#4aa3d8", 0], [0.1, "#4aa3d8", 0], [0.3, "#4aa3d8", 150], [1, "#2f7fd1", 200], [2.5, "#37a46b", 220],
    [5, "#e0cb4f", 230], [10, "#e0792f", 240], [20, "#b8283f", 250], [50, "#7a2291", 255],
  ),
  aurora: ramp([0, "#3fe08f", 0], [3, "#3fe08f", 0], [10, "#3fe08f", 120], [40, "#b9e84f", 190], [70, "#f0a63c", 220], [100, "#e2483d", 240]),
} as const satisfies Record<string, Ramp>;

export type RampId = keyof typeof RAMPS;

export function colorAt(stops: Ramp, value: number): Rgba {
  if (value <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [v1, c1] = stops[i];
    if (value <= v1) {
      const [v0, c0] = stops[i - 1];
      const t = (value - v0) / (v1 - v0);
      return [0, 1, 2, 3].map((k) => Math.round(c0[k] + (c1[k] - c0[k]) * t)) as Rgba;
    }
  }
  return stops[stops.length - 1][1];
}

const LUT_SIZE = 1024;

/** Precomputed ramp for per-pixel drawing. Index = (value - min) * step. */
export function lookupTable(stops: Ramp) {
  const min = stops[0][0];
  const max = stops[stops.length - 1][0];
  const table = new Uint8ClampedArray(LUT_SIZE * 4);
  for (let i = 0; i < LUT_SIZE; i++) table.set(colorAt(stops, min + ((max - min) * i) / (LUT_SIZE - 1)), i * 4);
  return { table, min, step: (LUT_SIZE - 1) / (max - min), last: LUT_SIZE - 1 };
}

/** Legend gradient. Each stop gets the same width, so the small values that matter most stay readable. */
export const cssRamp = (stops: Ramp) =>
  `linear-gradient(to right, ${stops
    .map(([, [r, g, b, a]], i) => `rgb(${r} ${g} ${b} / ${(a / 255).toFixed(2)}) ${((i / (stops.length - 1)) * 100).toFixed(1)}%`)
    .join(", ")})`;
