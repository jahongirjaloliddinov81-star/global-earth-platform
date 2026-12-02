"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";

interface Props {
  title: string;
  /** Time of each value in ms, ascending and evenly spaced. */
  times: number[];
  values: (number | null)[];
  format: (value: number) => string;
  formatTime: (time: number) => string;
  /** Short label for the time axis. */
  formatTick: (time: number) => string;
  kind?: "line" | "bars";
  /** Include zero in the value axis. Bars always do. */
  fromZero?: boolean;
  log?: boolean;
  /** Draws a marker, for example where the forecast begins. */
  now?: number;
}

const W = 320;
const H = 112;
const PAD = { left: 4, right: 4, top: 16, bottom: 18 };

/** One measured quantity over time. Gaps in the data stay gaps. */
export default function Chart({ title, times, values, format, formatTime, formatTick, kind = "line", fromZero, log, now }: Props) {
  const [active, setActive] = useState<number | null>(null);
  const usable = (v: number | null): v is number => v !== null && Number.isFinite(v) && (!log || v > 0);
  const known = values.filter(usable);
  if (!known.length) {
    return (
      <figure className="my-3">
        <figcaption className="text-sm">{title}</figcaption>
        <p className="text-sm text-muted">The source has no values here.</p>
      </figure>
    );
  }
  const scale = (v: number) => (log ? Math.log10(v) : v);
  let low = scale(Math.min(...known));
  let high = scale(Math.max(...known));
  if (kind === "bars" || fromZero) low = Math.min(low, 0);
  if (high === low) high = low + 1;

  const inner = W - PAD.left - PAD.right;
  const slot = inner / times.length;
  const x = (i: number) => PAD.left + slot * (i + 0.5);
  const y = (v: number) => PAD.top + (1 - (scale(v) - low) / (high - low)) * (H - PAD.top - PAD.bottom);

  let path = "";
  let pen = false;
  values.forEach((v, i) => {
    if (usable(v)) path += `${pen ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
    pen = usable(v);
  });

  const last = times.length - 1;
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const at = Math.floor((((e.clientX - box.left) / box.width) * W - PAD.left) / slot);
    setActive(Math.max(0, Math.min(last, at)));
  };
  const key = (e: KeyboardEvent) => {
    const move = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!move) return;
    e.preventDefault();
    setActive((a) => Math.max(0, Math.min(last, (a ?? (move > 0 ? -1 : last + 1)) + move)));
  };
  const nowX = now !== undefined && last > 0 ? x(((now - times[0]) / (times[last] - times[0])) * last) : null;
  const shown = active === null ? null : values[active];
  const range = `${format(Math.min(...known))} to ${format(Math.max(...known))}`;

  return (
    <figure className="my-3">
      <figcaption className="flex items-baseline justify-between gap-2 text-sm">
        <span>{title}</span>
        <span className="text-right text-xs text-muted" aria-live="polite">
          {active === null ? range : `${formatTime(times[active])}: ${shown === null ? "no value" : format(shown)}`}
        </span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}, ${range}. Use the arrow keys to read values.`}
        tabIndex={0} className="w-full touch-pan-y" onPointerMove={point} onPointerDown={point}
        onPointerLeave={() => setActive(null)} onBlur={() => setActive(null)} onKeyDown={key}
      >
        <line x1={PAD.left} x2={W - PAD.right} y1={H - PAD.bottom} y2={H - PAD.bottom} className="stroke-line" />
        {low < 0 && high > 0 && !log && (
          <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} className="stroke-line" />
        )}
        {nowX !== null && nowX > PAD.left && nowX < W - PAD.right && (
          <>
            <line x1={nowX} x2={nowX} y1={PAD.top} y2={H - PAD.bottom} strokeDasharray="2 3" className="stroke-muted" />
            <text x={nowX} y={PAD.top - 5} textAnchor="middle" className="fill-muted text-[9px]">now</text>
          </>
        )}
        {kind === "bars" ? (
          values.map((v, i) =>
            usable(v) && v > 0 ? (
              <rect
                key={times[i]} x={x(i) - Math.max(slot - 1, 0.8) / 2} width={Math.max(slot - 1, 0.8)} y={y(v)} height={H - PAD.bottom - y(v)}
                rx={Math.min(2, slot / 4)} className={i === active ? "fill-ink" : "fill-accent-2"}
              />
            ) : null,
          )
        ) : (
          <path d={path} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-accent" />
        )}
        {active !== null && (
          <>
            <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={H - PAD.bottom} className="stroke-muted/60" />
            {shown !== null && usable(shown) && kind === "line" && (
              <circle cx={x(active)} cy={y(shown)} r={4} strokeWidth={2} className="fill-accent stroke-panel" />
            )}
          </>
        )}
        {[0, 0.5, 1].map((t) => {
          const i = Math.round(last * t);
          return (
            <text key={t} x={PAD.left + inner * t} y={H - 5} textAnchor={t === 0 ? "start" : t === 1 ? "end" : "middle"} className="fill-muted text-[9.5px]">
              {formatTick(times[i])}
            </text>
          );
        })}
      </svg>
    </figure>
  );
}
