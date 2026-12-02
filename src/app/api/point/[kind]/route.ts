import { BadRequest, cacheFor, coordinates, respond, upstreamJson } from "@/lib/http";
import { locate } from "@/lib/places";
import type { SourceId } from "@/lib/sources";

const DAY = 86_400_000;
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);

interface PointQuery {
  source: SourceId;
  seconds: number;
  url: (at: string) => string;
}

const QUERIES: Record<string, PointQuery> = {
  weather: {
    source: "openMeteo",
    seconds: 900,
    url: (at) =>
      `https://api.open-meteo.com/v1/forecast?${at}&timezone=auto&forecast_days=10&wind_speed_unit=ms` +
      "&current=temperature_2m,apparent_temperature,relative_humidity_2m,dew_point_2m,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility,uv_index,is_day" +
      "&hourly=temperature_2m,precipitation,precipitation_probability,wind_speed_10m,pressure_msl,cloud_cover,uv_index,soil_temperature_0cm,snow_depth,shortwave_radiation" +
      "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,uv_index_max,sunrise,sunset,daylight_duration",
  },
  air: {
    source: "airQuality",
    seconds: 3600,
    url: (at) =>
      `https://air-quality-api.open-meteo.com/v1/air-quality?${at}&timezone=auto&forecast_days=3` +
      "&current=us_aqi,pm2_5,pm10,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,dust,aerosol_optical_depth&hourly=pm2_5,ozone",
  },
  marine: {
    source: "marine",
    seconds: 3600,
    url: (at) =>
      `https://marine-api.open-meteo.com/v1/marine?${at}&timezone=auto&forecast_days=5&wind_speed_unit=ms&cell_selection=sea` +
      "&current=wave_height,wave_direction,wave_period,swell_wave_height,swell_wave_period,swell_wave_direction,sea_surface_temperature,ocean_current_velocity,ocean_current_direction,sea_level_height_msl" +
      "&hourly=wave_height,sea_surface_temperature,sea_level_height_msl",
  },
  river: {
    source: "flood",
    seconds: 21_600,
    url: (at) => `https://flood-api.open-meteo.com/v1/flood?${at}&past_days=60&forecast_days=30&daily=river_discharge`,
  },
  climate: {
    source: "archive",
    seconds: 86_400,
    // ERA5 is published about five days late, so the year ends a week ago.
    url: (at) =>
      `https://archive-api.open-meteo.com/v1/archive?${at}&timezone=auto&models=era5` +
      `&start_date=${isoDay(Date.now() - 371 * DAY)}&end_date=${isoDay(Date.now() - 7 * DAY)}&daily=temperature_2m_mean,precipitation_sum`,
  },
};

export async function GET(request: Request, context: RouteContext<"/api/point/[kind]">) {
  const { kind } = await context.params;
  return respond(async () => {
    const { lat, lon } = coordinates(request);
    if (kind === "place") return Response.json(locate(lat, lon), { headers: cacheFor(86_400 * 30) });
    const query = Object.hasOwn(QUERIES, kind) ? QUERIES[kind] : undefined;
    if (!query) throw new BadRequest("Unknown kind of point data");
    const data = await upstreamJson(query.url(`latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}`));
    return Response.json(
      { source: query.source, retrievedAt: new Date().toISOString(), data },
      { headers: cacheFor(query.seconds) },
    );
  });
}
