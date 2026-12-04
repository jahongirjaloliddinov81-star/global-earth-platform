"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { tr, trAny, unitText } from "@/i18n/text";
import { useStore } from "@/lib/store";
import { photoDown, resting } from "@/map/controller";
import { ANTARCTIC, PHOTO_CREDIT, PHOTO_ZOOM, photoAt, type Photo } from "@/map/imagery";

const SENTINEL: Photo = { metres: 10, date: "2016", source: "Sentinel-2 mosaic" };
const MARBLE: Photo = { metres: 500, date: "2004", source: "NASA Blue Marble" };
const DAILY: Photo = { metres: 375, date: null, source: "NASA VIIRS, one pass a day" };

/** What the picture of the ground really is at the centre of the view: its sharpness, age and maker. */
export function Ground() {
  const v = useSyncExternalStore(resting.subscribe, resting.get, () => null);
  const down = useSyncExternalStore(photoDown.subscribe, photoDown.get, () => null);
  const basemap = useStore((s) => s.basemap);
  const field = useStore((s) => s.field);
  const close = v !== null && v.zoom >= 10;
  const esri = v !== null && v.zoom >= PHOTO_ZOOM && basemap === "marble" && !down;
  const key = esri && close ? `${v.lat.toFixed(4)},${v.lon.toFixed(4)},${Math.round(v.zoom)}` : null;
  const [found, setFound] = useState<{ key: string; photo: Photo | null } | null>(null);

  useEffect(() => {
    if (!key) return;
    const [lat, lon, zoom] = key.split(",").map(Number);
    const stop = new AbortController();
    const wait = setTimeout(() => photoAt(lat, lon, zoom, stop.signal).then((photo) => setFound({ key, photo }), () => { if (!stop.signal.aborted) setFound({ key, photo: null }); }), 600);
    return () => { clearTimeout(wait); stop.abort(); };
  }, [key]);

  if (!v || (!close && !esri) || (basemap !== "marble" && basemap !== "satellite")) return null;
  const photo = basemap === "satellite" ? DAILY : down ? (v.lat < ANTARCTIC ? MARBLE : SENTINEL) : found?.key === key ? found.photo : null;
  const metresPerPixel = (40075016.7 * Math.cos((v.lat * Math.PI) / 180)) / (512 * 2 ** v.zoom);
  return (
    <section aria-label={tr("Image of the ground")} className="glass rounded-lg px-3 py-2 text-[12px] leading-snug text-muted">
      {!close ? null : photo ? <p className="text-soft"><strong className="num font-semibold text-ink">{photo.metres < 1 ? `${Math.round(photo.metres * 100)} ${unitText("cm")}` : `${Math.round(photo.metres)} ${unitText("m")}`}</strong> {tr("per pixel")}{photo.date && <span className="num">, {tr("taken {d}", { d: photo.date })}</span>}{photo.source && `, ${tr(photo.source)}`}</p>
        : <p>{found?.key === key ? tr("The age and sharpness of this photograph could not be found.") : tr("Checking this photograph…")}</p>}
      {close && photo && photo.metres > metresPerPixel * 4 && <p className="text-warn">{tr("Zoomed in past the detail of this image.")}</p>}
      {basemap === "marble" && down && <p className="text-warn">{tr("Close-up photographs are off: {why}.", { why: trAny(down) })}</p>}
      {field && v.zoom >= 10 && <p>{tr("The weather layer is too coarse to draw this close. Zoom out to see it.")}</p>}
      {esri && <p className="text-[10.5px]">{tr("Powered by")} <a className="underline" href="https://www.esri.com" target="_blank" rel="noreferrer">Esri</a>. {tr("Source: {a}", { a: PHOTO_CREDIT })}</p>}
    </section>
  );
}
