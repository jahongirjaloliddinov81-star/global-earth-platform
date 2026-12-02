const RAD = Math.PI / 180;

/** Point where the sun is overhead (NOAA low-precision formula, good to about 0.01 degrees). */
export function subsolarPoint(time: number): { lat: number; lon: number } {
  const d = (time - Date.UTC(2000, 0, 1, 12)) / 86_400_000;
  const g = (357.529 + 0.98560028 * d) * RAD;
  const q = 280.459 + 0.98564736 * d;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ascension = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / RAD;
  const sidereal = 280.46061837 + 360.98564736629 * d;
  const lon = ((((ascension - sidereal + 180) % 360) + 360) % 360) - 180;
  return { lat: Math.asin(Math.sin(e) * Math.sin(l)) / RAD, lon };
}

/** Night side as polygons, one per twilight stage, for a map layer. */
export function nightPolygons(time: number): GeoJSON.FeatureCollection {
  const sun = subsolarPoint(time);
  const decl = (Math.abs(sun.lat) < 0.1 ? Math.sign(sun.lat || 1) * 0.1 : sun.lat) * RAD;
  // From sunset (0 degrees) to the end of astronomical twilight (-18 degrees), each polygon adding a little darkness.
  const features = [0, -2, -4, -6, -8, -10, -12, -14, -16, -18].map((altitude): GeoJSON.Feature => {
    const h = Math.sin(altitude * RAD);
    const edge: [number, number][] = [];
    for (let lon = -180; lon <= 180; lon += 2) {
      // Solve sin(h) = sin(lat) sin(decl) + cos(lat) cos(decl) cos(hour angle) for lat.
      const a = Math.sin(decl);
      const b = Math.cos(decl) * Math.cos((lon - sun.lon) * RAD);
      const r = Math.hypot(a, b);
      const base = Math.atan2(a, b) / RAD;
      const swing = Math.acos(Math.max(-1, Math.min(1, h / r))) / RAD;
      const lat = decl > 0 ? base - swing : base + swing;
      edge.push([lon, Math.max(-89.9, Math.min(89.9, lat))]);
    }
    const pole = decl > 0 ? -89.9 : 89.9;
    const ring = [...edge, [180, pole], [-180, pole], edge[0]];
    return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } };
  });
  return { type: "FeatureCollection", features };
}
