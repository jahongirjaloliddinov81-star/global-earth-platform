// Opens every section with a place selected, reports errors, and saves a screenshot and the panel text of each.
// Usage: BASE=http://localhost:3211 node scripts/sweep.mjs <out dir> [section ...]
import fs from "node:fs";
import { chromium } from "@playwright/test";
const [out, ...only] = process.argv.slice(2);
const base = process.env.BASE ?? "http://localhost:3210";
const PINS = { weather: "41.31,69.28", oceans: "30,-40", geology: "35.7,139.7", hydrology: "-1.95,-55.51", climate: "41.31,69.28", "": "41.31,69.28" };
const ALL = ["", "weather", "atmosphere", "oceans", "geology", "hydrology", "cryosphere", "climate", "disasters", "satellite", "space-weather", "time-machine", "data-center", "settings"];
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
for (const s of only.length ? ALL.filter((x) => only.includes(x || "explore")) : ALL) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const seen = new Set();
  const log = (m) => seen.add(m.slice(0, 260));
  page.on("console", (m) => { if (m.type() === "error") log(`console: ${m.text()}`); });
  page.on("pageerror", (e) => log(`pageerror: ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 400) log(`${r.status()} ${r.url()}`); });
  // `pin` alone keeps the section's own layers; open a closed sub-section so its requests are exercised too.
  await page.goto(`${base}/${s}${s in PINS ? `?pin=${PINS[s]}` : ""}`, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForTimeout(13000);
  for (const name of ["Compare models and ensemble", "Compare with 1950 to 1979", "Load the projection"]) {
    const b = page.getByRole("button", { name });
    if (await b.count()) await b.click();
  }
  await page.waitForTimeout(6000);
  const text = await page.locator("#panel").innerText();
  const name = s || "explore";
  fs.writeFileSync(`${out}/${name}.txt`, text);
  await page.screenshot({ path: `${out}/${name}.png` });
  console.log(`${name}: ${text.length} chars, ${await page.locator("#panel .breathe").count()} still loading, ${await page.locator("#panel [role=alert]").count()} errors shown`);
  for (const m of seen) console.log("   ", m);
  await page.close();
}
await browser.close();
