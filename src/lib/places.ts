// Finds anything on OpenStreetMap: schools, shops, streets, districts. Two free services do it, neither of them promised:
// - While typing, the browser asks Photon (komoot) directly, because its fair-use limit is per address.
// - On Enter, if Photon is down or found nothing, our server asks Nominatim, whose rules forbid search-as-you-type and allow
//   one request a second for the whole site (src/server/nominatim.ts).
import type { View } from "./store";

export interface SearchHit {
  key: string; name: string; type: string; detail: string; lat: number; lon: number;
  /** Lower comes first. */
  s: number;
  zoom?: number;
  bbox?: [w: number, s: number, e: number, n: number]; featureId?: string; eventId?: string;
}

export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[ʻʼ‘’'`]/g, "").trim();

/** Lower is better; null means no match. */
export function score(name: string, q: string): number | null {
  const n = fold(name);
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  const words = n.split(/[\s\-(,]+/);
  if (q.includes(" ") && q.split(/\s+/).every((p) => words.some((w) => w.startsWith(p)))) return 1.5;
  if (words.some((w) => w.startsWith(q))) return 2;
  return q.length > 3 && n.includes(q) ? 3 : null;
}

/** Words for kinds of places in English, Uzbek and Russian, as `fold` writes them. */
const KINDS: [tag: string, words: string][] = [
  ["amenity:school", "school,schools,maktab,maktablar,maktabi,школа,школы"],
  ["amenity:kindergarten", "kindergarten,kindergartens,nursery,bogcha,bogchalar,детскии сад,детскии сады,садик"],
  ["amenity:university", "university,universities,universitet,universitetlar,университет,университеты"],
  ["amenity:college", "college,colleges,kollej,kollejlar,колледж,колледжи"],
  ["amenity:hospital", "hospital,hospitals,shifoxona,shifoxonalar,kasalxona,больница,больницы"],
  ["amenity:clinic", "clinic,clinics,klinika,klinikalar,poliklinika,клиника,клиники,поликлиника"],
  ["amenity:pharmacy", "pharmacy,pharmacies,drugstore,dorixona,dorixonalar,аптека,аптеки"],
  ["shop:supermarket", "supermarket,supermarkets,supermarketlar,супермаркет,супермаркеты"],
  ["shop:mall", "mall,malls,shopping mall,shopping center,shopping centre,savdo markazi,торговыи центр"],
  ["amenity:marketplace", "market,markets,bazaar,bozor,bozorlar,bozori,рынок,рынки,базар"],
  ["shop", "shop,shops,store,stores,dokon,dokonlar,magazin,магазин,магазины"],
  ["amenity:restaurant", "restaurant,restaurants,restoran,restoranlar,ресторан,рестораны"],
  ["amenity:cafe", "cafe,cafes,coffee,kafe,kafelar,кафе"],
  ["tourism:hotel", "hotel,hotels,mehmonxona,mehmonxonalar,гостиница,гостиницы,отель,отели"],
  ["amenity:bank", "bank,banks,banklar,банк,банки"],
  ["amenity:atm", "atm,atms,bankomat,bankomatlar,банкомат,банкоматы"],
  ["amenity:fuel", "gas station,gas stations,petrol station,fuel,zapravka,benzin,заправка,азс"],
  ["amenity:place_of_worship", "mosque,mosques,church,churches,temple,masjid,masjidlar,мечеть,мечети,церковь"],
  ["leisure:park", "park,parks,bog,boglar,istirohat bogi,парк,парки"],
  ["leisure:stadium", "stadium,stadiums,stadion,stadionlar,стадион,стадионы"],
  ["tourism:museum", "museum,museums,muzey,muzeylar,музеи"],
  ["amenity:library", "library,libraries,kutubxona,kutubxonalar,библиотека,библиотеки"],
  ["amenity:cinema", "cinema,cinemas,kinoteatr,kinoteatrlar,кинотеатр,кинотеатры"],
  ["amenity:police", "police,police station,politsiya,militsiya,полиция"],
  ["amenity:post_office", "post office,post offices,pochta,почта"],
  ["amenity:parking", "parking,car park,avtoturargoh,парковка,стоянка"],
  ["railway:station", "train station,railway station,metro,metro station,vokzal,temir yol vokzali,вокзал,метро"],
  ["amenity:bus_station", "bus station,avtovokzal,avtostansiya,автовокзал"],
  ["aeroway:aerodrome", "airport,airports,aeroport,aeroportlar,аэропорт,аэропорты"],
];
const WORDS = KINDS.flatMap(([tag, words]) => words.split(",").map((w) => ({ tag, w }))).sort((a, b) => b.w.length - a.w.length);
const FILLER = /^(in|near|nearby|me|at|around|yaqin|yaqinida|yaqinidagi|в|во|рядом|возле|около|поблизости)$/;

/**
 * "schools in Namangan" → a kind of place and where. Null for plain names, including numbered ones like "12-maktab".
 * "sure" is false for "Heathrow airport" or "аптека Ташкент": it may as well be one place's name.
 */
export function readKind(query: string): { tag: string; where: string; sure: boolean } | null {
  if (/\d/.test(query)) return null;
  const all = fold(query).split(/[\s,]+/).filter(Boolean), words = all.filter((w) => !FILLER.test(w));
  const text = words.join(" ").replace(/lari(?= |$)/g, "lar");
  for (const { tag, w } of WORDS) {
    const rest = text === w ? "" : text.startsWith(w + " ") ? text.slice(w.length + 1) : text.endsWith(" " + w) ? text.slice(0, -w.length - 1) : null;
    if (rest === null || /^(of|de|la|le) /.test(rest)) continue;
    const where = rest.replace(/(\p{L}{4,})dagi$/u, "$1");
    return { tag, where, sure: !where || where !== rest || words.length < all.length || /(s|lar|ы|и)$/.test(w) };
  }
  return null;
}

export function photonUrls(query: string, lang: string, v: View | null): string[] {
  const base = "https://photon.komoot.io/";
  const near = v && v.zoom >= 4 ? { lat: v.lat.toFixed(3), lon: v.lon.toFixed(3) } : null;
  const common = { limit: "10", ...(lang === "en" ? { lang } : {}) }; // without a language, names come as people there write them
  const bias = near ? { ...near, zoom: String(Math.min(16, Math.round(v!.zoom))), location_bias_scale: "0.3" } : {};
  const url = (path: string, p: Record<string, string>) => `${base}${path}?${new URLSearchParams(p)}`;
  const out = [url("api/", { q: query, ...common, ...bias })];
  const kind = readKind(query);
  if (kind?.where) out.unshift(url("api/", { q: kind.where, osm_tag: kind.tag, ...common, ...bias }));
  else if (kind && near) out.unshift(url("reverse", { ...near, osm_tag: kind.tag, radius: "30", ...common }));
  return out;
}

interface Photon { features?: { geometry?: { coordinates?: number[] }; properties?: Record<string, unknown> }[] }
/** How close to look at each kind of result, when it has no outline. */
const ZOOM: Record<string, number> = { house: 17, street: 16, locality: 15, other: 15.5, district: 13.5, city: 11.5, county: 9.5, state: 7.5, country: 5 };
const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot(a.lat - b.lat, (a.lon - b.lon) * Math.cos((a.lat * Math.PI) / 180)) * 111;

/** Above this a hit is only the nearest thing found, such as another school's number: list it, but do not fly there unasked. */
export const DOUBTFUL = 2.9;
/** A search by kind comes first when that was clearly meant, and after good name matches when it was not. */
const rankKind = (sure: boolean, i: number) => (sure ? -1 : 1.15) + i * 0.05;
/** These services already sort by importance, so their order counts as much as the name. */
const rankOf = (name: string, q: string, settled: boolean, i: number) =>
  (score(name, q) ?? 1.2) * 0.5 + (settled ? 0.5 : 0.7) + i * 0.08
  // School 46 is not an answer to school 12.
  + ((q.match(/\d+/g) ?? []).every((d) => name.split(/\D+/).includes(d)) ? 0 : 1.8);

/** Nominatim's own English word for a kind of place. */
export const kindWord = (tag: string) => KINDS.find(([t]) => t === tag)![1].split(",")[0];

export function readNominatim(json: unknown, query: string, asked = false): SearchHit[] {
  type Row = { place_id?: number; name?: string; display_name?: string; category?: string; type?: string; addresstype?: string; lat?: string; lon?: string; boundingbox?: string[]; importance?: number };
  const q = fold(query);
  return (Array.isArray(json) ? (json as Row[]) : []).flatMap((r, i) => {
    const lat = Number(r.lat), lon = Number(r.lon), parts = (r.display_name ?? "").split(", ");
    const name = r.name || parts[0];
    if (!name || !r.lat || !r.lon || !Number.isFinite(lat) || !Number.isFinite(lon) || r.addresstype === "country") return [];
    const [s, n, w, e] = (r.boundingbox ?? []).map(Number);
    const area = r.category === "place" || r.category === "boundary";
    const type = r.type === "administrative" || r.type === "yes" ? r.addresstype ?? r.category ?? "place" : r.type ?? "place";
    return [{
      key: `n${r.place_id ?? i}`, name, type: type.replaceAll("_", " "), detail: parts.filter((x) => x !== name && !/^[\d\s-]+$/.test(x)).slice(-4).join(", "),
      lat, lon, zoom: area ? 13 : 17, bbox: s < n && w < e ? [w, s, e, n] as SearchHit["bbox"] : undefined, s: asked ? rankKind(true, i)
        // The order leans towards the view, so a village next door would beat a famous city without this.
        : rankOf(name, q, area, i / 4) + (0.6 - Math.min(0.6, r.importance ?? 0)) * 2,
    }];
  });
}

export function readPhoton(json: unknown, query: string, asked: boolean): SearchHit[] {
  const q = fold(query), out: SearchHit[] = [];
  ((json as Photon | null)?.features ?? []).forEach((f, i) => {
    const p = f.properties ?? {}, [lon, lat] = f.geometry?.coordinates ?? [];
    const str = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
    const address = [str("street"), str("housenumber")].filter(Boolean).join(" ");
    const name = str("name") || address;
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || str("osm_value") === "country") return;
    const e = p.extent as number[] | undefined;
    const bbox: SearchHit["bbox"] = Array.isArray(e) && e.length === 4 && e.every(Number.isFinite) && e[0] < e[2] && e[3] < e[1] ? [e[0], e[3], e[2], e[1]] : undefined;
    const kind = str("osm_value") === "yes" || ["administrative", "unclassified", "residential"].includes(str("osm_value")) ? str("type") || str("osm_key") : str("osm_value");
    const settled = str("osm_key") === "place" || str("osm_key") === "boundary";
    out.push({
      key: `p${str("osm_type")}${String(p.osm_id ?? i)}`, name, type: kind.replaceAll("_", " "),
      detail: [...new Set([str("name") ? address : "", str("district") || str("locality"), str("city") || str("county"), str("state"), str("country")])].filter((x) => x && x !== name).join(", "),
      lat, lon, bbox, zoom: ZOOM[str("type")] ?? 16,
      s: asked ? rankKind(readKind(query)?.sure ?? true, i) : rankOf(name, q, settled, i),
    });
  });
  return out;
}

/** One list from several sources: best first, without the same place twice. */
export function mergeHits(...lists: SearchHit[][]): SearchHit[] {
  const out: SearchHit[] = [];
  for (const h of lists.flat().sort((a, b) => a.s - b.s)) {
    const size = h.eventId ? 0 : h.featureId || (h.zoom ?? 9) < 13 ? 25 : 0.3;
    if (!out.some((o) => o.key === h.key || (!o.eventId && fold(o.name) === fold(h.name) && km(o, h) < size))) out.push(h);
  }
  return out.slice(0, 14);
}

let restUntil = 0;
export async function findPlaces(query: string, lang: string, v: View | null, signal: AbortSignal): Promise<SearchHit[]> {
  if (Date.now() < restUntil) throw new Error("The place search is not answering."); // do not make people wait for it on every letter
  const urls = photonUrls(query, lang, v);
  const one = async (url: string) => {
    for (let i = 0; ; i++) {
      const r = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]) });
      if (r.ok) return readPhoton(await r.json(), query, urls.length > 1 && url === urls[0]);
      if (i === 1) throw new Error("The place search is busy.");
      await new Promise((f) => setTimeout(f, 900)); // 503 means "slower, please"
    }
  };
  const got = await Promise.allSettled(urls.map(one));
  const good = got.flatMap((g) => (g.status === "fulfilled" ? [g.value] : []));
  if (!good.length) { if (!signal.aborted) restUntil = Date.now() + 60_000; throw (got[0] as PromiseRejectedResult).reason; }
  return mergeHits(...good);
}
