// Downloads the map engine outside the app bundle, so search, menus and panels work while it is still on its way, and from
// whichever place answers first. On lossy lines one slow 340 kB file used to hold up the whole page for up to 40 seconds.
type Engine = typeof import("maplibre-gl");

const VERSION = process.env.MAPLIBRE_VERSION!;
const FILES = { main: ["maplibre-gl.mjs", process.env.MAPLIBRE_SHA_MAIN!], worker: ["maplibre-gl-worker.mjs", process.env.MAPLIBRE_SHA_WORKER!] } as const;
/** Fastest first; each next one joins if the file is still not here after this many ms. All must be exactly our installed files. */
const PLACES: [wait: number, base: string][] = [
  [0, `https://cdn.jsdelivr.net/npm/maplibre-gl@${VERSION}/dist/`], [2500, `https://unpkg.com/maplibre-gl@${VERSION}/dist/`], [6000, "/vendor/maplibre/"],
];
export const FIRST_FILES = Object.values(FILES).map(([f]) => PLACES[0][1] + f);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchFile([file, sha]: readonly [string, string]): Promise<string> {
  for (let i = 0; ; i++) {
    const stop = new AbortController();
    const from = async ([wait, base]: (typeof PLACES)[number]) => {
      await sleep(wait);
      stop.signal.throwIfAborted();
      const own = base.startsWith("/");
      const r = await fetch(`${base}${file}${own ? `?v=${VERSION}` : ""}`, { signal: stop.signal });
      const body = await r.arrayBuffer();
      if (!r.ok) throw new Error(`${file}: ${r.status}`);
      // Code from someone else's server runs only if it is byte for byte what we tested.
      if (!own && btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-384", body)))) !== sha) throw new Error(`${base}${file}: not the expected file`);
      return body;
    };
    try {
      const body = await Promise.any(PLACES.map(from));
      return URL.createObjectURL(new Blob([body], { type: "text/javascript" }));
    } catch (e) {
      if (i === 3) throw e;
      await sleep(1000 * 2 ** i);
    } finally {
      stop.abort();
    }
  }
}

let engine: Promise<Engine> | undefined;
export const loadEngine = () => (engine ??= (async () => {
  const [main, worker] = await Promise.all([fetchFile(FILES.main), fetchFile(FILES.worker)]);
  const ml = (await import(/* turbopackIgnore: true */ main)) as Engine;
  ml.setWorkerUrl(worker);
  ml.setMaxParallelImageRequests(48); // the default 16 lets one slow image server hold up elevation and photographs
  ml.addProtocol("tile", loadResource);
  ml.addProtocol("tiles", loadResource);
  return ml;
})().catch((e) => { engine = undefined; throw e; }));

/** Sends the map's own downloads through `loadResource`: "https://…" becomes "tiles://…". */
export const viaRetry = (url: string, type?: string) => ({ url: type === "Tile" || type === "Source" || type === "Glyphs" ? url.replace(/^http/, "tile") : url });

/**
 * Downloads that survive a bad line: a dropped or stalled one is asked for again, waiting longer each time, so it does not
 * leave a hole in the map. "Not found" is an answer and is passed on at once.
 */
export async function loadResource(req: { url: string; type?: string }, { signal }: AbortController) {
  for (let i = 0; ; i++) {
    let status = 0;
    try {
      const r = await fetch(req.url.replace(/^tile/, "http"), { signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]) });
      if (r.ok) return { data: req.type === "json" ? await r.json() : await r.arrayBuffer(), cacheControl: r.headers.get("cache-control"), expires: r.headers.get("expires") };
      status = r.status;
    } catch (e) {
      if (signal.aborted || i === 4) throw e;
    }
    if ((status && status < 500 && status !== 429) || i === 4) throw Object.assign(new Error(`The server answered ${status}`), { status });
    await sleep(600 * 2 ** i);
    signal.throwIfAborted();
  }
}
