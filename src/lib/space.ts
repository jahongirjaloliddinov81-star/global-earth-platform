import { GRID } from "./fields.ts";
import { upstreamJson } from "./http.ts";

const BASE = "https://services.swpc.noaa.gov";

const utc = (t: string) => new Date(t.endsWith("Z") ? t : `${t.replace(" ", "T")}Z`).toISOString();

export interface Series {
  time: string[];
  value: (number | null)[];
}

interface SpacecraftRow {
  time_tag: string;
  active: boolean;
  source: string;
}
interface WindRow extends SpacecraftRow {
  proton_speed: number | null;
  proton_density: number | null;
}
interface MagRow extends SpacecraftRow {
  bz_gsm: number | null;
}

/** Last `hours` of one column from the spacecraft SWPC marks as active: every `step`-th minute, oldest first. */
export function activeSeries<T extends SpacecraftRow>(
  rows: T[],
  pick: (row: T) => number | null,
  hours: number,
  step: number,
): Series {
  const active = rows.filter((r) => r.active).sort((a, b) => a.time_tag.localeCompare(b.time_tag));
  const last = active.at(-1);
  if (!last) return { time: [], value: [] };
  const from = Date.parse(utc(last.time_tag)) - hours * 3_600_000;
  const recent = active.filter((r) => Date.parse(utc(r.time_tag)) >= from);
  const thin = recent.filter((_, i) => (recent.length - 1 - i) % step === 0);
  return { time: thin.map((r) => utc(r.time_tag)), value: thin.map(pick) };
}

type Scale = { Scale: string | null };
type Scales = Record<string, { DateStamp: string; TimeStamp: string; R: Scale; S: Scale; G: Scale }>;

const optional = <T>(url: string, timeoutMs?: number): Promise<T | null> =>
  upstreamJson<T>(BASE + url, timeoutMs).catch(() => null);

/** Each part is null when its feed fails, so one outage does not hide the rest. */
export async function loadSpaceWeather() {
  const [scales, kp, wind, mag, xray, alerts] = await Promise.all([
    optional<Scales>("/products/noaa-scales.json"),
    optional<{ time_tag: string; kp: number; observed: string }[]>("/products/noaa-planetary-k-index-forecast.json"),
    optional<WindRow[]>("/json/rtsw/rtsw_wind_1m.json", 20_000),
    optional<MagRow[]>("/json/rtsw/rtsw_mag_1m.json", 20_000),
    optional<{ time_tag: string; energy: string; flux: number }[]>("/json/goes/primary/xrays-6-hour.json"),
    optional<{ product_id: string; issue_datetime: string; message: string }[]>("/products/alerts.json"),
  ]);
  const now = scales?.["0"];
  const long = xray?.filter((x) => x.energy === "0.1-0.8nm");
  return {
    scales: now
      ? {
          time: utc(`${now.DateStamp} ${now.TimeStamp}`),
          radio: now.R.Scale,
          radiation: now.S.Scale,
          geomagnetic: now.G.Scale,
        }
      : null,
    kp: kp && kp.map((k) => ({ time: utc(k.time_tag), kp: k.kp, observed: k.observed === "observed" })),
    spacecraft: wind?.find((r) => r.active)?.source ?? null,
    speed: wind && activeSeries(wind, (r) => r.proton_speed, 24, 10),
    density: wind && activeSeries(wind, (r) => r.proton_density, 24, 10),
    bz: mag && activeSeries(mag, (r) => r.bz_gsm, 24, 10),
    xray: long ? { time: long.map((x) => utc(x.time_tag)), value: long.map((x) => x.flux) } : null,
    alerts:
      alerts &&
      alerts.slice(0, 6).map((a) => ({
        id: `${a.product_id}-${a.issue_datetime}`,
        issued: utc(a.issue_datetime),
        text: a.message.replace(/\r/g, ""),
      })),
  };
}

export type SpaceWeather = Awaited<ReturnType<typeof loadSpaceWeather>> & { retrievedAt: string };

/** OVATION aurora model as a 1 degree Int16 grid in the same layout as the weather fields: percent * 100. */
export async function loadAurora() {
  const raw = await upstreamJson<{
    "Observation Time": string;
    "Forecast Time": string;
    coordinates: [number, number, number][];
  }>(`${BASE}/json/ovation_aurora_latest.json`, 20_000);
  const grid = new Int16Array(GRID.nx * GRID.ny);
  for (const [lon, lat, percent] of raw.coordinates) grid[(90 - lat) * GRID.nx + (lon % 360)] = percent * 100;
  return { grid, observed: raw["Observation Time"], valid: raw["Forecast Time"] };
}
