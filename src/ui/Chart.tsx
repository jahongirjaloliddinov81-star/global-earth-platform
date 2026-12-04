"use client";
import { useEffect, useId, useRef, useState } from "react";
import { scaleLinear, scaleLog, scaleUtc } from "d3-scale";
import { area, line } from "d3-shape";
import { numText, tr, unitText } from "@/i18n/text";

/** Validated for the panel surface with the dataviz checker (lightness, chroma, colour-vision separation, contrast). */
export const SERIES = ["#2b99d9", "#cf7f1c", "#8f7be8", "#1f9e75"];
export const FAINT = "rgba(148,178,214,0.34)";

export type Datum = [x: number, y: number | null];
export interface Series { name: string; points: Datum[]; color?: string; kind?: "line" | "bar"; faint?: boolean; dashed?: boolean; width?: number }
export interface Band { name: string; points: [x: number, lo: number | null, hi: number | null][]; color?: string }

interface Props {
  title: string;
  unit: string;
  series: Series[];
  band?: Band;
  height?: number;
  /** Include zero in the domain. Always on for bars. */
  zero?: boolean;
  log?: boolean;
  /** Vertical marker, e.g. the current time. */
  at?: number | null;
  atLabel?: string;
  hline?: { y: number; label: string };
  xKind?: "time" | "linear";
  xFormat: (x: number) => string;
  tickFormat?: (x: number) => string;
  format?: (y: number) => string;
  domain?: [number, number];
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

const least = (a: number[]) => a.reduce((x, y) => Math.min(x, y));
const most = (a: number[]) => a.reduce((x, y) => Math.max(x, y));

export function Chart({ title: titleEn, unit: unitEn, series: given, band: bandEn, height = 150, zero, log, at, atLabel, hline, xKind = "time", xFormat, tickFormat, format, domain }: Props) {
  const title = tr(titleEn), unit = unitText(unitEn);
  const series = given.map((s) => ({ ...s, name: tr(s.name) })), band = bandEn && { ...bandEn, name: tr(bandEn.name) };
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const id = useId();
  const fy = format ?? ((v: number) => numText(v, 0, 1));
  const bars = series.filter((s) => s.kind === "bar");

  const xs = [...series.flatMap((s) => s.points.map((p) => p[0])), ...(band?.points.map((p) => p[0]) ?? [])];
  const ys = [...series.flatMap((s) => s.points.map((p) => p[1])), ...(band?.points.flatMap((p) => [p[1], p[2]]) ?? []), hline?.y]
    .filter((v): v is number => v != null && Number.isFinite(v) && (!log || v > 0));
  if (!xs.length || !ys.length) return <p className="py-6 text-[13px] text-muted">{tr("{title}: no values for this place or period.", { title })}</p>;

  const min = least(xs), max = most(xs);
  let lo = least(ys), hi = most(ys);
  if (zero || bars.length) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
  if (lo === hi) { hi += 1; if (!bars.length && !zero) lo -= 1; }
  if (domain) [lo, hi] = domain;

  const linear = scaleLinear().domain([lo, hi]);
  const logarithmic = scaleLog().domain([lo, hi]);
  if (!domain) { linear.nice(4); if (log) logarithmic.nice(); }
  const yTicks = log ? logarithmic.ticks().filter((v) => Math.abs(Math.log10(v) - Math.round(Math.log10(v))) < 1e-9) : linear.ticks(4);
  const left = 10 + 6.6 * most([1, ...yTicks.map((v) => fy(v).length)]);
  const M = { t: 10, r: 8, b: 22, l: left };
  const iw = Math.max(10, W - M.l - M.r), ih = height - M.t - M.b;
  const scaleY = (log ? logarithmic : linear).range([ih, 0]);
  const y = (v: number) => Number(scaleY(v));
  // Bars need half a slot of room at both ends.
  const n = bars[0]?.points.length ?? 0;
  const pad = n > 1 ? iw / n / 2 : 0;
  const time = scaleUtc().domain([min, max]).range([pad, iw - pad]);
  const num = scaleLinear().domain([min, max]).range([pad, iw - pad]);
  const px = (v: number) => Number(xKind === "time" ? time(v) : num(v));
  const ticks = (xKind === "time" ? time.ticks(Math.max(2, Math.floor(iw / 76))) : num.ticks(Math.max(2, Math.floor(iw / 60)))).map(Number);
  const barW = n ? Math.max(1, Math.min(24, iw / n - 2)) : 0;
  const color = (s: Series) => s.color ?? SERIES[series.indexOf(s) % SERIES.length];

  const path = line<Datum>().defined((p) => p[1] != null).x((p) => px(p[0])).y((p) => y(p[1]!));
  const bandPath = area<Band["points"][number]>().defined((p) => p[1] != null && p[2] != null).x((p) => px(p[0])).y0((p) => y(p[1]!)).y1((p) => y(p[2]!));

  const named = series.filter((s) => !s.faint);
  const axis = (named[0] ?? series[0]).points;
  const nearest = (mx: number) => {
    const t = Number(xKind === "time" ? time.invert(mx) : num.invert(mx));
    let a = 0, b = axis.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (axis[m][0] < t) a = m; else b = m; }
    return Math.abs(axis[a][0] - t) < Math.abs(axis[b][0] - t) ? a : b;
  };
  const hx = hover != null && axis[hover] ? axis[hover][0] : null;
  const valueAt = (pts: Datum[]) => (hx == null ? null : pts.find((p) => p[0] === hx)?.[1] ?? null);
  const bandAt = hx == null ? undefined : band?.points.find((p) => p[0] === hx);
  const move = (d: number) => setHover((h) => Math.max(0, Math.min(axis.length - 1, (h ?? (d > 0 ? -1 : axis.length)) + d)));

  return (
    <figure className="my-2">
      <figcaption className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 text-[12.5px] text-soft">
        <span>{title}{unit && <span className="text-muted"> ({unit})</span>}</span>
        {named.length + (band ? 1 : 0) > 1 && (
          <span className="flex flex-wrap gap-x-3 text-[11.5px] text-muted">
            {named.map((s) => <span key={s.name} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block w-3 rounded-sm" style={{ background: color(s), height: s.kind === "bar" ? 8 : 2 }} />{s.name}</span>)}
            {band && <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-2 w-3 rounded-sm" style={{ background: band.color ?? FAINT }} />{band.name}</span>}
          </span>
        )}
      </figcaption>
      <div ref={ref} className="relative" style={{ height }}>
        {W > 0 && (
          <svg
            width={W} height={height} role="img" aria-labelledby={`${id}-d`} tabIndex={0} className="block touch-pan-y rounded"
            onPointerMove={(e) => setHover(nearest(e.clientX - e.currentTarget.getBoundingClientRect().left - M.l))}
            onPointerLeave={() => setHover(null)} onBlur={() => setHover(null)}
            onKeyDown={(e) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d) { e.preventDefault(); move(d); } }}
          >
            <desc id={`${id}-d`}>{tr("{title}, {from} to {to}. Lowest {lo}, highest {hi} {unit}. Use the arrow keys to read values.", { title, from: xFormat(min), to: xFormat(max), lo: fy(least(ys)), hi: fy(most(ys)), unit })}</desc>
            <g transform={`translate(${M.l},${M.t})`}>
              {yTicks.map((v) => (
                <g key={v} transform={`translate(0,${y(v)})`}>
                  <line x2={iw} stroke="rgba(148,178,214,0.13)" />
                  <text x={-7} dy="0.32em" textAnchor="end" className="num fill-muted text-[10.5px]">{fy(v)}</text>
                </g>
              ))}
              {ticks.map((v) => <text key={v} x={px(v)} y={ih + 15} textAnchor="middle" className="num fill-muted text-[10.5px]">{(tickFormat ?? xFormat)(v)}</text>)}
              {band && <path d={bandPath(band.points) ?? ""} fill={band.color ?? FAINT} />}
              {hline && <g><line x2={iw} y1={y(hline.y)} y2={y(hline.y)} stroke="#f2b451" strokeDasharray="3 3" /><text x={iw} y={y(hline.y) - 4} textAnchor="end" className="fill-warn text-[10.5px]">{tr(hline.label)}</text></g>}
              {series.map((s) => s.kind === "bar"
                ? s.points.map(([a, b]) => b == null ? null : <rect key={a} x={px(a) - barW / 2} width={barW} y={Math.min(y(0), y(b))} height={Math.max(b ? 1 : 0, Math.abs(y(b) - y(0)))} rx={Math.min(2, barW / 3)} fill={color(s)} opacity={hx == null || hx === a ? 1 : 0.55} />)
                : <path key={s.name} d={path(s.points) ?? ""} fill="none" stroke={s.faint ? s.color ?? FAINT : color(s)} strokeWidth={s.width ?? (s.faint ? 1 : 2)} strokeDasharray={s.dashed ? "4 3" : undefined} strokeLinejoin="round" strokeLinecap="round" />)}
              {at != null && at >= min && at <= max && <g><line x1={px(at)} x2={px(at)} y2={ih} stroke="#f1f5f9" strokeOpacity={0.5} strokeDasharray="2 3" />{atLabel && <text x={px(at) + 4} y={8} className="fill-soft text-[10.5px]">{tr(atLabel)}</text>}</g>}
              {hx != null && <line x1={px(hx)} x2={px(hx)} y2={ih} stroke="#f1f5f9" strokeOpacity={0.35} />}
              {hx != null && named.map((s) => { const v = valueAt(s.points); return s.kind === "bar" || v == null ? null : <circle key={s.name} cx={px(hx)} cy={y(v)} r={4} fill={color(s)} stroke="#0c1726" strokeWidth={2} />; })}
            </g>
          </svg>
        )}
        {hx != null && (
          <div role="status" className="num pointer-events-none absolute top-0 z-10 min-w-28 rounded-md border border-line-strong bg-space px-2.5 py-1.5 text-[12px] shadow-lg" style={M.l + px(hx) > W / 2 ? { right: W - M.l - px(hx) + 10 } : { left: M.l + px(hx) + 10 }}>
            <p className="text-muted">{xFormat(hx)}</p>
            {named.map((s) => { const v = valueAt(s.points); return <p key={s.name} className="flex justify-between gap-3"><span className="text-soft">{named.length > 1 ? s.name : ""}</span><span>{v == null ? tr("no data") : `${fy(v)} ${unit}`}</span></p>; })}
            {band && bandAt?.[1] != null && bandAt[2] != null && <p className="flex justify-between gap-3"><span className="text-soft">{band.name}</span><span>{tr("{a} to {b}", { a: fy(bandAt[1]), b: fy(bandAt[2]) })}</span></p>}
          </div>
        )}
      </div>
      <details className="text-[11.5px] text-muted">
        <summary className="w-fit rounded hover:text-soft">{tr("Show as table")}</summary>
        <ChartTable series={named} unit={unit} xFormat={xFormat} fy={fy} />
      </details>
    </figure>
  );
}

function ChartTable({ series, unit, xFormat, fy }: { series: Series[]; unit: string; xFormat: (x: number) => string; fy: (y: number) => string }) {
  const rows = series[0]?.points ?? [];
  const step = Math.max(1, Math.ceil(rows.length / 200));
  return (
    <div className="num mt-1 max-h-56 overflow-auto rounded-md bg-deep">
      <table>
        <thead className="sticky top-0 bg-deep text-left"><tr><th className="px-2 py-1 font-medium">{tr("When")}</th>{series.map((s) => <th key={s.name} className="px-2 py-1 font-medium">{s.name}{unit && ` (${unit})`}</th>)}</tr></thead>
        <tbody>
          {rows.filter((_, i) => i % step === 0).map(([a], i) => (
            <tr key={a} className="border-t border-line"><td className="px-2 py-1">{xFormat(a)}</td>{series.map((s) => { const v = s.points[i * step]?.[1]; return <td key={s.name} className="px-2 py-1 text-soft">{v == null ? tr("no data") : fy(v)}</td>; })}</tr>
          ))}
        </tbody>
      </table>
      {step > 1 && <p className="p-2">{tr("One row in {n} is listed.", { n: step })}</p>}
    </div>
  );
}
