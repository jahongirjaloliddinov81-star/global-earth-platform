import type { Quantity } from "./layers.ts";

export interface Units {
  temperature: "C" | "F";
  wind: "ms" | "kmh" | "mph" | "kn";
  length: "metric" | "imperial";
  clock: "utc" | "local";
}

export const DEFAULT_UNITS: Units = { temperature: "C", wind: "ms", length: "metric", clock: "local" };

const WIND = { ms: [1, "m/s"], kmh: [3.6, "km/h"], mph: [2.236936, "mph"], kn: [1.943844, "kn"] } as const;

export type Measure = Quantity | "height" | "distance" | "depth" | "current";

/** Converts from the unit we store (°C, m/s, hPa, mm, m, km) to the unit the user chose. */
export function convert(measure: Measure, value: number, units: Units): { value: number; unit: string; digits: number } {
  const imperial = units.length === "imperial";
  switch (measure) {
    case "temperature":
      return units.temperature === "F" ? { value: value * 1.8 + 32, unit: "°F", digits: 0 } : { value, unit: "°C", digits: 1 };
    case "speed": {
      const [factor, unit] = WIND[units.wind];
      return { value: value * factor, unit, digits: units.wind === "ms" ? 1 : 0 };
    }
    case "current":
      return { value, unit: "m/s", digits: 2 };
    case "pressure":
      return { value, unit: "hPa", digits: 0 };
    case "rain":
      return imperial ? { value: value / 25.4, unit: "in", digits: 2 } : { value, unit: "mm", digits: 1 };
    case "percent":
      return { value, unit: "%", digits: 0 };
    case "height":
      return imperial ? { value: value * 3.28084, unit: "ft", digits: 1 } : { value, unit: "m", digits: 1 };
    case "depth":
      return imperial ? { value: value * 0.621371, unit: "mi", digits: 0 } : { value, unit: "km", digits: 0 };
    case "distance":
      return imperial ? { value: value * 0.621371, unit: "mi", digits: 1 } : { value, unit: "km", digits: 1 };
  }
}

/** Text for a value, or a dash when the provider has none. */
export function show(measure: Measure, value: number | null | undefined, units: Units): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "–";
  const c = convert(measure, value, units);
  const text = c.value.toFixed(c.digits);
  return `${Number(text) === 0 ? text.replace("-", "") : text}${c.unit === "%" || c.unit.startsWith("°") ? "" : " "}${c.unit}`;
}

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export const compass = (degrees: number | null | undefined) =>
  degrees === null || degrees === undefined ? "–" : `${COMPASS[Math.round(degrees / 45) % 8]} ${Math.round(degrees)}°`;

export const formatPoint = (lat: number, lon: number) =>
  `${Math.abs(lat).toFixed(2)}°${lat < 0 ? "S" : "N"}, ${Math.abs(lon).toFixed(2)}°${lon < 0 ? "W" : "E"}`;

export function formatTime(time: number | string, units: Units, style: "full" | "day" | "hour" = "full"): string {
  const parts: Intl.DateTimeFormatOptions =
    style === "day"
      ? { weekday: "short", day: "numeric", month: "short" }
      : style === "hour"
        ? { hour: "2-digit", minute: "2-digit" }
        : { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" };
  const utc = units.clock === "utc";
  const text = new Intl.DateTimeFormat("en-GB", { ...parts, ...(utc && { timeZone: "UTC" }) }).format(new Date(time));
  return utc && style !== "day" ? `${text} UTC` : text;
}

export function ago(time: number | string, now: number): string {
  const minutes = Math.round((now - new Date(time).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

const WEATHER: [number, string][] = [
  [0, "Clear sky"], [1, "Mostly clear"], [2, "Partly cloudy"], [3, "Overcast"], [45, "Fog"], [48, "Freezing fog"],
  [51, "Light drizzle"], [53, "Drizzle"], [55, "Heavy drizzle"], [56, "Light freezing drizzle"], [57, "Freezing drizzle"],
  [61, "Light rain"], [63, "Rain"], [65, "Heavy rain"], [66, "Light freezing rain"], [67, "Freezing rain"],
  [71, "Light snow"], [73, "Snow"], [75, "Heavy snow"], [77, "Snow grains"],
  [80, "Light showers"], [81, "Showers"], [82, "Violent showers"], [85, "Light snow showers"], [86, "Snow showers"],
  [95, "Thunderstorm"], [96, "Thunderstorm with hail"], [99, "Thunderstorm with heavy hail"],
];
export const weatherText = (code: number | null | undefined) => WEATHER.find(([c]) => c === code)?.[1] ?? "–";
