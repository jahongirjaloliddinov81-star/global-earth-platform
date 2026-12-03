// Screenshots a page and reports console errors and failed requests.
// Usage: node scripts/shot.mjs <path> <out.png> [WIDTHxHEIGHT] [wait ms] [js to run first]
import { chromium } from "@playwright/test";
const [path = "/", out = "shot.png", size = "1440x900", wait = "9000", js] = process.argv.slice(2);
const [width, height] = size.split("x").map(Number);
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 760 });
const seen = new Set();
const log = (s) => { if (!seen.has(s)) { seen.add(s); console.log(s.slice(0, 400)); } };
page.on("console", (m) => { if (["error", "warning"].includes(m.type())) log(`[${m.type()}] ${m.text()}`); });
page.on("pageerror", (e) => log(`[pageerror] ${e.stack ?? e}`));
page.on("response", (r) => { if (r.status() >= 400) log(`[${r.status()}] ${r.url()}`); });
await page.goto((process.env.BASE ?? "http://localhost:3210") + path, { waitUntil: "domcontentloaded", timeout: 90000 });
await page.waitForTimeout(Number(wait));
if (js) { console.log("js:", JSON.stringify(await page.evaluate(js))); await page.waitForTimeout(4000); }
await page.screenshot({ path: out });
await browser.close();
