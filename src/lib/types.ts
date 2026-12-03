export type DataClass =
  | "OBSERVED" | "MODELLED" | "FORECAST" | "REANALYSIS"
  | "SATELLITE" | "ESTIMATED" | "PROJECTION" | "EVENT" | "REFERENCE";

export type DataStatus =
  | "LIVE" | "RECENT" | "DELAYED" | "FORECAST" | "HISTORICAL"
  | "MODELLED" | "ESTIMATED" | "UNAVAILABLE" | "REFERENCE";

/** Static description of a dataset: what it is, where it comes from, how often it changes. */
export interface Dataset {
  id: string;
  provider: string;
  name: string;
  url: string;
  classification: DataClass;
  coverage: string;
  spatial: string;
  temporal: string;
  /** Publication cadence in plain words. */
  updates: string;
  /** Server cache lifetime in seconds; never shorter than the provider publishes or allows. */
  ttl: number;
  /** An observation younger than this many seconds may be labelled LIVE; 0 means never. */
  liveWithin: number;
  /** Older than this many seconds is labelled DELAYED. */
  delayedAfter: number;
  license: string;
  attribution: string;
  auth: "none" | "optional-key" | "required-key";
  envKey?: string;
}

/** Provenance that travels with every API response. Times are ISO 8601 UTC. */
export interface Provenance {
  dataset: string;
  classification: DataClass;
  status: DataStatus;
  /** When the values are valid (observation, model valid time or acquisition day). */
  observedAt: string | null;
  /** When the provider published or ran the product, if it says so. */
  publishedAt: string | null;
  retrievedAt: string;
  /** True when the provider failed and an older cached copy is being served. */
  stale: boolean;
  note?: string;
}

export interface Envelope<T> {
  data: T;
  source: Provenance;
}

export interface GridHeader {
  field: string;
  nx: number;
  ny: number;
  /** Longitude/latitude of the first cell centre, then signed spacing. Row 0 is the northernmost. */
  lon0: number;
  lat0: number;
  dLon: number;
  dLat: number;
  components: 1 | 2;
  /** value = stored * scale + offset; stored -32768 is missing. */
  scale: number;
  offset: number;
  unit: string;
  source: Provenance;
}

export type EventKind =
  | "earthquake" | "volcano" | "wildfire" | "flood" | "cyclone"
  | "storm" | "drought" | "landslide" | "ice" | "dust" | "temperature" | "tsunami" | "other";

export interface EarthEvent {
  id: string;
  kind: EventKind;
  title: string;
  lat: number;
  lon: number;
  startedAt: string;
  updatedAt: string | null;
  provider: "USGS" | "GDACS" | "NASA EONET" | "NOAA NHC";
  /** The provider's own severity wording. Never derived by us. */
  severity: string | null;
  /** Provider alert colour when one is published. */
  alert: "green" | "yellow" | "orange" | "red" | null;
  magnitude: number | null;
  depthKm: number | null;
  open: boolean;
  url: string;
  track?: [lon: number, lat: number, time: string][];
}
