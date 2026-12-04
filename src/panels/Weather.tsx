"use client";
import { useState } from "react";
import { WEATHER } from "@/lib/climate";
import { moonPhase } from "@/lib/geo";
import { useStore, type Selection } from "@/lib/store";
import type { Envelope, Provenance } from "@/lib/types";
import { compassShort, compassText, tr } from "@/i18n/text";
import { useApi } from "@/lib/api";
import { Chart, FAINT, SERIES } from "@/ui/Chart";
import { Async, Block, Row, Source, useFmt, useNow } from "@/ui/bits";
import { at, dayHour, dayOnly, fullDay, Intro, LayerPicker, PlaceHeader, useConvert, usePoint, wall, wallFmt } from "./shared";

const hour = wallFmt({ hour: "2-digit", minute: "2-digit" });
const weekday = wallFmt({ weekday: "short", day: "numeric", month: "short" });
const n = (v: unknown) => (typeof v === "number" ? v : null);

export default function Weather() {
  const s = useStore((x) => x.selection);
  return (
    <>
      {!s && <Intro title="Weather anywhere">Pick any point, on land or at sea, for conditions, a 16-day forecast and its history since 1940.</Intro>}
      <PlaceHeader prompt="Click the map or search for a place to load its forecast." />
      <LayerPicker ids={["temperature", "apparent", "precipitation", "clouds", "wind", "gust", "pressure", "humidity", "visibility"]} />
      {s && <Forecast s={s} />}
      {s && <Air s={s} />}
      {s && <Confidence s={s} />}
      {s && <History s={s} />}
    </>
  );
}

function Forecast({ s }: { s: Selection }) {
  const r = usePoint("forecast", s, "", 900_000);
  const f = useFmt();
  const c = useConvert();
  const now = useNow();
  const [span, setSpan] = useState(48);
  return (
    <Async of={r} height={420}>{({ data: d, source }) => {
      const cur = d.current!, h = d.hourly!, day = d.daily!;
      const local = now + (d.utc_offset_seconds ?? 0) * 1000;
      const from = Math.max(0, h.time.findIndex((t) => wall(String(t)) >= local - 3600_000));
      const cut = (k: string) => h[k]?.slice(from, from + span);
      const time = h.time.slice(from, from + span);
      const tick = span <= 48 ? hour : dayOnly;
      const line = (k: string, u: string) => c.points(time, cut(k), u);
      const at0 = (k: string) => n(h[k]?.[from]);
      const lo = Math.min(...day.temperature_2m_min.filter((v) => v != null).map(Number)), hi = Math.max(...day.temperature_2m_max.filter((v) => v != null).map(Number));
      return (
        <>
          <div className="border-t border-line py-5">
            <p className="flex items-baseline gap-3"><span className="num text-[44px] font-semibold leading-none tracking-[-0.03em]">{f(n(cur.temperature_2m), "°C")}</span><span className="text-[15px] text-soft">{tr(WEATHER[Number(cur.weather_code)] ?? "")}<br /><span className="text-[13px] text-muted">{tr("Feels like {t}", { t: f(n(cur.apparent_temperature), "°C") })}</span></span></p>
            <Source s={source} />
            <dl className="mt-3">
              <Row label="Wind">{tr("{v} from {d}", { v: f(n(cur.wind_speed_10m), "m/s"), d: compassText(Number(cur.wind_direction_10m)) })}</Row>
              <Row label="Gusts">{f(n(cur.wind_gusts_10m), "m/s")}</Row>
              <Row label="Humidity, dew point">{f(n(cur.relative_humidity_2m), "%")}, {f(n(cur.dew_point_2m), "°C")}</Row>
              <Row label="Pressure, sea level">{f(n(cur.pressure_msl), "hPa")}</Row>
              <Row label="Pressure, at the surface">{f(n(cur.surface_pressure), "hPa")}</Row>
              <Row label="Cloud: low, middle, high">{f(at0("cloud_cover_low"), "%")}, {f(at0("cloud_cover_mid"), "%")}, {f(at0("cloud_cover_high"), "%")}</Row>
              <Row label="Visibility">{f(n(cur.visibility) == null ? null : Number(cur.visibility) / 1000, "km")}</Row>
              <Row label="UV index">{f(n(cur.uv_index), "", 1)}</Row>
              <Row label="Solar radiation: direct, diffuse">{f(at0("direct_radiation"), "W/m²", 0)}, {f(at0("diffuse_radiation"), "W/m²", 0)}</Row>
              <Row label="Ground temperature">{f(at0("soil_temperature_0cm"), "°C")}</Row>
              <Row label="Snow depth">{f(at0("snow_depth"), "m", 2)}</Row>
              <Row label="Evapotranspiration">{f(at0("et0_fao_evapotranspiration"), "mm", 2)}</Row>
              <Row label="Local time">{now ? dayHour(local) : ""} ({d.timezone})</Row>
            </dl>
          </div>

          <Block title="Hour by hour" aside={<span className="flex gap-1" role="group" aria-label={tr("Forecast length")}>{[48, 168, 384].map((x) => <button key={x} className="btn min-h-7 px-2 text-[12px]" aria-pressed={span === x} onClick={() => setSpan(x)}>{tr("{n} days", { n: x / 24 })}</button>)}</span>}>
            <Chart title="Temperature" unit={c.unit("°C")} xFormat={dayHour} tickFormat={tick} series={[{ name: "Air", points: line("temperature_2m", "°C") }, { name: "Feels like", points: line("apparent_temperature", "°C"), dashed: true }]} />
            <Chart title="Precipitation" unit={c.unit("mm")} height={110} xFormat={dayHour} tickFormat={tick} series={[{ name: "Rain and snow", kind: "bar", points: line("precipitation", "mm") }]} />
            <Chart title="Chance of precipitation" unit="%" height={100} domain={[0, 100]} xFormat={dayHour} tickFormat={tick} series={[{ name: "Chance", points: line("precipitation_probability", "%") }]} />
            <Chart title="Wind" unit={c.unit("m/s")} height={130} zero xFormat={dayHour} tickFormat={tick} series={[{ name: "Mean", points: line("wind_speed_10m", "m/s") }, { name: "Gusts", points: line("wind_gusts_10m", "m/s") }]} />
            <div className="num flex justify-between text-[11px] text-muted" aria-label={tr("Wind direction every few hours")}>
              {time.filter((_, i) => i % Math.ceil(span / 12) === 0).map((t) => {
                const deg = n(h.wind_direction_10m[h.time.indexOf(t)]);
                return <span key={String(t)} title={`${dayHour(wall(String(t)))}: ${deg == null ? "?" : compassText(deg)}`} className="grid justify-items-center">{deg != null && <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" style={{ transform: `rotate(${deg + 180}deg)` }}><path d="M7 1v12M7 1 3.500 5M7 1l3.500 4" stroke="currentColor" strokeWidth="1.400" fill="none" /></svg>}{deg == null ? "" : compassShort(deg)}</span>;
              })}
            </div>
            <Chart title="Sea-level pressure" unit={c.unit("hPa")} height={110} xFormat={dayHour} tickFormat={tick} series={[{ name: "Pressure", points: line("pressure_msl", "hPa") }]} />
          </Block>

          <Block title="16 days">
            <ol>
              {day.time.map((t, i) => {
                const a = n(day.temperature_2m_min[i]), b = n(day.temperature_2m_max[i]);
                return (
                  <li key={String(t)} className="num grid grid-cols-[86px_1fr_52px] items-center gap-2 border-b border-line py-1.5 text-[13px] last:border-0" title={tr(WEATHER[Number(day.weather_code[i])] ?? "")}>
                    <span className="text-soft">{weekday(wall(String(t)))}</span>
                    <span className="grid grid-cols-[34px_1fr_34px] items-center gap-1.5">
                      <span className="text-right text-muted">{f(a, "°C")}</span>
                      <span className="relative h-1.5 rounded-full bg-raised">{a != null && b != null && <span className="absolute inset-y-0 rounded-full" style={{ left: `${((a - lo) / (hi - lo || 1)) * 100}%`, right: `${100 - ((b - lo) / (hi - lo || 1)) * 100}%`, background: SERIES[1], minWidth: 4 }} />}</span>
                      <span>{f(b, "°C")}</span>
                    </span>
                    <span className="text-right text-[12px] text-accent">{Number(day.precipitation_sum[i]) >= 0.1 ? f(n(day.precipitation_sum[i]), "mm") : ""}</span>
                  </li>
                );
              })}
            </ol>
            <p className="mt-2 text-[12px] text-muted">{tr("Skill falls quickly after about a week. Treat the second week as a tendency.")}</p>
          </Block>
          <Block title="Sun and moon today">
            <dl>
              <Row label="Sunrise, sunset">{String(day.sunrise[0]).slice(11) || tr("none")}, {String(day.sunset[0]).slice(11) || tr("none")}</Row>
              <Row label="Expected sunshine">{tr("{a} of {b} daylight", { a: f(n(day.sunshine_duration[0]) == null ? null : Number(day.sunshine_duration[0]) / 3600, "h", 1), b: f(Number(day.daylight_duration[0]) / 3600, "h", 1) })}</Row>
              <Row label="Moon">{now ? tr(moonPhase(new Date(now)).name) : ""}</Row>
            </dl>
          </Block>
        </>
      );
    }}</Async>
  );
}

const AIR: [key: string, label: string, unit: string][] = [["pm2_5", "PM2.5", "µg/m³"], ["pm10", "PM10", "µg/m³"], ["ozone", "Ozone", "µg/m³"], ["nitrogen_dioxide", "Nitrogen dioxide", "µg/m³"], ["sulphur_dioxide", "Sulphur dioxide", "µg/m³"], ["carbon_monoxide", "Carbon monoxide", "µg/m³"], ["dust", "Dust", "µg/m³"], ["aerosol_optical_depth", "Aerosol optical depth", ""]];
const POLLEN: [string, string][] = [["birch_pollen", "Birch"], ["grass_pollen", "Grass"], ["alder_pollen", "Alder"], ["olive_pollen", "Olive"], ["ragweed_pollen", "Ragweed"]];
/** Official band names of the European Air Quality Index. */
const EAQI = (v: number) => (v <= 20 ? "Good" : v <= 40 ? "Fair" : v <= 60 ? "Moderate" : v <= 80 ? "Poor" : v <= 100 ? "Very poor" : "Extremely poor");

function Air({ s }: { s: Selection }) {
  const r = usePoint("airquality", s);
  const f = useFmt();
  const c = useConvert();
  return (
    <Block title="Air quality">
      <Async of={r}>{({ data: d, source }) => {
        const x = d.current!;
        const pollen = POLLEN.filter(([k]) => n(x[k]) != null);
        return (
          <>
            <p className="num text-[15px]"><strong className="text-[22px] font-semibold">{f(n(x.european_aqi), "", 0)}</strong> {n(x.european_aqi) != null && tr(EAQI(Number(x.european_aqi)))} <span className="text-[12.5px] text-muted">{tr("European index. US index {n}.", { n: f(n(x.us_aqi), "", 0) })}</span></p>
            <dl className="mt-2">{AIR.map(([k, l, u]) => <Row key={k} label={l}>{f(n(x[k]), u, k === "aerosol_optical_depth" ? 2 : 1)}</Row>)}</dl>
            {pollen.length > 0 ? <dl>{pollen.map(([k, l]) => <Row key={k} label={tr("{a} pollen", { a: tr(l) })}>{f(n(x[k]), "grains/m³", 0)}</Row>)}</dl> : <p className="mt-1 text-[12px] text-muted">{tr("Pollen is modelled in Europe only.")}</p>}
            <Chart title="Particles" unit="µg/m³" zero xFormat={dayHour} tickFormat={dayOnly} at={Date.parse(source.observedAt ?? "") + (d.utc_offset_seconds ?? 0) * 1000} atLabel="now" series={[{ name: "PM2.5", points: c.points(d.hourly!.time, d.hourly!.pm2_5, "") }, { name: "PM10", points: c.points(d.hourly!.time, d.hourly!.pm10, "") }]} />
            <Source s={source} />
          </>
        );
      }}</Async>
    </Block>
  );
}

const MODELS: [string, string][] = [["ecmwf_ifs025", "ECMWF"], ["gfs_seamless", "NOAA GFS"], ["icon_seamless", "DWD ICON"], ["gem_seamless", "Canada GEM"]];

function Confidence({ s }: { s: Selection }) {
  const [open, setOpen] = useState(false);
  const models = usePoint("models", open ? s : null);
  const ens = usePoint("ensemble", open ? s : null);
  const met = useApi<{ data: { time: string; temperature: number | null }[]; source: Provenance }>(open ? `/api/point/metno?${at(s)}` : null);
  const c = useConvert();
  return (
    <Block title="How sure is the forecast?">
      {!open ? <button className="btn" onClick={() => setOpen(true)}>{tr("Compare models and ensemble")}</button> : (
        <>
          <Async of={models} height={170}>{({ data: d, source }) => (
            <>
              <Chart title="Daily maximum by model" unit={c.unit("°C")} xFormat={fullDay} tickFormat={dayOnly} series={MODELS.map(([k, name]) => ({ name, points: c.points(d.daily!.time, d.daily![`temperature_2m_max_${k}`], "°C") }))} />
              <Source s={source} />
            </>
          )}</Async>
          <Async of={ens} height={170}>{({ data: d, source }) => {
            const keys = Object.keys(d.daily!).filter((k) => k.startsWith("temperature_2m_mean"));
            const band = d.daily!.time.map((t, i): [number, number | null, number | null] => {
              const v = keys.map((k) => d.daily![k][i]).filter((x): x is number => typeof x === "number").sort((a, b) => a - b);
              const q = (p: number) => c.value(v[Math.round(p * (v.length - 1))], "°C");
              return [wall(String(t)), v.length ? q(0.1) : null, v.length ? q(0.9) : null];
            });
            const mid = d.daily!.time.map((t, i): [number, number | null] => {
              const v = keys.map((k) => d.daily![k][i]).filter((x): x is number => typeof x === "number").sort((a, b) => a - b);
              return [wall(String(t)), v.length ? c.value(v[v.length >> 1], "°C") : null];
            });
            return (
              <>
                <Chart title={tr("Daily mean, {n} ensemble members", { n: keys.length })} unit={c.unit("°C")} xFormat={fullDay} tickFormat={dayOnly} band={{ name: "Middle 80%", points: band, color: "rgba(43,153,217,0.28)" }} series={[{ name: "Median", points: mid }]} />
                <p className="text-[12.5px] text-muted">{tr("The wider the band, the less predictable the weather is.")}</p>
                <Source s={source} />
              </>
            );
          }}</Async>
          <Async of={met} height={150}>{({ data, source }) => (
            <>
              <Chart title="Second opinion from MET Norway" unit={c.unit("°C")} height={120} xFormat={(x) => `${dayHour(x)} UTC`} tickFormat={dayOnly} series={[{ name: "Temperature", points: c.points(data.map((x) => Date.parse(x.time)), data.map((x) => x.temperature), "°C") }]} />
              <Source s={source} />
            </>
          )}</Async>
        </>
      )}
    </Block>
  );
}

function History({ s }: { s: Selection }) {
  const now = useNow();
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  const [pick, setPick] = useState<string | null>(null);
  const c = useConvert();
  const end = pick ?? (now ? iso(now - 6 * 86400_000) : null);
  const start = end ? iso(Date.parse(end) - 60 * 86400_000) : null;
  const r = useApi<Envelope<{ daily: Record<string, (number | string | null)[]> }>>(end && start && start >= "1940-01-01" ? `/api/point/archive?${at(s)}&start=${start}&end=${end}` : null);
  return (
    <Block title="Past weather" aside={now > 0 && <label className="text-[12px] text-muted">{tr("60 days to")} <input type="date" className="field min-h-8 w-[134px]" min="1940-03-02" max={iso(now - 5 * 86400_000)} value={end ?? ""} onChange={(e) => e.target.value && setPick(e.target.value)} /></label>}>
      <Async of={r} height={280}>{({ data: d, source }) => (
        <>
          <Chart title="Daily temperature" unit={c.unit("°C")} xFormat={fullDay} tickFormat={dayOnly} band={{ name: "Low to high", color: FAINT, points: d.daily.time.map((t, i) => [wall(String(t)), n(d.daily.temperature_2m_min[i]) == null ? null : c.value(Number(d.daily.temperature_2m_min[i]), "°C"), n(d.daily.temperature_2m_max[i]) == null ? null : c.value(Number(d.daily.temperature_2m_max[i]), "°C")]) }} series={[{ name: "Mean", points: c.points(d.daily.time, d.daily.temperature_2m_mean, "°C") }]} />
          <Chart title="Daily precipitation" unit={c.unit("mm")} height={110} xFormat={fullDay} tickFormat={dayOnly} series={[{ name: "Precipitation", kind: "bar", points: c.points(d.daily.time, d.daily.precipitation_sum, "mm") }]} />
          <Source s={source} />
        </>
      )}</Async>
    </Block>
  );
}
