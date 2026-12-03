import { defineConfig, devices } from "@playwright/test";

const port = 3222;
const gl = { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] };

/** Runs against a production build: `npm run build` first. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 30_000 },
  workers: 2,
  use: { baseURL: `http://localhost:${port}`, launchOptions: gl, trace: "off" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } }, testIgnore: /phone/ },
    { name: "phone", use: { ...devices["Pixel 7"], launchOptions: gl }, testMatch: /phone/ },
  ],
  webServer: { command: `npx next start -p ${port}`, url: `http://localhost:${port}/settings`, reuseExistingServer: true, timeout: 60_000 },
});
