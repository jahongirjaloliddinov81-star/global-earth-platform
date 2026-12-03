import { expect, test } from "@playwright/test";
import { open } from "./helpers";

// Needs a build made with the two NEXT_PUBLIC_SUPABASE_* variables. The account service itself is simulated.
test.skip(!process.env.NEXT_PUBLIC_SUPABASE_URL, "Accounts are not configured");

const user = { id: "11111111-1111-4111-8111-111111111111", aud: "authenticated", role: "authenticated", email: "a@example.com", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const token = `${btoa('{"alg":"HS256"}')}.${btoa(JSON.stringify({ sub: user.id, exp: 4102444800 }))}.x`;

test("sign-in explains a wrong password, then syncs saved places both ways", async ({ page }) => {
  let right = false;
  const saved: { prefs: { favorites: { name: string }[]; history: unknown[] } }[] = [];
  await page.route("**/auth/v1/**", (r) => {
    const u = r.request().url();
    if (u.includes("/token")) return right ? r.fulfill({ json: { access_token: token, token_type: "bearer", expires_in: 3600, expires_at: 4102444800, refresh_token: "r", user } }) : r.fulfill({ status: 400, json: { code: "invalid_credentials", message: "Invalid login credentials" } });
    return u.includes("/logout") ? r.fulfill({ status: 204 }) : r.fulfill({ json: user });
  });
  await page.route("**/rest/v1/user_settings**", (r) => {
    if (r.request().method() === "GET") return r.fulfill({ json: [{ prefs: { lang: "ru", favorites: [{ name: "From cloud", lat: 1, lon: 2 }] } }] });
    saved.push(r.request().postDataJSON());
    return r.fulfill({ status: 201, body: "" });
  });
  await page.addInitScript(() => { if (!localStorage.getItem("atmosphere.prefs")) localStorage.setItem("atmosphere.prefs", JSON.stringify({ favorites: [{ name: "From here", lat: 3, lon: 4 }], history: [{ name: "Private", lat: 5, lon: 6 }] })); });
  await open(page, "/settings");
  const panel = page.locator("#panel");
  const signIn = async () => {
    await panel.getByLabel("Email").fill("a@example.com");
    await panel.getByLabel("Password").fill("some-password");
    await panel.getByRole("button", { name: "Sign in" }).click();
  };
  await signIn();
  await expect(panel.getByText("do not match an account")).toBeVisible();
  right = true;
  await signIn();
  await expect(panel.getByText("are synced")).toBeVisible();
  await expect(panel.getByRole("button", { name: "From cloud", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "From here", exact: true })).toBeVisible();
  expect(saved[0].prefs.favorites.map((f) => f.name)).toEqual(["From cloud", "From here"]);
  expect(saved[0].prefs.history).toEqual([]); // searches stay on the device
  await panel.getByRole("button", { name: "Sign out" }).click();
  await expect(panel.getByLabel("Email")).toBeVisible();
});
