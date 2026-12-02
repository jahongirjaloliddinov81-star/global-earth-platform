"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

export interface Loaded<T> {
  data: T | null;
  /** Set when the last attempt failed. Older data may still be present. */
  error: string | null;
  loading: boolean;
}

/** Loads JSON and repeats every `refreshMs` while the tab is visible. Keeps the last good data when a refresh fails. */
export function useJson<T>(url: string | null, refreshMs?: number): Loaded<T> & { retry: () => void } {
  const [state, setState] = useState<Loaded<T> & { url: string | null }>({ url: null, data: null, error: null, loading: false });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!url) return;
    const stop = new AbortController();
    const load = async () => {
      try {
        const res = await fetch(url, { signal: stop.signal });
        const body = await res.json().catch(() => null);
        if (!res.ok || body === null) throw new Error(body?.error ?? `The server answered with HTTP ${res.status}`);
        if (!stop.signal.aborted) setState({ url, data: body as T, error: null, loading: false });
      } catch (error) {
        if (stop.signal.aborted) return;
        const message = error instanceof Error ? error.message : "The data did not load";
        setState((s) => ({ url, data: s.url === url ? s.data : null, error: message, loading: false }));
      }
    };
    void load();
    const timer = refreshMs ? setInterval(() => document.visibilityState === "visible" && void load(), refreshMs) : undefined;
    return () => {
      stop.abort();
      clearInterval(timer);
    };
  }, [url, refreshMs, attempt]);

  const fresh = state.url === url;
  return {
    data: fresh ? state.data : null,
    error: fresh ? state.error : null,
    loading: url !== null && !fresh,
    retry: () => setAttempt((n) => n + 1),
  };
}

/** The current time, updated every 30 seconds. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

const listeners = new Set<() => void>();
const memory = new Map<string, { raw: string | null; value: unknown }>();

function readStored<T>(key: string, fallback: T): T {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    // Storage is blocked: settings last until the page closes.
    return (memory.get(key)?.value as T | undefined) ?? fallback;
  }
  const known = memory.get(key);
  if (known && known.raw === raw) return known.value as T;
  let value = fallback;
  try {
    if (raw) {
      const parsed = JSON.parse(raw);
      value = Array.isArray(fallback) ? (Array.isArray(parsed) ? (parsed as T) : fallback) : { ...fallback, ...parsed };
    }
  } catch {
    // Damaged entry: use the default.
  }
  memory.set(key, { raw, value });
  return value;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};

/** A setting kept in this browser and shared between tabs. `fallback` must be a constant object or array. */
export function useStored<T extends object>(key: string, fallback: T): [T, (value: T) => void] {
  const value = useSyncExternalStore(subscribe, () => readStored(key, fallback));
  return [
    value,
    (next) => {
      const raw = JSON.stringify(next);
      memory.set(key, { raw, value: next });
      try {
        localStorage.setItem(key, raw);
      } catch {
        // Storage is blocked: kept in memory only.
      }
      listeners.forEach((l) => l());
    },
  ];
}
