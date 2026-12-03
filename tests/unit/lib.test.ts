import { describe, expect, it } from "vitest";
import { annual, koppen, monthlyNormals, trendPerDecade } from "@/lib/climate";
import { DATASETS, statusFor } from "@/lib/datasets";
import { FIELDS, paletteColor } from "@/lib/fields";
import { advect, astronomicalSeason, compass, dayLengthHours, distanceKm, mercX, mercY, moonPhase, parseCoord, solarElevation, subsolarPoint, uvToCurrent, uvToWind, wrapLon } from "@/lib/geo";
import { GIBS_BY_ID, gibsDate } from "@/lib/gibs";
import { fmt, type UnitPrefs } from "@/lib/units";
import { mergeHits, photonUrls, readKind, readNominatim, readPhoton } from "@/lib/places";
import { simplifyPolygons } from "../../scripts/simplify.mjs";
import { readPhoto } from "@/map/imagery";
import { DEFAULT_PREFS, fromQuery, getState, readPrefs, toQuery } from "@/lib/store";
import { mergePrefs } from "@/lib/account";
import { trackFor } from "@/ui/Timeline";
import { DICTIONARIES } from "@/i18n/dictionaries";

const metric: UnitPrefs = { temp: "C", wind: "ms", system: "metric" };
const imperial: UnitPrefs = { temp: "F", wind: "mph", system: "imperial" };

describe("wind vectors", () => {
  it("names the direction wind comes from", () => {
    expect(uvToWind(10, 0).from).toBeCloseTo(270); // blowing east is a westerly
    expect(uvToWind(0, -5)).toEqual({ speed: 5, from: 0 }); // blowing south is a northerly
    expect(uvToWind(3, 4).speed).toBe(5);
  });
  it("names the direction a current goes to", () => {
    expect(uvToCurrent(1, 0).toward).toBeCloseTo(90);
    expect(uvToCurrent(0, -1).toward).toBeCloseTo(180);
  });
  it("moves particles by true distance, further in longitude near the poles", () => {
    const [lon] = advect(0, 0, 10, 0, 11119.5);
    expect(lon).toBeCloseTo(1, 3); // 111.2 km is one degree at the equator
    expect(advect(0, 60, 10, 0, 11119.5)[0]).toBeCloseTo(2, 2);
    expect(advect(179.9, 0, 10, 0, 11119.5)[0]).toBeCloseTo(-179.1, 2);
  });
  it("compass", () => expect([0, 44, 90, 225, 359, -90].map(compass)).toEqual(["N", "NE", "E", "SW", "N", "W"]));
});

describe("coordinates", () => {
  it("projects to Mercator", () => {
    expect([mercX(-180), mercX(0), mercX(180)]).toEqual([0, 0.5, 1]);
    expect(mercY(0)).toBeCloseTo(0.5);
    expect(mercY(85.0511288)).toBeCloseTo(0, 5);
  });
  it("wraps and measures", () => {
    expect([wrapLon(190), wrapLon(-190), wrapLon(540)]).toEqual([-170, 170, -180]);
    expect(distanceKm(51.5, -0.13, 48.86, 2.35)).toBeCloseTo(343, -1);
  });
  it("parses typed coordinates and rejects the impossible", () => {
    expect(parseCoord("41.3, 69.2")).toEqual({ lat: 41.3, lon: 69.2 });
    expect(parseCoord("33.9S 18.4E")).toEqual({ lat: -33.9, lon: 18.4 });
    expect(parseCoord("99, 10")).toBeNull();
    expect(parseCoord("Paris")).toBeNull();
  });
});

describe("astronomy", () => {
  it("puts the Sun on the tropics at the solstices and the equator at the equinox", () => {
    expect(subsolarPoint(new Date("2026-06-21T08:24Z")).lat).toBeCloseTo(23.44, 1);
    expect(subsolarPoint(new Date("2026-12-21T20:50Z")).lat).toBeCloseTo(-23.44, 1);
    expect(subsolarPoint(new Date("2026-03-20T14:46Z")).lat).toBeCloseTo(0, 1);
  });
  it("gives polar night, midnight sun and a 12 hour equator", () => {
    const june = new Date("2026-06-21T12:00Z");
    expect([dayLengthHours(80, june), dayLengthHours(-80, june)]).toEqual([24, 0]);
    expect(dayLengthHours(0, june)).toBeCloseTo(12.1, 1);
    expect(solarElevation(0, 0, new Date("2026-03-20T12:07Z"))).toBeGreaterThan(88);
  });
  it("flips seasons between hemispheres and knows a full moon", () => {
    expect(astronomicalSeason(50, new Date("2026-12-03"))).toBe("autumn");
    expect(astronomicalSeason(-50, new Date("2026-12-25"))).toBe("summer");
    expect(moonPhase(new Date("2025-03-14T06:55Z")).name).toBe("Full moon"); // total lunar eclipse
  });
});

describe("units", () => {
  it("converts, and keeps temperature differences free of the 32 degree offset", () => {
    expect(fmt(100, "°C", imperial)).toBe("212°F");
    expect(fmt(1, "Δ°C", imperial)).toBe("1.8°F");
    expect(fmt(10, "m/s", imperial)).toBe("22 mph");
    expect(fmt(1013.25, "hPa", imperial)).toBe("29.92 inHg");
  });
  it("shows a gap as a gap and never as zero", () => {
    expect([fmt(null, "mm", metric), fmt(NaN, "°C", metric), fmt(0, "mm", metric)]).toEqual(["—", "—", "0.0 mm"]);
    expect(fmt(-0.2, "°C", metric)).toBe("0°C");
  });
});

describe("freshness labels", () => {
  const now = Date.parse("2026-12-03T12:00Z");
  const ago = (s: number) => new Date(now - s * 1000).toISOString();
  it("uses LIVE only for observations that are minutes old", () => {
    expect(statusFor(DATASETS.space, ago(60), { now })).toBe("LIVE");
    expect(statusFor(DATASETS.space, ago(3600), { now })).toBe("RECENT");
    expect(statusFor(DATASETS.space, ago(86400), { now })).toBe("DELAYED");
  });
  it("never calls a cached fallback, a model or an undated value live", () => {
    expect(statusFor(DATASETS.space, ago(1), { now, stale: true })).toBe("DELAYED");
    expect(statusFor(DATASETS.gfs, ago(1), { now })).toBe("FORECAST");
    expect(statusFor(DATASETS.space, null, { now })).toBe("DELAYED");
    expect(Object.values(DATASETS).filter((d) => d.liveWithin > 0).map((d) => d.id)).toEqual(["earthquakes", "space"]);
  });
});

describe("climate", () => {
  const year = (t: number[], p: number[]) => ({ months: t.map((x, i) => ({ t: x, p: p[i] })), years: 30 });
  it("classifies well-known stations", () => {
    expect(koppen(year([26, 26, 27, 27, 28, 28, 27, 27, 27, 27, 27, 26], [240, 160, 190, 180, 170, 160, 160, 180, 170, 190, 250, 290]), 1.3).code).toBe("Af"); // Singapore
    expect(koppen(year([14, 16, 18, 22, 27, 30, 31, 31, 29, 25, 20, 15], [5, 4, 4, 1, 1, 0, 0, 0, 0, 1, 4, 5]), 30).code).toBe("BWh"); // Cairo
    expect(koppen(year([5, 5, 8, 10, 14, 17, 19, 19, 16, 12, 8, 6], [55, 41, 42, 44, 49, 45, 45, 50, 49, 69, 59, 55]), 51.5).code).toBe("Cfb"); // London
    expect(koppen(year([-39, -34, -19, -4, 8, 17, 20, 15, 6, -7, -27, -37], [9, 8, 6, 9, 20, 34, 38, 39, 30, 20, 15, 10]), 62).code).toMatch(/^D.d$/); // Yakutsk
    expect(koppen(year([-28, -44, -58, -65, -66, -66, -67, -68, -66, -57, -43, -32], Array(12).fill(3)), -78).code).toBe("EF"); // Vostok
  });
  it("refuses partial months and years", () => {
    expect(monthlyNormals(["2020-01-01"], [1], [1])).toBeNull();
    expect(annual(["2020-01-01", "2020-01-02"], [1, 2], "mean")).toEqual([]);
    expect(trendPerDecade([[2000, 1], [2001, 2]])).toBeNull();
    expect(trendPerDecade(Array.from({ length: 20 }, (_, i) => [2000 + i, i * 0.05]))).toBeCloseTo(0.5);
  });
});

describe("layers and time", () => {
  it("has ordered palettes that clamp at both ends", () => {
    for (const f of FIELDS) {
      expect(f.palette.every(([v], i) => !i || v > f.palette[i - 1][0]), f.id).toBe(true);
      expect(paletteColor(f.palette, 1e9)).toEqual(paletteColor(f.palette, f.palette[f.palette.length - 1][0]));
    }
  });
  it("never asks for a satellite image that cannot exist", () => {
    const now = Date.parse("2026-12-03T12:00Z");
    expect(gibsDate(GIBS_BY_ID.VIIRS_NOAA20_CorrectedReflectance_TrueColor!, "2030-01-01", now)).toBe("2026-12-02");
    expect(gibsDate(GIBS_BY_ID.AMSRU2_Sea_Ice_Concentration_12km!, null, now)).toBe("2025-09-01");
    expect(gibsDate(GIBS_BY_ID.MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual!, "2010-06-15", now)).toBe("2010-01-01");
  });
  it("gives each kind of data its own time step", () => {
    const now = Date.parse("2026-12-03T12:00Z"), H = 3600_000;
    expect(trackFor("wind", null, null, now).step).toBe(3 * H);
    expect(trackFor("currents", null, null, now)).toMatchObject({ step: 24 * H, daily: true });
    const past = Date.parse("2022-09-28T12:00Z"), r = trackFor("wind", null, past, now);
    expect(r.start).toBeLessThan(past);
    expect(r.end).toBeGreaterThan(past);
  });
});

describe("finding anything by name or kind", () => {
  it("understands kinds in three languages, before or after the place", () => {
    expect(readKind("schools in Namangan")).toEqual({ tag: "amenity:school", where: "namangan", sure: true });
    expect(readKind("Namangandagi maktablar")).toEqual({ tag: "amenity:school", where: "namangan", sure: true });
    expect(readKind("Namangan maktablari")).toEqual({ tag: "amenity:school", where: "namangan", sure: true });
    expect(readKind("аптека Ташкент")).toEqual({ tag: "amenity:pharmacy", where: "ташкент", sure: false });
    expect(readKind("doʻkon")).toEqual({ tag: "shop", where: "", sure: true });
    expect(readKind("детский сад")).toEqual({ tag: "amenity:kindergarten", where: "", sure: true });
  });
  it("leaves names alone", () => {
    expect(readKind("Heathrow airport")?.sure).toBe(false);
    expect(readKind("Harvard University")?.sure).toBe(false);
    expect(readKind("Bank of America")).toBeNull();
    for (const q of ["12-maktab Namangan", "Korzinka", "Parkent", "Bankside"]) expect(readKind(q)).toBeNull();
  });
  it("asks near the view only when zoomed in", () => {
    const at = { lat: 41, lon: 71.67, zoom: 12 };
    expect(photonUrls("pharmacy", "en", at)[0]).toContain("reverse?lat=41.000&lon=71.670&osm_tag=amenity%3Apharmacy");
    expect(photonUrls("pharmacy", "en", { ...at, zoom: 2 })).toHaveLength(1);
    expect(photonUrls("Paris", "uz", null)[0]).not.toContain("lang");
  });
  const f = (p: object, c = [71.65, 41]) => ({ geometry: { coordinates: c }, properties: p });
  it("reads results, with the outline turned to west, south, east, north", () => {
    const [h] = readPhoton({ features: [f({ osm_type: "R", osm_id: 1, osm_key: "place", osm_value: "county", type: "county", name: "Pap District", state: "Namangan Province", country: "Uzbekistan", extent: [70.3, 41.4, 71.3, 40.6] })] }, "Pop tumani", false);
    expect(h).toMatchObject({ name: "Pap District", type: "county", detail: "Namangan Province, Uzbekistan", bbox: [70.3, 40.6, 71.3, 41.4] });
  });
  it("prefers the famous city to a village nearby, and the right number", () => {
    const row = (place_id: number, name: string, importance: number) => ({ place_id, name, importance, display_name: name, category: "place", type: "city", lat: "40", lon: "67" });
    const first = (rows: object[], q: string) => mergeHits(readNominatim(rows, q))[0].key;
    expect(first([row(1, "Samarkand", 0.1), row(2, "Samarkand", 0.62)], "Samarqand")).toBe("n2");
    expect(first([row(1, "Namangan 46-maktab", 0), row(2, "Namangan 12-maktab", 0)], "12-maktab Namangan")).toBe("n2");
  });
  it("survives broken answers", () => {
    expect(readPhoton(null, "x", false)).toEqual([]);
    expect(readPhoton({ features: [{}, f({}), f({ name: "A" }, [500, 0]), f({ name: "B" }, [])] }, "x", false)).toEqual([]);
  });
  it("puts the best first and drops repeats", () => {
    const h = (key: string, name: string, s: number, lat = 41, zoom = 17) => ({ key, name, s, lat, lon: 71, zoom, type: "x", detail: "" });
    expect(mergeHits([h("a", "Korzinka", 1), h("b", "Korzinka", 1.1, 41.001), h("c", "Korzinka", 1.2, 41.05)], [h("d", "Namangan", 0)]).map((x) => x.key)).toEqual(["d", "a", "c"]);
  });
});

describe("photograph details from Esri", () => {
  const row = (m: string, date: string, min: string, max: string, source = "Vantor") => ({ attributes: { "RESOLUTION (M)": m, "DATE (YYYYMMDD)": date, SOURCE_INFO: source, MinMapLevel: min, MaxMapLevel: max } });
  const answer = { results: [row("15", "19990101", "0", "12"), row("0.34", "20250510", "13", "18")] };
  it("describes the photograph drawn at that level", () => {
    expect(readPhoto(answer, 10)).toEqual({ metres: 15, date: "1999-01-01", source: "Vantor" });
    expect(readPhoto(answer, 17)?.metres).toBe(0.34);
  });
  it("prefers the photograph drawn on top", () => {
    const city = row("0.6", "20240314", "12", "19", "City");
    const both = { results: [row("0.34", "20251007", "12", "19"), { attributes: { ...city.attributes, DrawOrder: "100" } }] };
    expect(readPhoto(both, 18)?.source).toBe("City");
  });
  it("past the last level, describes the one still on screen", () => expect(readPhoto(answer, 20)?.date).toBe("2025-05-10"));
  it("never invents a value", () => {
    expect(readPhoto({ results: [] }, 12)).toBeNull();
    expect(readPhoto({ error: { code: 498 } }, 12)).toBeNull();
    expect(readPhoto({ results: [row("Null", "Null", "0", "19")] }, 12)).toBeNull();
    expect(readPhoto({ results: [row("0.5", "Null", "0", "19", "Null")] }, 12)).toEqual({ metres: 0.5, date: null, source: null });
  });
});

describe("thinning borders", () => {
  it("keeps a shared border identical on both sides", () => {
    const wall = Array.from({ length: 21 }, (_, i) => [10 + (i % 2) * 0.01 + (i === 10 ? 1 : 0), i]);
    const west = [[0, 0], ...wall, [0, 20], [0, 0]], east = [[20, 20], ...wall.toReversed(), [20, 0], [20, 20]];
    const out = simplifyPolygons([west, east].map((r) => ({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [r] } })), 0.05);
    const on = (i: number) => new Set((out[i].geometry.coordinates[0] as number[][]).filter((p) => p[0] >= 10 && p[0] < 12).map(String));
    expect(on(0)).toEqual(on(1));
    expect(on(0).size).toBeLessThan(10);
    expect(on(0)).toContain("11,10");
  });
});

describe("links and saved settings", () => {
  const now = Date.parse("2026-12-03T12:00Z");
  it("round-trips a view", () => {
    const s = { ...getState(), projection: "mercator" as const, basemap: "terrain" as const, field: "wind", time: Date.parse("2026-12-04T06:00Z"), selection: { lat: 41.3, lon: 69.2 } };
    const { patch, view } = fromQuery(toQuery(s, { lat: 10, lon: 20, zoom: 3 }), now);
    expect(view).toEqual({ lat: 10, lon: 20, zoom: 3 });
    expect(patch).toMatchObject({ projection: "mercator", basemap: "terrain", field: "wind", time: s.time, selection: s.selection });
  });
  it("keeps the tilt of a shared close-up", () => {
    const v = { lat: 41.31112, lon: 69.27971, zoom: 17.5, pitch: 60, bearing: -45 };
    expect(fromQuery(toQuery(getState(), v), now).view).toEqual(v);
    expect(fromQuery("?at=41,69,12,500,0", now).view).toEqual({ lat: 41, lon: 69, zoom: 12 });
  });
  it("ignores hostile or broken links", () => {
    const { patch, view } = fromQuery("?at=999,0,1&layer=constructor&map=evil&pin=,&image=__proto__&time=x&show=borders,hack", now);
    expect(view).toBeNull();
    expect(patch).not.toHaveProperty("field");
    expect(patch).not.toHaveProperty("basemap");
    expect(patch).not.toHaveProperty("selection");
    expect(patch).not.toHaveProperty("gibs");
    expect(Object.keys(patch.overlays!)).not.toContain("hack");
  });
  it("survives damaged storage", () => {
    expect(readPrefs("{broken")).toEqual(DEFAULT_PREFS);
    expect(readPrefs('{"favorites":[{"name":"x"},{"name":"ok","lat":1,"lon":2}],"favoriteFields":["nope","wind"]}')).toMatchObject({ favorites: [{ name: "ok" }], favoriteFields: ["wind"], units: DEFAULT_PREFS.units });
  });
  it("merging an account loses no saved place", () => {
    const a = { name: "A", lat: 1, lon: 1 }, b = { name: "B", lat: 2, lon: 2 };
    const m = mergePrefs({ ...DEFAULT_PREFS, favorites: [a, b], lang: "en" }, { ...DEFAULT_PREFS, favorites: [a], lang: "uz" });
    expect(m.favorites).toEqual([a, b]);
    expect(m.lang).toBe("uz");
  });
  it("every language has every label", () => {
    for (const d of Object.values(DICTIONARIES)) expect(Object.values(d).every((v) => v.trim())).toBe(true);
  });
});
