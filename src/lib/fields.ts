import type { DatasetId } from "./datasets";

/** Colour stops in canonical units, as #rrggbbaa. Alpha lets low values reveal the surface. */
export type Palette = [value: number, color: string][];

export interface FieldDef {
  id: string;
  label: string;
  short: string;
  group: "Surface" | "Atmosphere" | "Wind aloft" | "Moisture" | "Ocean" | "Cryosphere" | "Space";
  dataset: DatasetId;
  unit: string;
  about: string;
  palette: Palette;
  /** Storage precision in canonical units. */
  scale: number;
  offset?: number;
  /** GRIB short names, or ERDDAP variables. Two entries make an eastward/northward vector. */
  vars: string[];
  level?: string;
  /** Provider value to canonical unit. */
  from?: [mul: number, add: number];
  /** Present when the vector field can drive particles. */
  flow?: "wind" | "current";
  /** Draw isolines at this interval. */
  contour?: number;
}

const TEMP: Palette = [[-60, "#e8dcf5ff"], [-45, "#a98bd1ff"], [-30, "#5f5bb0ff"], [-15, "#3c79c2ff"], [0, "#7cc0d8ff"], [8, "#5fae9aff"], [16, "#b4c36bff"], [24, "#eab552ff"], [32, "#dd7239ff"], [40, "#b22f36ff"], [50, "#5c1233ff"]];
const SPEED: Palette = [[0, "#0d1b33ff"], [4, "#16426bff"], [8, "#1c7487ff"], [13, "#37a27bff"], [18, "#a5c25cff"], [25, "#f0b04aff"], [33, "#dd5f47ff"], [45, "#b03a83ff"], [65, "#ead2f2ff"]];
const JET: Palette = [[0, "#0d1b3355"], [15, "#143054aa"], [30, "#1c6a87ff"], [45, "#37a27bff"], [60, "#d3c25aff"], [75, "#e5793fff"], [95, "#b03a83ff"], [120, "#f3def7ff"]];

export const FIELDS: FieldDef[] = [
  { id: "temperature", label: "Air temperature", short: "Temperature", group: "Surface", dataset: "gfs", unit: "°C", vars: ["TMP"], level: "2 m above ground", from: [1, -273.15], scale: 0.1, palette: TEMP, about: "Model air temperature 2 m above the ground." },
  { id: "apparent", label: "Feels-like temperature", short: "Feels like", group: "Surface", dataset: "gfs", unit: "°C", vars: ["APTMP"], level: "2 m above ground", from: [1, -273.15], scale: 0.1, palette: TEMP, about: "Temperature as felt, combining heat index and wind chill." },
  { id: "wind", label: "Surface wind", short: "Wind", group: "Surface", dataset: "gfs", unit: "m/s", vars: ["UGRD", "VGRD"], level: "10 m above ground", scale: 0.05, palette: SPEED, flow: "wind", about: "Wind 10 m above the surface, from the model's eastward and northward components." },
  { id: "gust", label: "Wind gusts", short: "Gusts", group: "Surface", dataset: "gfs", unit: "m/s", vars: ["GUST"], level: "surface", scale: 0.05, palette: SPEED, about: "Strongest short gusts the model expects at the surface." },
  { id: "pressure", label: "Sea-level pressure", short: "Pressure", group: "Surface", dataset: "gfs", unit: "hPa", vars: ["PRMSL"], level: "mean sea level", from: [0.01, 0], scale: 0.1, offset: 1000, contour: 4, palette: [[940, "#6a2d7aff"], [970, "#7a5bb0ff"], [990, "#4f86bfff"], [1005, "#6d9aa3ff"], [1013, "#8f9b98ff"], [1022, "#b9a074ff"], [1035, "#cf7d48ff"], [1055, "#8f3027ff"]], about: "Pressure reduced to sea level, with contours every 4 hPa. Closed contours mark highs and lows." },
  { id: "snowdepth", label: "Snow depth", short: "Snow depth", group: "Cryosphere", dataset: "gfs", unit: "m", vars: ["SNOD"], level: "surface", scale: 0.005, offset: 100, palette: [[0, "#9fc6e400"], [0.02, "#7ea9cfcc"], [0.2, "#a9cbe6ee"], [0.6, "#d5e6f4ff"], [1.5, "#ffffffff"], [4, "#d9c9f2ff"]], about: "Depth of snow on the ground in the model. Ice sheets use a placeholder depth, not a measurement." },
  { id: "precipitation", label: "Precipitation rate", short: "Rain and snow", group: "Moisture", dataset: "gfs", unit: "mm/h", vars: ["PRATE"], level: "surface", from: [3600, 0], scale: 0.01, palette: [[0, "#2c7fb800"], [0.1, "#2c7fb800"], [0.3, "#3f8fc4aa"], [1, "#35b3bdee"], [3, "#5fc97eff"], [8, "#efd454ff"], [20, "#e5703aff"], [50, "#c22f6fff"], [100, "#f5d7f5ff"]], about: "Instantaneous rain or melted-snow rate in the model." },
  { id: "reflectivity", label: "Simulated radar", short: "Storm echoes", group: "Moisture", dataset: "gfs", unit: "dBZ", vars: ["REFC"], level: "entire atmosphere", scale: 0.1, palette: [[0, "#2c7fb800"], [8, "#2c7fb800"], [15, "#3f8fc4aa"], [25, "#35b37dee"], [35, "#efd454ff"], [45, "#e5703aff"], [55, "#c22f6fff"], [70, "#f5d7f5ff"]], about: "What a radar would see if the model were right. This is not radar data." },
  { id: "clouds", label: "Cloud cover", short: "Clouds", group: "Moisture", dataset: "gfs", unit: "%", vars: ["TCDC"], level: "entire atmosphere", scale: 0.1, palette: [[0, "#dfe9f400"], [15, "#dfe9f408"], [50, "#dfe9f466"], [80, "#e8eff8bb"], [100, "#f7fafdf0"]], about: "Share of the sky covered by cloud at any height in the model." },
  { id: "humidity", label: "Relative humidity", short: "Humidity", group: "Moisture", dataset: "gfs", unit: "%", vars: ["RH"], level: "2 m above ground", scale: 0.1, palette: [[0, "#5c472fff"], [25, "#947a50ff"], [45, "#b9b48bff"], [60, "#6fa8a4ff"], [80, "#2f7aa6ff"], [100, "#173f86ff"]], about: "Relative humidity 2 m above the ground." },
  { id: "vapor", label: "Precipitable water", short: "Water vapour", group: "Moisture", dataset: "gfs", unit: "mm", vars: ["PWAT"], level: "entire atmosphere (considered as a single layer)", scale: 0.01, palette: [[0, "#35281dff"], [8, "#6b5537ff"], [18, "#a8a077ff"], [30, "#5fa79eff"], [45, "#2b76a8ff"], [60, "#4b4fc0ff"], [75, "#d2b8f5ff"]], about: "All the water vapour above a point, as a depth. Long narrow plumes are atmospheric rivers." },
  { id: "cape", label: "Storm energy (CAPE)", short: "Storm energy", group: "Atmosphere", dataset: "gfs", unit: "J/kg", vars: ["CAPE"], level: "surface", scale: 1, palette: [[0, "#31597700"], [100, "#31597700"], [400, "#3b7f8fbb"], [1000, "#8bb565ff"], [2000, "#efc24bff"], [3000, "#e0663cff"], [5000, "#b2307fff"]], about: "Energy available to rising air. High values allow thunderstorms but do not cause them." },
  { id: "visibility", label: "Visibility", short: "Visibility", group: "Atmosphere", dataset: "gfs", unit: "km", vars: ["VIS"], level: "surface", from: [0.001, 0], scale: 0.01, palette: [[0, "#f3e6c9ff"], [1, "#d9bd86ff"], [5, "#a07f64dd"], [12, "#51607a88"], [20, "#22324a22"], [25, "#22324a00"]], about: "Horizontal visibility. The model caps it at about 24 km." },
  { id: "ozone", label: "Total ozone", short: "Ozone", group: "Atmosphere", dataset: "gfs", unit: "DU", vars: ["TOZNE"], level: "entire atmosphere (considered as a single layer)", scale: 0.1, palette: [[100, "#4a1846ff"], [180, "#7a3b8fff"], [220, "#4d63b5ff"], [270, "#3f9bb0ff"], [320, "#7bbd7aff"], [380, "#e2c355ff"], [460, "#d96a3cff"]], about: "Ozone in the whole column. Values under 220 DU define the ozone hole." },
  { id: "wind850", label: "Wind at 850 hPa", short: "Wind, 1.5 km", group: "Wind aloft", dataset: "gfs", unit: "m/s", vars: ["UGRD", "VGRD"], level: "850 mb", scale: 0.05, palette: SPEED, flow: "wind", about: "Wind near 1.5 km altitude, above most surface friction." },
  { id: "wind500", label: "Wind at 500 hPa", short: "Wind, 5.5 km", group: "Wind aloft", dataset: "gfs", unit: "m/s", vars: ["UGRD", "VGRD"], level: "500 mb", scale: 0.05, palette: JET, flow: "wind", about: "Wind near 5.5 km altitude, the flow that steers weather systems." },
  { id: "wind250", label: "Jet stream (250 hPa)", short: "Jet stream", group: "Wind aloft", dataset: "gfs", unit: "m/s", vars: ["UGRD", "VGRD"], level: "250 mb", scale: 0.05, palette: JET, flow: "wind", about: "Wind near 10.5 km altitude. The fast ribbons are the jet streams." },
  { id: "currents", label: "Surface currents", short: "Currents", group: "Ocean", dataset: "currents", unit: "m/s", vars: ["u_current", "v_current"], scale: 0.001, flow: "current", palette: [[0, "#0a1a33ff"], [0.1, "#123f66ff"], [0.25, "#1b6f86ff"], [0.45, "#3aa283ff"], [0.75, "#c4c65cff"], [1.1, "#e98a45ff"], [1.8, "#c63f5dff"]], about: "Geostrophic currents derived from satellite altimetry. They leave out tides and wind-driven drift." },
  { id: "sst", label: "Sea surface temperature", short: "Sea temperature", group: "Ocean", dataset: "sst", unit: "°C", vars: ["analysed_sst"], scale: 0.01, palette: [[-2, "#39306fff"], [4, "#3560a8ff"], [10, "#3b96b5ff"], [16, "#59b593ff"], [22, "#c8c763ff"], [27, "#eb9a45ff"], [31, "#cf4b3cff"], [35, "#7a1c3dff"]], about: "Daily gap-free analysis of satellite sea surface temperature." },
  { id: "sstanom", label: "Sea temperature anomaly", short: "Sea anomaly", group: "Ocean", dataset: "sstanom", unit: "Δ°C", vars: ["anom"], scale: 0.01, palette: [[-5, "#1c3f8fff"], [-2.5, "#3f7fc0ff"], [-1, "#8bb4d0ff"], [0, "#56606eff"], [1, "#e0b07fff"], [2.5, "#d5653fff"], [5, "#8c1f33ff"]], about: "Departure from the 1971-2000 average for the same day." },
  { id: "waves", label: "Significant wave height", short: "Waves", group: "Ocean", dataset: "waves", unit: "m", vars: ["Thgt"], scale: 0.01, palette: [[0, "#0c2140ff"], [1, "#154f7aff"], [2, "#1f8390ff"], [3.5, "#54ad77ff"], [5, "#d8c658ff"], [7, "#e5763eff"], [10, "#b4327bff"], [15, "#f2dbf6ff"]], about: "Average height of the highest third of waves in the model. Waves are not currents." },
  { id: "seaice", label: "Sea ice concentration", short: "Sea ice", group: "Cryosphere", dataset: "gfs", unit: "%", vars: ["ICEC"], level: "surface", from: [100, 0], scale: 0.1, palette: [[0, "#5aa7d800"], [14, "#5aa7d800"], [16, "#3f7fb5cc"], [50, "#8fc0deee"], [90, "#e3f1faff"], [100, "#ffffffff"]], about: "Share of each ocean cell covered by ice in the model, shown from 15%." },
  { id: "aurora", label: "Aurora probability", short: "Aurora", group: "Space", dataset: "aurora", unit: "%", vars: ["aurora"], scale: 1, palette: [[0, "#2fd08a00"], [3, "#2fd08a00"], [10, "#2fa07a88"], [30, "#5fe08acc"], [60, "#e8e36bff"], [90, "#f0603fff"]], about: "NOAA's OVATION model: chance of visible aurora overhead in the next 30 to 90 minutes, under dark, clear skies." },
];

export const FIELD: Record<string, FieldDef | undefined> = Object.fromEntries(FIELDS.map((f) => [f.id, f]));

/** Earliest date each gridded dataset can serve. The time controls clamp to this. */
export const FIELD_START: Partial<Record<DatasetId, string>> = {
  gfs: "2021-04-01", waves: "2017-02-01", currents: "2017-02-01", sst: "2003-01-01", sstanom: "2020-05-10",
};
export const FORECAST_HOURS = 240;

export function hexToRgba(h: string): [number, number, number, number] {
  return [1, 3, 5, 7].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number, number];
}

/** Linear interpolation between stops; clamps at both ends. */
export function paletteColor(p: Palette, v: number): [number, number, number, number] {
  if (v <= p[0][0]) return hexToRgba(p[0][1]);
  for (let i = 1; i < p.length; i++) {
    if (v <= p[i][0]) {
      const t = (v - p[i - 1][0]) / (p[i][0] - p[i - 1][0]);
      const a = hexToRgba(p[i - 1][1]);
      const b = hexToRgba(p[i][1]);
      return a.map((x, k) => x + (b[k] - x) * t) as [number, number, number, number];
    }
  }
  return hexToRgba(p[p.length - 1][1]);
}
