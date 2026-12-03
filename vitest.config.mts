import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // Next resolves this marker itself; plain Node cannot.
      "server-only": path.resolve(import.meta.dirname, "tests/server-only.ts"),
    },
  },
  test: { include: [process.env.LIVE ? "tests/live/**/*.test.ts" : "tests/unit/**/*.test.ts"], testTimeout: process.env.LIVE ? 120000 : 5000 },
});
