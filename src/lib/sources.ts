/** What kind of scientific information a value is. Never merge two kinds without keeping this. */
export type DataKind = "OBSERVED" | "MODELLED" | "FORECAST" | "REANALYSIS" | "SATELLITE" | "ESTIMATED" | "EVENT";

export interface Source {
  id: string;
  name: string;
  dataset: string;
  url: string;
  kind: DataKind;
  cadence: string;
  coverage: string;
  resolution: string;
  license: string;
  /** Small real request the Data center uses to test the source. */
  probe: string;
}

const OPEN_METEO = "CC BY 4.0, free tier for non-commercial use only";
const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best";

export const SOURCES = {
  gfs: {
    id: "gfs",
    name: "NOAA GFS",
    dataset: "Global Forecast System, 1.00° GRIB2 files",
    url: "https://registry.opendata.aws/noaa-gfs-bdp-pds/",
    kind: "FORECAST",
    cadence: "4 model runs a day, published about 4 hours after each run starts",
    coverage: "Global",
    resolution: "1° grid, 3-hour steps",
    license: "US public domain",
    probe: "https://noaa-gfs-bdp-pds.s3.amazonaws.com/?list-type=2&prefix=gfs.&delimiter=/&max-keys=1",
  },
  openMeteo: {
    id: "openMeteo",
    name: "Open-Meteo",
    dataset: "Weather forecast, best model for each place",
    url: "https://open-meteo.com/en/docs",
    kind: "FORECAST",
    cadence: "Every 1 to 6 hours, depending on the model",
    coverage: "Global",
    resolution: "1 to 25 km, hourly",
    license: OPEN_METEO,
    probe: "https://api.open-meteo.com/v1/forecast?latitude=0&longitude=0&current=temperature_2m",
  },
  airQuality: {
    id: "airQuality",
    name: "Copernicus CAMS via Open-Meteo",
    dataset: "Air quality forecast",
    url: "https://open-meteo.com/en/docs/air-quality-api",
    kind: "MODELLED",
    cadence: "Every 12 to 24 hours",
    coverage: "Global; pollen in Europe only",
    resolution: "About 45 km globally, 11 km in Europe",
    license: OPEN_METEO,
    probe: "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=0&longitude=0&current=pm2_5",
  },
  marine: {
    id: "marine",
    name: "Open-Meteo Marine",
    dataset: "Wave, current and sea temperature models",
    url: "https://open-meteo.com/en/docs/marine-weather-api",
    kind: "MODELLED",
    cadence: "Every 6 to 24 hours",
    coverage: "Seas and oceans; limited accuracy near coasts",
    resolution: "About 5 to 25 km",
    license: OPEN_METEO,
    probe: "https://marine-api.open-meteo.com/v1/marine?latitude=0&longitude=-30&current=wave_height",
  },
  flood: {
    id: "flood",
    name: "GloFAS via Open-Meteo",
    dataset: "Modelled river discharge",
    url: "https://open-meteo.com/en/docs/flood-api",
    kind: "MODELLED",
    cadence: "Daily",
    coverage: "Global rivers; the nearest river cell may not be the river you clicked",
    resolution: "About 5 km, daily",
    license: OPEN_METEO,
    probe: "https://flood-api.open-meteo.com/v1/flood?latitude=59.9&longitude=10.75&daily=river_discharge&forecast_days=1",
  },
  archive: {
    id: "archive",
    name: "ERA5 via Open-Meteo",
    dataset: "Historical weather reanalysis",
    url: "https://open-meteo.com/en/docs/historical-weather-api",
    kind: "REANALYSIS",
    cadence: "Daily, with a delay of about 5 days for ERA5",
    coverage: "Global, from 1940",
    resolution: "About 9 to 25 km",
    license: OPEN_METEO,
    probe: "https://archive-api.open-meteo.com/v1/archive?latitude=0&longitude=0&start_date=2020-01-01&end_date=2020-01-01&daily=temperature_2m_mean",
  },
  geocoding: {
    id: "geocoding",
    name: "GeoNames via Open-Meteo",
    dataset: "Place name search",
    url: "https://open-meteo.com/en/docs/geocoding-api",
    kind: "OBSERVED",
    cadence: "Periodic",
    coverage: "Global",
    resolution: "Cities, towns and villages",
    license: "CC BY 4.0",
    probe: "https://geocoding-api.open-meteo.com/v1/search?name=Tashkent&count=1",
  },
  usgs: {
    id: "usgs",
    name: "USGS Earthquake Hazards Program",
    dataset: "Real-time earthquake feed",
    url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php",
    kind: "EVENT",
    cadence: "Feed is regenerated every minute",
    coverage: "Global; small earthquakes are reported mostly in the US",
    resolution: "Individual events",
    license: "US public domain",
    probe: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/significant_week.geojson",
  },
  gdacs: {
    id: "gdacs",
    name: "GDACS",
    dataset: "Global disaster alerts (UN and European Commission)",
    url: "https://www.gdacs.org/",
    kind: "EVENT",
    cadence: "As alerts are issued",
    coverage: "Global; medium and high impact events",
    resolution: "Individual events",
    license: "Free to use with attribution",
    probe: "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=VO",
  },
  eonet: {
    id: "eonet",
    name: "NASA EONET",
    dataset: "Curated natural events",
    url: "https://eonet.gsfc.nasa.gov/docs/v3",
    kind: "EVENT",
    cadence: "As events are curated",
    coverage: "Global",
    resolution: "Individual events",
    license: "US public domain",
    probe: "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=1",
  },
  swpc: {
    id: "swpc",
    name: "NOAA Space Weather Prediction Center",
    dataset: "Solar wind, X-ray flux, Kp index, aurora forecast",
    url: "https://www.swpc.noaa.gov/products-and-data",
    kind: "OBSERVED",
    cadence: "1 minute for solar wind and X-rays, 3 hours for Kp",
    coverage: "Near-Earth space",
    resolution: "1° grid for the aurora model",
    license: "US public domain",
    probe: "https://services.swpc.noaa.gov/products/noaa-scales.json",
  },
  gibs: {
    id: "gibs",
    name: "NASA GIBS",
    dataset: "Satellite imagery and surface maps",
    url: "https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api",
    kind: "SATELLITE",
    cadence: "Daily composites, usually hours to days after the satellite passes",
    coverage: "Global; gaps between passes and during polar night",
    resolution: "250 m to 25 km, depending on the layer",
    license: "Free and open, credit NASA EOSDIS GIBS",
    probe: `${GIBS}/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/0/0/0.jpeg`,
  },
  openFreeMap: {
    id: "openFreeMap",
    name: "OpenFreeMap",
    dataset: "Vector map of borders, places and water",
    url: "https://openfreemap.org/",
    kind: "OBSERVED",
    cadence: "Weekly",
    coverage: "Global",
    resolution: "Street level",
    license: "ODbL, © OpenStreetMap contributors, © OpenMapTiles",
    probe: "https://tiles.openfreemap.org/planet",
  },
  terrain: {
    id: "terrain",
    name: "Terrain Tiles on AWS",
    dataset: "Elevation and sea floor depth",
    url: "https://registry.opendata.aws/terrain-tiles/",
    kind: "OBSERVED",
    cadence: "Static",
    coverage: "Global",
    resolution: "About 30 m on most land",
    license: "Open data, attribution required (Mapzen, SRTM, GMTED2010, ETOPO1 and others)",
    probe: "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/0/0/0.png",
  },
} as const satisfies Record<string, Source>;

export type SourceId = keyof typeof SOURCES;
