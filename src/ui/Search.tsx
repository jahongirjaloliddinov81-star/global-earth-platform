"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { select, useStore, type SavedPlace } from "@/lib/store";
import { flyTo, flyToBounds, openEvent } from "@/map/controller";
import type { EventsResponse } from "@/server/events";
import type { SearchHit } from "@/server/place";
import { useT } from "@/i18n";
import { Icon } from "./Icon";

const TYPE: Record<string, string> = { coordinates: "Coordinates", mountains: "Mountain range", archipelago: "Island group", point: "Landmark" };
export const typeName = (t: string) => TYPE[t] ?? t.charAt(0).toUpperCase() + t.slice(1);

export function goTo(h: Pick<SearchHit, "lat" | "lon" | "name" | "type" | "bbox" | "featureId">) {
  select({ lat: h.lat, lon: h.lon, featureId: h.featureId, label: h.type === "coordinates" ? undefined : h.name }, h.name);
  if (h.bbox) flyToBounds(h.bbox);
  else flyTo(h.lat, h.lon, h.type === "city" || h.type === "place" || h.type === "airport" ? 9 : 7);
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
  const [result, setResult] = useState<{ q: string; hits: SearchHit[]; error: string | null }>({ q: "", hits: [], error: null });
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const query = q.trim();

  useEffect(() => {
    if (query.length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      api<{ data: SearchHit[] }>(`/api/search?q=${encodeURIComponent(query)}&lang=${lang}`, 300_000).then(
        (r) => { if (live) { setResult({ q: query, hits: r.data, error: null }); setAt(0); } },
        (e: Error) => { if (live) setResult({ q: query, hits: [], error: e.message }); },
      );
    }, 180);
    return () => { live = false; clearTimeout(timer); };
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

  const saved = (p: SavedPlace, type: string): SearchHit => ({ key: `${type}${p.name}${p.lat}`, name: p.name, type, detail: "", lat: p.lat, lon: p.lon });
  const searching = query.length >= 2;
  const groups: { title: string | null; hits: SearchHit[] }[] = searching
    ? [{ title: null, hits: result.hits }]
    : [{ title: t("saved"), hits: favorites.map((p) => saved(p, "saved")) }, { title: t("recent"), hits: history.slice(0, 6).map((p) => saved(p, "recent")) }].filter((g) => g.hits.length);
  const flat = groups.flatMap((g) => g.hits);
  const pending = searching && result.q !== query;

  async function choose(h: SearchHit) {
    setOpen(false);
    setQ("");
    input.current?.blur();
    if (h.eventId) {
      const ev = (await api<EventsResponse>("/api/events", 300_000).catch(() => null))?.data.find((e) => e.id === h.eventId);
      if (ev) { openEvent(ev); router.push("/disasters"); return; }
    }
    goTo(h);
  }

  return (
    <div ref={box} className="relative w-full max-w-[440px]">
      <Icon name="search" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
      <input
        ref={input} value={q} type="text" role="combobox" aria-expanded={open} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={open && flat[at] ? `${id}-${at}` : undefined} aria-label={t("searchPlaceholder")} placeholder={t("searchPlaceholder")}
        autoComplete="off" spellCheck={false} maxLength={80}
        className="field h-10 w-full rounded-lg bg-deep/85 pl-9 pr-3 text-[13.5px] placeholder:text-muted"
        onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setAt((x) => Math.min(flat.length - 1, x + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setAt((x) => Math.max(0, x - 1)); }
          else if (e.key === "Enter" && flat[at] && !pending) { e.preventDefault(); void choose(flat[at]); }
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
                        <span className="min-w-0"><span className="block truncate">{h.name}</span>{h.detail && <span className="block truncate text-[12px] text-muted">{h.detail}</span>}</span>
                        {!["saved", "recent"].includes(h.type) && <span className="shrink-0 text-[12px] text-muted">{typeName(h.type)}</span>}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
          <p aria-live="polite" className="text-[13px] text-muted">
            {pending ? <span className="block p-2.5">{t("loading")}</span> : searching && !flat.length ? <span className="block p-2.5">{result.error ?? t("noResults")}</span> : null}
          </p>
        </div>
      )}
    </div>
  );
}
