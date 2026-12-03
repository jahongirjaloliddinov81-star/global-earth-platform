import { gzipSync } from "node:zlib";
import { expect, type Page } from "@playwright/test";

/** A small synthetic grid so layer tests do not wait on NOAA. Everything else in these tests uses the real providers. */
function grid(field: string, time: string | null) {
  const vector = /wind|currents/.test(field), nx = 72, ny = 37, n = nx * ny;
  const at = time ?? new Date().toISOString();
  const header = JSON.stringify({ field, nx, ny, lon0: 0, lat0: 90, dLon: 5, dLat: -5, components: vector ? 2 : 1, scale: 0.1, offset: 0, unit: "", source: { dataset: "gfs", classification: "FORECAST", status: "FORECAST", observedAt: at, publishedAt: at, retrievedAt: at, stale: false } });
  const len = Math.ceil(header.length / 4) * 4;
  const b = Buffer.alloc(4 + len + n * 2 * (vector ? 2 : 1), 0x20);
  b.writeUInt32LE(len, 0);
  b.write(header, 4);
  for (let i = 0; i < n * (vector ? 2 : 1); i++) b.writeInt16LE(100, 4 + len + i * 2); // 10.0 everywhere
  return gzipSync(b);
}

export async function open(page: Page, path: string) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/field/**", (r) => {
    const u = new URL(r.request().url());
    return r.fulfill({ contentType: "application/gzip", body: grid(u.pathname.split("/").pop()!, u.searchParams.get("time")) });
  });
  await page.goto(path);
  await expect(page.locator(".maplibregl-canvas")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /^Loading$/ })).toHaveCount(0);
  return errors;
}
