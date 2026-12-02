// Builds the compact geography files in src/data and public/geo.
// Run by hand when the source version changes: node scripts/build-geo.mjs
// Sources: Natural Earth v5.1.2 (public domain);
// PB2002 plate boundaries, Bird 2003, via fraxen/tectonicplates (ODC-By 1.0).
import { mkdirSync, writeFileSync } from "node:fs";

const NE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/";
const load = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return (await res.json()).features;
};
const ne = (name) => load(`${NE}${name}.geojson`);
const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

const polygonsOf = (g) =>
  !g ? [] : g.type === "Polygon" ? [g.coordinates] : g.type === "MultiPolygon" ? g.coordinates : [];

const compactRing = (ring) => {
  const out = [];
  for (const [x, y] of ring) {
    const p = [round(x), round(y)];
    const q = out.at(-1);
    if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push(p);
  }
  return out;
};
const compact = (g) =>
  polygonsOf(g)
    .map((poly) => poly.map(compactRing).filter((r) => r.length > 3))
    .filter((poly) => poly.length);

const boundsOf = (polys) => {
  const b = [180, 90, -180, -90];
  for (const poly of polys) {
    for (const [x, y] of poly[0]) {
      b[0] = Math.min(b[0], x);
      b[1] = Math.min(b[1], y);
      b[2] = Math.max(b[2], x);
      b[3] = Math.max(b[3], y);
    }
  }
  return b;
};

const ringArea = (r) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]);
  return Math.abs(a / 2);
};

// A point inside the largest polygon: the middle of its widest horizontal chord.
const innerPoint = (polys) => {
  const ring = polys.map((p) => p[0]).sort((a, b) => ringArea(b) - ringArea(a))[0];
  const ys = ring.map((p) => p[1]);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  let best = { width: -1, at: ring[0] };
  for (const t of [0.5, 0.4, 0.6, 0.3, 0.7]) {
    const y = lo + (hi - lo) * t;
    const xs = [];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const width = xs[i + 1] - xs[i];
      if (width > best.width) best = { width, at: [(xs[i] + xs[i + 1]) / 2, y] };
    }
  }
  return best.at;
};

const title = (s) =>
  s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s(-])\p{L}/gu, (m) => m.toUpperCase()) : s;

const search = [];
const add = (name, type, at, extra = {}) =>
  search.push({ n: title(name), t: type, lat: round(at[1]), lon: round(at[0]), ...extra });

const capitals = new Map();
for (const { properties: p } of await ne("ne_10m_populated_places_simple")) {
  if (p.featurecla === "Admin-0 capital") capitals.set(p.adm0_a3, p.name);
}

const countries = (await ne("ne_50m_admin_0_countries")).map(({ properties: p, geometry }) => {
  const g = compact(geometry);
  const iso = p.ISO_A2_EH === "-99" ? null : p.ISO_A2_EH;
  add(p.NAME_LONG, p.TYPE === "Dependency" ? "Territory" : "Country", [p.LABEL_X, p.LABEL_Y], { z: 4 });
  return {
    n: p.NAME_LONG,
    t: "Country",
    iso,
    continent: p.CONTINENT,
    region: p.SUBREGION,
    capital: capitals.get(p.ADM0_A3) ?? null,
    pop: p.POP_EST > 0 ? p.POP_EST : null,
    popYear: p.POP_YEAR > 0 ? p.POP_YEAR : null,
    b: boundsOf(g),
    g,
  };
});

const marine = [];
for (const { properties: p, geometry } of await ne("ne_50m_geography_marine_polys")) {
  if (!p.name || !compact(geometry).length) continue;
  const g = compact(geometry);
  const type = p.featurecla[0].toUpperCase() + p.featurecla.slice(1);
  add(p.name, type, innerPoint(g), { z: type === "Ocean" ? 2 : 4 });
  marine.push({ n: title(p.name), t: type, b: boundsOf(g), g });
}

const REGION_TYPES = {
  Island: "Island",
  "Island group": "Archipelago",
  "Range/mtn": "Mountain range",
  Desert: "Desert",
  Plateau: "Plateau",
  Plain: "Plain",
  Basin: "Basin",
  Peninsula: "Peninsula",
  Valley: "Valley",
  Tundra: "Tundra",
  Wetlands: "Wetland",
  Delta: "Delta",
  Lowland: "Lowland",
  Foothills: "Foothills",
  Gorge: "Gorge",
  Isthmus: "Isthmus",
  Coast: "Coast",
  "Pen/cape": "Cape",
  Geoarea: "Region",
};
const regions = [];
for (const { properties: p, geometry } of await ne("ne_10m_geography_regions_polys")) {
  const type = REGION_TYPES[p.FEATURECLA];
  const name = p.NAME_EN || p.NAME;
  const g = compact(geometry);
  if (!type || !name || !g.length) continue;
  add(name, type, innerPoint(g), { z: 5 });
  regions.push({ n: title(name), t: type, b: boundsOf(g), g });
}

for (const { properties: p, geometry } of await ne("ne_10m_geography_regions_elevation_points")) {
  const name = p.name_en || p.name;
  if (!name) continue;
  const type = p.featurecla === "mountain" ? "Mountain" : p.featurecla[0].toUpperCase() + p.featurecla.slice(1);
  add(name, type, geometry.coordinates, { z: 8, elev: p.elevation ?? undefined });
}

const lakes = [];
for (const { properties: p, geometry } of await ne("ne_10m_lakes")) {
  const name = p.name_en || p.name;
  const g = compact(geometry);
  if (!name || !g.length) continue;
  const type = p.featurecla === "Reservoir" ? "Reservoir" : "Lake";
  add(name, type, innerPoint(g), { z: 7 });
  lakes.push({ n: title(name), t: type, b: boundsOf(g), g });
}

const longest = new Map();
for (const { properties: p, geometry } of await ne("ne_10m_rivers_lake_centerlines")) {
  const name = p.name_en || p.name;
  if (!name || !geometry) continue;
  const key = `${name}|${p.rivernum}`;
  for (const line of geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates) {
    if (line.length > (longest.get(key)?.line.length ?? 0)) longest.set(key, { name, line });
  }
}
for (const { name, line } of longest.values()) add(name, "River", line[line.length >> 1], { z: 7 });

const plates = (
  await load("https://raw.githubusercontent.com/fraxen/tectonicplates/master/GeoJSON/PB2002_boundaries.json")
).map(({ properties: p, geometry }) => ({
  type: "Feature",
  properties: { name: p.Name, kind: p.Type || null },
  geometry: { type: "LineString", coordinates: geometry.coordinates.map(([x, y]) => [round(x), round(y)]) },
}));

const seen = new Set();
const unique = search.filter((s) => {
  const key = `${s.n}|${s.t}|${Math.round(s.lat)}|${Math.round(s.lon)}`;
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});

const save = (path, data) => {
  const text = JSON.stringify(data);
  writeFileSync(path, text);
  console.log(path, `${(text.length / 1e6).toFixed(2)} MB`);
};
mkdirSync("src/data", { recursive: true });
mkdirSync("public/geo", { recursive: true });
save("src/data/areas.json", { countries, marine, regions, lakes });
save("src/data/search.json", unique);
save("public/geo/plates.geojson", { type: "FeatureCollection", features: plates });

const tally = {};
for (const s of unique) tally[s.t] = (tally[s.t] ?? 0) + 1;
console.log(countries.length, "countries,", unique.length, "search entries", tally);
