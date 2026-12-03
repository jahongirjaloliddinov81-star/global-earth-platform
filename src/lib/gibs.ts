/** Daily NASA GIBS products, checked against the WMTS capabilities document. */
export interface GibsLayer {
  id: string;
  label: string;
  about: string;
  instrument: string;
  resolution: string;
  level: number;
  ext: "jpg" | "png";
  from: string;
  /** Days behind today that the newest complete global image usually is. */
  lag: number;
  /** Last day available when the product has ended. */
  to?: string;
  yearly?: true;
}

export const GIBS: GibsLayer[] = [
  { id: "VIIRS_NOAA20_CorrectedReflectance_TrueColor", label: "True colour", about: "Daylight photograph-like view, with clouds, smoke and dust as they were.", instrument: "VIIRS on NOAA-20", resolution: "250 m", level: 9, ext: "jpg", from: "2018-01-05", lag: 1 },
  { id: "VIIRS_NOAA20_CorrectedReflectance_BandsM11-I2-I1", label: "Burn scars and vegetation", about: "False colour. Vegetation is bright green, burned ground is red-brown.", instrument: "VIIRS on NOAA-20", resolution: "250 m", level: 9, ext: "jpg", from: "2018-01-05", lag: 1 },
  { id: "VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance", label: "Night view", about: "Moonlight, city lights, fires and aurora seen at about 01:30 local time.", instrument: "VIIRS day/night band on NOAA-20", resolution: "500 m", level: 8, ext: "png", from: "2024-03-25", lag: 1 },
  { id: "MODIS_Combined_Value_Added_AOD", label: "Aerosols", about: "Smoke, dust and haze in the air column. Red is thick, pale yellow is clean.", instrument: "MODIS on Terra and Aqua", resolution: "10 km", level: 6, ext: "png", from: "2017-04-19", lag: 2 },
  { id: "VIIRS_NOAA20_Land_Surface_Temp_Day", label: "Land surface temperature", about: "Temperature of the ground itself at midday, not of the air. Blank under cloud.", instrument: "VIIRS on NOAA-20", resolution: "1 km", level: 7, ext: "png", from: "2018-01-05", lag: 1 },
  { id: "MODIS_Terra_NDVI_8Day", label: "Vegetation greenness", about: "NDVI over a rolling 8 days. Dark green is dense growing vegetation.", instrument: "MODIS on Terra", resolution: "250 m", level: 9, ext: "png", from: "2025-02-12", lag: 2 },
  { id: "VIIRS_NOAA20_NDSI_Snow_Cover", label: "Snow cover", about: "Snow on the ground. Blank under cloud and in polar night.", instrument: "VIIRS on NOAA-20", resolution: "375 m", level: 8, ext: "png", from: "2018-01-05", lag: 1 },
  { id: "AMSRU2_Sea_Ice_Concentration_12km", label: "Sea ice (archive)", about: "Microwave sea ice concentration, unaffected by cloud or darkness. This series ended in September 2025.", instrument: "AMSR2 on GCOM-W1", resolution: "12 km", level: 6, ext: "png", from: "2012-07-02", lag: 1, to: "2025-09-01" },
  { id: "VIIRS_NOAA20_Chlorophyll_a", label: "Ocean chlorophyll", about: "Plankton in surface water. Blank under cloud and sun glint.", instrument: "VIIRS on NOAA-20", resolution: "1 km", level: 7, ext: "png", from: "2017-12-13", lag: 2 },
  { id: "IMERG_Precipitation_Rate", label: "Measured rainfall", about: "Rain rate merged from several microwave satellites.", instrument: "GPM constellation, IMERG", resolution: "10 km", level: 6, ext: "png", from: "2000-06-01", lag: 2 },
  { id: "MODIS_Combined_Flood_2-Day", label: "Flood water", about: "Water where there is usually land, from two days of passes. Cloud shadow can cause false detections.", instrument: "MODIS on Terra and Aqua", resolution: "250 m", level: 9, ext: "png", from: "2021-01-01", lag: 1 },
  { id: "SMAP_L4_Analyzed_Surface_Soil_Moisture", label: "Soil moisture", about: "Water in the top 5 cm of soil, satellite data merged with a land model.", instrument: "SMAP", resolution: "9 km", level: 6, ext: "png", from: "2015-03-31", lag: 5 },
  { id: "MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual", label: "Land cover by year", about: "Forest, cropland, city, desert and other cover types. Compare years to see change.", instrument: "MODIS on Terra and Aqua", resolution: "500 m", level: 8, ext: "png", from: "2001-01-01", lag: 1, to: "2024-01-01", yearly: true },
];
export const GIBS_BY_ID: Record<string, GibsLayer | undefined> = Object.fromEntries(GIBS.map((g) => [g.id, g]));

const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const gibsLatest = (l: GibsLayer, now: number) => l.to ?? iso(now - l.lag * 86400_000);

/** The image date that will really be requested for a wanted date: clamped to the product's range. */
export function gibsDate(l: GibsLayer, want: string | null, now: number): string {
  const last = gibsLatest(l, now);
  const d = !want || want > last ? last : want < l.from ? l.from : want;
  return l.yearly ? `${d.slice(0, 4)}-01-01` : d;
}

export const gibsTiles = (id: string, date: string, level: number, ext: string) =>
  `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${id}/default/${date}/GoogleMapsCompatible_Level${level}/{z}/{y}/{x}.${ext}`;
