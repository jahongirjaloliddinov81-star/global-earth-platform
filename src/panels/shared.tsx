"use client";
import { useEffect, type ReactNode } from "react";
import { useApi } from "@/lib/api";
import { FIELD, type FieldDef } from "@/lib/fields";
import { select, set, setPrefs, useStore, type Selection } from "@/lib/store";
import { convert } from "@/lib/units";
import type { Envelope, EarthEvent } from "@/lib/types";
import type { Place } from "@/server/place";
import type { Series as PointSeries } from "@/server/point";
import { getView, openEvent } from "@/map/controller";
import { useT } from "@/i18n";
import { coordText, dateText, numText, panelShown, place as placeName, tr, trAny, unitText } from "@/i18n/text";
import { Icon } from "@/ui/Icon";
import type { Datum } from "@/ui/Chart";
import { typeName } from "@/ui/Search";
import { ago, Empty, useNow } from "@/ui/bits";

export const at = (s: Selection) => `lat=${s.lat.toFixed(2)}&lon=${s.lon.toFixed(2)}`;
export const usePoint = (kind: string, s: Selection | null, extra = "", refresh = 0) =>
  useApi<Envelope<PointSeries>>(s ? `/api/point/${kind}?${at(s)}${extra}` : null, refresh);
export const usePlace = (s: Selection | null) => useApi<Place>(s ? `/api/place?lat=${s.lat.toFixed(4)}&lon=${s.lon.toFixed(4)}` : null);

/** Place-local wall-clock strings are parsed as if UTC and formatted as UTC, so charts show the place's own time. */
export const wall = (s: string) => Date.parse(s.length === 10 ? `${s}T00:00:00Z` : `${s}:00Z`);
export const wallFmt = (o: Intl.DateTimeFormatOptions) => (x: number) => dateText(x, { ...o, timeZone: "UTC" });
export const dayHour = wallFmt({ weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const dayOnly = wallFmt({ day: "numeric", month: "short" });
export const fullDay = wallFmt({ weekday: "short", day: "numeric", month: "short", year: "numeric" });
export const monthYear = wallFmt({ month: "short", year: "numeric" });
export const yearOnly = wallFmt({ year: "numeric" });

/** Chart points in the reader's units, with the matching unit label. */
export function useConvert() {
  const u = useStore((s) => s.prefs.units);
  return {
    unit: (c: string) => unitText(convert(0, c, u)[1]),
    points: (time: (string | number | null)[], v: (number | string | null)[] | undefined, c: string): Datum[] =>
      time.map((t, i) => [typeof t === "number" ? t : wall(String(t)), typeof v?.[i] === "number" ? convert(v[i], c, u)[0] : null]),
    value: (v: number, c: string) => convert(v, c, u)[0],
  };
}

export function Intro({ title, children }: { title: string; children: ReactNode }) {
  useEffect(panelShown, []);
  return <div className="pb-5"><h1 className="text-[21px] font-semibold leading-tight tracking-[-0.01em]">{tr(title)}</h1><p className="mt-1.5 text-[14px] text-soft">{typeof children === "string" ? tr(children) : children}</p></div>;
}

export function LayerPicker({ ids }: { ids: string[] }) {
  const t = useT();
  const field = useStore((s) => s.field);
  const favs = useStore((s) => s.prefs.favoriteFields);
  const def = field && ids.includes(field) ? FIELD[field] : undefined;
  return (
    <div className="pb-5">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("layers")}>
        {ids.map((id) => FIELD[id]).filter((f): f is FieldDef => !!f).map((f) => (
          <button key={f.id} className="btn min-h-8 px-2.5 text-[12.5px]" aria-pressed={field === f.id} onClick={() => set({ field: field === f.id ? null : f.id })}>{tr(f.short)}</button>
        ))}
      </div>
      {def && (
        <p className="mt-2.5 text-[12.5px] text-muted">
          {tr(def.about)}{" "}
          <button className="link" aria-pressed={favs.includes(def.id)} onClick={() => setPrefs({ favoriteFields: favs.includes(def.id) ? favs.filter((x) => x !== def.id) : [...favs, def.id] })}>{favs.includes(def.id) ? tr("Remove from favourite layers") : tr("Add to favourite layers")}</button>
        </p>
      )}
    </div>
  );
}

/** Title, coordinates and save button for the chosen point; an invitation when there is none. */
export function PlaceHeader({ prompt }: { prompt: string }) {
  const t = useT();
  const s = useStore((x) => x.selection);
  const favorites = useStore((x) => x.prefs.favorites);
  const place = usePlace(s);
  useEffect(panelShown, []);
  if (!s) return <Empty>{prompt}</Empty>;
  const p = place.data;
  const name = s.label ?? (p ? placeName(p.title, p.kind === "country" ? p.country?.iso : null) : place.error ? tr("Selected point") : "…");
  const saved = favorites.some((f) => Math.abs(f.lat - s.lat) < 1e-4 && Math.abs(f.lon - s.lon) < 1e-4);
  const title = p && placeName(p.title, p.kind === "country" ? p.country?.iso : null);
  const sub = s.detail ? [s.detail] : p ? [title !== name ? title : null, typeName(p.kind), p.country && (p.country.name !== p.title ? placeName(p.country.name, p.country.iso) : tr(p.country.continent ?? ""))].filter(Boolean) : [];
  return (
    <div className="flex items-start justify-between gap-2 pb-4">
      <div className="min-w-0">
        <h2 className="text-[19px] font-semibold leading-tight tracking-[-0.01em]">{name}</h2>
        <p className="mt-1 text-[13px] text-soft">{[...new Set(sub)].join(", ")}</p>
        <p className="num text-[12.5px] text-muted">{coordText(s.lat, s.lon)}</p>
      </div>
      <div className="flex shrink-0">
        <button className="icon-btn" aria-pressed={saved} aria-label={saved ? t("unsavePlace") : t("savePlace")} title={saved ? t("unsavePlace") : t("savePlace")}
          onClick={() => setPrefs({ favorites: saved ? favorites.filter((f) => !(Math.abs(f.lat - s.lat) < 1e-4 && Math.abs(f.lon - s.lon) < 1e-4)) : [...favorites, { lat: s.lat, lon: s.lon, name, zoom: getView()?.zoom }] })}><Icon name="star" fill={saved} /></button>
        <button className="icon-btn" aria-label={t("close")} onClick={() => select(null)}><Icon name="close" /></button>
      </div>
    </div>
  );
}

export function EventRow({ e, selected }: { e: EarthEvent; selected?: boolean }) {
  const now = useNow();
  return (
    <button onClick={() => openEvent(e)} aria-pressed={selected} className={`-mx-2 flex w-[calc(100%+16px)] items-baseline gap-3 rounded-md px-2 py-2 text-left hover:bg-raised/70 ${selected ? "bg-raised" : ""}`}>
      {e.kind === "earthquake" && e.magnitude != null && <span className="num w-8 shrink-0 text-[17px] font-semibold">{numText(e.magnitude, 1)}</span>}
      <span className="min-w-0 flex-1">
        <span className="block text-[13.5px] leading-snug">{trAny(e.title)}</span>
        <span className="num block text-[12px] text-muted">
          {e.alert && e.alert !== "green" && <span className={`mr-1.5 font-medium ${e.alert === "red" ? "text-bad" : "text-warn"}`}>{e.alert === "red" ? tr("Red alert") : e.alert === "orange" ? tr("Orange alert") : tr("Yellow alert")}</span>}
          {[now > 0 ? ago(e.kind === "earthquake" ? e.startedAt : e.updatedAt ?? e.startedAt, now) : "", e.kind === "earthquake" && e.depthKm != null ? tr("{n} km deep", { n: Math.round(e.depthKm) }) : "", e.provider].filter(Boolean).join(", ")}
        </span>
      </span>
    </button>
  );
}
