const RETRY_DELAY_MS = 400;

export class UpstreamError extends Error {
  readonly status: number;
  constructor(status: number, host: string) {
    super(status ? `${host} answered with HTTP ${status}` : `${host} did not answer`);
    this.status = status;
  }
}

/** Fetch from a data provider with a timeout and one retry for network and 5xx failures. */
export async function upstream(url: string, init: RequestInit = {}, timeoutMs = 12_000): Promise<Response> {
  const host = new URL(url).host;
  for (let attempt = 0; ; attempt++) {
    let status = 0;
    try {
      const res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return res;
      status = res.status;
    } catch {
      // Network failure or timeout: status stays 0.
    }
    if (attempt === 1 || (status && status < 500)) throw new UpstreamError(status, host);
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  }
}

export const upstreamJson = async <T>(url: string, timeoutMs?: number): Promise<T> =>
  (await upstream(url, {}, timeoutMs)).json() as Promise<T>;

/** Shared CDN cache: fresh for `seconds`, then served stale once while it refreshes. */
export const cacheFor = (seconds: number, stale = seconds) => ({
  "Cache-Control": `public, max-age=0, s-maxage=${seconds}, stale-while-revalidate=${stale}`,
});

export class BadRequest extends Error {}

/** Wraps a route so provider failures become a clear 502 and bad input a 400. Errors are never cached. */
export async function respond(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    const headers = { "Cache-Control": "no-store" };
    if (error instanceof BadRequest) return Response.json({ error: error.message }, { status: 400, headers });
    if (error instanceof UpstreamError) return Response.json({ error: error.message }, { status: 502, headers });
    console.error(error);
    return Response.json({ error: "The server could not process this data" }, { status: 500, headers });
  }
}

export function coordinates(request: Request): { lat: number; lon: number } {
  const params = new URL(request.url).searchParams;
  const read = (name: string, limit: number) => {
    const raw = params.get(name);
    const value = Number(raw);
    if (raw === null || raw.trim() === "" || !Number.isFinite(value) || Math.abs(value) > limit) {
      throw new BadRequest(`${name} must be a number between -${limit} and ${limit}`);
    }
    return value;
  };
  return { lat: read("lat", 90), lon: read("lon", 180) };
}
