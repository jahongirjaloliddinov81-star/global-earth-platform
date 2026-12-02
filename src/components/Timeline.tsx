"use client";

import { Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { MAX_HOUR, STEP_HOURS } from "@/lib/fields";
import { formatTime, type Units } from "@/lib/units";

const SPEEDS = [[1400, "1×"], [800, "2×"], [400, "4×"]] as const;

/** Moves through the model's own time steps. There is nothing between two steps, so it never invents one. */
export default function Timeline({
  runTime, hour, nowHour, units, onHour,
}: { runTime: number; hour: number; nowHour: number; units: Units; onHour: (hour: number | null) => void }) {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(0);
  const step = useEffectEvent(() => onHour(hour + STEP_HOURS > MAX_HOUR ? nowHour : hour + STEP_HOURS));
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(step, SPEEDS[speed][0]);
    return () => clearInterval(timer);
  }, [playing, speed]);

  const valid = runTime + hour * 3_600_000;
  const days: number[] = [];
  for (let h = nowHour; h <= MAX_HOUR; h += STEP_HOURS) {
    const at = new Date(runTime + h * 3_600_000);
    const clock = units.clock === "utc" ? at.getUTCHours() : at.getHours();
    if (clock < STEP_HOURS && h > nowHour) days.push(h);
  }
  const button = "grid size-9 place-items-center rounded-md text-ink hover:bg-raised disabled:opacity-35";
  return (
    <div role="group" aria-label="Forecast time" className="flex items-center gap-1 sm:gap-2">
      <button type="button" className={button} aria-label="Previous step" disabled={hour <= nowHour} onClick={() => onHour(hour - STEP_HOURS)}><SkipBack aria-hidden className="size-4" /></button>
      <button type="button" className={`${button} bg-raised`} aria-label={playing ? "Pause" : "Play the forecast"} onClick={() => setPlaying(!playing)}>
        {playing ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}
      </button>
      <button type="button" className={button} aria-label="Next step" disabled={hour >= MAX_HOUR} onClick={() => onHour(hour + STEP_HOURS)}><SkipForward aria-hidden className="size-4" /></button>
      <button type="button" className="hidden h-9 rounded-md px-2 text-sm text-muted hover:bg-raised hover:text-ink sm:block" aria-label={`Playback speed ${SPEEDS[speed][1]}`} onClick={() => setSpeed((speed + 1) % SPEEDS.length)}>
        {SPEEDS[speed][1]}
      </button>
      <div className="relative min-w-0 flex-1">
        <input
          type="range" min={nowHour} max={MAX_HOUR} step={STEP_HOURS} value={hour} aria-label="Forecast time" aria-valuetext={formatTime(valid, units)}
          onChange={(e) => onHour(Number(e.target.value) === nowHour ? null : Number(e.target.value))} className="block w-full accent-accent"
        />
        <div aria-hidden className="relative mx-2 h-3.5 text-[10px] leading-none text-muted">
          {days.map((h) => (
            <span key={h} className="absolute -translate-x-1/2 pt-1 whitespace-nowrap" style={{ left: `${((h - nowHour) / (MAX_HOUR - nowHour)) * 100}%` }}>
              {new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", ...(units.clock === "utc" && { timeZone: "UTC" }) }).format(runTime + h * 3_600_000)}
            </span>
          ))}
        </div>
      </div>
      <p className="w-24 shrink-0 text-right text-sm leading-tight sm:w-32">
        {formatTime(valid, units)}
        <button type="button" className="block w-full text-right text-xs text-muted enabled:text-accent enabled:underline" disabled={hour === nowHour} onClick={() => onHour(null)}>
          {hour === nowHour ? "Nearest to now" : "Back to now"}
        </button>
      </p>
    </div>
  );
}
