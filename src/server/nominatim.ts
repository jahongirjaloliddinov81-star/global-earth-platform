import "server-only";
import { kindWord, readKind, readNominatim, type SearchHit } from "@/lib/places";
import { HttpError } from "./http";
import { geocode } from "./point";
import { cached, getJson } from "./upstream";

// Rules: https://operations.osmfoundation.org/policies/nominatim/ One request a second for the whole site, only when a person
// asks, results cached, and it must be possible to stop without a new release (set NOMINATIM_OFF=1).
// shortcut: the queue is per server process; host Nominatim or buy a geocoder when searches pass a few thousand a day.
let last: Promise<unknown> = Promise.resolve();
let waiting = 0;
function queue<T>(run: () => Promise<T>): Promise<T> {
  if (waiting >= 6) throw new HttpError(503, "Many people are searching right now. Try again in a few seconds.");
  waiting++;
  const mine = last.then(run);
  last = mine.catch(() => {}).then(() => new Promise((r) => setTimeout(r, 1100)));
  return mine.finally(() => { waiting--; });
}

export async function nominatim(raw: string, lang: string, box: string | null): Promise<SearchHit[]> {
  const query = raw.trim().slice(0, 80);
  if (query.length < 2) return [];
  if (process.env.NOMINATIM_OFF) throw new HttpError(503, "The wider search is switched off.");
  const view = box && /^-?\d+(\.\d)?(,-?\d+(\.\d)?){3}$/.test(box) ? box : null;
  const ask = async (p: Record<string, string>) => {
    const q = new URLSearchParams({ ...p, format: "jsonv2", limit: "10", "accept-language": lang });
    return (await cached("osmsearch", q.toString().toLowerCase(), () => queue(() => getJson<unknown>("osmsearch", `https://nominatim.openstreetmap.org/search?${q}`, { timeoutMs: 8000, retries: 0 })))).value;
  };
  // "pharmacy in Tashkent": find the biggest Tashkent first, then look only there. Otherwise a village of that name can win.
  const kind = readKind(query);
  // Asked with the visible area, Nominatim hides a famous city behind villages nearby. So ask without it, and only when
  // nothing well known has that name, as with a chain of shops, ask again for those near the view.
  const plain = async () => {
    const all = await ask({ q: query });
    const known = Array.isArray(all) && all.some((r: { importance?: number }) => (r.importance ?? 0) > 0.2);
    const near = view && !known ? await ask({ q: query, viewbox: view }) : [];
    return [...readNominatim(near, query).map((h) => ({ ...h, s: h.s - 0.3 })), ...readNominatim(all, query)];
  };
  if (kind && !kind.sure) {
    const hits = await plain(); // "Heathrow airport" is a name; only if nothing has it, read it as "airports in Heathrow"
    if (hits.length) return hits;
  }
  if (kind) {
    const town = kind.where ? (await geocode(kind.where, lang).catch(() => [])).sort((a, b) => (b.population ?? 0) - (a.population ?? 0))[0] : undefined;
    const d = 0.12;
    const inside = town ? [town.longitude - d, town.latitude - d, town.longitude + d, town.latitude + d].map((x) => x.toFixed(2)).join(",") : kind.where ? null : view;
    if (inside) {
      const hits = readNominatim(await ask({ q: kindWord(kind.tag), viewbox: inside, bounded: "1" }), query, true);
      if (hits.length) return hits;
    }
  }
  return plain();
}
