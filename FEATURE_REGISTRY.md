# Feature registry

Status on 3 December 2026. **Full**: works with real data. **Partial**: works with the stated gap. **Dataset**: needs a dataset that is not connected. **No**: not built.

| Feature | Status | Notes |
| --- | --- | --- |
| 3D globe, day and night, city lights, atmosphere | Full | Real Sun position for the chosen time |
| Flat map | Full | |
| Close-up photographs | Partial | Esri World Imagery. Often 0.3 to 0.6 m, coarser in places; the view states its own resolution and date. Needs a key |
| Raised terrain | Full | 30 m worldwide at true scale. Cliffs and small hills are smoothed |
| 3D buildings | Partial | Only where OpenStreetMap has a height. Plain shapes, no facades |
| Roads and street names | Full | OpenStreetMap |
| Photogrammetry (real 3D mesh) | No | Google's tiles need a billing account, which is not wanted |
| Trees | No | Seen in the photographs. None are invented |
| Basemaps: Earth, daily satellite, terrain, topographic, political, physical, night lights, plain | Full | |
| Country borders and facts | Full | 242 countries and territories, Natural Earth |
| Administrative divisions | Partial | First-level lines for larger countries only |
| Oceans, seas, rivers, lakes, mountains, deserts, islands | Full | 3,907 named features. Forests are not a searchable type |
| Towns and cities | Full | GeoNames search and OpenStreetMap labels |
| Click any point | Full | Country or water, elevation, time zone, local data |
| Search with keyboard | Full | Countries to districts, streets, schools, shops and other mapped places, coordinates, volcanoes, current events. Finds what OpenStreetMap has; free search servers may be busy |
| Current weather and 16-day forecast | Full | Model values, not stations |
| Model comparison, ensemble, second provider | Full | ECMWF, GFS, ICON, GEM; 31 members; MET Norway |
| Past weather | Full | ERA5 from 1940 |
| Seasonal forecast | No | |
| Air quality and pollen | Partial | Pollen in Europe only |
| Global weather layers | Full | 23 fields including the ocean, ice and aurora ones |
| Wind and current animation | Full | Real vectors. Density, speed and trail can be changed |
| Pressure systems | Full | Isobars; highs and lows are found by the app |
| Storm and cyclone tracking | Partial | Positions and tracks as published by GDACS, EONET and NHC |
| Fronts, lightning, tornado reports | No | No open global feed found for fronts or lightning |
| Official weather warnings | No | Each country publishes its own |
| Ocean currents, waves, sea temperature, sea level | Full | Deep circulation, salinity and heat content are not included |
| Tides | Partial | Modelled sea level with tide, not tide tables |
| Earthquakes: live, nearby, historical search | Full | |
| Tectonic plates | Full | Four boundary types. Individual faults are not included |
| Volcanoes | Partial | Global catalogue; alert levels for the United States only |
| Tsunami warnings | Partial | Only if GDACS lists one |
| River discharge | Full | Modelled by GloFAS, not gauges |
| River basins, groundwater, reservoir levels | Dataset | HydroSHEDS, GRACE |
| Floods and droughts | Full | GDACS alerts and a satellite flood layer |
| Sea ice | Full | Extent since 1978 with year comparison |
| Snow | Full | Modelled depth and satellite cover |
| Glacier retreat, permafrost, ice sheet mass | Dataset | Outlines only |
| CO₂, methane, global temperature, sea level | Full | |
| Local climate, trend and climate class | Full | Class estimated from ERA5 |
| Climate projection to 2050 | Partial | One CMIP6 model, one scenario |
| Global climate zone map | Dataset | Beck et al. maps |
| Deforestation, desertification | Partial | Yearly land cover can be compared by year |
| Disaster list, filters, details, source links | Full | |
| Historical disaster search | Partial | Earthquakes only |
| Wildfires | Full | Strongest 15,000 detections of the last 24 hours |
| Satellite explorer | Full | 13 products with date and opacity |
| Space weather and aurora | Full | Aurora uses NOAA's OVATION model |
| Seasons | Full | Astronomical for both hemispheres; wet and dry months for any place |
| Time machine | Full | Each dataset moves in its own steps |
| Data Center | Full | One server process's view |
| Saved places, layers, history, units, clock | Full | |
| Account sync | Partial | Sync tested with a simulated service, row locks tested in the database. Sign-up by email has not been tried by a real person |
| Shareable links, full screen | Full | |
| English, Uzbek, Russian | Full | Menus, panels, map names, dates and numbers. Data credits and scientists' reports stay in their original language. The wording needs a native check |
| Keyboard, screen reader labels, reduced motion | Partial | Built in, but no formal audit |
| Fallback without WebGL | Partial | Panels keep working. Not tested on a real device without WebGL 2 |
