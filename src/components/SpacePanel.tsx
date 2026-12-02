"use client";

import type { Series, SpaceWeather } from "@/lib/space";
import { ago, formatTime, type Units } from "@/lib/units";
import { useJson } from "@/lib/use-data";
import Chart from "./Chart";
import { Facts, Heading, Provenance, Resource } from "./parts";

const ms = (s: Series) => s.time.map((t) => Date.parse(t));
const latest = (s: Series | null) => s?.value.findLast((v) => v !== null) ?? null;

/** Standard flare classes: A, B, C, M, X, each ten times stronger than the one before. */
export function flareClass(flux: number): string {
  // Round to the two digits shown before choosing the letter, so 9.97e-7 is C1.0 and not B10.0.
  const rounded = Number(flux.toPrecision(2));
  const index = Math.max(0, Math.min(4, Math.floor(Math.log10(rounded) + 8 + 1e-9)));
  return `${"ABCMX"[index]}${(rounded / 10 ** (index - 8)).toFixed(1)}`;
}

export default function SpacePanel({ units, now }: { units: Units; now: number }) {
  const state = useJson<SpaceWeather>("/api/space", 120_000);
  return (
    <Resource state={state} what="space weather">
      {(d) => {
        const axis = { formatTime: (t: number) => formatTime(t, units), formatTick: (t: number) => formatTime(t, units, "hour") };
        const speed = latest(d.speed);
        const bz = latest(d.bz);
        const kpNow = d.kp?.findLast((k) => k.observed) ?? null;
        const flux = latest(d.xray);
        const missing = [!d.scales && "storm scales", !d.kp && "Kp index", !d.speed && "solar wind", !d.bz && "magnetic field", !d.xray && "X-rays", !d.alerts && "alerts"].filter(Boolean);
        return (
          <>
            {missing.length > 0 && <p className="my-2 border-l-2 border-warn pl-3 text-sm">Not available right now: {missing.join(", ")}.</p>}
            {d.scales && (
              <>
                <Heading>NOAA storm scales, 0 to 5</Heading>
                <Facts items={[["Geomagnetic", `G${d.scales.geomagnetic}`], ["Radiation", `S${d.scales.radiation}`], ["Radio", `R${d.scales.radio}`], ["Updated", ago(d.scales.time, now)]]} />
              </>
            )}
            <Heading>Now</Heading>
            <Facts
              columns={1}
              items={[
                ["Kp index", kpNow ? kpNow.kp.toFixed(1) : "–"],
                ["Flare level", flux ? flareClass(flux) : "–"],
                ["Solar wind", speed ? `${Math.round(speed)} km/s` : "–"],
                ["Density", latest(d.density) !== null ? `${latest(d.density)!.toFixed(1)} /cm³` : "–"],
                ["Field Bz", bz !== null ? `${bz.toFixed(1)} nT` : "–"],
                ["Spacecraft", d.spacecraft ?? "–"],
              ]}
            />
            <p className="mt-1 text-xs text-muted">A strongly negative Bz lets more solar wind energy into the Earth&apos;s field. Solar wind is measured about 1.5 million km from Earth.</p>
            {d.kp && <Chart title="Kp index, observed then predicted" kind="bars" times={d.kp.map((k) => Date.parse(k.time))} values={d.kp.map((k) => k.kp)} now={now} format={(v) => v.toFixed(1)} {...axis} formatTick={(t) => formatTime(t, units, "day")} />}
            {d.speed && <Chart title="Solar wind speed, 24 hours" times={ms(d.speed)} values={d.speed.value} format={(v) => `${Math.round(v)} km/s`} {...axis} />}
            {d.bz && <Chart title="Magnetic field Bz, 24 hours" times={ms(d.bz)} values={d.bz.value} format={(v) => `${v.toFixed(1)} nT`} {...axis} />}
            {d.xray && <Chart title="Solar X-rays, 6 hours" log times={ms(d.xray)} values={d.xray.value} format={flareClass} {...axis} />}
            {d.alerts && d.alerts.length > 0 && (
              <>
                <Heading>Latest messages</Heading>
                {d.alerts.map((a) => (
                  <details key={a.id} className="border-b border-line/60 py-1.5 text-sm">
                    <summary>{a.text.match(/^(?:EXTENDED |CONTINUED )?(?:ALERT|WARNING|WATCH|SUMMARY): .*/m)?.[0] ?? a.text.split("\n")[0]}<span className="block pl-4 text-xs text-muted">{ago(a.issued, now)}</span></summary>
                    <pre className="mt-1 font-sans text-xs whitespace-pre-wrap text-muted">{a.text}</pre>
                  </details>
                ))}
              </>
            )}
            <div className="mt-4"><Provenance source="swpc">Received {ago(d.retrievedAt, now)}</Provenance></div>
          </>
        );
      }}
    </Resource>
  );
}
