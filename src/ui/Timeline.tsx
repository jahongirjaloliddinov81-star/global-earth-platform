"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { FIELD, FIELD_START } from "@/lib/fields";
import { GIBS_BY_ID, gibsDate } from "@/lib/gibs";
import { clampTime, set, useStore } from "@/lib/store";
import { fieldStatus } from "@/map/controller";
import { useT } from "@/i18n";
import { dateText, tr } from "@/i18n/text";
import { Icon } from "./Icon";
import { useNow } from "./bits";

const H = 3600_000, D = 24 * H;

export interface Range { start: number; end: number; step: number; daily: boolean; first: number }

/** The track follows the clock of whatever is on the map: 3-hourly model steps, daily products, or hourly sunlight. */
export function trackFor(fieldId: string | null, gibsId: string | null, time: number | null, now: number): Range {
  const def = fieldId ? FIELD[fieldId] : undefined;
  const image = gibsId ? GIBS_BY_ID[gibsId] : undefined;
  const daily = image !== undefined || ["currents", "sst", "sstanom"].includes(def?.dataset ?? "");
  const first = Date.parse(image?.from ?? (def && FIELD_START[def.dataset]) ?? "2003-01-01");
  const step = daily ? D : def && def.dataset !== "aurora" ? 3 * H : H;
  const floor = (t: number) => Math.floor(t / step) * step;
  const before = daily ? 45 * D : step === 3 * H ? 2 * D : D;
  const after = daily ? 0 : def?.dataset === "waves" ? 5 * D : step === 3 * H ? 10 * D : D;
  let start = floor(now - before), end = floor(now + after);
  // A date outside the usual window gets its own window around it.
  if (time != null && (time < start || time > end)) {
    const half = daily ? 22 * D : step === 3 * H ? 5 * D : D;
    start = floor(time - half);
    end = Math.min(end, floor(time + half));
  }
  return { start: Math.max(start, first), end, step, daily, first };
}

export function Timeline() {
  const t = useT();
  const now = useNow();
  const time = useStore((s) => s.time);
  const field = useStore((s) => s.field);
  const gibs = useStore((s) => s.gibs);
  const clock = useStore((s) => s.prefs.clock);
  const status = useSyncExternalStore(fieldStatus.subscribe, fieldStatus.get, fieldStatus.get);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const r = trackFor(field, gibs, time, now || 1);
  const value = Math.max(r.start, Math.min(r.end, time ?? now));
  const go = (v: number) => set({ time: clampTime(v, Date.now()) });

  // Advance only after the previous frame has arrived, so playback never shows a time it has not loaded.
  useEffect(() => {
    if (!playing || status.loading) return;
    const id = setTimeout(() => {
      if (status.error || value + r.step > r.end) setPlaying(false);
      else go(Math.round((value + r.step) / r.step) * r.step);
    }, 900 / speed);
    return () => clearTimeout(id);
  }, [playing, value, speed, status.loading, status.error, r.step, r.end]);

  if (!now) return <div className="h-[86px]" />;
  const tz = clock === "utc" ? "UTC" : undefined;
  const text = dateText(value, r.daily
    ? { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }
    : { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: tz, timeZoneName: "short" });
  const mode = time == null ? t("now") : time > now ? tr("Forecast") : tr("Past");
  const image = gibs ? GIBS_BY_ID[gibs] : undefined;
  const nowAt = ((now - r.start) / (r.end - r.start)) * 100;
  const ticks = Array.from({ length: Math.floor((r.end - r.start) / D) + 1 }, (_, i) => Math.ceil(r.start / D) * D + i * D).filter((d) => d <= r.end);
  const every = Math.ceil(ticks.length / 9);

  return (
    <section aria-label={tr("Timeline")} className="glass rounded-lg px-3 pb-2 pt-2.5">
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
        <button className="icon-btn" aria-label={t("back")} disabled={value - r.step < r.start} onClick={() => { setPlaying(false); go(value - r.step); }}><Icon name="back" /></button>
        <button className="icon-btn bg-raised" aria-label={playing ? t("pause") : t("play")} onClick={() => { if (!playing && value + r.step > r.end) go(r.start); setPlaying(!playing); }}><Icon name={playing ? "pause" : "play"} fill={!playing} /></button>
        <button className="icon-btn" aria-label={t("forward")} disabled={value + r.step > r.end} onClick={() => { setPlaying(false); go(value + r.step); }}><Icon name="forward" /></button>
        <p className="num ml-1.5 mr-auto text-[13.5px]" aria-live="off">
          <span className={time == null ? "text-good" : time > now ? "text-accent-2" : "text-soft"}>{mode}</span>
          <span className="ml-2">{text}</span>
          {image && <span className="ml-2 text-[12px] text-muted">{tr("image of {d}", { d: gibsDate(image, time == null ? null : new Date(time).toISOString().slice(0, 10), now) })}</span>}
        </p>
        <label className="text-[12px] text-muted max-sm:hidden">{t("speed")}{" "}
          <select className="field ml-1 min-h-8" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>{[0.5, 1, 2, 4].map((s) => <option key={s} value={s}>{s}×</option>)}</select>
        </label>
        <input type="date" aria-label={tr("Go to date")} className="field min-h-8 w-[136px]" min={new Date(r.first).toISOString().slice(0, 10)} max={new Date(now + (r.daily ? 0 : 10 * D)).toISOString().slice(0, 10)} value={new Date(value).toISOString().slice(0, 10)}
          onChange={(e) => { const d = Date.parse(`${e.target.value}T12:00:00Z`); if (Number.isFinite(d) && d >= r.first) { setPlaying(false); go(d); } }} />
        <button className="btn min-h-8" data-on={time == null} onClick={() => { setPlaying(false); set({ time: null }); }}>{t("now")}</button>
      </div>
      <div className="relative mt-1">
        {nowAt > 0 && nowAt < 100 && <span aria-hidden="true" className="pointer-events-none absolute top-0 h-5 w-px bg-good/80" style={{ left: `calc(8px + (100% - 16px) * ${nowAt / 100})` }} />}
        <input type="range" className="block w-full" aria-label={tr("Time")} aria-valuetext={text} min={r.start} max={r.end} step={r.step} value={Math.round((value - r.start) / r.step) * r.step + r.start} onChange={(e) => { setPlaying(false); go(Number(e.target.value)); }} />
        <div className="num relative h-4 text-[10.5px] text-muted max-sm:hidden" aria-hidden="true">
          {ticks.filter((_, i) => i % every === 0).map((d) => <span key={d} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `calc(8px + (100% - 16px) * ${(d - r.start) / (r.end - r.start)})` }}>{dateText(d, { day: "numeric", month: "short", timeZone: "UTC" })}</span>)}
        </div>
      </div>
    </section>
  );
}
