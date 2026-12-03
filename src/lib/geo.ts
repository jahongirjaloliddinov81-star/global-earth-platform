const RAD = Math.PI / 180;
export const EARTH_RADIUS_M = 6371008.8;

export const wrapLon = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

/** Web Mercator in the 0..1 world square. Valid beyond ±85° for globe geometry. */
export const mercX = (lon: number) => (lon + 180) / 360;
export const mercY = (lat: number) => {
  const l = Math.max(-89.99, Math.min(89.99, lat)) * RAD;
  return 0.5 - Math.log(Math.tan(Math.PI / 4 + l / 2)) / (2 * Math.PI);
};

export function distanceKm(aLat: number, aLon: number, bLat: number, bLon: number) {
  const dLat = (bLat - aLat) * RAD;
  const dLon = (bLon - aLon) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * RAD) * Math.cos(bLat * RAD) * Math.sin(dLon / 2) ** 2;
  return (2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))) / 1000;
}

/** Speed and meteorological direction (degrees the wind blows FROM) of an eastward/northward vector. */
export function uvToWind(u: number, v: number) {
  return { speed: Math.hypot(u, v), from: (Math.atan2(-u, -v) / RAD + 360) % 360 };
}

/** Oceanographic convention: degrees the current flows TOWARDS. */
export function uvToCurrent(u: number, v: number) {
  return { speed: Math.hypot(u, v), toward: (Math.atan2(u, v) / RAD + 360) % 360 };
}

/** Move a lon/lat by an eastward/northward velocity (m/s) for dt seconds. */
export function advect(lon: number, lat: number, u: number, v: number, dt: number): [number, number] {
  const k = dt / EARTH_RADIUS_M / RAD;
  const cos = Math.max(0.02, Math.cos(lat * RAD));
  return [wrapLon(lon + (u * k) / cos), lat + v * k];
}

const POINTS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
export const compass = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

export function formatCoord(lat: number, lon: number, digits = 3) {
  const l = wrapLon(lon);
  return `${Math.abs(lat).toFixed(digits)}° ${lat >= 0 ? "N" : "S"}, ${Math.abs(l).toFixed(digits)}° ${l >= 0 ? "E" : "W"}`;
}

/** Accepts "41.3, 69.2", "41.3N 69.2E", "S 33.9 W 18.4". Returns null for anything else. */
export function parseCoord(q: string): { lat: number; lon: number } | null {
  const m = q.trim().toUpperCase().replace(/°/g, "")
    .match(/^([NS])?\s*([+-]?\d{1,2}(?:\.\d+)?)\s*([NS])?\s*[,;\s]\s*([EW])?\s*([+-]?\d{1,3}(?:\.\d+)?)\s*([EW])?$/);
  if (!m) return null;
  const lat = Number(m[2]) * ((m[1] ?? m[3]) === "S" ? -1 : 1);
  const lon = Number(m[5]) * ((m[4] ?? m[6]) === "W" ? -1 : 1);
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

const daysSinceJ2000 = (t: Date) => t.getTime() / 86400000 + 2440587.5 - 2451545;

/** Sun's ecliptic longitude in degrees. Low-precision almanac formula, about 0.01° this century. */
function eclipticLongitude(n: number) {
  const g = (357.528 + 0.9856003 * n) * RAD;
  return (((280.46 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) % 360) + 360) % 360;
}

/** Where the Sun is directly overhead. */
export function subsolarPoint(t: Date): { lat: number; lon: number } {
  const n = daysSinceJ2000(t);
  const lambda = eclipticLongitude(n) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) / RAD;
  const gmst = (18.697374558 + 24.06570982441908 * n) * 15;
  return { lat: Math.asin(Math.sin(eps) * Math.sin(lambda)) / RAD, lon: wrapLon(ra - gmst) };
}

/** Solar elevation angle in degrees, without refraction. */
export function solarElevation(lat: number, lon: number, t: Date) {
  const s = subsolarPoint(t);
  const sin = Math.sin(lat * RAD) * Math.sin(s.lat * RAD) +
    Math.cos(lat * RAD) * Math.cos(s.lat * RAD) * Math.cos((lon - s.lon) * RAD);
  return Math.asin(Math.max(-1, Math.min(1, sin))) / RAD;
}

/** Hours of daylight with standard refraction, from the solar declination on that day. */
export function dayLengthHours(lat: number, t: Date) {
  const dec = subsolarPoint(t).lat * RAD;
  const c = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * Math.sin(dec)) / (Math.cos(lat * RAD) * Math.cos(dec));
  if (c <= -1) return 24;
  if (c >= 1) return 0;
  return (2 * Math.acos(c)) / RAD / 15;
}

const PHASES = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"];
const SYNODIC = 29.530588853;
/** From the mean lunation; within about 14 hours of the true phase. */
export function moonPhase(t: Date) {
  const age = (((t.getTime() - Date.UTC(2000, 0, 6, 18, 14)) / 86400000) % SYNODIC + SYNODIC) % SYNODIC;
  const f = age / SYNODIC;
  return { fraction: f, illuminated: (1 - Math.cos(2 * Math.PI * f)) / 2, name: PHASES[Math.round(f * 8) % 8] };
}

export type Season = "spring" | "summer" | "autumn" | "winter";
const NORTH: Season[] = ["spring", "summer", "autumn", "winter"];
/** Astronomical season. Says nothing about the local climate. */
export function astronomicalSeason(lat: number, t: Date): Season {
  const quarter = Math.floor(eclipticLongitude(daysSinceJ2000(t)) / 90);
  return NORTH[(quarter + (lat >= 0 ? 0 : 2)) % 4];
}
