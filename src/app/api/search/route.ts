import { cacheFor, respond, upstreamJson } from "@/lib/http";
import { fold, parseCoordinates, searchFeatures, type SearchResult } from "@/lib/places";

interface GeoName {
  name: string;
  latitude: number;
  longitude: number;
  feature_code: string;
  country?: string;
  admin1?: string;
  population?: number;
}

const TOWN = /^(PPL|STLMT)/;

async function searchTowns(q: string): Promise<SearchResult[]> {
  const url = `https://geocoding-api.open-meteo.com/v1/search?count=8&language=en&name=${encodeURIComponent(q)}`;
  const { results = [] } = await upstreamJson<{ results?: GeoName[] }>(url, 5000);
  return results
    .filter((r) => TOWN.test(r.feature_code))
    .map((r) => ({
      name: r.name,
      type: r.feature_code === "PPLC" ? "Capital city" : (r.population ?? 0) > 100_000 ? "City" : "Town",
      detail: [r.admin1, r.country].filter(Boolean).join(", "),
      lat: r.latitude,
      lon: r.longitude,
      zoom: 9,
    }));
}

export async function GET(request: Request) {
  return respond(async () => {
    const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 80);
    if (q.length < 2) return Response.json({ results: [], partial: false }, { headers: cacheFor(86_400) });
    const point = parseCoordinates(q);
    if (point) {
      const hit: SearchResult = { name: `${point.lat}, ${point.lon}`, type: "Coordinates", detail: "", ...point, zoom: 6 };
      return Response.json({ results: [hit], partial: false }, { headers: cacheFor(86_400) });
    }
    let partial = false;
    const towns = await searchTowns(q).catch(() => {
      partial = true;
      return [] as SearchResult[];
    });
    // An exact feature, then an exact large city, then partly matching features ("Mount Everest"), then small towns.
    const same = (r: SearchResult) => fold(r.name) === fold(q);
    const rank = (r: SearchResult) => (r.type === "Town" ? (same(r) ? 3 : 4) : same(r) ? 0 : r.type.includes("ity") ? 3 : 2);
    const results = [...searchFeatures(q, 8), ...towns].sort((a, b) => rank(a) - rank(b)).slice(0, 12);
    return Response.json(
      { results, partial },
      { headers: partial ? { "Cache-Control": "no-store" } : cacheFor(86_400) },
    );
  });
}
