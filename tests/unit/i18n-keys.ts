// Reads the source and lists every sentence people can see, so the test can tell when one has no translation.
import fs from "node:fs";
import ts from "typescript";
import { DATASETS } from "@/lib/datasets";
import { FIELDS } from "@/lib/fields";
import { GIBS } from "@/lib/gibs";

const FILES = ["panels", "ui"].flatMap((d) => fs.readdirSync(`src/${d}`).map((f) => `src/${d}/${f}`)).filter((f) => f.endsWith(".tsx"));
/** Components that translate these properties themselves. */
const PROPS = new Set(["label", "title", "prompt", "what", "atLabel"]);
const SELF = new Set(["Intro", "Empty"]);
/** Lists of words at the top of a file that are translated where they are used. */
const LISTS = new Set(["RIVERS", "MOMENTS", "EAQI", "AIR", "POLLEN", "STATUS", "SCALE", "LEVEL", "WORD", "TYPE", "SENTINEL", "MARBLE", "DAILY", "TRY"]);
/** Same in every language: names, formulas, codes. */
const SAME = /^(ATMOSPHERE|3D|Kp|Bz|Esri|UTC|M|PM10|PM2\.5|Celsius|Fahrenheit|MRI-AGCM3-2-S|0\.1-0\.8 nm|NASA EOSDIS GIBS|NASA Blue Marble|Copernicus DEM GLO-90|km\/h|m\/s|mph|2026|2012|[^A-Za-z]*|[a-z0-9_]+_[a-z0-9_]*|\d{4}-\d\d-\d\d.*|[a-z]{2,})$/;

/** Faults in a provider's file. They appear inside "The data provider did not respond (…)" and help whoever repairs it. */
const INTERNAL = /^(GRIB2|DAP2|Not a GRIB2|Unexpected|The file had|No sea ice rows|No SWPC|Response |Unknown (dataset|indicator|feature)|MODELLED|CC BY 4\.0$|ODC-By|SMAP$|Locationforecast|pm10|µg)/;
/** Words that come with the data or are put together in code. */
const WORDS = `Data credits|now|today|Map|Land cover|Vegetation|observed|event|spring|summer|autumn|winter|none|minor|moderate|strong|severe|extreme|earthquake|volcano|wildfire|flood|cyclone|storm|drought|landslide|ice|dust|temperature|tsunami|other|green|yellow|orange|red|advisory|watch|warning|normal|observation|satellite|forecast|modelled|reanalysis|projection|reference|estimated|knots|Loaded by the browser|Bundled|Projection|
River|Mountain|Lake|Island|Country|Reservoir|Sea|Plateau|Desert|Cape|Coast|Plain|Delta|Peninsula|Basin|Ocean|Continent|Valley|Lowland|Isthmus|Wetland|Gorge|Foothills|Depression|City|Place|Airport|Village|Town|Hamlet|Suburb|Neighbourhood|District|County|State|Province|Locality|Street|House|Square|School|Kindergarten|University|College|Hospital|Clinic|Doctors|Dentist|Pharmacy|Supermarket|Mall|Marketplace|Convenience|Shop|Bakery|Clothes|Restaurant|Cafe|Fast food|Bar|Hotel|Hostel|Guest house|Bank|Atm|Fuel|Place of worship|Park|Garden|Stadium|Sports centre|Museum|Library|Cinema|Theatre|Police|Fire station|Post office|Parking|Station|Bus station|Bus stop|Subway entrance|Aerodrome|Tower|Monument|Memorial|Attraction|Government|Office|Townhall|Courthouse|Company|Apartments|Residential|Commercial|Industrial|Retail|Cemetery|Primary|Secondary|Tertiary|Trunk|Motorway|Water|Stream|Canal|Peak|Wood|Forest|Beach|
Africa|Asia|Europe|North America|South America|Oceania|Antarctica|Seven seas (open ocean)|Caribbean|Eastern Africa|Western Asia|Western Africa|Southern Europe|Northern Europe|South-Eastern Asia|Eastern Europe|Southern Asia|Polynesia|Western Europe|Middle Africa|Eastern Asia|Central America|Micronesia|Northern Africa|Melanesia|Central Asia|Northern America|Southern Africa|Australia and New Zealand|Sovereign country|Dependency|Disputed|Indeterminate|Sovereignty|
Stratovolcano|Volcanic field|Stratovolcano(es)|Shield|Caldera|Complex|Fissure vent(s)|Pyroclastic cone(s)|Lava dome(s)|Fissure vent|Shield(s)|Compound|Pyroclastic cone|Caldera(s)|Lava dome|Maar(s)|Maar|Crater rows|Tuff cone(s)|Cone|Subduction zone|Intraplate|Rift zone|Continental crust (> 25 km)|Oceanic crust (< 15 km)|Intermediate crust (15-25 km)|Crustal thickness unknown`.split(/[|\n]/);

export function collect() {
  const keys = new Set<string>(), bare: string[] = [];
  const add = (s: string) => { const t = s.trim(); if (t && !SAME.test(t) && !INTERNAL.test(t)) keys.add(t); };
  const literals = (n: ts.Node, f: (s: string) => void) => { if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) f(n.text); else ts.forEachChild(n, (c) => literals(c, f)); };
  /** The strings an expression can turn into: a ? "x" : b ?? "y", but not a === "x". */
  const results = (n: ts.Expression) => {
    if (ts.isStringLiteral(n)) add2(n.text);
    else if (ts.isConditionalExpression(n)) { results(n.whenTrue); results(n.whenFalse); }
    else if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) { results(n.left); results(n.right); }
    else if (ts.isParenthesizedExpression(n)) results(n.expression);
  };
  const add2 = (s: string) => { if (s.trim()) keys.add(s.trim()); }; // short words inside tr() count too

  for (const f of FILES) {
    const sf = ts.createSourceFile(f, fs.readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const tag = (n: ts.Node) => (ts.isJsxElement(n) ? n.openingElement.tagName.getText() : "");
    const walk = (n: ts.Node): void => {
      if (ts.isCallExpression(n) && /^tr(Any)?$/.test(n.expression.getText()) && n.arguments[0]) results(n.arguments[0]);
      if (ts.isPropertyAssignment(n) && n.name.getText() === "text") results(n.initializer);
      if (ts.isJsxText(n)) {
        const t = n.text.replace(/\s*\n\s*/g, " ").replace(/&apos;/g, "'").trim();
        if (SELF.has(tag(n.parent))) add(t);
        else if (t && !SAME.test(t) && /[A-Za-z]{2}/.test(t)) bare.push(`${f}:${sf.getLineAndCharacterOfPosition(n.end).line + 1} ${t}`);
      }
      if (ts.isJsxAttribute(n) && n.initializer) {
        const owner = n.parent.parent.tagName.getText(), name = n.name.getText();
        if (ts.isStringLiteral(n.initializer)) {
          if (/^[A-Z]/.test(owner) && PROPS.has(name) && !["Icon"].includes(owner)) add(n.initializer.text);
          else if (/^[a-z]/.test(owner) && ["aria-label", "title", "placeholder", "alt"].includes(name) && !SAME.test(n.initializer.text)) bare.push(`${f}: ${name}="${n.initializer.text}"`);
        } else if (/^[A-Z]/.test(owner) && PROPS.has(name) && ts.isJsxExpression(n.initializer) && n.initializer.expression) results(n.initializer.expression);
        if ((owner === "Chart" && ["series", "band", "hline"].includes(name)) || (owner === "Choice" && name === "options") || (owner === "Key" && name === "items")) {
          const inner = (m: ts.Node): void => {
            if (ts.isPropertyAssignment(m) && /^(name|label)$/.test(m.name.getText()) && ts.isStringLiteral(m.initializer)) add(m.initializer.text);
            else if (owner !== "Chart" && ts.isArrayLiteralExpression(m) && m.elements.length === 2 && ts.isStringLiteral(m.elements[1])) add(m.elements[1].text);
            ts.forEachChild(m, inner);
          };
          inner(n.initializer);
        }
      }
      if (ts.isVariableDeclaration(n) && LISTS.has(n.name.getText()) && n.initializer) literals(n.initializer, add);
      ts.forEachChild(n, walk);
    };
    walk(sf);
  }
  WORDS.filter(Boolean).forEach(add2);
  for (const f of FIELDS) [f.label, f.short, f.about].forEach(add);
  for (const g of GIBS) [g.label, g.about, g.instrument].forEach(add);
  for (const d of Object.values(DATASETS)) [d.name, d.coverage, d.spatial, d.temporal, d.updates, d.license].forEach(add);
  // Sentences our own server and libraries write.
  for (const f of [...fs.readdirSync("src/server").map((x) => `src/server/${x}`), "src/lib/api.ts", "src/lib/account.ts", "src/lib/climate.ts", "src/lib/geo.ts", "src/lib/places.ts", "src/map/imagery.ts"]) {
    const src = fs.readFileSync(f, "utf8");
    for (const m of src.matchAll(/(?:HttpError\(\d+, |UpstreamError\(|ApiError\(|note: |note = |label: |error: |new Error\(|\? )"([A-Z][^"\\]{6,})"/g)) add(m[1]);
    for (const m of src.matchAll(/(?:NAMES|WEATHER|PHASES|NHC_CLASS)\b[^=]*= [[{]([\s\S]*?)[\]}];/g)) for (const s of m[1].matchAll(/"([^"]+)"/g)) add(s[1]);
  }
  return { keys: [...keys].sort(), bare };
}
