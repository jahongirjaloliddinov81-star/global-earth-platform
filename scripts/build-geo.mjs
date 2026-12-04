// Downloads Natural Earth and PB2002, trims them to what the app uses, and writes:
//   public/geo/*.json  light map layers fetched by the browser
//   data/geo/*.json    full feature geometry and the search gazetteer, read only by the server
// Run with: npm run geo
import { simplifyPolygons } from "./simplify.mjs";
import fs from "node:fs/promises";

const NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/";
const PLATES = "https://raw.githubusercontent.com/fraxen/tectonicplates/master/GeoJSON/PB2002_steps.json";
const get = async (u) => {
  const r = await fetch(u);
  if (!r.ok) throw new Error(`${u}: ${r.status}`);
  return r.json();
};
const ne = (n) => get(`${NE}ne_${n}.geojson`);

/** Round coordinates and drop points that became duplicates; discard rings that collapsed. */
function round(geom, digits) {
  if (!geom) return null;
  const k = 10 ** digits;
  const line = (l, min) => {
    const out = [];
    for (const [x, y] of l) {
      const p = [Math.round(x * k) / k, Math.round(y * k) / k];
      const q = out.at(-1);
      if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push(p);
    }
    return out.length >= min ? out : null;
  };
  const walk = {
    Point: (c) => c.slice(0, 2).map((v) => Math.round(v * k) / k),
    LineString: (c) => line(c, 2),
    MultiLineString: (c) => c.map((l) => line(l, 2)).filter(Boolean),
    Polygon: (c) => c.map((l) => line(l, 4)).filter(Boolean),
    MultiPolygon: (c) => c.map((p) => p.map((l) => line(l, 4)).filter(Boolean)).filter((p) => p.length),
  };
  const coordinates = walk[geom.type](geom.coordinates);
  if (coordinates?.length) return { type: geom.type, coordinates };
  return digits < 4 ? round(geom, digits + 1) : null; // tiny features need more precision to survive
}
const fc = (features) => ({ type: "FeatureCollection", features: features.filter((f) => f.geometry) });
const feat = (geometry, properties) => ({ type: "Feature", properties, geometry });
const write = async (p, o) => {
  const s = JSON.stringify(o);
  await fs.writeFile(p, s);
  console.log(p.padEnd(34), `${(s.length / 1024).toFixed(0)} kB`, o.features?.length ?? o.length);
};

const points = (g) => g.coordinates.flat(g.type === "Point" ? 0 : { LineString: 0, MultiLineString: 1, Polygon: 1, MultiPolygon: 2 }[g.type]);
function bboxOf(g) {
  const ps = g.type === "Point" ? [g.coordinates] : points(g);
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of ps) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
  return [w, s, e, n].map((v) => Math.round(v * 100) / 100);
}
const ringArea = (r) => {
  const R = 6371.0088, rad = Math.PI / 180;
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += (r[i + 1][0] - r[i][0]) * rad * (2 + Math.sin(r[i][1] * rad) + Math.sin(r[i + 1][1] * rad));
  return Math.abs((a * R * R) / 2);
};
const polys = (g) => (g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : []);
const areaKm2 = (g) => polys(g).reduce((s, p) => s + ringArea(p[0]) - p.slice(1).reduce((h, r) => h + ringArea(r), 0), 0);

/** A point guaranteed to be on the feature: middle of the widest horizontal slice of the largest part, or the middle vertex of the longest line. */
function anchor(g) {
  if (g.type === "Point") return g.coordinates;
  if (g.type.endsWith("LineString")) {
    const l = (g.type === "LineString" ? [g.coordinates] : g.coordinates).reduce((a, b) => (b.length > a.length ? b : a));
    return l[l.length >> 1];
  }
  const p = polys(g).reduce((a, b) => (ringArea(b[0]) > ringArea(a[0]) ? b : a));
  const ys = p[0].map((c) => c[1]);
  const [lo, hi] = [Math.min(...ys), Math.max(...ys)];
  let best = [0, p[0][0]];
  for (const f of [0.5, 0.4, 0.6, 0.3, 0.7]) {
    const y = lo + (hi - lo) * f + 1e-6;
    const xs = [];
    for (const r of p) for (let i = 0; i < r.length - 1; i++) {
      const [a, b] = [r[i], r[i + 1]];
      if (a[1] > y !== b[1] > y) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > best[0]) best = [xs[i + 1] - xs[i], [(xs[i] + xs[i + 1]) / 2, y]];
  }
  return best[1].map((v) => Math.round(v * 1000) / 1000);
}
const title = (s) => (s && s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s\-'(])\p{L}/gu, (m) => m.toUpperCase()).replace(/\b(Of|The|And|De|Del|La)\b/g, (m) => m.toLowerCase()).replace(/^./, (m) => m.toUpperCase()) : s);

await fs.mkdir("public/geo", { recursive: true });
await fs.mkdir("data/geo", { recursive: true });

const [countries, places, adm1, rivers50, lakes50, glaciers, marine, regions, rivers10, lakes10, peaks, steps] = await Promise.all([
  ne("50m_admin_0_countries"), ne("50m_populated_places_simple"), ne("50m_admin_1_states_provinces_lines"),
  ne("50m_rivers_lake_centerlines"), ne("50m_lakes"), ne("50m_glaciated_areas"), ne("50m_geography_marine_polys"),
  ne("10m_geography_regions_polys"), ne("10m_rivers_lake_centerlines"), ne("10m_lakes"),
  ne("10m_geography_regions_elevation_points"), get(PLATES),
]);

const gazetteer = [];
const shapes = {};
let seq = 0;
/** type, name, Russian name, rank (0 is most prominent), geometry for highlighting */
function add(type, name, ru, rank, g, extra) {
  if (!name || !g) return;
  const id = `${type[0]}${(seq++).toString(36)}`;
  const [lon, lat] = anchor(g);
  gazetteer.push({ id, type, name, ru: ru && ru !== name ? ru : undefined, rank, lat, lon, bbox: g.type === "Point" ? undefined : bboxOf(g), ...extra });
  if (g.type !== "Point") shapes[id] = g;
}

// Countries. Natural Earth uses -99 where a territory has no ISO code.
const capital = new Map();
for (const { properties: p, geometry } of places.features) if (p.adm0cap === 1 && !capital.has(p.adm0_a3)) capital.set(p.adm0_a3, { name: p.name, lon: geometry.coordinates[0], lat: geometry.coordinates[1] });
const cFeatures = countries.features.map(({ properties: p, geometry }) => {
  const iso = [p.ISO_A2, p.ISO_A2_EH].find((c) => /^[A-Z]{2}$/.test(c)) ?? null;
  const g = round(geometry, 2);
  const cap = capital.get(p.ADM0_A3);
  add("country", p.NAME_LONG, p.NAME_RU, Math.max(0, p.LABELRANK - 2), g, {
    lat: p.LABEL_Y, lon: p.LABEL_X, iso, continent: p.CONTINENT, region: p.SUBREGION, formal: p.FORMAL_EN || p.NAME_LONG, status: p.TYPE,
    population: p.POP_EST > 0 ? p.POP_EST : null, populationYear: p.POP_YEAR > 0 ? p.POP_YEAR : null,
    areaKm2: Math.round(areaKm2(geometry)), capital: cap?.name ?? null,
  });
  return feat(g, { id: gazetteer.at(-1).id, name: p.NAME_LONG, color: p.MAPCOLOR7, x: p.LABEL_X, y: p.LABEL_Y, rank: p.LABELRANK });
});
await write("public/geo/countries.json", fc(simplifyPolygons(cFeatures, 0.03))); // drawn below zoom 5 only, where 0.03° is about a pixel
await write("public/geo/country-labels.json", fc(cFeatures.map((f) => feat({ type: "Point", coordinates: [f.properties.x, f.properties.y] }, { name: f.properties.name, rank: f.properties.rank }))));
await write("public/geo/admin1.json", fc(adm1.features.map((f) => feat(round(f.geometry, 2), {}))));
await write("public/geo/rivers.json", fc(rivers50.features.map((f) => feat(round(f.geometry, 2), { name: f.properties.name, rank: f.properties.scalerank }))));
await write("public/geo/lakes.json", fc(lakes50.features.map((f) => feat(round(f.geometry, 2), { name: f.properties.name }))));
await write("public/geo/glaciers.json", fc(glaciers.features.map((f) => feat(round(f.geometry, 2), { name: f.properties.name }))));

// Bird's step classes: OSR/CRB spreading, OTF/CTF transform, SUB subduction, OCB/CCB collision.
const PLATE = { OSR: "divergent", CRB: "divergent", OTF: "transform", CTF: "transform", SUB: "subduction", OCB: "convergent", CCB: "convergent" };
const byClass = {};
for (const { properties: p, geometry } of steps.features) {
  const kind = PLATE[p.STEPCLASS];
  if (!kind) throw new Error(`Unknown plate step class ${p.STEPCLASS}`);
  (byClass[`${kind}|${p.PLATEBOUND}`] ??= []).push(...(geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates));
}
/** Join end-to-end segments, then drop points closer than tol to the chord through their neighbours. */
function chain(lines, tol) {
  const out = [];
  for (const l of lines) {
    const last = out.at(-1);
    const e = last?.at(-1);
    if (e && Math.abs(e[0] - l[0][0]) < 0.02 && Math.abs(e[1] - l[0][1]) < 0.02) last.push(...l.slice(1));
    else out.push([...l]);
  }
  const simplify = (l) => {
    if (l.length < 3) return l;
    const [a, b] = [l[0], l.at(-1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    let far = [0, 0];
    for (let i = 1; i < l.length - 1; i++) {
      const d = Math.abs((b[0] - a[0]) * (a[1] - l[i][1]) - (a[0] - l[i][0]) * (b[1] - a[1])) / len;
      if (d > far[0]) far = [d, i];
    }
    return far[0] < tol ? [a, b] : [...simplify(l.slice(0, far[1] + 1)).slice(0, -1), ...simplify(l.slice(far[1]))];
  };
  return out.map(simplify);
}
await write("public/geo/plates.json", fc(Object.entries(byClass).map(([k, lines]) => feat(round({ type: "MultiLineString", coordinates: chain(lines, 0.02) }, 2), { kind: k.split("|")[0], plates: k.split("|")[1] }))));

// Named features
for (const { properties: p, geometry } of marine.features) add(/ocean/i.test(p.featurecla) ? "ocean" : "sea", title(p.name), p.name_ru, p.scalerank, round(geometry, 1));
const REGION = { Continent: "continent", "Range/mtn": "mountains", Desert: "desert", Island: "island", "Island group": "archipelago", Plateau: "plateau", Basin: "basin", Valley: "valley", Delta: "delta", Peninsula: "peninsula", Coast: "coast", Plain: "plain", Lowland: "lowland", Tundra: "tundra", Wetlands: "wetland", Geoarea: "region", "Pen/cape": "cape", Isthmus: "isthmus", Gorge: "gorge", Foothills: "foothills", Depression: "depression" };
for (const { properties: p, geometry } of regions.features) {
  const type = REGION[p.FEATURECLA];
  if (type) add(type, title(p.NAME), p.NAME_RU, p.SCALERANK, round(geometry, 2));
}
// One river is many segments in the source; join them by name and number.
const rivers = new Map();
for (const { properties: p, geometry } of rivers10.features) {
  if (!p.name || !geometry || !/^River/.test(p.featurecla)) continue;
  const key = `${p.name}|${p.rivernum}`;
  const r = rivers.get(key) ?? { p, lines: [], rank: 99 };
  r.lines.push(...(geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates));
  r.rank = Math.min(r.rank, p.scalerank);
  rivers.set(key, r);
}
for (const { p, lines, rank } of rivers.values()) {
  const g = round({ type: "MultiLineString", coordinates: lines }, 2);
  if (g) add("river", title(p.name), p.name_ru, rank, g);
}
for (const { properties: p, geometry } of lakes10.features) if (p.name) {
  const g = round(geometry, 2);
  add(/reservoir/i.test(p.featurecla) ? "reservoir" : "lake", title(p.name), p.name_ru, p.scalerank, g, { areaKm2: Math.round(areaKm2(geometry)) });
}
for (const { properties: p, geometry } of glaciers.features) if (p.name) add("glacier", title(p.name), null, 4, round(geometry, 2));
for (const { properties: p, geometry } of peaks.features) if (p.name && /mountain|spot|pole|pass/i.test(p.featurecla)) add(p.featurecla === "mountain" ? "mountain" : "point", p.name, p.name_ru, p.scalerank, round(geometry, 3), { elevation: p.elevation });

const LABELLED = new Set(["ocean", "sea", "mountains", "desert", "island", "archipelago", "plateau", "basin", "valley", "peninsula", "plain", "tundra"]);
await write("public/geo/feature-labels.json", fc(gazetteer.filter((g) => LABELLED.has(g.type)).map((g) => feat({ type: "Point", coordinates: [g.lon, g.lat] }, { name: g.name, type: g.type, water: g.type === "ocean" || g.type === "sea", rank: g.rank }))));
await write("data/geo/gazetteer.json", gazetteer);
// Names for the Russian version of the site. Country names come from the browser.
const russian = {};
for (const g of gazetteer) if (g.ru && g.type !== "country" && !(g.name in russian)) russian[g.name] = g.ru;
await write("src/i18n/ru-places.json", russian);
await write("data/geo/shapes.json", shapes);
const count = {};
for (const g of gazetteer) count[g.type] = (count[g.type] ?? 0) + 1;
console.log(count);
