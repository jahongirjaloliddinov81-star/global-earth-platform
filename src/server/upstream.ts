import "server-only";
import { DATASETS, statusFor, type DatasetId } from "@/lib/datasets";
import type { Provenance } from "@/lib/types";

export class UpstreamError extends Error {
  constructor(message: string, readonly status: number | null = null, readonly retryable = true) {
    super(message);
  }
}

export interface Health {
  requests: number;
  failures: number;
  cacheHits: number;
  rateLimited: number;
  lastSuccess: string | null;
  lastFailure: string | null;
  lastError: string | null;
  lastDataTime: string | null;
  latencyMs: number | null;
}

interface Entry { value: unknown; at: number; expires: number }

// shortcut: cache, health and dedupe live in one process; move to a shared store (Redis) when running several instances.
// Kept on globalThis so dev hot reloads do not reset them.
const g = globalThis as typeof globalThis & {
  __atmo?: { cache: Map<string, Entry>; inflight: Map<string, Promise<Entry>>; health: Map<string, Health> };
};
const state = (g.__atmo ??= { cache: new Map(), inflight: new Map(), health: new Map() });
const MAX_ENTRIES = 250;

export function healthOf(id: string): Health {
  let h = state.health.get(id);
  if (!h) {
    h = { requests: 0, failures: 0, cacheHits: 0, rateLimited: 0, lastSuccess: null, lastFailure: null, lastError: null, lastDataTime: null, latencyMs: null };
    state.health.set(id, h);
  }
  return h;
}
export const cacheSize = () => state.cache.size;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One HTTP request with timeout, bounded retries and exponential backoff. 4xx is never retried except 429. */
export async function request(
  dataset: DatasetId,
  url: string,
  init: { headers?: Record<string, string>; timeoutMs?: number; retries?: number; maxBytes?: number } = {},
): Promise<Buffer> {
  const h = healthOf(dataset);
  const retries = init.retries ?? 2;
  for (let attempt = 0; ; attempt++) {
    const t0 = Date.now();
    h.requests++;
    try {
      const res = await fetch(url, {
        headers: { "user-agent": process.env.UPSTREAM_USER_AGENT || "atmosphere-earth-platform/0.1", ...init.headers },
        signal: AbortSignal.timeout(init.timeoutMs ?? 20000),
        cache: "no-store",
      });
      if (!res.ok) {
        if (res.status === 429) h.rateLimited++;
        throw new UpstreamError(`HTTP ${res.status}`, res.status, res.status >= 500 || res.status === 429);
      }
      const body = Buffer.from(await res.arrayBuffer());
      if (body.length > (init.maxBytes ?? 40_000_000)) throw new UpstreamError("Response too large", null, false);
      h.latencyMs = Date.now() - t0;
      h.lastSuccess = new Date().toISOString();
      return body;
    } catch (e) {
      const err = e instanceof UpstreamError ? e
        : new UpstreamError((e as Error).name === "TimeoutError" ? "Timed out" : "Could not connect");
      if (err.retryable && attempt < retries) {
        await sleep(400 * 2 ** attempt + Math.random() * 200);
        continue;
      }
      // A 404 is an answer ("not published yet"), not a provider failure.
      if (err.status !== 404) {
        h.failures++;
        h.lastFailure = new Date().toISOString();
        h.lastError = err.message;
      }
      throw err;
    }
  }
}

export interface Loaded<T> { value: T; retrievedAt: string; stale: boolean }

/**
 * Cache with request deduplication and stale-if-error. `key` must not contain secrets.
 * After a failure the old copy is served (flagged stale) and the provider is left alone for a minute.
 */
export async function cached<T>(
  dataset: DatasetId,
  key: string,
  load: () => Promise<T>,
  ttlSeconds: number = DATASETS[dataset].ttl,
): Promise<Loaded<T>> {
  const id = `${dataset}:${key}`;
  const hit = state.cache.get(id);
  const now = Date.now();
  if (hit && hit.expires > now) {
    healthOf(dataset).cacheHits++;
    state.cache.delete(id);
    state.cache.set(id, hit); // most recently used last
    const stale = now - hit.at > ttlSeconds * 1000;
    return { value: hit.value as T, retrievedAt: new Date(hit.at).toISOString(), stale };
  }
  let pending = state.inflight.get(id);
  if (!pending) {
    pending = load()
      .then((value) => {
        const at = Date.now();
        const entry = { value, at, expires: at + ttlSeconds * 1000 };
        state.cache.set(id, entry);
        while (state.cache.size > MAX_ENTRIES) state.cache.delete(state.cache.keys().next().value!);
        return entry;
      })
      .finally(() => state.inflight.delete(id));
    state.inflight.set(id, pending);
  }
  try {
    const e = await pending;
    return { value: e.value as T, retrievedAt: new Date(e.at).toISOString(), stale: false };
  } catch (err) {
    if (!hit) throw err;
    hit.expires = Date.now() + 60_000;
    return { value: hit.value as T, retrievedAt: new Date(hit.at).toISOString(), stale: true };
  }
}

export async function getJson<T>(dataset: DatasetId, url: string, init?: Parameters<typeof request>[2]): Promise<T> {
  const body = await request(dataset, url, init);
  try {
    return JSON.parse(body.toString("utf8")) as T;
  } catch {
    const h = healthOf(dataset);
    h.failures++;
    h.lastFailure = new Date().toISOString();
    h.lastError = "Response was not valid JSON";
    throw new UpstreamError("Response was not valid JSON", null, false);
  }
}

export function provenance(
  dataset: DatasetId,
  loaded: Pick<Loaded<unknown>, "retrievedAt" | "stale">,
  times: { observedAt: string | null; publishedAt?: string | null; historical?: boolean; note?: string; classification?: Provenance["classification"] },
): Provenance {
  const d = DATASETS[dataset];
  const classification = times.classification ?? d.classification;
  if (times.observedAt) healthOf(dataset).lastDataTime = times.observedAt;
  return {
    dataset,
    classification,
    status: statusFor({ classification, liveWithin: d.liveWithin, delayedAfter: d.delayedAfter }, times.observedAt, {
      stale: loaded.stale,
      historical: times.historical,
    }),
    observedAt: times.observedAt,
    publishedAt: times.publishedAt ?? null,
    retrievedAt: loaded.retrievedAt,
    stale: loaded.stale,
    note: times.note,
  };
}
