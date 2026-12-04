import type { ExpressionSpecification, GeoJSONSource, Map as MlMap, MapMouseEvent, RasterTileSource } from "maplibre-gl";
import type { FeatureCollection, Geometry } from "geojson";
import { api } from "@/lib/api";
import { FIELD } from "@/lib/fields";
import { GIBS_BY_ID, gibsDate, gibsTiles } from "@/lib/gibs";
import { decodeGrid, sampleGrid, type DecodedGrid } from "@/lib/grid";
import { getState, MAX_PITCH, MAX_ZOOM, select, set, subscribe, type State, type View } from "@/lib/store";
import type { EarthEvent, Envelope, GridHeader } from "@/lib/types";
import type { EventsResponse, Fire, Volcano } from "@/server/events";
import { isolines, pressureCentres } from "./contours";
import { AirLayer } from "./air-layer";
import { cityNames, isEnglish, languageVersion, place, tr } from "@/i18n/text";
import { loadEngine, viaRetry } from "./engine";
import { FieldLayer } from "./field-layer";
import { PHOTO_TILES, photoTrouble } from "./imagery";
import { NightLayer } from "./night-layer";
import { ParticleLayer } from "./particle-layer";
import { backdrop, buildStyle, EVENT_COLORS, satelliteTiles, visibility } from "./style";

// ─── Small observable for things that change too often or are too big for the app store ───

export interface FieldStatus { id: string | null; loading: boolean; error: string | null; header: GridHeader | null }
export interface Cursor { lat: number; lon: number; value: number[] | null }
function signal<T>(initial: T) {
  let v = initial;
  const subs = new Set<() => void>();
  return { get: () => v, set: (n: T) => { v = n; subs.forEach((f) => f()); }, subscribe: (f: () => void) => { subs.add(f); return () => void subs.delete(f); } };
}
export const fieldStatus = signal<FieldStatus>({ id: null, loading: false, error: null, header: null });
export const cursor = signal<Cursor | null>(null);
export const mapReady = signal<"loading" | "ready" | "unsupported" | "failed">("loading");
export const selectedEvent = signal<EarthEvent | null>(null);
export const tileTrouble = signal<string | null>(null);
/** Where the view has come to rest. */
export const resting = signal<Required<View> | null>(null);
/** Why close-up photographs are not shown, or null while they work. */
export const photoDown = signal<string | null>(PHOTO_TILES ? null : "no key is set");

// ─── Map singleton ────────────────────────────────────────────────────────

let map: MlMap | null = null;
let grid: DecodedGrid | null = null;
export const getView = (): Required<View> | null => {
  if (!map) return null;
  const c = map.getCenter();
  return { lat: c.lat, lon: c.lng, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() };
};

const reducedMotion = () => getState().prefs.motion === "reduced" || matchMedia("(prefers-reduced-motion: reduce)").matches;

export function flyTo(lat: number, lon: number, zoom?: number) {
  const target = { center: [lon, lat] as [number, number], zoom: zoom ?? Math.max(map?.getZoom() ?? 0, 4) };
  if (reducedMotion()) map?.jumpTo(target);
  else map?.flyTo({ ...target, speed: 0.9, curve: 1.3, maxDuration: 4500 });
}
type Box = [w: number, s: number, e: number, n: number];
const spanOf = ([w, s, e, n]: Box) => Math.max((e - w) * Math.cos((((s + n) / 2) * Math.PI) / 180), (n - s) * 1.4);
/** Zoom that shows a box with some room around it, from a continent down to one building. */
export const boundsZoom = (b: Box) => Math.min(17, Math.max(2, Math.log2(360 / Math.max(1e-4, spanOf(b))) + 0.4));
export function flyToBounds(b: Box) {
  const [w, s, e, n] = b;
  flyTo((s + n) / 2, (w + e) / 2, e - w > 150 ? fitZoom() : boundsZoom(b));
}
export const zoomBy = (d: number) => map?.easeTo({ zoom: map.getZoom() + d, duration: reducedMotion() ? 0 : 300 });
export const toggleTilt = () => map?.easeTo({ pitch: map.getPitch() > 10 ? 0 : 60, duration: reducedMotion() ? 0 : 900 });
export const resetView = () => map?.easeTo({ zoom: fitZoom(), bearing: 0, pitch: 0, duration: reducedMotion() ? 0 : 900 });
export const setPadding = (p: { left: number; right: number; top: number; bottom: number }) => { if (map) map.easeTo({ padding: p, duration: reducedMotion() ? 0 : 350 }); };

/** Zoom at which the whole globe fits the free area. */
function fitZoom() {
  if (!map) return 1.5;
  const el = map.getContainer();
  const p = map.getPadding();
  const d = Math.min(el.clientWidth - (p.left ?? 0) - (p.right ?? 0), el.clientHeight - (p.top ?? 0) - (p.bottom ?? 0));
  const lat = (map.getCenter().lat * Math.PI) / 180;
  return Math.max(0, Math.log2((d * 0.46 * 2 * Math.PI * Math.cos(lat)) / 512));
}

export async function createMap(container: HTMLElement, view: View | null): Promise<() => void> {
  if (!document.createElement("canvas").getContext("webgl2")) {
    mapReady.set("unsupported");
    return () => {};
  }
  const ml = await loadEngine();
  const m = new ml.Map({
    transformRequest: viaRetry,
    container, style: buildStyle(), attributionControl: false, maxPitch: MAX_PITCH, maxZoom: MAX_ZOOM, minZoom: 0,
    center: view ? [view.lon, view.lat] : [62, 24], zoom: view?.zoom ?? 1.6, pitch: view?.pitch ?? 0, bearing: view?.bearing ?? 0,
    canvasContextAttributes: { antialias: true }, pixelRatio: Math.min(2, devicePixelRatio || 1),
  });
  map = m;
  m.addControl(new ml.AttributionControl({ compact: true }), "top-right"); // the bottom corners are under the panel and the timeline
  const field = new FieldLayer("field");
  const night = new NightLayer("night-side");
  const particles = new ParticleLayer("particles");
  const air = new AirLayer("air");
  const stop: (() => void)[] = [];

  let checking = false;
  m.on("error", (e) => {
    const src = (e as unknown as { sourceId?: string }).sourceId;
    if (src === "photo") { // never log it: the address holds the key
      if (checking || photoDown.get()) return;
      checking = true;
      photoTrouble().then((why) => { if (why) { photoDown.set(why); if (map === m) { if (m.getLayer("base-photo")) m.removeLayer("base-photo"); show(getState()); } } }, () => { /* offline: MapLibre asks again as the view moves */ })
        .finally(() => setTimeout(() => { checking = false; }, 10_000));
      return;
    }
    // Missing daily tiles outside the swath are normal; a whole source failing is worth telling people.
    if (src && !/gibs|satellite/.test(src)) tileTrouble.set(src);
    console.warn("[map]", src ?? "", e.error?.message);
  });

  await new Promise<void>((r) => m.once("style.load", () => r()));
  if (map !== m) { m.remove(); return () => {}; } // a newer mount took over while this one was loading
  const credits = setTimeout(() => m.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"), 9000); // the button brings them back
  stop.push(() => clearTimeout(credits));
  if (!view) m.jumpTo({ zoom: fitZoom() });
  addIcons(m);
  m.addLayer(field, "anchor-field");
  m.addLayer(night, "anchor-field");
  m.addLayer(particles, "anchor-particles");
  m.addLayer(air, "anchor-particles");

  // ── Pointer ──
  const HIT = ["events", "quakes", "volcanoes", "fires"];
  const hits = (e: MapMouseEvent) => m.queryRenderedFeatures([[e.point.x - 6, e.point.y - 6], [e.point.x + 6, e.point.y + 6]], { layers: HIT.filter((l) => m.getLayer(l)) });
  let raf = 0;
  m.on("mousemove", (e) => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      cursor.set({ lat: e.lngLat.lat, lon: e.lngLat.lng, value: grid ? sampleGrid(grid, e.lngLat.lat, e.lngLat.lng) : null });
      m.getCanvas().style.cursor = hits(e).length ? "pointer" : "crosshair";
    });
  });
  m.on("mouseout", () => cursor.set(null));
  m.on("click", (e) => {
    const f = hits(e)[0] ?? m.queryRenderedFeatures(e.point, { layers: ["label-poi"] })[0]; // a shop or school named on the map
    const id = f?.properties?.id as string | undefined;
    const ev = id ? known.get(id) : undefined;
    if (ev) return openEvent(ev, false);
    if (f) {
      const [lon, lat] = (f.geometry as GeoJSON.Point).coordinates;
      return select({ lat, lon, label: f.properties["name:latin"] ?? f.properties.name });
    }
    // Clicks beside the globe land on the horizon; ignore them.
    const back = m.project(e.lngLat);
    if (Math.hypot(back.x - e.point.x, back.y - e.point.y) > 4) return;
    select({ lat: Math.max(-90, Math.min(90, e.lngLat.lat)), lon: e.lngLat.lng });
  });

  // ── State → map ──
  const data = (id: string, d: FeatureCollection | Geometry | string) => (m.getSource(id) as GeoJSONSource | undefined)?.setData(d as string);
  const fc = (features: GeoJSON.Feature[]): FeatureCollection => ({ type: "FeatureCollection", features });
  const point = (lon: number, lat: number, properties: object): GeoJSON.Feature => ({ type: "Feature", properties, geometry: { type: "Point", coordinates: [lon, lat] } });

  const loaded = new Set<string>();
  const lazy = (on: boolean, ids: string[]) => { if (on) for (const id of ids) if (!loaded.has(id)) { loaded.add(id); if (NAMED.includes(id)) void names(id); else data(id, `/geo/${id}.json`); } };

  // ── Names on the map, in the reader's language ──
  const NAMED = ["country-labels", "feature-labels"];
  const english = new Map<string, FeatureCollection>();
  async function names(id: string) {
    if (isEnglish()) return data(id, `/geo/${id}.json`);
    try {
      const c = english.get(id) ?? (await (await fetch(`/geo/${id}.json`)).json()) as FeatureCollection;
      english.set(id, c);
      if (map === m) data(id, fc(c.features.map((f) => ({ ...f, properties: { ...f.properties, name: place(String(f.properties?.name)) } }))));
    } catch { if (map === m) data(id, `/geo/${id}.json`); }
  }
  function relabel() {
    for (const id of NAMED) if (loaded.has(id)) void names(id);
    const { lang } = getState().prefs, own = lang === "en" ? [] : [["get", `name:${lang}`]];
    const text = (...rest: string[]) => ["coalesce", ...own, ...rest.map((k) => ["get", k])] as unknown as ExpressionSpecification;
    // Without names in this language: our own list, then the local name where it is in Latin letters, then English.
    const cities = Object.entries(cityNames()).flat();
    m.setLayoutProperty("label-places", "text-field", cities.length ? ["match", ["get", "name:en"], ...cities, ["case", ["==", ["get", "name"], ["get", "name:latin"]], ["get", "name"], ["coalesce", ["get", "name:en"], ["get", "name"]]]] as unknown as ExpressionSpecification : text("name:en", "name"));
    m.getCanvas().setAttribute("aria-label", tr("Map"));
    const credit = m.getContainer().querySelector(".maplibregl-ctrl-attrib-button");
    for (const a of ["title", "aria-label"]) credit?.setAttribute(a, tr("Data credits"));
    m.setLayoutProperty("label-roads", "text-field", text("name:latin", "name", "ref"));
    m.setLayoutProperty("label-poi", "text-field", text("name:latin", "name"));
  }

  function outlines(s: State) {
    const z = m.getZoom();
    lazy(z < 5.2 || s.basemap === "political" || s.basemap === "scientific", ["countries"]);
    lazy(z < 7.2, ["country-labels"]);
    lazy(z > 2.8 && z < 5.2, ["admin1"]);
    lazy(s.overlays.labels, ["feature-labels"]);
  }

  let shown: Record<string, boolean> = {};
  function show(s: State) {
    const v = visibility(s, m.getPitch() > 10);
    v["base-sentinel"] &&= photoDown.get() !== null;
    for (const id in v) if (shown[id] !== v[id] && m.getLayer(id)) m.setLayoutProperty(id, "visibility", v[id] ? "visible" : "none");
    shown = v;
    return v;
  }
  // Weather and night shading are painted on a smooth sphere and fade out on the way down. The ground rises as they leave.
  // From straight above height cannot be seen, so its large files wait for the first tilt.
  let raised = false;
  function raise(s: State) {
    const z = m.getZoom();
    // Near the poles MapLibre tears raised ground apart while it turns the globe into a flat map (zoom 11 to 12).
    const torn = s.projection === "globe" && Math.abs(m.getCenter().lat) > 65 && z > 10.9 && z < 12.05;
    const on = s.overlays.relief && !torn && m.getPitch() > (raised ? 0.5 : 2) && z >= (s.field ? 10 : 8.7) - (raised ? 0.3 : 0);
    m.getContainer().classList.toggle("near", m.getZoom() > 11); // the ground ends a pixel short of the sky: see globals.css
    if (on !== raised) { raised = on; m.setTerrain(on ? { source: "ground", exaggeration: 1 } : null); }
  }
  m.on("movestart", () => { if (tileTrouble.get()) tileTrouble.set(null); });
  m.on("move", () => { raise(getState()); outlines(getState()); });
  m.on("pitch", () => show(getState()));
  m.on("moveend", () => resting.set(getView()));
  let aborter: AbortController | null = null;
  let seq = 0;
  const grids = new Map<string, { grid: DecodedGrid; at: number }>();

  async function loadField(s: State, refresh = false) {
    const def = s.field ? FIELD[s.field] : undefined;
    const mine = ++seq;
    aborter?.abort();
    if (!def) {
      grid = null;
      field.set(null, null);
      particles.set(null);
      fieldStatus.set({ id: null, loading: false, error: null, header: null });
      return;
    }
    const t = s.time == null || def.dataset === "aurora" ? null : Math.round(s.time / 10800_000) * 10800_000;
    const key = `${def.id}|${t}`;
    const hit = grids.get(key);
    const maxAge = t != null ? Infinity : def.dataset === "aurora" ? 240_000 : 840_000;
    let g = hit && !refresh && Date.now() - hit.at < maxAge ? hit.grid : null;
    if (!g) {
      const prev = fieldStatus.get();
      fieldStatus.set({ id: def.id, loading: true, error: null, header: prev.id === def.id ? prev.header : null });
      aborter = new AbortController();
      const { signal } = aborter;
      const get = async (detail: string) => {
        const q = new URLSearchParams({ ...(t == null ? {} : { time: new Date(t).toISOString() }), ...(detail ? { detail } : {}) }).toString();
        const r = await fetch(`/api/field/${def.id}${q && "?" + q}`, { signal });
        if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `The server answered ${r.status}.`);
        return decodeGrid(await new Response(r.body!.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
      };
      try {
        // A quarter of the size first, so something true is on screen while the full grid is on its way.
        if (def.dataset !== "aurora" && !refresh && prev.id !== def.id) {
          const rough = await get("low");
          if (mine !== seq) return;
          grid = rough;
          field.set(rough, def.palette);
          applyParticles(getState(), rough);
          fieldStatus.set({ id: def.id, loading: true, error: null, header: rough.header });
        }
        g = await get("");
        grids.set(key, { grid: g, at: Date.now() });
        while (grids.size > 14) grids.delete(grids.keys().next().value!);
      } catch (e) {
        if (mine !== seq || (e as Error).name === "AbortError") return;
        // Never leave an earlier time or variable on screen under the new label.
        grid = null;
        field.set(null, null);
        particles.set(null);
        data("isobars", fc([])); data("centres", fc([]));
        fieldStatus.set({ id: def.id, loading: false, error: (e as Error).message, header: null });
        return;
      }
    }
    if (mine !== seq) return;
    grid = g;
    field.set(g, def.palette);
    applyParticles(getState(), g);
    if (def.contour) { data("isobars", isolines(g, def.contour)); data("centres", pressureCentres(g)); }
    fieldStatus.set({ id: def.id, loading: false, error: null, header: g.header });
  }

  function applyParticles(s: State, g: DecodedGrid | null) {
    const def = s.field ? FIELD[s.field] : undefined;
    const p = s.prefs.particles;
    particles.count = Math.round(4500 * p.density * (innerWidth < 700 ? 0.5 : 1));
    particles.speed = p.speed * (def?.flow === "current" ? 0.6 : 1);
    particles.trail = p.trail;
    particles.set(p.on && def?.flow ? g : null, def?.flow === "current" ? 0.8 : /^wind[25]/.test(def?.id ?? "") ? 50 : 18, reducedMotion());
  }

  // ── Event feeds: polled only while their overlay is on ──
  const FEEDS: Record<string, { every: number; run: (s: State) => Promise<void> }> = {
    quakes: { every: 60_000, run: async (s) => {
      const r = await api<Envelope<EarthEvent[]>>(`/api/earthquakes?min=${s.quakes.min}&span=${s.quakes.span}`);
      remember(r.data);
      data("quakes", fc(r.data.map((e) => point(e.lon, e.lat, { id: e.id, name: e.title, mag: e.magnitude ?? 0, depth: e.depthKm ?? 0 }))));
    } },
    events: { every: 300_000, run: async () => {
      const r = await api<EventsResponse>("/api/events");
      remember(r.data);
      data("events", fc(r.data.map((e) => point(e.lon, e.lat, { id: e.id, name: e.title, color: EVENT_COLORS[e.kind], alert: e.alert ?? "" }))));
    } },
    volcanoes: { every: 900_000, run: async () => {
      const r = await api<{ data: Volcano[] }>("/api/volcanoes", 900_000);
      data("volcanoes", fc(r.data.map((v) => point(v.lon, v.lat, { name: v.name, alert: v.alertLevel !== null }))));
    } },
    fires: { every: 1800_000, run: async () => {
      const r = await api<Envelope<{ fires: Fire[] }>>("/api/fires", 900_000);
      data("fires", fc(r.data.fires.map(([lat, lon, frp]) => point(lon, lat, { name: "Fire detection", frp }))));
    } },
  };
  const timers = new Map<string, ReturnType<typeof setInterval>>();
  function feed(id: string, on: boolean, s: State, force = false) {
    const f = FEEDS[id];
    const quiet = () => f.run(getState()).catch(() => { /* the panel reports provider errors */ });
    if (on && (!timers.has(id) || force)) {
      clearInterval(timers.get(id));
      quiet();
      timers.set(id, setInterval(() => { if (!document.hidden) quiet(); }, f.every));
    } else if (!on && timers.has(id)) {
      clearInterval(timers.get(id));
      timers.delete(id);
    }
    void s;
  }

  let prev: State | null = null;
  function sync() {
    const s = getState();
    const p = prev;
    prev = s;
    if (!p || p.projection !== s.projection) m.setProjection({ type: s.projection });
    const v = show(s);
    if (p?.basemap !== s.basemap) m.setPaintProperty("space", "background-color", backdrop(s.basemap));
    raise(s);
    outlines(s);
    lazy(v.rivers, ["rivers"]);
    lazy(v.lakes, ["lakes"]);
    lazy(v.glaciers, ["glaciers"]);
    lazy(v.plates, ["plates"]);

    if (s.basemap === "satellite" && (!p || p.basemap !== s.basemap || p.time !== s.time)) setTiles("satellite", satelliteTiles(s.time));
    const g = s.gibs ? GIBS_BY_ID[s.gibs] : undefined;
    if (g && (!p || p.gibs !== s.gibs || p.time !== s.time)) {
      setTiles("gibs", gibsTiles(g.id, gibsDate(g, s.time == null ? null : new Date(s.time).toISOString().slice(0, 10), Date.now()), g.level, g.ext), g.level);
    }
    if (!p || p.gibsOpacity !== s.gibsOpacity) m.setPaintProperty("gibs", "raster-opacity", s.gibsOpacity);

    // Night shading would hide the data in scientific layers, so it only dims them.
    night.visible = s.overlays.daynight && s.basemap !== "night";
    night.dark = s.field && s.field !== "aurora" ? 0.35 : 0.84;
    night.time = air.time = s.time ?? Date.now();
    air.sunlit = night.visible;
    field.opacity = s.fieldOpacity;
    if (!p || p.field !== s.field || p.time !== s.time) loadField(s);
    else if (p.prefs.particles !== s.prefs.particles || p.prefs.motion !== s.prefs.motion) applyParticles(s, grid);

    for (const id of Object.keys(FEEDS)) feed(id, v[id], s, id === "quakes" && p !== null && p.quakes !== s.quakes);

    if (!p || p.selection !== s.selection) {
      data("pin", s.selection ? fc([point(s.selection.lon, s.selection.lat, {})]) : fc([]));
      data("shape", fc([]));
      const id = s.selection?.featureId;
      if (id) api<{ geometry: Geometry }>(`/api/feature/${id}`, 3600_000).then((r) => {
        if (getState().selection?.featureId === id && r.geometry.type !== "Point") data("shape", r.geometry);
      }, () => {});
    }
    if (!p || p.eventId !== s.eventId) {
      const ev = s.eventId ? known.get(s.eventId) ?? null : null;
      selectedEvent.set(ev);
      data("track", ev?.track ? { type: "LineString", coordinates: ev.track.map((t) => [t[0], t[1]]) } : fc([]));
    }
    m.triggerRepaint();
  }
  function setTiles(id: string, url: string, maxzoom?: number) {
    const src = m.getSource(id) as RasterTileSource | undefined;
    if (!src) return;
    if (maxzoom) src.maxzoom = maxzoom;
    src.setTiles([url]);
  }

  stop.push(subscribe(sync), languageVersion.subscribe(relabel));
  if (!isEnglish()) relabel();
  sync();
  // Keep "now" honest: move the terminator and pick up new model runs.
  const clock = setInterval(() => {
    const s = getState();
    if (document.hidden || s.time != null) return;
    night.time = air.time = Date.now();
    m.triggerRepaint();
  }, 60_000);
  const fresh = setInterval(() => { const s = getState(); if (!document.hidden && s.time == null && s.field) loadField(s); }, 300_000);
  stop.push(() => { clearInterval(clock); clearInterval(fresh); timers.forEach(clearInterval); cancelAnimationFrame(raf); aborter?.abort(); seq++; });
  resting.set(getView());
  mapReady.set("ready");
  if (process.env.NODE_ENV !== "production") (window as unknown as { __map: MlMap }).__map = m;

  return () => {
    stop.forEach((f) => f());
    if (map === m) map = null;
    grid = null;
    m.remove();
    mapReady.set("loading");
  };
}

// ─── Events the map has seen, so a click or a list row can open the full record ───

const known = new Map<string, EarthEvent>();
export const remember = (e: EarthEvent[]) => {
  if (known.size > 8000) known.clear();
  e.forEach((x) => known.set(x.id, x));
};
export function openEvent(e: EarthEvent, fly = true) {
  remember([e]);
  set({ selection: { lat: e.lat, lon: e.lon, label: e.title }, eventId: e.id });
  if (fly) flyTo(e.lat, e.lon, 5);
}

/** Triangles for volcanoes, drawn once at 2x. */
function addIcons(m: MlMap) {
  for (const [name, fill] of [["volcano", "#c98a72"], ["volcano-alert", "#ff5d45"]]) {
    const c = document.createElement("canvas");
    c.width = c.height = 28;
    const x = c.getContext("2d")!;
    x.beginPath();
    x.moveTo(14, 4); x.lineTo(25, 24); x.lineTo(3, 24); x.closePath();
    x.fillStyle = fill; x.fill();
    x.lineWidth = 2.5; x.strokeStyle = "#050914"; x.stroke();
    m.addImage(name, x.getImageData(0, 0, 28, 28), { pixelRatio: 2 });
  }
}
