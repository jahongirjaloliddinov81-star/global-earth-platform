import { upstreamJson } from "./http.ts";
import type { SourceId } from "./sources.ts";

export type EventCategory =
  | "Earthquake"
  | "Tropical cyclone"
  | "Flood"
  | "Volcano"
  | "Drought"
  | "Wildfire"
  | "Severe storm"
  | "Landslide"
  | "Sea and lake ice"
  | "Dust and haze"
  | "Extreme temperature"
  | "Snow"
  | "Other";

export interface EarthEvent {
  id: string;
  source: SourceId;
  category: EventCategory;
  title: string;
  lat: number;
  lon: number;
  /** ISO times, UTC. */
  start: string;
  updated: string;
  /** The provider's own severity wording. Never calculated by us. */
  severity: string | null;
  level: "green" | "orange" | "red" | null;
  url: string;
  magnitude?: number;
  depthKm?: number;
  status?: string;
  tsunami?: boolean;
}

const utc = (text: string) => new Date(/Z$|[+-]\d\d:?\d\d$/.test(text) ? text : `${text}Z`).toISOString();

const alertLevel = (text: string | null): EarthEvent["level"] => {
  const level = text?.toLowerCase();
  return level === "red" || level === "orange" || level === "green" ? level : null;
};

export interface UsgsFeature {
  id: string;
  geometry: { coordinates: [number, number, number] };
  properties: {
    mag: number | null;
    magType: string | null;
    place: string | null;
    time: number;
    updated: number;
    url: string;
    status: string;
    tsunami: number;
    alert: string | null;
  };
}

export function fromUsgs(features: UsgsFeature[]): EarthEvent[] {
  return features.flatMap(({ id, geometry, properties: p }) => {
    if (p.mag === null) return [];
    const [lon, lat, depthKm] = geometry.coordinates;
    return [
      {
        id: `usgs-${id}`,
        source: "usgs" as const,
        category: "Earthquake" as const,
        title: p.place ?? "Location not named by USGS",
        lat,
        lon,
        start: new Date(p.time).toISOString(),
        updated: new Date(p.updated).toISOString(),
        severity: `Magnitude ${p.mag.toFixed(1)}${p.magType ? ` ${p.magType}` : ""}`,
        level: alertLevel(p.alert),
        url: p.url,
        magnitude: p.mag,
        depthKm,
        status: p.status,
        tsunami: p.tsunami === 1,
      },
    ];
  });
}

const GDACS_CATEGORY: Record<string, EventCategory> = {
  EQ: "Earthquake",
  TC: "Tropical cyclone",
  FL: "Flood",
  VO: "Volcano",
  DR: "Drought",
  WF: "Wildfire",
};

export interface GdacsFeature {
  geometry: { type: string; coordinates: [number, number] };
  properties: {
    eventtype: string;
    eventid: number;
    name: string;
    alertlevel: string;
    fromdate: string;
    todate: string;
    url: { report: string };
    severitydata?: { severitytext?: string };
  };
}

export function fromGdacs(features: GdacsFeature[]): EarthEvent[] {
  return features.flatMap(({ geometry, properties: p }) => {
    const category = GDACS_CATEGORY[p.eventtype];
    if (geometry.type !== "Point" || !category) return [];
    return [
      {
        id: `gdacs-${p.eventtype}-${p.eventid}`,
        source: "gdacs" as const,
        category,
        title: p.name.replace(/(, )+/g, ", "),
        lat: geometry.coordinates[1],
        lon: geometry.coordinates[0],
        start: utc(p.fromdate),
        updated: utc(p.todate),
        severity: p.severitydata?.severitytext?.trim() || null,
        level: alertLevel(p.alertlevel),
        url: p.url.report,
      },
    ];
  });
}

const EONET_CATEGORY: Record<string, EventCategory> = {
  wildfires: "Wildfire",
  severeStorms: "Severe storm",
  volcanoes: "Volcano",
  floods: "Flood",
  drought: "Drought",
  landslides: "Landslide",
  seaLakeIce: "Sea and lake ice",
  dustHaze: "Dust and haze",
  tempExtremes: "Extreme temperature",
  snow: "Snow",
  earthquakes: "Earthquake",
};

export interface EonetEvent {
  id: string;
  title: string;
  categories: { id: string }[];
  sources: { url: string }[];
  geometry: {
    date: string;
    type: string;
    coordinates: number[];
    magnitudeValue?: number | null;
    magnitudeUnit?: string | null;
  }[];
}

export function fromEonet(events: EonetEvent[]): EarthEvent[] {
  return events.flatMap((e) => {
    const points = e.geometry.filter((g) => g.type === "Point");
    const last = points.at(-1);
    if (!last) return [];
    return [
      {
        id: `eonet-${e.id}`,
        source: "eonet" as const,
        category: EONET_CATEGORY[e.categories[0]?.id] ?? "Other",
        title: e.title,
        lat: last.coordinates[1],
        lon: last.coordinates[0],
        start: utc(points[0].date),
        updated: utc(last.date),
        severity: last.magnitudeValue ? `${last.magnitudeValue} ${last.magnitudeUnit ?? ""}`.trim() : null,
        level: null,
        url: e.sources[0]?.url ?? `https://eonet.gsfc.nasa.gov/api/v3/events/${e.id}`,
      },
    ];
  });
}

export async function loadQuakes() {
  const feed = await upstreamJson<{ metadata: { generated: number }; features: UsgsFeature[] }>(
    "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson",
  );
  return { generatedAt: new Date(feed.metadata.generated).toISOString(), events: fromUsgs(feed.features) };
}

const newestFirst = (events: EarthEvent[]) => events.sort((a, b) => b.updated.localeCompare(a.updated));

/** GDACS is often slow, hence the long timeout. */
export const loadGdacs = async () =>
  newestFirst(
    fromGdacs(
      (
        await upstreamJson<{ features: GdacsFeature[] }>(
          "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=EQ;TC;FL;VO;DR;WF",
          50_000,
        )
      ).features,
    ),
  );

export const loadEonet = async () =>
  newestFirst(
    fromEonet(
      (
        await upstreamJson<{ events: EonetEvent[] }>(
          "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30&limit=300",
          20_000,
        )
      ).events,
    ),
  );
