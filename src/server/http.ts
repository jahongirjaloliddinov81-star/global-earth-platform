import "server-only";
import { UpstreamError } from "./upstream";

export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

// shortcut: per-process limiter; put a platform firewall rule in front when running several instances.
const buckets = new Map<string, { tokens: number; at: number }>();
const CAPACITY = 120;
const PER_SECOND = 4;

export function allow(ip: string, now = Date.now()): boolean {
  if (buckets.size > 10_000) buckets.clear();
  const b = buckets.get(ip) ?? { tokens: CAPACITY, at: now };
  b.tokens = Math.min(CAPACITY, b.tokens + ((now - b.at) / 1000) * PER_SECOND);
  b.at = now;
  buckets.set(ip, b);
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  return true;
}

/** Wraps a route: rate limit, error mapping that never leaks upstream URLs or keys, and shared-cache headers. */
export function route<C>(maxAge: number, fn: (req: Request, ctx: C) => Promise<Response | object>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    // x-real-ip is set by the platform proxy; the first x-forwarded-for hop is client-controlled elsewhere.
    const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() ?? "local";
    if (!allow(ip)) return Response.json({ error: "Too many requests. Wait a few seconds and try again." }, { status: 429, headers: { "retry-after": "5" } });
    try {
      const out = await fn(req, ctx);
      const res = out instanceof Response ? out : Response.json(out);
      if (!res.headers.has("cache-control")) {
        res.headers.set("cache-control", maxAge ? `public, max-age=${Math.min(maxAge, 60)}, s-maxage=${maxAge}, stale-while-revalidate=${maxAge}` : "no-store");
      }
      return res;
    } catch (e) {
      const noStore = { "cache-control": "no-store" };
      if (e instanceof HttpError) return Response.json({ error: e.message }, { status: e.status, headers: noStore });
      if (e instanceof UpstreamError) {
        console.warn(`[upstream] ${new URL(req.url).pathname}: ${e.message}`);
        return Response.json({ error: `The data provider did not respond (${e.message}).` }, { status: 502, headers: noStore });
      }
      console.error(`[api] ${new URL(req.url).pathname}`, e);
      return Response.json({ error: "Something failed on our side while preparing this data." }, { status: 500, headers: noStore });
    }
  };
}

export function readNumber(p: URLSearchParams, name: string, min: number, max: number, fallback?: number): number {
  const raw = p.get(name);
  if (raw == null || raw.trim() === "") {
    if (fallback !== undefined) return fallback;
    throw new HttpError(400, `Missing parameter: ${name}`);
  }
  const v = Number(raw);
  if (!Number.isFinite(v) || v < min || v > max) throw new HttpError(400, `${name} must be between ${min} and ${max}`);
  return v;
}

export function readDate(p: URLSearchParams, name: string, fallback?: string): string {
  const raw = p.get(name) ?? fallback;
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(raw))) throw new HttpError(400, `${name} must be a date like 2026-01-31`);
  return raw;
}
