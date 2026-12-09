# CurbOS

**Make a parking plan before you leave.** CurbOS brings source-tagged street parking, facilities and driving and walking estimates into one Los Angeles map.

[**Explore Greater LA Lite**](https://kaiwenmo1.github.io/CurbOS/) · [Synthetic demo](https://kaiwenmo1.github.io/CurbOS/demo/) · [Greater LA coverage and measurements](docs/context/DEVELOPMENT_STATUS.md#greater-la-private-coverage-review) · [CI](https://github.com/KaiwenMo1/CurbOS/actions/workflows/ci.yml)

![Public Greater LA Lite showing Westwood destination search, a dated meter report and the permit district layer](docs/context/media/parking-live.gif)

[Desktop screenshot](docs/context/media/parking-live.png) · [Mobile screenshot](docs/context/media/parking-live-mobile.png)

The public site uses real Greater LA OSM and LADOT data. Search **Weyburn Avenue** to explore the map. The Dec. 9 LADOT snapshot displays historical reports with their original times, and the source-dated permit layer is contextual. The separate demo uses fictional streets and illustrative observations. [Public data and attribution](https://github.com/KaiwenMo1/CurbOS/releases/tag/curbos-lite-20261209) · [Lite runbook](apps/web/PUBLIC_DEMO.md#greater-la-lite)

## Run locally

```sh
git clone https://github.com/KaiwenMo1/CurbOS.git
cd CurbOS
make demo
```

This developer demo runs the Go and PostGIS search against isolated synthetic fixtures. It uses the [pinned Go, Node and Docker toolchain](docs/codex/DEVELOPMENT_RUNBOOK.md#prerequisites). For authorized real-source assets, use `make private-dev`. [Private workspace quick start](apps/web/PRIVATE_PREVIEW.md#daily-launch) · [OSM Web Beta setup](apps/web/PUBLIC_DEMO.md#osm-web-beta)

## Coverage and evidence

The prepared Greater LA region reaches Westwood, Santa Monica, Venice, Culver City, Beverly Hills, Hollywood, Downtown, LAX and parts of the San Fernando Valley. Its OSM overlay contains 627 tagged curb-side records and 6,299 facility references. These counts describe source records. The private dataset separately includes LADOT meter reports and a Downtown CDS corpus. A last-reported vacancy shows the original observation time. Predictions are unavailable, and a mapped curb does not establish parking permission or availability. [Measured coverage](docs/context/DEVELOPMENT_STATUS.md#greater-la-private-coverage-review) · [LADOT observation evidence](docs/milestones/M5_AVAILABILITY_FEASIBILITY.md)

CurbOS implements source-scoped identifiers and report age, bounded PostGIS discovery, explainable alternatives and paired local route estimates. React and MapLibre render the planner, Go runs search and ranking, and OSRM supplies the static routes. A saved parking location stays in the browser. Navigation links send the selected map point only when opened. [Architecture](docs/context/TECHNICAL_ARCHITECTURE.md)

## Credits and licensing

Map and source data have separate terms. [OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright) · [LADOT meter observations](https://data.lacity.org/d/e7h6-4a3e) · [LADOT Code the Curb](https://rosap.ntl.bts.gov/view/dot/94217)

[Find Parking](https://github.com/BrandonSkar/find-parking) informed the compact search flow. [Open Parking Map](https://github.com/jakecoppinger/open-parking-map) and [Parking Lanes](https://github.com/zlant/parking-lanes) informed the curb-side display. [sfpark](https://github.com/huguesb/sfpark) informed offline preparation. The City inputs for [CURB](https://github.com/alevizio/curb) remain subject to publisher confirmation. [UC Berkeley SpaceChase](https://www.ischool.berkeley.edu/projects/2025/spacechase) uses LADOT history for Downtown meter forecasting. Residential forecasting in CurbOS remains an offline research track. [Project comparisons](docs/context/DEVELOPMENT_STATUS.md#reuse-first-parking-pilot)

The repository is public and has no project-wide software license. [Source and software licensing](apps/web/PUBLIC_DEMO.md#software-and-source-licenses)
