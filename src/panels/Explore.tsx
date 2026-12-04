"use client";
import Link from "next/link";
import { astronomicalSeason, dayLengthHours, moonPhase, solarElevation, subsolarPoint } from "@/lib/geo";
import { WEATHER } from "@/lib/climate";
import { useStore } from "@/lib/store";
import { flyTo } from "@/map/controller";
import { coordText, isEnglish, numText, place as placeName, tr, trAny } from "@/i18n/text";
import { goTo, typeName } from "@/ui/Search";
import { Async, Block, Row, Source, useFmt, useNow } from "@/ui/bits";
import { Intro, PlaceHeader, usePlace, usePoint } from "./shared";

const TRY = [
  { name: "Lake Baikal", type: "lake", lat: 52.766, lon: 107.248, bbox: [103.71, 51.47, 109.96, 55.79] as [number, number, number, number] },
  { name: "Himalayas", type: "mountains", lat: 28.975, lon: 86.969, bbox: [75.52, 26.86, 95.66, 33.91] as [number, number, number, number] },
  { name: "Nile", type: "river", lat: 27.21, lon: 31.18, bbox: [30.3, 15.63, 33.99, 30.12] as [number, number, number, number] },
  { name: "Antarctica", type: "country", lat: -79.84, lon: 35.89 },
];
const hm = (h: number) => tr("{h} h {m} min", { h: Math.floor(h), m: String(Math.round((h % 1) * 60) % 60).padStart(2, "0") });
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export default function Explore() {
  const s = useStore((x) => x.selection);
  const time = useStore((x) => x.time);
  const now = useNow();
  const favorites = useStore((x) => x.prefs.favorites);
  const place = usePlace(s);
  const wx = usePoint("forecast", s, "", 900_000);
  const f = useFmt();
  const t = new Date(time ?? now);

  if (!s) {
    const sun = subsolarPoint(t);
    return (
      <>
        <Intro title="The planet, right now">Drag to turn the Earth, scroll to zoom, and click anywhere to see what is there.</Intro>
        {now > 0 && (
          <Block title="Sun and season">
            <dl>
              <Row label="Sun overhead at">{coordText(sun.lat, sun.lon, 1)}</Row>
              <Row label="Northern Hemisphere">{cap(tr(astronomicalSeason(1, t)))}</Row>
              <Row label="Southern Hemisphere">{cap(tr(astronomicalSeason(-1, t)))}</Row>
              <Row label="Moon">{tr("{phase}, {n}% lit", { phase: tr(moonPhase(t).name), n: Math.round(moonPhase(t).illuminated * 100) })}</Row>
            </dl>
            <p className="mt-2 text-[12.5px] text-muted">{tr("Seasons here are astronomical. The tropics follow wet and dry seasons instead: pick a place and open")}{" "}<Link className="link" href="/climate">{tr("Climate")}</Link>{" "}{tr("to see its own pattern.")}</p>
          </Block>
        )}
        <Block title={favorites.length ? "Your places" : "Places to start"}>
          <div className="flex flex-wrap gap-1.5">
            {favorites.length
              ? favorites.map((p) => <button key={p.name + p.lat} className="btn" onClick={() => goTo({ ...p, type: "place" })}>{p.name}</button>)
              : TRY.map((p) => <button key={p.name} className="btn" onClick={() => goTo({ ...p, name: placeName(p.name) })}>{placeName(p.name)}</button>)}
          </div>
        </Block>
      </>
    );
  }

  const day = dayLengthHours(s.lat, t);
  const el = solarElevation(s.lat, s.lon, t);
  return (
    <>
      <PlaceHeader prompt="" />
      <Async of={wx} height={84}>{({ data: d, source }) => {
        const c = d.current!;
        return (
          <div className="pb-5">
            <p className="flex items-baseline gap-3"><span className="num text-[40px] font-semibold leading-none tracking-[-0.03em]">{f(c.temperature_2m as number, "°C")}</span><span className="text-[15px] text-soft">{tr(WEATHER[c.weather_code as number] ?? "")}</span></p>
            <p className="num mt-2 text-[13px] text-soft">{tr("Wind {a}, humidity {b}, pressure {c}", { a: f(c.wind_speed_10m as number, "m/s"), b: f(c.relative_humidity_2m as number, "%"), c: f(c.pressure_msl as number, "hPa") })}</p>
            <Source s={source} />
            <Link className="link text-[13px]" href="/weather">{tr("Open the full forecast")}</Link>
          </div>
        );
      }}</Async>
      <Async of={place}>{(p) => (
        <>
          <Block title="Geography">
            <dl>
              {p.elevation != null && <Row label={p.water ? "Surface elevation" : "Elevation"}>{f(p.elevation, "m", 0)}</Row>}
              {p.water?.areaKm2 ? <Row label="Lake area">{f(p.water.areaKm2, "km²", 0)}</Row> : null}
              {wx.data?.data.timezone && <Row label="Time zone">{wx.data.data.timezone}</Row>}
              {p.within.map((w) => <Row key={w.id} label={typeName(w.type)}>{placeName(w.name)}</Row>)}
            </dl>
            {p.sources.map((x) => <Source key={x.dataset} s={x} />)}
          </Block>
          {p.country && (
            <Block title={placeName(p.country.name, p.country.iso)} aside={p.country.iso && (
              // eslint-disable-next-line @next/next/no-img-element -- tiny remote flag, nothing to optimise
              <img src={`https://flagcdn.com/h20/${p.country.iso.toLowerCase()}.png`} height={20} alt={tr("Flag of {a}", { a: placeName(p.country.name, p.country.iso) })} className="h-5 rounded-[2px]" />
            )}>
              <dl>
                {(isEnglish() || trAny(p.country.formal ?? "") !== p.country.formal) && <Row label="Official name">{trAny(p.country.formal ?? "")}</Row>}
                <Row label="Status">{tr(p.country.status ?? "")}</Row>
                {p.country.capital && <Row label="Capital">{p.country.capital}</Row>}
                <Row label="Region">{tr(p.country.region ?? "")}</Row>
                {p.country.population != null && <Row label={tr("Population ({y})", { y: p.country.populationYear ?? tr("estimate") })}>{numText(p.country.population)}</Row>}
                {p.country.areaKm2 != null && <Row label="Area, from outline">{f(p.country.areaKm2, "km²", 0)}</Row>}
              </dl>
              <button className="btn mt-3" onClick={() => goTo({ ...p.country!, name: placeName(p.country!.name, p.country!.iso) })}>{tr("Show the whole country")}</button>
              <p className="mt-2 text-[12px] text-muted">{tr("Boundaries follow Natural Earth, which draws de facto control. They are not a legal position.")}</p>
            </Block>
          )}
        </>
      )}</Async>
      {now > 0 && (
        <Block title="Light">
          <dl>
            <Row label="Sun">{el > 0 ? tr("{n}° above the horizon", { n: el.toFixed(0) }) : el > -18 ? tr("Twilight, {n}° below the horizon", { n: Math.abs(el).toFixed(0) }) : tr("Night")}</Row>
            <Row label="Day length">{day === 24 ? tr("Midnight sun") : day === 0 ? tr("Polar night") : hm(day)}</Row>
            <Row label="Astronomical season">{cap(tr(astronomicalSeason(s.lat, t)))}</Row>
          </dl>
          <button className="btn mt-3" onClick={() => flyTo(s.lat, s.lon, 11)}>{tr("Zoom to this point")}</button>
        </Block>
      )}
    </>
  );
}
