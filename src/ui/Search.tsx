"use client";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { DOUBTFUL, findPlaces, mergeHits, type SearchHit } from "@/lib/places";
import { select, useStore, type SavedPlace } from "@/lib/store";
import { boundsZoom, flyTo, flyToBounds, getView, openEvent } from "@/map/controller";
import type { EventsResponse } from "@/server/events";
import { useT } from "@/i18n";
import { place as placeName, tr, trAny } from "@/i18n/text";
import { Icon } from "./Icon";

const TYPE: Record<string, string> = { coordinates: "Coordinates", mountains: "Mountain range", archipelago: "Island group", point: "Landmark" };
export const typeName = (t: string) => tr(TYPE[t] ?? t.charAt(0).toUpperCase() + t.slice(1));
const hitName = (h: SearchHit) => (h.featureId ? placeName(h.name) : h.eventId ? trAny(h.name) : h.name);

export function goTo(h: Pick<SearchHit, "lat" | "lon" | "name" | "type" | "bbox" | "featureId" | "zoom"> & { detail?: string }) {
  const zoom = h.bbox ? boundsZoom(h.bbox) : h.zoom ?? (h.type === "coordinates" ? 14 : h.type === "city" || h.type === "place" ? 11 : 7);
  // Bundled places have facts of their own in the panel; the rest bring their address.
  const detail = !h.featureId && h.detail ? `${typeName(h.type)}, ${h.detail}` : undefined;
  select({ lat: h.lat, lon: h.lon, featureId: h.featureId, label: h.type === "coordinates" ? undefined : h.name, detail }, h.name, zoom);
  if (h.bbox) flyToBounds(h.bbox);
  else flyTo(h.lat, h.lon, zoom);
}

export function Search() {
  const t = useT();
  const router = useRouter();
  const lang = useStore((s) => s.prefs.lang);
  const history = useStore((s) => s.prefs.history);
  const favorites = useStore((s) => s.prefs.favorites);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [result, setResult] = useState<{ q: string; hits: SearchHit[]; done: boolean; deep: boolean; error: string | null }>({ q: "", hits: [], done: true, deep: false, error: null });
  /** Enter was pressed before the answer came: go there when it does. */
  const eager = useRef<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const query = q.trim();

  /** Asks the second search service. Only ever on a key press or click: its rules forbid using it while typing. */
  async function deepen(go: boolean) {
    const v = getView(), w = v && v.zoom >= 4 ? Math.max(0.3, 360 / 2 ** v.zoom) : 0; // wider than the rounding below
    const box = v && w ? `&box=${[v.lon - w, v.lat - w / 2, v.lon + w, v.lat + w / 2].map((x) => x.toFixed(1)).join(",")}` : "";
    const before = result.q === query ? result.hits : [];
    eager.current = go ? query : null;
    setResult({ q: query, hits: before, done: false, deep: true, error: null });
    const r = await api<{ data: SearchHit[] }>(`/api/search?deep=1&q=${encodeURIComponent(query)}&lang=${lang}${box}`, 3600_000).then((x) => ({ hits: x.data, error: null }), (e: Error) => ({ hits: [], error: e.message }));
    const hits = mergeHits(r.hits, before);
    const mine = eager.current === query;
    setResult((x) => (x.q === query ? { q: query, hits, done: true, deep: true, error: hits.length ? null : r.error } : x));
    if (go && mine && hits[0]?.s < DOUBTFUL) void choose(hits[0]);
  }
  /** Go to the best answer if it is a good one, otherwise look further first. */
  function enter(hits: SearchHit[], broken: boolean) {
    if (hits[0]?.s < (broken ? 0.8 : DOUBTFUL)) void choose(hits[0]);
    else void deepen(true);
  }
  const arrived = useEffectEvent((lists: SearchHit[][], left: number, error: string | null) => {
    const hits = mergeHits(...lists);
    setResult({ q: query, hits, done: !left, deep: false, error: hits.length ? null : error });
    setAt(0);
    if (!left && eager.current === query) enter(hits, error !== null);
  });
  useEffect(() => {
    if (query.length < 2) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      const lists: SearchHit[][] = [];
      let left = 2, error: string | null = null;
      const take = (p: Promise<SearchHit[]>) => p.then((h) => { lists.push(h); }, (e: Error) => { error = e.message; }).then(() => { left--; if (!stop.signal.aborted) arrived(lists, left, error); });
      void take(api<{ data: SearchHit[] }>(`/api/search?q=${encodeURIComponent(query)}&lang=${lang}`, 300_000).then((r) => r.data));
      void take(findPlaces(query, lang, getView(), stop.signal));
    }, 250);
    return () => { stop.abort(); clearTimeout(timer); };
  }, [query, lang]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]");
      if ((e.key === "/" && !typing) || (e.key === "k" && (e.ctrlKey || e.metaKey))) { e.preventDefault(); input.current?.focus(); }
    };
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener("keydown", key);
    addEventListener("pointerdown", outside);
    return () => { removeEventListener("keydown", key); removeEventListener("pointerdown", outside); };
  }, []);

  const saved = (p: SavedPlace, type: string): SearchHit => ({ key: `${type}${p.name}${p.lat}`, name: p.name, type, detail: "", s: 0, lat: p.lat, lon: p.lon, zoom: p.zoom });
  const searching = query.length >= 2;
  const groups: { title: string | null; hits: SearchHit[] }[] = searching
    ? [{ title: null, hits: result.q === query ? result.hits : [] }]
    : [{ title: t("saved"), hits: favorites.map((p) => saved(p, "saved")) }, { title: t("recent"), hits: history.slice(0, 6).map((p) => saved(p, "recent")) }].filter((g) => g.hits.length);
  const flat = groups.flatMap((g) => g.hits);
  const broken = result.hits.every((h) => h.key[0] !== "p"); // nothing came from the search of small places
  const pending = searching && (result.q !== query || !result.done);

  async function choose(h: SearchHit) {
    eager.current = null;
    setOpen(false);
    setQ("");
    input.current?.blur();
    if (h.eventId) {
      const ev = (await api<EventsResponse>("/api/events", 300_000).catch(() => null))?.data.find((e) => e.id === h.eventId);
      if (ev) { openEvent(ev); router.push("/disasters"); return; }
    }
    goTo({ ...h, name: hitName(h), detail: trAny(h.detail) });
  }

  return (
    <div ref={box} className="relative w-full max-w-[440px]">
      <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
      <input
        ref={input} value={q} type="text" role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={open && flat[at] ? `${id}-${at}` : undefined} aria-label={t("searchPlaceholder")} placeholder={t("searchPlaceholder")}
        autoComplete="off" spellCheck={false} maxLength={80}
        className="field h-10 w-full rounded-lg bg-deep/85 pl-9 pr-3 text-[13.5px] placeholder:text-muted"
        onFocus={() => setOpen(true)} onChange={(e) => { eager.current = null; setQ(e.target.value); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setAt((x) => Math.min(flat.length - 1, x + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setAt((x) => Math.max(0, x - 1)); }
          else if (e.key === "Enter" && searching && pending && at === 0) { e.preventDefault(); eager.current = query; }
          else if (e.key === "Enter" && searching && at === 0 && !result.deep) { e.preventDefault(); enter(flat, broken); }
          else if (e.key === "Enter" && flat[at]) { e.preventDefault(); void choose(flat[at]); }
          else if (e.key === "Escape") { setOpen(false); input.current?.blur(); }
        }}
      />
      {open && (searching || flat.length > 0) && (
        <div className="glass absolute inset-x-0 top-12 z-30 max-h-[60vh] overflow-y-auto rounded-lg p-1.5 shadow-2xl">
          <ul id={`${id}-list`} role="listbox" aria-label={t("searchPlaceholder")}>
            {groups.map((g) => (
              <li key={g.title ?? "hits"} role="presentation">
                {g.title && <p className="px-2.5 pb-1 pt-2 text-[12px] text-muted">{g.title}</p>}
                <ul role="presentation">
                  {g.hits.map((h) => {
                    const i = flat.indexOf(h);
                    return (
                      <li key={h.key} id={`${id}-${i}`} role="option" aria-selected={i === at} onPointerMove={() => setAt(i)} onClick={() => void choose(h)}
                        className={`flex items-baseline justify-between gap-3 rounded-md px-2.5 py-2 ${i === at ? "bg-raised" : ""}`}>
                        <span className="min-w-0"><span className="block truncate">{hitName(h)}</span>{h.detail && <span className="block truncate text-[12px] text-muted">{trAny(h.detail)}</span>}</span>
                        {!["saved", "recent"].includes(h.type) && <span className="shrink-0 text-[12px] text-muted">{typeName(h.type)}</span>}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
          {searching && !result.deep && !pending && <button className="w-full rounded-md px-2.5 py-2 text-left text-[13px] text-accent hover:bg-raised" onClick={() => void deepen(false)}>{t("searchMore")}</button>}
          {searching && flat.some((h) => /^[pn]/.test(h.key)) && <p className="px-2.5 pb-1 pt-1.5 text-[11px] text-muted">© {tr("OpenStreetMap contributors")}</p>}
          <p aria-live="polite" className="text-[13px] text-muted">
            {pending ? <span className="block p-2.5">{t("loading")}</span> : searching && !flat.length && (result.deep || !result.error) ? <span className="block p-2.5">{result.error ? trAny(result.error) : t("noResults")}</span> : null}
          </p>
        </div>
      )}
    </div>
  );
}
