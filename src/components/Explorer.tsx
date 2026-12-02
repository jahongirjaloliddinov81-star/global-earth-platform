"use client";

import {
  CloudSun, Compass, Database, Globe, Map as MapIcon, Maximize, Minus, Mountain, Orbit, PanelLeftClose, PanelLeftOpen, Plus, Satellite,
  Settings as SettingsIcon, Snowflake, Sprout, Sun, TriangleAlert, Waves, Waypoints, Wind, type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { EarthEvent, EventCategory } from "@/lib/events";
import { MAX_HOUR, sampleGrid, STEP_HOURS } from "@/lib/fields";
import { LAYERS, layerById, type SurfaceLayer } from "@/lib/layers";
import { SECTIONS, sectionById, type PlaceTab, type SectionId } from "@/lib/sections";
import { SOURCES } from "@/lib/sources";
import { ago, DEFAULT_UNITS, formatPoint, show, type Units } from "@/lib/units";
import { useJson, useNow, useStored } from "@/lib/use-data";
import { compass } from "@/lib/units";
import { fromComponents } from "@/lib/wind";
import EarthMap, { type EarthHandle, type LatLon, type Overlays } from "@/map/EarthMap";
import { auroraGrid, modelGrid } from "@/map/grids";
import { DEFAULT_PARTICLES } from "@/map/particles";
import { BASES, type BaseId } from "@/map/style";
import DataCenter from "./DataCenter";
import EventList from "./EventList";
import Legend from "./Legend";
import { Choice, Heading, Provenance, Resource, Slider, Toggle } from "./parts";
import PlacePanel from "./PlacePanel";
import Search from "./Search";
import SpacePanel from "./SpacePanel";
import Timeline from "./Timeline";

const ICONS: Record<SectionId, LucideIcon> = {
  explore: Globe, weather: CloudSun, atmosphere: Wind, oceans: Waves, geology: Mountain, water: Waypoints, ice: Snowflake, climate: Sprout,
  disasters: TriangleAlert, satellite: Satellite, space: Sun, data: Database, settings: SettingsIcon,
};

const DAY = 86_400_000;
const isoDay = (time: number) => new Date(time).toISOString().slice(0, 10);
const runStart = (run: string) => Date.UTC(+run.slice(0, 4), +run.slice(4, 6) - 1, +run.slice(6, 8), +run.slice(8, 10));

interface SavedPlace extends LatLon {
  name: string;
}
const NO_PLACES: SavedPlace[] = [];
const samePlace = (a: LatLon, b: LatLon) => Math.abs(a.lat - b.lat) < 0.005 && Math.abs(a.lon - b.lon) < 0.005;

const NO_EVENTS: EarthEvent[] = [];
const HOME: LatLon = { lat: 24, lon: 62 };
/** Zoom at which the whole Earth fills the space left by the panels. */
const homeZoom = () => 2.1 + Math.log2(Math.min(innerWidth >= 1024 ? innerWidth - 470 : innerWidth, innerHeight - 180) / 680);
const OVERLAYS: Overlays = { particles: true, labels: true, night: false, rivers: false, plates: false, quakes: false, events: false };

/** The view encoded in a shared link. Anything invalid is ignored. */
function readLink() {
  const q = new URLSearchParams(location.search);
  const num = (key: string, limit: number) => {
    const text = q.get(key);
    const value = Number(text);
    return text && Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
  };
  const point = (latKey: string, lonKey: string): LatLon | null => {
    const lat = num(latKey, 90);
    const lon = num(lonKey, 180);
    return lat !== null && lon !== null ? { lat, lon } : null;
  };
  const section = sectionById(q.get("s"));
  const base = q.get("base");
  return {
    section,
    layer: layerById(q.has("layer") ? q.get("layer") : (section.open?.layer ?? null)),
    base: base && Object.hasOwn(BASES, base) ? (base as BaseId) : "satellite",
    flat: q.get("map") === "flat",
    selected: point("lat", "lon"),
    start: { at: point("clat", "clon") ?? point("lat", "lon") ?? HOME, zoom: num("z", 13) ?? homeZoom() },
  };
}

const WIDE = "(min-width: 1024px)";
const onWide = (listener: () => void) => {
  const query = matchMedia(WIDE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};
/** True where panels sit beside the Earth instead of over it. */
const useWide = () => useSyncExternalStore(onWide, () => matchMedia(WIDE).matches);

export default function Explorer() {
  const [link] = useState(readLink);
  const earth = useRef<EarthHandle>(null);
  const now = useNow();
  const [units, setUnits] = useStored<Units>("atmosphere.units", DEFAULT_UNITS);
  const [places, setPlaces] = useStored<SavedPlace[]>("atmosphere.places", NO_PLACES);

  const [section, setSection] = useState(link.section);
  const [panelOpen, setPanelOpen] = useState(() => innerWidth >= 1024);
  const [flat, setFlat] = useState(link.flat);
  const [base, setBase] = useState<BaseId>(link.base);
  const [layer, setLayer] = useState<SurfaceLayer | null>(link.layer);
  const [opacity, setOpacity] = useState(0.8);
  const [overlays, setOverlays] = useState<Overlays>(() => ({ ...OVERLAYS, ...link.section.open?.overlays }));
  const [particles, setParticles] = useState(DEFAULT_PARTICLES);
  const [pickedHour, setPickedHour] = useState<number | null>(null);
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ at: LatLon; name: string | null } | null>(link.selected && { at: link.selected, name: null });
  const [tab, setTab] = useState<PlaceTab>(link.section.tab);
  const [eventId, setEventId] = useState<string | null>(null);
  const [view, setView] = useState(link.start);
  const [hovered, setHovered] = useState<LatLon | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  // Weather model run and time step.
  const gfs = useJson<{ run: string; publishedAt: string | null }>("/api/gfs", 10 * 60_000);
  const run = gfs.data?.run ?? null;
  const runTime = run ? runStart(run) : now;
  const nowHour = Math.max(STEP_HOURS, Math.min(MAX_HOUR, Math.round((now - runTime) / 3_600_000 / STEP_HOURS) * STEP_HOURS));
  const hour = pickedHour === null ? nowHour : Math.max(nowHour, pickedHour);
  const usesModel = layer?.type === "field" || overlays.particles;

  const latestDate = layer?.type === "imagery" ? isoDay(now - layer.delayDays * DAY) : isoDay(now - DAY);
  const date = pickedDate ?? latestDate;
  const auroraStamp = String(Math.floor(now / (5 * 60_000)));

  // Events load only when they are on the map.
  const quakes = useJson<{ generatedAt: string; events: EarthEvent[] }>(overlays.quakes ? "/api/quakes" : null, 60_000);
  const gdacs = useJson<{ retrievedAt: string; events: EarthEvent[] }>(overlays.events ? "/api/events?source=gdacs" : null, 10 * 60_000);
  const eonet = useJson<{ retrievedAt: string; events: EarthEvent[] }>(overlays.events ? "/api/events?source=eonet" : null, 10 * 60_000);
  const [minMagnitude, setMinMagnitude] = useState(2.5);
  const [category, setCategory] = useState<EventCategory | "all">("all");
  const quakeList = useMemo(
    () => (quakes.data?.events ?? NO_EVENTS).filter((e) => e.magnitude! >= minMagnitude),
    [quakes.data, minMagnitude],
  );
  const allEvents = useMemo(
    () => [...(gdacs.data?.events ?? NO_EVENTS), ...(eonet.data?.events ?? NO_EVENTS)].sort((a, b) => b.updated.localeCompare(a.updated)),
    [gdacs.data, eonet.data],
  );
  const categories = useMemo(() => [...new Set(allEvents.map((e) => e.category))].sort(), [allEvents]);
  const eventList = useMemo(() => (category === "all" ? allEvents : allEvents.filter((e) => e.category === category)), [allEvents, category]);

  // Keep the address bar in step with the view, so the link can be shared.
  useEffect(() => {
    const q = new URLSearchParams({ s: section.id, layer: layer?.id ?? "none", base });
    if (flat) q.set("map", "flat");
    if (selected) {
      q.set("lat", selected.at.lat.toFixed(2));
      q.set("lon", selected.at.lon.toFixed(2));
    }
    q.set("clat", view.at.lat.toFixed(2));
    q.set("clon", view.at.lon.toFixed(2));
    q.set("z", view.zoom.toFixed(1));
    history.replaceState(null, "", `?${q}`);
  }, [section, layer, base, flat, selected, view]);

  // Value under the pointer, read from the same numbers the colours are drawn from.
  const [reading, setReading] = useState<string | null>(null);
  useEffect(() => {
    if (!hovered || !layer || layer.type === "imagery" || (layer.type === "field" && !run)) return;
    let current = true;
    const grids = layer.type === "aurora" ? [auroraGrid(auroraStamp)] : layer.fields.map((id) => modelGrid(run!, hour, id));
    Promise.all(grids).then(
      (g) => {
        if (!current) return;
        const [a, b] = g.map((grid) => sampleGrid(grid, hovered.lat, hovered.lon));
        const wind = b === undefined ? null : fromComponents(a, b);
        setReading(wind ? `${show("speed", wind.speed, units)} from ${compass(wind.direction)}` : `${show(layer.quantity, a, units)}${layer.quantity === "rain" ? "/h" : ""}`);
      },
      () => current && setReading(null),
    );
    return () => {
      current = false;
      setReading(null);
    };
  }, [hovered, layer, run, hour, units, auroraStamp]);

  const openSection = (id: SectionId) => {
    const next = sectionById(id);
    setPanelOpen(section.id !== id || !panelOpen);
    setSection(next);
    setTab(next.tab);
    if (next.open) {
      setLayer(layerById(next.open.layer));
      setPickedDate(null);
      setOverlays((o) => ({ ...o, ...next.open!.overlays }));
      setEventId(null);
    }
  };
  const goTo = (at: LatLon, name: string | null, zoom: number) => {
    setSelected({ at, name });
    setEventId(null);
    earth.current?.flyTo(at, zoom);
    if (innerWidth < 1024) setPanelOpen(false);
  };
  const openEvent = (event: EarthEvent) => {
    if (event.id === eventId) return setEventId(null);
    setEventId(event.id);
    setSelected(null);
    setPanelOpen(true);
    earth.current?.flyTo(event, Math.max(view.zoom, 4));
  };
  const openEventId = (id: string) => {
    const event = [...quakeList, ...eventList].find((e) => e.id === id);
    if (!event) return;
    setSection(sectionById(event.source === "usgs" ? "geology" : "disasters"));
    if (id !== eventId) openEvent(event);
  };
  const chooseLayer = (next: SurfaceLayer | null) => {
    setLayer(next);
    setPickedDate(null);
  };
  const toggle = (key: keyof Overlays) => (on: boolean) => setOverlays((o) => ({ ...o, [key]: on }));
  const setUnit = <K extends keyof Units>(key: K) => (value: Units[K]) => setUnits({ ...units, [key]: value });
  const onSelect = useCallback((at: LatLon) => {
    setSelected({ at, name: null });
    setEventId(null);
    if (innerWidth < 1024) setPanelOpen(false);
  }, []);

  const openedEvent = eventId ? [...quakeList, ...eventList].find((e) => e.id === eventId) : undefined;
  const isSaved = selected !== null && places.some((p) => samePlace(p, selected.at));
  const savePlace = (name: string) => {
    if (!selected) return;
    setPlaces(isSaved ? places.filter((p) => !samePlace(p, selected.at)) : [{ name, ...selected.at }, ...places].slice(0, 50));
  };
  // Matches the panel sizes in the markup below.
  const wide = useWide();
  const padding = wide
    ? { top: 56, right: selected ? 392 : 56, bottom: layer || usesModel ? 120 : 16, left: panelOpen ? 416 : 80 }
    : { top: 56, right: 0, bottom: (panelOpen || selected ? innerHeight * 0.58 : 120) + 60, left: 0 };
  const sectionLayers = section.id === "explore" ? [...LAYERS] : section.layers.map((id) => layerById(id)!);
  const round = "grid size-10 place-items-center text-ink hover:bg-raised";

  return (
    <main className="relative h-dvh overflow-hidden">
      <h1 className="sr-only">ATMOSPHERE, a living digital planet</h1>
      <EarthMap
        ref={earth} projection={flat ? "mercator" : "globe"} base={base} layer={layer} opacity={opacity} overlays={overlays} particles={particles}
        run={run} hour={hour} date={date} time={usesModel && run ? runTime + hour * 3_600_000 : now} auroraStamp={auroraStamp} quakes={quakeList} events={eventList}
        selected={openedEvent ?? selected?.at ?? null} start={link.start} onSelect={onSelect} onEvent={openEventId} onHover={setHovered}
        onMove={(at, zoom) => setView({ at, zoom })} onProblem={setProblem} padding={padding}
      />

      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center gap-3 p-3 lg:pl-24">
        <p aria-hidden className="hidden shrink-0 text-lg font-semibold tracking-[0.18em] drop-shadow-[0_1px_6px_rgb(5_9_20)] md:block">ATMOSPHERE</p>
        <div className="pointer-events-auto flex flex-1 md:justify-center">
          <Search onPick={(r) => goTo(r, r.name, r.zoom)} />
        </div>
      </header>

      <nav aria-label="Sections" className="surface absolute inset-x-0 bottom-0 z-30 flex overflow-x-auto border-x-0 border-b-0 lg:inset-y-0 lg:right-auto lg:w-20 lg:flex-col lg:overflow-y-auto lg:border-y-0">
        <span aria-hidden className="hidden h-14 shrink-0 place-items-center lg:grid"><Orbit className="size-6 text-accent" /></span>
        {SECTIONS.map(({ id, name }) => {
          const Icon = ICONS[id];
          const on = section.id === id;
          return (
            <button
              key={id} type="button" aria-current={on ? "page" : undefined} onClick={() => openSection(id)}
              className={`flex min-w-19 shrink-0 flex-col items-center gap-1 px-1 py-2 text-[11px] leading-tight lg:min-w-0 ${on ? "bg-raised text-ink" : "text-muted hover:text-ink"}`}
            >
              <Icon aria-hidden className={`size-5 ${on ? "text-accent" : ""}`} strokeWidth={1.6} />{name}
            </button>
          );
        })}
      </nav>

      {panelOpen ? (
        <aside aria-label={section.name} className="surface absolute inset-x-0 bottom-[3.75rem] z-20 flex max-h-[58dvh] flex-col rounded-t-xl lg:inset-x-auto lg:top-16 lg:bottom-4 lg:left-24 lg:max-h-none lg:w-80 lg:rounded-lg">
          <header className="flex items-start gap-2 p-4 pb-2">
            <div className="flex-1">
              <h2 className="text-lg leading-tight font-semibold">{section.name}</h2>
              <p className="mt-1 text-sm text-pretty text-muted">{section.about}</p>
            </div>
            <button type="button" onClick={() => setPanelOpen(false)} aria-label="Hide panel" className="p-1 text-muted hover:text-ink"><PanelLeftClose aria-hidden className="size-4.5" /></button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            {sectionLayers.length > 0 && (
              <fieldset className="mt-2">
                <legend className="mb-1 text-sm font-semibold">Layer</legend>
                {[null, ...sectionLayers].map((l) => (
                  <label key={l?.id ?? "none"} className={`-mx-2 flex cursor-pointer gap-2.5 rounded-md px-2 py-1.5 text-sm ${layer?.id === l?.id ? "bg-raised" : "hover:bg-raised/50"}`}>
                    <input type="radio" name="layer" checked={(layer?.id ?? null) === (l?.id ?? null)} onChange={() => chooseLayer(l)} className="mt-0.5 size-4 shrink-0 accent-accent" />
                    <span>{l?.name ?? "None"}{l && layer?.id === l.id && <span className="block text-xs text-muted">{l.about}</span>}</span>
                  </label>
                ))}
                {layer && <Slider label="Layer strength" value={opacity} min={0.2} max={1} step={0.05} text={`${Math.round(opacity * 100)}%`} onChange={setOpacity} />}
              </fieldset>
            )}

            {section.id === "explore" && (
              <fieldset className="mt-3">
                <legend className="mb-1 text-sm font-semibold">Base map</legend>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(BASES) as BaseId[]).map((id) => (
                    <button key={id} type="button" aria-pressed={base === id} title={BASES[id].about} onClick={() => setBase(id)} className={`rounded-md border px-2.5 py-1.5 text-left text-sm ${base === id ? "border-accent bg-raised" : "border-line text-muted hover:text-ink"}`}>
                      {BASES[id].name}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}

            {section.id === "geology" && (
              <>
                <Slider label="Smallest magnitude" value={minMagnitude} min={2.5} max={7} step={0.5} text={minMagnitude.toFixed(1)} onChange={setMinMagnitude} />
                <p className="text-xs text-muted">Circle size shows magnitude. Colour shows depth: <span className="text-[#f6c453]">shallow</span>, <span className="text-[#e8743b]">70 km</span>, <span className="text-[#d37bc9]">300 km</span>, <span className="text-[#9b92ee]">deeper</span>.</p>
                <Resource state={quakes} what="earthquakes">
                  {(d) => (
                    <>
                      <Heading>{quakeList.length} earthquakes</Heading>
                      <Provenance source="usgs">Feed made {ago(d.generatedAt, now)}</Provenance>
                      <EventList events={quakeList} selectedId={eventId} now={now} units={units} onOpen={openEvent} />
                    </>
                  )}
                </Resource>
              </>
            )}

            {section.id === "disasters" && (
              <>
                <label className="mt-2 block text-sm">
                  <span className="text-muted">Type of event</span>
                  <select value={category} onChange={(e) => setCategory(e.target.value as EventCategory | "all")} className="mt-1 h-9 w-full rounded-md border border-line bg-deep px-2">
                    <option value="all">All types</option>
                    {categories.map((c) => <option key={c}>{c}</option>)}
                  </select>
                </label>
                <Resource state={gdacs} what="GDACS events, which can take up to a minute">{(d) => <Provenance source="gdacs">Received {ago(d.retrievedAt, now)}. Dot colour is the GDACS alert level</Provenance>}</Resource>
                <Resource state={eonet} what="NASA EONET events">{(d) => <Provenance source="eonet">Received {ago(d.retrievedAt, now)}. EONET gives no alert level</Provenance>}</Resource>
                <p className="mt-1 text-xs text-muted">Both services can list the same event. Dates are the first and last report, so an event may be over.</p>
                {(gdacs.data || eonet.data) && <EventList key={category} events={eventList} selectedId={eventId} now={now} units={units} onOpen={openEvent} />}
              </>
            )}

            {section.id === "space" && <SpacePanel units={units} now={now} />}
            {section.id === "data" && <DataCenter now={now} run={gfs.data} />}

            {section.id === "settings" ? (
              <>
                <Choice label="Temperature" value={units.temperature} options={[["C", "°C"], ["F", "°F"]]} onChange={setUnit("temperature")} />
                <Choice label="Wind" value={units.wind} options={[["ms", "m/s"], ["kmh", "km/h"], ["mph", "mph"], ["kn", "kn"]]} onChange={setUnit("wind")} />
                <Choice label="Rain, height and distance" value={units.length} options={[["metric", "Metric"], ["imperial", "Imperial"]]} onChange={setUnit("length")} />
                <Choice label="Map and event times" value={units.clock} options={[["local", "My time zone"], ["utc", "UTC"]]} onChange={setUnit("clock")} />
                <p className="text-xs text-muted">Place panels always use the local time of the place. If your system asks for reduced motion, the wind is drawn as still lines.</p>
              </>
            ) : (
              section.id !== "data" && (
                <fieldset className="mt-4 border-t border-line pt-3">
                  <legend className="sr-only">On the map</legend>
                  <Toggle label="Moving wind" checked={overlays.particles} onChange={toggle("particles")} />
                  {overlays.particles && (section.id === "atmosphere" || section.id === "explore") && (
                    <div className="border-l border-line pl-3">
                      <Slider label="Amount" value={particles.density} min={8} max={60} step={4} text={`${particles.density}`} onChange={(density) => setParticles({ ...particles, density })} />
                      <Slider label="Speed" value={particles.speed} min={0.25} max={2} step={0.25} text={`${particles.speed}×`} onChange={(speed) => setParticles({ ...particles, speed })} />
                      <Slider label="Trail" value={particles.trail} min={0.8} max={0.98} step={0.02} text={particles.trail > 0.95 ? "Long" : particles.trail > 0.88 ? "Medium" : "Short"} onChange={(trail) => setParticles({ ...particles, trail })} />
                    </div>
                  )}
                  <Toggle label="Names and borders" checked={overlays.labels} onChange={toggle("labels")} />
                  <Toggle label="Day and night" checked={overlays.night} onChange={toggle("night")} />
                  <Toggle label="Rivers" checked={overlays.rivers} onChange={toggle("rivers")} />
                  <Toggle label="Tectonic plates" checked={overlays.plates} onChange={toggle("plates")} />
                  <Toggle label="Earthquakes" checked={overlays.quakes} onChange={toggle("quakes")} />
                  <Toggle label="Disasters" checked={overlays.events} onChange={toggle("events")} />
                </fieldset>
              )
            )}

            {section.id === "explore" && places.length > 0 && (
              <>
                <Heading>Saved places</Heading>
                <ul>
                  {places.map((p) => (
                    <li key={`${p.lat},${p.lon}`}>
                      <button type="button" onClick={() => goTo(p, p.name, Math.max(view.zoom, 5))} className="w-full py-1.5 text-left text-sm hover:text-accent">
                        {p.name} <span className="text-xs text-muted">{formatPoint(p.lat, p.lon)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </aside>
      ) : (
        <button type="button" onClick={() => setPanelOpen(true)} aria-label={`Show the ${section.name} panel`} className="surface absolute top-16 left-3 z-10 grid size-10 place-items-center rounded-md lg:left-24">
          <PanelLeftOpen aria-hidden className="size-4.5" />
        </button>
      )}

      {selected && (
        <aside className="surface absolute inset-x-0 bottom-[3.75rem] z-20 h-[58dvh] rounded-t-xl lg:inset-x-auto lg:top-16 lg:right-4 lg:bottom-4 lg:h-auto lg:w-90 lg:rounded-lg">
          <PlacePanel key={`${selected.at.lat},${selected.at.lon}`} at={selected.at} name={selected.name} tab={tab} onTab={setTab} units={units} saved={isSaved} onSave={savePlace} onClose={() => setSelected(null)} />
        </aside>
      )}

      <div className={`absolute top-16 z-10 flex flex-col gap-2 ${selected ? "right-3 lg:right-[24.5rem]" : "right-3"}`}>
        <div role="group" aria-label="Map controls" className="surface flex flex-col overflow-hidden rounded-md">
          <button type="button" className={round} aria-label="Zoom in" onClick={() => earth.current?.zoomBy(1)}><Plus aria-hidden className="size-4.5" /></button>
          <button type="button" className={round} aria-label="Zoom out" onClick={() => earth.current?.zoomBy(-1)}><Minus aria-hidden className="size-4.5" /></button>
          <button type="button" className={round} aria-label="Point north up" title="Point north up" onClick={() => earth.current?.resetNorth()}><Compass aria-hidden className="size-4.5" /></button>
          <button type="button" className={round} aria-label={flat ? "Show the globe" : "Show the flat map"} title={flat ? "Globe" : "Flat map"} onClick={() => setFlat(!flat)}>
            {flat ? <Globe aria-hidden className="size-4.5" /> : <MapIcon aria-hidden className="size-4.5" />}
          </button>
          {document.fullscreenEnabled && (
            <button type="button" className={`${round} hidden lg:grid`} aria-label="Full screen" title="Full screen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>
              <Maximize aria-hidden className="size-4.5" />
            </button>
          )}
        </div>
      </div>

      <p className="absolute right-2 bottom-[3.6rem] left-2 z-5 truncate text-right text-[10px] leading-4 text-ink/80 [text-shadow:0_0_4px_#050914,0_0_2px_#050914] lg:bottom-0 lg:left-24">
        © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline">OpenStreetMap contributors</a>, OpenMapTiles,{" "}
        <a href="https://openfreemap.org/" target="_blank" rel="noreferrer" className="underline">OpenFreeMap</a>. Pictures:{" "}
        <a href="https://www.earthdata.nasa.gov/gibs" target="_blank" rel="noreferrer" className="underline">NASA EOSDIS GIBS</a>
        {(base === "topographic" || base === "terrain") && (
          <>. Heights: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noreferrer" className="underline">Mapzen, SRTM, GMTED2010, ETOPO1 and others</a></>
        )}
        {overlays.plates && ". Plates: Bird (2003), ODC-By"}
      </p>

      {(layer || usesModel) && (
        <section
          aria-label="Layer, time and colour scale"
          className={`surface absolute inset-x-2 bottom-16 z-10 rounded-lg p-3 lg:bottom-4 ${panelOpen || selected ? "hidden lg:block" : ""} ${panelOpen ? "lg:left-[26.5rem]" : "lg:left-24"} ${selected ? "lg:right-[24.5rem]" : "lg:right-12"}`}
        >
          {(problem || gfs.error) && usesModel && <p role="alert" className="mb-2 text-sm text-warn">{problem ?? `The weather model could not be reached: ${gfs.error}`}</p>}
          <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
            {layer && (
              <div className={layer.type === "imagery" ? "w-72 max-w-full" : "w-full flex-1 sm:min-w-56 sm:basis-56"}>
                <p className="mb-1.5 flex justify-between gap-2 text-sm"><span className="font-medium">{layer.name}</span><span aria-live="off" className="text-accent">{reading}</span></p>
                <Legend layer={layer} units={units} />
              </div>
            )}
            <div className={`min-w-0 flex-1 basis-full ${layer?.type === "imagery" ? "sm:basis-52" : "sm:basis-[27rem]"}`}>
              {layer?.type === "imagery" ? (
                <label className="flex flex-wrap items-center gap-3 text-sm">
                  Picture date
                  <input type="date" value={date} min="2018-01-05" max={isoDay(now)} onChange={(e) => setPickedDate(e.target.value || null)} className="h-9 rounded-md border border-line bg-deep px-2" />
                  {date !== latestDate && <button type="button" onClick={() => setPickedDate(null)} className="text-accent underline underline-offset-2">Latest complete day</button>}
                </label>
              ) : usesModel && run ? (
                <Timeline runTime={runTime} hour={hour} nowHour={nowHour} units={units} onHour={setPickedHour} />
              ) : usesModel && !gfs.error ? (
                <p role="status" className="text-sm text-muted">Finding the newest weather model run</p>
              ) : null}
              <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-4">
                {layer?.type === "imagery" ? (
                  <Provenance source="gibs">{layer.resolution} detail. Blank areas have no picture that day</Provenance>
                ) : layer?.type === "aurora" ? (
                  <Provenance source="swpc" kind="FORECAST">OVATION model, refreshed every 5 minutes</Provenance>
                ) : (
                  run && <Provenance source="gfs">Run of {run.slice(8)}:00 UTC{gfs.data?.publishedAt && `, published ${ago(gfs.data.publishedAt, now)}`}. {SOURCES.gfs.resolution}</Provenance>
                )}
                <p className="text-xs text-muted">{hovered ? formatPoint(hovered.lat, hovered.lon) : formatPoint(view.at.lat, view.at.lon)}</p>
              </div>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
