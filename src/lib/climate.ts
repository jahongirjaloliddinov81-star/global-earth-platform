export interface Normals { months: { t: number; p: number }[]; years: number }

/** Average daily ERA5 values into 12 monthly means (°C) and totals (mm per month). Null if any month has no data. */
export function monthlyNormals(time: string[], t: (number | null)[], p: (number | null)[]): Normals | null {
  const acc = Array.from({ length: 12 }, () => ({ t: 0, nt: 0, p: 0, np: 0, keys: new Set<string>() }));
  time.forEach((d, i) => {
    const m = acc[Number(d.slice(5, 7)) - 1];
    m.keys.add(d.slice(0, 7));
    if (t[i] != null) { m.t += t[i]; m.nt++; }
    if (p[i] != null) { m.p += p[i]; m.np++; }
  });
  if (acc.some((m) => !m.nt || !m.np)) return null;
  return {
    // Scaling by the covered share keeps a month with a few missing days from looking dry.
    months: acc.map((m) => ({ t: m.t / m.nt, p: (m.p / m.np) * 30.4375 })),
    years: new Set(time.map((d) => d.slice(0, 4))).size,
  };
}

const NAMES: Record<string, string> = {
  Af: "Tropical rainforest", Am: "Tropical monsoon", Aw: "Tropical savanna",
  BWh: "Hot desert", BWk: "Cold desert", BSh: "Hot semi-arid", BSk: "Cold semi-arid",
  Csa: "Hot-summer Mediterranean", Csb: "Warm-summer Mediterranean", Csc: "Cold-summer Mediterranean",
  Cwa: "Humid subtropical, dry winter", Cwb: "Subtropical highland", Cwc: "Cold subtropical highland",
  Cfa: "Humid subtropical", Cfb: "Temperate oceanic", Cfc: "Subpolar oceanic",
  Dsa: "Continental, hot dry summer", Dsb: "Continental, warm dry summer", Dsc: "Subarctic, dry summer", Dsd: "Severe subarctic, dry summer",
  Dwa: "Continental, hot summer, dry winter", Dwb: "Continental, warm summer, dry winter", Dwc: "Subarctic, dry winter", Dwd: "Severe subarctic, dry winter",
  Dfa: "Hot-summer humid continental", Dfb: "Warm-summer humid continental", Dfc: "Subarctic", Dfd: "Severe subarctic",
  ET: "Tundra", EF: "Ice cap",
};

/** Köppen-Geiger class with the thresholds of Peel et al. (2007) / Beck et al. (2018). */
export function koppen(n: Normals, lat: number): { code: string; name: string } {
  const T = n.months.map((m) => m.t), P = n.months.map((m) => m.p);
  const mat = T.reduce((a, b) => a + b) / 12, map = P.reduce((a, b) => a + b);
  const hot = Math.max(...T), cold = Math.min(...T), warm10 = T.filter((t) => t > 10).length;
  const summer = lat >= 0 ? [3, 4, 5, 6, 7, 8] : [9, 10, 11, 0, 1, 2];
  const S = summer.map((m) => P[m]), W = P.filter((_, m) => !summer.includes(m));
  const share = map ? S.reduce((a, b) => a + b, 0) / map : 0;
  const dryness = share >= 0.7 ? 2 * mat + 28 : share <= 0.3 ? 2 * mat : 2 * mat + 14;
  const done = (code: string) => ({ code, name: NAMES[code] });

  if (hot < 10) return done(hot > 0 ? "ET" : "EF");
  if (map < 10 * dryness) return done(`B${map < 5 * dryness ? "W" : "S"}${mat >= 18 ? "h" : "k"}`);
  if (cold >= 18) {
    const dry = Math.min(...P);
    return done(dry >= 60 ? "Af" : dry >= 100 - map / 25 ? "Am" : "Aw");
  }
  const [sDry, wDry, sWet, wWet] = [Math.min(...S), Math.min(...W), Math.max(...S), Math.max(...W)];
  const dryS = sDry < 40 && sDry < wWet / 3, dryW = wDry < sWet / 10;
  const second = dryS && !(dryW && S.reduce((a, b) => a + b) > W.reduce((a, b) => a + b)) ? "s" : dryW ? "w" : "f";
  const first = cold > 0 ? "C" : "D";
  const third = hot >= 22 ? "a" : warm10 >= 4 ? "b" : first === "D" && cold < -38 ? "d" : "c";
  return done(first + second + third);
}

/** Yearly means, keeping only years with at least 350 valid days so partial years cannot skew a trend. */
export function annual(time: string[], v: (number | null)[], how: "mean" | "sum"): [year: number, value: number][] {
  const acc = new Map<number, [sum: number, n: number]>();
  time.forEach((d, i) => {
    if (v[i] == null) return;
    const y = Number(d.slice(0, 4));
    const a = acc.get(y) ?? [0, 0];
    acc.set(y, [a[0] + v[i], a[1] + 1]);
  });
  return [...acc].filter(([, [, n]]) => n >= 350).map(([y, [s, n]]) => [y, how === "mean" ? s / n : s]);
}

/** Least-squares slope per decade. Null under ten points. */
export function trendPerDecade(pts: [number, number][]): number | null {
  if (pts.length < 10) return null;
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const num = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0), den = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0);
  return (num / den) * 10;
}

/** WMO 4677 subset used by Open-Meteo. */
export const WEATHER: Record<number, string> = {
  0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Freezing fog",
  51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Light freezing drizzle", 57: "Freezing drizzle",
  61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Light freezing rain", 67: "Freezing rain",
  71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains", 80: "Light showers", 81: "Showers", 82: "Violent showers",
  85: "Light snow showers", 86: "Heavy snow showers", 95: "Thunderstorm", 96: "Thunderstorm with hail", 99: "Thunderstorm with heavy hail",
};
