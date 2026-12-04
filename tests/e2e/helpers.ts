import { gzipSync } from "node:zlib";
import { expect, type Page } from "@playwright/test";

/** A small synthetic grid so layer tests do not wait on NOAA. Everything else in these tests uses the real providers. */
function grid(field: string, time: string | null) {
  const vector = /wind|currents/.test(field), nx = 72, ny = 37, n = nx * ny;
  const at = time ?? new Date().toISOString();
  const header = JSON.stringify({ field, nx, ny, lon0: 0, lat0: 90, dLon: 5, dLat: -5, components: vector ? 2 : 1, scale: 0.1, offset: 0, unit: "", source: { dataset: "gfs", classification: "FORECAST", status: "FORECAST", observedAt: at, publishedAt: at, retrievedAt: at, stale: false } });
  const len = Math.ceil(header.length / 4) * 4;
  const b = Buffer.alloc(4 + len + n * 2 * (vector ? 2 : 1));
  b.writeUInt32LE(len, 0);
  b.write(header.padEnd(len), 4);
  for (let k = 0; k < (vector ? 2 : 1); k++) b[4 + len + k * n * 2 + n] = 100; // first difference 100, the rest 0: 10.0 everywhere
  return gzipSync(b);
}

export async function open(page: Page, path: string) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/field/**", (r) => {
    const u = new URL(r.request().url());
    return r.fulfill({ contentType: "application/gzip", body: grid(u.pathname.split("/").pop()!, u.searchParams.get("time")) });
  });
  // The map engine from disk: the same files the app fetches from the CDN, without waiting for the line.
  await page.route("https://cdn.jsdelivr.net/npm/maplibre-gl@*/dist/*", (r) => r.fulfill({ path: `node_modules/maplibre-gl/dist/${r.request().url().split("/").pop()}`, headers: { "access-control-allow-origin": "*", "content-type": "text/javascript" } }));
  await page.goto(path);
  await expect(page.locator(".maplibregl-canvas")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /^Loading$/ })).toHaveCount(0);
  return errors;
}
