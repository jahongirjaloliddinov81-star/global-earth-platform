// TEMPORARY: verifies the Esri key on the preview. Returns statuses only, never the key. Removed before the upgrade.
const KEY = process.env.NEXT_PUBLIC_ARCGIS_API_KEY ?? "";
const tile = (lat: number, lon: number, z: number) => {
  const x = Math.floor(((lon + 180) / 360) * 2 ** z);
  const y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z);
  return `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
};
const hide = (s: string) => (KEY ? s.replaceAll(KEY, "[key]").replaceAll(encodeURIComponent(KEY), "[key]") : s);

async function probe(url: string, referer: string | null) {
  try {
    const r = await fetch(`${url}?token=${encodeURIComponent(KEY)}`, { headers: referer ? { referer } : {}, cache: "no-store", signal: AbortSignal.timeout(20000) });
    const type = r.headers.get("content-type") ?? "", body = Buffer.from(await r.arrayBuffer());
    const image = type.startsWith("image/");
    return { status: r.status, type, bytes: body.length, image, message: image ? undefined : hide(body.toString("utf8").slice(0, 200)) };
  } catch (e) {
    return { error: hide((e as Error).message) };
  }
}

export async function GET(req: Request) {
  void req.headers;
  const site = "https://global-earth-platform.vercel.app", T: [number, number, number] = [41.3111, 69.2797, 17], N: [number, number, number] = [41.0011, 71.6726, 17];
  const style = "https://basemapstyles-api.arcgis.com/arcgis/rest/services/styles/v2/styles/arcgis/imagery";
  const referers: Record<string, string | null> = {
    live: `${site}/`, preview: "https://global-earth-platform-git-claude-goofy-turing-92ec82-spetion.vercel.app/", localhost3000: "http://localhost:3000/", localhost3210: "http://localhost:3210/",
    otherVercelSite: "https://someone-else.vercel.app/", otherWebsite: "https://example.com/", none: null,
  };
  const tiles = Object.fromEntries(await Promise.all(Object.entries(referers).map(async ([k, r]) => [k, await probe(tile(...T), r)])));
  return Response.json({
    configured: KEY.length > 0, length: KEY.length, trimmed: KEY === KEY.trim(),
    tashkentByReferrer: tiles, namangan: await probe(tile(...N), `${site}/`), styleService: await probe(style, `${site}/`),
  }, { headers: { "cache-control": "no-store" } });
}
