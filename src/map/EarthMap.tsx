"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { Map as MapLibreMap, setWorkerUrl, type GeoJSONSource, type MapMouseEvent, type RasterTileSource } from "maplibre-gl";
import { useEffect, useEffectEvent, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { EarthEvent } from "@/lib/events";
import { gibsTiles, windFieldsFor, type SurfaceLayer } from "@/lib/layers";
import { nightPolygons } from "@/lib/sun";
import { fieldTiles, registerFieldTiles } from "./field-tiles";
import { modelGrid } from "./grids";
import { WindParticles, type ParticleSettings } from "./particles";
import { BASE_LAYERS, LABEL_LAYERS, STYLE, type BaseId } from "./style";

export interface LatLon {
  lat: number;
  lon: number;
}

export interface Overlays {
  particles: boolean;
  labels: boolean;
  night: boolean;
  rivers: boolean;
  plates: boolean;
  quakes: boolean;
  events: boolean;
}

export interface EarthHandle {
  flyTo: (at: LatLon, zoom: number) => void;
  zoomBy: (amount: number) => void;
  resetNorth: () => void;
}

interface Props {
  ref: Ref<EarthHandle>;
  projection: "globe" | "mercator";
  base: BaseId;
  layer: SurfaceLayer | null;
  opacity: number;
  overlays: Overlays;
  particles: ParticleSettings;
  /** Model run, null until known. */
  run: string | null;
  hour: number;
  /** Picture date for satellite layers, YYYY-MM-DD. */
  date: string;
  /** Moment used for day and night, in ms. */
  time: number;
  auroraStamp: string;
  quakes: EarthEvent[];
  events: EarthEvent[];
  selected: LatLon | null;
  start: { at: LatLon; zoom: number };
  onSelect: (at: LatLon) => void;
  onEvent: (id: string) => void;
  onHover: (at: LatLon | null) => void;
  onMove: (at: LatLon, zoom: number) => void;
  /** Screen space covered by panels, so the Earth is centred in what is left. */
  padding: { top: number; right: number; bottom: number; left: number };
  /** Wind or layer data that could not be loaded; null when all is well. */
  onProblem: (message: string | null) => void;
}

const points = (events: EarthEvent[]): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features: events.map((e) => ({
    type: "Feature",
    properties: { id: e.id, level: e.level, magnitude: e.magnitude ?? 0, depthKm: e.depthKm ?? 0 },
    geometry: { type: "Point", coordinates: [e.lon, e.lat] },
  })),
});

export default function EarthMap({ ref, ...props }: Props) {
  const { projection, base, layer, opacity, overlays, run, hour, date, time, auroraStamp, quakes, events, selected } = props;
  const particleSettings = props.particles;
  const { top, right, bottom, left } = props.padding;
  const container = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const flowRef = useRef<WindParticles>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [unsupported, setUnsupported] = useState(false);

  const start = useEffectEvent(() => props.start);
  const select = useEffectEvent((at: LatLon) => props.onSelect(at));
  const openEvent = useEffectEvent((id: string) => props.onEvent(id));
  const hover = useEffectEvent((at: LatLon | null) => props.onHover(at));
  const moved = useEffectEvent((at: LatLon, zoom: number) => props.onMove(at, zoom));
  const problem = useEffectEvent((message: string | null) => props.onProblem(message));

  useImperativeHandle(ref, () => ({
    flyTo: ({ lat, lon }, zoom) => map?.flyTo({ center: [lon, lat], zoom, duration: 2200 }),
    zoomBy: (amount) => map?.easeTo({ zoom: map.getZoom() + amount, duration: 250 }),
    resetNorth: () => map?.easeTo({ bearing: 0, pitch: 0, duration: 500 }),
  }), [map]);

  useEffect(() => {
    setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
    registerFieldTiles();
    const { at, zoom } = start();
    let created: MapLibreMap;
    try {
      created = new MapLibreMap({
        container: container.current!,
        style: STYLE,
        center: [at.lon, at.lat],
        zoom,
        minZoom: 0.4,
        maxZoom: 13,
        maxPitch: 60,
        attributionControl: false,
      });
    } catch {
      // No WebGL: the rest of the app still works without the map.
      queueMicrotask(() => setUnsupported(true));
      return;
    }
    const flow = new WindParticles(created, canvas.current!);
    flowRef.current = flow;

    const hit = (e: MapMouseEvent) => {
      const layers = ["quakes", "events"].filter((id) => created.getLayer(id));
      return created.queryRenderedFeatures(e.point, { layers })[0]?.properties.id as string | undefined;
    };
    /** Null when the pointer is beside the globe. */
    const surfacePoint = (e: MapMouseEvent): LatLon | null => {
      const back = created.project(e.lngLat);
      const { lat, lng } = e.lngLat.wrap();
      return Math.hypot(back.x - e.point.x, back.y - e.point.y) < 3 ? { lat, lon: lng } : null;
    };
    created.on("click", (e) => {
      const id = hit(e);
      const at = surfacePoint(e);
      if (id) openEvent(id);
      else if (at) select(at);
    });
    created.on("mousemove", (e) => {
      created.getCanvas().style.cursor = hit(e) ? "pointer" : "";
      hover(surfacePoint(e));
    });
    created.on("mouseout", () => hover(null));
    created.on("moveend", () => {
      const { lat, lng } = created.getCenter().wrap();
      moved({ lat, lon: lng }, created.getZoom());
    });
    // "load" waits for every tile; the style is ready long before, so layers and data can start at once.
    created.once("style.load", () => setMap(created));

    return () => {
      flow.destroy();
      flowRef.current = null;
      setMap(null);
      created.remove();
    };
  }, []);

  useEffect(() => {
    map?.easeTo({ padding: { top, right, bottom, left }, duration: 400 });
  }, [map, top, right, bottom, left]);

  useEffect(() => {
    map?.setProjection({ type: projection });
  }, [map, projection]);

  useEffect(() => {
    if (!map) return;
    const shown = BASE_LAYERS[base];
    for (const id of new Set(Object.values(BASE_LAYERS).flat())) {
      map.setLayoutProperty(id, "visibility", shown.includes(id) ? "visible" : "none");
    }
    map.setPaintProperty("ground", "background-color", base === "political" ? "#16273f" : "#0e1b2d");
  }, [map, base]);

  useEffect(() => {
    if (!map) return;
    const show = (id: string, on: boolean) => map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
    for (const id of LABEL_LAYERS) show(id, overlays.labels);
    show("nightside", overlays.night);
    show("rivers", overlays.rivers);
    show("plates", overlays.plates);
    show("quakes", overlays.quakes);
    show("events", overlays.events);
  }, [map, overlays]);

  // The coloured layer: drawn from model numbers, or ready-made satellite tiles.
  useEffect(() => {
    if (!map) return;
    const ready = layer && (layer.type !== "field" || run);
    map.setLayoutProperty("surface", "visibility", ready ? "visible" : "none");
    if (!ready) return;
    const tiles =
      layer.type === "imagery" ? gibsTiles(layer, date) : fieldTiles(layer, layer.type === "aurora" ? auroraStamp : run!, hour);
    map.getSource<RasterTileSource>("surface")!.setTiles([tiles]);
  }, [map, layer, run, hour, date, auroraStamp]);

  useEffect(() => {
    map?.setPaintProperty("surface", "raster-opacity", opacity);
  }, [map, opacity]);

  const [uId, vId] = windFieldsFor(layer);
  useEffect(() => {
    const flow = flowRef.current;
    if (!map || !flow) return;
    if (!overlays.particles || !run) {
      flow.setWind(null);
      return;
    }
    let current = true;
    Promise.all([modelGrid(run, hour, uId), modelGrid(run, hour, vId)]).then(
      (wind) => {
        if (!current) return;
        flow.setWind(wind);
        problem(null);
      },
      (error: Error) => {
        if (!current) return;
        // Never keep showing the wind of another time under this one.
        flow.setWind(null);
        problem(`Wind data did not load: ${error.message}`);
      },
    );
    return () => {
      current = false;
    };
  }, [map, overlays.particles, run, hour, uId, vId]);

  useEffect(() => {
    if (map) flowRef.current?.setSettings(particleSettings);
  }, [map, particleSettings]);

  useEffect(() => {
    map?.getSource<GeoJSONSource>("nightside")!.setData(nightPolygons(time));
  }, [map, time]);
  useEffect(() => {
    map?.getSource<GeoJSONSource>("quakes")!.setData(points(quakes));
  }, [map, quakes]);
  useEffect(() => {
    map?.getSource<GeoJSONSource>("events")!.setData(points(events));
  }, [map, events]);
  useEffect(() => {
    map?.getSource<GeoJSONSource>("selected")!.setData({
      type: "FeatureCollection",
      features: selected
        ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [selected.lon, selected.lat] } }]
        : [],
    });
  }, [map, selected]);

  return (
    <div className="absolute inset-0">
      <div ref={container} className="size-full" />
      <canvas ref={canvas} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
      {unsupported && (
        <p className="absolute inset-x-6 top-1/3 mx-auto max-w-md text-center text-muted">
          This browser cannot draw the 3D Earth because WebGL is off or missing. You can still search for a place and read its data.
        </p>
      )}
    </div>
  );
}
