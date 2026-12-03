"use client";
import { useEffect, useState } from "react";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

// The map and the panels often want the same feed; share one request and keep it for a short while.
const recent = new Map<string, { at: number; promise: Promise<unknown> }>();

export function api<T>(url: string, maxAgeMs = 30_000): Promise<T> {
  const hit = recent.get(url);
  if (hit && Date.now() - hit.at < maxAgeMs) return hit.promise as Promise<T>;
  const promise = fetch(url, { signal: AbortSignal.timeout(90_000) }).then(
    async (r) => {
      const body = await r.json().catch(() => null);
      if (!r.ok) throw new ApiError(body?.error ?? `The server answered ${r.status}.`, r.status);
      return body as T;
    },
    () => { throw new ApiError("Could not reach the server. Check your connection.", 0); },
  );
  recent.set(url, { at: Date.now(), promise });
  promise.catch(() => recent.delete(url));
  if (recent.size > 60) recent.delete(recent.keys().next().value!);
  return promise;
}

export interface Loadable<T> { data: T | null; error: string | null; loading: boolean; retry: () => void }

/** Load a URL and keep it fresh while the tab is visible. A failed refresh keeps the last data and reports the error beside it. */
export function useApi<T>(url: string | null, refreshMs = 0): Loadable<T> {
  const [state, setState] = useState<{ url: string | null; data: T | null; error: string | null }>({ url: null, data: null, error: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!url) return;
    let live = true;
    const run = (maxAge?: number) => api<T>(url, maxAge).then(
      (data) => live && setState({ url, data, error: null }),
      (e: Error) => live && setState((s) => ({ url, data: s.url === url ? s.data : null, error: e.message })),
    );
    run();
    const t = refreshMs ? setInterval(() => { if (!document.hidden) run(refreshMs / 2); }, refreshMs) : undefined;
    return () => { live = false; clearInterval(t); };
  }, [url, refreshMs, tick]);
  const current = state.url === url;
  return { data: current ? state.data : null, error: current ? state.error : null, loading: url !== null && !current, retry: () => setTick((x) => x + 1) };
}
