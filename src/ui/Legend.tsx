"use client";
import { useSyncExternalStore } from "react";
import { DATASETS } from "@/lib/datasets";
import { FIELD, hexToRgba } from "@/lib/fields";
import { uvToCurrent, uvToWind } from "@/lib/geo";
import { compassText, coordText, numText, tr, trAny, unitText } from "@/i18n/text";
import { set, useStore } from "@/lib/store";
import { convert } from "@/lib/units";
import { cursor, fieldStatus, tileTrouble } from "@/map/controller";
import { useT } from "@/i18n";
import { ago, StatusBadge, useFmt, useNow, utcText } from "./bits";

/** Coordinates under the pointer, with the layer's value there. */
export function Readout() {
  const c = useSyncExternalStore(cursor.subscribe, cursor.get, () => null);
  const field = useStore((s) => s.field);
  const f = useFmt();
  if (!c) return null;
  const def = field ? FIELD[field] : undefined;
  let value = "";
  if (def && c.value) {
    const [a, b] = c.value;
    if (b === undefined) value = f(a, def.unit);
    else if (def.flow === "current") { const v = uvToCurrent(a, b); value = tr("{v} toward {d}", { v: f(v.speed, def.unit, 2), d: compassText(v.toward) }); }
    else { const v = uvToWind(a, b); value = tr("{v} from {d}", { v: f(v.speed, def.unit), d: compassText(v.from) }); }
  }
  return <p className="num whitespace-nowrap text-[12.5px] text-soft [text-shadow:0_1px_3px_#050914]">{coordText(c.lat, c.lon, 2)}{value && <strong className="ml-2 font-semibold text-ink">{value}</strong>}</p>;
}

export function Legend() {
  const t = useT();
  const now = useNow();
  const st = useSyncExternalStore(fieldStatus.subscribe, fieldStatus.get, fieldStatus.get);
  const trouble = useSyncExternalStore(tileTrouble.subscribe, tileTrouble.get, () => null);
  const field = useStore((s) => s.field);
  const opacity = useStore((s) => s.fieldOpacity);
  const units = useStore((s) => s.prefs.units);
  const def = field ? FIELD[field] : undefined;
  if (!def) return trouble ? <p role="status" className="glass rounded-lg px-3 py-2 text-[12.5px] text-warn">{tr("Some map tiles did not load ({a}).", { a: trouble })}</p> : null;

  const p = def.palette;
  const lo = p[0][0], hi = p[p.length - 1][0];
  const rgba = (h: string) => { const [r, g, b, a] = hexToRgba(h); return `rgba(${r},${g},${b},${a / 255})`; };
  const gradient = `linear-gradient(90deg, ${p.map(([v, c]) => `${rgba(c)} ${((v - lo) / (hi - lo)) * 100}%`).join(", ")})`;
  // Label real stops, skipping any that would collide.
  const marks: number[] = [];
  for (const [v] of p) if (!marks.length || (v - marks[marks.length - 1]) / (hi - lo) > 0.13) marks.push(v);
  const label = (v: number) => { const [x] = convert(v, def.unit, units); return Math.abs(x) >= 10 || Number.isInteger(x) ? numText(x) : numText(x, 0, Math.abs(x) < 1 ? 2 : 1); };
  const s = st.header?.source;

  return (
    <section aria-label={tr(def.label)} className="glass relative overflow-hidden rounded-lg px-3 pb-2 pt-2.5">
      {st.loading && <span aria-hidden="true" className="absolute inset-x-0 top-0 h-0.5 overflow-hidden"><span className="sweep block h-full w-1/4 bg-accent" /></span>}
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[13.5px] font-semibold">{tr(def.label)} <span className="font-normal text-muted">{unitText(convert(1, def.unit, units)[1])}</span></h2>
        <button className="rounded text-[12px] text-muted hover:text-ink" onClick={() => set({ field: null })}>{t("noLayer")}</button>
      </div>
      <div className="mt-1.5 h-2.5 rounded-sm bg-[#22354f]"><div className="h-full rounded-sm" style={{ backgroundImage: gradient }} /></div>
      <div className="num relative mt-0.5 h-4 text-[10.5px] text-muted" aria-hidden="true">
        {marks.map((v, i) => <span key={v} className={`absolute ${i === 0 ? "" : (v - lo) / (hi - lo) > 0.97 ? "-translate-x-full" : "-translate-x-1/2"}`} style={{ left: `${((v - lo) / (hi - lo)) * 100}%` }}>{label(v)}</span>)}
      </div>
      <div role="status" className="mt-0.5 text-[12px] text-muted">
        {st.error ? <p className="text-bad">{trAny(st.error)}</p>
          : s ? <p className="flex flex-wrap gap-x-2"><StatusBadge s={s} /><span>{DATASETS[def.dataset].provider}</span>{s.observedAt && <span className="num" title={utcText(s.observedAt)}>{tr("valid {t}", { t: now ? ago(s.observedAt, now) : "" })}</span>}</p>
            : <p>{t("loading")}</p>}
      </div>
      <label className="mt-0.5 flex items-center gap-2 text-[12px] text-muted max-sm:hidden">{t("opacity")}<input type="range" min={0.2} max={1} step={0.02} value={opacity} onChange={(e) => set({ fieldOpacity: Number(e.target.value) })} className="w-full" /></label>
    </section>
  );
}
