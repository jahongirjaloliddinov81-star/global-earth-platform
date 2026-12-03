import { expect, test } from "@playwright/test";
import { open } from "./helpers";

test("phone: menu, sheet and no sideways scrolling", async ({ page }) => {
  await open(page, "/weather?pin=41.31,69.28");
  await expect(page.locator("#panel")).toContainText("Hour by hour");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const height = async () => (await page.locator("#panel").boundingBox())!.height;
  const half = await height();
  await page.getByRole("button", { name: "Expand panel" }).click();
  await expect.poll(height).toBeGreaterThan(half * 1.5);
  await page.getByRole("button", { name: "Lower panel" }).click();
  await page.getByRole("button", { name: "Lower panel" }).click();
  await expect.poll(height).toBeLessThan(60);
  await expect(page.getByRole("region", { name: "Timeline" })).toBeVisible();
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("link", { name: "Space weather" }).click();
  await expect(page.locator("#panel")).toContainText("Weather from the Sun");
});
