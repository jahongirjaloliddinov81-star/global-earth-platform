import "server-only";
import type { DatasetId } from "@/lib/datasets";
import type { EarthEvent, Envelope, EventKind, Provenance } from "@/lib/types";
import { distanceKm } from "@/lib/geo";
import { cached, getJson, provenance, request, UpstreamError, type Loaded } from "./upstream";
import { HttpError, readDate, readNumber } from "./http";

const utc = (s: string) => (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? new Date(s).toISOString() : new Date(`${s.replace(" ", "T")}Z`).toISOString());

// ─── USGS ─────────────────────────────────────────────────────────────────

interface UsgsFeature {
  id: string;
  geometry: { coordinates: [number, number, number | null] };
  properties: { mag: number | null; magType: string | null; place: string | null; time: number; updated: number; url: string; alert: string | null; tsunami: number; title: string; type: string; felt: number | null; sig: number };
}
interface UsgsCollection { metadata: { generated: number; count: number }; features: UsgsFeature[] }

export function normalizeUsgs(f: UsgsFeature): EarthEvent {
  const p = f.properties;
  return {
    id: `usgs:${f.id}`, kind: "earthquake", title: p.place ?? p.title,
    lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], depthKm: f.geometry.coordinates[2],
    startedAt: new Date(p.time).toISOString(), updatedAt: new Date(p.updated).toISOString(),
    provider: "USGS", magnitude: p.mag,
    severity: p.mag == null ? null : `${p.magType ? p.magType[0].toUpperCase() + p.magType.slice(1) : "M"} ${p.mag.toFixed(1)}`,
    alert: (["green", "yellow", "orange", "red"] as const).find((a) => a === p.alert) ?? null,
    open: false, url: p.url,
  };
}

export async function loadEarthquakes(q: URLSearchParams): Promise<Envelope<EarthEvent[]>> {
  const min = readNumber(q, "min", 0, 10, 2.5);
  const start = q.get("start");
  const local = q.has("lat");
  let key: string, url: string, ttl: number | undefined;
  if (start || local) {
    const now = new Date().toISOString().slice(0, 10);
    const from = readDate(q, "start", "1970-01-01");
    const to = readDate(q, "end", now);
    const u = new URL("https://earthquake.usgs.gov/fdsnws/event/1/query");
    const params: Record<string, string> = { format: "geojson", starttime: from, endtime: `${to}T23:59:59`, minmagnitude: String(min), orderby: local && !start ? "magnitude" : "time", limit: "500", eventtype: "earthquake" };
    if (local) {
      params.latitude = readNumber(q, "lat", -90, 90).toFixed(2);
      params.longitude = readNumber(q, "lon", -180, 180).toFixed(2);
      params.maxradiuskm = String(readNumber(q, "radius", 1, 2000, 300));
    }
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    [key, url, ttl] = [u.search, u.toString(), to >= now ? 300 : 86400];
  } else {
    // The pre-built feeds are what USGS asks applications to poll.
    const span = q.get("span") ?? "day";
    if (!["hour", "day", "week", "month"].includes(span)) throw new HttpError(400, "span must be hour, day, week or month");
    const level = min >= 4.5 ? "4.5" : min >= 2.5 ? "2.5" : "1.0";
    [key, url, ttl] = [`${level}_${span}`, `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${level}_${span}.geojson`, span === "day" || span === "hour" ? 60 : 300];
  }
  const loaded = await cached("earthquakes", key, () => getJson<UsgsCollection>("earthquakes", url, { timeoutMs: 30000 }), ttl);
  const generated = new Date(loaded.value.metadata.generated).toISOString();
  const data = loaded.value.features.filter((f) => f.properties.type === "earthquake" && (f.properties.mag ?? -1) >= min).map(normalizeUsgs);
  return {
    data,
    source: provenance("earthquakes", loaded, {
      observedAt: generated, historical: Boolean(start || local),
      note: loaded.value.features.length >= 500 ? "Showing the first 500 matches" : undefined,
    }),
  };
}

// ─── GDACS ────────────────────────────────────────────────────────────────

const GDACS_KIND: Record<string, EventKind> = { EQ: "earthquake", TC: "cyclone", FL: "flood", VO: "volcano", WF: "wildfire", DR: "drought", TS: "tsunami" };
interface GdacsFeature {
  geometry: { type: string; coordinates: [number, number] };
  properties: { eventtype: string; eventid: number; name: string; alertlevel: string; iscurrent: string; fromdate: string; datemodified: string; url: { report: string }; severitydata?: { severity: number; severitytext: string; severityunit: string } };
}
export function normalizeGdacs(f: GdacsFeature): EarthEvent | null {
  const p = f.properties;
  const kind = GDACS_KIND[p.eventtype];
  if (!kind || f.geometry?.type !== "Point") return null;
  const alert = p.alertlevel?.toLowerCase();
  return {
    id: `gdacs:${p.eventtype}${p.eventid}`, kind, title: p.name.trim(), lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
    startedAt: utc(p.fromdate), updatedAt: utc(p.datemodified), provider: "GDACS",
    severity: p.severitydata?.severitytext?.trim() || null,
    alert: (["green", "orange", "red"] as const).find((a) => a === alert) ?? null,
    magnitude: kind === "earthquake" ? p.severitydata?.severity ?? null : null, depthKm: null,
    open: p.iscurrent === "true", url: p.url.report,
  };
}
async function loadGdacs(): Promise<[EarthEvent[], Loaded<unknown>, string | null]> {
  const r = await cached("gdacs", "current", () => getJson<{ features: GdacsFeature[] }>("gdacs", "https://www.gdacs.org/gdacsapi/api/events/geteventlist/EVENTS4APP"));
  const ev = r.value.features.map(normalizeGdacs).filter((e) => e !== null);
  return [ev, r, newest(ev)];
}

// ─── EONET ────────────────────────────────────────────────────────────────

const EONET_KIND: Record<string, EventKind> = { wildfires: "wildfire", volcanoes: "volcano", severeStorms: "storm", floods: "flood", earthquakes: "earthquake", drought: "drought", landslides: "landslide", seaLakeIce: "ice", dustHaze: "dust", tempExtremes: "temperature", snow: "other", waterColor: "other", manmade: "other" };
interface EonetEvent {
  id: string; title: string; link: string; closed: string | null;
  categories: { id: string }[];
  sources: { url: string }[];
  geometry: { date: string; type: string; coordinates: [number, number]; magnitudeValue: number | null; magnitudeUnit: string | null }[];
}
export function normalizeEonet(e: EonetEvent): EarthEvent | null {
  const pts = e.geometry.filter((g) => g.type === "Point");
  const last = pts.at(-1);
  if (!last) return null;
  return {
    id: `eonet:${e.id}`, kind: EONET_KIND[e.categories[0]?.id] ?? "other", title: e.title,
    lon: last.coordinates[0], lat: last.coordinates[1], startedAt: utc(pts[0].date), updatedAt: utc(last.date),
    provider: "NASA EONET", severity: last.magnitudeValue == null ? null : `${last.magnitudeValue} ${last.magnitudeUnit ?? ""}`.trim(),
    alert: null, magnitude: null, depthKm: null, open: e.closed === null, url: e.sources[0]?.url ?? e.link,
    track: pts.length > 1 ? pts.map((g) => [g.coordinates[0], g.coordinates[1], utc(g.date)]) : undefined,
  };
}
async function loadEonet(): Promise<[EarthEvent[], Loaded<unknown>, string | null]> {
  const r = await cached("eonet", "open", () => getJson<{ events: EonetEvent[] }>("eonet", "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=60&limit=500", { timeoutMs: 25000, retries: 1 }));
  const ev = r.value.events.map(normalizeEonet).filter((e) => e !== null);
  return [ev, r, newest(ev)];
}

// ─── NHC ──────────────────────────────────────────────────────────────────

const NHC_CLASS: Record<string, string> = { TD: "Tropical depression", TS: "Tropical storm", HU: "Hurricane", STD: "Subtropical depression", STS: "Subtropical storm", PTC: "Post-tropical cyclone", TY: "Typhoon", PC: "Potential tropical cyclone" };
interface NhcStorm { id: string; name: string; classification: string; intensity: string; latitudeNumeric: number; longitudeNumeric: number; lastUpdate: string; publicAdvisory?: { url?: string } }
async function loadNhc(): Promise<[EarthEvent[], Loaded<unknown>, string | null]> {
  const r = await cached("nhc", "active", () => getJson<{ activeStorms: NhcStorm[] }>("nhc", "https://www.nhc.noaa.gov/CurrentStorms.json"));
  const ev = r.value.activeStorms.map((s): EarthEvent => ({
    id: `nhc:${s.id}`, kind: "cyclone", title: `${NHC_CLASS[s.classification] ?? "Tropical cyclone"} ${s.name}`,
    lat: s.latitudeNumeric, lon: s.longitudeNumeric, startedAt: utc(s.lastUpdate), updatedAt: utc(s.lastUpdate),
    provider: "NOAA NHC", severity: s.intensity ? `${s.intensity} kt sustained wind` : null,
    alert: null, magnitude: null, depthKm: null, open: true, url: s.publicAdvisory?.url ?? "https://www.nhc.noaa.gov/",
  }));
  // An empty list is a valid, current answer: no storms.
  return [ev, r, ev.length ? newest(ev) : r.retrievedAt];
}

// ─── Combined ─────────────────────────────────────────────────────────────

const newest = (e: EarthEvent[]) => e.reduce<string | null>((m, x) => ((x.updatedAt ?? x.startedAt) > (m ?? "") ? x.updatedAt ?? x.startedAt : m), null);

/** Drop GDACS/EONET earthquakes that USGS already lists: same 10 minutes and within 150 km. */
export function dedupeQuakes(events: EarthEvent[]): EarthEvent[] {
  const usgs = events.filter((e) => e.provider === "USGS");
  return events.filter((e) => e.kind !== "earthquake" || e.provider === "USGS" || !usgs.some((u) =>
    Math.abs(Date.parse(u.startedAt) - Date.parse(e.startedAt)) < 600_000 && distanceKm(u.lat, u.lon, e.lat, e.lon) < 150));
}

export interface EventsResponse { data: EarthEvent[]; sources: Provenance[] }

/** Each provider fails independently; a dead one is reported as UNAVAILABLE instead of hiding the rest. */
export async function loadEvents(): Promise<EventsResponse> {
  const quakes = async (): Promise<[EarthEvent[], Loaded<unknown>, string | null]> => {
    const e = await loadEarthquakes(new URLSearchParams({ min: "4.5", span: "week" }));
    return [e.data, { value: null, retrievedAt: e.source.retrievedAt, stale: e.source.stale }, e.source.observedAt];
  };
  const jobs: [DatasetId, () => Promise<[EarthEvent[], Loaded<unknown>, string | null]>][] = [["earthquakes", quakes], ["gdacs", loadGdacs], ["eonet", loadEonet], ["nhc", loadNhc]];
  const settled = await Promise.allSettled(jobs.map(([, f]) => f()));
  const data: EarthEvent[] = [];
  const sources = settled.map((s, i): Provenance => {
    const id = jobs[i][0];
    if (s.status === "fulfilled") {
      data.push(...s.value[0]);
      return provenance(id, s.value[1], { observedAt: s.value[2] });
    }
    const reason = s.reason instanceof UpstreamError ? s.reason.message : "Unexpected response";
    return { ...provenance(id, { retrievedAt: new Date().toISOString(), stale: true }, { observedAt: null, note: reason }), status: "UNAVAILABLE" };
  });
  return {
    data: dedupeQuakes(data).sort((a, b) => (b.updatedAt ?? b.startedAt).localeCompare(a.updatedAt ?? a.startedAt)),
    sources,
  };
}

// ─── Volcanoes ────────────────────────────────────────────────────────────

export interface Volcano { id: number; name: string; country: string; type: string; elevation: number | null; lastEruption: number | null; setting: string; lat: number; lon: number; alertLevel: string | null; alertColor: string | null; alertUrl: string | null; alertAt: string | null }
type Gvp = { features: { geometry: { coordinates: [number, number] }; properties: { Volcano_Number: number; Volcano_Name: string; Country: string; Primary_Volcano_Type: string; Elevation: number | null; Last_Eruption_Year: number | null; Tectonic_Setting: string; Geological_Summary: string } }[] };
const loadGvp = () => cached("volcanoes", "holocene", () => getJson<Gvp>("volcanoes", "https://webservices.volcano.si.edu/geoserver/GVP-VOTW/ows?service=WFS&version=1.0.0&request=GetFeature&typeName=GVP-VOTW:Smithsonian_VOTW_Holocene_Volcanoes&outputFormat=application/json", { timeoutMs: 45000 }));

/** The descriptions are most of the catalogue's size, so they are sent one at a time. */
export async function loadVolcanoSummary(id: number): Promise<{ summary: string }> {
  const v = (await loadGvp()).value.features.find((f) => f.properties.Volcano_Number === id);
  if (!v) throw new HttpError(404, "Unknown volcano");
  return { summary: v.properties.Geological_Summary };
}

export async function loadVolcanoes(): Promise<{ data: Volcano[]; sources: Provenance[] }> {
  type Alert = { vnum: string; alert_level: string; color_code: string; notice_url: string; sent_utc: string };
  const [gvp, alerts] = await Promise.allSettled([
    loadGvp(),
    cached("volcanoalerts", "elevated", () => getJson<Alert[]>("volcanoalerts", "https://volcanoes.usgs.gov/hans-public/api/volcano/getElevatedVolcanoes")),
  ]);
  if (gvp.status === "rejected") throw gvp.reason;
  const byId = new Map(alerts.status === "fulfilled" ? alerts.value.value.map((a) => [Number(a.vnum), a]) : []);
  const data = gvp.value.value.features.map(({ geometry, properties: p }): Volcano => {
    const a = byId.get(p.Volcano_Number);
    return {
      id: p.Volcano_Number, name: p.Volcano_Name, country: p.Country, type: p.Primary_Volcano_Type, elevation: p.Elevation,
      lastEruption: p.Last_Eruption_Year, setting: p.Tectonic_Setting,
      lon: geometry.coordinates[0], lat: geometry.coordinates[1],
      alertLevel: a?.alert_level ?? null, alertColor: a?.color_code ?? null, alertUrl: a?.notice_url ?? null, alertAt: a ? utc(a.sent_utc) : null,
    };
  });
  const sources = [provenance("volcanoes", gvp.value, { observedAt: null })];
  sources.push(alerts.status === "fulfilled"
    ? provenance("volcanoalerts", alerts.value, { observedAt: data.reduce<string | null>((m, v) => (v.alertAt && v.alertAt > (m ?? "") ? v.alertAt : m), null) })
    : { ...provenance("volcanoalerts", { retrievedAt: new Date().toISOString(), stale: true }, { observedAt: null }), status: "UNAVAILABLE" });
  return { data, sources };
}

// ─── FIRMS ────────────────────────────────────────────────────────────────

/** lat, lon, fire radiative power (MW), confidence, acquisition time */
export type Fire = [lat: number, lon: number, frp: number, confidence: string, at: string];
const MAX_FIRES = 15000;

export function parseFires(csv: string): Fire[] {
  const [head, ...rows] = csv.trim().split("\n").map((l) => l.trim().split(","));
  const [la, lo, fr, co, da, ti] = ["latitude", "longitude", "frp", "confidence", "acq_date", "acq_time"].map((n) => head.indexOf(n));
  if ([la, lo, fr, co, da, ti].includes(-1)) throw new UpstreamError("Unexpected FIRMS file format", null, false);
  return rows.map((c): Fire => [+(+c[la]).toFixed(3), +(+c[lo]).toFixed(3), +c[fr], c[co], `${c[da]}T${c[ti].padStart(4, "0").replace(/(..)(..)/, "$1:$2")}:00Z`]);
}

export async function loadFires(): Promise<Envelope<{ total: number; fires: Fire[] }>> {
  const r = await cached("firms", "world-24h", async () => {
    const all = parseFires((await request("firms", "https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_24h.csv", { timeoutMs: 60000 })).toString("utf8"));
    const latest = all.reduce((m, f) => (f[4] > m ? f[4] : m), "");
    // Strongest first; the cap keeps the browser responsive on heavy burning days.
    return { latest, total: all.length, fires: all.sort((a, b) => b[2] - a[2]).slice(0, MAX_FIRES) };
  });
  const { latest, total, fires } = r.value;
  return {
    data: { total, fires },
    source: provenance("firms", r, { observedAt: latest || null, note: `Strongest ${fires.length.toLocaleString("en-GB")} of ${total.toLocaleString("en-GB")} detections. Includes gas flares and volcanoes` }),
  };
}
