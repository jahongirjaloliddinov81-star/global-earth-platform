"use client";
import { useSyncExternalStore } from "react";
import { FIELD, FORECAST_HOURS } from "./fields";
import { GIBS_BY_ID } from "./gibs";
import { wrapLon } from "./geo";
import type { UnitPrefs } from "./units";

export const BASEMAPS = ["marble", "satellite", "terrain", "topographic", "political", "physical", "night", "scientific"] as const;
export type Basemap = (typeof BASEMAPS)[number];
export const OVERLAYS = ["borders", "labels", "relief", "buildings", "roads", "rivers", "daynight", "graticule", "glaciers", "plates", "quakes", "volcanoes", "events", "fires"] as const;
export type Overlay = (typeof OVERLAYS)[number];
export type Lang = "en" | "uz" | "ru";

export interface Selection { lat: number; lon: number; featureId?: string; label?: string; detail?: string }
export interface SavedPlace { lat: number; lon: number; name: string; /** How close the person was looking. */ zoom?: number }

export interface Prefs {
  units: UnitPrefs;
  lang: Lang;
  /** Clock for the map timeline. Place forecasts always use the place's own time. */
  clock: "utc" | "device";
  motion: "auto" | "reduced";
  particles: { on: boolean; density: number; speed: number; trail: number };
  favorites: SavedPlace[];
  favoriteFields: string[];
  history: SavedPlace[];
}

export interface State {
  projection: "globe" | "mercator";
  basemap: Basemap;
  overlays: Record<Overlay, boolean>;
  field: string | null;
  fieldOpacity: number;
  gibs: string | null;
  gibsOpacity: number;
  /** Chosen time as epoch ms. null follows the clock. */
  time: number | null;
  selection: Selection | null;
  eventId: string | null;
  quakes: { min: number; span: "day" | "week" | "month" };
  prefs: Prefs;
}

const on = (...o: Overlay[]) => Object.fromEntries(OVERLAYS.map((k) => [k, o.includes(k)])) as Record<Overlay, boolean>;

export const DEFAULT_PREFS: Prefs = {
  units: { temp: "C", wind: "ms", system: "metric" }, lang: "en", clock: "device", motion: "auto",
  particles: { on: true, density: 1, speed: 1, trail: 14 }, favorites: [], favoriteFields: [], history: [],
};
const initial: State = {
  projection: "globe", basemap: "marble", overlays: on("borders", "labels", "relief", "buildings", "roads", "daynight"),
  field: null, fieldOpacity: 0.82, gibs: null, gibsOpacity: 1, time: null, selection: null, eventId: null,
  quakes: { min: 2.5, span: "day" }, prefs: DEFAULT_PREFS,
};

let state = initial;
const listeners = new Set<() => void>();
export const getState = () => state;
export const subscribe = (f: () => void) => { listeners.add(f); return () => void listeners.delete(f); };

export function set(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  if (p.prefs) {
    try { localStorage.setItem("atmosphere.prefs", JSON.stringify(state.prefs)); } catch { /* private mode: preferences last for this visit */ }
  }
  listeners.forEach((f) => f());
}
/** Select one slice. The selector must return something already stored in state, not a new object. */
export const useStore = <T,>(sel: (s: State) => T): T => useSyncExternalStore(subscribe, () => sel(state), () => sel(initial));

export const setPrefs = (p: Partial<Prefs>) => set((s) => ({ prefs: { ...s.prefs, ...p } }));
export const toggleOverlay = (o: Overlay, v?: boolean) => set((s) => ({ overlays: { ...s.overlays, [o]: v ?? !s.overlays[o] } }));

export function select(sel: Selection | null, name?: string, zoom?: number) {
  set((s) => {
    if (!sel) return { selection: null, eventId: null };
    const at = { ...sel, lon: wrapLon(sel.lon) };
    if (!name) return { selection: at, eventId: null };
    const entry = { lat: at.lat, lon: at.lon, name, ...(zoom ? { zoom } : {}) };
    return { selection: at, eventId: null, prefs: { ...s.prefs, history: [entry, ...s.prefs.history.filter((h) => h.name !== name)].slice(0, 12) } };
  });
}

/** Times the layers can show: from the GFS archive to the end of the forecast. */
export const clampTime = (t: number, now: number) => Math.max(Date.parse("2003-01-01"), Math.min(now + FORECAST_HOURS * 3600_000, t));

/** What each section turns on when opened. Anything not named is left as the person had it. */
const SECTION_PRESETS: Record<string, Partial<Omit<State, "overlays">> & { overlays?: Overlay[] }> = {
  "": { field: null, gibs: null, overlays: ["daynight"] },
  weather: { field: "temperature", gibs: null, overlays: [] },
  atmosphere: { field: "wind", gibs: null, overlays: [] },
  oceans: { field: "currents", gibs: null, overlays: [] },
  geology: { field: null, gibs: null, overlays: ["plates", "quakes", "volcanoes"] },
  hydrology: { field: null, gibs: null, overlays: ["rivers"] },
  cryosphere: { field: "seaice", gibs: null, overlays: ["glaciers"] },
  climate: { field: "sstanom", gibs: null, overlays: [] },
  disasters: { field: null, gibs: null, overlays: ["events", "fires"] },
  satellite: { field: null, gibs: "VIIRS_NOAA20_CorrectedReflectance_TrueColor", overlays: [] },
  "space-weather": { field: "aurora", gibs: null, overlays: ["daynight"] },
};
const THEMATIC: Overlay[] = ["daynight", "rivers", "glaciers", "plates", "quakes", "volcanoes", "events", "fires"];

export function applySection(section: string) {
  const p = SECTION_PRESETS[section];
  if (!p) return; // Time Machine, Data Center and Settings keep the current view
  const { overlays, ...rest } = p;
  set((s) => ({
    ...rest,
    overlays: { ...s.overlays, ...Object.fromEntries(THEMATIC.map((o) => [o, overlays?.includes(o) ?? false])) },
  }));
}

// ─── Shareable links ──────────────────────────────────────────────────────

export interface View { lat: number; lon: number; zoom: number; pitch?: number; bearing?: number }
export const MAX_ZOOM = 19, MAX_PITCH = 78;

export function toQuery(s: State, v: View): string {
  const q = new URLSearchParams();
  const tilt = v.pitch || v.bearing ? `,${(v.pitch ?? 0).toFixed(0)},${(v.bearing ?? 0).toFixed(0)}` : "";
  q.set("at", `${v.lat.toFixed(5)},${wrapLon(v.lon).toFixed(5)},${v.zoom.toFixed(2)}${tilt}`);
  if (s.projection !== "globe") q.set("view", "flat");
  if (s.basemap !== "marble") q.set("map", s.basemap);
  q.set("layer", s.field ?? "none");
  if (s.gibs) q.set("image", s.gibs);
  q.set("show", OVERLAYS.filter((o) => s.overlays[o]).join(","));
  if (s.time != null) q.set("time", new Date(s.time).toISOString().slice(0, 16) + "Z");
  if (s.selection) q.set("pin", `${s.selection.lat.toFixed(4)},${s.selection.lon.toFixed(4)}`);
  return q.toString();
}

/** Everything in a link is untrusted: unknown names are ignored and numbers are range-checked. */
export function fromQuery(search: string, now: number): { patch: Partial<State>; view: View | null } {
  const q = new URLSearchParams(search);
  const patch: Partial<State> = {};
  const nums = (k: string) => (q.get(k) ?? "").split(",").map((x) => (x.trim() ? Number(x) : NaN));
  const okPoint = (lat: number, lon: number) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  const [lat, lon, zoom, pitch, bearing] = nums("at");
  const tilt = pitch >= 0 && pitch <= MAX_PITCH && Math.abs(bearing) <= 180 ? { pitch, bearing } : {};
  const view = okPoint(lat, lon) && zoom >= 0 && zoom <= MAX_ZOOM ? { lat, lon, zoom, ...tilt } : null;
  if (q.get("view") === "flat") patch.projection = "mercator";
  const map = BASEMAPS.find((b) => b === q.get("map"));
  if (map) patch.basemap = map;
  const layer = q.get("layer");
  if (layer === "none") patch.field = null;
  else if (layer && Object.hasOwn(FIELD, layer)) patch.field = layer;
  const image = q.get("image");
  if (image && Object.hasOwn(GIBS_BY_ID, image)) patch.gibs = image;
  const show = q.get("show");
  if (show != null) patch.overlays = on(...OVERLAYS.filter((o) => show.split(",").includes(o)));
  const t = Date.parse(q.get("time") ?? "");
  if (Number.isFinite(t)) patch.time = clampTime(t, now);
  const [plat, plon] = nums("pin");
  if (okPoint(plat, plon)) patch.selection = { lat: plat, lon: plon };
  return { patch, view };
}

/** Read saved preferences, tolerating older or damaged data. */
export function readPrefs(raw: string | null): Prefs {
  try {
    const p = JSON.parse(raw ?? "null") as Partial<Prefs> | null;
    if (!p || typeof p !== "object") return DEFAULT_PREFS;
    const places = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is SavedPlace => typeof v?.name === "string" && Number.isFinite(v.lat) && Number.isFinite(v.lon)) : []);
    return {
      ...DEFAULT_PREFS, ...p,
      units: { ...DEFAULT_PREFS.units, ...p.units }, particles: { ...DEFAULT_PREFS.particles, ...p.particles },
      favorites: places(p.favorites), history: places(p.history),
      favoriteFields: Array.isArray(p.favoriteFields) ? p.favoriteFields.filter((f) => Object.hasOwn(FIELD, f)) : [],
    };
  } catch {
    return DEFAULT_PREFS;
  }
}
