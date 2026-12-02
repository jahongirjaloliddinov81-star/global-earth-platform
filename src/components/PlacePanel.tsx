"use client";

import { Check, Link2, Star, X } from "lucide-react";
import { useState } from "react";
import type { LatLon } from "@/map/EarthMap";
import type { Place } from "@/lib/places";
import type { PlaceTab } from "@/lib/sections";
import { compass, formatPoint, show, weatherText, type Units } from "@/lib/units";
import { useJson } from "@/lib/use-data";
import Chart from "./Chart";
import { Facts, Heading, Provenance, Resource } from "./parts";

type Numbers = (number | null)[];
interface PointData {
  retrievedAt: string;
  data: {
    timezone: string;
    utc_offset_seconds: number;
    elevation: number;
    current?: Record<string, number | null> & { time: string };
    hourly?: Record<string, Numbers> & { time: string[] };
    daily?: Record<string, Numbers> & { time: string[] };
  };
}

const TABS: [PlaceTab, string][] = [["weather", "Weather"], ["air", "Air"], ["marine", "Sea"], ["river", "River"], ["climate", "Past year"]];

/** Provider times are wall-clock times at the place. Treating them as UTC and printing as UTC keeps them that way. */
const wall = (text: string) => Date.parse(text.length === 10 ? `${text}T00:00Z` : `${text}Z`);
const print = (time: number, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(time);
const dayHour = (t: number) => print(t, { weekday: "short", hour: "2-digit", minute: "2-digit" });
const dayMonth = (t: number) => print(t, { day: "numeric", month: "short" });

export default function PlacePanel({
  at, name, tab, onTab, units, saved, onSave, onClose,
}: {
  at: LatLon; name: string | null; tab: PlaceTab; onTab: (tab: PlaceTab) => void; units: Units; saved: boolean; onSave: (name: string) => void; onClose: () => void;
}) {
  const query = `lat=${at.lat.toFixed(2)}&lon=${at.lon.toFixed(2)}`;
  const place = useJson<Place>(`/api/point/place?${query}`);
  const p = place.data;
  const title = name ?? p?.water?.name ?? p?.features[0]?.name ?? p?.country?.n ?? "Selected point";
  const [copied, setCopied] = useState(false);
  const share = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      prompt("Copy this link", location.href);
    }
  };
  const where = [p?.country?.n, p?.country?.region].filter((x, i, all) => x && x !== title && all.indexOf(x) === i).join(", ");
  const regions = p?.features.filter((f) => f.name !== title) ?? [];

  return (
    <section aria-label={`Data for ${title}`} className="flex h-full flex-col">
      <header className="flex items-start gap-1 border-b border-line p-4 pb-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl leading-tight font-semibold text-balance">{title}</h2>
          <p className="mt-0.5 text-sm text-muted">{where && <>{where}<br /></>}{formatPoint(at.lat, at.lon)}</p>
        </div>
        <button type="button" onClick={share} aria-label={copied ? "Link copied" : "Copy a link to this view"} title="Copy link" className="p-1.5 text-muted hover:text-ink">
          {copied ? <Check aria-hidden className="size-4.5 text-good" /> : <Link2 aria-hidden className="size-4.5" />}
        </button>
        <button type="button" onClick={() => onSave(title)} aria-pressed={saved} aria-label={saved ? "Remove from saved places" : "Save this place"} title="Save" className="p-1.5 text-muted hover:text-ink">
          <Star aria-hidden className={`size-4.5 ${saved ? "fill-accent text-accent" : ""}`} />
        </button>
        <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 text-muted hover:text-ink"><X aria-hidden className="size-4.5" /></button>
      </header>
      <nav aria-label="Kind of data" className="flex border-b border-line px-2">
        {TABS.map(([id, label]) => (
          <button
            key={id} type="button" aria-current={tab === id ? "true" : undefined} onClick={() => onTab(id)}
            className={`-mb-px flex-1 border-b-2 px-1 py-2 text-sm whitespace-nowrap ${tab === id ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className="min-h-0 flex-1 overflow-y-auto p-4 pt-3">
        <PointBlock key={tab} tab={tab} query={query} units={units} />
        {p?.country && (
          <details className="mt-5 border-t border-line pt-3 text-sm">
            <summary>About {p.country.n}</summary>
            <Facts
              items={[
                ["Continent", p.country.continent],
                ["Capital", p.country.capital ?? "–"],
                ["Code", p.country.iso ?? "–"],
                ["Population", p.country.pop ? `${new Intl.NumberFormat("en", { notation: "compact" }).format(p.country.pop)} (${p.country.popYear})` : "–"],
              ]}
            />
          </details>
        )}
        {regions.length > 0 && <p className="mt-3 text-xs text-muted">In or near: {regions.map((f) => `${f.name} (${f.type.toLowerCase()})`).join(", ")}.</p>}
        <p className="mt-2 text-xs text-muted">
          {place.error ? `The place could not be identified: ${place.error}` : "Place outlines: Natural Earth, accurate to a few kilometres. Borders follow its de facto view."}
        </p>
      </div>
    </section>
  );
}

const REFRESH = 15 * 60_000;

function PointBlock({ tab, query, units }: { tab: PlaceTab; query: string; units: Units }) {
  const state = useJson<PointData>(`/api/point/${tab}?${query}`, REFRESH);
  const View = { weather: Weather, air: Air, marine: Marine, river: River, climate: PastYear }[tab];
  const what = { weather: "the weather", air: "air quality", marine: "sea conditions", river: "river flow", climate: "the past year" }[tab];
  return <Resource state={state} what={what}>{(d) => <View d={d} units={units} />}</Resource>;
}

type View = { d: PointData; units: Units };

/** Now, written as wall-clock time at the place, like the provider's own times. */
const localNow = (d: PointData) => Date.parse(d.retrievedAt) + d.data.utc_offset_seconds * 1000;

/** Hourly values from now on. */
function ahead(d: PointData, key: string, hours: number) {
  const h = d.data.hourly!;
  const first = Math.max(0, h.time.findIndex((t) => wall(t) >= localNow(d) - 3_600_000));
  return { times: h.time.slice(first, first + hours).map(wall), values: h[key].slice(first, first + hours) };
}

function Weather({ d, units }: View) {
  const c = d.data.current!;
  const day = d.data.daily!;
  const hourly = { formatTime: dayHour, formatTick: dayHour };
  const t = (v: number) => show("temperature", v, units);
  const clock = (text: unknown) => (typeof text === "string" ? text.slice(11, 16) : "–");
  const daylight = day.daylight_duration[0];
  return (
    <>
      <div className="flex items-baseline gap-3">
        <p className="text-5xl font-light tracking-tight">{show("temperature", c.temperature_2m, units)}</p>
        <p className="text-sm">{weatherText(c.weather_code)}<br /><span className="text-muted">Feels like {show("temperature", c.apparent_temperature, units)}</span></p>
      </div>
      <div className="mt-2"><Provenance source="openMeteo" kind="MODELLED">For {dayHour(wall(c.time))} local time ({d.data.timezone}), not a station reading</Provenance></div>
      <div className="mt-3">
        <Facts
          items={[
            ["Wind", show("speed", c.wind_speed_10m, units)],
            ["From", compass(c.wind_direction_10m)],
            ["Gusts", show("speed", c.wind_gusts_10m, units)],
            ["Humidity", show("percent", c.relative_humidity_2m, units)],
            ["Pressure", show("pressure", c.pressure_msl, units)],
            ["Dew point", show("temperature", c.dew_point_2m, units)],
            ["Cloud", show("percent", c.cloud_cover, units)],
            ["Visibility", show("distance", c.visibility === null ? null : c.visibility / 1000, units)],
            ["UV index", c.uv_index?.toFixed(1) ?? "–"],
            ["Elevation", `${Math.round(d.data.elevation)} m`],
            ["Sunrise", clock(day.sunrise[0])],
            ["Sunset", clock(day.sunset[0])],
            ["Day length", daylight === null ? "–" : `${Math.floor(daylight / 3600)} h ${Math.round((daylight % 3600) / 60)} min`],
            ["Soil surface", show("temperature", ahead(d, "soil_temperature_0cm", 1).values[0], units)],
          ]}
        />
      </div>
      <Heading>Next 48 hours</Heading>
      <Chart title="Temperature" {...ahead(d, "temperature_2m", 48)} {...hourly} format={t} />
      <Chart title="Precipitation per hour" kind="bars" {...ahead(d, "precipitation", 48)} {...hourly} format={(v) => show("rain", v, units)} />
      <Chart title="Wind speed" fromZero {...ahead(d, "wind_speed_10m", 48)} {...hourly} format={(v) => show("speed", v, units)} />
      <Heading>Next 10 days</Heading>
      <table className="w-full text-sm">
        <thead className="text-xs text-muted">
          <tr>{["Day", "Low", "High", "Rain", "Chance"].map((h, i) => <th key={h} scope="col" className={`py-1 font-normal ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {day.time.map((date, i) => (
            <tr key={date} className="border-t border-line/60">
              <th scope="row" className="py-1.5 text-left font-normal">
                {print(wall(date), { weekday: "short", day: "numeric" })}
                <span className="block text-xs text-muted">{weatherText(day.weather_code[i])}</span>
              </th>
              <td className="text-right text-muted">{show("temperature", day.temperature_2m_min[i], units)}</td>
              <td className="text-right">{show("temperature", day.temperature_2m_max[i], units)}</td>
              <td className="text-right">{show("rain", day.precipitation_sum[i], units)}</td>
              <td className="text-right text-muted">{show("percent", day.precipitation_probability_max[i], units)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Air({ d }: View) {
  const c = d.data.current!;
  const gas = (v: number | null) => (v === null ? "–" : `${v.toFixed(v < 10 ? 1 : 0)} µg/m³`);
  const series = { formatTime: dayHour, formatTick: dayHour, format: gas, fromZero: true };
  return (
    <>
      <div className="flex items-baseline gap-3">
        <p className="text-5xl font-light tracking-tight">{c.us_aqi ?? "–"}</p>
        <p className="text-sm">US air quality index<br /><span className="text-muted">0 is clean, above 100 is unhealthy for sensitive people</span></p>
      </div>
      <div className="mt-2"><Provenance source="airQuality">For {dayHour(wall(c.time))} local time. An average over a wide area, so a busy street can be worse</Provenance></div>
      <div className="mt-3">
        <Facts
          items={[
            ["PM2.5", gas(c.pm2_5)], ["PM10", gas(c.pm10)], ["Ozone", gas(c.ozone)], ["NO₂", gas(c.nitrogen_dioxide)],
            ["SO₂", gas(c.sulphur_dioxide)], ["CO", gas(c.carbon_monoxide)], ["Dust", gas(c.dust)], ["Haze (AOD)", c.aerosol_optical_depth?.toFixed(2) ?? "–"],
          ]}
        />
      </div>
      <Chart title="PM2.5, next 48 hours" {...ahead(d, "pm2_5", 48)} {...series} />
      <Chart title="Ozone, next 48 hours" {...ahead(d, "ozone", 48)} {...series} />
    </>
  );
}

function Marine({ d, units }: View) {
  const c = d.data.current!;
  if (Object.entries(c).every(([key, v]) => v === null || key === "time" || key === "interval")) {
    return <p className="py-3 text-sm">The sea models have no data here. Select a point at sea, a little away from the coast.</p>;
  }
  const seconds = (v: number | null) => (v === null ? "–" : `${v.toFixed(1)} s`);
  const series = { formatTime: dayHour, formatTick: dayHour };
  return (
    <>
      <Provenance source="marine">For {dayHour(wall(c.time))} local time. Not for navigation</Provenance>
      <Heading>Waves</Heading>
      <Facts
        items={[
          ["Height", show("height", c.wave_height, units)], ["Period", seconds(c.wave_period)], ["From", compass(c.wave_direction)],
          ["Swell", show("height", c.swell_wave_height, units)], ["Swell period", seconds(c.swell_wave_period)], ["Swell from", compass(c.swell_wave_direction)],
        ]}
      />
      <Heading>Water</Heading>
      <Facts
        items={[
          ["Surface", show("temperature", c.sea_surface_temperature, units)], ["Sea level", show("height", c.sea_level_height_msl, units)],
          ["Current", show("current", c.ocean_current_velocity, units)], ["Flows to", compass(c.ocean_current_direction)],
        ]}
      />
      <p className="mt-1 text-xs text-muted">Waves are named by where they come from, currents by where they go. Sea level is relative to the global mean and includes tides.</p>
      <Chart title="Wave height" fromZero {...ahead(d, "wave_height", 96)} {...series} format={(v) => show("height", v, units)} />
      <Chart title="Sea level with tides" {...ahead(d, "sea_level_height_msl", 72)} {...series} format={(v) => show("height", v, units)} />
      <Chart title="Sea surface temperature" {...ahead(d, "sea_surface_temperature", 96)} {...series} format={(v) => show("temperature", v, units)} />
    </>
  );
}

function River({ d }: View) {
  const day = d.data.daily!;
  const times = day.time.map(wall);
  const now = Date.parse(d.retrievedAt);
  const today = times.findLastIndex((t) => t <= now);
  const flow = (v: number) => `${v >= 100 ? Math.round(v).toLocaleString("en") : v.toFixed(1)} m³/s`;
  const value = day.river_discharge[today];
  if (day.river_discharge.every((v) => v === null)) return <p className="py-3 text-sm">The river model has no river near this point.</p>;
  return (
    <>
      <div className="flex items-baseline gap-3">
        <p className="text-4xl font-light tracking-tight">{value === null || value === undefined ? "–" : flow(value)}</p>
        <p className="text-sm text-muted">modelled today</p>
      </div>
      <div className="mt-2"><Provenance source="flood">Calculated by a model, not read from a river gauge</Provenance></div>
      <Chart title="River flow" times={times} values={day.river_discharge} now={now} fromZero format={flow} formatTime={dayMonth} formatTick={dayMonth} />
      <p className="text-sm text-muted">
        The value belongs to one model cell about 5 km wide. If it looks too small for the river you see, the cell holds a side stream: zoom in and select the river itself, or a point next to it.
      </p>
    </>
  );
}

function PastYear({ d, units }: View) {
  const day = d.data.daily!;
  const times = day.time.map(wall);
  const temps = day.temperature_2m_mean.filter((v): v is number => v !== null);
  const rain = day.precipitation_sum.filter((v): v is number => v !== null);
  const year = { formatTime: dayMonth, formatTick: dayMonth, times };
  return (
    <>
      <Provenance source="archive">{dayMonth(times[0])} last year to {dayMonth(times[times.length - 1])}. The newest days are not ready yet</Provenance>
      <div className="mt-3">
        <Facts
          items={[
            ["Average", show("temperature", temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : null, units)],
            ["Total rain", show("rain", rain.length ? rain.reduce((a, b) => a + b, 0) : null, units)],
            ["Coldest day", show("temperature", temps.length ? Math.min(...temps) : null, units)],
            ["Warmest day", show("temperature", temps.length ? Math.max(...temps) : null, units)],
          ]}
        />
      </div>
      <p className="mt-1 text-xs text-muted">Daily averages. Snow counts as the rain it melts to.</p>
      <Chart title="Average temperature each day" {...year} values={day.temperature_2m_mean} format={(v) => show("temperature", v, units)} />
      <Chart title="Precipitation each day" kind="bars" {...year} values={day.precipitation_sum} format={(v) => show("rain", v, units)} />
    </>
  );
}
