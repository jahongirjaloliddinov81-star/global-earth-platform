// Panel text. The English sentence is the key, so the code stays readable and a missing translation shows English, never a blank.
// tests/unit/i18n.test.ts reads the source and fails when any sentence lacks an Uzbek or Russian version.
import { compass, formatCoord, wrapLon } from "@/lib/geo";
import type { Lang } from "@/lib/store";

export interface Language {
  text: Record<string, string>;
  /** Text that comes from data providers with names and numbers inside: "Forest fires in {a}". Tried in order. */
  patterns: [english: string, own: string][];
  units: Record<string, string>;
  /** Oceans, mountains and other named features, by their English name. */
  places: Record<string, string>;
  /** For the many smaller ones: "{a} Desert". */
  placePatterns: [english: string, own: string][];
  /** For languages browsers do not know. Countries by their two-letter code; dates as months, their short forms and weekdays from Sunday. */
  countries?: Record<string, string>;
  dates?: { months: string[]; short: string[]; days: string[] };
  /** Cities, for the map, where its data has no names in this language. */
  cities?: Record<string, string>;
  /** Eight or sixteen directions clockwise from north, then the short forms used where there is no room. */
  compass: string[];
  compassShort: string[];
  /** North, south, east, west after a coordinate. */
  sides: [n: string, s: string, e: string, w: string];
}

const LOCALE: Record<Lang, string> = { en: "en-GB", uz: "uz-Latn-UZ", ru: "ru-RU" };
let current: Language | null = null;
let lang: Lang = "en";
let version = 0;
const subs = new Set<() => void>();
export const languageVersion = { get: () => version, subscribe: (f: () => void) => { subs.add(f); return () => void subs.delete(f); } };

const locale = () => LOCALE[lang];
export const cityNames = () => current?.cities ?? {};

/** Dates and numbers go through these two, never through toLocaleString: browsers print Uzbek dates as "M12 6, Sun". */
export function dateText(t: number | string | Date, o: Intl.DateTimeFormatOptions): string {
  const at = new Date(t), own = current?.dates;
  if (!own) return at.toLocaleString(locale(), o);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", o).formatToParts(at).map((x) => [x.type, x.value]));
  const n = Number(new Intl.DateTimeFormat("en-GB", { month: "numeric", timeZone: o.timeZone }).format(at)) - 1;
  const month = (o.month || o.day) && (o.month === "long" ? own.months : own.short)[n]; // "4" alone says little, so a day brings its month
  const day = p.weekday && own.days[["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday.slice(0, 3))];
  const date = [p.day ? `${p.day}-${month}` : month, p.year].filter(Boolean).join(" ");
  return [[day, date].filter(Boolean).join(", "), [p.hour && `${p.hour}:${p.minute}`, p.timeZoneName].filter(Boolean).join(" ")].filter(Boolean).join(", ");
}
export function numText(v: number, min = 0, max = min): string {
  const o = { minimumFractionDigits: min, maximumFractionDigits: max };
  if (!current?.dates) return v.toLocaleString(locale(), o);
  return v.toLocaleString("en-GB", o).replace(/[,.]/g, (c) => (c === "," ? "\u00a0" : ","));
}
export const isEnglish = () => lang === "en";

/** The dictionary is a separate download, so readers of English never pay for the others. */
export async function setLanguage(next: Lang) {
  // The page arrives in English. Changing words before the panel has taken it over would make React throw that panel away.
  if (next !== "en") await panel;
  const load = async (): Promise<Language | null> => (next === "uz" ? (await import("./uz")).default : next === "ru" ? (await import("./ru")).default : null);
  const d = await load();
  apply(next, d);
}
export function apply(next: Lang, d: Language | null) {
  if (next === lang && d === current) return;
  lang = next;
  current = d;
  rules = null;
  regions = null;
  version++;
  subs.forEach((f) => f());
}

let ready = () => {};
const panel = new Promise<void>((r) => { ready = r; });
/** Every panel calls this from an effect once it is alive in the page. */
export const panelShown = () => ready();

const fill = (s: string, v?: Record<string, string | number>) => (v ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m)) : s);

/** Translate one of our own sentences. Call it while rendering, not once at start-up. */
export const tr = (english: string, vars?: Record<string, string | number>) => fill(current && Object.hasOwn(current.text, english) ? current.text[english] : english, vars);

/** Names of countries come from the browser, for every language it knows. */
let regions: { own: Intl.DisplayNames; code: Map<string, string> } | null = null;
const ALIAS: Record<string, string> = {
  "Russian Federation": "RU", "Republic of Korea": "KR", "Dem. Rep. Korea": "KP", "Democratic Republic of the Congo": "CD", "Republic of the Congo": "CG", "Lao PDR": "LA", "Czech Republic": "CZ", "Brunei Darussalam": "BN",
  "The Gambia": "GM", "Côte d'Ivoire": "CI", "Ivory Coast": "CI", "Macedonia": "MK", "Burma": "MM", "Myanmar": "MM", "Turkey": "TR", "Turkiye": "TR", "Viet Nam": "VN", "Syrian Arab Republic": "SY", "Iran (Islamic Republic of)": "IR", "Bolivia (Plurinational State of)": "BO",
  "Venezuela (Bolivarian Republic of)": "VE", "United Republic of Tanzania": "TZ", "Republic of Moldova": "MD", "DR Congo": "CD", "USA": "US", "UK": "GB", "Hong Kong": "HK", "Macao": "MO", "Palestine": "PS", "Timor-Leste": "TL", "Swaziland": "SZ", "Cabo Verde": "CV", "Saint Martin": "MF",
  "Vatican": "VA", "Federated States of Micronesia": "FM", "United States Virgin Islands": "VI", "South Georgia and the Islands": "GS", "Saint Helena": "SH", "Falkland Islands / Malvinas": "FK", "Turks and Caicos Islands": "TC", "Trinidad and Tobago": "TT", "Kingdom of eSwatini": "SZ",
  "São Tomé and Principe": "ST", "Saint Vincent and the Grenadines": "VC", "Saint Lucia": "LC", "Saint Kitts and Nevis": "KN", "Saint Pierre and Miquelon": "PM", "Wallis and Futuna Islands": "WF", "Saint-Martin": "MF", "Saint-Barthélemy": "BL", "French Southern and Antarctic Lands": "TF",
  "Faeroe Islands": "FO", "Republic of Cabo Verde": "CV", "Bosnia and Herzegovina": "BA", "Heard I. and McDonald Islands": "HM", "Antigua and Barbuda": "AG", "Union of the Comoros": "KM", "Burma (Myanmar)": "MM", "England": "GB",
};
export function country(name: string, iso?: string | null): string {
  if (!current) return name;
  if (!regions) {
    const en = new Intl.DisplayNames("en", { type: "region", fallback: "none" }), code = new Map(Object.entries(ALIAS));
    for (let i = 0; i < 676; i++) {
      const c = String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26)), n = en.of(c);
      if (n && !code.has(n)) code.set(n, c);
    }
    regions = { own: new Intl.DisplayNames(locale(), { type: "region", fallback: "none" }), code };
  }
  // Two groups of Australian islands carry their owner's code.
  const c = iso && (iso !== "AU" || name === "Australia") ? iso : regions.code.get(name);
  return (c && /^[A-Z]{2}$/.test(c) && (current.countries?.[c] ?? regions.own.of(c))) || name;
}

/** A named place: a feature we have translated, else a country, else the name as it is. */
export function place(name: string, iso?: string | null): string {
  if (!current) return name;
  const { cities = {} } = current;
  if (Object.hasOwn(current.places, name)) return current.places[name];
  if (Object.hasOwn(cities, name)) return cities[name];
  const c = country(name, iso);
  if (c !== name) return c;
  for (const [en, own] of current.placePatterns) {
    const [before, after] = en.split("{a}");
    if (name.length > before.length + after.length && name.startsWith(before) && name.endsWith(after)) {
      const inner = name.slice(before.length, name.length - after.length);
      return own.replace("{a}", Object.hasOwn(cities, inner) ? cities[inner] : inner);
    }
  }
  return name;
}

/** Translate text that a data provider or our server wrote: our sentences, then the patterns, then names, part by part. */
let rules: { re: RegExp; keys: string[]; own: string }[] | null = null;
export function trAny(s: string, depth = 0): string {
  if (!current || !s) return s;
  // Providers write "Tropical Storm" where we write "Tropical storm".
  for (const k of [s, s.charAt(0).toUpperCase() + s.slice(1).toLowerCase()]) if (Object.hasOwn(current.text, k)) return current.text[k];
  rules ??= current.patterns.map(([en, own]) => {
    const keys: string[] = [];
    const src = en.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\w+)\}/g, (_, k: string) => { keys.push(k); return k === "n" || /^n\d$/.test(k) ? "([-+\\d., ]*\\d)" : k.startsWith("d") ? "([NSEW]{1,3})" : "(.+?)"; });
    return { re: new RegExp(`^${src}$`, "i"), keys, own };
  });
  if (depth < 4) for (const r of rules) {
    const m = r.re.exec(s);
    if (m) return fill(r.own, Object.fromEntries(r.keys.map((k, i) => [k, k.startsWith("d") && k.length < 3 ? direction(m[i + 1].toUpperCase()) : trAny(m[i + 1], depth + 1)])));
  }
  const whole = place(s);
  if (whole !== s) return whole;
  for (const sep of [", ", "-"]) if (s.includes(sep)) return s.split(sep).map((p) => place(p)).join(sep); // "Chile-Argentina"
  return s;
}

const LETTERS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
const pick = (list: string[] | undefined, deg: number) => list && list[Math.round((((deg % 360) + 360) % 360) / (360 / list.length)) % list.length];
const direction = (letters: string) => pick(current?.compass, LETTERS.indexOf(letters) * 22.5) ?? letters;
export const compassText = (deg: number) => pick(current?.compass, deg) ?? compass(deg);
export const compassShort = (deg: number) => pick(current?.compassShort, deg) ?? compass(deg);

export function coordText(lat: number, lon: number, digits = 3) {
  if (!current) return formatCoord(lat, lon, digits);
  const [n, s, e, w] = current.sides, l = wrapLon(lon);
  return `${Math.abs(lat).toFixed(digits)}° ${lat >= 0 ? n : s}, ${Math.abs(l).toFixed(digits)}° ${l >= 0 ? e : w}`;
}

export const unitText = (u: string) => current?.units[u] ?? u;
