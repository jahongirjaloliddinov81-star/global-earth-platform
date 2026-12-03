"use client";
import { BASEMAPS, OVERLAYS, set, setPrefs, toggleOverlay, useStore } from "@/lib/store";
import { useT, type Key } from "@/i18n";

const MAP_KEY: Partial<Record<string, Key>> = { satellite: "satelliteMap" };

export function MapMenu() {
  const t = useT();
  const projection = useStore((s) => s.projection);
  const basemap = useStore((s) => s.basemap);
  const overlays = useStore((s) => s.overlays);
  const p = useStore((s) => s.prefs.particles);
  const particles = (x: Partial<typeof p>) => setPrefs({ particles: { ...p, ...x } });
  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-1.5 text-[12.5px] text-muted">{t("view")}</legend>
        <div className="grid grid-cols-2 gap-1.5">
          <button className="btn" aria-pressed={projection === "globe"} onClick={() => set({ projection: "globe" })}>{t("globe")}</button>
          <button className="btn" aria-pressed={projection === "mercator"} onClick={() => set({ projection: "mercator" })}>{t("flat")}</button>
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-[12.5px] text-muted">{t("map")}</legend>
        <div className="grid grid-cols-2 gap-1.5">
          {BASEMAPS.map((b) => <button key={b} className="btn" aria-pressed={basemap === b} onClick={() => set({ basemap: b })}>{t(MAP_KEY[b] ?? (b as Key))}</button>)}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1 text-[12.5px] text-muted">{t("overlays")}</legend>
        {OVERLAYS.map((o) => (
          <label key={o} className="flex min-h-8 items-center gap-2.5 text-[13.5px]">
            <input type="checkbox" checked={overlays[o]} onChange={() => toggleOverlay(o)} />{t(o)}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend className="mb-1 text-[12.5px] text-muted">{t("particles")}</legend>
        <label className="flex min-h-8 items-center gap-2.5 text-[13.5px]"><input type="checkbox" checked={p.on} onChange={() => particles({ on: !p.on })} />{t("particles")}</label>
        {([["density", 0.3, 2, 0.1], ["speed", 0.3, 3, 0.1], ["trail", 4, 30, 1]] as const).map(([k, min, max, step]) => (
          <label key={k} className="flex items-center justify-between gap-3 text-[13px] text-soft">
            {t(k)}<input type="range" min={min} max={max} step={step} value={p[k]} disabled={!p.on} onChange={(e) => particles({ [k]: Number(e.target.value) })} className="w-36" />
          </label>
        ))}
      </fieldset>
    </div>
  );
}
