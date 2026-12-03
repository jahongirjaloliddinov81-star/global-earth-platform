import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import type { Geometry, Position } from "geojson";
import { parseCoord } from "@/lib/geo";
import type { Provenance } from "@/lib/types";
import { geocode, loadElevation } from "./point";
import { loadEvents, loadVolcanoes } from "./events";
import { provenance } from "./upstream";
import { HttpError } from "./http";

export interface Feature {
  id: string; type: string; name: string; ru?: string; rank: number; lat: number; lon: number;
  bbox?: [w: number, s: number, e: number, n: number];
  iso?: string | null; continent?: string; region?: string; formal?: string; status?: string;
  population?: number | null; populationYear?: number | null; areaKm2?: number; capital?: string | null; elevation?: number;
}

const read = async (f: string) => JSON.parse(await fs.readFile(path.join(process.cwd(), "data", "geo", f), "utf8"));
let geo: Promise<Geo> | undefined;
type Geo = { list: Feature[]; shapes: Record<string, Geometry> };
export const loadGeo = (): Promise<Geo> => (geo ??= Promise.all([read("gazetteer.json"), read("shapes.json")]).then(([list, shapes]): Geo => ({ list, shapes })).catch((e) => { geo = undefined; throw e; }));

function inRing(x: number, y: number, r: Position[]) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export function contains(g: Geometry, lon: number, lat: number): boolean {
  const polys = g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];
  return polys.some((p) => inRing(lon, lat, p[0]) && !p.slice(1).some((h) => inRing(lon, lat, h)));
}

export interface Place {
  lat: number; lon: number;
  title: string;
  kind: string;
  country: Feature | null;
  water: Feature | null;
  /** Named landforms containing the point, smallest first. */
  within: Pick<Feature, "id" | "name" | "type">[];
  elevation: number | null;
  sources: Provenance[];
}

const WATER = new Set(["ocean", "sea", "lake", "reservoir"]);

export async function describe(lat: number, lon: number): Promise<Place> {
  const { list, shapes } = await loadGeo();
  const hits = list.filter((f) => f.bbox && lon >= f.bbox[0] && lon <= f.bbox[2] && lat >= f.bbox[1] && lat <= f.bbox[3] && contains(shapes[f.id], lon, lat));
  const size = (f: Feature) => (f.bbox ? (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]) : 0);
  hits.sort((a, b) => size(a) - size(b));
  const country = hits.find((f) => f.type === "country") ?? null;
  const lake = hits.find((f) => f.type === "lake" || f.type === "reservoir") ?? null;
  // Sea polygons are coarser than country outlines, so land wins unless the point is in a lake.
  const water = lake ?? (country ? null : hits.find((f) => WATER.has(f.type)) ?? null);
  const elevation = water && !lake ? null : await loadElevation(lat, lon).catch(() => null);
  const main = water ?? country;
  return {
    lat, lon,
    title: main?.name ?? hits[0]?.name ?? (Math.abs(lat) > 85 ? "Polar region" : "Open water"),
    kind: main?.type ?? hits[0]?.type ?? "ocean",
    country, water,
    within: hits.filter((f) => f !== main && f.type !== "country" && !(country && WATER.has(f.type) && !lake)).slice(0, 4).map(({ id, name, type }) => ({ id, name, type })),
    elevation,
    sources: [
      provenance("geography", { retrievedAt: new Date().toISOString(), stale: false }, { observedAt: null }),
      ...(elevation == null ? [] : [provenance("elevation", { retrievedAt: new Date().toISOString(), stale: false }, { observedAt: null })]),
    ],
  };
}

export async function shapeOf(id: string) {
  const { list, shapes } = await loadGeo();
  const f = list.find((x) => x.id === id);
  if (!f) throw new HttpError(404, "Unknown feature");
  return { feature: f, geometry: Object.hasOwn(shapes, id) ? shapes[id] : { type: "Point" as const, coordinates: [f.lon, f.lat] } };
}

export interface SearchHit {
  key: string; name: string; type: string; detail: string; lat: number; lon: number;
  bbox?: Feature["bbox"]; featureId?: string; eventId?: string;
}

export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[ʻʼ‘’'`]/g, "").trim();

/** Bundled places answer at once; online sources join only if they are quick. A late answer still fills the cache for the next keystroke. */
const within = <T,>(p: Promise<T[]>, ms: number): Promise<T[]> =>
  Promise.race([p.catch(() => []), new Promise<T[]>((r) => setTimeout(r, ms, []))]);

/** Lower is better; null means no match. */
export function score(name: string, q: string): number | null {
  const n = fold(name);
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  if (n.split(/[\s\-(,]+/).some((w) => w.startsWith(q))) return 2;
  return q.length > 3 && n.includes(q) ? 3 : null;
}

export async function search(raw: string, language: string): Promise<SearchHit[]> {
  const query = raw.trim().slice(0, 80);
  if (query.length < 2) return [];
  const c = parseCoord(query);
  if (c) return [{ key: "coord", name: `${c.lat}, ${c.lon}`, type: "coordinates", detail: "", ...c }];
  const q = fold(query);
  const best = (...names: (string | undefined | null)[]) => names.reduce<number | null>((m, n) => {
    const s = n ? score(n, q) : null;
    return s == null ? m : m == null ? s : Math.min(m, s);
  }, null);

  const [{ list }, cities, volcanoes, events] = await Promise.all([
    loadGeo(),
    within(geocode(query, language), 4000),
    within(loadVolcanoes().then((v) => v.data), 1200),
    q.length > 2 ? within(loadEvents().then((e) => e.data), 1200) : [],
  ]);
  const out: (SearchHit & { s: number })[] = [];
  for (const f of list) {
    const s = best(f.name, f.ru);
    if (s != null) out.push({ s: s + f.rank * 0.12, key: f.id, featureId: f.id, name: language === "ru" && f.ru ? f.ru : f.name, type: f.type, detail: f.region ?? "", lat: f.lat, lon: f.lon, bbox: f.bbox });
  }
  cities.forEach((p) => {
    // A million people outweighs one step of name match.
    const weight = 1.3 - Math.min(1.2, Math.log10((p.population ?? 0) + 1) / 5.5);
    const type = p.feature_code?.startsWith("PPL") ? "city" : p.feature_code?.startsWith("AIR") ? "airport" : "place";
    if (p.feature_code?.startsWith("PCL")) return; // countries already come with geometry
    out.push({ s: (best(p.name) ?? 1.5) + weight, key: `g${p.id}`, name: p.name, type, detail: [p.admin1, p.country].filter(Boolean).join(", "), lat: p.latitude, lon: p.longitude });
  });
  for (const v of volcanoes) {
    const s = best(v.name);
    if (s != null) out.push({ s: s + 0.5, key: `v${v.id}`, name: v.name, type: "volcano", detail: v.country, lat: v.lat, lon: v.lon });
  }
  for (const e of events) {
    const s = best(e.title);
    if (s != null) out.push({ s: s + 1.5, key: e.id, eventId: e.id, name: e.title, type: e.kind, detail: [e.severity, e.provider].filter(Boolean).join(", "), lat: e.lat, lon: e.lon });
  }
  return out.sort((a, b) => a.s - b.s).slice(0, 12).map(({ key, name, type, detail, lat, lon, bbox, featureId, eventId }) => ({ key, name, type, detail, lat, lon, bbox, featureId, eventId }));
}
