import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeGrid, sampleGrid } from "@/lib/grid";
import type { EarthEvent, GridHeader } from "@/lib/types";
import { dedupeQuakes, normalizeEonet, normalizeGdacs, normalizeUsgs, parseFires } from "@/server/events";
import { decodeGrib2, findIdx, parseIdx } from "@/server/grib2";
import { encodeGrid, gfsCandidates, halve, parseDods } from "@/server/grids";
import { allow, HttpError, readDate, readNumber, route } from "@/server/http";
import { score } from "@/lib/places";
import { contains, describe as describePlace, search } from "@/server/place";
import { activeSeries, dayIndex, parseGistemp, parseSeaLevel, summarizeSeaIce } from "@/server/science";
import { cached, healthOf, request, UpstreamError } from "@/server/upstream";

afterEach(() => vi.unstubAllGlobals());

const header = (o: Partial<GridHeader> = {}): GridHeader => ({ field: "t", nx: 4, ny: 3, lon0: 0, lat0: 90, dLon: 90, dLat: -90, components: 1, scale: 0.1, offset: 0, unit: "°C", source: {} as GridHeader["source"], ...o });
it("a quick preview keeps true values at the points it keeps", () => {
  const g = halve({ nx: 4, ny: 3, lon0: 0, lat0: 90, dLon: 90, dLat: -90, comps: [Float32Array.from([0, 1, 2, 3, 10, 11, 12, 13, 20, 21, 22, 23])] });
  expect(g).toMatchObject({ nx: 2, ny: 2, dLon: 180, dLat: -180 });
  expect([...g.comps[0]]).toEqual([0, 2, 20, 22]);
});
const trip = (h: GridHeader, c: number[][]) => { const b = encodeGrid(h, c.map((x) => Float32Array.from(x))); return decodeGrid(new Uint8Array(b).buffer); };

describe("grid transport", () => {
  it("keeps values and gaps, and wraps around the date line", () => {
    const g = trip(header(), [[0, 0, 0, 0, 10, 20, -30.5, 40, NaN, 0, 0, 0]]);
    expect(g.data[0][6]).toBeCloseTo(-30.5);
    expect(g.data[0][8]).toBeNaN();
    expect(sampleGrid(g, 0, 45)![0]).toBeCloseTo(15);
    expect(sampleGrid(g, 0, -45)![0]).toBeCloseTo(25); // between 270° and 0°
    expect(sampleGrid(g, -45, 0)).toBeNull(); // touches a missing cell
  });
  it("has no values outside a partial dataset", () => expect(sampleGrid(trip(header({ lat0: 10, dLat: -10 }), [Array(12).fill(1)]), 60, 0)).toBeNull());
});

/** Build a GRIB2 message on a 3x2 grid, with complex packing and second-order differencing like GFS uses. */
function grib(values: number[], opts: { template?: 0 | 3 } = {}) {
  const sec = (n: number, len: number) => { const b = Buffer.alloc(len); b.writeUInt32BE(len, 0); b[4] = n; return b; };
  const s3 = sec(3, 72);
  s3.writeUInt32BE(3, 30); s3.writeUInt32BE(2, 34); s3.writeInt32BE(90_000_000, 46); s3.writeInt32BE(0, 50);
  s3.writeUInt32BE(0x80000000 + 90_000_000, 55); // -90° in sign-magnitude
  s3.writeUInt32BE(120_000_000, 63); s3.writeUInt32BE(180_000_000, 67);
  const s6 = sec(6, 6); s6[5] = 255;
  let s5: Buffer, s7: Buffer;
  if (opts.template === 0) {
    s5 = sec(5, 21); s5.writeUInt16BE(0, 9); s5[19] = 8;
    s7 = sec(7, 5 + values.length); values.forEach((v, i) => (s7[5 + i] = v));
  } else {
    const d = values.map((v, i) => (i < 2 ? 0 : v - 2 * values[i - 1] + values[i - 2]));
    const min = Math.min(...d.slice(2));
    const enc = d.map((x, i) => (i < 2 ? 0 : x - min));
    s5 = sec(5, 49); s5.writeUInt16BE(3, 9); s5[19] = 8; s5.writeUInt32BE(1, 31); s5[35] = 8; s5.writeUInt32BE(values.length, 37); s5[41] = 1; s5.writeUInt32BE(values.length, 42); s5[47] = 2; s5[48] = 2;
    s7 = sec(7, 5 + 6 + 1 + values.length);
    s7.writeUInt16BE(values[0], 5); s7.writeUInt16BE(values[1], 7);
    s7.writeUInt16BE(min < 0 ? 0x8000 - min : min, 9);
    enc.forEach((v, i) => (s7[12 + i] = v));
  }
  s5.writeUInt32BE(values.length, 5); s5.writeFloatBE(100, 11); s5.writeUInt16BE(1, 17); // value = (100 + x) / 10
  const s0 = Buffer.alloc(16); s0.write("GRIB"); s0[7] = 2;
  return Buffer.concat([s0, s3, s5, s6, s7, Buffer.from("7777")]);
}

describe("GRIB2", () => {
  const values = [5, 9, 14, 10, 3, 20];
  it.each([0, 3] as const)("unpacks template 5.%i", (template) => {
    const g = decodeGrib2(grib(values, { template }));
    expect([g.nx, g.ny, g.lat0, g.dLat, g.dLon]).toEqual([3, 2, 90, -180, 120]);
    expect([...g.values].map((v) => +v.toFixed(3))).toEqual(values.map((v) => (100 + v) / 10));
  });
  it("rejects damaged messages", () => {
    expect(() => decodeGrib2(Buffer.from("not a grib file at all"))).toThrow("Not a GRIB2");
    expect(() => decodeGrib2(grib(values).subarray(0, 120))).toThrow();
  });
  it("prefers the instantaneous record in an index", () => {
    const idx = parseIdx("1:0:d=x:PRATE:surface:0-6 hour ave fcst:\n2:100:d=x:PRATE:surface:6 hour fcst:\n3:250:d=x:TMP:surface:6 hour fcst:");
    expect(findIdx(idx, "PRATE", "surface")).toMatchObject({ start: 100, end: 249 });
    expect(idx[2].end).toBeNull();
    expect(findIdx(idx, "XXX", "surface")).toBeNull();
  });
});

describe("choosing a model run", () => {
  const H = 3600_000, now = Date.parse("2026-12-03T12:30Z");
  it("uses the analysis at or just before a past time", () => {
    expect(gfsCandidates(Date.parse("2022-09-28T15:00Z"), now)[0]).toEqual({ cycle: Date.parse("2022-09-28T12:00Z"), fhour: 3 });
  });
  it("uses the newest run that can exist for the future, then older ones", () => {
    const c = gfsCandidates(Date.parse("2026-12-05T00:00Z"), now);
    expect(c[0].cycle).toBe(Date.parse("2026-12-03T06:00Z"));
    expect(c.every((x) => x.cycle + x.fhour * H === Date.parse("2026-12-05T00:00Z"))).toBe(true);
  });
});

it("reads ERDDAP binary replies", () => {
  const head = Buffer.from("Dataset {\n  GRID {\n    ARRAY:\n      Float32 sst[time = 1][latitude = 2];\n    MAPS:\n      Float64 time[time = 1];\n      Float32 latitude[latitude = 2];\n  } sst;\n} x;\n\nData:\n");
  const b = Buffer.alloc(16 + 16 + 16);
  [2, 2].forEach((v, i) => b.writeUInt32BE(v, i * 4)); b.writeFloatBE(1.5, 8); b.writeFloatBE(2.5, 12);
  [1, 1].forEach((v, i) => b.writeUInt32BE(v, 16 + i * 4)); b.writeDoubleBE(1000, 24);
  [2, 2].forEach((v, i) => b.writeUInt32BE(v, 32 + i * 4)); b.writeFloatBE(-10, 40); b.writeFloatBE(10, 44);
  const [g] = parseDods(Buffer.concat([head, b]));
  expect([...g.values]).toEqual([1.5, 2.5]);
  expect([...g.maps[1]]).toEqual([-10, 10]);
});

describe("events", () => {
  const usgs = (o = {}) => normalizeUsgs({ id: "a", geometry: { coordinates: [142, 38, 29] }, properties: { mag: 9.1, magType: "mww", place: "Japan", time: Date.parse("2011-03-11T05:46Z"), updated: 0, url: "u", alert: "red", tsunami: 1, title: "t", type: "earthquake", felt: 1, sig: 1, ...o } });
  it("keeps the provider's severity and invents none", () => {
    expect(usgs()).toMatchObject({ severity: "Mww 9.1", alert: "red", depthKm: 29, magnitude: 9.1 });
    expect(usgs({ mag: null, alert: null })).toMatchObject({ severity: null, alert: null, magnitude: null });
  });
  it("reads GDACS times as UTC and skips shapes it cannot place", () => {
    const f = { geometry: { type: "Point", coordinates: [1, 2] as [number, number] }, properties: { eventtype: "FL", eventid: 7, name: "Flood ", alertlevel: "Orange", iscurrent: "true", fromdate: "2026-12-01T00:00:00", datemodified: "2026-12-02T10:00:00", url: { report: "r" } } };
    expect(normalizeGdacs(f)).toMatchObject({ kind: "flood", title: "Flood", alert: "orange", startedAt: "2026-12-01T00:00:00.000Z", severity: null });
    expect(normalizeGdacs({ ...f, geometry: { ...f.geometry, type: "Polygon" } })).toBeNull();
  });
  it("uses the newest EONET position and keeps the track", () => {
    const g = (date: string, lon: number) => ({ date, type: "Point", coordinates: [lon, 0] as [number, number], magnitudeValue: 50, magnitudeUnit: "kts" });
    const e = normalizeEonet({ id: "1", title: "Storm", link: "l", closed: null, categories: [{ id: "severeStorms" }], sources: [], geometry: [g("2026-12-01T00:00:00Z", 1), g("2026-12-02T00:00:00Z", 5)] })!;
    expect(e).toMatchObject({ kind: "storm", lon: 5, severity: "50 kts", open: true });
    expect(e.track).toHaveLength(2);
  });
  it("drops the same earthquake reported twice", () => {
    const a = usgs(), dup: EarthEvent = { ...a, id: "g", provider: "GDACS", lat: 38.2 }, other: EarthEvent = { ...dup, id: "h", lat: 10 };
    expect(dedupeQuakes([a, dup, other]).map((e) => e.id)).toEqual(["usgs:a", "h"]);
  });
  it("reads fire files by column name", () => {
    expect(parseFires("acq_date,latitude,longitude,frp,confidence,acq_time\n2026-12-01,1.23456,2,9.5,high,0011")).toEqual([[1.235, 2, 9.5, "high", "2026-12-01T00:11:00Z"]]);
    expect(() => parseFires("a,b\n1,2")).toThrow();
  });
});

describe("science files", () => {
  it("skips months NASA has not published", () => expect(parseGistemp("Land-Ocean: Global Means\nYear,Jan,Feb,Mar\n2026,1.20,***,1.30")).toEqual([["2026-01-01T00:00:00Z", 1.2], ["2026-03-01T00:00:00Z", 1.3]]));
  it("averages overlapping altimeters", () => expect(parseSeaLevel("#x\nyear,A,B\n2020.0,10,20\n2020.5,,\n")).toEqual([["2020-01-01T00:00:00.000Z", 15]]));
  it("uses only the operational spacecraft", () => expect(activeSeries([{ time_tag: "2026-12-01T00:01:00", active: false, v: 1 }, { time_tag: "2026-12-01T00:01:00", active: true, v: 2 }, { time_tag: "2026-12-01T00:00:00", active: true, v: null }], "v")).toEqual([["2026-12-01T00:01:00Z", 2]]));
  it("ranks sea ice against the same date", () => {
    expect(dayIndex(3, 1)).toBe(60);
    const s = summarizeSeaIce("Year, Month, Day, Extent, Missing\n2000, 09, 15, 6.0, 0\n2012, 09, 15, 3.4, 0\n2026, 09, 15, 4.0, 0, ['x']");
    expect(s.latest).toEqual({ date: "2026-09-15", extent: 4, rank: 2, of: 3 });
  });
});

describe("places", () => {
  it("respects holes in a shape", () => {
    const sq = (a: number, b: number) => [[a, a], [b, a], [b, b], [a, b], [a, a]];
    const g = { type: "Polygon" as const, coordinates: [sq(0, 10), sq(4, 6)] };
    expect([contains(g, 1, 1), contains(g, 5, 5), contains(g, 11, 1)]).toEqual([true, false, false]);
  });
  it("identifies countries, oceans and lakes from bundled geography", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ elevation: [400] }));
    expect((await describePlace(41.3, 69.2)).country?.name).toBe("Uzbekistan");
    expect(await describePlace(30, -40)).toMatchObject({ title: "North Atlantic Ocean", country: null, elevation: null });
    expect((await describePlace(52.8, 107.2)).title).toBe("Lake Baikal");
    expect((await describePlace(-82, 40)).country?.continent).toBe("Antarctica");
  });
  it("matches without accents, and still works when online search is down", async () => {
    expect(score("São Tomé", "sao tome")).toBe(0);
    vi.stubGlobal("fetch", async () => { throw new Error("offline"); });
    const hits = await search("himalayas", "en");
    expect(hits[0]).toMatchObject({ name: "Himalayas", type: "mountains" });
    expect((await search("41.3, 69.2", "en"))[0].type).toBe("coordinates");
    expect((await search("Fransiya", "uz"))[0].name).toBe("France"); // shown in the reader's language by the browser
    expect((await search("Tinch okeani", "uz"))[0].name).toContain("Pacific");
    vi.stubGlobal("fetch", () => new Promise(() => {})); // a provider that never answers must not hold the search box
    const t = Date.now();
    expect((await search("sahara", "en"))[0].name).toBe("Sahara");
    expect(Date.now() - t).toBeLessThan(5000);
  }, 20000);
});

describe("requests", () => {
  it("retries server errors but not missing files", async () => {
    let n = 0;
    vi.stubGlobal("fetch", async () => new Response("ok", { status: ++n < 2 ? 503 : 200 }));
    expect((await request("ch4", "https://x.test")).toString()).toBe("ok");
    n = 0;
    vi.stubGlobal("fetch", async () => { n++; return new Response("", { status: 404 }); });
    await expect(request("ch4", "https://x.test")).rejects.toMatchObject({ status: 404 });
    expect(n).toBe(1);
  });
  it("shares one request, then serves the old copy marked stale when the provider dies", async () => {
    let calls = 0;
    const load = async () => { calls++; return "v1"; };
    const [a, b] = await Promise.all([cached("co2", "k", load, 0.01), cached("co2", "k", load, 0.01)]);
    expect([a.value, b.value, calls]).toEqual(["v1", "v1", 1]);
    await new Promise((r) => setTimeout(r, 25));
    const dead = () => cached("co2", "k", async () => { throw new UpstreamError("down"); }, 0.01);
    expect(await dead()).toMatchObject({ value: "v1", stale: true });
    expect(await dead()).toMatchObject({ value: "v1", stale: true }); // still flagged on the next hit
    await expect(cached("co2", "never", async () => { throw new UpstreamError("down"); })).rejects.toThrow("down");
    expect(healthOf("co2").cacheHits).toBeGreaterThan(0);
  });
  it("validates input and hides internals", async () => {
    const q = new URLSearchParams("lat=91&d=2026-02-31x&e=");
    expect(() => readNumber(q, "lat", -90, 90)).toThrow(HttpError);
    expect(() => readNumber(q, "e", 0, 1)).toThrow("Missing");
    expect(() => readDate(q, "d")).toThrow(HttpError);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await route(60, async () => { throw new Error("https://secret?apikey=123"); })(new Request("http://x/api/y"), {});
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain("123");
  });
  it("limits a flood from one address and recovers", () => {
    const t = Date.now();
    const ok = Array.from({ length: 200 }, () => allow("1.2.3.4", t)).filter(Boolean).length;
    expect(ok).toBe(120);
    expect(allow("5.6.7.8", t)).toBe(true);
    expect(allow("1.2.3.4", t + 2000)).toBe(true);
  });
});
