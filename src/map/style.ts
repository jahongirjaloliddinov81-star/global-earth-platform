import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";
import { GIBS_BY_ID, gibsDate, gibsTiles } from "@/lib/gibs";
import type { Basemap, State } from "@/lib/store";
import { ANTARCTIC, PHOTO_CREDIT, PHOTO_TILES, PHOTO_ZOOM } from "./imagery";

const EMPTY = { type: "FeatureCollection" as const, features: [] };
const FONT = ["Noto Sans Regular"];
const halo = { "text-halo-color": "rgba(4,9,20,0.85)", "text-halo-width": 1.3, "text-halo-blur": 0.4 };
const zoomed = (...stops: number[]) => ["interpolate", ["linear"], ["zoom"], ...stops] as ExpressionSpecification;

/** Land tints for the political map: seven colours, so no two neighbours match (Natural Earth MAPCOLOR7). */
const POLITICAL = ["#2f4b6e", "#3c6a66", "#6a5b3c", "#55446f", "#2c5f7c", "#6d4552", "#4d6a44"];
const BOUNDARY = { divergent: "#e2685a", transform: "#d8b04c", subduction: "#5fb0ef", convergent: "#b48cf0" };
export const PLATE_COLORS = BOUNDARY;

export const EVENT_COLORS: Record<string, string> = {
  earthquake: "#e2a13c", volcano: "#e0603f", wildfire: "#f07b3a", flood: "#4aa3e8", cyclone: "#a98bf0", storm: "#8fa8f5",
  drought: "#c9a36a", landslide: "#a88467", ice: "#a9dcef", dust: "#d1bd85", temperature: "#e37fa3", tsunami: "#3fc0c8", other: "#94a3b8",
};
/** Depth colours in the shallow / intermediate / deep classes seismologists use (70 km and 300 km). */
export const DEPTH_COLORS = { shallow: "#f0b04a", intermediate: "#5fc08f", deep: "#6fa0f5" };

const raster = (tiles: string, maxzoom: number, attribution: string, tileSize = 256) => ({ type: "raster" as const, tiles: [tiles], tileSize, maxzoom, attribution });
const geojson = (data: string | typeof EMPTY, attribution?: string) => ({ type: "geojson" as const, data, attribution });
const GIBS_CREDIT = "Imagery: NASA EOSDIS GIBS";
const PHOTOS = `Powered by <a href="https://www.esri.com">Esri</a>. Source: ${PHOTO_CREDIT}`;
const NE_CREDIT = "Made with Natural Earth";

const ROAD = ["match", ["get", "class"], ["motorway", "trunk"], 3, ["primary", "secondary"], 2, ["tertiary", "minor", "service"], 1, 0] as unknown as ExpressionSpecification;

export function buildStyle(): StyleSpecification {
  const layers: LayerSpecification[] = [
    { id: "space", type: "background", paint: { "background-color": "#06101f" } },
    { id: "base-marble", type: "raster", source: "marble", paint: { "raster-saturation": 0.08, "raster-contrast": 0.08, "raster-fade-duration": 200 } },
    // Sentinel-2 is the stand-in for photographs. Its server is slow, so it is asked only when they are missing.
    { id: "base-sentinel", type: "raster", source: "sentinel", minzoom: 6, paint: { "raster-opacity": zoomed(6, 0, 8, 1) } },
    ...(PHOTO_TILES ? [{ id: "base-photo", type: "raster", source: "photo", minzoom: PHOTO_ZOOM, paint: { "raster-opacity": zoomed(PHOTO_ZOOM, 0, PHOTO_ZOOM + 1.2, 1), "raster-fade-duration": 200 } } as LayerSpecification] : []),
    { id: "base-satellite", type: "raster", source: "satellite", layout: { visibility: "none" } },
    { id: "base-night", type: "raster", source: "night", layout: { visibility: "none" } },
    { id: "base-topographic", type: "raster", source: "topographic", layout: { visibility: "none" } },
    { id: "base-physical", type: "raster", source: "physical", layout: { visibility: "none" }, paint: { "raster-brightness-max": 0.86 } },
    { id: "base-relief", type: "color-relief", source: "dem", layout: { visibility: "none" }, paint: { "color-relief-color": ["interpolate", ["linear"], ["elevation"], -8000, "#081a33", -4000, "#0d2c50", -1000, "#16507a", -100, "#2f7fa3", -1, "#6cb0c0", 0, "#41614a", 300, "#6d7f52", 1000, "#a3935f", 2000, "#9a7350", 3500, "#8d7f7b", 5000, "#d9dde3", 7000, "#ffffff"] } } as LayerSpecification,
    { id: "base-hillshade", type: "hillshade", source: "dem", layout: { visibility: "none" }, paint: { "hillshade-shadow-color": "#050b16", "hillshade-highlight-color": "#e8eef5", "hillshade-exaggeration": 0.45 } },
    { id: "base-political", type: "fill", source: "countries", layout: { visibility: "none" }, paint: { "fill-color": ["match", ["get", "color"], ...POLITICAL.flatMap((c, i) => [i + 1, c]), "#33475f"] as unknown as ExpressionSpecification } },
    { id: "base-scientific", type: "fill", source: "countries", layout: { visibility: "none" }, paint: { "fill-color": "#14233a" } },
    { id: "gibs", type: "raster", source: "gibs", layout: { visibility: "none" }, paint: { "raster-fade-duration": 200 } },
    { id: "anchor-field", type: "background", layout: { visibility: "none" } },

    // Mapped roads help while the photograph is too coarse to show them, then step back.
    { id: "roads", type: "line", source: "osm", "source-layer": "transportation", minzoom: 9, filter: ["all", [">=", ROAD, ["step", ["zoom"], 3, 11, 2, 13, 1]], ["!=", ["get", "brunnel"], "tunnel"]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["match", ["get", "class"], ["motorway", "trunk"], "#ffdf9e", "#ffffff"], "line-opacity": zoomed(9, 0, 10.5, 0.5, 14, 0.4, 17, 0.12), "line-width": ["interpolate", ["exponential", 1.5], ["zoom"], 9, ["*", ROAD, 0.35], 16, ["*", ROAD, 1.6]] } },

    { id: "lakes", type: "fill", source: "lakes", layout: { visibility: "none" }, paint: { "fill-color": "#3d8fd1", "fill-opacity": 0.55 } },
    { id: "rivers", type: "line", source: "rivers", layout: { visibility: "none", "line-cap": "round" }, paint: { "line-color": "#62b4f2", "line-opacity": 0.9, "line-width": ["interpolate", ["linear"], ["zoom"], 0, ["max", 0.3, ["-", 1.3, ["*", 0.13, ["get", "rank"]]]], 8, ["max", 1, ["-", 4, ["*", 0.3, ["get", "rank"]]]]] } },
    { id: "glaciers", type: "fill", source: "glaciers", layout: { visibility: "none" }, paint: { "fill-color": "#dff3ff", "fill-opacity": 0.55, "fill-outline-color": "#9fd8f5" } },
    { id: "graticule", type: "line", source: "graticule", layout: { visibility: "none" }, paint: { "line-color": "#9fc3e6", "line-opacity": ["case", ["get", "major"], 0.5, 0.18], "line-width": 0.7 } },
    { id: "admin1", type: "line", source: "admin1", minzoom: 3, maxzoom: 5, paint: { "line-color": "#dbe8f7", "line-opacity": zoomed(3, 0, 4.5, 0.28), "line-width": 0.7, "line-dasharray": [3, 2] } },
    { id: "borders", type: "line", source: "countries", maxzoom: 5, paint: { "line-color": "#e3eefb", "line-opacity": zoomed(0, 0.34, 5, 0.6), "line-width": zoomed(0, 0.5, 6, 1.2) } },
    // Natural Earth's lines are kilometres off up close; OpenStreetMap's follow the real border.
    { id: "borders-close", type: "line", source: "osm", "source-layer": "boundary", minzoom: 5, filter: ["all", ["<=", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]], layout: { "line-join": "round" }, paint: { "line-color": "#e3eefb", "line-opacity": ["case", ["==", ["get", "admin_level"], 2], 0.6, 0.28], "line-width": ["case", ["==", ["get", "admin_level"], 2], 1.5, 0.8] } },
    { id: "shape-fill", type: "fill", source: "shape", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#38bdf8", "fill-opacity": 0.1 } },
    { id: "shape-line", type: "line", source: "shape", layout: { "line-join": "round" }, paint: { "line-color": "#38bdf8", "line-width": zoomed(0, 1.4, 8, 2.6) } },
    { id: "plates", type: "line", source: "plates", layout: { visibility: "none", "line-join": "round" }, paint: { "line-color": ["match", ["get", "kind"], ...Object.entries(BOUNDARY).flat(), "#fff"] as unknown as ExpressionSpecification, "line-width": zoomed(0, 1.2, 6, 3) } },
    { id: "isobars", type: "line", source: "isobars", paint: { "line-color": "#f4f8fd", "line-opacity": ["case", ["get", "major"], 0.95, 0.5], "line-width": ["case", ["get", "major"], 1.5, 0.8] } },
    { id: "isobar-labels", type: "symbol", source: "isobars", minzoom: 2, layout: { "symbol-placement": "line", "symbol-spacing": 320, "text-field": ["to-string", ["get", "value"]], "text-font": FONT, "text-size": 10.5 }, paint: { "text-color": "#f4f8fd", ...halo } },
    { id: "anchor-particles", type: "background", layout: { visibility: "none" } },

    // OpenMapTiles writes 5 m when nobody has mapped a height. Those stay flat: the photograph is truer than a guessed box.
    { id: "buildings", type: "fill-extrusion", source: "osm", "source-layer": "building", minzoom: 14, layout: { visibility: "none" }, filter: ["all", [">", ["coalesce", ["get", "render_height"], 0], 5], ["!=", ["get", "hide_3d"], true]], paint: { "fill-extrusion-color": ["interpolate", ["linear"], ["get", "render_height"], 5, "#cbc6bc", 60, "#b9bcc0", 250, "#a4b0bd"], "fill-extrusion-height": ["interpolate", ["linear"], ["zoom"], 14, 0, 14.6, ["get", "render_height"]], "fill-extrusion-base": ["interpolate", ["linear"], ["zoom"], 14, 0, 14.6, ["coalesce", ["get", "render_min_height"], 0]], "fill-extrusion-vertical-gradient": true } },

    { id: "fires", type: "circle", source: "fires", layout: { visibility: "none" }, paint: { "circle-color": ["interpolate", ["linear"], ["get", "frp"], 5, "#f2a541", 60, "#f0653a", 300, "#ffe0c2"], "circle-radius": ["interpolate", ["linear"], ["zoom"], 0, ["interpolate", ["linear"], ["get", "frp"], 5, 0.8, 300, 2.4], 8, ["interpolate", ["linear"], ["get", "frp"], 5, 3, 300, 9]], "circle-opacity": 0.85 } },
    { id: "track", type: "line", source: "track", paint: { "line-color": "#f1f5f9", "line-width": 1.6, "line-dasharray": [2, 1.5] } },
    { id: "volcanoes", type: "symbol", source: "volcanoes", layout: { visibility: "none", "icon-image": ["case", ["get", "alert"], "volcano-alert", "volcano"], "icon-size": zoomed(0, 0.55, 6, 1), "icon-allow-overlap": true, "symbol-sort-key": ["case", ["get", "alert"], 1, 0] } },
    { id: "quakes", type: "circle", source: "quakes", layout: { visibility: "none", "circle-sort-key": ["get", "mag"] }, paint: { "circle-color": ["step", ["get", "depth"], DEPTH_COLORS.shallow, 70, DEPTH_COLORS.intermediate, 300, DEPTH_COLORS.deep], "circle-opacity": 0.45, "circle-stroke-width": 1.2, "circle-stroke-color": ["step", ["get", "depth"], DEPTH_COLORS.shallow, 70, DEPTH_COLORS.intermediate, 300, DEPTH_COLORS.deep], "circle-radius": ["interpolate", ["exponential", 1.7], ["get", "mag"], 1, 2, 4.5, 4.5, 6, 10, 8, 28] } },
    { id: "events", type: "circle", source: "events", layout: { visibility: "none" }, paint: { "circle-color": ["get", "color"], "circle-radius": ["match", ["get", "alert"], "red", 8, "orange", 6.5, 4.5], "circle-stroke-width": ["match", ["get", "alert"], "red", 2.5, "orange", 2, 1], "circle-stroke-color": ["match", ["get", "alert"], "red", "#ff5d5d", "orange", "#ffb454", "rgba(5,9,20,0.8)"] } },
    { id: "pin", type: "circle", source: "pin", paint: { "circle-radius": 5, "circle-color": "#38bdf8", "circle-stroke-width": 2, "circle-stroke-color": "#f1f5f9" } },
    { id: "pin-ring", type: "circle", source: "pin", paint: { "circle-radius": 14, "circle-color": "rgba(0,0,0,0)", "circle-stroke-width": 1.2, "circle-stroke-color": "#38bdf8", "circle-stroke-opacity": 0.8 } },

    { id: "label-centres", type: "symbol", source: "centres", layout: { "text-field": ["concat", ["get", "kind"], "\n", ["to-string", ["get", "value"]]], "text-font": FONT, "text-size": 15, "text-line-height": 1 }, paint: { "text-color": ["match", ["get", "kind"], "H", "#ffcf8a", "#a9d4ff"], ...halo } },
    { id: "label-features", type: "symbol", source: "feature-labels", filter: ["<=", ["get", "rank"], ["step", ["zoom"], 0, 2, 2, 3, 3, 4, 4, 5, 6, 6.5, 12]], layout: { "text-field": ["get", "name"], "text-font": FONT, "text-size": ["match", ["get", "type"], "ocean", 13, "sea", 11, 10.5], "text-letter-spacing": ["case", ["get", "water"], 0.12, 0.04], "text-max-width": 7, "symbol-sort-key": ["get", "rank"], "text-padding": 6 }, paint: { "text-color": ["case", ["get", "water"], "#9ccbf0", "#e0d3b4"], "text-opacity": 0.9, ...halo } },
    { id: "label-roads", type: "symbol", source: "osm", "source-layer": "transportation_name", minzoom: 13.5, layout: { "symbol-placement": "line", "symbol-spacing": 380, "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"], ["get", "ref"]], "text-font": FONT, "text-size": zoomed(13.5, 10, 18, 13) }, paint: { "text-color": "#f1f5f9", ...halo } },
    { id: "label-poi", type: "symbol", source: "osm", "source-layer": "poi", minzoom: 15, filter: ["all", ["has", "name"], ["<=", ["get", "rank"], ["step", ["zoom"], 6, 16, 14, 17, 40, 18, 9999]]], layout: { "text-field": ["coalesce", ["get", "name:latin"], ["get", "name"]], "text-font": FONT, "text-size": 11, "text-max-width": 9, "symbol-sort-key": ["get", "rank"], "text-padding": 4 }, paint: { "text-color": "#ffe2ae", ...halo } },
    { id: "label-places", type: "symbol", source: "osm", "source-layer": "place", minzoom: 3.5, filter: ["match", ["get", "class"], ["city", "town", "village"], true, false], layout: { "text-field": ["coalesce", ["get", "name:en"], ["get", "name"]], "text-font": FONT, "text-size": ["interpolate", ["linear"], ["zoom"], 4, ["case", ["==", ["get", "capital"], 2], 12, 10.5], 12, ["match", ["get", "class"], "city", 17, "town", 14, 12]], "symbol-sort-key": ["get", "rank"], "text-padding": 5, "text-max-width": 8 }, paint: { "text-color": "#f1f5f9", ...halo } },
    { id: "label-countries", type: "symbol", source: "country-labels", maxzoom: 7, filter: ["<=", ["get", "rank"], ["step", ["zoom"], 2, 1.5, 3, 3, 4, 4, 5, 5, 10]], layout: { "text-field": ["get", "name"], "text-font": FONT, "text-size": zoomed(1, 10.5, 5, 15), "symbol-sort-key": ["get", "rank"], "text-max-width": 7, "text-padding": 4 }, paint: { "text-color": "#ffffff", ...halo } },
  ];
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    projection: { type: "globe" },
    // Daylight sky for tilted close views. On the globe MapLibre hides it and AirLayer draws the atmosphere.
    sky: { "atmosphere-blend": 0, "sky-color": "#5f97cf", "horizon-color": "#cfdfec", "fog-color": "#c3d3e0", "sky-horizon-blend": 0.7, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.75 },
    sources: {
      marble: raster("https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/2004-08-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg", 8, "Blue Marble: NASA"),
      sentinel: { bounds: [-180, ANTARCTIC, 180, 82], ...raster("https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg", 14, "Sentinel-2 cloudless 2016 by EOX, contains modified Copernicus Sentinel data (CC BY 4.0)") },
      ...(PHOTO_TILES ? { photo: raster(PHOTO_TILES, 19, PHOTOS) } : {}),
      satellite: raster("", 9, GIBS_CREDIT),
      gibs: raster("", 9, GIBS_CREDIT),
      night: raster(gibsTiles("VIIRS_Black_Marble", "2016-01-01", 8, "png"), 8, "Black Marble 2016: NASA"),
      topographic: raster("https://a.tile.opentopomap.org/{z}/{x}/{y}.png", 16, "OpenTopoMap (CC-BY-SA), OpenStreetMap contributors, SRTM"),
      physical: raster("https://tiles.openfreemap.org/natural_earth/ne2sr/{z}/{x}/{y}.png", 6, NE_CREDIT),
      dem: { type: "raster-dem", tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 12, encoding: "terrarium", attribution: "Terrain Tiles: Mapzen, SRTM, GMTED2010, ETOPO1" },
      // The raised surface has its own source. Level 11 is about 30 m a pixel, as fine as the surveys behind it; 12 costs three times the data. The one above also holds the sea floor, but it is wrong by 2,000 m in Antarctica.
      ground: { type: "raster-dem", tiles: ["https://tiles.mapterhorn.com/{z}/{x}/{y}.webp"], tileSize: 512, maxzoom: 11, encoding: "terrarium", attribution: "Elevation: Copernicus GLO-30 and national surveys via <a href=\"https://mapterhorn.com/attribution\">Mapterhorn</a>" },
      osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
      // Geometry is fetched only when the view or an overlay first needs it: see lazy() in the controller.
      countries: { ...geojson(EMPTY, NE_CREDIT), tolerance: 0.2 }, "country-labels": geojson(EMPTY), "feature-labels": geojson(EMPTY), admin1: geojson(EMPTY),
      rivers: geojson(EMPTY), lakes: geojson(EMPTY), glaciers: geojson(EMPTY), plates: geojson(EMPTY, "Plate boundaries: Bird (2003)"),
      graticule: geojson(graticule() as unknown as typeof EMPTY),
      isobars: geojson(EMPTY), centres: geojson(EMPTY), quakes: geojson(EMPTY), events: geojson(EMPTY), volcanoes: geojson(EMPTY), fires: geojson(EMPTY),
      track: geojson(EMPTY), shape: geojson(EMPTY), pin: geojson(EMPTY),
    },
    layers,
  };
}

function graticule() {
  const line = (c: number[][], major: boolean) => ({ type: "Feature" as const, properties: { major }, geometry: { type: "LineString" as const, coordinates: c } });
  const range = (a: number, b: number, s: number) => Array.from({ length: (b - a) / s + 1 }, (_, i) => a + i * s);
  return {
    type: "FeatureCollection" as const,
    features: [
      ...range(-180, 165, 15).map((lon) => line(range(-85, 85, 5).map((lat) => [lon, lat]), lon === 0 || lon === -180)),
      ...range(-75, 75, 15).map((lat) => line(range(-180, 180, 5).map((lon) => [lon, lat]), lat === 0)),
      ...[23.436, -23.436, 66.564, -66.564].map((lat) => line(range(-180, 180, 5).map((lon) => [lon, lat]), true)),
    ],
  };
}

/** What shows where no tile has arrived: space around the globe, haze at the horizon of a close photograph. */
export const backdrop = (b: Basemap) => (b === "marble" || b === "satellite" ? ["interpolate", ["linear"], ["zoom"], 8, "#06101f", 11, "#9db0bf"] as ExpressionSpecification : "#06101f");

/** Which style layers each basemap needs. */
const BASE: Record<Basemap, string[]> = {
  marble: ["base-marble", "base-sentinel", "base-photo"], satellite: ["base-satellite"], terrain: ["base-relief", "base-hillshade"], topographic: ["base-topographic"],
  political: ["base-political"], physical: ["base-physical"], night: ["base-night"], scientific: ["base-scientific"],
};

/** Buildings stand up only in a tilted view: from straight above, the photograph of the roof is better. */
export function visibility(s: State, tilted = false): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  for (const [map, ids] of Object.entries(BASE)) for (const id of ids) out[id] = map === s.basemap;
  const o = s.overlays;
  const contour = s.field === "pressure";
  const drawn = s.basemap === "topographic"; // has its own roads and names
  return {
    ...out,
    gibs: s.gibs !== null,
    roads: o.roads && !drawn, "label-roads": o.roads && !drawn && !tilted, // names cannot hide behind buildings
    buildings: o.buildings && tilted, "label-poi": o.labels && !drawn && !tilted,
    rivers: o.rivers || s.basemap === "physical", lakes: o.rivers, glaciers: o.glaciers, graticule: o.graticule,
    admin1: o.borders, borders: o.borders, "borders-close": o.borders, plates: o.plates, quakes: o.quakes, volcanoes: o.volcanoes, events: o.events, fires: o.fires,
    isobars: contour, "isobar-labels": contour, "label-centres": contour,
    "label-features": o.labels, "label-places": o.labels, "label-countries": o.labels,
  };
}

export function satelliteTiles(time: number | null) {
  const l = GIBS_BY_ID.VIIRS_NOAA20_CorrectedReflectance_TrueColor!;
  const now = Date.now();
  return gibsTiles(l.id, gibsDate(l, time == null ? null : new Date(time).toISOString().slice(0, 10), now), l.level, l.ext);
}
