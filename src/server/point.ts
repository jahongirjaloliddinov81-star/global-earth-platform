import "server-only";
import type { DatasetId } from "@/lib/datasets";
import type { Envelope } from "@/lib/types";
import { cached, getJson, provenance } from "./upstream";
import { HttpError, readDate, readNumber } from "./http";

/** Open-Meteo hosts differ between the free and the keyed commercial service. */
function openMeteo(host: string, path: string, params: Record<string, string | number>) {
  const key = process.env.OPEN_METEO_API_KEY;
  const u = new URL(`https://${key ? "customer-" : ""}${host}.open-meteo.com${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, String(v));
  if (key) u.searchParams.set("apikey", key);
  return u.toString();
}

export interface Series {
  latitude: number;
  longitude: number;
  elevation?: number;
  timezone?: string;
  utc_offset_seconds?: number;
  current?: Record<string, number | string | null>;
  current_units?: Record<string, string>;
  hourly?: Record<string, (number | string | null)[]>;
  hourly_units?: Record<string, string>;
  daily?: Record<string, (number | string | null)[]>;
  daily_units?: Record<string, string>;
}

interface Spec {
  dataset: DatasetId;
  host: string;
  path: string;
  params: (q: URLSearchParams) => Record<string, string | number>;
  /** Which returned time the response is "valid at". */
  observed?: (s: Series) => string | null;
  note?: string;
}

const iso = (s: unknown) => (typeof s === "string" ? (s.length === 10 ? `${s}T00:00:00Z` : s.endsWith("Z") ? s : `${s}:00Z`) : null);
/** Open-Meteo returns local wall-clock times; convert the current step back to UTC. */
const currentUtc = (s: Series) => {
  const t = iso(s.current?.time);
  return t ? new Date(Date.parse(t) - (s.utc_offset_seconds ?? 0) * 1000).toISOString() : null;
};
const lastDay = (s: Series) => {
  const t = s.daily?.time;
  return t?.length ? iso(t[t.length - 1]) : null;
};

const SPECS: Record<string, Spec> = {
  forecast: {
    dataset: "forecast", host: "api", path: "/v1/forecast", observed: currentUtc,
    note: "Current conditions are model values for this location, not a station reading",
    params: () => ({
      timezone: "auto", forecast_days: 16, wind_speed_unit: "ms",
      current: "temperature_2m,apparent_temperature,relative_humidity_2m,dew_point_2m,precipitation,weather_code,cloud_cover,pressure_msl,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility,is_day,uv_index",
      hourly: "temperature_2m,apparent_temperature,relative_humidity_2m,dew_point_2m,precipitation_probability,precipitation,snowfall,snow_depth,weather_code,pressure_msl,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,visibility,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,shortwave_radiation,direct_radiation,diffuse_radiation,et0_fao_evapotranspiration,soil_temperature_0cm,cape",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,daylight_duration,sunshine_duration,uv_index_max,precipitation_sum,snowfall_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant",
    }),
  },
  ensemble: {
    dataset: "ensemble", host: "ensemble-api", path: "/v1/ensemble",
    params: () => ({ timezone: "auto", forecast_days: 14, models: "gfs_seamless", daily: "temperature_2m_mean,precipitation_sum" }),
  },
  models: {
    dataset: "models", host: "api", path: "/v1/forecast",
    params: () => ({ timezone: "auto", forecast_days: 7, wind_speed_unit: "ms", models: "ecmwf_ifs025,gfs_seamless,icon_seamless,gem_seamless", daily: "temperature_2m_max,temperature_2m_min,precipitation_sum" }),
  },
  airquality: {
    dataset: "airquality", host: "air-quality-api", path: "/v1/air-quality", observed: currentUtc,
    note: "CAMS model values, not a monitoring station",
    params: () => ({
      timezone: "auto", forecast_days: 4,
      current: "european_aqi,us_aqi,pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,aerosol_optical_depth,dust,alder_pollen,birch_pollen,grass_pollen,olive_pollen,ragweed_pollen",
      hourly: "pm2_5,pm10,ozone,nitrogen_dioxide,dust",
    }),
  },
  marine: {
    dataset: "marine", host: "marine-api", path: "/v1/marine", observed: currentUtc,
    note: "Sea level and currents include tides, but must not be used for navigation",
    params: () => ({
      timezone: "auto", forecast_days: 7, wind_speed_unit: "ms",
      current: "wave_height,wave_direction,wave_period,wind_wave_height,swell_wave_height,swell_wave_direction,swell_wave_period,ocean_current_velocity,ocean_current_direction,sea_surface_temperature,sea_level_height_msl",
      hourly: "wave_height,swell_wave_height,sea_level_height_msl,ocean_current_velocity,sea_surface_temperature",
    }),
  },
  archive: {
    dataset: "archive", host: "archive-api", path: "/v1/archive", observed: lastDay,
    params: (q) => {
      const start = readDate(q, "start");
      const end = readDate(q, "end");
      if (start < "1940-01-01") throw new HttpError(400, "ERA5 starts on 1940-01-01");
      if (end < start) throw new HttpError(400, "end must not be before start");
      if (end > new Date().toISOString().slice(0, 10)) throw new HttpError(400, "The archive only covers the past");
      if (Date.parse(end) - Date.parse(start) > 31 * 366 * 86400_000) throw new HttpError(400, "Ask for at most 31 years at a time");
      return { start_date: start, end_date: end, timezone: "GMT", wind_speed_unit: "ms", models: "era5_seamless", daily: "temperature_2m_mean,temperature_2m_max,temperature_2m_min,precipitation_sum" };
    },
  },
  projection: {
    dataset: "projection", host: "climate-api", path: "/v1/climate",
    note: "One high-resolution CMIP6 model under a high-emissions scenario. A projection, not a forecast",
    params: () => ({ start_date: "1990-01-01", end_date: "2049-12-31", models: "MRI_AGCM3_2_S", daily: "temperature_2m_mean,precipitation_sum" }),
  },
  flood: {
    dataset: "flood", host: "flood-api", path: "/v1/flood",
    note: "Modelled discharge, not a gauge reading. The 5 km cell may snap to a neighbouring river",
    observed: () => new Date().toISOString().slice(0, 10) + "T00:00:00Z",
    params: () => ({ daily: "river_discharge,river_discharge_mean,river_discharge_max,river_discharge_min", past_days: 90, forecast_days: 60 }),
  },
};

export const POINT_KINDS = Object.keys(SPECS);

export async function loadPoint(kind: string, q: URLSearchParams): Promise<Envelope<Series>> {
  const spec = Object.hasOwn(SPECS, kind) ? SPECS[kind] : undefined;
  if (!spec) throw new HttpError(404, "Unknown dataset");
  // Two decimals is about 1 km: finer than every model here, and it makes neighbouring clicks share a cache entry.
  const lat = Number(readNumber(q, "lat", -90, 90).toFixed(2));
  const lon = Number(readNumber(q, "lon", -180, 180).toFixed(2));
  const params = { latitude: lat, longitude: lon, ...spec.params(q) };
  const loaded = await cached(spec.dataset, JSON.stringify(params), () =>
    getJson<Series>(spec.dataset, openMeteo(spec.host, spec.path, params), { timeoutMs: 30000 }));
  return {
    data: loaded.value,
    source: provenance(spec.dataset, loaded, { observedAt: spec.observed?.(loaded.value) ?? null, note: spec.note }),
  };
}

export async function loadElevation(lat: number, lon: number): Promise<number | null> {
  const la = lat.toFixed(3), lo = lon.toFixed(3);
  const r = await cached("elevation", `${la},${lo}`, () =>
    getJson<{ elevation: number[] }>("elevation", openMeteo("api", "/v1/elevation", { latitude: la, longitude: lo })));
  return r.value.elevation?.[0] ?? null;
}

export interface GeoHit { id: number; name: string; latitude: number; longitude: number; country?: string; country_code?: string; admin1?: string; feature_code?: string; population?: number; timezone?: string; elevation?: number }
export async function geocode(name: string, language: string): Promise<GeoHit[]> {
  const r = await cached("geocode", `${language}:${name.toLowerCase()}`, () =>
    getJson<{ results?: GeoHit[] }>("geocode", openMeteo("geocoding-api", "/v1/search", { name, count: 8, language: language === "ru" ? "ru" : "en", format: "json" }), { timeoutMs: 8000, retries: 1 }));
  return r.value.results ?? [];
}

/** Second opinion from an independent national service. */
export async function loadMetno(q: URLSearchParams) {
  const lat = readNumber(q, "lat", -90, 90).toFixed(2);
  const lon = readNumber(q, "lon", -180, 180).toFixed(2);
  type Raw = { properties: { meta: { updated_at: string }; timeseries: { time: string; data: { instant: { details: Record<string, number> }; next_1_hours?: { details?: { precipitation_amount?: number } } } }[] } };
  const r = await cached("metno", `${lat},${lon}`, () =>
    getJson<Raw>("metno", `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`));
  const p = r.value.properties;
  return {
    data: p.timeseries.slice(0, 60).map((s) => ({
      time: s.time,
      temperature: s.data.instant.details.air_temperature ?? null,
      pressure: s.data.instant.details.air_pressure_at_sea_level ?? null,
      wind: s.data.instant.details.wind_speed ?? null,
      precipitation: s.data.next_1_hours?.details?.precipitation_amount ?? null,
    })),
    source: provenance("metno", r, { observedAt: p.timeseries[0]?.time ?? null, publishedAt: p.meta.updated_at }),
  };
}
