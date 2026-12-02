import type { DataDrivenPropertyValueSpecification, ExpressionSpecification, StyleSpecification } from "maplibre-gl";

export const BASES = {
  satellite: { name: "Satellite", about: "NASA Blue Marble, a cloud-free picture with sea floor relief" },
  topographic: { name: "Topographic", about: "Colour by height above and below sea level" },
  terrain: { name: "Terrain", about: "Shaded relief in a quiet dark tone" },
  political: { name: "Political", about: "Countries and borders on a plain dark map" },
  night: { name: "Night lights", about: "City lights seen by the VIIRS instrument, 2016" },
} as const;

export type BaseId = keyof typeof BASES;

const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";
const NASA = '<a href="https://www.earthdata.nasa.gov/gibs">NASA EOSDIS GIBS</a>';
const EMPTY: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
const HIDDEN = { visibility: "none" } as const;
const NAME: ExpressionSpecification = ["coalesce", ["get", "name:en"], ["get", "name:latin"], ["get", "name"]];

const label = (size: DataDrivenPropertyValueSpecification<number>, font = "Noto Sans Regular") => ({
  "text-field": NAME,
  "text-font": [font],
  "text-size": size,
  "text-max-width": 8,
});
const halo = (color: string) =>
  ({ "text-color": color, "text-halo-color": "rgb(5 9 20 / 0.85)", "text-halo-width": 1.3 }) as const;

/** Every layer the app can show, in drawing order. The map component only switches them on and off. */
export const STYLE: StyleSpecification = {
  version: 8,
  projection: { type: "globe" },
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sky: {
    "sky-color": "#0b1830",
    "horizon-color": "#4f9fd6",
    "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.9, 4, 0.7, 7, 0],
  },
  sources: {
    osm: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
    satellite: {
      type: "raster", tileSize: 256, maxzoom: 8, attribution: NASA,
      tiles: [`${GIBS}/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg`],
    },
    night: {
      type: "raster", tileSize: 256, maxzoom: 8, attribution: NASA,
      tiles: [`${GIBS}/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png`],
    },
    dem: {
      type: "raster-dem", encoding: "terrarium", tileSize: 256, maxzoom: 13,
      attribution: '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Terrain Tiles: Mapzen, SRTM, GMTED2010, ETOPO1</a>',
      tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
    },
    surface: { type: "raster", tileSize: 256, maxzoom: 8, tiles: [] },
    nightside: { type: "geojson", data: EMPTY },
    plates: { type: "geojson", data: "/geo/plates.geojson", attribution: "Plate boundaries: Bird (2003), ODC-By" },
    events: { type: "geojson", data: EMPTY },
    quakes: { type: "geojson", data: EMPTY },
    selected: { type: "geojson", data: EMPTY },
  },
  layers: [
    { id: "ground", type: "background", paint: { "background-color": "#0e1b2d" } },
    { id: "base-satellite", type: "raster", source: "satellite", paint: { "raster-fade-duration": 200, "raster-saturation": -0.1 } },
    { id: "base-night", type: "raster", source: "night", layout: HIDDEN },
    {
      id: "base-topographic", type: "color-relief", source: "dem", layout: HIDDEN,
      paint: {
        "color-relief-color": [
          "interpolate", ["linear"], ["elevation"],
          -8000, "#08152b", -4000, "#0f2c4f", -1000, "#1f5378", -50, "#3c86a3", 0, "#78b3b8", 1, "#3f6b4c",
          300, "#6f8f58", 1000, "#b3a66a", 2200, "#97694a", 3800, "#8b7d7b", 5500, "#f0f2f4",
        ],
      },
    },
    { id: "water", type: "fill", source: "osm", "source-layer": "water", layout: HIDDEN, paint: { "fill-color": "#07101e" } },
    {
      id: "hillshade", type: "hillshade", source: "dem", layout: HIDDEN,
      paint: { "hillshade-shadow-color": "#02050b", "hillshade-highlight-color": "#6d89a8", "hillshade-accent-color": "#13233a", "hillshade-exaggeration": 0.5 },
    },
    { id: "surface", type: "raster", source: "surface", layout: HIDDEN, paint: { "raster-opacity": 0.8, "raster-fade-duration": 0 } },
    { id: "nightside", type: "fill", source: "nightside", layout: HIDDEN, paint: { "fill-color": "#02050d", "fill-opacity": 0.085, "fill-antialias": false } },
    {
      id: "rivers", type: "line", source: "osm", "source-layer": "waterway", layout: HIDDEN,
      paint: { "line-color": "#6fb7e0", "line-opacity": 0.75, "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.5, 10, 2] },
    },
    {
      id: "states", type: "line", source: "osm", "source-layer": "boundary", minzoom: 4,
      filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]],
      paint: { "line-color": "#c5d5e8", "line-opacity": 0.22, "line-width": 0.7 },
    },
    {
      id: "borders", type: "line", source: "osm", "source-layer": "boundary",
      filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1], ["!=", ["get", "disputed"], 1]],
      paint: { "line-color": "#e3edf9", "line-opacity": 0.55, "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.5, 6, 1.4] },
    },
    {
      id: "borders-disputed", type: "line", source: "osm", "source-layer": "boundary",
      filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1], ["==", ["get", "disputed"], 1]],
      paint: { "line-color": "#e3edf9", "line-opacity": 0.5, "line-width": 0.9, "line-dasharray": [3, 3] },
    },
    { id: "plates", type: "line", source: "plates", layout: HIDDEN, paint: { "line-color": "#f2a65a", "line-width": ["interpolate", ["linear"], ["zoom"], 1, 1, 6, 2.2], "line-opacity": 0.85 } },
    {
      id: "label-water", type: "symbol", source: "osm", "source-layer": "water_name",
      layout: { ...label(["interpolate", ["linear"], ["zoom"], 1, 10, 6, 14], "Noto Sans Italic"), "text-letter-spacing": 0.08 },
      paint: halo("#9cc7e6"),
    },
    {
      id: "label-town", type: "symbol", source: "osm", "source-layer": "place", minzoom: 4,
      filter: ["match", ["get", "class"], ["city", "town", "village"], true, false],
      layout: { ...label(["interpolate", ["linear"], ["zoom"], 4, 10.5, 10, 14]), "symbol-sort-key": ["get", "rank"] },
      paint: halo("#dbe6f3"),
    },
    {
      id: "label-country", type: "symbol", source: "osm", "source-layer": "place", maxzoom: 7,
      filter: ["==", ["get", "class"], "country"],
      layout: { ...label(["interpolate", ["linear"], ["zoom"], 1, 10, 5, 15], "Noto Sans Bold"), "symbol-sort-key": ["get", "rank"] },
      paint: halo("#f1f5f9"),
    },
    {
      id: "quakes", type: "circle", source: "quakes", layout: { ...HIDDEN, "circle-sort-key": ["get", "magnitude"] },
      paint: {
        // Area grows with magnitude; it is a symbol size, not the shaken area.
        "circle-radius": ["interpolate", ["exponential", 1.6], ["get", "magnitude"], 2.5, 3, 5, 7, 7, 17, 9, 36],
        "circle-color": ["interpolate", ["linear"], ["get", "depthKm"], 0, "#f6c453", 70, "#e8743b", 300, "#a6429c", 700, "#5046b8"],
        "circle-opacity": 0.72, "circle-stroke-color": "#050914", "circle-stroke-width": 1,
      },
    },
    {
      id: "events", type: "circle", source: "events", layout: HIDDEN,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 5.5, 6, 9],
        "circle-color": ["match", ["get", "level"], "red", "#ef5a5a", "orange", "#f2a03d", "green", "#58b98a", "#9fb4cc"],
        "circle-stroke-color": "#f1f5f9", "circle-stroke-width": 1.4,
      },
    },
    {
      id: "selected", type: "circle", source: "selected",
      paint: { "circle-radius": 8, "circle-color": "rgb(56 189 248 / 0.2)", "circle-stroke-color": "#38bdf8", "circle-stroke-width": 2 },
    },
  ],
};

export const LABEL_LAYERS = ["states", "borders", "borders-disputed", "label-water", "label-town", "label-country"];

/** Layers that make up each base map. */
export const BASE_LAYERS: Record<BaseId, string[]> = {
  satellite: ["base-satellite"],
  topographic: ["base-topographic", "hillshade"],
  terrain: ["water", "hillshade"],
  political: ["water"],
  night: ["base-night"],
};
