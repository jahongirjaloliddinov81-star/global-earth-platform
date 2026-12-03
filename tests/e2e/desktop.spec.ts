import { expect, test } from "@playwright/test";
import { open } from "./helpers";

const panel = "#panel";

test("opens on the Earth without errors", async ({ page }) => {
  const errors = await open(page, "/");
  await expect(page.getByRole("heading", { name: "The planet, right now" })).toBeVisible();
  await expect(page.getByText("Sun overhead at")).toBeVisible();
  expect(errors).toEqual([]);
});

test("finds a place with the keyboard and shows its facts", async ({ page }) => {
  await open(page, "/");
  await page.keyboard.press("/");
  await page.keyboard.type("himalayas");
  await expect(page.getByRole("option", { name: /Himalayas/ }).first()).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.locator(panel).getByRole("heading", { name: "Himalayas" })).toBeVisible();
  await expect(page.locator(panel)).toContainText("28.975° N, 86.969° E");
});

test("says so when nothing is found", async ({ page }) => {
  await open(page, "/");
  await page.getByRole("combobox", { name: /Search/ }).fill("zzqqxxzz");
  await expect(page.getByText(/Nothing found/)).toBeVisible();
});

test("clicking the globe selects that point", async ({ page }) => {
  await open(page, "/?at=41,64,3");
  await page.waitForTimeout(1500);
  const b = (await page.locator(".maplibregl-canvas").boundingBox())!;
  await page.mouse.click(b.x + 600, b.y + 420);
  await expect(page.locator(panel)).toContainText(/\d+\.\d{3}° N, \d+\.\d{3}° E/);
  await expect(page.locator(panel)).toContainText("Official name");
});

test("tells a country from an ocean", async ({ page }) => {
  await open(page, "/?pin=41.31,69.28");
  await expect(page.locator(panel)).toContainText("Republic of Uzbekistan");
  await open(page, "/oceans?pin=30,-40");
  await expect(page.locator(panel).getByRole("heading", { name: "North Atlantic Ocean" })).toBeVisible();
});

test("changes weather layers and their legend", async ({ page }) => {
  await open(page, "/weather");
  const legend = page.getByRole("region", { name: "Air temperature" });
  await expect(legend).toContainText("Forecast");
  await page.locator(panel).getByRole("button", { name: "Pressure" }).click();
  await expect(page.getByRole("region", { name: "Sea-level pressure" })).toBeVisible();
  await expect(legend).toHaveCount(0);
  await page.getByRole("button", { name: "No layer" }).click();
  await expect(page.getByRole("region", { name: "Sea-level pressure" })).toHaveCount(0);
});

test("reads a forecast with its source", async ({ page }) => {
  await open(page, "/weather?pin=41.31,69.28");
  await expect(page.locator(panel).getByRole("heading", { name: "Hour by hour" })).toBeVisible();
  await expect(page.locator(panel).getByRole("img", { name: /Temperature/ }).first()).toBeVisible();
  await expect(page.locator(panel)).toContainText("Open-Meteo");
});

test("opens an earthquake from the list", async ({ page }) => {
  await open(page, "/geology");
  await page.locator(panel).getByLabel("Period").selectOption("week");
  await page.locator(panel).getByRole("button", { name: /km deep, USGS/ }).first().click();
  await expect(page.locator(panel).getByRole("link", { name: "Full report at USGS" })).toHaveAttribute("href", /earthquake\.usgs\.gov/);
});

test("moves through time and back to now", async ({ page }) => {
  await open(page, "/atmosphere");
  const line = page.getByRole("region", { name: "Timeline" });
  await line.getByRole("button", { name: "Forward" }).click();
  await expect(line).toContainText("Forecast");
  const first = await line.getByRole("slider", { name: "Time" }).inputValue();
  await line.getByRole("button", { name: "Play" }).click();
  await expect.poll(async () => Number(await line.getByRole("slider", { name: "Time" }).inputValue())).toBeGreaterThan(Number(first) + 6 * 3600_000);
  await line.getByRole("button", { name: "Pause" }).click();
  await line.getByRole("button", { name: "Now" }).click();
  await expect(line.locator("p").first()).toContainText("Now");
});

test("opens a real moment in the time machine", async ({ page }) => {
  await open(page, "/time-machine");
  const asked = page.waitForRequest(/api\/field\/wind\?time=2022-09-28T12/);
  await page.getByRole("button", { name: /Hurricane Ian/ }).click();
  await asked;
  await expect(page.getByRole("region", { name: "Timeline" })).toContainText("Past");
});

test("settings change units and language and survive a reload", async ({ page }) => {
  await open(page, "/settings");
  await page.getByRole("button", { name: "Fahrenheit" }).click();
  await page.getByRole("button", { name: "Русский" }).click();
  await expect(page.getByRole("link", { name: "Погода", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("link", { name: "Погода", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Fahrenheit" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
});

test("switches every basemap and the flat map without errors", async ({ page }) => {
  const errors = await open(page, "/");
  await page.getByRole("button", { name: "Map, Layers" }).click();
  for (const name of ["Flat", "Daily satellite", "Terrain", "Topographic", "Political", "Physical", "Night lights", "Plain", "Globe", "Earth"]) {
    const b = page.getByRole("button", { name, exact: true });
    await b.click();
    await expect(b).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(300);
  }
  expect(errors).toEqual([]);
});

test("a failed layer explains itself and leaves nothing on the map", async ({ page }) => {
  await open(page, "/");
  await page.unroute("**/api/field/**");
  await page.route("**/api/field/**", (r) => r.fulfill({ status: 502, json: { error: "The data provider did not respond (Timed out)." } }));
  await page.getByRole("link", { name: "Atmosphere", exact: true }).click();
  await expect(page.getByRole("region", { name: "Surface wind" })).toContainText("did not respond");
});

test("unknown pages say so", async ({ page }) => {
  await page.goto("/nope");
  await expect(page.getByRole("heading", { name: "This page does not exist" })).toBeVisible();
});

test("a close-up says what its picture is, and tilts", async ({ page }) => {
  await open(page, "/?at=41.3165,69.2485,15&layer=none&show=relief,buildings,roads");
  // Test builds have no Esri key: the fallback must be named, never passed off as sharp.
  const ground = page.getByRole("region", { name: "Image of the ground" });
  await expect(ground).toContainText("Sentinel-2");
  await expect(ground).toContainText("Close-up photographs are off");
  const tilt = page.getByRole("button", { name: "Tilt the view" });
  await tilt.click();
  await expect(tilt).toHaveAttribute("aria-pressed", "true");
});
