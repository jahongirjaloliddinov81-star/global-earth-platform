import { cssRamp, RAMPS } from "@/lib/color";
import type { SurfaceLayer } from "@/lib/layers";
import { convert, type Units } from "@/lib/units";

const LEGENDS: Record<string, string> = {
  sst: "GHRSST_Sea_Surface_Temperature",
  seaice: "GHRSST_Sea_Ice_Concentration",
  snow: "MODIS_NDSI_Snow_Cover",
  landtemp: "MODIS_Land_Surface_Temp",
  vegetation: "MODIS_NDVI",
  aerosol: "MODIS_Combined_Value_Added_AOD",
};

export default function Legend({ layer, units }: { layer: SurfaceLayer; units: Units }) {
  if (layer.type === "imagery") {
    const file = LEGENDS[layer.id];
    return file ? (
      // NASA's own legend, unchanged: its colours belong to the picture.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={`https://gibs.earthdata.nasa.gov/legends/${file}_H.svg`} alt={`Colour scale for ${layer.name}`} className="h-auto w-full rounded-sm bg-white p-1" />
    ) : null;
  }
  const ramp = RAMPS[layer.ramp];
  const label = (v: number) => Number(convert(layer.quantity, v, units).value.toFixed(layer.quantity === "rain" ? 2 : 0));
  const last = ramp.length - 1;
  const unit = `${convert(layer.quantity, 0, units).unit}${layer.quantity === "rain" ? "/h" : ""}`;
  return (
    <div role="img" aria-label={`${layer.name} colour scale from ${label(ramp[0][0])} to ${label(ramp[last][0])} ${unit}`}>
      <div className="h-2.5 rounded-sm border border-line" style={{ background: cssRamp(ramp) }} />
      <div className="relative mt-1 h-4 text-[11px] text-muted">
        {ramp.map(([v], i) => (
          <span key={v} className="absolute" style={{ left: `${(i / last) * 100}%`, transform: `translateX(-${(i / last) * 100}%)` }}>{label(v)}</span>
        ))}
      </div>
      <p className="text-xs text-muted">{unit}</p>
    </div>
  );
}
