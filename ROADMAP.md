# ATMOSPHERE: progress and next steps

Last updated 2 December 2026. Nothing is committed yet.

## Run it

- `npm run dev` starts the app. `npm run smoke -- http://localhost:3000` calls every API route.
- `npm run test:live` checks the gridded data against live providers. `npm run typecheck` and `npm run lint` check the code.
- `npm run geo` rebuilds the bundled geography.
- Optional keys: `OPEN_METEO_API_KEY` (needed for commercial use), `NASA_API_KEY` (raises the DONKI limit). Not yet in `.env.example`.

## Decisions

- **One map engine, MapLibre 6, for globe and flat map.** Our WebGL layers in `src/map` draw fields, particles, night and air in both. No Three.js or deck.gl: a second engine would mean writing every layer twice.
- **NOAA GFS is read straight from the public S3 archive** and decoded by `src/server/grib2.ts`. This gives real U/V wind and an archive from April 2021.
- **Every response carries provenance.** `statusFor` in `src/lib/datasets.ts` is the only place a freshness label is decided.
- Cache, rate limit and health counters live in one process. Use a shared store before running several instances.

## Status

"Checked" means seen working against live data. "Written" means it compiles but nobody has looked at it running.

| Area | State |
| --- | --- |
| 23 global fields (GFS, WaveWatch III, currents, sea temperature, aurora) | Checked by live test; GFS temperature, wind and pressure compared with Open-Meteo |
| API routes | Checked: 41 of 41 smoke calls passed. Fires, grid encoding and GISTEMP changed afterwards and were checked singly |
| Globe, day and night, city lights, wind particles, Explore intro, Atmosphere panel | Checked in screenshots at 1440x900 |
| Other 12 panels, search, place selection, map menu, timeline playback, other basemaps, flat map, saved places, shared links | Written |
| Phone and tablet layouts | Written |
| Uzbek and Russian | Menus and controls only; needs a native check |

## Next

1. Open every section and basemap, click places, play the timeline, and fix what breaks. Check phone and tablet widths.
2. Run `npm run build`. A production build has never been run.
3. Write unit tests (`tests/unit` is empty) and the Playwright tests.
4. Write `DATA_SOURCES.md`, `ARCHITECTURE.md` and `FEATURE_REGISTRY.md`. The source facts are in `src/lib/datasets.ts`.
5. Accessibility and performance pass on a real GPU; screenshots so far used software rendering.

## Known limits

- GDACS and NASA EONET were failing intermittently on 2 December. The app reports them as unavailable.
- Not built: weather fronts, lightning, tornado reports, seasonal forecasts, 3D terrain, HydroSHEDS basins, groundwater, glacier retreat, permafrost, a global climate-zone map, national warnings, user accounts.
- NASA's GIBS fire vector tiles return 404; fires use the open FIRMS 24-hour file instead.
- OpenTopoMap and OpenFreeMap are community servers. Review their terms before heavy traffic.
