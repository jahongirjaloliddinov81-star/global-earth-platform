import { createHash } from "node:crypto";
import fs from "node:fs";
import type { NextConfig } from "next";

const maplibre = JSON.parse(fs.readFileSync("node_modules/maplibre-gl/package.json", "utf8")).version as string;

const sha = (f: string) => createHash("sha384").update(fs.readFileSync(`node_modules/maplibre-gl/dist/${f}`)).digest("base64");

const nextConfig: NextConfig = {
  env: { MAPLIBRE_VERSION: maplibre, MAPLIBRE_SHA_MAIN: sha("maplibre-gl.mjs"), MAPLIBRE_SHA_WORKER: sha("maplibre-gl-worker.mjs") },
  cacheComponents: true,
  partialPrefetching: true,
  // The gazetteer is read with fs at runtime, so file tracing cannot see it.
  outputFileTracingIncludes: { "/api/**": ["./data/geo/*.json"] },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=()" },
        ],
      },
      { source: "/vendor/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }, // asked for by version
      { source: "/textures/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000, stale-while-revalidate=31536000" }] },
      { source: "/geo/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
