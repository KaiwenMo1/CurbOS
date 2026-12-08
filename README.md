# CurbOS

**Make a parking plan before you leave.** Browse Los Angeles meter reports, mapped curbs, street-cleaning leads and facilities on one map. Add a destination for a parking plan and local driving and walking estimates.

[![CI](https://github.com/KaiwenMo1/CurbOS/actions/workflows/ci.yml/badge.svg)](https://github.com/KaiwenMo1/CurbOS/actions/workflows/ci.yml)

<!-- Synthetic screenshot generated from the documented demo. -->
![The synthetic CurbOS demo showing reported meter states, mapped curbs, sweeping and facilities on one map](docs/context/media/parking-demo.png)

## Try the demo

The browser-only build runs the map, sample place search, parking plan and saved parking with fictional locations and fixed sample reports. Review builds are available as the `synthetic-parking-demo` artifact in GitHub Actions. [Build and Pages instructions](apps/web/PUBLIC_DEMO.md)

```sh
npm --prefix apps/web ci
npm --prefix apps/web run build:demo
python3 -m http.server --bind 127.0.0.1 --directory apps/web/dist-demo 4173
```

Open [the local static site](http://127.0.0.1:4173), type **Demo Library**, select the result and search. The demo requires no provider accounts. The Docker-backed developer demo below also exercises the search backend.


Use Linux or WSL2 with a running local Docker Compose engine, GNU Make, Go and Node/npm. The pinned toolchains are in the [developer runbook](docs/codex/DEVELOPMENT_RUNBOOK.md#prerequisites).

```bash
git clone https://github.com/KaiwenMo1/CurbOS.git
cd CurbOS
make demo
```

Open the printed loopback URL to try the four map layers, then search **Demo Library**. The launcher uses clearly labeled synthetic fixtures and an isolated PostGIS database. The demo uses no owner files, provider credentials, live feed or OSRM graph. Ctrl+C stops the demo.

## What it does

- **Going Home** searches for mapped parking sides and includes a separate facility fallback. The plan can favor a source-tagged residential curb or a reported no-fee curb where the source provides that information.
- **Going Out** uses current source vacancy evidence when available, with an alternative based on the same bounded search and route estimates. Leave now and Any duration are the defaults.
- **Parking** shows last-reported vacancy in green and last-reported occupancy in red. Older reports fade, and selecting a point shows its original age. **Fresh only** uses the five-minute default and the strict vacancy search still excludes older reports.
- **Curbs, Sweeping and Garages** can be explored before searching. Source tags can show a fee, a maximum stay or a street-cleaning window. A planned stay that overlaps a supported OSM-tagged window gets a warning. Optional LADOT permit-district hints describe the mapped area. Real full-stay legality, physical availability and route entrances remain unverified.
- **Street / Garage** filters the nearby search before it fills the shortlist. Source-listed price, district hints and sweeping filters refine that shortlist. **Fresh only** uses the existing vacancy search. The plan explains its picks and prefers options without a listed stay conflict when available.
- **I parked here** saves the selected map point in this browser. Show your car, pick a starting point for the local walking route, or download a reminder for an upcoming source-listed sweeping window.

## Private real-data workspace

For a workspace already provisioned with authorized LADOT, CDS and regional map inputs:

```bash
make setup-live
make private-dev
```

The daily preview opens at `http://127.0.0.1:4174` by default, so the saved-car entry can survive restarts in the same browser profile.

Setup verifies the retained OSM crop and prepares a pinned overlay. It can also prepare the optional CC0 LADOT permit-district layer. It requires Python and `osmium-tool`. First-time source acquisition, local map and graph preparation, and permissions follow the [private workspace runbook](apps/web/PRIVATE_PREVIEW.md#daily-launch).

The retained Central LA crop supplies **322 OSM curb-side records**, including 15 with street-cleaning evidence, and **2,076 mapped facility references**. In one private December 7 Pacific-time observation, **2,983 LADOT meter reports** were discoverable, including 32 under five minutes old. These totals describe source records and one observation snapshot. [Coverage and verification](docs/context/DEVELOPMENT_STATUS.md#unified-parking-map)

```mermaid
flowchart LR
  Sources[Local OSM, CDS and LADOT evidence] --> DB[(Private PostGIS)]
  DB --> API[Go search and ranking]
  API <--> Router[Optional local OSRM]
  API --> UI[React and MapLibre planner]
```

## Development and credits

- [Developer runbook](docs/codex/DEVELOPMENT_RUNBOOK.md) · [Project context](docs/context/MASTER_PROJECT_CONTEXT.md) · [Decision register](docs/architecture/DECISION_REGISTER.md)
- Map and search evidence includes [OpenStreetMap contributors, ODbL](https://www.openstreetmap.org/copyright), [LADOT live occupancy](https://data.lacity.org/d/e7h6-4a3e), and the [LADOT Code the Curb distribution](https://rosap.ntl.bts.gov/view/dot/94217). Dataset terms and source attribution apply independently. The repository does not currently include a software license file.
- CurbOS uses MapLibre for clustering, directed-side styling and map selection. [Parking Lanes](https://github.com/zlant/parking-lanes) and [Open Parking Map](https://github.com/jakecoppinger/open-parking-map) informed the side-offset treatment. [Find Parking](https://github.com/BrandonSkar/find-parking) informed the compact discovery flow, and [sfpark](https://github.com/huguesb/sfpark) informed offline preparation. None of their source code is included. The City data needed for [CURB’s Los Angeles build](https://github.com/alevizio/curb/tree/f859082c78b8c55c210f2b7b80040351ad624856) is pending source-specific permission. In-app sweeping evidence comes from licensed OSM tags. [UC Berkeley SpaceChase](https://www.ischool.berkeley.edu/projects/2025/spacechase) forecasts Downtown meter availability from LADOT history. CurbOS combines exact meter reports with local route estimates, source-tagged curb alternatives and facility fallbacks. Block-level residential forecasts are a separate research goal.

## Local PostgreSQL and PostGIS

See [database setup and operations](docs/codex/DEVELOPMENT_RUNBOOK.md#local-postgresql-and-postgis).
