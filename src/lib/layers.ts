import type { FieldId } from "./fields.ts";
import type { RampId } from "./color.ts";
import type { SourceId } from "./sources.ts";

export type Quantity = "temperature" | "speed" | "pressure" | "rain" | "percent";

interface LayerBase {
  id: string;
  name: string;
  about: string;
  source: SourceId;
}

/** Drawn in the browser from the model's own numbers. */
export interface FieldLayer extends LayerBase {
  type: "field";
  ramp: RampId;
  quantity: Quantity;
  /** One field, or the U and V parts of a wind vector. */
  fields: [FieldId] | [FieldId, FieldId];
  /** Draws a line every this many units, for example isobars. */
  contour?: number;
}

/** SWPC aurora model grid. */
export interface AuroraLayer extends LayerBase {
  type: "aurora";
  ramp: "aurora";
  quantity: "percent";
}

/** Ready-made NASA GIBS imagery, one picture per day. */
export interface ImageryLayer extends LayerBase {
  type: "imagery";
  gibs: string;
  maxZoom: number;
  format: "jpg" | "png";
  resolution: string;
  /** Days before today that normally have a complete picture. */
  delayDays: number;
}

export type SurfaceLayer = FieldLayer | AuroraLayer | ImageryLayer;

const field = (
  id: string, name: string, about: string, ramp: RampId, quantity: Quantity, fields: FieldLayer["fields"], contour?: number,
): FieldLayer => ({ type: "field", source: "gfs", id, name, about, ramp, quantity, fields, contour });

const imagery = (
  id: string, name: string, about: string, gibs: string, maxZoom: number, format: "jpg" | "png", resolution: string, delayDays = 1,
): ImageryLayer => ({ type: "imagery", source: "gibs", id, name, about, gibs, maxZoom, format, resolution, delayDays });

export const LAYERS = [
  field("temperature", "Temperature", "Air temperature 2 m above ground", "temperature", "temperature", ["temperature"]),
  field("wind", "Wind speed", "Wind 10 m above ground", "wind", "speed", ["u10m", "v10m"]),
  field("precipitation", "Precipitation", "Rain and snow rate at this moment, as water", "precipitation", "rain", ["precipitation"]),
  field("cloud", "Cloud cover", "Share of the sky covered, all levels", "cloud", "percent", ["cloud"]),
  field("pressure", "Pressure", "Sea level pressure with a line every 4 hPa", "pressure", "pressure", ["pressure"], 4),
  field("humidity", "Humidity", "Relative humidity 2 m above ground", "humidity", "percent", ["humidity"]),
  field("wind850", "Wind at 1.5 km", "850 hPa level, about 1.5 km up", "wind", "speed", ["u850", "v850"]),
  field("wind500", "Wind at 5.5 km", "500 hPa level, about 5.5 km up", "wind", "speed", ["u500", "v500"]),
  field("wind250", "Jet stream", "Wind at 250 hPa, about 10 km up", "wind", "speed", ["u250", "v250"]),
  {
    type: "aurora", id: "aurora", name: "Aurora chance", source: "swpc", ramp: "aurora", quantity: "percent",
    about: "Chance of aurora overhead from the OVATION model, 30 to 90 minutes ahead",
  },
  imagery("truecolor", "True colour", "What the NOAA-20 satellite saw that day", "VIIRS_NOAA20_CorrectedReflectance_TrueColor", 9, "jpg", "250 m"),
  imagery("sst", "Sea surface temperature", "Daily analysis from several satellites and buoys", "GHRSST_L4_MUR_Sea_Surface_Temperature", 7, "png", "1 km", 2),
  imagery("seaice", "Sea ice", "Share of the sea covered by ice, daily analysis", "GHRSST_L4_MUR_Sea_Ice_Concentration", 7, "png", "1 km", 2),
  imagery("snow", "Snow cover", "Snow index from the NOAA-20 satellite; clouds hide the ground", "VIIRS_NOAA20_NDSI_Snow_Cover", 8, "png", "375 m"),
  imagery("landtemp", "Land surface temperature", "Daytime temperature of the ground itself, not the air", "MODIS_Terra_Land_Surface_Temp_Day", 7, "png", "1 km"),
  imagery("vegetation", "Vegetation", "Plant greenness index over 8 days", "MODIS_Terra_NDVI_8Day", 9, "png", "250 m", 3),
  imagery("aerosol", "Aerosols", "Smoke, dust and haze in the air column", "MODIS_Combined_Value_Added_AOD", 6, "png", "10 km", 3),
] as const satisfies SurfaceLayer[];

export type LayerId = (typeof LAYERS)[number]["id"];

export const layerById = (id: string | null): SurfaceLayer | null => LAYERS.find((l) => l.id === id) ?? null;

export const gibsTiles = (layer: ImageryLayer, date: string) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer.gibs}/default/${date}/GoogleMapsCompatible_Level${layer.maxZoom}/{z}/{y}/{x}.${layer.format}`;

/** The vector field the particles follow: the shown wind level, otherwise surface wind. */
export const windFieldsFor = (layer: SurfaceLayer | null): [FieldId, FieldId] =>
  layer?.type === "field" && layer.fields.length === 2 ? layer.fields : ["u10m", "v10m"];
