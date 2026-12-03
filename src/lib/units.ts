export type TempUnit = "C" | "F";
export type WindUnit = "ms" | "kmh" | "mph" | "kn";
export type System = "metric" | "imperial";
export interface UnitPrefs { temp: TempUnit; wind: WindUnit; system: System }

const WIND: Record<WindUnit, [number, string]> = {
  ms: [1, "m/s"], kmh: [3.6, "km/h"], mph: [2.2369362921, "mph"], kn: [1.9438444924, "kn"],
};
const IMPERIAL: Record<string, [number, string]> = {
  mm: [1 / 25.4, "in"], "mm/h": [1 / 25.4, "in/h"], cm: [1 / 2.54, "in"], m: [3.280839895, "ft"],
  km: [0.6213711922, "mi"], "km²": [0.3861021585, "mi²"], hPa: [0.0295299831, "inHg"], "m³/s": [35.3146667, "ft³/s"],
};

/** Convert a canonical-unit value to the reader's units. Unknown units pass through untouched. */
export function convert(value: number, unit: string, p: UnitPrefs): [number, string] {
  if (unit === "°C") return p.temp === "F" ? [value * 1.8 + 32, "°F"] : [value, "°C"];
  if (unit === "Δ°C") return p.temp === "F" ? [value * 1.8, "°F"] : [value, "°C"];
  if (unit === "m/s") return [value * WIND[p.wind][0], WIND[p.wind][1]];
  const imp = p.system === "imperial" ? IMPERIAL[unit] : undefined;
  return imp ? [value * imp[0], imp[1]] : [value, unit];
}

const DIGITS: Record<string, number> = {
  "°C": 0, "°F": 0, hPa: 0, inHg: 2, "%": 0, in: 2, "in/h": 2, ft: 0, km: 0, mi: 0, "km/h": 0, mph: 0, kn: 0, "J/kg": 0, DU: 0, dBZ: 0,
};

/** "—" for missing values: a gap is reported as a gap, never as zero. */
export function fmt(value: number | null | undefined, unit: string, p: UnitPrefs, digits?: number) {
  if (value == null || !Number.isFinite(value)) return "—";
  const [v, u] = convert(value, unit, p);
  const d = digits ?? (unit === "Δ°C" ? 1 : DIGITS[u] ?? 1);
  const n = v.toLocaleString("en-GB", { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/^-(0(?:\.0+)?)$/, "$1");
  return u === "%" || u.startsWith("°") ? `${n}${u}` : u ? `${n} ${u}` : n;
}
