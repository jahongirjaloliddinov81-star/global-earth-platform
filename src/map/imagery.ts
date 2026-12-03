// Esri World Imagery: the close-up photographs. The key is a browser key by design (limited to our sites and to basemap tiles).
const KEY = process.env.NEXT_PUBLIC_ARCGIS_API_KEY?.trim();
const ROOT = "https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer";

/** The keyed host has no lookup service. Esri's public copy describes the same photographs. */
const ABOUT = "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/identify";

/** blankTile=false makes Esri answer 404 where it has no photograph, so the sharpest real one stays on screen. */
export const PHOTO_TILES = KEY ? `${ROOT}/tile/{z}/{y}/{x}?blankTile=false&token=${KEY}` : null;
export const PHOTO_CREDIT = "Esri, Vantor, Earthstar Geographics, and the GIS User Community";
/** Map zoom where photographs start to fade in over Sentinel-2. Below it, 10 m Sentinel-2 has all the detail the screen can show. */
export const PHOTO_ZOOM = 11;
/** The Sentinel-2 mosaic has only a white cut-out of Antarctica, so it ends here and photographs start earlier. */
export const ANTARCTIC = -60, ANTARCTIC_ZOOM = 6;
export const photosFrom = (lat: number) => (lat < ANTARCTIC ? ANTARCTIC_ZOOM : PHOTO_ZOOM);

export interface Photo { metres: number; date: string | null; source: string | null }

/** Why the tile service refuses us, or null if it works. Esri reports a bad key or a used-up quota as JSON, even with status 200. */
export async function photoTrouble(): Promise<string | null> {
  if (!PHOTO_TILES) return "no key is set";
  const r = await fetch(PHOTO_TILES.replace("{z}/{y}/{x}", "1/0/0"), { cache: "no-store" });
  if (r.ok && r.headers.get("content-type")?.startsWith("image/")) return null;
  const code = (await r.json().catch(() => null))?.error?.code ?? r.status;
  return code === 498 || code === 499 ? "the key was not accepted" : `the service answered ${code}`;
}

type Attributes = Record<string, string | undefined>;

/** Picks the photograph drawn at this tile level from Esri's identify answer. */
export function readPhoto(json: unknown, level: number): Photo | null {
  const num = (v: string | undefined) => (v && Number.isFinite(Number(v)) ? Number(v) : NaN);
  const rows = ((json as { results?: { attributes?: Attributes }[] } | null)?.results ?? []).flatMap(({ attributes: a }) => {
    const metres = num(a?.["RESOLUTION (M)"]);
    return a && metres > 0 ? [{ a, metres, min: num(a.MinMapLevel) || 0, max: num(a.MaxMapLevel) || 23 }] : [];
  });
  // Past the last level the map keeps showing the deepest photograph it has.
  const deepest = Math.max(...rows.map((r) => r.max));
  const at = Math.min(level, deepest);
  const row = rows.filter((r) => r.min <= at && at <= r.max).sort((x, y) => (num(y.a.DrawOrder) || 0) - (num(x.a.DrawOrder) || 0) || x.metres - y.metres)[0]; // the top one is what people see
  if (!row) return null;
  const d = row.a["DATE (YYYYMMDD)"];
  const source = row.a.SOURCE ?? row.a.SOURCE_INFO;
  return {
    metres: row.metres,
    date: d && /^(19|20)\d{6}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : null,
    source: source && source !== "Null" ? source : null,
  };
}

export async function photoAt(lat: number, lon: number, zoom: number, signal: AbortSignal): Promise<Photo | null> {
  if (!KEY) return null;
  const q = new URLSearchParams({
    geometry: `${lon.toFixed(5)},${lat.toFixed(5)}`, geometryType: "esriGeometryPoint", sr: "4326", layers: "all:0", tolerance: "1",
    mapExtent: [lon - 0.005, lat - 0.005, lon + 0.005, lat + 0.005].map((v) => v.toFixed(5)).join(","), imageDisplay: "800,600,96", returnGeometry: "false", f: "json",
  });
  const r = await fetch(`${ABOUT}?${q}`, { signal });
  // Tiles are 256 px, so the level is one above MapLibre's zoom.
  return r.ok ? readPhoto(await r.json(), Math.round(zoom) + 1) : null;
}
