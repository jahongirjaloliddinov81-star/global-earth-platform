# Architecture

## Shape

```
browser                                   server (Next.js route handlers)              providers
src/ui, src/panels  ── /api/* JSON ────►  src/app/api ─► src/server adapters ───────►  NOAA, NASA, USGS,
src/map (MapLibre)  ── /api/field grid ►                 cache, retry, health          Open-Meteo, ...
        └──────────── map and satellite tiles straight from their hosts ────────────►
src/lib/account.ts  ── signed-in settings only ──────────────────────────────────────► Supabase
```

- `src/lib`: code shared by both sides. The dataset registry, field definitions, units, astronomy, climate maths and the app store.
- `src/server`: one adapter per kind of provider. Only these files talk to data providers.
- `src/map`: the Earth. `controller.ts` turns app state into map state; the `*-layer.ts` files are WebGL layers.
- `src/ui`: the frame, search, timeline, legend and charts. `src/panels`: the fourteen sections.

The Earth is mounted in `src/app/(earth)/layout.tsx`, so moving between sections never rebuilds it.

## Main decisions

**One map engine.** MapLibre 6 draws the globe, the flat map and the change between them, with real tile detail at every zoom. Our layers use its projection shaders, so each is written once and works in both views. Three.js or deck.gl would have meant a second engine and a second copy of every layer.

**GFS straight from the source.** NOAA publishes each run on S3 with an index, so the server fetches only the bytes of the field it needs. `grib2.ts` decodes them. That gives true eastward and northward wind for the whole planet, and an archive from April 2021. The live test compares the result with Open-Meteo's own decoding of the same model.

**Particles on the CPU, trails on the GPU.** Each step moves every particle along the sampled vector and uploads one small buffer. The GPU draws trails from a ring of past steps. Positions are geographic, so trails stay attached while the planet turns.

**Provenance is part of the data.** Every response has a `source` with classification, valid time, issue time, retrieval time and a stale flag. `statusFor` in `datasets.ts` is the only place a freshness label is chosen. Only earthquakes and solar wind can ever be labelled live.

**Failure is visible.** Requests time out, retry with backoff and share in-flight work. If a provider fails, the last copy is served marked as delayed. If there is none, the panel says which provider did not answer. Combined event lists keep working when one provider is down, and the app does not say "none" for a provider that failed.

**Grids are 16-bit integers.** A field is a JSON header plus packed integers in gzip, unpacked in the browser. Next removes a hand-set `content-encoding`, so the client unzips the file itself.

**Accounts are optional and small.** Supabase stores one row per person, with saved places and preferences, protected by row level security. The library is downloaded only by people who sign in. Without the two Supabase variables the form is hidden.

## Security

- Provider keys stay on the server. The Supabase publishable key is meant to be public; the table's row policy is what protects data.
- Route inputs are range-checked, names are matched against fixed lists, and links are parsed as untrusted.
- Errors sent to the browser never contain provider URLs.
- Requests are limited per address: 120 at once, then 4 a second.

## Limits to know about

- The cache, rate limiter and health counters live in each server process. On Vercel every instance has its own, so the Data Center shows one instance's view. Add a shared store if traffic grows.
- Response caching at the CDN does most of the work for repeated views.
- All grids are shown at 0.5° and fade out when you zoom past the detail they have.
- There is no database of environmental data. History comes from the providers' own archives.
