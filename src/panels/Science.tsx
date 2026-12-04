"use client";
import { useState } from "react";
import { useApi } from "@/lib/api";
import { annual, koppen, monthlyNormals, trendPerDecade } from "@/lib/climate";
import { DATASETS, type DatasetId } from "@/lib/datasets";
import { astronomicalSeason, distanceKm } from "@/lib/geo";
import { compassText, dateText, isEnglish, numText, tr, trAny, unitText } from "@/i18n/text";
import { set, useStore, type Selection } from "@/lib/store";
import type { EarthEvent, Envelope, Provenance } from "@/lib/types";
import type { EventsResponse, Volcano } from "@/server/events";
import type { Cme, Indicator, SeaIce, SpaceWeather } from "@/server/science";
import { DEPTH_COLORS, PLATE_COLORS } from "@/map/style";
import { flyTo } from "@/map/controller";
import { goTo } from "@/ui/Search";
import { Chart, FAINT, SERIES, type Datum } from "@/ui/Chart";
import { ago, Async, Block, Empty, Row, Source, useFmt, useNow, utcText } from "@/ui/bits";
import { at, dayHour, dayOnly, EventRow, fullDay, Intro, LayerPicker, monthYear, PlaceHeader, useConvert, usePoint, wall, wallFmt, yearOnly } from "./shared";

const n = (v: unknown) => (typeof v === "number" ? v : null);
const ms = (p: [string, number][]): Datum[] => p.map(([t, v]) => [Date.parse(t), v]);
const Key = ({ items }: { items: [string, string][] }) => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-soft">{items.map(([c, l]) => <li key={l} className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: c }} />{tr(l)}</li>)}</ul>
);

/** "None listed" is only true for providers that answered. */
function NoneListed({ sources, what }: { sources: Provenance[]; what: string }) {
  const down = sources.filter((s) => s.status === "UNAVAILABLE").map((s) => DATASETS[s.dataset as DatasetId].provider);
  return <Empty>{down.length ? tr("Cannot say whether there are {what}: {who} did not answer.", { what: tr(what), who: down.join(", ") }) : tr("No {what} are listed by the connected providers.", { what: tr(what) })}</Empty>;
}

// ─── Atmosphere ───────────────────────────────────────────────────────────

export function Atmosphere() {
  const field = useStore((s) => s.field);
  const events = useApi<EventsResponse>("/api/events", 300_000);
  const storms = events.data?.data.filter((e) => e.open && (e.kind === "cyclone" || e.kind === "storm")) ?? [];
  return (
    <>
      <Intro title="The moving atmosphere">Real wind vectors from NOAA&apos;s GFS model carry every tracer on the map. Read exact values under the pointer.</Intro>
      <LayerPicker ids={["wind", "wind850", "wind500", "wind250", "pressure", "vapor", "precipitation", "reflectivity", "cape", "clouds", "ozone"]} />
      {field === "pressure" && <p className="pb-5 text-[13px] text-soft">{tr("H and L mark pressure centres found in this model field by the app, at least 3 hPa away from their surroundings. They are not official analyses.")}</p>}
      <Block title="Active storms">
        <Async of={events}>{(d) => (
          <>
            {storms.length ? storms.map((e) => <EventRow key={e.id} e={e} />) : <NoneListed sources={d.sources} what="active storms" />}
            {d.sources.filter((s) => s.dataset !== "earthquakes").map((s) => <Source key={s.dataset} s={s} />)}
          </>
        )}</Async>
      </Block>
      <Block title="Not shown here"><p className="text-[13px] text-soft">{tr("Weather fronts and lightning have no open global feed with known quality, so the map leaves them out instead of guessing.")}</p></Block>
    </>
  );
}

// ─── Oceans ───────────────────────────────────────────────────────────────

export function Oceans() {
  const s = useStore((x) => x.selection);
  return (
    <>
      {!s && <Intro title="Ocean conditions">Currents come from satellite altimetry, waves from a wave model. They are different things and have separate layers.</Intro>}
      <PlaceHeader prompt="Click a point at sea for waves, swell, currents and sea level." />
      <LayerPicker ids={["currents", "waves", "sst", "sstanom", "seaice"]} />
      {s && <Marine s={s} />}
      <IndicatorBlock id="sealevel" title="Global sea level" change="mm" />
    </>
  );
}

function Marine({ s }: { s: Selection }) {
  const r = usePoint("marine", s);
  const f = useFmt();
  const c = useConvert();
  return (
    <Block title="At this point">
      <Async of={r} height={260}>{({ data: d, source }) => {
        const x = d.current!, h = d.hourly!;
        if (n(x.wave_height) == null && n(x.sea_surface_temperature) == null) return <Empty>The marine models have no value here. Pick a point further out at sea.</Empty>;
        const atNow = Date.parse(source.observedAt ?? "") + (d.utc_offset_seconds ?? 0) * 1000;
        return (
          <>
            <dl>
              <Row label="Waves">{tr("{h}, every {t}, from {d}", { h: f(n(x.wave_height), "m"), t: f(n(x.wave_period), "s", 0), d: compassText(Number(x.wave_direction)) })}</Row>
              <Row label="Swell">{tr("{h}, every {t}, from {d}", { h: f(n(x.swell_wave_height), "m"), t: f(n(x.swell_wave_period), "s", 0), d: compassText(Number(x.swell_wave_direction)) })}</Row>
              <Row label="Wind waves">{f(n(x.wind_wave_height), "m")}</Row>
              <Row label="Current">{tr("{v} toward {d}", { v: f(n(x.ocean_current_velocity), "m/s", 2), d: compassText(Number(x.ocean_current_direction)) })}</Row>
              <Row label="Sea temperature">{f(n(x.sea_surface_temperature), "°C", 1)}</Row>
              <Row label="Sea level against mean">{f(n(x.sea_level_height_msl), "m", 2)}</Row>
            </dl>
            <Chart title="Wave height" unit={c.unit("m")} zero at={atNow} atLabel="now" xFormat={dayHour} tickFormat={dayOnly} series={[{ name: "All waves", points: c.points(h.time, h.wave_height, "m") }, { name: "Swell", points: c.points(h.time, h.swell_wave_height, "m") }]} />
            <Chart title="Sea level with tide" unit={c.unit("m")} at={atNow} atLabel="now" xFormat={dayHour} tickFormat={dayOnly} series={[{ name: "Level", points: c.points(h.time, h.sea_level_height_msl, "m") }]} />
            <Source s={source} />
          </>
        );
      }}</Async>
    </Block>
  );
}

/** A long record with its latest value stated in words. */
export function IndicatorBlock({ id, title, change }: { id: string; title: string; change?: string }) {
  const r = useApi<Envelope<Indicator>>(`/api/indicator/${id}`);
  const u = useStore((s) => s.prefs.units);
  return (
    <Block title={title}>
      <Async of={r} height={180}>{({ data: d, source }) => {
        // Anomalies are temperature differences, so Fahrenheit scales without the offset.
        const k = d.unit === "°C" && u.temp === "F" ? 1.8 : 1, unit = k === 1 ? d.unit : "°F";
        const sc = (p: [string, number][]): Datum[] => p.map(([t, v]) => [Date.parse(t), v * k]);
        const last = d.series[d.series.length - 1];
        const yearAgo = d.series.findLast((p) => Date.parse(p[0]) <= Date.parse(last[0]) - 365 * 86400_000);
        const digits = Math.abs(last[1]) < 10 ? 2 : id === "co2" ? 1 : 0;
        return (
          <>
            <p className="num"><strong className="text-[22px] font-semibold">{id === "gistemp" && last[1] > 0 ? "+" : ""}{numText(last[1] * k, digits)} {unitText(unit)}</strong> <span className="text-[12.5px] text-muted">{monthYear(Date.parse(last[0]))}{change && yearAgo ? `, ${last[1] >= yearAgo[1] ? tr("up {v} in a year", { v: `${numText(Math.abs((last[1] - yearAgo[1]) * k), 1)} ${unitText(unit)}` }) : tr("down {v} in a year", { v: `${numText(Math.abs((last[1] - yearAgo[1]) * k), 1)} ${unitText(unit)}` })}` : ""}</span></p>
            <Chart title={d.label} unit={unit} xFormat={id === "co2" ? fullDay : monthYear} tickFormat={yearOnly} zero={id === "solarcycle" || id === "gistemp"}
              series={d.trend ? [{ name: "Monthly", points: sc(d.series), color: FAINT, width: 1 }, { name: "Smoothed", points: sc(d.trend), color: SERIES[0] }] : [{ name: d.label, points: sc(d.series), width: 1.5 }]} />
            {d.note && <p className="text-[12.5px] text-muted">{tr(d.note)}.</p>}
            <Source s={source} />
          </>
        );
      }}</Async>
    </Block>
  );
}

// ─── Geology ──────────────────────────────────────────────────────────────

export function Geology() {
  const s = useStore((x) => x.selection);
  const q = useStore((x) => x.quakes);
  const eventId = useStore((x) => x.eventId);
  const overlays = useStore((x) => x.overlays);
  const [more, setMore] = useState(false);
  const r = useApi<Envelope<EarthEvent[]>>(`/api/earthquakes?min=${q.min}&span=${q.span}`, 60_000);
  const picked = r.data?.data.find((e) => e.id === eventId);
  const f = useFmt();
  return (
    <>
      <Intro title="A restless crust">Earthquakes appear here within minutes of USGS publishing them. First magnitudes are often revised.</Intro>
      {overlays.quakes && <Key items={[[DEPTH_COLORS.shallow, "Under 70 km deep"], [DEPTH_COLORS.intermediate, "70 to 300 km"], [DEPTH_COLORS.deep, "Over 300 km"]]} />}
      {overlays.plates && <div className="mt-2"><Key items={[[PLATE_COLORS.divergent, "Plates part"], [PLATE_COLORS.transform, "Plates slide past"], [PLATE_COLORS.subduction, "Plate sinks"], [PLATE_COLORS.convergent, "Plates collide"]]} /></div>}
      {picked && (
        <div className="mt-5 rounded-md bg-deep p-3.5">
          <h2 className="text-[16px] font-semibold">{trAny(picked.title)}</h2>
          <dl className="mt-1">
            <Row label="Magnitude">{picked.severity ?? tr("not given")}</Row>
            <Row label="Depth">{f(picked.depthKm, "km")}</Row>
            <Row label="Time">{utcText(picked.startedAt)}</Row>
            <Row label="PAGER impact alert">{tr(picked.alert ?? "none issued")}</Row>
          </dl>
          <a className="link mt-2 inline-block text-[13px]" href={picked.url} target="_blank" rel="noreferrer">{tr("Full report at USGS")}</a>
        </div>
      )}
      <div className="mt-5">
        <Block title="Latest earthquakes" aside={
          <span className="flex gap-1.5">
            <select aria-label={tr("Smallest magnitude")} className="field min-h-8" value={q.min} onChange={(e) => set({ quakes: { ...q, min: Number(e.target.value) } })}>{[1, 2.5, 4.5, 6].map((m) => <option key={m} value={m}>M {m}+</option>)}</select>
            <select aria-label={tr("Period")} className="field min-h-8" value={q.span} onChange={(e) => set({ quakes: { ...q, span: e.target.value as "day" } })}><option value="day">{tr("1 day")}</option><option value="week">{tr("7 days")}</option><option value="month">{tr("30 days")}</option></select>
          </span>}>
          <Async of={r} height={300}>{({ data, source }) => (
            <>
              <p className="pb-1 text-[12.5px] text-muted">{tr("{n} events", { n: numText(data.length) })}{data.length > 0 && `, ${tr("strongest M {m}", { m: numText(Math.max(...data.map((e) => e.magnitude ?? 0)), 1) })}`}</p>
              {data.slice(0, more ? 100 : 8).map((e) => <EventRow key={e.id} e={e} selected={e.id === eventId} />)}
              {data.length > 8 && <button className="btn mt-2" onClick={() => setMore(!more)}>{more ? tr("Show fewer") : tr("Show up to {n}", { n: Math.min(100, data.length) })}</button>}
              <Source s={source} />
            </>
          )}</Async>
        </Block>
      </div>
      {s && <Nearby s={s} />}
      <QuakeHistory />
      <Volcanoes s={s} />
    </>
  );
}

function Nearby({ s }: { s: Selection }) {
  const r = useApi<Envelope<EarthEvent[]>>(`/api/earthquakes?${at(s)}&radius=300&min=5`);
  return (
    <Block title="Strongest within 300 km since 1970">
      <Async of={r}>{({ data, source }) => <>{data.length ? data.slice(0, 6).map((e) => <EventRow key={e.id} e={e} />) : <Empty>The USGS catalogue lists no magnitude 5 or larger earthquake within 300 km of this point since 1970.</Empty>}<Source s={source} /></>}</Async>
    </Block>
  );
}

function QuakeHistory() {
  const [form, setForm] = useState({ start: "2011-03-11", end: "2011-03-13", min: "6" });
  const [ask, setAsk] = useState<string | null>(null);
  const r = useApi<Envelope<EarthEvent[]>>(ask);
  const field = (k: "start" | "end") => <input type="date" aria-label={k === "start" ? tr("From") : tr("To")} className="field min-w-0 flex-1" min="1900-01-01" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />;
  return (
    <Block title="Search the catalogue">
      <form className="flex flex-wrap gap-1.5" onSubmit={(e) => { e.preventDefault(); setAsk(`/api/earthquakes?start=${form.start}&end=${form.end}&min=${form.min}`); }}>
        {field("start")}{field("end")}
        <select aria-label={tr("Smallest magnitude")} className="field" value={form.min} onChange={(e) => setForm({ ...form, min: e.target.value })}>{[4.5, 6, 7, 8].map((m) => <option key={m} value={m}>M {m}+</option>)}</select>
        <button className="btn">{tr("Search")}</button>
      </form>
      {ask && <div className="mt-2"><Async of={r}>{({ data, source }) => <>{data.length ? data.slice(0, 25).map((e) => <EventRow key={e.id} e={e} />) : <Empty>No earthquakes match. Try a lower magnitude or a longer period.</Empty>}<Source s={source} /></>}</Async></div>}
    </Block>
  );
}

const year = (y: number | null) => (y == null ? tr("no dated eruption") : y < 0 ? tr("{n} BCE", { n: -y }) : String(y));

function Summary({ id }: { id: number }) {
  const r = useApi<{ summary: string }>(`/api/volcanoes?id=${id}`);
  return r.data ? <p className="py-2 text-[13px] text-soft">{!isEnglish() && <span className="block text-muted">{tr("Written by the Smithsonian, in English:")}</span>}{r.data.summary}</p> : null;
}

function Volcanoes({ s }: { s: Selection | null }) {
  const r = useApi<{ data: Volcano[]; sources: Provenance[] }>("/api/volcanoes", 900_000);
  const f = useFmt();
  return (
    <Block title="Volcanoes">
      <Async of={r} height={200}>{({ data, sources }) => {
        const near = s ? data.map((v) => ({ v, d: distanceKm(s.lat, s.lon, v.lat, v.lon) })).sort((a, b) => a.d - b.d).slice(0, 3) : [];
        const up = data.filter((v) => v.alertLevel);
        return (
          <>
            {near.map(({ v, d }) => (
              <details key={v.id} className="border-b border-line py-2" open={d < 15}>
                <summary className="flex justify-between gap-3 rounded"><span>{v.name}</span><span className="num text-[12.5px] text-muted">{tr("{d} away", { d: f(d, "km") })}</span></summary>
                <dl className="mt-1"><Row label="Type">{trAny(v.type)}</Row><Row label="Last known eruption">{year(v.lastEruption)}</Row><Row label="Elevation">{f(v.elevation, "m", 0)}</Row><Row label="Setting">{v.setting.split(" / ").map((x) => tr(x)).join(", ")}</Row></dl>
                <Summary id={v.id} />
                <a className="link text-[13px]" href={`https://volcano.si.edu/volcano.cfm?vn=${v.id}`} target="_blank" rel="noreferrer">{tr("Eruption history at the Smithsonian")}</a>
              </details>
            ))}
            <h4 className="mt-3 text-[13px] font-medium text-soft">{tr("Raised alert levels, United States")}</h4>
            <ul>{up.map((v) => (
              <li key={v.id} className="flex items-baseline justify-between gap-3 border-b border-line py-1.5 text-[13px]">
                <button className="link text-left" onClick={() => goTo({ ...v, type: "volcano" })}>{v.name}</button>
                <a className="num text-soft hover:text-ink" href={v.alertUrl!} target="_blank" rel="noreferrer">{tr("{a}, aviation {b}", { a: tr(v.alertLevel!.toLowerCase()), b: tr(v.alertColor!.toLowerCase()) })}</a>
              </li>
            ))}</ul>
            <p className="mt-2 text-[12.5px] text-muted">{tr("{n} volcanoes active in the last 12,000 years are on the map. No open global feed of alert levels exists; other countries publish their own.", { n: numText(data.length) })}</p>
            {sources.map((x) => <Source key={x.dataset} s={x} />)}
          </>
        );
      }}</Async>
    </Block>
  );
}

// ─── Hydrology ────────────────────────────────────────────────────────────

const RIVERS = [["Amazon at Óbidos", -1.95, -55.51], ["Congo at Kinshasa", -4.3, 15.3], ["Mekong at Phnom Penh", 11.58, 104.94], ["Danube at Budapest", 47.5, 19.05]] as const;

export function Hydrology() {
  const s = useStore((x) => x.selection);
  const events = useApi<EventsResponse>("/api/events", 300_000);
  const c = useConvert();
  const f = useFmt();
  const r = usePoint("flood", s);
  const water = events.data?.data.filter((e) => e.open && (e.kind === "flood" || e.kind === "drought")) ?? [];
  return (
    <>
      {!s && <Intro title="Rivers and lakes">Click a river to see how much water the GloFAS model says it carries. Almost no river on Earth has a public live gauge, so these are model values.</Intro>}
      <PlaceHeader prompt="Click on or near a river, or search for one by name." />
      {!s && <div className="flex flex-wrap gap-1.5 py-5">{RIVERS.map(([name, lat, lon]) => <button key={name} className="btn" onClick={() => goTo({ name: tr(name), lat, lon, type: "city" })}>{tr(name)}</button>)}</div>}
      {s && (
        <Block title="River discharge">
          <Async of={r} height={220}>{({ data: d, source }) => {
            const q = d.daily!, today = Date.parse(source.observedAt!);
            const i = q.time.findIndex((t) => wall(String(t)) === today);
            const cur = n(q.river_discharge[i]);
            if (q.river_discharge.every((v) => v == null)) return <Empty>No modelled river in this 5 km cell.</Empty>;
            return (
              <>
                <p className="num"><strong className="text-[22px] font-semibold">{f(cur, "m³/s", cur != null && cur < 10 ? 2 : 0)}</strong> <span className="text-[12.5px] text-muted">{tr("modelled for today")}</span></p>
                <Chart title="Discharge" unit={c.unit("m³/s")} zero at={today} atLabel="today" xFormat={fullDay} tickFormat={dayOnly} band={{ name: "Ensemble range", color: "rgba(43,153,217,0.25)", points: q.time.map((t, k) => [wall(String(t)), n(q.river_discharge_min[k]) == null ? null : c.value(Number(q.river_discharge_min[k]), "m³/s"), n(q.river_discharge_max[k]) == null ? null : c.value(Number(q.river_discharge_max[k]), "m³/s")]) }} series={[{ name: "Discharge", points: c.points(q.time, q.river_discharge, "m³/s") }]} />
                <p className="text-[12.5px] text-muted">{tr("Before today the model uses analysed weather; after it, forecast weather. If the value looks too small, click closer to the main channel.")}</p>
                <Source s={source} />
              </>
            );
          }}</Async>
        </Block>
      )}
      <Block title="Flood and drought alerts">
        <Async of={events}>{(d) => <>{water.length ? water.slice(0, 12).map((e) => <EventRow key={e.id} e={e} />) : <NoneListed sources={d.sources} what="open flood or drought alerts" />}{d.sources.filter((x) => x.dataset === "gdacs").map((x) => <Source key={x.dataset} s={x} />)}</>}</Async>
      </Block>
      <Block title="Satellite views of water"><div className="flex flex-wrap gap-1.5">
        <button className="btn" onClick={() => set({ gibs: "MODIS_Combined_Flood_2-Day", field: null })}>{tr("Flood water")}</button>
        <button className="btn" onClick={() => set({ gibs: "SMAP_L4_Analyzed_Surface_Soil_Moisture", field: null })}>{tr("Soil moisture")}</button>
        <button className="btn" onClick={() => set({ gibs: null })}>{tr("Remove")}</button>
      </div></Block>
    </>
  );
}

// ─── Cryosphere ───────────────────────────────────────────────────────────

export function Cryosphere() {
  return (
    <>
      <Intro title="Ice and snow">Sea ice extent has been measured from space every few days since 1978. Compare any year with the 1981 to 2010 range.</Intro>
      <LayerPicker ids={["seaice", "snowdepth"]} />
      <Ice pole="north" title="Arctic sea ice" /><Ice pole="south" title="Antarctic sea ice" />
      <Block title="From satellites"><div className="flex flex-wrap gap-1.5">
        <button className="btn" onClick={() => set({ gibs: "VIIRS_NOAA20_NDSI_Snow_Cover", field: null })}>{tr("Snow cover")}</button>
        <button className="btn" onClick={() => set({ gibs: "AMSRU2_Sea_Ice_Concentration_12km", field: null })}>{tr("Sea ice archive")}</button>
        <button className="btn" onClick={() => flyTo(84, 0, 2.2)}>{tr("Go to the Arctic")}</button>
        <button className="btn" onClick={() => flyTo(-84, 0, 2.2)}>{tr("Go to Antarctica")}</button>
      </div>
      <p className="mt-2.5 text-[12.5px] text-muted">{tr("The white outlines are glaciers and ice sheets from Natural Earth. They show one moment, not retreat. Permafrost and glacier change need datasets that are not connected yet.")}</p></Block>
    </>
  );
}

const doy = (i: number) => Date.UTC(2000, 0, 1 + i);
const md = wallFmt({ day: "numeric", month: "short" });
const mon = wallFmt({ month: "short" });

function Ice({ pole, title }: { pole: "north" | "south"; title: string }) {
  const r = useApi<Envelope<SeaIce>>(`/api/seaice/${pole}`);
  const [cmp, setCmp] = useState("2012");
  return (
    <Block title={title} aside={<label className="text-[12px] text-muted">{tr("Compare with")} <select className="field min-h-8" value={cmp} onChange={(e) => setCmp(e.target.value)}>{Object.keys(r.data?.data.years ?? { 2012: 1 }).reverse().map((y) => <option key={y}>{y}</option>)}</select></label>}>
      <Async of={r} height={230}>{({ data: d, source }) => {
        const cur = d.latest.date.slice(0, 4);
        const pts = (a: (number | null)[]): Datum[] => a.map((v, i) => [doy(i), v] as Datum).filter((p) => p[1] != null);
        return (
          <>
            <p className="num"><strong className="text-[22px] font-semibold">{numText(d.latest.extent, 2)} {unitText("million km²")}</strong> <span className="text-[12.5px] text-muted">{tr("{date}, {rank} lowest of {of} years for the date", { date: fullDay(wall(d.latest.date)), rank: isEnglish() ? `${d.latest.rank}${["th", "st", "nd", "rd"][(d.latest.rank % 100 > 10 && d.latest.rank % 100 < 14) || d.latest.rank % 10 > 3 ? 0 : d.latest.rank % 10]}` : d.latest.rank, of: d.latest.of })}</span></p>
            <Chart title="Extent through the year" unit="million km²" height={190} zero xFormat={md} tickFormat={mon} band={{ name: "1981-2010, middle 80%", points: d.median.map((_, i) => [doy(i), d.low[i], d.high[i]]) }} series={[{ name: cur, points: pts(d.years[cur]) }, ...(cmp !== cur && d.years[cmp] ? [{ name: cmp, points: pts(d.years[cmp]) }] : [])]} />
            <Source s={source} />
          </>
        );
      }}</Async>
    </Block>
  );
}

// ─── Climate ──────────────────────────────────────────────────────────────

const month = (i: number, how: "short" | "long") => (Number.isInteger(i) && i >= 0 && i < 12 ? dateText(Date.UTC(2000, i, 1), { month: how, timeZone: "UTC" }) : "");

export function Climate() {
  const s = useStore((x) => x.selection);
  return (
    <>
      {!s && <Intro title="A changing climate">Measured gases and temperatures for the whole planet, and the climate of any place you pick.</Intro>}
      <PlaceHeader prompt="Click a place to see its climate zone, seasons, warming and a projection to 2050." />
      {s && <Local s={s} />}
      <IndicatorBlock id="gistemp" title="Global temperature" /><IndicatorBlock id="co2" title="Carbon dioxide" change="ppm" /><IndicatorBlock id="ch4" title="Methane" change="ppb" /><IndicatorBlock id="sealevel" title="Sea level" change="mm" />
      <Block title="Land and air from satellites"><div className="flex flex-wrap gap-1.5">
        {([["MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual", "Land cover"], ["MODIS_Terra_NDVI_8Day", "Vegetation"], ["MODIS_Combined_Value_Added_AOD", "Aerosols"]] as const).map(([id, l]) => <button key={id} className="btn" onClick={() => set({ gibs: id, field: null })}>{tr(l)}</button>)}
        <button className="btn" onClick={() => set({ gibs: null, field: "sstanom" })}>{tr("Sea temperature anomaly")}</button>
      </div></Block>
    </>
  );
}

function Local({ s }: { s: Selection }) {
  const c = useConvert();
  const f = useFmt();
  const now = useNow();
  const r = usePoint("archive", s, "&start=1995-01-01&end=2024-12-31");
  const [old, setOld] = useState(false);
  const before = usePoint("archive", old ? s : null, "&start=1950-01-01&end=1979-12-31");
  const [future, setFuture] = useState(false);
  const proj = usePoint("projection", future ? s : null);
  return (
    <>
      <Block title="Climate here, 1995 to 2024">
        <Async of={r} height={360}>{({ data: d, source }) => {
          const time = d.daily!.time as string[], T = d.daily!.temperature_2m_mean as (number | null)[], P = d.daily!.precipitation_sum as (number | null)[];
          const norm = monthlyNormals(time, T, P);
          if (!norm) return <Empty>ERA5 has no complete record for this point.</Empty>;
          const k = koppen(norm, s.lat);
          const wet = [...norm.months].map((m, i) => ({ i, p: m.p })).sort((a, b) => b.p - a.p);
          const tropical = k.code.startsWith("A");
          const years = annual(time, T, "mean");
          const slope = trendPerDecade(years);
          const past = before.data ? annual(before.data.data.daily!.time as string[], before.data.data.daily!.temperature_2m_mean as (number | null)[], "mean") : [];
          const mean = (a: [number, number][]) => a.reduce((x, y) => x + y[1], 0) / a.length;
          return (
            <>
              <p><strong className="text-[18px] font-semibold">{tr(k.name)}</strong> <span className="text-[12.5px] text-muted">{tr("Köppen-Geiger {c}", { c: k.code })}</span></p>
              <p className="mt-1 text-[13px] text-soft">
                {tropical && `${tr("Seasons here are wet and dry, not warm and cold.")} `}{tr("The wettest month is {a}, the driest {b}.", { a: month(wet[0].i, "long"), b: month(wet[11].i, "long") })}
                {now > 0 && !tropical && ` ${tr("It is astronomical {s} now.", { s: tr(astronomicalSeason(s.lat, new Date(now))) })}`}
              </p>
              <Chart title="Mean temperature by month" unit={c.unit("°C")} height={130} xKind="linear" xFormat={(x) => month(x, "long")} tickFormat={(x) => month(x, "short").slice(0, 1).toUpperCase()} series={[{ name: "Temperature", points: norm.months.map((m, i) => [i, c.value(m.t, "°C")]) }]} />
              <Chart title="Precipitation by month" unit={c.unit("mm")} height={120} xKind="linear" xFormat={(x) => month(x, "long")} tickFormat={(x) => month(x, "short").slice(0, 1).toUpperCase()} series={[{ name: "Precipitation", kind: "bar", points: norm.months.map((m, i) => [i, c.value(m.p, "mm")]) }]} />
              <Chart title="Yearly mean temperature" unit={c.unit("°C")} height={130} xKind="linear" xFormat={String} series={[{ name: "Yearly mean", points: years.map(([y, v]) => [y, c.value(v, "°C")]) }]} />
              {slope != null && <p className="num text-[13px] text-soft">{tr("Linear trend over these 30 years: {v} per decade.", { v: `${slope >= 0 ? "+" : ""}${f(slope, "Δ°C", 2)}` })}</p>}
              {past.length > 0 && <p className="num mt-1 text-[13px] text-soft">{tr("Compared with 1950 to 1979: {v}.", { v: `${mean(years) - mean(past) >= 0 ? "+" : ""}${f(mean(years) - mean(past), "Δ°C", 1)}` })}</p>}
              {!old && <button className="btn mt-2" onClick={() => setOld(true)}>{tr("Compare with 1950 to 1979")}</button>}
              {old && before.loading && <p className="text-[13px] text-muted">{tr("Loading 1950 to 1979")}</p>}
              {before.error && <p className="text-[13px] text-bad">{trAny(before.error)}</p>}
              <p className="mt-2 text-[12.5px] text-muted">{tr("The climate class is worked out here from ERA5 monthly averages, so it is an estimate for a grid cell, not a surveyed map.")}</p>
              <Source s={source} />
            </>
          );
        }}</Async>
      </Block>
      <Block title="Projection to 2050">
        {!future ? <button className="btn" onClick={() => setFuture(true)}>{tr("Load the projection")}</button> : (
          <Async of={proj} height={200}>{({ data: d, source }) => {
            const y = annual(d.daily!.time as string[], d.daily!.temperature_2m_mean as (number | null)[], "mean");
            const part = (a: number, b: number) => y.filter(([x]) => x >= a && x <= b).map((p) => p[1]).reduce((m, v, _, l) => m + v / l.length, 0);
            return (
              <>
                <Chart title="Yearly mean in one climate model" unit={c.unit("°C")} xKind="linear" xFormat={String} at={2026} atLabel="2026" series={[{ name: "MRI-AGCM3-2-S", points: y.map(([a, v]) => [a, c.value(v, "°C")]) }]} />
                <p className="num text-[13px] text-soft">{tr("2040 to 2049 against 1990 to 1999: {v} warmer in this model.", { v: f(part(2040, 2049) - part(1990, 1999), "Δ°C", 1) })}</p>
                <p className="mt-1 text-[12.5px] text-muted">{tr("One model, one high-emissions scenario. It describes a possible climate, not the weather of any given year.")}</p>
                <Source s={source} />
              </>
            );
          }}</Async>
        )}
      </Block>
    </>
  );
}

// ─── Space weather ────────────────────────────────────────────────────────

const hm = (x: number) => dateText(x, { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
const stamp = (x: number) => utcText(x);
const SCALE: Record<string, string> = { R: "Radio blackouts", S: "Radiation storms", G: "Geomagnetic storms" };
const LEVEL = ["none", "minor", "moderate", "strong", "severe", "extreme"];

export function Space() {
  const r = useApi<Envelope<SpaceWeather>>("/api/space", 60_000);
  const cme = useApi<Envelope<Cme[]>>("/api/cmes", 3600_000);
  const now = useNow();
  return (
    <>
      <Intro title="Weather from the Sun">Solar wind is measured 1.5 million km upstream, so what you see here reaches Earth about an hour later.</Intro>
      <LayerPicker ids={["aurora"]} />
      <Async of={r} height={500}>{({ data: d, source }) => {
        const last = (p: [string, number][]) => p[p.length - 1]?.[1];
        const kpNow = d.kp.filter((k) => k.kind !== "predicted").at(-1);
        const bz = last(d.bz);
        return (
          <>
            <Block title="NOAA scales now">
              <dl>{(["G", "S", "R"] as const).map((k) => { const v = d.scales[k]; return <Row key={k} label={SCALE[k]}>{v == null ? tr("not reported") : v === "0" ? tr("none") : `${k}${v}, ${tr(LEVEL[Number(v)])}`}</Row>; })}</dl>
              <Source s={source} />
            </Block>
            <Block title="Solar wind">
              <dl>
                <Row label="Speed">{last(d.speed) == null ? "—" : `${Math.round(last(d.speed))} ${unitText("km/s")}`}</Row>
                <Row label="Density">{last(d.density) == null ? "—" : `${numText(last(d.density), 1)} ${unitText("protons/cm³")}`}</Row>
                <Row label="Magnetic field, north-south">{bz == null ? "—" : `${numText(bz, 1)} ${unitText("nT")}`}</Row>
                <Row label="Measured by">{d.spacecraft ?? "—"}</Row>
              </dl>
              {bz != null && <p className="mt-1 text-[12.5px] text-muted">{bz < -5 ? tr("The field points firmly south, which lets solar wind energy into the magnetosphere.") : bz < 0 ? tr("The field points slightly south.") : tr("The field points north, which shields the magnetosphere.")}</p>}
              <Chart title="Speed, last 24 h" unit="km/s" height={120} xFormat={stamp} tickFormat={hm} series={[{ name: "Speed", points: ms(d.speed) }]} />
              <Chart title="North-south field, last 24 h" unit="nT" height={120} zero xFormat={stamp} tickFormat={hm} series={[{ name: "Bz", points: ms(d.bz) }]} />
            </Block>
            <Block title="Geomagnetic activity">
              <p className="num"><strong className="text-[22px] font-semibold">Kp {kpNow ? numText(kpNow.kp, 1) : "—"}</strong> <span className="text-[12.5px] text-muted">{tr("storms begin at 5")}</span></p>
              <Chart title="Kp index every 3 hours" unit="" height={140} domain={[0, 9]} xFormat={stamp} tickFormat={dayOnly} at={now || null} atLabel="forecast after" hline={{ y: 5, label: "storm level" }} series={[{ name: "Kp", kind: "bar", points: d.kp.map((k) => [Date.parse(k.time), k.kp]) }]} />
            </Block>
            <Block title="Solar flares">
              <Chart title="X-ray flux, last 6 h" unit="W/m²" log height={130} domain={[1e-9, 1e-3]} format={(v) => v.toExponential(0)} xFormat={stamp} tickFormat={hm} series={[{ name: "0.1-0.8 nm", points: ms(d.xray) }]} />
              <p className="text-[12.5px] text-muted">{tr("M class starts at 1e-5 and X class at 1e-4.")}</p>
              <ul className="num mt-2">{d.flares.slice(0, 6).map((x) => <li key={x.begin} className="row text-[13px]"><span>{utcText(x.peak ?? x.begin)}</span><span>{x.cls ?? tr("in progress")}</span></li>)}</ul>
            </Block>
          </>
        );
      }}</Async>
      <Block title="Coronal mass ejections, last 14 days">
        <Async of={cme}>{({ data, source }) => (
          <>
            {data.slice(0, 5).map((e) => <details key={e.id} className="border-b border-line py-2 text-[13px]"><summary className="num flex justify-between gap-3 rounded"><span>{utcText(e.start)}</span><span className="text-muted">{e.speed == null ? tr("speed not analysed") : `${Math.round(e.speed)} ${unitText("km/s")}`}</span></summary><p className="py-1.5 text-soft">{!isEnglish() && e.note && <span className="block text-muted">{tr("Written by NASA, in English:")}</span>}{e.note || tr("No note.")}</p><a className="link" href={e.link} target="_blank" rel="noreferrer">{tr("Analysis at NASA DONKI")}</a></details>)}
            {!data.length && <Empty>None catalogued.</Empty>}
            <p className="mt-2 text-[12.5px] text-muted">{tr("{n} catalogued. Most miss the Earth.", { n: data.length })}</p>
            <Source s={source} />
          </>
        )}</Async>
      </Block>
      <IndicatorBlock id="solarcycle" title="Sunspot cycle" />
    </>
  );
}

// ─── Disasters ────────────────────────────────────────────────────────────

export function Disasters() {
  const r = useApi<EventsResponse>("/api/events", 300_000);
  const fires = useApi<{ data: { total: number }; source: Provenance }>("/api/fires", 1800_000);
  const eventId = useStore((s) => s.eventId);
  const now = useNow();
  const [kind, setKind] = useState("all");
  const [level, setLevel] = useState("all");
  const [max, setMax] = useState(25);
  const [shown, setShown] = useState(eventId);
  if (shown !== eventId) setShown(eventId);
  return (
    <>
      <Intro title="Natural events">Reported by USGS, GDACS, NASA EONET and the US National Hurricane Center. Severity is always the provider&apos;s own.</Intro>
      <Async of={r} height={420}>{({ data, sources }) => {
        const kinds = [...new Set(data.map((e) => e.kind))].sort();
        const list = data.filter((e) => (kind === "all" || e.kind === kind) && (level === "all" || e.alert === "red" || e.alert === "orange"));
        const p = data.find((e) => e.id === eventId);
        return (
          <>
            {p && (
              <article className="mb-5 rounded-md bg-deep p-3.5">
                <h2 className="text-[16px] font-semibold">{trAny(p.title)}</h2>
                <dl className="mt-1">
                  <Row label="Type">{tr(p.kind)}</Row>
                  <Row label="Severity">{trAny(p.severity ?? "not given")}</Row>
                  <Row label="Alert">{tr(p.alert ?? "none issued")}</Row>
                  <Row label="Status">{p.kind === "earthquake" ? tr("single event") : p.open ? tr("ongoing") : tr("closed")}</Row>
                  <Row label="Began">{utcText(p.startedAt)}</Row>
                  <Row label="Last update">{p.updatedAt ? utcText(p.updatedAt) : tr("not given")}</Row>
                  <Row label="Reported by">{p.provider}</Row>
                </dl>
                {p.track && <details className="mt-2 text-[12.5px]"><summary className="w-fit rounded text-soft">{tr("Timeline, {n} positions", { n: p.track.length })}</summary><ol className="num mt-1 max-h-40 overflow-y-auto text-muted">{[...p.track].reverse().map(([lon, lat, t]) => <li key={t + lon} className="flex justify-between py-0.5"><span>{utcText(t)}</span><span>{lat.toFixed(1)}, {lon.toFixed(1)}</span></li>)}</ol></details>}
                <a className="link mt-2 inline-block text-[13px]" href={p.url} target="_blank" rel="noreferrer">{tr("Original report")}</a>
              </article>
            )}
            <div className="flex flex-wrap gap-1.5">
              <select aria-label={tr("Event type")} className="field" value={kind} onChange={(e) => { setKind(e.target.value); setMax(25); }}><option value="all">{tr("All types")}</option>{kinds.map((k) => <option key={k} value={k}>{((w) => w[0].toUpperCase() + w.slice(1))(tr(k))} ({data.filter((e) => e.kind === k).length})</option>)}</select>
              <select aria-label={tr("Severity")} className="field" value={level} onChange={(e) => { setLevel(e.target.value); setMax(25); }}><option value="all">{tr("Any alert level")}</option><option value="high">{tr("Orange and red")}</option></select>
            </div>
            <p className="pb-1 pt-3 text-[12.5px] text-muted">{tr("{n} events, most recently updated first", { n: list.length })}</p>
            {list.slice(0, max).map((e) => <EventRow key={e.id} e={e} selected={e.id === eventId} />)}
            {!list.length && <Empty>No events match these filters.</Empty>}
            {list.length > max && <button className="btn mt-2" onClick={() => setMax(max + 50)}>{tr("Show more")}</button>}
            <div className="mt-3">{sources.map((s) => <Source key={s.dataset} s={s} />)}</div>
          </>
        );
      }}</Async>
      <div className="mt-5"><Block title="Fires seen from space"><Async of={fires}>{({ data, source }) => <><p className="text-[13px] text-soft"><strong className="num text-[18px] font-semibold text-ink">{numText(data.total)}</strong> {tr("hot spots in the last 24 hours")}{now > 0 && source.observedAt ? `, ${tr("newest {t}", { t: ago(source.observedAt, now) })}` : ""}.</p><Source s={source} /></>}</Async></Block></div>
      <p className="border-t border-line pt-4 text-[12.5px] text-muted">{tr("This page is not a warning service. In an emergency follow your national authorities.")}</p>
    </>
  );
}
