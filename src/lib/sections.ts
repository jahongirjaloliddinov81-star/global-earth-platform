import type { LayerId } from "./layers.ts";
import type { Overlays } from "../map/EarthMap.tsx";

export type PlaceTab = "weather" | "air" | "marine" | "river" | "climate";
export type SectionId =
  | "explore" | "weather" | "atmosphere" | "oceans" | "geology" | "water" | "ice" | "climate" | "disasters" | "satellite" | "space" | "data" | "settings";

export interface Section {
  id: SectionId;
  name: string;
  about: string;
  layers: LayerId[];
  /** Applied when the section is opened. `undefined` keeps what is on the map. */
  open?: { layer: LayerId | null; overlays: Partial<Overlays> };
  tab: PlaceTab;
}

const CALM: Partial<Overlays> = { particles: false, plates: false, quakes: false, events: false, rivers: false };

export const SECTIONS: Section[] = [
  {
    id: "explore", name: "Explore", tab: "weather", layers: [],
    about: "Turn the Earth and select any point to read its data.",
    open: { layer: null, overlays: { ...CALM, particles: true } },
  },
  {
    id: "weather", name: "Weather", tab: "weather",
    about: "Global weather from the NOAA GFS model, up to five days ahead.",
    layers: ["temperature", "precipitation", "cloud", "pressure", "humidity", "wind"],
    open: { layer: "temperature", overlays: { ...CALM, particles: true } },
  },
  {
    id: "atmosphere", name: "Atmosphere", tab: "air",
    about: "How the air moves near the ground and up to the jet stream.",
    layers: ["wind", "wind850", "wind500", "wind250", "pressure", "aerosol"],
    open: { layer: "wind250", overlays: { ...CALM, particles: true } },
  },
  {
    id: "oceans", name: "Oceans", tab: "marine",
    about: "Sea temperature on the map. Select a point at sea for waves, currents and sea level.",
    layers: ["sst", "seaice"],
    open: { layer: "sst", overlays: CALM },
  },
  {
    id: "geology", name: "Geology", tab: "weather", layers: [],
    about: "Earthquakes of magnitude 2.5 and above in the past 7 days, and the edges of the tectonic plates.",
    open: { layer: null, overlays: { ...CALM, quakes: true, plates: true } },
  },
  {
    id: "water", name: "Rivers", tab: "river", layers: ["precipitation"],
    about: "Select a point on a river for its modelled flow over the past 60 and next 30 days.",
    open: { layer: null, overlays: { ...CALM, rivers: true } },
  },
  {
    id: "ice", name: "Ice and snow", tab: "weather", layers: ["seaice", "snow"],
    about: "Daily sea ice and snow cover. Change the date to compare seasons.",
    open: { layer: "seaice", overlays: CALM },
  },
  {
    id: "climate", name: "Climate", tab: "climate", layers: ["landtemp", "vegetation", "aerosol"],
    about: "Ground temperature and plant cover. Select a place to see its past year.",
    open: { layer: "vegetation", overlays: CALM },
  },
  {
    id: "disasters", name: "Disasters", tab: "weather", layers: [],
    about: "Natural events published by GDACS and NASA EONET.",
    open: { layer: null, overlays: { ...CALM, events: true } },
  },
  {
    id: "satellite", name: "Satellite", tab: "weather",
    layers: ["truecolor", "sst", "seaice", "snow", "landtemp", "vegetation", "aerosol"],
    about: "One picture per day from NASA. Pictures are hours to days old, never live video.",
    open: { layer: "truecolor", overlays: CALM },
  },
  {
    id: "space", name: "Space weather", tab: "weather", layers: ["aurora"],
    about: "The Sun, the solar wind and where aurora may appear.",
    open: { layer: "aurora", overlays: { ...CALM, night: true } },
  },
  { id: "data", name: "Data center", tab: "weather", layers: [], about: "Every source, tested with a real request." },
  { id: "settings", name: "Settings", tab: "weather", layers: [], about: "Saved in this browser only." },
];

export const sectionById = (id: string | null) => SECTIONS.find((s) => s.id === id) ?? SECTIONS[0];
