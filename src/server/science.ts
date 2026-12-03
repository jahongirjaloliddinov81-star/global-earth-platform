import "server-only";
import type { DatasetId } from "@/lib/datasets";
import type { Envelope } from "@/lib/types";
import { cached, getJson, provenance, request, UpstreamError } from "./upstream";
import { HttpError } from "./http";

export type Pt = [time: string, value: number];
const z = (s: string) => (s.endsWith("Z") ? s : `${s.replace(" ", "T")}Z`);
const lastTime = (p: Pt[]) => p.at(-1)?.[0] ?? null;
const thin = <T,>(a: T[], max: number) => {
  const step = Math.ceil(a.length / max);
  return step < 2 ? a : a.filter((_, i) => i % step === 0 || i === a.length - 1);
};

// ─── Space weather ────────────────────────────────────────────────────────

const SWPC = "https://services.swpc.noaa.gov";

export interface SpaceWeather {
  spacecraft: string | null;
  speed: Pt[];
  density: Pt[];
  bz: Pt[];
  xray: Pt[];
  kp: { time: string; kp: number; kind: "observed" | "estimated" | "predicted" }[];
  flares: { begin: string; peak: string | null; cls: string | null }[];
  scales: { R: string | null; S: string | null; G: string | null };
  missing: string[];
}

/** RTSW files carry every spacecraft; `active` marks the one SWPC treats as operational. */
export function activeSeries(rows: Record<string, unknown>[], field: string): Pt[] {
  return rows
    .filter((r) => r.active === true && typeof r[field] === "number" && (r[field] as number) > -9000)
    .map((r): Pt => [z(r.time_tag as string), r[field] as number])
    .sort((a, b) => a[0].localeCompare(b[0]));
}

export async function loadSpace(): Promise<Envelope<SpaceWeather>> {
  const r = await cached("space", "all", async () => {
    const get = <T,>(p: string) => getJson<T>("space", `${SWPC}${p}`, { retries: 1 });
    const parts = await Promise.allSettled([
      get<Record<string, unknown>[]>("/json/rtsw/rtsw_wind_1m.json"),
      get<Record<string, unknown>[]>("/json/rtsw/rtsw_mag_1m.json"),
      get<{ time_tag: string; flux: number; energy: string }[]>("/json/goes/primary/xrays-6-hour.json"),
      get<{ time_tag: string; kp: number | string; observed: string }[]>("/products/noaa-planetary-k-index-forecast.json"),
      get<{ begin_time: string; max_time: string | null; max_class: string | null }[]>("/json/goes/primary/xray-flares-7-day.json"),
      get<Record<string, { R: { Scale: string | null }; S: { Scale: string | null }; G: { Scale: string | null } }>>("/products/noaa-scales.json"),
    ]);
    const [wind, mag, xray, kp, flares, scales] = parts;
    if (parts.every((p) => p.status === "rejected")) throw new UpstreamError("No SWPC feed answered");
    const names = ["solar wind", "magnetic field", "X-ray flux", "Kp index", "flares", "NOAA scales"];
    const w = wind.status === "fulfilled" ? wind.value : [];
    return {
      spacecraft: (w.find((x) => x.active === true)?.source as string) ?? null,
      speed: thin(activeSeries(w, "proton_speed"), 360),
      density: thin(activeSeries(w, "proton_density"), 360),
      bz: mag.status === "fulfilled" ? thin(activeSeries(mag.value, "bz_gsm"), 360) : [],
      xray: xray.status === "fulfilled" ? xray.value.filter((x) => x.energy === "0.1-0.8nm" && x.flux > 0).map((x): Pt => [z(x.time_tag), x.flux]) : [],
      kp: kp.status === "fulfilled" ? kp.value.filter((k) => Number.isFinite(Number(k.kp))).map((k) => ({ time: z(k.time_tag), kp: Number(k.kp), kind: k.observed as "observed" })) : [],
      flares: flares.status === "fulfilled" ? flares.value.map((f) => ({ begin: z(f.begin_time), peak: f.max_time ? z(f.max_time) : null, cls: f.max_class })).reverse() : [],
      scales: { R: null, S: null, G: null, ...(scales.status === "fulfilled" ? { R: scales.value["0"].R.Scale, S: scales.value["0"].S.Scale, G: scales.value["0"].G.Scale } : {}) },
      missing: names.filter((_, i) => parts[i].status === "rejected"),
    } satisfies SpaceWeather;
  });
  const d = r.value;
  return { data: d, source: provenance("space", r, { observedAt: lastTime(d.speed) ?? lastTime(d.xray), note: d.missing.length ? `Not answering: ${d.missing.join(", ")}` : undefined }) };
}

export interface Cme { id: string; start: string; note: string; speed: number | null; link: string }
export async function loadCmes(): Promise<Envelope<Cme[]>> {
  const r = await cached("donki", "cme-14d", async () => {
    const day = (n: number) => new Date(Date.now() - n * 86400_000).toISOString().slice(0, 10);
    const key = process.env.NASA_API_KEY || "DEMO_KEY";
    type Raw = { activityID: string; startTime: string; note: string; link: string; cmeAnalyses: { isMostAccurate: boolean; speed: number }[] | null };
    const rows = await getJson<Raw[]>("donki", `https://api.nasa.gov/DONKI/CME?startDate=${day(14)}&endDate=${day(0)}&api_key=${encodeURIComponent(key)}`, { retries: 1 });
    return rows.map((c): Cme => ({ id: c.activityID, start: z(c.startTime.replace(/Z$/, ":00Z")), note: c.note, speed: c.cmeAnalyses?.find((a) => a.isMostAccurate)?.speed ?? null, link: c.link })).reverse();
  });
  return { data: r.value, source: provenance("donki", r, { observedAt: r.value[0]?.start ?? null }) };
}

// ─── Long climate records ─────────────────────────────────────────────────

export interface Indicator { unit: string; label: string; series: Pt[]; trend?: Pt[]; note?: string }

/** Whitespace columns with # comments. */
export const parseTable = (t: string) => t.split("\n").filter((l) => l.trim() && !l.startsWith("#")).map((l) => l.trim().split(/\s+/).map(Number));

export function parseGistemp(csv: string): Pt[] {
  const out: Pt[] = [];
  for (const line of csv.split("\n")) {
    const c = line.split(",");
    if (!/^\d{4}$/.test(c[0])) continue;
    for (let m = 1; m <= 12; m++) {
      const v = parseFloat(c[m]); // unpublished months are "***"
      if (Number.isFinite(v)) out.push([`${c[0]}-${String(m).padStart(2, "0")}-01T00:00:00Z`, v]);
    }
  }
  return out;
}

export function parseSeaLevel(csv: string): Pt[] {
  return csv.split("\n").filter((l) => /^\d{4}\./.test(l)).flatMap((l): Pt[] => {
    const [year, ...missions] = l.split(",");
    const vals = missions.filter((s) => s.trim() !== "").map(Number).filter(Number.isFinite);
    if (!vals.length) return [];
    const y = Number(year), whole = Math.floor(y);
    const t = Date.UTC(whole, 0, 1) + (y - whole) * (Date.UTC(whole + 1, 0, 1) - Date.UTC(whole, 0, 1));
    // Missions overlap during hand-over; average the ones reporting that cycle.
    return [[new Date(t).toISOString(), vals.reduce((a, b) => a + b, 0) / vals.length]];
  });
}

const ymd = (y: number, m: number, d = 1) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}T00:00:00Z`;
const text = async (id: DatasetId, url: string) => (await request(id, url, { timeoutMs: 45000 })).toString("utf8");

const INDICATORS: Record<string, () => Promise<Indicator>> = {
  co2: async () => {
    const rows = parseTable(await text("co2", "https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_daily_mlo.txt"));
    const daily = rows.filter((r) => r[4] > 0).map((r): Pt => [ymd(r[0], r[1], r[2]), r[4]]);
    return { unit: "ppm", label: "Carbon dioxide at Mauna Loa", series: thin(daily, 2200) };
  },
  ch4: async () => {
    const rows = parseTable(await text("ch4", "https://gml.noaa.gov/webdata/ccgg/trends/ch4/ch4_mm_gl.txt"));
    return { unit: "ppb", label: "Methane, global marine average", series: rows.map((r): Pt => [ymd(r[0], r[1]), r[3]]), trend: rows.map((r): Pt => [ymd(r[0], r[1]), r[5]]) };
  },
  gistemp: async () => ({ unit: "°C", label: "Global temperature anomaly", note: "Relative to the 1951-1980 average", series: parseGistemp(await text("gistemp", "https://data.giss.nasa.gov/gistemp/tabledata_v4/GLB.Ts+dSST.csv")) }),
  sealevel: async () => ({ unit: "mm", label: "Global mean sea level", note: "Seasonal cycle removed, no glacial isostatic adjustment", series: parseSeaLevel(await text("sealevel", "https://www.star.nesdis.noaa.gov/socd/lsa/SeaLevelRise/slr/slr_sla_gbl_free_ref_90.csv")) }),
  solarcycle: async () => {
    const rows = await getJson<{ "time-tag": string; ssn: number; smoothed_ssn: number }[]>("solarcycle", `${SWPC}/json/solar-cycle/observed-solar-cycle-indices.json`);
    const from = rows.filter((r) => r["time-tag"] >= "1950");
    return {
      unit: "", label: "Monthly sunspot number",
      series: from.filter((r) => r.ssn >= 0).map((r): Pt => [`${r["time-tag"]}-01T00:00:00Z`, r.ssn]),
      trend: from.filter((r) => r.smoothed_ssn >= 0).map((r): Pt => [`${r["time-tag"]}-01T00:00:00Z`, r.smoothed_ssn]),
    };
  },
};

export async function loadIndicator(id: string): Promise<Envelope<Indicator>> {
  if (!Object.hasOwn(INDICATORS, id)) throw new HttpError(404, "Unknown indicator");
  const r = await cached(id as DatasetId, "series", INDICATORS[id]);
  if (!r.value.series.length) throw new UpstreamError("The file had no readable rows");
  return { data: r.value, source: provenance(id as DatasetId, r, { observedAt: lastTime(r.value.series) }) };
}

// ─── Sea ice ──────────────────────────────────────────────────────────────

export interface SeaIce {
  /** Day-of-year arrays (0-365), extent in million km², null where missing. */
  median: (number | null)[];
  low: (number | null)[];
  high: (number | null)[];
  years: Record<string, (number | null)[]>;
  latest: { date: string; extent: number; rank: number; of: number };
}

/** Day index in a fixed leap-year calendar so 1 March lines up in every year. */
export const dayIndex = (month: number, day: number) => Math.round((Date.UTC(2000, month - 1, day) - Date.UTC(2000, 0, 1)) / 86400_000);

export function summarizeSeaIce(csv: string): SeaIce {
  const all: Record<string, (number | null)[]> = {};
  let last: [string, number, number] | null = null;
  for (const line of csv.split("\n")) {
    const [y, m, d, e] = line.split(",").map((s) => s.trim());
    if (!/^\d{4}$/.test(y)) continue;
    const extent = Number(e);
    if (!(extent > 0)) continue;
    const i = dayIndex(+m, +d);
    (all[y] ??= Array(366).fill(null))[i] = extent;
    last = [`${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`, extent, i];
  }
  if (!last) throw new UpstreamError("No sea ice rows found", null, false);
  const base = Object.keys(all).filter((y) => +y >= 1981 && +y <= 2010);
  const stat = (p: number) => Array.from({ length: 366 }, (_, i) => {
    const v = base.map((y) => all[y][i]).filter((x) => x != null).sort((a, b) => a - b);
    return v.length < 10 ? null : v[Math.round(p * (v.length - 1))];
  });
  const same = Object.values(all).map((y) => y[last[2]]).filter((x) => x != null);
  return {
    median: stat(0.5), low: stat(0.1), high: stat(0.9), years: all,
    latest: { date: last[0], extent: last[1], rank: same.filter((v) => v < last[1]).length + 1, of: same.length },
  };
}

export async function loadSeaIce(pole: string): Promise<Envelope<SeaIce>> {
  if (pole !== "north" && pole !== "south") throw new HttpError(404, "pole must be north or south");
  const L = pole === "north" ? "N" : "S";
  const r = await cached("seaice", pole, async () =>
    summarizeSeaIce(await text("seaice", `https://noaadata.apps.nsidc.org/NOAA/G02135/${pole}/daily/data/${L}_seaice_extent_daily_v4.0.csv`)));
  return { data: r.value, source: provenance("seaice", r, { observedAt: `${r.value.latest.date}T00:00:00Z` }) };
}
