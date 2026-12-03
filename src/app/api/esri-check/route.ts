// TEMPORARY: verifies the Esri key on the preview. Returns statuses only, never the key. Removed before the upgrade.
const BUILT = process.env.NEXT_PUBLIC_ARCGIS_API_KEY ?? "";
const NAME = ["NEXT", "PUBLIC", "ARCGIS", "API", "KEY"].join("_"); // computed, so the build cannot inline it
const RUNTIME = process.env[NAME] ?? "";
const KEY = RUNTIME || BUILT;
const tile = (lat: number, lon: number, z: number) => {
  const x = Math.floor(((lon + 180) / 360) * 2 ** z);
  const y = Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z);
  return `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
};
const hide = (s: string) => (KEY ? s.replaceAll(KEY, "[key]").replaceAll(encodeURIComponent(KEY), "[key]") : s);

async function probe(url: string, referer: string | null, token = KEY) {
  try {
    const r = await fetch(`${url}?token=${encodeURIComponent(token)}`, { headers: referer ? { referer } : {}, cache: "no-store", signal: AbortSignal.timeout(20000) });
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
  // Controls: a different tile for each case, so a shared cache cannot answer, plus keys that must fail.
  const n = Date.now() % 50;
  const spot = (i: number): [number, number, number] => [41.2 + (n + i) * 0.004, 69.2 + i * 0.006, 18];
  const bad = { otherVercelSite: "https://someone-else.vercel.app/", otherWebsite: "https://example.com/", none: null, live: `${site}/` } as Record<string, string | null>;
  const controls = {
    freshTiles: Object.fromEntries(await Promise.all(Object.entries(bad).map(async ([k, r], i) => [k, await probe(tile(...spot(i)), r)]))),
    fakeKey: await probe(tile(...spot(9)), `${site}/`, "AAPTnotarealkey"),
    noKey: await probe(tile(...spot(10)), `${site}/`, ""),
    styleService: Object.fromEntries(await Promise.all(Object.entries(bad).map(async ([k, r]) => { const x = await probe(style, r); return [k, { status: x.status, error: /error/.test(x.message ?? "") ? x.message : undefined }]; }))),
  };
  // What Esri itself says about the key: its allowed addresses and expiry, without the key.
  const self = await fetch(`https://www.arcgis.com/sharing/rest/portals/self?f=json&token=${encodeURIComponent(KEY)}`, { headers: { referer: `${site}/` }, cache: "no-store" }).then((r) => r.json()).then((j) => ({ app: j.appInfo ? { privileges: j.appInfo.privileges } : undefined, error: j.error?.message }), (e) => ({ error: hide(String(e)) }));
  return Response.json({
    controls, self,
    environment: process.env.VERCEL_ENV, branch: process.env.VERCEL_GIT_COMMIT_REF, commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7),
    builtLength: BUILT.length, runtimeLength: RUNTIME.length,
    publicNames: Object.keys(process.env).filter((k) => /ARCGIS|ESRI|^NEXT_PUBLIC_/i.test(k)).map((k) => `${k} (${process.env[k]?.length ?? 0})`),
    configured: KEY.length > 0, length: KEY.length, trimmed: KEY === KEY.trim(),
    tashkentByReferrer: tiles, namangan: await probe(tile(...N), `${site}/`), styleService: await probe(style, `${site}/`),
  }, { headers: { "cache-control": "no-store" } });
}
