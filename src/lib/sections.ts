export const SECTIONS = [
  { id: "explore", path: "/", about: "Rotate the Earth, pick any point and see what is there." },
  { id: "weather", path: "/weather", about: "Current conditions, forecasts and weather history for any point on Earth." },
  { id: "atmosphere", path: "/atmosphere", about: "Global wind, jet streams, pressure systems and moisture from the GFS model." },
  { id: "oceans", path: "/oceans", about: "Currents, waves, sea temperature and sea level." },
  { id: "geology", path: "/geology", about: "Earthquakes, volcanoes and tectonic plates." },
  { id: "hydrology", path: "/hydrology", about: "Rivers, lakes and modelled river discharge." },
  { id: "cryosphere", path: "/cryosphere", about: "Sea ice, snow and glaciers." },
  { id: "climate", path: "/climate", about: "Greenhouse gases, warming, local climate and projections." },
  { id: "disasters", path: "/disasters", about: "Natural events reported by USGS, GDACS, NASA and NOAA." },
  { id: "satellite", path: "/satellite", about: "Daily NASA satellite imagery." },
  { id: "space-weather", path: "/space-weather", about: "Solar wind, flares, geomagnetic storms and aurora." },
  { id: "time-machine", path: "/time-machine", about: "Move any layer through its archive and forecast." },
  { id: "data-center", path: "/data-center", about: "Every data source, its licence, freshness and health." },
  { id: "settings", path: "/settings", about: "Units, language, motion and saved places." },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];
export const sectionFromPath = (p: string): SectionId => SECTIONS.find((s) => s.path === p)?.id ?? "explore";
