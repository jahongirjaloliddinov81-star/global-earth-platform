// Downloads the map engine outside the app bundle, so search, menus and panels work while it is still on its way, and from
// whichever place answers first. On lossy lines one slow 340 kB file used to hold up the whole page for up to 40 seconds.
type Engine = typeof import("maplibre-gl");

const VERSION = process.env.MAPLIBRE_VERSION!;
const FILES = { main: ["maplibre-gl.mjs", process.env.MAPLIBRE_SHA_MAIN!], worker: ["maplibre-gl-worker.mjs", process.env.MAPLIBRE_SHA_WORKER!] } as const;
/** The same files as in node_modules; `fetchFile` refuses them if a single byte differs. */
export const CDN_FILES = Object.values(FILES).map(([f]) => `https://cdn.jsdelivr.net/npm/maplibre-gl@${VERSION}/dist/${f}`);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchFile([file, sha]: readonly [string, string]): Promise<string> {
  const own = async () => {
    const r = await fetch(`/vendor/maplibre/${file}?v=${VERSION}`);
    if (!r.ok) throw new Error(`${file}: ${r.status}`);
    return r.blob();
  };
  const cdn = async () => {
    const r = await fetch(`https://cdn.jsdelivr.net/npm/maplibre-gl@${VERSION}/dist/${file}`);
    const body = await r.arrayBuffer();
    const hash = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-384", body))));
    if (hash !== sha) throw new Error(`${file}: not the expected file`);
    return new Blob([body]);
  };
  for (let i = 0; ; i++) {
    try {
      const first = cdn();
      // Our own server joins when the fast one fails or takes long; the first complete file wins.
      const blob = await Promise.any([first, Promise.race([first.then(() => sleep(1e6), () => {}), sleep(6000)]).then(own)]);
      return URL.createObjectURL(new Blob([blob], { type: "text/javascript" }));
    } catch (e) {
      if (i === 3) throw e;
      await sleep(1000 * 2 ** i);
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
