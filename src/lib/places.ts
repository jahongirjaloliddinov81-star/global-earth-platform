import areas from "../data/areas.json" with { type: "json" };
import features from "../data/search.json" with { type: "json" };

type Polygon = number[][][];
interface Area {
  n: string;
  t: string;
  b: number[];
  g: Polygon[];
}
interface CountryArea extends Area {
  iso: string | null;
  continent: string;
  region: string;
  capital: string | null;
  pop: number | null;
  popYear: number | null;
}

const { countries, marine, regions, lakes } = areas as unknown as {
  countries: CountryArea[];
  marine: Area[];
  regions: Area[];
  lakes: Area[];
};

function inRing(lon: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const contains = (area: Area, lon: number, lat: number) =>
  lon >= area.b[0] &&
  lat >= area.b[1] &&
  lon <= area.b[2] &&
  lat <= area.b[3] &&
  area.g.some(([outer, ...holes]) => inRing(lon, lat, outer) && !holes.some((hole) => inRing(lon, lat, hole)));

const size = ({ b }: Area) => (b[2] - b[0]) * (b[3] - b[1]);
const smallest = (list: Area[], lon: number, lat: number) =>
  list.filter((a) => contains(a, lon, lat)).sort((a, b) => size(a) - size(b));

export interface Place {
  surface: "land" | "water" | "unknown";
  country: Omit<CountryArea, "b" | "g" | "t"> | null;
  water: { name: string; type: string } | null;
  features: { name: string; type: string }[];
}

/** Which country, sea, lake and physical regions contain a point. Natural Earth outlines, good to a few km. */
export function locate(lat: number, lon: number): Place {
  const lake = smallest(lakes, lon, lat)[0];
  const country = countries.find((c) => contains(c, lon, lat));
  const sea = country ? undefined : smallest(marine, lon, lat)[0];
  const water = lake ?? sea;
  return {
    surface: water ? "water" : country ? "land" : "unknown",
    country: country
      ? {
          n: country.n,
          iso: country.iso,
          continent: country.continent,
          region: country.region,
          capital: country.capital,
          pop: country.pop,
          popYear: country.popYear,
        }
      : null,
    water: water ? { name: water.n, type: water.t } : null,
    features: smallest(regions, lon, lat).map((r) => ({ name: r.n, type: r.t })),
  };
}

export interface SearchResult {
  name: string;
  type: string;
  detail: string;
  lat: number;
  lon: number;
  zoom: number;
}

export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[‘’ʻ`']/g, "")
    .trim();

const index = (features as { n: string; t: string; lat: number; lon: number; z: number; elev?: number }[]).map((f) => ({
  f,
  key: fold(f.n),
}));

/** Accepts "41.3, 69.2", "41.3 69.2" and "41.3N 69.2E". */
export function parseCoordinates(text: string): { lat: number; lon: number } | null {
  const m = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([NS])?\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?\s*$/i.exec(text);
  if (!m) return null;
  const lat = Number(m[1]) * (m[2]?.toUpperCase() === "S" ? -1 : 1);
  const lon = Number(m[3]) * (m[4]?.toUpperCase() === "W" ? -1 : 1);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

export function searchFeatures(text: string, limit: number): SearchResult[] {
  const query = fold(text);
  if (query.length < 2) return [];
  const joined = query.replaceAll(" ", ""); // "Amu Darya" also finds "Amudarya".
  const score = (key: string) =>
    key === query ? 0 : key.startsWith(query) ? 1 : key.includes(` ${query}`) ? 2 : key.replaceAll(" ", "").startsWith(joined) ? 3 : 9;
  return index
    .map(({ f, key }) => ({ f, s: score(key) }))
    .filter(({ s }) => s < 9)
    .sort((a, b) => a.s - b.s || a.f.z - b.f.z || a.f.n.length - b.f.n.length)
    .slice(0, limit)
    .map(({ f }) => ({
      name: f.n,
      type: f.t,
      detail: f.elev ? `${f.elev} m` : "",
      lat: f.lat,
      lon: f.lon,
      zoom: f.z,
    }));
}
