"use client";
import { useSyncExternalStore, type ReactNode } from "react";
import { DATASETS, type DatasetId } from "@/lib/datasets";
import { useStore } from "@/lib/store";
import { fmt } from "@/lib/units";
import type { Dataset, DataStatus, Provenance } from "@/lib/types";
import type { Loadable } from "@/lib/api";
import { useT } from "@/i18n";
import { dateText, tr, trAny } from "@/i18n/text";

// ─── Time ─────────────────────────────────────────────────────────────────

let nowMs = 0;
const clockSubs = new Set<() => void>();
let clockTimer: ReturnType<typeof setInterval> | undefined;
const tick = () => { nowMs = Date.now(); clockSubs.forEach((f) => f()); };
const watchClock = (f: () => void) => {
  clockSubs.add(f);
  if (!clockTimer) { clockTimer = setInterval(tick, 30_000); queueMicrotask(tick); }
  return () => {
    clockSubs.delete(f);
    if (!clockSubs.size) { clearInterval(clockTimer); clockTimer = undefined; }
  };
};
/** Current time, updated every 30 s. Zero while rendering on the server, so markup never depends on the build moment. */
export const useNow = () => useSyncExternalStore(watchClock, () => nowMs, () => 0);

const span = (s: number) => {
  const m = Math.round(s / 60), h = Math.round(s / 3600), d = Math.round(s / 86400);
  return m < 60 ? tr("{n} min", { n: m }) : h < 48 ? tr("{n} h", { n: h }) : d < 60 ? tr("{n} days", { n: d }) : d < 730 ? tr("{n} months", { n: Math.round(d / 30.4) }) : tr("{n} years", { n: Math.round(d / 365.25) });
};
export function ago(iso: string, now: number): string {
  const s = (now - Date.parse(iso)) / 1000;
  if (s < -90) return tr("in {t}", { t: span(-s) });
  return s < 90 ? tr("just now") : tr("{t} ago", { t: span(s) });
}

/** One date style for the whole app, always saying which clock it is. */
export const utcText = (t: string | number, withTime = true) =>
  dateText(t, { day: "numeric", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}), timeZone: "UTC" }) + (withTime ? " UTC" : "");

// ─── Values ───────────────────────────────────────────────────────────────

export function useFmt() {
  const u = useStore((s) => s.prefs.units);
  return (v: number | null | undefined, unit: string, digits?: number) => fmt(v, unit, u, digits);
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="row"><dt>{tr(label)}</dt><dd className="num">{children}</dd></div>;
}

export function Block({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="border-t border-line py-5">
      <div className="mb-2.5 flex items-baseline justify-between gap-3"><h3 className="h">{tr(title)}</h3>{aside}</div>
      {children}
    </section>
  );
}

// ─── Provenance ───────────────────────────────────────────────────────────

const TONE: Record<DataStatus, string> = {
  LIVE: "text-good", RECENT: "text-accent", FORECAST: "text-accent-2", MODELLED: "text-accent-2", ESTIMATED: "text-warn",
  DELAYED: "text-warn", HISTORICAL: "text-soft", UNAVAILABLE: "text-bad", REFERENCE: "text-muted",
};
const WORD: Record<DataStatus, string> = {
  LIVE: "Live", RECENT: "Recent", FORECAST: "Forecast", MODELLED: "Modelled", ESTIMATED: "Estimated", DELAYED: "Delayed", HISTORICAL: "Historical", UNAVAILABLE: "Unavailable", REFERENCE: "Reference",
};
export function StatusBadge({ s }: { s: Pick<Provenance, "status" | "classification"> }) {
  // A climate projection must never read as a forecast.
  const word = s.classification === "PROJECTION" && s.status === "FORECAST" ? "Projection" : WORD[s.status];
  return <span className={`inline-flex items-center gap-1.5 font-medium ${TONE[s.status]}`}><span className="size-1.5 rounded-full bg-current" aria-hidden="true" />{tr(word)}</span>;
}

/** The line under every piece of data: what it is, who made it and when it was valid. */
export function Source({ s }: { s: Provenance }) {
  const now = useNow();
  const d: Dataset = DATASETS[s.dataset as DatasetId];
  return (
    <details className="group mt-2 text-[12px] text-muted">
      <summary className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded py-0.5 hover:text-soft">
        <StatusBadge s={s} /><span>{d.provider}</span>
        {s.observedAt && now > 0 && <span className="num">{ago(s.observedAt, now)}</span>}
        <span className="underline decoration-line-strong underline-offset-2 group-open:hidden">{tr("Details")}</span>
      </summary>
      <dl className="mt-1.5 rounded-md bg-deep px-3 py-1.5">
        <Row label="Dataset"><a className="link" href={d.url} target="_blank" rel="noreferrer">{tr(d.name)}</a></Row>
        {s.observedAt && <Row label="Valid at">{utcText(s.observedAt)}</Row>}
        {s.publishedAt && <Row label="Model run or issue">{utcText(s.publishedAt)}</Row>}
        <Row label="Retrieved">{utcText(s.retrievedAt)}{s.stale ? ` (${tr("provider down, showing the last copy")})` : ""}</Row>
        <Row label="Coverage">{tr(d.coverage)}</Row>
        <Row label="Resolution">{tr(d.spatial)}</Row>
        <Row label="Updates">{tr(d.updates)}</Row>
        <Row label="Licence">{tr(d.license)}</Row>
        <Row label="Credit">{d.attribution}</Row>
        {s.note && <p className="py-2 text-soft">{trAny(s.note)}.</p>}
      </dl>
    </details>
  );
}

// ─── States ───────────────────────────────────────────────────────────────

export function Async<T>({ of, children, height = 96 }: { of: Loadable<T>; children: (d: T) => ReactNode; height?: number }) {
  const t = useT();
  if (of.data) {
    return (
      <>
        {children(of.data)}
        {of.error && <p className="mt-1 text-[12px] text-warn">{tr("Could not refresh: {e}", { e: trAny(of.error) })}</p>}
      </>
    );
  }
  if (of.error) {
    return (
      <div role="alert" className="rounded-md border border-line-strong p-3 text-[13px] text-soft">
        <p>{trAny(of.error)}</p>
        <button className="btn mt-2" onClick={of.retry}>{t("retry")}</button>
      </div>
    );
  }
  return <div role="status" aria-label={t("loading")} className="breathe rounded-md bg-raised/60" style={{ height }} />;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-md border border-dashed border-line-strong p-3 text-[13px] text-soft">{typeof children === "string" ? tr(children) : children}</p>;
}
